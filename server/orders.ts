import { requireLoginFor } from "./accounts";
import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { and, asc, desc, eq, inArray, isNull } from "drizzle-orm";
import fs from "node:fs";
import path from "node:path";
import type { Express } from "express";
import {
  alerts,
  orderEvents,
  orderLines,
  orderNotes,
  orders,
  products,
  rawMaterials,
  type OrderLineRow,
  type OrderRow,
} from "../drizzle/schema";
import { protectedProcedure, router } from "./_core/trpc";
import { dataDir, getDb } from "./db";
import { getOpt, roleFrom, setOpt, type Role } from "./products";
import { buildProducts } from "./salesLogic";
import { getSalesParams, loadHistory } from "./sales";
import {
  allocateRaw,
  defaultTitle,
  orderProgress,
  orderStage,
  STAGE_LABELS,
  STAGES,
  stageAfterProduction,
  suggestFromShortages,
  type Alloc,
  type Stage,
  isDoneStage,
} from "./ordersLogic";

async function db() {
  const d = await getDb();
  if (!d) throw new Error("Baza danych jest niedostępna");
  return d;
}
function requireRole(role: Role, allowed: Role[], what: string) {
  if (!allowed.includes(role))
    throw new TRPCError({ code: "FORBIDDEN", message: `Rola „${role}” nie może: ${what}.` });
}
/** Dwa listy przewozowe na zamówienie: FBA i DHL. Każdy to jeden PDF (w środku mogą być wszystkie etykiety) i opcjonalny numer. */
type WaybillSlot = {
  number: string | null;
  fileName: string | null;
  fileKey: string | null;
  size: number | null;
  addedAt: string;
  by: string | null;
};
type Waybills = { fba: WaybillSlot | null; dhl: WaybillSlot | null };
const parseWaybills = (s: string): Waybills => {
  try {
    const v = JSON.parse(s);
    return v && !Array.isArray(v) && typeof v === "object"
      ? { fba: v.fba ?? null, dhl: v.dhl ?? null }
      : { fba: null, dhl: null };
  } catch {
    return { fba: null, dhl: null };
  }
};
const filesDir = (orderId: number) => path.join(dataDir(), "pliki", "zamowienia", String(orderId));
const PROBLEM_KEY = "orders.problemReasons";

async function addNote(n: {
  orderId: number;
  lineId?: number | null;
  kind: string;
  text: string;
  who?: string | null;
  role: Role;
}) {
  const d = await db();
  await d.insert(orderNotes).values({
    orderId: n.orderId,
    lineId: n.lineId ?? null,
    kind: n.kind,
    text: n.text,
    who: n.who || null,
    role: n.role,
  });
}
async function getLine(id: number) {
  const d = await db();
  const l = (await d.select().from(orderLines).where(eq(orderLines.id, id)).limit(1))[0];
  if (!l) throw new TRPCError({ code: "NOT_FOUND", message: "Nie znaleziono pozycji" });
  return l;
}
async function getOrder(id: number) {
  const d = await db();
  const o = (await d.select().from(orders).where(eq(orders.id, id)).limit(1))[0];
  if (!o) throw new TRPCError({ code: "NOT_FOUND", message: "Nie znaleziono zamówienia" });
  return o;
}
/** Po wysłaniu na produkcję ilości i pozycje są zablokowane – zmiana tylko przez „Korektę” z powodem. */
async function requireDraft(orderId: number) {
  const o = await getOrder(orderId);
  if (o.status !== "szkic")
    throw new TRPCError({
      code: "BAD_REQUEST",
      message:
        "Zamówienie jest już u produkcji – ilości i pozycje są zablokowane. Użyj „Korekta” (z powodem) albo załóż nowe zamówienie.",
    });
  return o;
}

/** Pobieranie wgranych listów przewozowych (PDF). */
export function registerOrderFileRoutes(app: Express) {
  app.get("/api/pliki/zamowienie/:id/:kind", requireLoginFor(), async (req, res) => {
    try {
      const id = Number(req.params.id);
      const kind = req.params.kind;
      if (!Number.isFinite(id) || (kind !== "fba" && kind !== "dhl")) {
        res.status(400).end();
        return;
      }
      const o = await getOrder(id);
      const slot = parseWaybills(o.waybills)[kind];
      if (!slot?.fileKey) {
        res.status(404).send("Brak pliku");
        return;
      }
      const file = path.join(filesDir(id), path.basename(slot.fileKey));
      if (!fs.existsSync(file)) {
        res.status(404).send("Plik nie istnieje");
        return;
      }
      res.setHeader("Content-Type", "application/pdf");
      res.setHeader(
        "Content-Disposition",
        `inline; filename*=UTF-8''${encodeURIComponent(slot.fileName || `${kind}.pdf`)}`
      );
      fs.createReadStream(file).pipe(res);
    } catch {
      res.status(404).end();
    }
  });
}
const who = z.string().trim().max(80).optional().nullable();

async function logEvent(e: {
  orderId: number;
  lineId?: number | null;
  kind: string;
  qty?: number | null;
  who?: string | null;
  role: Role;
  note?: string | null;
}) {
  const d = await db();
  await d.insert(orderEvents).values({
    orderId: e.orderId,
    lineId: e.lineId ?? null,
    kind: e.kind,
    qty: e.qty ?? null,
    who: e.who || null,
    role: e.role,
    note: e.note ?? null,
  });
}

/**
 * Wylicza dla wszystkich otwartych zamówień przydział surowca (starsze najpierw), postęp i ostrzeżenia.
 * Szkice liczone po wysłanych – żeby planowane zamówienie nie „zabierało” surowca temu, które już jest u produkcji.
 */
export async function computeOrders() {
  return computeAll();
}
export function orderSummaryFor(o: OrderRow, ctx: Awaited<ReturnType<typeof computeAll>>) {
  return orderSummary(o, ctx);
}
async function computeAll() {
  const d = await db();
  const [allOrders, allLines, allProducts, raws] = await Promise.all([
    d.select().from(orders).orderBy(desc(orders.createdAt)),
    d.select().from(orderLines).orderBy(asc(orderLines.position), asc(orderLines.id)),
    d.select().from(products),
    d.select().from(rawMaterials),
  ]);
  const prodById = new Map(allProducts.map(p => [p.id, p]));
  const rawById = new Map(raws.map(r => [r.id, r]));
  const orderKey = (o: OrderRow) =>
    (o.status === "wyslane" ? 0 : 1e13) + (o.sentAt ?? o.createdAt ?? new Date(0)).getTime();
  const orderById = new Map(allOrders.map(o => [o.id, o]));
  const openLines = allLines.filter(l => !isDoneStage(l.stage) && orderById.has(l.orderId));
  const alloc = allocateRaw(
    openLines.map(l => {
      const p = prodById.get(l.productId);
      return {
        id: l.id,
        orderKey: orderKey(orderById.get(l.orderId)!),
        priority: l.priority,
        position: l.position,
        total: l.qtyFba + l.qtyFbm,
        produced: l.producedQty,
        rawId: p?.rawMaterialId ?? null,
        weightG: p?.unitWeightG ?? null,
        problem: l.problemReason ? { qty: l.problemQty } : null,
      };
    }),
    new Map(raws.map(r => [r.id, r.stockKg]))
  );
  return { allOrders, allLines, prodById, rawById, alloc };
}

function lineView(l: OrderLineRow, ctx: Awaited<ReturnType<typeof computeAll>>) {
  const p = ctx.prodById.get(l.productId);
  const raw = p?.rawMaterialId ? ctx.rawById.get(p.rawMaterialId) : undefined;
  const total = l.qtyFba + l.qtyFbm;
  const warnings: string[] = [];
  if (p?.orderBlocked)
    warnings.push(`Nie zamawiamy${p.orderBlockReason ? `: ${p.orderBlockReason}` : ""}`);
  if (raw?.supplyStatus) warnings.push("Uwagi zakupów do surowca");
  if (l.problemReason) warnings.push(`Brak zgłoszony przez produkcję: ${l.problemReason}`);
  return {
    ...l,
    total,
    hasProblem: !!l.problemReason,
    product: p
      ? {
          id: p.id,
          ean: p.ean,
          namePl: p.namePl,
          nameDe: p.nameDe,
          unitWeightG: p.unitWeightG,
          cartonQty: p.cartonQty,
          cartonsPerPallet: p.cartonsPerPallet,
          orderBlocked: p.orderBlocked,
          orderBlockReason: p.orderBlockReason,
          channelFba: p.channelFba,
        }
      : null,
    raw: raw
      ? {
          id: raw.id,
          name: raw.name,
          stockKg: raw.stockKg,
          supplyStatus: raw.supplyStatus,
          supplyNote: raw.supplyNote,
          supplyEta: raw.supplyEta,
        }
      : null,
    alloc:
      ctx.alloc.get(l.id) ??
      (isDoneStage(l.stage)
        ? ({ remaining: 0, possible: 0, needKg: 0, missingKg: 0, status: "done" } as Alloc)
        : undefined),
    cartons: p?.cartonQty ? Math.ceil(total / p.cartonQty) : null,
    warnings,
  };
}

function orderSummary(o: OrderRow, ctx: Awaited<ReturnType<typeof computeAll>>) {
  const lines = ctx.allLines.filter(l => l.orderId === o.id).map(l => lineView(l, ctx));
  const stage = orderStage(
    o.status,
    lines.map(l => l.stage as Stage)
  );
  return {
    ...o,
    waybills: parseWaybills(o.waybills),
    stage,
    stageLabel: STAGE_LABELS[stage],
    lineCount: lines.length,
    qtyFba: lines.reduce((s, l) => s + l.qtyFba, 0),
    qtyFbm: lines.reduce((s, l) => s + l.qtyFbm, 0),
    progress: orderProgress(
      lines.map(l => ({ total: l.total, produced: l.producedQty, alloc: l.alloc }))
    ),
    warningCount: lines.filter(l => l.warnings.length).length,
    problemCount: lines.filter(l => l.problemReason).length,
    canRevert:
      o.status === "wyslane" && lines.every(l => l.producedQty === 0 && l.stage === "do_produkcji"),
    complete: lines.length > 0 && lines.every(l => isDoneStage(l.stage)),
    mmPending: lines.filter(
      l =>
        l.qtyFba > 0 &&
        !l.mmDone &&
        STAGES.indexOf(l.stage as Stage) >= STAGES.indexOf("wyprodukowane")
    ).length,
    lines,
  };
}

const lineInput = z.object({
  productId: z.number().int().positive(),
  qtyFba: z.number().int().min(0).max(1_000_000).optional(),
  qtyFbm: z.number().int().min(0).max(1_000_000).optional(),
  priority: z.boolean().optional(),
  notes: z.string().trim().max(500).optional().nullable(),
});

export const ordersRouter = router({
  list: protectedProcedure.query(async () => {
    const ctx = await computeAll();
    return ctx.allOrders.map(o => {
      const { lines, ...rest } = orderSummary(o, ctx);
      void lines;
      return rest;
    });
  }),

  get: protectedProcedure
    .input(z.object({ id: z.number().int().positive() }))
    .query(async ({ input }) => {
      const ctx = await computeAll();
      const o = ctx.allOrders.find(x => x.id === input.id);
      if (!o) throw new TRPCError({ code: "NOT_FOUND", message: "Nie znaleziono zamówienia" });
      const d = await db();
      const events = await d
        .select()
        .from(orderEvents)
        .where(eq(orderEvents.orderId, o.id))
        .orderBy(desc(orderEvents.at))
        .limit(200);
      const notes = await d
        .select()
        .from(orderNotes)
        .where(eq(orderNotes.orderId, o.id))
        .orderBy(asc(orderNotes.at));
      return {
        ...orderSummary(o, ctx),
        events,
        chat: notes,
        problemReasons: await getOpt<string[]>(PROBLEM_KEY, []),
      };
    }),

  /** Pozycje wszystkich wysłanych zamówień – widok hali produkcyjnej. */
  productionLines: protectedProcedure.query(async () => {
    const ctx = await computeAll();
    const sent = new Map(
      ctx.allOrders.filter(o => o.status === "wyslane" && !o.archivedAt).map(o => [o.id, o])
    );
    const lines = ctx.allLines
      .filter(l => sent.has(l.orderId) && !isDoneStage(l.stage))
      .map(l => ({
        ...lineView(l, ctx),
        order: {
          id: l.orderId,
          title: sent.get(l.orderId)!.title,
          sentAt: sent.get(l.orderId)!.sentAt,
        },
      }));
    return { lines, problemReasons: await getOpt<string[]>(PROBLEM_KEY, []) };
  }),

  /** Zakupy: ile surowca potrzeba na wszystkie otwarte zamówienia, ile jest i ile brakuje. */
  rawNeeds: protectedProcedure.query(async () => {
    const ctx = await computeAll();
    const byRaw = new Map<
      number,
      {
        rawId: number;
        name: string;
        stockKg: number | null;
        supplyStatus: string | null;
        supplyNote: string | null;
        supplyEta: string | null;
        needKg: number;
        needSentKg: number;
        items: Array<{
          orderId: number;
          orderTitle: string;
          productName: string;
          remaining: number;
          needKg: number;
          draft: boolean;
        }>;
        problems: Array<{
          orderId: number;
          orderTitle: string;
          productName: string;
          reason: string;
          qty: number | null;
          by: string | null;
        }>;
      }
    >();
    const noData: Array<{ orderTitle: string; productName: string; reason: string }> = [];
    for (const l of ctx.allLines) {
      const o = ctx.allOrders.find(x => x.id === l.orderId);
      const a = ctx.alloc.get(l.id);
      const p = ctx.prodById.get(l.productId);
      if (!o || !a || !p || a.remaining === 0) continue;
      if (!p.rawMaterialId || a.needKg == null) {
        noData.push({
          orderTitle: o.title,
          productName: p.namePl || p.ean,
          reason: !p.unitWeightG ? "brak wagi produktu" : "brak surowca",
        });
        continue;
      }
      const r = ctx.rawById.get(p.rawMaterialId)!;
      const e = byRaw.get(r.id) ?? {
        rawId: r.id,
        name: r.name,
        stockKg: r.stockKg,
        supplyStatus: r.supplyStatus,
        supplyNote: r.supplyNote,
        supplyEta: r.supplyEta,
        needKg: 0,
        needSentKg: 0,
        items: [],
        problems: [],
      };
      e.needKg += a.needKg;
      if (o.status === "wyslane") e.needSentKg += a.needKg;
      if (l.problemReason)
        e.problems.push({
          orderId: o.id,
          orderTitle: o.title,
          productName: p.namePl || p.ean,
          reason: l.problemReason,
          qty: l.problemQty,
          by: l.problemBy,
        });
      e.items.push({
        orderId: o.id,
        orderTitle: o.title,
        productName: p.namePl || p.ean,
        remaining: a.remaining,
        needKg: a.needKg,
        draft: o.status === "szkic",
      });
      byRaw.set(r.id, e);
    }
    const rows = Array.from(byRaw.values()).map(e => ({
      ...e,
      needKg: Math.round(e.needKg * 10) / 10,
      needSentKg: Math.round(e.needSentKg * 10) / 10,
      missingKg:
        e.stockKg == null ? null : Math.max(0, Math.round((e.needKg - e.stockKg) * 10) / 10),
    }));
    rows.sort(
      (a, b) =>
        b.problems.length - a.problems.length ||
        (b.missingKg ?? -1) - (a.missingKg ?? -1) ||
        a.name.localeCompare(b.name, "pl")
    );
    return { rows, noData };
  }),

  /** Propozycja pozycji z braków (moduł Sprzedaż). */
  suggestFromShortages: protectedProcedure
    .input(z.object({ round: z.boolean() }))
    .query(async ({ input }) => {
      const d = await db();
      const { products: sales } = buildProducts(await loadHistory(), await getSalesParams());
      const byEan = new Map(
        (await d.select().from(products))
          .filter(p => p.status === "active" && p.ean)
          .map(p => [p.ean, p])
      );
      const sugg = suggestFromShortages(
        sales.map(s => ({ ean: s.ean, fbaToShip: s.fbaToShip, fbmToOrder: s.fbmToOrder })),
        input.round
      );
      const salesByEan = new Map(sales.map(s => [s.ean, s]));
      return sugg
        .map(s => {
          const p = byEan.get(s.ean);
          const sp = salesByEan.get(s.ean)!;
          return {
            ...s,
            productId: p?.id ?? null,
            namePl: p?.namePl || sp.namePl,
            catFba: sp.catFba,
            catFbm: sp.catFbm,
            orderBlocked: p?.orderBlocked ?? false,
            orderBlockReason: p?.orderBlockReason ?? null,
            rawFbaToShip: sp.fbaToShip,
            rawFbmToOrder: sp.fbmToOrder,
          };
        })
        .sort((a, b) => b.total - a.total);
    }),

  create: protectedProcedure
    .input(
      z.object({
        title: z.string().trim().max(120).optional(),
        createdBy: who,
        lines: z.array(lineInput).max(500).optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const role = roleFrom(ctx.req);
      requireRole(role, ["biuro"], "zakładać zamówień");
      const d = await db();
      const titles = (await d.select({ t: orders.title }).from(orders)).map(x => x.t);
      const res = await d
        .insert(orders)
        .values({
          title: input.title || defaultTitle(new Date(), titles),
          createdBy: input.createdBy || null,
        })
        .returning({ id: orders.id });
      const id = res[0].id;
      if (input.lines?.length)
        await d.insert(orderLines).values(
          input.lines.map((l, i) => ({
            orderId: id,
            productId: l.productId,
            qtyFba: l.qtyFba ?? 0,
            qtyFbm: l.qtyFbm ?? 0,
            priority: l.priority ?? false,
            notes: l.notes ?? null,
            position: i,
          }))
        );
      await logEvent({
        orderId: id,
        kind: "utworzono",
        who: input.createdBy,
        role,
        note: input.lines?.length ? `${input.lines.length} pozycji` : null,
      });
      return { id };
    }),

  update: protectedProcedure
    .input(
      z.object({
        id: z.number().int().positive(),
        title: z.string().trim().min(1).max(120).optional(),
        notes: z.string().trim().max(2000).nullable().optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      requireRole(roleFrom(ctx.req), ["biuro"], "edytować zamówień");
      const d = await db();
      const { id, ...patch } = input;
      await d.update(orders).set(patch).where(eq(orders.id, id));
      return { ok: true };
    }),

  send: protectedProcedure
    .input(z.object({ id: z.number().int().positive(), who }))
    .mutation(async ({ ctx, input }) => {
      const role = roleFrom(ctx.req);
      requireRole(role, ["biuro"], "wysyłać zamówień do produkcji");
      const d = await db();
      const n = (
        await d
          .select({ id: orderLines.id })
          .from(orderLines)
          .where(eq(orderLines.orderId, input.id))
      ).length;
      if (!n)
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Dodaj chociaż jedną pozycję przed wysłaniem do produkcji",
        });
      await d
        .update(orders)
        .set({ status: "wyslane", sentAt: new Date(), sentBy: input.who || null })
        .where(eq(orders.id, input.id));
      await logEvent({ orderId: input.id, kind: "wyslano", who: input.who, role });
      return { ok: true };
    }),

  remove: protectedProcedure
    .input(z.object({ id: z.number().int().positive() }))
    .mutation(async ({ ctx, input }) => {
      requireRole(roleFrom(ctx.req), ["biuro"], "usuwać zamówień");
      const d = await db();
      const o = (await d.select().from(orders).where(eq(orders.id, input.id)).limit(1))[0];
      if (!o) return { ok: true };
      await d.delete(orderLines).where(eq(orderLines.orderId, o.id));
      await d.delete(orderNotes).where(eq(orderNotes.orderId, o.id));
      try {
        fs.rmSync(filesDir(o.id), { recursive: true, force: true });
      } catch {
        /* brak plików */
      }
      await d.delete(orderEvents).where(eq(orderEvents.orderId, o.id));
      await d.delete(orders).where(eq(orders.id, o.id));
      return { ok: true };
    }),

  addLines: protectedProcedure
    .input(
      z.object({
        orderId: z.number().int().positive(),
        lines: z.array(lineInput).min(1).max(500),
        who,
      })
    )
    .mutation(async ({ ctx, input }) => {
      const role = roleFrom(ctx.req);
      requireRole(role, ["biuro"], "dodawać pozycji");
      await requireDraft(input.orderId);
      const d = await db();
      const existing = await d
        .select()
        .from(orderLines)
        .where(eq(orderLines.orderId, input.orderId));
      let pos = existing.reduce((m, l) => Math.max(m, l.position), -1) + 1;
      await d.insert(orderLines).values(
        input.lines.map(l => ({
          orderId: input.orderId,
          productId: l.productId,
          qtyFba: l.qtyFba ?? 0,
          qtyFbm: l.qtyFbm ?? 0,
          priority: l.priority ?? false,
          notes: l.notes ?? null,
          position: pos++,
        }))
      );
      await logEvent({
        orderId: input.orderId,
        kind: "dodano pozycje",
        qty: input.lines.length,
        who: input.who,
        role,
      });
      return { ok: true };
    }),

  updateLine: protectedProcedure
    .input(
      z.object({
        id: z.number().int().positive(),
        qtyFba: z.number().int().min(0).max(1_000_000).optional(),
        qtyFbm: z.number().int().min(0).max(1_000_000).optional(),
        priority: z.boolean().optional(),
        notes: z.string().trim().max(500).nullable().optional(),
        plannedDate: z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/)
          .nullable()
          .optional(),
        who,
      })
    )
    .mutation(async ({ ctx, input }) => {
      const role = roleFrom(ctx.req);
      const { id, who: by, plannedDate, ...rest } = input;
      if (Object.keys(rest).some(k => (rest as Record<string, unknown>)[k] !== undefined))
        requireRole(role, ["biuro"], "zmieniać ilości i uwag pozycji");
      if (rest.qtyFba !== undefined || rest.qtyFbm !== undefined)
        await requireDraft((await getLine(id)).orderId);
      if (plannedDate !== undefined)
        requireRole(role, ["biuro", "produkcja"], "ustawiać terminu produkcji");
      const d = await db();
      const before = (await d.select().from(orderLines).where(eq(orderLines.id, id)).limit(1))[0];
      if (!before) throw new TRPCError({ code: "NOT_FOUND", message: "Nie znaleziono pozycji" });
      const patch: Record<string, unknown> = Object.fromEntries(
        Object.entries(rest).filter(([, v]) => v !== undefined)
      );
      if (plannedDate !== undefined) patch.plannedDate = plannedDate;
      const total =
        ((patch.qtyFba as number) ?? before.qtyFba) + ((patch.qtyFbm as number) ?? before.qtyFbm);
      // Po zmianie ilości: komplet → „Wyprodukowane”, zwiększona ilość cofa z „Wyprodukowane” do „W produkcji”. Etapów magazynu nie ruszamy.
      if (
        (rest.qtyFba !== undefined || rest.qtyFbm !== undefined) &&
        STAGES.indexOf(before.stage as Stage) < STAGES.indexOf("przyjete")
      ) {
        patch.stage =
          before.producedQty >= total && total > 0
            ? "wyprodukowane"
            : before.producedQty > 0
              ? "w_produkcji"
              : before.stage === "wyprodukowane"
                ? "do_produkcji"
                : before.stage;
      }
      await d.update(orderLines).set(patch).where(eq(orderLines.id, id));
      if (rest.qtyFba !== undefined || rest.qtyFbm !== undefined)
        await logEvent({
          orderId: before.orderId,
          lineId: id,
          kind: "zmiana ilości",
          who: by,
          role,
          note: `${before.qtyFba}+${before.qtyFbm} → ${patch.qtyFba ?? before.qtyFba}+${patch.qtyFbm ?? before.qtyFbm}`,
        });
      if (plannedDate !== undefined)
        await logEvent({
          orderId: before.orderId,
          lineId: id,
          kind: "termin",
          who: by,
          role,
          note: plannedDate ?? "usunięto",
        });
      return { ok: true };
    }),

  removeLine: protectedProcedure
    .input(z.object({ id: z.number().int().positive(), who }))
    .mutation(async ({ ctx, input }) => {
      const role = roleFrom(ctx.req);
      requireRole(role, ["biuro"], "usuwać pozycji");
      const d = await db();
      const l = (await d.select().from(orderLines).where(eq(orderLines.id, input.id)).limit(1))[0];
      if (!l) return { ok: true };
      await requireDraft(l.orderId);
      await d.delete(orderLines).where(eq(orderLines.id, l.id));
      await logEvent({ orderId: l.orderId, kind: "usunięto pozycję", who: input.who, role });
      return { ok: true };
    }),

  /** Produkcja: wpisanie wykonanej partii (można oddawać pozycję w kilku partiach). Ujemna ilość = korekta. */
  addProduced: protectedProcedure
    .input(
      z.object({
        lineId: z.number().int().positive(),
        qty: z
          .number()
          .int()
          .min(-1_000_000)
          .max(1_000_000)
          .refine(v => v !== 0, "Podaj ilość"),
        who: z.string().trim().min(1, "Wpisz, kto wykonał").max(80),
        note: z.string().trim().max(300).optional().nullable(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const role = roleFrom(ctx.req);
      requireRole(role, ["biuro", "produkcja"], "wpisywać wykonania");
      const d = await db();
      const l = (
        await d.select().from(orderLines).where(eq(orderLines.id, input.lineId)).limit(1)
      )[0];
      if (!l) throw new TRPCError({ code: "NOT_FOUND", message: "Nie znaleziono pozycji" });
      const produced = Math.max(0, l.producedQty + input.qty);
      const total = l.qtyFba + l.qtyFbm;
      await d
        .update(orderLines)
        .set({
          producedQty: produced,
          producedBy: input.who,
          stage: stageAfterProduction(l.stage as Stage, produced, total),
        })
        .where(eq(orderLines.id, l.id));
      await logEvent({
        orderId: l.orderId,
        lineId: l.id,
        kind: input.qty > 0 ? "wykonano" : "korekta wykonania",
        qty: input.qty,
        who: input.who,
        role,
        note: input.note,
      });
      await addNote({
        orderId: l.orderId,
        lineId: l.id,
        kind: "produkcja",
        who: input.who,
        role,
        text: `${input.qty > 0 ? `Wykonano ${input.qty} szt.` : `Korekta wykonania: ${input.qty} szt.`} (razem ${produced} z ${total})${input.note ? ` – ${input.note}` : ""}`,
      });
      return { produced, total };
    }),

  /** Zmiana etapu pozycji – kto co może: produkcja do „Wyprodukowane”, magazyn od „Przyjęte” do „Wysłane”. */
  setStage: protectedProcedure
    .input(
      z.object({
        lineIds: z.array(z.number().int().positive()).min(1).max(500),
        stage: z.enum(STAGES),
        who,
      })
    )
    .mutation(async ({ ctx, input }) => {
      const role = roleFrom(ctx.req);
      const idx = STAGES.indexOf(input.stage);
      requireRole(
        role,
        // Produkcja: do „Wysłane na magazyn”; „Przyjęte na magazynie” zaznacza magazyn (i biuro).
        idx <= STAGES.indexOf("do_magazynu") ? ["biuro", "produkcja"] : ["biuro", "magazyn"],
        `ustawiać etapu „${STAGE_LABELS[input.stage]}”`
      );
      const d = await db();
      const ls = await d.select().from(orderLines).where(inArray(orderLines.id, input.lineIds));
      for (const l of ls) {
        const patch: Record<string, unknown> = { stage: input.stage };
        if (input.stage === "przyjete") patch.receivedBy = input.who || null;
        if (input.stage === "spakowane") patch.packedBy = input.who || null;
        if (input.stage === "wyslane") patch.shippedBy = input.who || null;
        await d.update(orderLines).set(patch).where(eq(orderLines.id, l.id));
        await logEvent({
          orderId: l.orderId,
          lineId: l.id,
          kind: `etap: ${STAGE_LABELS[input.stage]}`,
          who: input.who,
          role,
        });
      }
      return { ok: true };
    }),

  /** Dla magazynu: co produkcja wysłała na magazyn i czeka na przyjęcie (bez wchodzenia w Zamówienia). */
  toReceive: protectedProcedure.query(async ({ ctx }) => {
    requireRole(roleFrom(ctx.req), ["biuro", "magazyn", "zakupy"], "widzieć przyjęć z produkcji");
    const d = await db();
    const ls = await d.select().from(orderLines).where(eq(orderLines.stage, "do_magazynu"));
    if (!ls.length) return [];
    const os = await d
      .select({ id: orders.id, title: orders.title, archivedAt: orders.archivedAt })
      .from(orders)
      .where(inArray(orders.id, Array.from(new Set(ls.map(l => l.orderId)))));
    const om = new Map(os.filter(o => !o.archivedAt).map(o => [o.id, o]));
    const ps = await d
      .select({ id: products.id, namePl: products.namePl, ean: products.ean })
      .from(products)
      .where(inArray(products.id, Array.from(new Set(ls.map(l => l.productId)))));
    const pm = new Map(ps.map(p => [p.id, p]));
    return ls
      .filter(l => om.has(l.orderId))
      .map(l => ({
        id: l.id,
        orderId: l.orderId,
        orderTitle: om.get(l.orderId)!.title,
        product: pm.get(l.productId) ?? null,
        qty: l.qtyFba + l.qtyFbm,
        producedQty: l.producedQty,
        priority: l.priority,
      }));
  }),

  /** MM – przesunięcie magazynowe zrobione (towar zdjęty ze stanu). Tylko pozycje z ilością na FBA. */
  setMm: protectedProcedure
    .input(z.object({ lineId: z.number().int().positive(), done: z.boolean(), who }))
    .mutation(async ({ ctx, input }) => {
      const role = roleFrom(ctx.req);
      requireRole(role, ["biuro", "magazyn"], "zaznaczać MM");
      const d = await db();
      const l = (
        await d.select().from(orderLines).where(eq(orderLines.id, input.lineId)).limit(1)
      )[0];
      if (!l) throw new TRPCError({ code: "NOT_FOUND", message: "Nie znaleziono pozycji" });
      if (!l.qtyFba)
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "MM dotyczy tylko pozycji wysyłanych na FBA",
        });
      await d
        .update(orderLines)
        .set({
          mmDone: input.done,
          mmBy: input.done ? input.who || null : null,
          mmAt: input.done ? new Date() : null,
        })
        .where(eq(orderLines.id, l.id));
      await logEvent({
        orderId: l.orderId,
        lineId: l.id,
        kind: input.done ? "MM zrobione" : "MM cofnięte",
        qty: l.qtyFba,
        who: input.who,
        role,
      });
      return { ok: true };
    }),

  /** Listy przewozowe: FBA i DHL – PDF i/lub numer. Można dodać od razu albo później, przy dowolnym etapie. */
  setWaybill: protectedProcedure
    .input(
      z.object({
        orderId: z.number().int().positive(),
        kind: z.enum(["fba", "dhl"]),
        number: z.string().trim().max(80).optional().nullable(),
        file: z
          .object({ name: z.string().max(200), base64: z.string().max(40_000_000) })
          .optional()
          .nullable(),
        who,
      })
    )
    .mutation(async ({ ctx, input }) => {
      const role = roleFrom(ctx.req);
      requireRole(role, ["biuro", "magazyn"], "dodawać listów przewozowych");
      const d = await db();
      const o = await getOrder(input.orderId);
      const wb = parseWaybills(o.waybills);
      const prev = wb[input.kind];
      const slot: WaybillSlot = {
        number: input.number !== undefined ? input.number || null : (prev?.number ?? null),
        fileName: prev?.fileName ?? null,
        fileKey: prev?.fileKey ?? null,
        size: prev?.size ?? null,
        addedAt: new Date().toISOString(),
        by: input.who || null,
      };
      if (input.file) {
        const buf = Buffer.from(input.file.base64, "base64");
        if (buf.subarray(0, 4).toString() !== "%PDF")
          throw new TRPCError({ code: "BAD_REQUEST", message: "To nie jest plik PDF" });
        fs.mkdirSync(filesDir(o.id), { recursive: true });
        const key = `${input.kind}-${Date.now()}.pdf`;
        fs.writeFileSync(path.join(filesDir(o.id), key), buf);
        if (prev?.fileKey) {
          try {
            fs.unlinkSync(path.join(filesDir(o.id), path.basename(prev.fileKey)));
          } catch {
            /* */
          }
        }
        Object.assign(slot, { fileName: input.file.name, fileKey: key, size: buf.length });
      }
      if (!slot.number && !slot.fileKey)
        throw new TRPCError({ code: "BAD_REQUEST", message: "Dodaj plik PDF albo numer listu" });
      wb[input.kind] = slot;
      await d
        .update(orders)
        .set({ waybills: JSON.stringify(wb) })
        .where(eq(orders.id, o.id));
      await logEvent({
        orderId: o.id,
        kind: `list ${input.kind.toUpperCase()}`,
        who: input.who,
        role,
        note: [slot.number, input.file?.name].filter(Boolean).join(" · "),
      });
      return { ok: true };
    }),
  removeWaybill: protectedProcedure
    .input(z.object({ orderId: z.number().int().positive(), kind: z.enum(["fba", "dhl"]), who }))
    .mutation(async ({ ctx, input }) => {
      const role = roleFrom(ctx.req);
      requireRole(role, ["biuro", "magazyn"], "usuwać listów przewozowych");
      const d = await db();
      const o = await getOrder(input.orderId);
      const wb = parseWaybills(o.waybills);
      const prev = wb[input.kind];
      if (prev?.fileKey) {
        try {
          fs.unlinkSync(path.join(filesDir(o.id), path.basename(prev.fileKey)));
        } catch {
          /* */
        }
      }
      wb[input.kind] = null;
      await d
        .update(orders)
        .set({ waybills: JSON.stringify(wb) })
        .where(eq(orders.id, o.id));
      await logEvent({
        orderId: o.id,
        kind: `usunięto list ${input.kind.toUpperCase()}`,
        who: input.who,
        role,
      });
      return { ok: true };
    }),

  /** Czat notatek – widoczny dla wszystkich. */
  addNote: protectedProcedure
    .input(
      z.object({
        orderId: z.number().int().positive(),
        lineId: z.number().int().positive().optional().nullable(),
        text: z.string().trim().min(1, "Wpisz treść notatki").max(2000),
        who: z.string().trim().min(1, "Wpisz swoje imię w „Podpisujesz się jako”").max(80),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const role = roleFrom(ctx.req);
      await getOrder(input.orderId);
      await addNote({
        orderId: input.orderId,
        lineId: input.lineId,
        kind: "notatka",
        text: input.text,
        who: input.who,
        role,
      });
      return { ok: true };
    }),
  editNote: protectedProcedure
    .input(
      z.object({ id: z.number().int().positive(), text: z.string().trim().min(1).max(2000), who })
    )
    .mutation(async ({ ctx, input }) => {
      const role = roleFrom(ctx.req);
      const d = await db();
      const n = (await d.select().from(orderNotes).where(eq(orderNotes.id, input.id)).limit(1))[0];
      if (!n) throw new TRPCError({ code: "NOT_FOUND", message: "Nie znaleziono notatki" });
      if (n.kind !== "notatka")
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Wpisów automatycznych (wykonanie, brak, korekta) nie edytujemy",
        });
      if (role !== "biuro" && n.who !== input.who)
        throw new TRPCError({ code: "FORBIDDEN", message: "Edytować można tylko własne notatki" });
      await d
        .update(orderNotes)
        .set({ text: input.text, editedAt: new Date() })
        .where(eq(orderNotes.id, n.id));
      return { ok: true };
    }),
  deleteNote: protectedProcedure
    .input(z.object({ id: z.number().int().positive(), who }))
    .mutation(async ({ ctx, input }) => {
      const role = roleFrom(ctx.req);
      const d = await db();
      const n = (await d.select().from(orderNotes).where(eq(orderNotes.id, input.id)).limit(1))[0];
      if (!n) return { ok: true };
      if (n.kind !== "notatka")
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Wpisów automatycznych nie usuwamy – zostają w historii",
        });
      if (role !== "biuro" && n.who !== input.who)
        throw new TRPCError({ code: "FORBIDDEN", message: "Usunąć można tylko własne notatki" });
      await d.delete(orderNotes).where(eq(orderNotes.id, n.id));
      return { ok: true };
    }),

  /** Produkcja zgłasza brak (np. surowiec zepsuty). Pozycja robi się czerwona, biuro decyduje (korekta, czekamy, usunięcie). */
  reportProblem: protectedProcedure
    .input(
      z.object({
        lineId: z.number().int().positive(),
        reason: z.string().trim().min(1, "Wybierz albo wpisz powód").max(120),
        qty: z.number().int().min(0).max(1_000_000).optional().nullable(),
        note: z.string().trim().max(500).optional().nullable(),
        who: z.string().trim().min(1, "Wpisz swoje imię").max(80),
        remember: z.boolean().optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const role = roleFrom(ctx.req);
      requireRole(role, ["biuro", "produkcja"], "zgłaszać braków");
      const d = await db();
      const l = await getLine(input.lineId);
      const o = await getOrder(l.orderId);
      const p = (await d.select().from(products).where(eq(products.id, l.productId)).limit(1))[0];
      await d
        .update(orderLines)
        .set({
          problemReason: input.reason,
          problemQty: input.qty ?? null,
          problemNote: input.note || null,
          problemBy: input.who,
          problemAt: new Date(),
        })
        .where(eq(orderLines.id, l.id));
      if (input.remember) {
        const list = await getOpt<string[]>(PROBLEM_KEY, []);
        if (!list.includes(input.reason)) await setOpt(PROBLEM_KEY, [...list, input.reason]);
      }
      const txt = `Zgłoszono brak: ${input.reason}${input.qty ? ` – nie da się zrobić ${input.qty} szt.` : ""}${input.note ? ` (${input.note})` : ""}`;
      await addNote({
        orderId: l.orderId,
        lineId: l.id,
        kind: "brak",
        text: txt,
        who: input.who,
        role,
      });
      await logEvent({
        orderId: l.orderId,
        lineId: l.id,
        kind: "zgłoszono brak",
        qty: input.qty ?? null,
        who: input.who,
        role,
        note: input.reason,
      });
      const raw = p?.rawMaterialId
        ? (
            await d.select().from(rawMaterials).where(eq(rawMaterials.id, p.rawMaterialId)).limit(1)
          )[0]
        : undefined;
      await d
        .insert(alerts)
        .values({
          dedupeKey: `problem-${l.id}-${Date.now()}`,
          kind: "problem",
          severity: "high",
          title: `Brak surowca: ${raw?.name || p?.namePl || "pozycja"}`,
          body: `Zgłosiła produkcja (${input.who}): ${input.reason}${input.qty ? ` · nie da się zrobić ${input.qty} szt.` : ""} · produkt: ${p?.namePl || p?.ean} · ${o.title}`,
          ean: p?.ean ?? null,
          day: new Date().toISOString().slice(0, 10),
        })
        .onConflictDoNothing();
      return { ok: true };
    }),
  clearProblem: protectedProcedure
    .input(
      z.object({
        lineId: z.number().int().positive(),
        note: z.string().trim().max(300).optional().nullable(),
        who,
      })
    )
    .mutation(async ({ ctx, input }) => {
      const role = roleFrom(ctx.req);
      requireRole(role, ["biuro", "produkcja"], "zamykać zgłoszeń braku");
      const d = await db();
      const l = await getLine(input.lineId);
      await d
        .update(orderLines)
        .set({
          problemReason: null,
          problemQty: null,
          problemNote: null,
          problemBy: null,
          problemAt: null,
        })
        .where(eq(orderLines.id, l.id));
      await addNote({
        orderId: l.orderId,
        lineId: l.id,
        kind: "brak",
        text: `Brak rozwiązany${input.note ? `: ${input.note}` : ""}`,
        who: input.who,
        role,
      });
      return { ok: true };
    }),
  saveProblemReasons: protectedProcedure
    .input(z.array(z.string().trim().min(1).max(120)).max(50))
    .mutation(async ({ ctx, input }) => {
      requireRole(roleFrom(ctx.req), ["biuro", "produkcja"], "zmieniać listy powodów");
      await setOpt(PROBLEM_KEY, Array.from(new Set(input)));
      return { ok: true };
    }),

  /** Korekta pozycji po wysłaniu na produkcję – tylko biuro, z obowiązkowym powodem, wpis trafia do czatu. */
  correctLine: protectedProcedure
    .input(
      z.object({
        id: z.number().int().positive(),
        qtyFba: z.number().int().min(0).max(1_000_000).optional(),
        qtyFbm: z.number().int().min(0).max(1_000_000).optional(),
        remove: z.boolean().optional(),
        reason: z.string().trim().min(3, "Wpisz powód korekty").max(300),
        who: z.string().trim().min(1, "Wpisz swoje imię").max(80),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const role = roleFrom(ctx.req);
      requireRole(role, ["biuro"], "robić korekt zamówienia");
      const d = await db();
      const l = await getLine(input.id);
      const p = (await d.select().from(products).where(eq(products.id, l.productId)).limit(1))[0];
      const name = p?.namePl || p?.ean || "pozycja";
      if (input.remove) {
        if (l.producedQty > 0)
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: `Wykonano już ${l.producedQty} szt. – zmniejsz ilość do wykonanej zamiast usuwać pozycję`,
          });
        await d.delete(orderLines).where(eq(orderLines.id, l.id));
        await addNote({
          orderId: l.orderId,
          kind: "korekta",
          text: `Korekta: usunięto pozycję ${name} (${l.qtyFba}+${l.qtyFbm} szt.). Powód: ${input.reason}`,
          who: input.who,
          role,
        });
        await logEvent({
          orderId: l.orderId,
          lineId: l.id,
          kind: "korekta – usunięto pozycję",
          who: input.who,
          role,
          note: input.reason,
        });
        return { ok: true };
      }
      const fba = input.qtyFba ?? l.qtyFba,
        fbm = input.qtyFbm ?? l.qtyFbm,
        total = fba + fbm;
      if (total < l.producedQty)
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: `Nie można zejść poniżej wykonanych ${l.producedQty} szt.`,
        });
      const stage =
        STAGES.indexOf(l.stage as Stage) < STAGES.indexOf("przyjete")
          ? l.producedQty >= total && total > 0
            ? "wyprodukowane"
            : l.producedQty > 0
              ? "w_produkcji"
              : "do_produkcji"
          : l.stage;
      const clear = l.problemReason
        ? {
            problemReason: null,
            problemQty: null,
            problemNote: null,
            problemBy: null,
            problemAt: null,
          }
        : {};
      await d
        .update(orderLines)
        .set({ qtyFba: fba, qtyFbm: fbm, stage: stage as Stage, ...clear })
        .where(eq(orderLines.id, l.id));
      await addNote({
        orderId: l.orderId,
        lineId: l.id,
        kind: "korekta",
        text: `Korekta ${name}: ${l.qtyFba}+${l.qtyFbm} → ${fba}+${fbm} szt. (FBA+FBM). Powód: ${input.reason}${l.problemReason ? " · zgłoszony brak zamknięty" : ""}`,
        who: input.who,
        role,
      });
      await logEvent({
        orderId: l.orderId,
        lineId: l.id,
        kind: "korekta ilości",
        who: input.who,
        role,
        note: `${l.qtyFba}+${l.qtyFbm} → ${fba}+${fbm}: ${input.reason}`,
      });
      return { ok: true };
    }),

  /** Cofnięcie do szkicu – tylko gdy produkcja jeszcze nic nie wpisała. */
  revertToDraft: protectedProcedure
    .input(z.object({ id: z.number().int().positive(), who }))
    .mutation(async ({ ctx, input }) => {
      const role = roleFrom(ctx.req);
      requireRole(role, ["biuro"], "cofać zamówień do szkicu");
      const d = await db();
      const ls = await d.select().from(orderLines).where(eq(orderLines.orderId, input.id));
      if (ls.some(l => l.producedQty > 0 || l.stage !== "do_produkcji"))
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Produkcja już coś wpisała – zamiast cofać, użyj „Korekta” przy pozycji",
        });
      await d
        .update(orders)
        .set({ status: "szkic", sentAt: null, sentBy: null })
        .where(eq(orders.id, input.id));
      await addNote({
        orderId: input.id,
        kind: "korekta",
        text: "Zamówienie cofnięte do szkicu (produkcja jeszcze nie zaczęła)",
        who: input.who,
        role,
      });
      await logEvent({ orderId: input.id, kind: "cofnięto do szkicu", who: input.who, role });
      return { ok: true };
    }),

  /** Archiwum – tylko zakończone zamówienia (wszystkie pozycje wysłane). */
  setArchived: protectedProcedure
    .input(z.object({ id: z.number().int().positive(), archived: z.boolean(), who }))
    .mutation(async ({ ctx, input }) => {
      const role = roleFrom(ctx.req);
      requireRole(role, ["biuro"], "archiwizować zamówień");
      const d = await db();
      if (input.archived) {
        const ls = await d.select().from(orderLines).where(eq(orderLines.orderId, input.id));
        if (!ls.length || ls.some(l => !isDoneStage(l.stage)))
          throw new TRPCError({
            code: "BAD_REQUEST",
            message:
              "Do archiwum trafiają tylko zakończone zamówienia (wszystkie pozycje wysłane). Pomyłkę możesz usunąć.",
          });
      }
      await d
        .update(orders)
        .set({ archivedAt: input.archived ? new Date() : null })
        .where(eq(orders.id, input.id));
      await logEvent({
        orderId: input.id,
        kind: input.archived ? "do archiwum" : "przywrócono z archiwum",
        who: input.who,
        role,
      });
      return { ok: true };
    }),

  /** Imiona wpisywane wcześniej – podpowiedzi przy „kto wykonał / spakował”. */
  names: protectedProcedure.query(async () => {
    const d = await db();
    const rows = await d
      .select({ who: orderEvents.who })
      .from(orderEvents)
      .orderBy(desc(orderEvents.at))
      .limit(500);
    return Array.from(new Set(rows.map(r => r.who).filter((x): x is string => !!x))).slice(0, 40);
  }),
});
