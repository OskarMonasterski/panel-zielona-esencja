import { requireLoginFor } from "./accounts";
import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { and, asc, desc, eq, gte, inArray, isNull, lte } from "drizzle-orm";
import fs from "node:fs";
import path from "node:path";
import type { Express } from "express";
import { extractText, getDocumentProxy } from "unpdf";
import {
  alerts,
  orderEvents,
  orderLines,
  orders,
  products,
  shipmentEvents,
  shipmentItems,
  shipmentNotes,
  packSessions,
  shipments,
  type ShipmentItemRow,
  type ShipmentRow,
} from "../drizzle/schema";
import { protectedProcedure, router } from "./_core/trpc";
import { dataDir, getDb } from "./db";
import { getOpt, roleFrom, setOpt, type Role } from "./products";
import { linesToShip, WAITING_STAGES } from "./shipOrdersLogic";
import { expectedSeconds, secPerCarton, statsByPerson } from "./packLogic";
import {
  isoDay,
  nextWorkday,
  palletLimit,
  palletsFor,
  parseLabelPages,
  statusFromPacked,
} from "./labelsLogic";

async function db() {
  const d = await getDb();
  if (!d) throw new Error("Baza danych jest niedostępna");
  return d;
}
function requireRole(role: Role, allowed: Role[], what: string) {
  if (!allowed.includes(role))
    throw new TRPCError({ code: "FORBIDDEN", message: `Rola „${role}” nie może: ${what}.` });
}
const who = z.string().trim().max(80).optional().nullable();
const whoReq = z.string().trim().min(1, "Wpisz swoje imię w „Podpisujesz się jako”").max(80);
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const filesDir = (shipmentId: number) =>
  path.join(dataDir(), "pliki", "wysylki", String(shipmentId));
const TRANSPORT_KEY = "shipments.transport";
type Transport = { perTruck: number; mondayTrucks: number; extra: Record<string, number> };
const getTransport = async (): Promise<Transport> => ({
  perTruck: 12,
  mondayTrucks: 2,
  extra: {},
  ...(await getOpt<Partial<Transport>>(TRANSPORT_KEY, {})),
});
const DOW = ["nd", "pon", "wt", "śr", "czw", "pt", "sob"];
export const shipmentTitle = (date: string) => {
  const d = new Date(`${date}T00:00:00`);
  return `Wysyłka ${DOW[d.getDay()]} ${String(d.getDate()).padStart(2, "0")}.${String(d.getMonth() + 1).padStart(2, "0")}`;
};

async function logEvent(e: {
  shipmentId: number;
  itemId?: number | null;
  kind: string;
  cartons?: number | null;
  who?: string | null;
  role: Role;
  note?: string | null;
}) {
  const d = await db();
  await d.insert(shipmentEvents).values({
    shipmentId: e.shipmentId,
    itemId: e.itemId ?? null,
    kind: e.kind,
    cartons: e.cartons ?? null,
    who: e.who || null,
    role: e.role,
    note: e.note ?? null,
  });
}
async function getShipment(id: number) {
  const d = await db();
  const s = (await d.select().from(shipments).where(eq(shipments.id, id)).limit(1))[0];
  if (!s) throw new TRPCError({ code: "NOT_FOUND", message: "Nie znaleziono wysyłki" });
  return s;
}
async function getItem(id: number) {
  const d = await db();
  const it = (await d.select().from(shipmentItems).where(eq(shipmentItems.id, id)).limit(1))[0];
  if (!it) throw new TRPCError({ code: "NOT_FOUND", message: "Nie znaleziono pozycji wysyłki" });
  const s = await getShipment(it.shipmentId);
  return { it, s };
}
const requireOpen = (s: ShipmentRow) => {
  if (s.shippedAt)
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "Wysyłka już wyjechała – cofnij wyjazd, żeby coś zmienić",
    });
};

type Prod = {
  id: number;
  namePl: string;
  nameDe: string | null;
  ean: string;
  cartonQty: number | null;
  cartonsPerPallet: number | null;
  qtyPerSet: number;
};
/** Otwarte sesje pakowania i średnie (90 dni) – do „Start / Stop” i „powinno zająć ok. …”. */
async function packInfo(itemIds: number[]) {
  const d = await db();
  const open = itemIds.length
    ? await d
        .select()
        .from(packSessions)
        .where(and(inArray(packSessions.itemId, itemIds), isNull(packSessions.endedAt)))
    : [];
  const since = new Date(Date.now() - 90 * 86400_000);
  const done = await d.select().from(packSessions).where(gte(packSessions.startedAt, since));
  const global = secPerCarton(done);
  const byProduct = new Map<number, typeof done>();
  for (const x of done) byProduct.set(x.productId, [...(byProduct.get(x.productId) ?? []), x]);
  return {
    open: new Map(open.map(o => [o.itemId, o])),
    expected: (productId: number, remaining: number) => {
      const ps = (byProduct.get(productId) ?? []).filter(x => x.cartons && x.seconds);
      const avg = secPerCarton(ps);
      return {
        seconds: expectedSeconds(remaining, avg, ps.length, global),
        perCarton: ps.length >= 2 ? avg : global,
        basis: ps.length >= 2 ? "produkt" : "ogólnie",
      };
    },
  };
}
async function closePackSession(itemId: number, packedNow: number) {
  const d = await db();
  const open = (
    await d
      .select()
      .from(packSessions)
      .where(and(eq(packSessions.itemId, itemId), isNull(packSessions.endedAt)))
      .limit(1)
  )[0];
  if (!open) return null;
  const cartons = packedNow - open.packedAtStart;
  const seconds = Math.round((Date.now() - open.startedAt.getTime()) / 1000);
  if (cartons <= 0) {
    await d.delete(packSessions).where(eq(packSessions.id, open.id));
    return { cartons: 0, seconds };
  }
  await d
    .update(packSessions)
    .set({ endedAt: new Date(), cartons, seconds })
    .where(eq(packSessions.id, open.id));
  return { cartons, seconds };
}

function mergeNames(prev: string | null, who: string | null | undefined) {
  const list = (prev ?? "")
    .split(",")
    .map(x => x.trim())
    .filter(Boolean);
  if (who && !list.includes(who)) list.push(who);
  return list.length ? list.join(", ") : null;
}

function itemView(it: ShipmentItemRow, p?: Prod) {
  return {
    ...it,
    status: it.problemNote ? ("brak" as const) : statusFromPacked(it.packedCartons, it.cartons),
    product: p ? { id: p.id, namePl: p.namePl, nameDe: p.nameDe, ean: p.ean } : null,
    perSmall: p?.qtyPerSet && p.qtyPerSet > 1 ? p.qtyPerSet : 1,
    units: it.totalQty * (p?.qtyPerSet && p.qtyPerSet > 1 ? p.qtyPerSet : 1),
    pallets: palletsFor(it.cartons, p?.cartonsPerPallet),
    hasFba: !!it.fbaFile,
    hasDhl: !!it.dhlFile,
  };
}
function summary(s: ShipmentRow, items: ReturnType<typeof itemView>[]) {
  const cartons = items.reduce((a, i) => a + i.cartons, 0);
  const packed = items.reduce((a, i) => a + Math.min(i.packedCartons, i.cartons), 0);
  // Etapy: do spakowania → w pakowaniu → spakowana (zaznaczona) → wyjechała.
  const status = s.shippedAt
    ? "wyslana"
    : items.some(i => i.status === "brak")
      ? "brak"
      : s.packedAt
        ? "spakowana"
        : packed > 0
          ? "w_trakcie"
          : "zaplanowana";
  return {
    ...s,
    status,
    itemCount: items.length,
    cartons,
    packed,
    qty: items.reduce((a, i) => a + i.totalQty, 0),
    units: items.reduce((a, i) => a + i.units, 0),
    pallets: items.reduce((a, i) => a + i.pallets, 0),
    mmDone: items.filter(i => i.mmDone).length,
    problems: items.filter(i => i.status === "brak").length,
    urgent: items.filter(i => i.urgent).length,
    allPacked: items.length > 0 && packed >= cartons,
    labelsMissing: items.filter(i => !i.hasFba || !i.hasDhl).length,
  };
}
async function loadProducts(): Promise<Map<number, Prod>> {
  const d = await db();
  const rows = await d
    .select({
      id: products.id,
      namePl: products.namePl,
      nameDe: products.nameDe,
      ean: products.ean,
      cartonQty: products.cartonQty,
      cartonsPerPallet: products.cartonsPerPallet,
      qtyPerSet: products.qtyPerSet,
    })
    .from(products);
  return new Map(rows.map(p => [p.id, p]));
}
async function summaries(where?: ReturnType<typeof and>) {
  const d = await db();
  const list = where
    ? await d
        .select()
        .from(shipments)
        .where(where)
        .orderBy(asc(shipments.departureDate), asc(shipments.id))
    : await d.select().from(shipments).orderBy(asc(shipments.departureDate));
  if (!list.length) return [];
  const items = await d
    .select()
    .from(shipmentItems)
    .where(
      inArray(
        shipmentItems.shipmentId,
        list.map(s => s.id)
      )
    );
  const prods = await loadProducts();
  return list.map(s =>
    summary(
      s,
      items.filter(i => i.shipmentId === s.id).map(i => itemView(i, prods.get(i.productId)))
    )
  );
}

export function registerShipmentFileRoutes(app: Express) {
  app.get("/api/pliki/wysylka/:itemId/:kind", requireLoginFor(), async (req, res) => {
    try {
      const id = Number(req.params.itemId);
      const kind = req.params.kind;
      if (!Number.isFinite(id) || (kind !== "fba" && kind !== "dhl")) {
        res.status(400).end();
        return;
      }
      const { it } = await getItem(id);
      const key = kind === "fba" ? it.fbaFile : it.dhlFile;
      const name = kind === "fba" ? it.fbaFileName : it.dhlFileName;
      if (!key) {
        res.status(404).send("Brak pliku");
        return;
      }
      const file = path.join(filesDir(it.shipmentId), path.basename(key));
      if (!fs.existsSync(file)) {
        res.status(404).send("Plik nie istnieje");
        return;
      }
      res.setHeader("Content-Type", "application/pdf");
      res.setHeader(
        "Content-Disposition",
        `inline; filename*=UTF-8''${encodeURIComponent(name || `${kind}.pdf`)}`
      );
      fs.createReadStream(file).pipe(res);
    } catch {
      res.status(404).end();
    }
  });
}

const AUTO_KEY = (id: number) => `shipments.autoStages.${id}`;
async function orderEvent(
  orderId: number,
  lineId: number,
  kind: string,
  who: string | null,
  role: Role,
  note: string
) {
  const d = await db();
  await d.insert(orderEvents).values({ orderId, lineId, kind, who, role, note });
}
/** Po wyjeździe: pozycje zamówień z tymi produktami (czekające na magazynie) dostają etap „Wysłane”. Zapamiętujemy je, żeby „Cofnij wyjazd” mógł je przywrócić. */
async function shipOrderLines(s: ShipmentRow, who: string, role: Role) {
  const d = await db();
  const items = await d.select().from(shipmentItems).where(eq(shipmentItems.shipmentId, s.id));
  const shipped = new Map<number, number>();
  for (const it of items) shipped.set(it.productId, (shipped.get(it.productId) ?? 0) + it.totalQty);
  if (!shipped.size) return 0;
  const sentOrders = (
    await d
      .select({ id: orders.id })
      .from(orders)
      .where(and(eq(orders.status, "wyslane"), isNull(orders.archivedAt)))
  ).map(o => o.id);
  if (!sentOrders.length) return 0;
  const waiting = await d
    .select()
    .from(orderLines)
    .where(
      and(
        inArray(orderLines.orderId, sentOrders),
        inArray(orderLines.productId, Array.from(shipped.keys())),
        inArray(orderLines.stage, WAITING_STAGES as never)
      )
    );
  const pick = linesToShip(shipped, waiting);
  for (const l of pick) {
    await d
      .update(orderLines)
      .set({ stage: "wyslane", shippedBy: who })
      .where(eq(orderLines.id, l.id));
    await orderEvent(
      l.orderId,
      l.id,
      "etap: Wysłane",
      who,
      role,
      `automatycznie – wyjazd „${s.title}”`
    );
  }
  await setOpt(
    AUTO_KEY(s.id),
    pick.map(l => ({ lineId: l.id, prev: l.stage }))
  );
  return pick.length;
}
async function unshipOrderLines(s: ShipmentRow, who: string | null, role: Role) {
  const d = await db();
  const saved = await getOpt<Array<{ lineId: number; prev: string }>>(AUTO_KEY(s.id), []);
  let n = 0;
  for (const x of saved) {
    const l = (await d.select().from(orderLines).where(eq(orderLines.id, x.lineId)).limit(1))[0];
    if (!l || l.stage !== "wyslane") continue;
    await d
      .update(orderLines)
      .set({ stage: x.prev as typeof l.stage, shippedBy: null })
      .where(eq(orderLines.id, l.id));
    await orderEvent(
      l.orderId,
      l.id,
      `etap: ${x.prev === "spakowane" ? "Spakowane" : "Przyjęte na magazyn"}`,
      who,
      role,
      `cofnięto wyjazd „${s.title}”`
    );
    n++;
  }
  await setOpt(AUTO_KEY(s.id), []);
  return n;
}

export const shipmentsRouter = router({
  /** Tydzień: dni wyjazdu z limitem aut i wysyłkami (każda wysyłka to lista produktów). */
  week: protectedProcedure.input(z.object({ from: day, to: day })).query(async ({ input }) => {
    const list = await summaries(
      and(gte(shipments.departureDate, input.from), lte(shipments.departureDate, input.to))
    );
    const tr = await getTransport();
    const days: Array<{
      date: string;
      trucks: number;
      limit: number;
      pallets: number;
      cartons: number;
      packed: number;
      count: number;
      problems: number;
      shipped: number;
    }> = [];
    for (
      let dt = new Date(`${input.from}T00:00:00`);
      isoDay(dt) <= input.to;
      dt.setDate(dt.getDate() + 1)
    ) {
      if (dt.getDay() === 0 || dt.getDay() === 6) continue;
      const iso = isoDay(dt);
      const sh = list.filter(s => s.departureDate === iso);
      const { trucks, limit } = palletLimit(iso, tr);
      days.push({
        date: iso,
        trucks,
        limit,
        pallets: sh.reduce((a, s) => a + s.pallets, 0),
        cartons: sh.reduce((a, s) => a + s.cartons, 0),
        packed: sh.reduce((a, s) => a + s.packed, 0),
        count: sh.length,
        problems: sh.reduce((a, s) => a + s.problems, 0),
        shipped: sh.filter(s => s.status === "wyslana").length,
      });
    }
    return { days, shipments: list, transport: tr };
  }),

  overdue: protectedProcedure.query(async () => {
    const today = isoDay(new Date());
    return (await summaries(and(lte(shipments.departureDate, today), isNull(shipments.shippedAt))))
      .filter(s => s.departureDate < today)
      .map(s => ({ id: s.id, title: s.title, departureDate: s.departureDate }));
  }),

  archive: protectedProcedure
    .input(z.object({ q: z.string().max(100).optional() }))
    .query(async ({ input }) => {
      const d = await db();
      const list = (await summaries())
        .filter(s => s.status === "wyslana")
        .sort((a, b) => b.departureDate.localeCompare(a.departureDate));
      const t = (input.q ?? "").trim().toLocaleLowerCase("pl-PL");
      if (!t) return list.slice(0, 300);
      const items = await d
        .select()
        .from(shipmentItems)
        .where(inArray(shipmentItems.shipmentId, list.map(s => s.id).concat(0)));
      const prods = await loadProducts();
      return list
        .filter(s =>
          `${s.title} ${s.departureDate} ${items
            .filter(i => i.shipmentId === s.id)
            .map(i => {
              const p = prods.get(i.productId);
              return `${p?.namePl ?? ""} ${p?.ean ?? ""} ${i.fbaId ?? ""}`;
            })
            .join(" ")}`
            .toLocaleLowerCase("pl-PL")
            .includes(t)
        )
        .slice(0, 300);
    }),

  get: protectedProcedure
    .input(z.object({ id: z.number().int().positive() }))
    .query(async ({ input }) => {
      const d = await db();
      const s = await getShipment(input.id);
      const prods = await loadProducts();
      const items = (
        await d
          .select()
          .from(shipmentItems)
          .where(eq(shipmentItems.shipmentId, s.id))
          .orderBy(asc(shipmentItems.position), asc(shipmentItems.id))
      ).map(i => itemView(i, prods.get(i.productId)));
      const pi = await packInfo(items.map(i => i.id));
      const itemsWithPack = items.map(i => {
        const o = pi.open.get(i.id);
        return {
          ...i,
          packing: o
            ? { who: o.who, startedAt: o.startedAt, packedAtStart: o.packedAtStart }
            : null,
          expected: pi.expected(i.productId, Math.max(0, i.cartons - i.packedCartons)),
        };
      });
      const events = await d
        .select()
        .from(shipmentEvents)
        .where(eq(shipmentEvents.shipmentId, s.id))
        .orderBy(desc(shipmentEvents.at))
        .limit(200);
      const chat = await d
        .select()
        .from(shipmentNotes)
        .where(eq(shipmentNotes.shipmentId, s.id))
        .orderBy(asc(shipmentNotes.at));
      const { limit, trucks } = palletLimit(s.departureDate, await getTransport());
      return { ...summary(s, items), items: itemsWithPack, events, chat, limit, trucks };
    }),

  stats: protectedProcedure.query(async () => {
    const d = await db();
    const now = new Date();
    const start = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate());
    const today = start(now);
    const week = start(now);
    week.setDate(week.getDate() - ((week.getDay() + 6) % 7));
    const month = new Date(now.getFullYear(), now.getMonth(), 1);
    const ev = await d
      .select()
      .from(shipmentEvents)
      .where(
        and(
          eq(shipmentEvents.kind, "spakowano"),
          gte(shipmentEvents.at, month < week ? month : week)
        )
      );
    const sum = (from: Date) =>
      ev.filter(e => e.at && e.at >= from).reduce((a, e) => a + (e.cartons ?? 0), 0);
    return { today: sum(today), week: sum(week), month: sum(month) };
  }),

  create: protectedProcedure
    .input(
      z.object({ departureDate: day.optional(), title: z.string().trim().max(120).optional(), who })
    )
    .mutation(async ({ ctx, input }) => {
      const role = roleFrom(ctx.req);
      requireRole(role, ["biuro"], "zakładać wysyłek");
      const d = await db();
      const date = input.departureDate ?? nextWorkday(new Date());
      const res = await d
        .insert(shipments)
        .values({
          title: input.title || shipmentTitle(date),
          departureDate: date,
          createdBy: input.who || null,
        })
        .returning({ id: shipments.id });
      await logEvent({
        shipmentId: res[0].id,
        kind: "utworzono",
        who: input.who,
        role,
        note: `wyjazd ${date}`,
      });
      return { id: res[0].id };
    }),

  update: protectedProcedure
    .input(
      z.object({
        id: z.number().int().positive(),
        title: z.string().trim().min(1).max(120).optional(),
        departureDate: day.optional(),
        notes: z.string().max(2000).nullable().optional(),
        who,
      })
    )
    .mutation(async ({ ctx, input }) => {
      const role = roleFrom(ctx.req);
      requireRole(role, ["biuro"], "zmieniać wysyłek");
      const d = await db();
      const s = await getShipment(input.id);
      const patch: Partial<ShipmentRow> = {};
      if (input.title) patch.title = input.title;
      if (input.notes !== undefined) patch.notes = input.notes;
      if (input.departureDate && input.departureDate !== s.departureDate) {
        patch.departureDate = input.departureDate;
        if (s.title === shipmentTitle(s.departureDate) && !input.title)
          patch.title = shipmentTitle(input.departureDate);
      }
      await d.update(shipments).set(patch).where(eq(shipments.id, s.id));
      if (patch.departureDate)
        await logEvent({
          shipmentId: s.id,
          kind: "zmieniono dzień wyjazdu",
          who: input.who,
          role,
          note: `${s.departureDate} → ${patch.departureDate}`,
        });
      return { ok: true };
    }),

  remove: protectedProcedure
    .input(z.object({ id: z.number().int().positive(), who }))
    .mutation(async ({ ctx, input }) => {
      requireRole(roleFrom(ctx.req), ["biuro"], "usuwać wysyłek");
      const d = await db();
      const s = await getShipment(input.id);
      await d.delete(shipmentItems).where(eq(shipmentItems.shipmentId, s.id));
      await d.delete(shipmentEvents).where(eq(shipmentEvents.shipmentId, s.id));
      await d.delete(shipments).where(eq(shipments.id, s.id));
      try {
        fs.rmSync(filesDir(s.id), { recursive: true, force: true });
      } catch {
        /* */
      }
      return { ok: true };
    }),

  addItems: protectedProcedure
    .input(
      z.object({
        shipmentId: z.number().int().positive(),
        items: z
          .array(
            z.object({
              productId: z.number().int().positive(),
              cartons: z.number().int().min(0).max(5000),
              qtyPerCarton: z.number().int().min(0).max(100000).nullable().optional(),
            })
          )
          .min(1)
          .max(200),
        who,
      })
    )
    .mutation(async ({ ctx, input }) => {
      const role = roleFrom(ctx.req);
      requireRole(role, ["biuro"], "dodawać produktów do wysyłki");
      const d = await db();
      const s = await getShipment(input.shipmentId);
      requireOpen(s);
      const prods = await loadProducts();
      const existing = await d
        .select()
        .from(shipmentItems)
        .where(eq(shipmentItems.shipmentId, s.id));
      let pos = existing.reduce((m, i) => Math.max(m, i.position), -1) + 1;
      for (const it of input.items) {
        const lastQ =
          (
            await d
              .select({ q: shipmentItems.qtyPerCarton })
              .from(shipmentItems)
              .where(eq(shipmentItems.productId, it.productId))
              .orderBy(desc(shipmentItems.id))
              .limit(5)
          ).find(r => r.q)?.q ?? null;
        const qpc = it.qtyPerCarton ?? lastQ ?? prods.get(it.productId)?.cartonQty ?? null;
        await d.insert(shipmentItems).values({
          shipmentId: s.id,
          productId: it.productId,
          cartons: it.cartons,
          qtyPerCarton: qpc,
          totalQty: it.cartons * (qpc ?? 0),
          position: pos++,
        });
        await logEvent({
          shipmentId: s.id,
          kind: "dodano produkt",
          cartons: it.cartons,
          who: input.who,
          role,
          note: prods.get(it.productId)?.namePl ?? null,
        });
      }
      return { ok: true };
    }),

  /** Podpowiedź przy dodawaniu: po ile sztuk pakowaliśmy ostatnio ten produkt do kartonu na wysyłkę. */
  lastPacking: protectedProcedure
    .input(z.object({ productId: z.number().int().positive() }))
    .query(async ({ input }) => {
      const d = await db();
      const rows = await d
        .select({
          qtyPerCarton: shipmentItems.qtyPerCarton,
          cartons: shipmentItems.cartons,
          shipmentId: shipmentItems.shipmentId,
        })
        .from(shipmentItems)
        .where(eq(shipmentItems.productId, input.productId))
        .orderBy(desc(shipmentItems.id))
        .limit(5);
      const last = rows.find(r => r.qtyPerCarton);
      if (!last) return null;
      const s = await getShipment(last.shipmentId).catch(() => null);
      return {
        qtyPerCarton: last.qtyPerCarton,
        cartons: last.cartons,
        date: s?.departureDate ?? null,
        title: s?.title ?? null,
      };
    }),

  updateItem: protectedProcedure
    .input(
      z.object({
        id: z.number().int().positive(),
        cartons: z.number().int().min(0).max(5000).optional(),
        qtyPerCarton: z.number().int().min(0).max(100000).nullable().optional(),
        notes: z.string().max(500).nullable().optional(),
        who,
      })
    )
    .mutation(async ({ ctx, input }) => {
      const role = roleFrom(ctx.req);
      requireRole(role, ["biuro"], "zmieniać pozycji wysyłki");
      const d = await db();
      const { it, s } = await getItem(input.id);
      requireOpen(s);
      const cartons = input.cartons ?? it.cartons;
      const qpc = input.qtyPerCarton !== undefined ? input.qtyPerCarton : it.qtyPerCarton;
      await d
        .update(shipmentItems)
        .set({
          cartons,
          qtyPerCarton: qpc,
          totalQty: cartons * (qpc ?? 0),
          notes: input.notes !== undefined ? input.notes : it.notes,
          packedCartons: Math.min(it.packedCartons, cartons),
        })
        .where(eq(shipmentItems.id, it.id));
      return { ok: true };
    }),

  removeItem: protectedProcedure
    .input(z.object({ id: z.number().int().positive(), who }))
    .mutation(async ({ ctx, input }) => {
      const role = roleFrom(ctx.req);
      requireRole(role, ["biuro"], "usuwać pozycji wysyłki");
      const d = await db();
      const { it, s } = await getItem(input.id);
      requireOpen(s);
      for (const f of [it.fbaFile, it.dhlFile])
        if (f) {
          try {
            fs.unlinkSync(path.join(filesDir(s.id), path.basename(f)));
          } catch {
            /* */
          }
        }
      await d.delete(shipmentItems).where(eq(shipmentItems.id, it.id));
      await logEvent({ shipmentId: s.id, kind: "usunięto produkt", who: input.who, role });
      return { ok: true };
    }),

  /** Etykieta (PDF) pod produktem: FBA albo DHL. Z FBA uzupełnia się sama liczba kartonów, jeśli jeszcze jej nie wpisano. */
  setLabel: protectedProcedure
    .input(
      z.object({
        itemId: z.number().int().positive(),
        kind: z.enum(["fba", "dhl"]),
        file: z.object({ name: z.string().max(200), base64: z.string().max(40_000_000) }),
        who,
      })
    )
    .mutation(async ({ ctx, input }) => {
      const role = roleFrom(ctx.req);
      requireRole(role, ["biuro"], "dodawać etykiet");
      const d = await db();
      const { it, s } = await getItem(input.itemId);
      const buf = Buffer.from(input.file.base64, "base64");
      if (buf.subarray(0, 4).toString() !== "%PDF")
        throw new TRPCError({ code: "BAD_REQUEST", message: "To nie jest plik PDF" });
      fs.mkdirSync(filesDir(s.id), { recursive: true });
      const key = `${input.kind}-${it.id}-${Date.now()}.pdf`;
      fs.writeFileSync(path.join(filesDir(s.id), key), buf);
      const old = input.kind === "fba" ? it.fbaFile : it.dhlFile;
      if (old) {
        try {
          fs.unlinkSync(path.join(filesDir(s.id), path.basename(old)));
        } catch {
          /* */
        }
      }
      const patch: Partial<ShipmentItemRow> =
        input.kind === "fba"
          ? { fbaFile: key, fbaFileName: input.file.name }
          : { dhlFile: key, dhlFileName: input.file.name };
      let filled: string | null = null;
      if (input.kind === "fba") {
        try {
          const pdf = await getDocumentProxy(new Uint8Array(buf));
          const { text } = await extractText(pdf, { mergePages: false });
          const p = parseLabelPages(text as string[]);
          if (p.kind === "fba") {
            Object.assign(patch, { fbaId: p.fbaId, destinationCode: p.destinationCode });
            if (!it.cartons) {
              const qpc = it.qtyPerCarton ?? p.qtyPerCarton;
              Object.assign(patch, {
                cartons: p.cartons,
                qtyPerCarton: qpc,
                totalQty: p.cartons * (qpc ?? 0),
              });
              filled = `${p.cartons} kart.`;
            }
          }
        } catch {
          /* etykieta i tak się zapisze */
        }
      }
      await d.update(shipmentItems).set(patch).where(eq(shipmentItems.id, it.id));
      await logEvent({
        shipmentId: s.id,
        itemId: it.id,
        kind: `etykieta ${input.kind.toUpperCase()}`,
        who: input.who,
        role,
        note: input.file.name,
      });
      return { ok: true, filled };
    }),

  removeLabel: protectedProcedure
    .input(z.object({ itemId: z.number().int().positive(), kind: z.enum(["fba", "dhl"]), who }))
    .mutation(async ({ ctx, input }) => {
      requireRole(roleFrom(ctx.req), ["biuro"], "usuwać etykiet");
      const d = await db();
      const { it, s } = await getItem(input.itemId);
      const old = input.kind === "fba" ? it.fbaFile : it.dhlFile;
      if (old) {
        try {
          fs.unlinkSync(path.join(filesDir(s.id), path.basename(old)));
        } catch {
          /* */
        }
      }
      await d
        .update(shipmentItems)
        .set(
          input.kind === "fba"
            ? { fbaFile: null, fbaFileName: null, fbaId: null, destinationCode: null }
            : { dhlFile: null, dhlFileName: null }
        )
        .where(eq(shipmentItems.id, it.id));
      return { ok: true };
    }),

  setPacked: protectedProcedure
    .input(
      z.object({
        itemId: z.number().int().positive(),
        packed: z.number().int().min(0).max(5000),
        who: whoReq,
      })
    )
    .mutation(async ({ ctx, input }) => {
      const role = roleFrom(ctx.req);
      requireRole(role, ["biuro", "magazyn"], "pakować wysyłek");
      const d = await db();
      const { it, s } = await getItem(input.itemId);
      requireOpen(s);
      const packed = Math.min(input.packed, it.cartons);
      await d
        .update(shipmentItems)
        .set({
          packedCartons: packed,
          // Kilka osób: dopisujemy, kto jeszcze pakował (zamiast nadpisywać).
          packedBy: mergeNames(it.packedBy, input.who),
          packedAt: packed >= it.cartons ? new Date() : it.packedAt,
          problemNote: null,
        })
        .where(eq(shipmentItems.id, it.id));
      const delta = packed - Math.min(it.packedCartons, it.cartons);
      if (delta)
        await logEvent({
          shipmentId: s.id,
          itemId: it.id,
          kind: "spakowano",
          cartons: delta,
          who: input.who,
          role,
          note: `${packed}/${it.cartons} kart.`,
        });
      // Wszystkie kartony spakowane – licznik czasu zatrzymuje się sam.
      const timer = packed >= it.cartons ? await closePackSession(it.id, packed) : null;
      return { status: statusFromPacked(packed, it.cartons), timer };
    }),

  /** Etap wysyłki: cała wysyłka spakowana (albo cofnięcie). Wyjazd – markShipped. */
  setStage: protectedProcedure
    .input(
      z.object({
        id: z.number().int().positive(),
        step: z.literal("spakowana"),
        done: z.boolean(),
        who: whoReq,
      })
    )
    .mutation(async ({ ctx, input }) => {
      const role = roleFrom(ctx.req);
      requireRole(role, ["biuro", "magazyn"], "zmieniać etapu wysyłki");
      const d = await db();
      const [s] = await d.select().from(shipments).where(eq(shipments.id, input.id)).limit(1);
      if (!s) throw new TRPCError({ code: "NOT_FOUND", message: "Nie znaleziono wysyłki" });
      requireOpen(s);
      const now = input.done ? new Date() : null;
      const who = input.done ? input.who : null;
      const patch = input.done
        ? { packedAt: now, packedBy: who }
        : { packedAt: null, packedBy: null };
      await d.update(shipments).set(patch).where(eq(shipments.id, s.id));
      const label = "wysyłka spakowana";
      await logEvent({
        shipmentId: s.id,
        kind: input.done ? label : `cofnięto: ${label}`,
        who: input.who,
        role,
      });
      return { ok: true };
    }),

  /** Notatki do wysyłki – jak w zamówieniach. Pisze każdy dział; edytować/usuwać można swoje (biuro – wszystkie). */
  addNote: protectedProcedure
    .input(
      z.object({
        shipmentId: z.number().int().positive(),
        itemId: z.number().int().positive().optional().nullable(),
        text: z.string().trim().min(1, "Wpisz treść notatki").max(2000),
        who: whoReq,
      })
    )
    .mutation(async ({ ctx, input }) => {
      const role = roleFrom(ctx.req);
      const d = await db();
      const [s] = await d
        .select()
        .from(shipments)
        .where(eq(shipments.id, input.shipmentId))
        .limit(1);
      if (!s) throw new TRPCError({ code: "NOT_FOUND", message: "Nie znaleziono wysyłki" });
      await d.insert(shipmentNotes).values({
        shipmentId: s.id,
        itemId: input.itemId ?? null,
        text: input.text,
        who: input.who,
        role,
      });
      return { ok: true };
    }),
  editNote: protectedProcedure
    .input(
      z.object({
        id: z.number().int().positive(),
        text: z.string().trim().min(1).max(2000),
        who: whoReq,
      })
    )
    .mutation(async ({ ctx, input }) => {
      const role = roleFrom(ctx.req);
      const d = await db();
      const [n] = await d
        .select()
        .from(shipmentNotes)
        .where(eq(shipmentNotes.id, input.id))
        .limit(1);
      if (!n) throw new TRPCError({ code: "NOT_FOUND", message: "Nie znaleziono notatki" });
      if (role !== "biuro" && n.who !== input.who)
        throw new TRPCError({ code: "FORBIDDEN", message: "Edytować można tylko własne notatki" });
      await d
        .update(shipmentNotes)
        .set({ text: input.text, editedAt: new Date() })
        .where(eq(shipmentNotes.id, n.id));
      return { ok: true };
    }),
  deleteNote: protectedProcedure
    .input(z.object({ id: z.number().int().positive(), who: whoReq }))
    .mutation(async ({ ctx, input }) => {
      const role = roleFrom(ctx.req);
      const d = await db();
      const [n] = await d
        .select()
        .from(shipmentNotes)
        .where(eq(shipmentNotes.id, input.id))
        .limit(1);
      if (!n) return { ok: true };
      if (role !== "biuro" && n.who !== input.who)
        throw new TRPCError({ code: "FORBIDDEN", message: "Usunąć można tylko własne notatki" });
      await d.delete(shipmentNotes).where(eq(shipmentNotes.id, n.id));
      return { ok: true };
    }),

  /** Pilne – pozycja do spakowania w pierwszej kolejności. */
  setUrgent: protectedProcedure
    .input(z.object({ itemId: z.number().int().positive(), urgent: z.boolean(), who: whoReq }))
    .mutation(async ({ ctx, input }) => {
      const role = roleFrom(ctx.req);
      requireRole(role, ["biuro"], "oznaczać pilnych");
      const d = await db();
      const { it, s } = await getItem(input.itemId);
      requireOpen(s);
      await d
        .update(shipmentItems)
        .set({ urgent: input.urgent })
        .where(eq(shipmentItems.id, it.id));
      await logEvent({
        shipmentId: s.id,
        itemId: it.id,
        kind: input.urgent ? "oznaczono jako pilne" : "zdjęto „pilne”",
        who: input.who,
        role,
      });
      return { ok: true };
    }),

  /** Kto pakował – może być kilka osób (np. „Ania, Kasia”). */
  setPackers: protectedProcedure
    .input(
      z.object({
        itemId: z.number().int().positive(),
        names: z.array(z.string().trim().min(1).max(40)).max(8),
        who: whoReq,
      })
    )
    .mutation(async ({ ctx, input }) => {
      const role = roleFrom(ctx.req);
      requireRole(role, ["biuro", "magazyn"], "zmieniać, kto pakował");
      const d = await db();
      const { it, s } = await getItem(input.itemId);
      const names = input.names.filter((n, i, a) => a.indexOf(n) === i);
      await d
        .update(shipmentItems)
        .set({ packedBy: names.length ? names.join(", ") : null })
        .where(eq(shipmentItems.id, it.id));
      await logEvent({
        shipmentId: s.id,
        itemId: it.id,
        kind: "pakowali",
        who: input.who,
        role,
        note: names.join(", ") || "—",
      });
      return { ok: true };
    }),

  /** Licznik pakowania: Start. Jedna osoba naraz na pozycję. */
  startPacking: protectedProcedure
    .input(z.object({ itemId: z.number().int().positive(), who: whoReq }))
    .mutation(async ({ ctx, input }) => {
      requireRole(roleFrom(ctx.req), ["biuro", "magazyn"], "pakować wysyłek");
      const d = await db();
      const { it, s } = await getItem(input.itemId);
      requireOpen(s);
      const open = (
        await d
          .select()
          .from(packSessions)
          .where(and(eq(packSessions.itemId, it.id), isNull(packSessions.endedAt)))
          .limit(1)
      )[0];
      if (open) {
        if (open.who === input.who) return { ok: true };
        throw new TRPCError({
          code: "CONFLICT",
          message: `Tę pozycję pakuje już ${open.who} (od ${open.startedAt.toLocaleTimeString("pl-PL", { hour: "2-digit", minute: "2-digit" })}).`,
        });
      }
      await d.insert(packSessions).values({
        shipmentId: s.id,
        itemId: it.id,
        productId: it.productId,
        who: input.who,
        startedAt: new Date(),
        packedAtStart: it.packedCartons,
      });
      return { ok: true };
    }),
  /** Licznik pakowania: Stop – czas i kartony spakowane od Startu idą do statystyk. */
  stopPacking: protectedProcedure
    .input(z.object({ itemId: z.number().int().positive(), who: whoReq }))
    .mutation(async ({ ctx, input }) => {
      requireRole(roleFrom(ctx.req), ["biuro", "magazyn"], "pakować wysyłek");
      const { it } = await getItem(input.itemId);
      return (await closePackSession(it.id, it.packedCartons)) ?? { cartons: 0, seconds: 0 };
    }),
  /** Statystyki pakowania: kto ile, jak szybko; najdłużej pakowane produkty. */
  packStats: protectedProcedure
    .input(z.object({ days: z.number().int().min(1).max(365).default(30) }))
    .query(async ({ input }) => {
      const d = await db();
      const since = new Date(Date.now() - input.days * 86400_000);
      const list = await d.select().from(packSessions).where(gte(packSessions.startedAt, since));
      const prods = await loadProducts();
      const byProd = new Map<number, typeof list>();
      for (const x of list) byProd.set(x.productId, [...(byProd.get(x.productId) ?? []), x]);
      const products = Array.from(byProd.entries())
        .map(([pid, ss]) => ({
          productId: pid,
          name: prods.get(pid)?.namePl ?? "?",
          sessions: ss.filter(x => x.cartons).length,
          cartons: ss.reduce((a, x) => a + (x.cartons ?? 0), 0),
          secPerCarton: secPerCarton(ss),
        }))
        .filter(x => x.secPerCarton != null)
        .sort((a, b) => b.cartons - a.cartons)
        .slice(0, 15);
      return {
        people: statsByPerson(list),
        products,
        overall: secPerCarton(list),
        sessions: list.filter(x => x.cartons).length,
      };
    }),
  /** Etykiety wydrukowane – znacznik z datą i osobą. */
  setPrinted: protectedProcedure
    .input(
      z.object({
        itemId: z.number().int().positive(),
        printed: z.boolean(),
        kind: z.enum(["fba", "dhl"]).default("dhl"),
        who: whoReq,
      })
    )
    .mutation(async ({ ctx, input }) => {
      requireRole(roleFrom(ctx.req), ["biuro", "magazyn"], "oznaczać wydruków");
      const d = await db();
      const { it, s } = await getItem(input.itemId);
      const now = input.printed ? new Date() : null;
      const who = input.printed ? input.who : null;
      await d
        .update(shipmentItems)
        .set(
          input.kind === "fba"
            ? { fbaPrintedAt: now, fbaPrintedBy: who }
            : { labelsPrintedAt: now, labelsPrintedBy: who }
        )
        .where(eq(shipmentItems.id, it.id));
      const K = input.kind.toUpperCase();
      await logEvent({
        shipmentId: s.id,
        itemId: it.id,
        kind: input.printed ? `etykiety ${K} wydrukowane` : `cofnięto wydruk etykiet ${K}`,
        who: input.who,
        role: roleFrom(ctx.req),
      });
      return { ok: true };
    }),

  /** MM (przesunięcie magazynowe) – przeniesione z zamówień: odhacza magazyn przy wysyłce. */
  setMm: protectedProcedure
    .input(z.object({ itemId: z.number().int().positive(), done: z.boolean(), who: whoReq }))
    .mutation(async ({ ctx, input }) => {
      const role = roleFrom(ctx.req);
      requireRole(role, ["biuro", "magazyn"], "oznaczać MM");
      const d = await db();
      const { it, s } = await getItem(input.itemId);
      await d
        .update(shipmentItems)
        .set({
          mmDone: input.done,
          mmBy: input.done ? input.who : null,
          mmAt: input.done ? new Date() : null,
        })
        .where(eq(shipmentItems.id, it.id));
      await logEvent({
        shipmentId: s.id,
        itemId: it.id,
        kind: input.done ? "MM zrobione" : "MM cofnięte",
        who: input.who,
        role,
      });
      return { ok: true };
    }),

  reportProblem: protectedProcedure
    .input(
      z.object({
        itemId: z.number().int().positive(),
        note: z.string().trim().min(2, "Napisz, czego brakuje").max(300),
        who: whoReq,
      })
    )
    .mutation(async ({ ctx, input }) => {
      const role = roleFrom(ctx.req);
      requireRole(role, ["biuro", "magazyn"], "zgłaszać braków");
      const d = await db();
      const { it, s } = await getItem(input.itemId);
      await d
        .update(shipmentItems)
        .set({ problemNote: input.note })
        .where(eq(shipmentItems.id, it.id));
      await logEvent({
        shipmentId: s.id,
        itemId: it.id,
        kind: "brak towaru",
        who: input.who,
        role,
        note: input.note,
      });
      const p = (await d.select().from(products).where(eq(products.id, it.productId)).limit(1))[0];
      await d
        .insert(alerts)
        .values({
          dedupeKey: `ship-problem-${it.id}-${Date.now()}`,
          kind: "problem",
          severity: "high",
          title: `Brak towaru do wysyłki: ${p?.namePl ?? "produkt"}`,
          body: `Zgłosił(a) ${input.who}: ${input.note} · ${s.title} · ${it.cartons} kart.`,
          ean: p?.ean ?? null,
          day: isoDay(new Date()),
        })
        .onConflictDoNothing();
      return { ok: true };
    }),

  clearProblem: protectedProcedure
    .input(z.object({ itemId: z.number().int().positive(), who }))
    .mutation(async ({ ctx, input }) => {
      const role = roleFrom(ctx.req);
      requireRole(role, ["biuro", "magazyn"], "zamykać braków");
      const d = await db();
      const { it, s } = await getItem(input.itemId);
      await d.update(shipmentItems).set({ problemNote: null }).where(eq(shipmentItems.id, it.id));
      await logEvent({
        shipmentId: s.id,
        itemId: it.id,
        kind: "brak rozwiązany",
        who: input.who,
        role,
      });
      return { ok: true };
    }),

  /** Wysyłka wyjechała: cała wysyłka trafia do archiwum (wszystkie kartony liczą się jako spakowane). */
  markShipped: protectedProcedure
    .input(z.object({ id: z.number().int().positive(), who: whoReq }))
    .mutation(async ({ ctx, input }) => {
      const role = roleFrom(ctx.req);
      requireRole(role, ["biuro", "magazyn"], "oznaczać wyjazdu");
      const d = await db();
      const s = await getShipment(input.id);
      requireOpen(s);
      for (const it of await d
        .select()
        .from(shipmentItems)
        .where(eq(shipmentItems.shipmentId, s.id))) {
        const extra = it.cartons - Math.min(it.packedCartons, it.cartons);
        if (extra > 0) {
          await d
            .update(shipmentItems)
            .set({
              packedCartons: it.cartons,
              packedBy: it.packedBy ?? input.who,
              packedAt: new Date(),
            })
            .where(eq(shipmentItems.id, it.id));
          await logEvent({
            shipmentId: s.id,
            itemId: it.id,
            kind: "spakowano",
            cartons: extra,
            who: input.who,
            role,
            note: "przy wyjeździe",
          });
        }
      }
      await d
        .update(shipments)
        .set({ shippedAt: new Date(), shippedBy: input.who })
        .where(eq(shipments.id, s.id));
      const lines = await shipOrderLines(s, input.who, role);
      await logEvent({
        shipmentId: s.id,
        kind: "wyjechało",
        who: input.who,
        role,
        note: lines ? `pozycje zamówień oznaczone jako Wysłane: ${lines}` : null,
      });
      return { ok: true, orderLines: lines };
    }),

  undoShipped: protectedProcedure
    .input(z.object({ id: z.number().int().positive(), who }))
    .mutation(async ({ ctx, input }) => {
      const role = roleFrom(ctx.req);
      requireRole(role, ["biuro", "magazyn"], "cofać wyjazdu");
      const d = await db();
      const s = await getShipment(input.id);
      await d
        .update(shipments)
        .set({ shippedAt: null, shippedBy: null })
        .where(eq(shipments.id, s.id));
      const lines = await unshipOrderLines(s, input.who || null, role);
      await logEvent({
        shipmentId: s.id,
        kind: "cofnięto wyjazd",
        who: input.who,
        role,
        note: lines ? `pozycje zamówień wróciły do poprzedniego etapu: ${lines}` : null,
      });
      return { ok: true, orderLines: lines };
    }),

  setTransport: protectedProcedure
    .input(
      z.object({
        perTruck: z.number().int().min(1).max(60).optional(),
        mondayTrucks: z.number().int().min(1).max(5).optional(),
        date: day.optional(),
        extra: z.number().int().min(0).max(5).optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      requireRole(roleFrom(ctx.req), ["biuro"], "zmieniać transportu");
      const tr = await getTransport();
      if (input.perTruck) tr.perTruck = input.perTruck;
      if (input.mondayTrucks) tr.mondayTrucks = input.mondayTrucks;
      if (input.date && input.extra !== undefined) {
        if (input.extra > 0) tr.extra[input.date] = input.extra;
        else delete tr.extra[input.date];
      }
      const today = isoDay(new Date());
      for (const k of Object.keys(tr.extra)) if (k < today) delete tr.extra[k];
      await setOpt(TRANSPORT_KEY, tr);
      return tr;
    }),

  /** Część FBA z zamówień wysłanych na produkcję: ile zamówiono, zrobiono i ile już jest w wysyłkach. */
  fbaPool: protectedProcedure.query(async () => {
    const d = await db();
    const sent = (await d.select().from(orders).where(eq(orders.status, "wyslane"))).filter(
      o => !o.archivedAt
    );
    if (!sent.length) return [];
    const lines = (
      await d
        .select()
        .from(orderLines)
        .where(
          inArray(
            orderLines.orderId,
            sent.map(o => o.id)
          )
        )
    ).filter(l => l.qtyFba > 0);
    const prods = await loadProducts();
    const items = await d
      .select({
        productId: shipmentItems.productId,
        totalQty: shipmentItems.totalQty,
        createdAt: shipmentItems.createdAt,
        problemNote: shipmentItems.problemNote,
      })
      .from(shipmentItems);
    const byProduct = new Map<
      number,
      {
        productId: number;
        namePl: string;
        ean: string;
        cartonQty: number | null;
        ordered: number;
        produced: number;
        inShipments: number;
        orders: string[];
        since: number;
      }
    >();
    for (const l of lines) {
      const o = sent.find(x => x.id === l.orderId)!;
      const p = prods.get(l.productId);
      if (!p) continue;
      const e = byProduct.get(p.id) ?? {
        productId: p.id,
        namePl: p.namePl,
        ean: p.ean,
        cartonQty: p.cartonQty,
        ordered: 0,
        produced: 0,
        inShipments: 0,
        orders: [],
        since: Infinity,
      };
      e.ordered += l.qtyFba;
      e.produced += Math.min(l.producedQty, l.qtyFba);
      if (!e.orders.includes(o.title)) e.orders.push(o.title);
      e.since = Math.min(e.since, o.sentAt ? o.sentAt.getTime() : 0);
      byProduct.set(p.id, e);
    }
    return Array.from(byProduct.values())
      .map(e => {
        const inShipments = items
          .filter(i => i.productId === e.productId && (i.createdAt?.getTime() ?? 0) >= e.since)
          .reduce((a, i) => a + i.totalQty, 0);
        const toShip = Math.max(0, e.ordered - inShipments);
        return {
          ...e,
          inShipments,
          toShip,
          suggestedCartons: e.cartonQty
            ? Math.floor(
                Math.min(toShip, e.produced - Math.min(e.produced, inShipments)) / e.cartonQty
              )
            : null,
        };
      })
      .sort((a, b) => b.toShip - a.toShip);
  }),

  /** Pulpit: MM do zrobienia w otwartych wysyłkach. */
  mmPending: protectedProcedure.query(async () => {
    const d = await db();
    const open = await d.select().from(shipments).where(isNull(shipments.shippedAt));
    if (!open.length) return [];
    const items = (
      await d
        .select()
        .from(shipmentItems)
        .where(
          inArray(
            shipmentItems.shipmentId,
            open.map(s => s.id)
          )
        )
    ).filter(i => !i.mmDone);
    const prods = await loadProducts();
    return items.map(i => ({
      shipmentId: i.shipmentId,
      title: open.find(s => s.id === i.shipmentId)!.title,
      name: prods.get(i.productId)?.namePl ?? "?",
      cartons: i.cartons,
    }));
  }),
});
