import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { asc, desc, eq, inArray } from "drizzle-orm";
import { orderEvents, orderLines, orders, products, rawMaterials, type OrderLineRow, type OrderRow } from "../drizzle/schema";
import { protectedProcedure, router } from "./_core/trpc";
import { getDb } from "./db";
import { roleFrom, type Role } from "./products";
import { buildProducts } from "./salesLogic";
import { getSalesParams, loadHistory } from "./sales";
import { allocateRaw, defaultTitle, orderProgress, orderStage, STAGE_LABELS, STAGES, stageAfterProduction, suggestFromShortages, type Alloc, type Stage } from "./ordersLogic";

async function db() {
  const d = await getDb();
  if (!d) throw new Error("Baza danych jest niedostępna");
  return d;
}
function requireRole(role: Role, allowed: Role[], what: string) {
  if (!allowed.includes(role)) throw new TRPCError({ code: "FORBIDDEN", message: `Rola „${role}” nie może: ${what}.` });
}
type Waybill = { number: string; note: string | null; addedAt: string; by: string | null };
const parseWaybills = (s: string): Waybill[] => { try { const v = JSON.parse(s); return Array.isArray(v) ? v : []; } catch { return []; } };
const who = z.string().trim().max(80).optional().nullable();

async function logEvent(e: { orderId: number; lineId?: number | null; kind: string; qty?: number | null; who?: string | null; role: Role; note?: string | null }) {
  const d = await db();
  await d.insert(orderEvents).values({ orderId: e.orderId, lineId: e.lineId ?? null, kind: e.kind, qty: e.qty ?? null, who: e.who || null, role: e.role, note: e.note ?? null });
}

/**
 * Wylicza dla wszystkich otwartych zamówień przydział surowca (starsze najpierw), postęp i ostrzeżenia.
 * Szkice liczone po wysłanych – żeby planowane zamówienie nie „zabierało” surowca temu, które już jest u produkcji.
 */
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
  const orderKey = (o: OrderRow) => (o.status === "wyslane" ? 0 : 1e13) + (o.sentAt ?? o.createdAt ?? new Date(0)).getTime();
  const orderById = new Map(allOrders.map(o => [o.id, o]));
  const openLines = allLines.filter(l => l.stage !== "wyslane" && orderById.has(l.orderId));
  const alloc = allocateRaw(openLines.map(l => {
    const p = prodById.get(l.productId);
    return { id: l.id, orderKey: orderKey(orderById.get(l.orderId)!), priority: l.priority, position: l.position, total: l.qtyFba + l.qtyFbm, produced: l.producedQty, rawId: p?.rawMaterialId ?? null, weightG: p?.unitWeightG ?? null };
  }), new Map(raws.map(r => [r.id, r.stockKg])));
  return { allOrders, allLines, prodById, rawById, alloc };
}

function lineView(l: OrderLineRow, ctx: Awaited<ReturnType<typeof computeAll>>) {
  const p = ctx.prodById.get(l.productId);
  const raw = p?.rawMaterialId ? ctx.rawById.get(p.rawMaterialId) : undefined;
  const total = l.qtyFba + l.qtyFbm;
  const warnings: string[] = [];
  if (p?.orderBlocked) warnings.push(`Nie zamawiamy${p.orderBlockReason ? `: ${p.orderBlockReason}` : ""}`);
  if (raw?.supplyStatus) warnings.push("Uwagi zakupów do surowca");
  return {
    ...l, total,
    product: p ? { id: p.id, ean: p.ean, namePl: p.namePl, nameDe: p.nameDe, unitWeightG: p.unitWeightG, cartonQty: p.cartonQty, cartonsPerPallet: p.cartonsPerPallet, orderBlocked: p.orderBlocked, orderBlockReason: p.orderBlockReason, channelFba: p.channelFba } : null,
    raw: raw ? { id: raw.id, name: raw.name, stockKg: raw.stockKg, supplyStatus: raw.supplyStatus, supplyNote: raw.supplyNote, supplyEta: raw.supplyEta } : null,
    alloc: ctx.alloc.get(l.id) ?? (l.stage === "wyslane" ? { remaining: 0, possible: 0, needKg: 0, missingKg: 0, status: "done" } as Alloc : undefined),
    cartons: p?.cartonQty ? Math.ceil(total / p.cartonQty) : null,
    warnings,
  };
}

function orderSummary(o: OrderRow, ctx: Awaited<ReturnType<typeof computeAll>>) {
  const lines = ctx.allLines.filter(l => l.orderId === o.id).map(l => lineView(l, ctx));
  const stage = orderStage(o.status, lines.map(l => l.stage as Stage));
  return {
    ...o, waybills: parseWaybills(o.waybills), stage, stageLabel: STAGE_LABELS[stage],
    lineCount: lines.length, qtyFba: lines.reduce((s, l) => s + l.qtyFba, 0), qtyFbm: lines.reduce((s, l) => s + l.qtyFbm, 0),
    progress: orderProgress(lines.map(l => ({ total: l.total, produced: l.producedQty, alloc: l.alloc }))),
    warningCount: lines.filter(l => l.warnings.length).length,
    mmPending: lines.filter(l => l.qtyFba > 0 && !l.mmDone && STAGES.indexOf(l.stage as Stage) >= STAGES.indexOf("wyprodukowane")).length,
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
    return ctx.allOrders.map(o => { const { lines, ...rest } = orderSummary(o, ctx); void lines; return rest; });
  }),

  get: protectedProcedure.input(z.object({ id: z.number().int().positive() })).query(async ({ input }) => {
    const ctx = await computeAll();
    const o = ctx.allOrders.find(x => x.id === input.id);
    if (!o) throw new TRPCError({ code: "NOT_FOUND", message: "Nie znaleziono zamówienia" });
    const d = await db();
    const events = await d.select().from(orderEvents).where(eq(orderEvents.orderId, o.id)).orderBy(desc(orderEvents.at)).limit(200);
    return { ...orderSummary(o, ctx), events };
  }),

  /** Pozycje wszystkich wysłanych zamówień – widok hali produkcyjnej. */
  productionLines: protectedProcedure.query(async () => {
    const ctx = await computeAll();
    const sent = new Map(ctx.allOrders.filter(o => o.status === "wyslane").map(o => [o.id, o]));
    return ctx.allLines.filter(l => sent.has(l.orderId) && l.stage !== "wyslane").map(l => ({ ...lineView(l, ctx), order: { id: l.orderId, title: sent.get(l.orderId)!.title, sentAt: sent.get(l.orderId)!.sentAt } }));
  }),

  /** Zakupy: ile surowca potrzeba na wszystkie otwarte zamówienia, ile jest i ile brakuje. */
  rawNeeds: protectedProcedure.query(async () => {
    const ctx = await computeAll();
    const byRaw = new Map<number, { rawId: number; name: string; stockKg: number | null; supplyStatus: string | null; supplyNote: string | null; supplyEta: string | null; needKg: number; needSentKg: number; items: Array<{ orderId: number; orderTitle: string; productName: string; remaining: number; needKg: number; draft: boolean }> }>();
    const noData: Array<{ orderTitle: string; productName: string; reason: string }> = [];
    for (const l of ctx.allLines) {
      const o = ctx.allOrders.find(x => x.id === l.orderId); const a = ctx.alloc.get(l.id); const p = ctx.prodById.get(l.productId);
      if (!o || !a || !p || a.remaining === 0) continue;
      if (!p.rawMaterialId || a.needKg == null) { noData.push({ orderTitle: o.title, productName: p.namePl || p.ean, reason: !p.unitWeightG ? "brak wagi produktu" : "brak surowca" }); continue; }
      const r = ctx.rawById.get(p.rawMaterialId)!;
      const e = byRaw.get(r.id) ?? { rawId: r.id, name: r.name, stockKg: r.stockKg, supplyStatus: r.supplyStatus, supplyNote: r.supplyNote, supplyEta: r.supplyEta, needKg: 0, needSentKg: 0, items: [] };
      e.needKg += a.needKg; if (o.status === "wyslane") e.needSentKg += a.needKg;
      e.items.push({ orderId: o.id, orderTitle: o.title, productName: p.namePl || p.ean, remaining: a.remaining, needKg: a.needKg, draft: o.status === "szkic" });
      byRaw.set(r.id, e);
    }
    const rows = Array.from(byRaw.values()).map(e => ({ ...e, needKg: Math.round(e.needKg * 10) / 10, needSentKg: Math.round(e.needSentKg * 10) / 10, missingKg: e.stockKg == null ? null : Math.max(0, Math.round((e.needKg - e.stockKg) * 10) / 10) }));
    rows.sort((a, b) => (b.missingKg ?? -1) - (a.missingKg ?? -1) || a.name.localeCompare(b.name, "pl"));
    return { rows, noData };
  }),

  /** Propozycja pozycji z braków (moduł Sprzedaż). */
  suggestFromShortages: protectedProcedure.input(z.object({ round: z.boolean() })).query(async ({ input }) => {
    const d = await db();
    const { products: sales } = buildProducts(await loadHistory(), await getSalesParams());
    const byEan = new Map((await d.select().from(products)).filter(p => p.status === "active" && p.ean).map(p => [p.ean, p]));
    const sugg = suggestFromShortages(sales.map(s => ({ ean: s.ean, fbaToShip: s.fbaToShip, fbmToOrder: s.fbmToOrder })), input.round);
    const salesByEan = new Map(sales.map(s => [s.ean, s]));
    return sugg.map(s => {
      const p = byEan.get(s.ean); const sp = salesByEan.get(s.ean)!;
      return { ...s, productId: p?.id ?? null, namePl: p?.namePl || sp.namePl, catFba: sp.catFba, catFbm: sp.catFbm, orderBlocked: p?.orderBlocked ?? false, orderBlockReason: p?.orderBlockReason ?? null, rawFbaToShip: sp.fbaToShip, rawFbmToOrder: sp.fbmToOrder };
    }).sort((a, b) => b.total - a.total);
  }),

  create: protectedProcedure.input(z.object({ title: z.string().trim().max(120).optional(), createdBy: who, lines: z.array(lineInput).max(500).optional() })).mutation(async ({ ctx, input }) => {
    const role = roleFrom(ctx.req); requireRole(role, ["biuro"], "zakładać zamówień");
    const d = await db();
    const titles = (await d.select({ t: orders.title }).from(orders)).map(x => x.t);
    const res = await d.insert(orders).values({ title: input.title || defaultTitle(new Date(), titles), createdBy: input.createdBy || null }).returning({ id: orders.id });
    const id = res[0].id;
    if (input.lines?.length) await d.insert(orderLines).values(input.lines.map((l, i) => ({ orderId: id, productId: l.productId, qtyFba: l.qtyFba ?? 0, qtyFbm: l.qtyFbm ?? 0, priority: l.priority ?? false, notes: l.notes ?? null, position: i })));
    await logEvent({ orderId: id, kind: "utworzono", who: input.createdBy, role, note: input.lines?.length ? `${input.lines.length} pozycji` : null });
    return { id };
  }),

  update: protectedProcedure.input(z.object({ id: z.number().int().positive(), title: z.string().trim().min(1).max(120).optional(), notes: z.string().trim().max(2000).nullable().optional() })).mutation(async ({ ctx, input }) => {
    requireRole(roleFrom(ctx.req), ["biuro"], "edytować zamówień");
    const d = await db();
    const { id, ...patch } = input;
    await d.update(orders).set(patch).where(eq(orders.id, id));
    return { ok: true };
  }),

  send: protectedProcedure.input(z.object({ id: z.number().int().positive(), who })).mutation(async ({ ctx, input }) => {
    const role = roleFrom(ctx.req); requireRole(role, ["biuro"], "wysyłać zamówień do produkcji");
    const d = await db();
    const n = (await d.select({ id: orderLines.id }).from(orderLines).where(eq(orderLines.orderId, input.id))).length;
    if (!n) throw new TRPCError({ code: "BAD_REQUEST", message: "Dodaj chociaż jedną pozycję przed wysłaniem do produkcji" });
    await d.update(orders).set({ status: "wyslane", sentAt: new Date(), sentBy: input.who || null }).where(eq(orders.id, input.id));
    await logEvent({ orderId: input.id, kind: "wyslano", who: input.who, role });
    return { ok: true };
  }),

  remove: protectedProcedure.input(z.object({ id: z.number().int().positive() })).mutation(async ({ ctx, input }) => {
    requireRole(roleFrom(ctx.req), ["biuro"], "usuwać zamówień");
    const d = await db();
    const o = (await d.select().from(orders).where(eq(orders.id, input.id)).limit(1))[0];
    if (!o) return { ok: true };
    if (o.status !== "szkic") throw new TRPCError({ code: "BAD_REQUEST", message: "Usunąć można tylko szkic. Zamówienie u produkcji zostaje w historii." });
    await d.delete(orderLines).where(eq(orderLines.orderId, o.id));
    await d.delete(orderEvents).where(eq(orderEvents.orderId, o.id));
    await d.delete(orders).where(eq(orders.id, o.id));
    return { ok: true };
  }),

  addLines: protectedProcedure.input(z.object({ orderId: z.number().int().positive(), lines: z.array(lineInput).min(1).max(500), who })).mutation(async ({ ctx, input }) => {
    const role = roleFrom(ctx.req); requireRole(role, ["biuro"], "dodawać pozycji");
    const d = await db();
    const existing = await d.select().from(orderLines).where(eq(orderLines.orderId, input.orderId));
    let pos = existing.reduce((m, l) => Math.max(m, l.position), -1) + 1;
    await d.insert(orderLines).values(input.lines.map(l => ({ orderId: input.orderId, productId: l.productId, qtyFba: l.qtyFba ?? 0, qtyFbm: l.qtyFbm ?? 0, priority: l.priority ?? false, notes: l.notes ?? null, position: pos++ })));
    await logEvent({ orderId: input.orderId, kind: "dodano pozycje", qty: input.lines.length, who: input.who, role });
    return { ok: true };
  }),

  updateLine: protectedProcedure.input(z.object({ id: z.number().int().positive(), qtyFba: z.number().int().min(0).max(1_000_000).optional(), qtyFbm: z.number().int().min(0).max(1_000_000).optional(), priority: z.boolean().optional(), notes: z.string().trim().max(500).nullable().optional(), plannedDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(), who })).mutation(async ({ ctx, input }) => {
    const role = roleFrom(ctx.req);
    const { id, who: by, plannedDate, ...rest } = input;
    if (Object.keys(rest).some(k => (rest as Record<string, unknown>)[k] !== undefined)) requireRole(role, ["biuro"], "zmieniać ilości i uwag pozycji");
    if (plannedDate !== undefined) requireRole(role, ["biuro", "produkcja"], "ustawiać terminu produkcji");
    const d = await db();
    const before = (await d.select().from(orderLines).where(eq(orderLines.id, id)).limit(1))[0];
    if (!before) throw new TRPCError({ code: "NOT_FOUND", message: "Nie znaleziono pozycji" });
    const patch: Record<string, unknown> = Object.fromEntries(Object.entries(rest).filter(([, v]) => v !== undefined));
    if (plannedDate !== undefined) patch.plannedDate = plannedDate;
    const total = (patch.qtyFba as number ?? before.qtyFba) + (patch.qtyFbm as number ?? before.qtyFbm);
    // Po zmianie ilości: komplet → „Wyprodukowane”, zwiększona ilość cofa z „Wyprodukowane” do „W produkcji”. Etapów magazynu nie ruszamy.
    if ((rest.qtyFba !== undefined || rest.qtyFbm !== undefined) && STAGES.indexOf(before.stage as Stage) < STAGES.indexOf("przyjete")) {
      patch.stage = before.producedQty >= total && total > 0 ? "wyprodukowane" : before.producedQty > 0 ? "w_produkcji" : before.stage === "wyprodukowane" ? "do_produkcji" : before.stage;
    }
    await d.update(orderLines).set(patch).where(eq(orderLines.id, id));
    if (rest.qtyFba !== undefined || rest.qtyFbm !== undefined) await logEvent({ orderId: before.orderId, lineId: id, kind: "zmiana ilości", who: by, role, note: `${before.qtyFba}+${before.qtyFbm} → ${patch.qtyFba ?? before.qtyFba}+${patch.qtyFbm ?? before.qtyFbm}` });
    if (plannedDate !== undefined) await logEvent({ orderId: before.orderId, lineId: id, kind: "termin", who: by, role, note: plannedDate ?? "usunięto" });
    return { ok: true };
  }),

  removeLine: protectedProcedure.input(z.object({ id: z.number().int().positive(), who })).mutation(async ({ ctx, input }) => {
    const role = roleFrom(ctx.req); requireRole(role, ["biuro"], "usuwać pozycji");
    const d = await db();
    const l = (await d.select().from(orderLines).where(eq(orderLines.id, input.id)).limit(1))[0];
    if (!l) return { ok: true };
    if (l.producedQty > 0) throw new TRPCError({ code: "BAD_REQUEST", message: "Ta pozycja ma już wpisane wykonanie – zmień ilość zamiast ją usuwać." });
    await d.delete(orderLines).where(eq(orderLines.id, l.id));
    await logEvent({ orderId: l.orderId, kind: "usunięto pozycję", who: input.who, role });
    return { ok: true };
  }),

  /** Produkcja: wpisanie wykonanej partii (można oddawać pozycję w kilku partiach). Ujemna ilość = korekta. */
  addProduced: protectedProcedure.input(z.object({ lineId: z.number().int().positive(), qty: z.number().int().min(-1_000_000).max(1_000_000).refine(v => v !== 0, "Podaj ilość"), who: z.string().trim().min(1, "Wpisz, kto wykonał").max(80), note: z.string().trim().max(300).optional().nullable() })).mutation(async ({ ctx, input }) => {
    const role = roleFrom(ctx.req); requireRole(role, ["biuro", "produkcja"], "wpisywać wykonania");
    const d = await db();
    const l = (await d.select().from(orderLines).where(eq(orderLines.id, input.lineId)).limit(1))[0];
    if (!l) throw new TRPCError({ code: "NOT_FOUND", message: "Nie znaleziono pozycji" });
    const produced = Math.max(0, l.producedQty + input.qty);
    const total = l.qtyFba + l.qtyFbm;
    await d.update(orderLines).set({ producedQty: produced, producedBy: input.who, stage: stageAfterProduction(l.stage as Stage, produced, total) }).where(eq(orderLines.id, l.id));
    await logEvent({ orderId: l.orderId, lineId: l.id, kind: input.qty > 0 ? "wykonano" : "korekta wykonania", qty: input.qty, who: input.who, role, note: input.note });
    return { produced };
  }),

  /** Zmiana etapu pozycji – kto co może: produkcja do „Wyprodukowane”, magazyn od „Przyjęte” do „Wysłane”. */
  setStage: protectedProcedure.input(z.object({ lineIds: z.array(z.number().int().positive()).min(1).max(500), stage: z.enum(STAGES), who })).mutation(async ({ ctx, input }) => {
    const role = roleFrom(ctx.req);
    const idx = STAGES.indexOf(input.stage);
    requireRole(role, idx <= STAGES.indexOf("wyprodukowane") ? ["biuro", "produkcja"] : ["biuro", "magazyn"], `ustawiać etapu „${STAGE_LABELS[input.stage]}”`);
    const d = await db();
    const ls = await d.select().from(orderLines).where(inArray(orderLines.id, input.lineIds));
    for (const l of ls) {
      const patch: Record<string, unknown> = { stage: input.stage };
      if (input.stage === "przyjete") patch.receivedBy = input.who || null;
      if (input.stage === "spakowane") patch.packedBy = input.who || null;
      if (input.stage === "wyslane") patch.shippedBy = input.who || null;
      await d.update(orderLines).set(patch).where(eq(orderLines.id, l.id));
      await logEvent({ orderId: l.orderId, lineId: l.id, kind: `etap: ${STAGE_LABELS[input.stage]}`, who: input.who, role });
    }
    return { ok: true };
  }),

  /** MM – przesunięcie magazynowe zrobione (towar zdjęty ze stanu). Tylko pozycje z ilością na FBA. */
  setMm: protectedProcedure.input(z.object({ lineId: z.number().int().positive(), done: z.boolean(), who })).mutation(async ({ ctx, input }) => {
    const role = roleFrom(ctx.req); requireRole(role, ["biuro", "magazyn"], "zaznaczać MM");
    const d = await db();
    const l = (await d.select().from(orderLines).where(eq(orderLines.id, input.lineId)).limit(1))[0];
    if (!l) throw new TRPCError({ code: "NOT_FOUND", message: "Nie znaleziono pozycji" });
    if (!l.qtyFba) throw new TRPCError({ code: "BAD_REQUEST", message: "MM dotyczy tylko pozycji wysyłanych na FBA" });
    await d.update(orderLines).set({ mmDone: input.done, mmBy: input.done ? input.who || null : null, mmAt: input.done ? new Date() : null }).where(eq(orderLines.id, l.id));
    await logEvent({ orderId: l.orderId, lineId: l.id, kind: input.done ? "MM zrobione" : "MM cofnięte", qty: l.qtyFba, who: input.who, role });
    return { ok: true };
  }),

  /** Listy przewozowe – można dodać od razu albo później, przy dowolnym etapie. */
  addWaybill: protectedProcedure.input(z.object({ orderId: z.number().int().positive(), number: z.string().trim().min(1).max(80), note: z.string().trim().max(200).optional().nullable(), who })).mutation(async ({ ctx, input }) => {
    const role = roleFrom(ctx.req); requireRole(role, ["biuro", "magazyn"], "dodawać listów przewozowych");
    const d = await db();
    const o = (await d.select().from(orders).where(eq(orders.id, input.orderId)).limit(1))[0];
    if (!o) throw new TRPCError({ code: "NOT_FOUND", message: "Nie znaleziono zamówienia" });
    const list = parseWaybills(o.waybills);
    list.push({ number: input.number, note: input.note || null, addedAt: new Date().toISOString(), by: input.who || null });
    await d.update(orders).set({ waybills: JSON.stringify(list) }).where(eq(orders.id, o.id));
    await logEvent({ orderId: o.id, kind: "list przewozowy", who: input.who, role, note: input.number });
    return { ok: true };
  }),
  removeWaybill: protectedProcedure.input(z.object({ orderId: z.number().int().positive(), index: z.number().int().min(0), who })).mutation(async ({ ctx, input }) => {
    const role = roleFrom(ctx.req); requireRole(role, ["biuro", "magazyn"], "usuwać listów przewozowych");
    const d = await db();
    const o = (await d.select().from(orders).where(eq(orders.id, input.orderId)).limit(1))[0];
    if (!o) throw new TRPCError({ code: "NOT_FOUND", message: "Nie znaleziono zamówienia" });
    const list = parseWaybills(o.waybills); const [removed] = list.splice(input.index, 1);
    await d.update(orders).set({ waybills: JSON.stringify(list) }).where(eq(orders.id, o.id));
    if (removed) await logEvent({ orderId: o.id, kind: "usunięto list przewozowy", who: input.who, role, note: removed.number });
    return { ok: true };
  }),

  /** Imiona wpisywane wcześniej – podpowiedzi przy „kto wykonał / spakował”. */
  names: protectedProcedure.query(async () => {
    const d = await db();
    const rows = await d.select({ who: orderEvents.who }).from(orderEvents).orderBy(desc(orderEvents.at)).limit(500);
    return Array.from(new Set(rows.map(r => r.who).filter((x): x is string => !!x))).slice(0, 40);
  }),
});
