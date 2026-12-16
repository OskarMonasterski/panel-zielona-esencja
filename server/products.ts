import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import {
  appSettings,
  orderLines,
  orders,
  productChanges,
  productReminders,
  products,
  rawMaterials,
  salesHistory,
  shipmentItems,
  salesMonthly,
  type ProductRow,
  type RawMaterialRow,
} from "../drizzle/schema";
import { protectedProcedure, router } from "./_core/trpc";
import { getDb } from "./db";
import seed from "./seed/oldSystem.json";
import {
  csvRowToProduct,
  nameSimilarity,
  normRawName,
  DEFAULT_SUPPLY_STATUSES,
  mergedStock,
  parseCsv,
  prepareOldSystemSeed,
  productIssues,
  rawNameFromProduct,
  slugId,
  toCsv,
  unitsFromRaw,
  type OldProduct,
  type SupplyStatus,
} from "./productsLogic";

/* ---------- Role (do czasu kont: wybierane przełącznikiem „Podgląd jako”) ---------- */
export const ROLES = ["biuro", "magazyn", "produkcja", "zakupy"] as const;
export type Role = (typeof ROLES)[number];
/**
 * Dział, w którym działa osoba.
 * - Konta (serwer): z konta; administrator i kierownik mogą pracować jako inny dział (nagłówek x-panel-role).
 * - Laptop (bez logowania): z wyboru w przeglądarce.
 */
export function roleFrom(req: {
  headers: Record<string, unknown>;
  panelAuth?: { role: string; admin: boolean; manager?: boolean } | null;
}): Role {
  const raw = String(req.headers["x-panel-role"] ?? "").toLowerCase();
  const picked = (ROLES as readonly string[]).includes(raw) ? (raw as Role) : null;
  if (req.panelAuth !== undefined) {
    const a = req.panelAuth;
    if (!a) return "biuro";
    if ((a.admin || a.manager) && picked) return picked;
    return (ROLES as readonly string[]).includes(a.role) ? (a.role as Role) : "biuro";
  }
  return picked ?? "biuro";
}
export function requireRole(role: Role, allowed: Role[], what: string) {
  if (!allowed.includes(role))
    throw new TRPCError({ code: "FORBIDDEN", message: `Rola „${role}” nie może: ${what}.` });
}

async function db() {
  const d = await getDb();
  if (!d) throw new Error("Baza danych jest niedostępna");
  return d;
}

/** Przy pierwszym uruchomieniu wczytuje produkty, surowce i sprzedaż miesięczną ze starej strony. */
export async function seedProductsIfEmpty() {
  const d = await db();
  if ((await d.select({ id: products.id }).from(products).limit(1)).length) return false;
  const prepared = prepareOldSystemSeed(seed.products as OldProduct[]);
  const rawIds = new Map<string, number>();
  for (const r of prepared.rawMaterials) {
    // Stany surowca celowo puste – zespół wpisuje je od nowa (decyzja z 26.11).
    const res = await d
      .insert(rawMaterials)
      .values({ name: r.name, stockKg: null })
      .returning({ id: rawMaterials.id });
    rawIds.set(r.key, res[0].id);
  }
  for (let i = 0; i < prepared.products.length; i += 100) {
    await d
      .insert(products)
      .values(
        prepared.products
          .slice(i, i + 100)
          .map(({ rawKey, ...p }) => ({
            ...p,
            rawMaterialId: rawIds.get(rawKey) ?? null,
            source: "stara strona",
          }))
      );
  }
  const monthly = Object.entries(
    seed.monthly as unknown as Record<string, Record<string, [number, number]>>
  ).flatMap(([ean, h]) =>
    Object.entries(h).map(([month, [fba, fbm]]) => ({
      ean,
      month,
      fba,
      fbm,
      source: "stara strona (Sellasist)",
    }))
  );
  for (let i = 0; i < monthly.length; i += 200)
    await d
      .insert(salesMonthly)
      .values(monthly.slice(i, i + 200))
      .onConflictDoNothing();
  console.log(
    `[Produkty] Wczytano ${prepared.products.length} produktów i ${prepared.rawMaterials.length} surowców ze starej strony.`
  );
  return true;
}

export async function getOpt<T>(key: string, fallback: T): Promise<T> {
  const d = await db();
  const v = (await d.select().from(appSettings).where(eq(appSettings.key, key)).limit(1))[0]?.value;
  try {
    return v ? (JSON.parse(v) as T) : fallback;
  } catch {
    return fallback;
  }
}
export async function setOpt(key: string, value: unknown) {
  const d = await db();
  const v = JSON.stringify(value);
  await d
    .insert(appSettings)
    .values({ key, value: v })
    .onConflictDoUpdate({ target: appSettings.key, set: { value: v, updatedAt: new Date() } });
}
const BLOCK_KEY = "products.blockReasons",
  SUPPLY_KEY = "raw.supplyStatuses";

async function logChanges(
  entity: "product" | "raw",
  entityId: number,
  before: Record<string, unknown>,
  after: Record<string, unknown>,
  who: string
) {
  const d = await db();
  const rows = Object.keys(after)
    .filter(k => k !== "updatedAt" && String(before[k] ?? "") !== String(after[k] ?? ""))
    .map(field => ({
      entity,
      entityId,
      field,
      oldValue: before[field] == null ? null : String(before[field]),
      newValue: after[field] == null ? null : String(after[field]),
      who,
    }));
  if (rows.length) await d.insert(productChanges).values(rows);
  return rows.length;
}

/** Kategorie i sprzedaż 30 dni z ostatniego dnia historii sprzedaży (arkusz „Braki”). */
async function latestSalesByEan() {
  const d = await db();
  const latest = (
    await d
      .select({ day: salesHistory.day })
      .from(salesHistory)
      .orderBy(desc(salesHistory.day))
      .limit(1)
  )[0]?.day;
  const map = new Map<
    string,
    { catFba: string | null; catFbm: string | null; salesFba30: number; salesFbm30: number }
  >();
  if (!latest) return map;
  for (const r of await d.select().from(salesHistory).where(eq(salesHistory.day, latest)))
    map.set(r.ean, {
      catFba: r.catFba,
      catFbm: r.catFbm,
      salesFba30: r.salesFba30,
      salesFbm30: r.salesFbm30,
    });
  return map;
}

function view(
  p: ProductRow,
  raw: RawMaterialRow | undefined,
  sales: ReturnType<
    Map<
      string,
      { catFba: string | null; catFbm: string | null; salesFba30: number; salesFbm30: number }
    >["get"]
  >,
  dup: Set<string>,
  siblings: number
) {
  return {
    ...p,
    rawMaterial: raw
      ? {
          id: raw.id,
          name: raw.name,
          stockKg: raw.stockKg,
          stockUpdatedAt: raw.stockUpdatedAt,
          sharedWith: siblings,
          supplyStatus: raw.supplyStatus,
          supplyNote: raw.supplyNote,
          supplyEta: raw.supplyEta,
          supplyUpdatedAt: raw.supplyUpdatedAt,
          supplyUpdatedBy: raw.supplyUpdatedBy,
        }
      : null,
    unitsFromRaw: unitsFromRaw(raw?.stockKg ?? null, p.unitWeightG),
    catFba: sales?.catFba ?? null,
    catFbm: sales?.catFbm ?? null,
    salesFba30: sales?.salesFba30 ?? null,
    salesFbm30: sales?.salesFbm30 ?? null,
    issues: productIssues(p, raw, dup),
  };
}

const productInput = z.object({
  ean: z.string().trim().max(20).optional(),
  namePl: z.string().trim().max(200).optional(),
  nameDe: z.string().trim().max(200).optional().nullable(),
  qtyPerSet: z.number().int().min(1).max(100).optional(),
  unitWeightG: z.number().positive().max(100000).optional().nullable(),
  vatRate: z.number().int().min(0).max(30).optional(),
  channelFba: z.boolean().optional(),
  channelFbm: z.boolean().optional(),
  cartonQty: z.number().int().min(0).max(10000).optional().nullable(),
  cartonsPerPallet: z.number().int().min(0).max(1000).optional().nullable(),
  rawMaterialId: z.number().int().positive().optional().nullable(),
  newRawMaterialName: z.string().trim().max(200).optional().nullable(),
  notes: z.string().trim().max(2000).optional().nullable(),
  orderBlocked: z.boolean().optional(),
  orderBlockReason: z.string().trim().max(500).optional().nullable(),
  /** Stan surowca w kg wpisany od razu przy produkcie (opcjonalnie). */
  rawStockKg: z.number().min(0).max(1_000_000).optional().nullable(),
});

async function resolveRaw(input: {
  rawMaterialId?: number | null;
  newRawMaterialName?: string | null;
}) {
  if (input.newRawMaterialName) {
    const d = await db();
    const res = await d
      .insert(rawMaterials)
      .values({ name: input.newRawMaterialName })
      .returning({ id: rawMaterials.id });
    return res[0].id;
  }
  return input.rawMaterialId ?? null;
}

export const productsRouter = router({
  list: protectedProcedure.query(async () => {
    await seedProductsIfEmpty();
    const d = await db();
    // Braki zgłoszone przez produkcję = brak surowca → pokazujemy przy surowcu (dla zakupów)
    const probLines = (await d.select().from(orderLines)).filter(
      l => l.problemReason && l.stage !== "wyslane"
    );
    const orderTitles = new Map(
      (await d.select({ id: orders.id, title: orders.title }).from(orders)).map(o => [
        o.id,
        o.title,
      ])
    );
    const prodRaw = new Map(
      (
        await d
          .select({
            id: products.id,
            rawMaterialId: products.rawMaterialId,
            namePl: products.namePl,
            ean: products.ean,
          })
          .from(products)
      ).map(p => [p.id, p])
    );
    const problemsByRaw = new Map<
      number,
      Array<{
        orderId: number;
        orderTitle: string;
        productName: string;
        ean: string;
        reason: string;
        qty: number | null;
        by: string | null;
        at: Date | null;
      }>
    >();
    for (const l of probLines) {
      const pr = prodRaw.get(l.productId);
      if (!pr?.rawMaterialId) continue;
      const arr = problemsByRaw.get(pr.rawMaterialId) ?? [];
      arr.push({
        orderId: l.orderId,
        orderTitle: orderTitles.get(l.orderId) ?? "",
        productName: pr.namePl || pr.ean,
        ean: pr.ean,
        reason: l.problemReason!,
        qty: l.problemQty,
        by: l.problemBy,
        at: l.problemAt,
      });
      problemsByRaw.set(pr.rawMaterialId, arr);
    }
    const openRem = (await d.select().from(productReminders))
      .filter(r => !r.doneAt)
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
    const nextRem = new Map<number, { dueDate: string; note: string | null }>();
    for (const r of openRem)
      if (!nextRem.has(r.productId)) nextRem.set(r.productId, { dueDate: r.dueDate, note: r.note });
    const [all, raws, sales, monthly] = await Promise.all([
      d.select().from(products).orderBy(asc(products.namePl)),
      d.select().from(rawMaterials),
      latestSalesByEan(),
      d.select().from(salesMonthly).orderBy(asc(salesMonthly.month)),
    ]);
    const rawById = new Map(raws.map(r => [r.id, r]));
    const counts = new Map<string, number>();
    for (const p of all.filter(x => x.status === "active" && x.ean.trim()))
      counts.set(p.ean, (counts.get(p.ean) ?? 0) + 1);
    const dup = new Set(
      Array.from(counts)
        .filter(([, n]) => n > 1)
        .map(([e]) => e)
    );
    const usage = new Map<number, number>();
    for (const p of all)
      if (p.rawMaterialId) usage.set(p.rawMaterialId, (usage.get(p.rawMaterialId) ?? 0) + 1);
    const months = Array.from(new Set(monthly.map(m => m.month)))
      .sort()
      .slice(-6);
    const spark = new Map<string, number[]>();
    for (const m of monthly) {
      if (!months.includes(m.month)) continue;
      const arr = spark.get(m.ean) ?? months.map(() => 0);
      arr[months.indexOf(m.month)] = m.fba + m.fbm;
      spark.set(m.ean, arr);
    }
    return {
      months,
      products: all.map(p => ({
        ...view(
          p,
          p.rawMaterialId ? rawById.get(p.rawMaterialId) : undefined,
          sales.get(p.ean),
          dup,
          p.rawMaterialId ? (usage.get(p.rawMaterialId) ?? 1) - 1 : 0
        ),
        spark: spark.get(p.ean) ?? null,
        nextReminder: nextRem.get(p.id) ?? null,
      })),
      rawMaterials: raws
        .map(r => ({
          ...r,
          productCount: usage.get(r.id) ?? 0,
          productionProblems: problemsByRaw.get(r.id) ?? [],
        }))
        .sort((a, b) => a.name.localeCompare(b.name, "pl")),
      blockReasons: await getOpt<string[]>(BLOCK_KEY, []),
      supplyStatuses: await getOpt<SupplyStatus[]>(SUPPLY_KEY, DEFAULT_SUPPLY_STATUSES),
    };
  }),

  get: protectedProcedure
    .input(z.object({ id: z.number().int().positive() }))
    .query(async ({ input }) => {
      const d = await db();
      const p = (await d.select().from(products).where(eq(products.id, input.id)).limit(1))[0];
      if (!p) throw new TRPCError({ code: "NOT_FOUND", message: "Nie znaleziono produktu" });
      const raw = p.rawMaterialId
        ? (
            await d.select().from(rawMaterials).where(eq(rawMaterials.id, p.rawMaterialId)).limit(1)
          )[0]
        : undefined;
      const siblings = p.rawMaterialId
        ? await d
            .select({ id: products.id, namePl: products.namePl, unitWeightG: products.unitWeightG })
            .from(products)
            .where(eq(products.rawMaterialId, p.rawMaterialId))
        : [];
      const changes = await d
        .select()
        .from(productChanges)
        .where(eq(productChanges.entityId, p.id))
        .orderBy(desc(productChanges.at))
        .limit(50);
      const monthly = await d
        .select()
        .from(salesMonthly)
        .where(eq(salesMonthly.ean, p.ean))
        .orderBy(asc(salesMonthly.month));
      const daily = await d
        .select({
          day: salesHistory.day,
          fba: salesHistory.salesFba30,
          fbm: salesHistory.salesFbm30,
        })
        .from(salesHistory)
        .where(eq(salesHistory.ean, p.ean))
        .orderBy(asc(salesHistory.day));
      const sales = (await latestSalesByEan()).get(p.ean);
      const lastDay = daily[daily.length - 1]?.day;
      const last = lastDay
        ? (
            await d
              .select()
              .from(salesHistory)
              .where(and(eq(salesHistory.ean, p.ean), eq(salesHistory.day, lastDay)))
              .limit(1)
          )[0]
        : undefined;
      const stock = last
        ? {
            day: last.day,
            availFba: last.availFba,
            inboundFba: last.inboundFba,
            reservedFba: last.reservedFba,
            stockFbm: last.stockFbm,
          }
        : null;
      return {
        ...view(p, raw, sales, new Set(), siblings.length - 1),
        stock,
        siblings: siblings.filter(s => s.id !== p.id),
        changes: changes.filter(c => c.entity === "product"),
        monthly,
        daily,
      };
    }),

  create: protectedProcedure
    .input(
      productInput.refine(v => !!(v.namePl?.trim() || v.ean?.trim()), {
        message: "Wpisz chociaż nazwę albo EAN – resztę możesz uzupełnić później",
      })
    )
    .mutation(async ({ ctx, input }) => {
      const role = roleFrom(ctx.req);
      requireRole(role, ["biuro"], "dodawać produktów");
      const d = await db();
      const { newRawMaterialName, rawStockKg, ...rest } = input;
      const data = {
        ...rest,
        ean: rest.ean ?? "",
        namePl: rest.namePl ?? "",
        qtyPerSet: rest.qtyPerSet ?? 1,
        vatRate: rest.vatRate ?? 7,
        channelFba: rest.channelFba ?? false,
        channelFbm: rest.channelFbm ?? false,
      };
      // Bez wybranego surowca zakładamy własny surowiec produktu (nazwa z produktu) – wystarczy wpisać kg.
      const rawMaterialId =
        (await resolveRaw(input)) ??
        (
          await d
            .insert(rawMaterials)
            .values({
              name: rawNameFromProduct(input.namePl || `Surowiec ${input.ean ?? ""}`.trim()),
            })
            .returning({ id: rawMaterials.id })
        )[0].id;
      if (rawStockKg != null)
        await d
          .update(rawMaterials)
          .set({ stockKg: rawStockKg, stockUpdatedAt: new Date(), stockUpdatedBy: role })
          .where(eq(rawMaterials.id, rawMaterialId));
      const res = await d
        .insert(products)
        .values({ ...data, rawMaterialId, source: "panel" })
        .returning({ id: products.id });
      await d
        .insert(productChanges)
        .values({
          entity: "product",
          entityId: res[0].id,
          field: "utworzono",
          newValue: input.namePl || input.ean || "",
          who: role,
        });
      return { id: res[0].id };
    }),

  update: protectedProcedure
    .input(productInput.partial().extend({ id: z.number().int().positive() }))
    .mutation(async ({ ctx, input }) => {
      const role = roleFrom(ctx.req);
      requireRole(role, ["biuro"], "edytować produktów");
      const d = await db();
      const before = (await d.select().from(products).where(eq(products.id, input.id)).limit(1))[0];
      if (!before) throw new TRPCError({ code: "NOT_FOUND", message: "Nie znaleziono produktu" });
      const { id, newRawMaterialName, rawStockKg, ...patch } = input;
      const next: Record<string, unknown> = { ...patch };
      if (patch.orderBlocked === false) next.orderBlockReason = null;
      if (newRawMaterialName || input.rawMaterialId !== undefined)
        next.rawMaterialId = await resolveRaw(input);
      await d.update(products).set(next).where(eq(products.id, id));
      const changed = await logChanges("product", id, before, next, role);
      return { changed };
    }),

  setStatus: protectedProcedure
    .input(z.object({ id: z.number().int().positive(), status: z.enum(["active", "archived"]) }))
    .mutation(async ({ ctx, input }) => {
      const role = roleFrom(ctx.req);
      requireRole(role, ["biuro"], "archiwizować produktów");
      const d = await db();
      const before = (await d.select().from(products).where(eq(products.id, input.id)).limit(1))[0];
      await d.update(products).set({ status: input.status }).where(eq(products.id, input.id));
      await logChanges("product", input.id, before ?? {}, { status: input.status }, role);
      return { ok: true };
    }),

  /**
   * Usunięcie produktu z Menedżera. Tylko gdy nie ma go w żadnym zamówieniu ani wysyłce
   * (inaczej historia by się rozjechała) – wtedy podpowiadamy archiwizację.
   * Sprzedaż z arkusza zostaje (to dane z arkusza „Braki”), znika karta, przypomnienia i historia zmian.
   */
  remove: protectedProcedure
    .input(z.object({ id: z.number().int().positive() }))
    .mutation(async ({ ctx, input }) => {
      const role = roleFrom(ctx.req);
      requireRole(role, ["biuro"], "usuwać produktów");
      const d = await db();
      const p = (await d.select().from(products).where(eq(products.id, input.id)).limit(1))[0];
      if (!p) return { ok: true };
      const inOrders = (await d.select({ id: orderLines.id }).from(orderLines).where(eq(orderLines.productId, p.id))).length;
      const inShipments = (await d.select({ id: shipmentItems.id }).from(shipmentItems).where(eq(shipmentItems.productId, p.id))).length;
      if (inOrders || inShipments) {
        const parts = [inOrders && `${inOrders} poz. zamówień`, inShipments && `${inShipments} poz. wysyłek`].filter(Boolean).join(" i ");
        throw new TRPCError({ code: "BAD_REQUEST", message: `Produkt jest użyty w historii (${parts}) – nie można go usunąć. Zarchiwizuj go: zniknie z list, a historia zostanie.` });
      }
      await d.delete(productReminders).where(eq(productReminders.productId, p.id));
      await d.delete(productChanges).where(and(eq(productChanges.entity, "product"), eq(productChanges.entityId, p.id)));
      await d.delete(products).where(eq(products.id, p.id));
      return { ok: true, name: p.namePl };
    }),

  updateRaw: protectedProcedure
    .input(
      z.object({
        id: z.number().int().positive(),
        name: z.string().trim().min(2).max(200).optional(),
        stockKg: z.number().min(0).max(1_000_000).nullable().optional(),
        notes: z.string().max(2000).nullable().optional(),
        who: z.string().trim().max(60).nullable().optional(),
      })
    )
    .mutation(async ({ ctx, input: rawInput }) => {
      const role = roleFrom(ctx.req);
      const { who, ...input } = rawInput;
      requireRole(
        role,
        input.name !== undefined ? ["biuro"] : ["biuro", "zakupy", "produkcja"],
        input.name !== undefined ? "zmieniać nazw surowców" : "zmieniać stanów surowca"
      );
      const d = await db();
      const before = (
        await d.select().from(rawMaterials).where(eq(rawMaterials.id, input.id)).limit(1)
      )[0];
      if (!before) throw new TRPCError({ code: "NOT_FOUND", message: "Nie znaleziono surowca" });
      const { id, ...patch } = input;
      const next: Record<string, unknown> = { ...patch };
      if (patch.stockKg !== undefined) {
        next.stockUpdatedAt = new Date();
        next.stockUpdatedBy = who ? `${who} (${role})` : role;
      }
      await d.update(rawMaterials).set(next).where(eq(rawMaterials.id, id));
      await logChanges("raw", id, before, patch, who ? `${who} (${role})` : role);
      return { ok: true };
    }),

  createRaw: protectedProcedure
    .input(
      z.object({
        name: z.string().trim().min(2).max(200),
        stockKg: z.number().min(0).nullable().optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const role = roleFrom(ctx.req);
      requireRole(role, ["biuro", "zakupy"], "dodawać surowców");
      const d = await db();
      const res = await d
        .insert(rawMaterials)
        .values({
          name: input.name,
          stockKg: input.stockKg ?? null,
          stockUpdatedAt: input.stockKg != null ? new Date() : null,
          stockUpdatedBy: input.stockKg != null ? role : null,
        })
        .returning({ id: rawMaterials.id });
      return { id: res[0].id };
    }),

  /** Wstrzymanie / wznowienie zamawiania produktu z powodem. */
  /**
   * „Nie zamawiamy” razem z przypomnieniem – jedna funkcja: powód + kiedy sprawdzić ponownie.
   * Wznowienie zamawiania zamyka otwarte przypomnienia; zmiana daty podmienia przypomnienie.
   */
  setOrderBlock: protectedProcedure
    .input(
      z.object({
        id: z.number().int().positive(),
        blocked: z.boolean(),
        reason: z.string().trim().max(500).optional().nullable(),
        remindAt: z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/)
          .nullable()
          .optional(),
        who: z.string().trim().max(80).optional().nullable(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const role = roleFrom(ctx.req);
      requireRole(role, ["biuro"], "wstrzymywać zamawiania");
      const d = await db();
      const before = (await d.select().from(products).where(eq(products.id, input.id)).limit(1))[0];
      if (!before) throw new TRPCError({ code: "NOT_FOUND", message: "Nie znaleziono produktu" });
      const next = {
        orderBlocked: input.blocked,
        orderBlockReason: input.blocked ? (input.reason ?? before.orderBlockReason ?? null) : null,
      };
      await d.update(products).set(next).where(eq(products.id, input.id));
      await logChanges("product", input.id, before, next, input.who || role);
      const open = (
        await d.select().from(productReminders).where(eq(productReminders.productId, input.id))
      ).filter(r => !r.doneAt);
      if (!input.blocked || input.remindAt !== undefined)
        for (const r of open)
          await d
            .update(productReminders)
            .set({ doneAt: new Date() })
            .where(eq(productReminders.id, r.id));
      if (input.blocked && input.remindAt) {
        await d
          .insert(productReminders)
          .values({
            productId: input.id,
            dueDate: input.remindAt,
            note: `Sprawdzić, czy dalej „Nie zamawiamy”${next.orderBlockReason ? ` (${next.orderBlockReason})` : ""}`,
            createdBy: input.who || null,
          });
        await d
          .insert(productChanges)
          .values({
            entity: "product",
            entityId: input.id,
            field: "przypomnienie",
            newValue: input.remindAt,
            who: input.who || role,
          });
      }
      return { ok: true };
    }),

  /** Łączenie zdublowanych surowców: produkty przechodzą do surowca docelowego, stany się sumują. */
  mergeRaw: protectedProcedure
    .input(
      z.object({
        targetId: z.number().int().positive(),
        sourceIds: z.array(z.number().int().positive()).min(1).max(50),
        name: z.string().trim().min(2).max(200).optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const role = roleFrom(ctx.req);
      requireRole(role, ["biuro", "zakupy"], "łączyć surowców");
      const d = await db();
      const ids = Array.from(new Set([input.targetId, ...input.sourceIds]));
      const rows = await d.select().from(rawMaterials).where(inArray(rawMaterials.id, ids));
      const target = rows.find(r => r.id === input.targetId);
      if (!target || rows.length !== ids.length)
        throw new TRPCError({ code: "NOT_FOUND", message: "Nie znaleziono któregoś surowca" });
      const sources = rows.filter(r => r.id !== target.id);
      if (!sources.length)
        throw new TRPCError({ code: "BAD_REQUEST", message: "Zaznacz co najmniej dwa surowce" });
      const stockKg = mergedStock(rows.map(r => r.stockKg));
      const name = input.name || target.name;
      await d
        .update(products)
        .set({ rawMaterialId: target.id })
        .where(
          inArray(
            products.rawMaterialId,
            sources.map(s => s.id)
          )
        );
      await d
        .update(rawMaterials)
        .set({
          name,
          stockKg,
          stockUpdatedAt: stockKg != target.stockKg ? new Date() : target.stockUpdatedAt,
          stockUpdatedBy: stockKg != target.stockKg ? role : target.stockUpdatedBy,
        })
        .where(eq(rawMaterials.id, target.id));
      await d.delete(rawMaterials).where(
        inArray(
          rawMaterials.id,
          sources.map(s => s.id)
        )
      );
      await d
        .insert(productChanges)
        .values({
          entity: "raw",
          entityId: target.id,
          field: "połączono",
          oldValue: sources
            .map(s => `${s.name}${s.stockKg != null ? ` (${s.stockKg} kg)` : ""}`)
            .join(", "),
          newValue: `${name}${stockKg != null ? ` (${stockKg} kg)` : ""}`,
          who: role,
        });
      return { id: target.id, stockKg, merged: sources.length };
    }),

  /** Zakupy: dostępność surowca (status z własnej listy, komentarz, przewidywana dostawa). */
  setSupply: protectedProcedure
    .input(
      z.object({
        id: z.number().int().positive(),
        status: z.string().max(40).nullable(),
        note: z.string().trim().max(500).nullable().optional(),
        eta: z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/)
          .nullable()
          .optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const role = roleFrom(ctx.req);
      requireRole(role, ["biuro", "zakupy"], "zmieniać dostępności surowca");
      const d = await db();
      const before = (
        await d.select().from(rawMaterials).where(eq(rawMaterials.id, input.id)).limit(1)
      )[0];
      if (!before) throw new TRPCError({ code: "NOT_FOUND", message: "Nie znaleziono surowca" });
      const next = input.status
        ? {
            supplyStatus: input.status,
            supplyNote: input.note || null,
            supplyEta: input.eta || null,
          }
        : { supplyStatus: null, supplyNote: null, supplyEta: null };
      await d
        .update(rawMaterials)
        .set({ ...next, supplyUpdatedAt: new Date(), supplyUpdatedBy: role })
        .where(eq(rawMaterials.id, input.id));
      await logChanges("raw", input.id, before, next, role);
      return { ok: true };
    }),

  /** Własne listy: powody wstrzymania zamawiania (biuro) i statusy dostępności surowca (biuro, zakupy). */
  saveBlockReasons: protectedProcedure
    .input(z.array(z.string().trim().min(1).max(80)).max(50))
    .mutation(async ({ ctx, input }) => {
      requireRole(roleFrom(ctx.req), ["biuro"], "zmieniać listy powodów");
      await setOpt(BLOCK_KEY, Array.from(new Set(input)));
      return { ok: true };
    }),
  /** Import stanów z listy Subiekta GT: podgląd dopasowań (zapamiętane pary, ta sama nazwa, podobne nazwy). */
  subiektPreview: protectedProcedure
    .input(
      z.object({
        rows: z
          .array(
            z.object({ name: z.string().trim().min(1).max(300), stock: z.number().nullable() })
          )
          .min(1)
          .max(5000),
      })
    )
    .mutation(async ({ input }) => {
      const d = await db();
      const raws = await d.select().from(rawMaterials);
      const usedBy = new Map<number, number>();
      for (const p of await d
        .select({ rawMaterialId: products.rawMaterialId, status: products.status })
        .from(products))
        if (p.rawMaterialId && p.status === "active")
          usedBy.set(p.rawMaterialId, (usedBy.get(p.rawMaterialId) ?? 0) + 1);
      return input.rows.map(r => {
        const saved = raws.find(x => x.subiektName === r.name);
        const exact = saved ?? raws.find(x => normRawName(x.name) === normRawName(r.name));
        const suggestions = raws
          .map(x => ({
            id: x.id,
            name: x.name,
            score: nameSimilarity(r.name, x.name),
            products: usedBy.get(x.id) ?? 0,
          }))
          .filter(x => x.score >= 0.55)
          .sort((a, b) => b.score - a.score || b.products - a.products)
          .slice(0, 4);
        const nz = /\bNZ\b/.test(r.name);
        return {
          name: r.name,
          stock: r.stock,
          nz,
          match: exact
            ? {
                id: exact.id,
                name: exact.name,
                stockKg: exact.stockKg,
                how: saved ? ("zapamiętane" as const) : ("ta sama nazwa" as const),
                products: usedBy.get(exact.id) ?? 0,
              }
            : null,
          suggestions,
        };
      });
    }),
  subiektApply: protectedProcedure
    .input(
      z.object({
        items: z
          .array(
            z.object({
              rawId: z.number().int().positive(),
              subiektName: z.string().max(300),
              stockKg: z.number().min(0).max(10_000_000),
            })
          )
          .min(1)
          .max(5000),
        who: z.string().trim().max(80).optional().nullable(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const role = roleFrom(ctx.req);
      requireRole(role, ["biuro", "zakupy", "produkcja"], "zmieniać stanów surowca");
      const d = await db();
      const by = `${input.who ? `${input.who} ` : ""}(Subiekt)`;
      let changed = 0;
      for (const it of input.items) {
        const before = (
          await d.select().from(rawMaterials).where(eq(rawMaterials.id, it.rawId)).limit(1)
        )[0];
        if (!before) continue;
        await d
          .update(rawMaterials)
          .set({
            stockKg: it.stockKg,
            stockUpdatedAt: new Date(),
            stockUpdatedBy: by,
            subiektName: it.subiektName,
          })
          .where(eq(rawMaterials.id, it.rawId));
        if (before.stockKg !== it.stockKg) {
          changed++;
          await logChanges("raw", it.rawId, before, { stockKg: it.stockKg }, by);
        }
      }
      return { saved: input.items.length, changed };
    }),
  saveSupplyStatuses: protectedProcedure
    .input(
      z
        .array(
          z.object({
            id: z.string().max(40).optional(),
            label: z.string().trim().min(1).max(60),
            tone: z.enum(["red", "orange", "blue", "green", "gray"]),
          })
        )
        .max(30)
    )
    .mutation(async ({ ctx, input }) => {
      requireRole(roleFrom(ctx.req), ["biuro", "zakupy"], "zmieniać statusów dostępności");
      const out: SupplyStatus[] = [];
      for (const st of input)
        out.push({
          id:
            st.id ||
            slugId(
              st.label,
              out.map(o => o.id)
            ),
          label: st.label,
          tone: st.tone,
        });
      await setOpt(SUPPLY_KEY, out);
      return out;
    }),

  rawHistory: protectedProcedure
    .input(z.object({ id: z.number().int().positive() }))
    .query(async ({ input }) => {
      const d = await db();
      return (
        await d
          .select()
          .from(productChanges)
          .where(eq(productChanges.entityId, input.id))
          .orderBy(desc(productChanges.at))
          .limit(30)
      ).filter(c => c.entity === "raw");
    }),

  exportCsv: protectedProcedure
    .input(z.object({ ids: z.array(z.number().int()).optional() }).optional())
    .query(async ({ input }) => {
      const d = await db();
      const all = input?.ids?.length
        ? await d.select().from(products).where(inArray(products.id, input.ids))
        : await d.select().from(products).orderBy(asc(products.namePl));
      const raws = new Map((await d.select().from(rawMaterials)).map(r => [r.id, r]));
      return toCsv(
        all.map(p => {
          const r = p.rawMaterialId ? raws.get(p.rawMaterialId) : undefined;
          return {
            ...p,
            rawMaterial: r?.name ?? "",
            rawStockKg: r?.stockKg ?? "",
            status: p.status === "active" ? "aktywny" : "zarchiwizowany",
          };
        })
      );
    }),

  /** Import CSV: najpierw podgląd zmian, potem zatwierdzenie. Dopasowanie po EAN; nowe EAN-y = nowe produkty. */
  importCsv: protectedProcedure
    .input(z.object({ csv: z.string().max(5_000_000), apply: z.boolean() }))
    .mutation(async ({ ctx, input }) => {
      const role = roleFrom(ctx.req);
      requireRole(role, ["biuro"], "importować produktów");
      const d = await db();
      const rows = parseCsv(input.csv).map(csvRowToProduct);
      const all = await d.select().from(products);
      const byEan = new Map(all.map(p => [p.ean, p]));
      const raws = await d.select().from(rawMaterials);
      const rawByName = new Map(raws.map(r => [r.name.toLocaleLowerCase("pl-PL"), r]));
      const result = {
        created: 0,
        updated: 0,
        unchanged: 0,
        skipped: 0,
        errors: [] as string[],
        preview: [] as Array<{
          ean: string;
          name: string;
          action: "nowy" | "zmiana" | "bez zmian" | "pominięty";
          fields: string[];
        }>,
      };
      for (let i = 0; i < rows.length; i++) {
        const r = rows[i];
        if (!r.ean) {
          result.skipped++;
          result.errors.push(`Wiersz ${i + 2}: brak EAN`);
          continue;
        }
        const existing = byEan.get(r.ean);
        const { rawMaterial, rawStockKg, ...fields } = r;
        const patch = Object.fromEntries(
          Object.entries(fields).filter(([k, v]) => v !== undefined && k !== "ean")
        ) as Record<string, unknown>;
        if (!existing) {
          result.created++;
          result.preview.push({
            ean: r.ean,
            name: r.namePl || "(bez nazwy)",
            action: "nowy",
            fields: Object.keys(patch),
          });
          if (input.apply) {
            const rawName = rawMaterial || rawNameFromProduct(r.namePl || `Surowiec ${r.ean}`);
            const rawId =
              (rawMaterial
                ? rawByName.get(rawMaterial.toLocaleLowerCase("pl-PL"))?.id
                : undefined) ??
              (
                await d
                  .insert(rawMaterials)
                  .values({
                    name: rawName,
                    stockKg: rawStockKg ?? null,
                    stockUpdatedAt: rawStockKg != null ? new Date() : null,
                    stockUpdatedBy: rawStockKg != null ? role : null,
                  })
                  .returning({ id: rawMaterials.id })
              )[0].id;
            const res = await d
              .insert(products)
              .values({
                ean: r.ean,
                namePl: r.namePl ?? "",
                nameDe: r.nameDe ?? null,
                qtyPerSet: r.qtyPerSet ?? 1,
                unitWeightG: r.unitWeightG ?? null,
                vatRate: r.vatRate ?? 7,
                channelFba: r.channelFba ?? false,
                channelFbm: r.channelFbm ?? true,
                cartonQty: r.cartonQty ?? null,
                cartonsPerPallet: r.cartonsPerPallet ?? null,
                rawMaterialId: rawId,
                notes: r.notes ?? null,
                orderBlocked: r.orderBlocked ?? false,
                orderBlockReason: r.orderBlockReason ?? null,
                source: "import CSV",
              })
              .returning({ id: products.id });
            await d
              .insert(productChanges)
              .values({
                entity: "product",
                entityId: res[0].id,
                field: "utworzono (import CSV)",
                newValue: r.namePl || r.ean,
                who: role,
              });
          }
          continue;
        }
        const diff = Object.keys(patch).filter(
          k => String((existing as Record<string, unknown>)[k] ?? "") !== String(patch[k] ?? "")
        );
        if (!diff.length) {
          result.unchanged++;
          continue;
        }
        result.updated++;
        result.preview.push({ ean: r.ean, name: existing.namePl, action: "zmiana", fields: diff });
        if (input.apply) {
          const next = Object.fromEntries(diff.map(k => [k, patch[k]]));
          await d.update(products).set(next).where(eq(products.id, existing.id));
          await logChanges("product", existing.id, existing, next, `${role} (import CSV)`);
        }
      }
      result.preview = result.preview.slice(0, 100);
      return result;
    }),
});
