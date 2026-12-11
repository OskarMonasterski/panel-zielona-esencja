import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { and, eq, inArray } from "drizzle-orm";
import { batchEvents, batches, products, type BatchRow } from "../drizzle/schema";
import { protectedProcedure, router } from "./_core/trpc";
import { getDb } from "./db";
import { roleFrom, type Role } from "./products";
import { parseImportText } from "./batchesLogic";
import { checkedThisMonth, daysLeft, expiryStatus, isoLocal, type ExpiryStatus } from "../shared/expiry";

/** Terminy ważności (partie: produkt + termin + ilość). Zmienia Magazyn i Biuro, reszta tylko podgląd. */
const EDITORS: Role[] = ["biuro", "magazyn"];

async function db() {
  const d = await getDb();
  if (!d) throw new Error("Baza danych jest niedostępna");
  return d;
}
function requireEditor(role: Role) {
  if (!EDITORS.includes(role)) throw new TRPCError({ code: "FORBIDDEN", message: `Terminy zmienia Magazyn albo Biuro – rola „${role}” ma tylko podgląd.` });
}
const whoReq = z.string().trim().min(1, "Wpisz swoje imię w „Podpisujesz się jako”").max(80);
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Termin w formacie RRRR-MM-DD");
const qty = z.number().int().min(0).max(1_000_000);
const today = () => isoLocal(new Date());

async function logEvent(b: Pick<BatchRow, "id" | "productId" | "expDate">, kind: string, qtyBefore: number | null, qtyAfter: number | null, who: string, role: Role) {
  const d = await db();
  await d.insert(batchEvents).values({ batchId: b.id, productId: b.productId, expDate: b.expDate, kind, qtyBefore, qtyAfter, who, role });
}
async function getBatch(id: number) {
  const d = await db();
  const b = (await d.select().from(batches).where(eq(batches.id, id)).limit(1))[0];
  if (!b) throw new TRPCError({ code: "NOT_FOUND", message: "Tej partii już nie ma – ktoś ją zmienił albo usunął. Odśwież listę." });
  return b;
}
async function findBatch(productId: number, expDate: string) {
  const d = await db();
  return (await d.select().from(batches).where(and(eq(batches.productId, productId), eq(batches.expDate, expDate))).limit(1))[0];
}

/** Dodaje sztuki do partii (albo zakłada nową). Ta sama data przy tym samym produkcie = jedna partia. */
async function addQty(productId: number, expDate: string, n: number, who: string, role: Role, kind = "dodano") {
  const d = await db();
  // Import z Excela nie liczy się jako kontrola – dane mogą być starsze niż dzisiejszy stan na półce.
  const checked = kind === "import" ? {} : { checkedAt: new Date(), checkedBy: who };
  const ex = await findBatch(productId, expDate);
  if (ex) {
    await d.update(batches).set({ qty: ex.qty + n, ...checked }).where(eq(batches.id, ex.id));
    await logEvent(ex, kind, ex.qty, ex.qty + n, who, role);
    return { id: ex.id, merged: true, qty: ex.qty + n };
  }
  const [row] = await d.insert(batches).values({ productId, expDate, qty: n, ...checked, createdBy: who }).returning();
  await logEvent(row, kind, null, n, who, role);
  return { id: row.id, merged: false, qty: n };
}

export type BatchView = Awaited<ReturnType<typeof listBatches>>["batches"][number];

/** Wszystkie partie z produktem, dniami do terminu i statusem – posortowane od najkrótszego terminu. */
export async function listBatches() {
  const d = await db();
  const t = today();
  const rows = await d.select().from(batches);
  const ids = Array.from(new Set(rows.map(r => r.productId)));
  const prods = ids.length ? await d.select({ id: products.id, namePl: products.namePl, ean: products.ean, status: products.status }).from(products).where(inArray(products.id, ids)) : [];
  const pm = new Map(prods.map(p => [p.id, p]));
  const list = rows.map(r => {
    const days = daysLeft(r.expDate, t);
    const checkedDay = r.checkedAt ? isoLocal(r.checkedAt) : null;
    const p = pm.get(r.productId);
    return {
      id: r.id, productId: r.productId, name: p?.namePl ?? "(produkt usunięty)", ean: p?.ean ?? "", archived: p?.status === "archived",
      expDate: r.expDate, qty: r.qty, days, status: expiryStatus(days) as ExpiryStatus,
      checkedDay, checkedBy: r.checkedBy, checkedNow: checkedThisMonth(checkedDay, t),
    };
  }).sort((a, b) => a.expDate.localeCompare(b.expDate) || a.name.localeCompare(b.name, "pl"));
  const sum = (s: ExpiryStatus) => { const x = list.filter(b => b.status === s); return { batches: x.length, qty: x.reduce((a, b) => a + b.qty, 0) }; };
  return {
    today: t,
    batches: list,
    summary: { exp: sum("exp"), d7: sum("d7"), d30: sum("d30"), d60: sum("d60"), ok: sum("ok") },
    control: { checked: list.filter(b => b.checkedNow).length, total: list.length },
  };
}

export const batchesRouter = router({
  list: protectedProcedure.query(() => listBatches()),

  /** Kartoteka do skanowania: EAN → produkt. */
  catalog: protectedProcedure.query(async () => {
    const d = await db();
    return d.select({ id: products.id, namePl: products.namePl, ean: products.ean }).from(products).where(eq(products.status, "active"));
  }),

  add: protectedProcedure.input(z.object({ productId: z.number().int().positive(), expDate: day, qty: qty.min(1, "Podaj ilość sztuk"), who: whoReq })).mutation(async ({ ctx, input }) => {
    const role = roleFrom(ctx.req); requireEditor(role);
    const d = await db();
    const p = (await d.select({ id: products.id }).from(products).where(eq(products.id, input.productId)).limit(1))[0];
    if (!p) throw new TRPCError({ code: "NOT_FOUND", message: "Nie ma takiego produktu w kartotece" });
    return addQty(input.productId, input.expDate, input.qty, input.who, role);
  }),

  /** Kontrola: wpisana ilość (ta sama = potwierdzenie). 0 = partia zeszła i znika z listy. */
  setQty: protectedProcedure.input(z.object({ id: z.number().int().positive(), qty, who: whoReq })).mutation(async ({ ctx, input }) => {
    const role = roleFrom(ctx.req); requireEditor(role);
    const d = await db();
    const b = await getBatch(input.id);
    if (input.qty === 0) {
      await d.delete(batches).where(eq(batches.id, b.id));
      await logEvent(b, "zeszło", b.qty, 0, input.who, role);
      return { removed: true };
    }
    await d.update(batches).set({ qty: input.qty, checkedAt: new Date(), checkedBy: input.who }).where(eq(batches.id, b.id));
    await logEvent(b, input.qty === b.qty ? "sprawdzono" : "korekta", b.qty, input.qty, input.who, role);
    return { removed: false };
  }),

  /** Poprawka pomyłki w dacie. Gdy taka partia już jest – sztuki się łączą. */
  setDate: protectedProcedure.input(z.object({ id: z.number().int().positive(), expDate: day, who: whoReq })).mutation(async ({ ctx, input }) => {
    const role = roleFrom(ctx.req); requireEditor(role);
    const d = await db();
    const b = await getBatch(input.id);
    if (b.expDate === input.expDate) return { merged: false };
    const other = await findBatch(b.productId, input.expDate);
    if (other) {
      await d.update(batches).set({ qty: other.qty + b.qty, checkedAt: new Date(), checkedBy: input.who }).where(eq(batches.id, other.id));
      await d.delete(batches).where(eq(batches.id, b.id));
      await logEvent(other, `połączono z ${b.expDate}`, other.qty, other.qty + b.qty, input.who, role);
      return { merged: true };
    }
    await d.update(batches).set({ expDate: input.expDate, checkedAt: new Date(), checkedBy: input.who }).where(eq(batches.id, b.id));
    await logEvent({ ...b, expDate: input.expDate }, `zmiana daty z ${b.expDate}`, b.qty, b.qty, input.who, role);
    return { merged: false };
  }),

  remove: protectedProcedure.input(z.object({ id: z.number().int().positive(), who: whoReq })).mutation(async ({ ctx, input }) => {
    const role = roleFrom(ctx.req); requireEditor(role);
    const d = await db();
    const b = await getBatch(input.id);
    await d.delete(batches).where(eq(batches.id, b.id));
    await logEvent(b, "zeszło", b.qty, 0, input.who, role);
    return { productId: b.productId, expDate: b.expDate, qty: b.qty };
  }),

  /** Cofnięcie „Zeszło” – przywraca partię z tą samą ilością. */
  restore: protectedProcedure.input(z.object({ productId: z.number().int().positive(), expDate: day, qty: qty.min(1), who: whoReq })).mutation(async ({ ctx, input }) => {
    const role = roleFrom(ctx.req); requireEditor(role);
    return addQty(input.productId, input.expDate, input.qty, input.who, role, "cofnięto");
  }),

  /** Import listy z Excela. Nieznane EAN-y nie zakładają produktów – wracają do sprawdzenia. */
  import: protectedProcedure.input(z.object({ text: z.string().max(2_000_000), dryRun: z.boolean().default(false), who: whoReq })).mutation(async ({ ctx, input }) => {
    const role = roleFrom(ctx.req); requireEditor(role);
    const d = await db();
    const { rows, problems } = parseImportText(input.text);
    const cat = await d.select({ id: products.id, ean: products.ean, namePl: products.namePl }).from(products);
    const byEan = new Map(cat.map(p => [p.ean, p]));
    const unknown = rows.filter(r => !byEan.has(r.ean)).map(r => ({ line: r.line, ean: r.ean, name: r.name }));
    const ok = rows.filter(r => byEan.has(r.ean) && r.qty > 0);
    let added = 0, merged = 0;
    if (!input.dryRun) for (const r of ok) { const res = await addQty(byEan.get(r.ean)!.id, r.expDate, r.qty, input.who, role, "import"); res.merged ? merged++ : added++; }
    return { ready: ok.length, added, merged, unknown, problems, skippedZero: rows.filter(r => byEan.has(r.ean) && r.qty === 0).length };
  }),

  /** Historia jednego produktu (kto, kiedy, co zmienił). */
  history: protectedProcedure.input(z.object({ productId: z.number().int().positive() })).query(async ({ input }) => {
    const d = await db();
    const rows = await d.select().from(batchEvents).where(eq(batchEvents.productId, input.productId));
    return rows.sort((a, b) => (b.at?.getTime() ?? 0) - (a.at?.getTime() ?? 0)).slice(0, 50);
  }),
});
