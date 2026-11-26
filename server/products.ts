import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { asc, desc, eq, inArray } from "drizzle-orm";
import { productChanges, products, rawMaterials, salesHistory, salesMonthly, type ProductRow, type RawMaterialRow } from "../drizzle/schema";
import { protectedProcedure, router } from "./_core/trpc";
import { getDb } from "./db";
import seed from "./seed/oldSystem.json";
import { csvRowToProduct, mergedStock, parseCsv, prepareOldSystemSeed, productIssues, rawNameFromProduct, rawUsage, toCsv, unitsFromRaw, type OldProduct } from "./productsLogic";

/* ---------- Role (do czasu kont: wybierane przełącznikiem „Podgląd jako”) ---------- */
export const ROLES = ["biuro", "magazyn", "produkcja", "zakupy"] as const;
export type Role = typeof ROLES[number];
export function roleFrom(req: { headers: Record<string, unknown> }): Role {
  const raw = String(req.headers["x-panel-role"] ?? "").toLowerCase();
  return (ROLES as readonly string[]).includes(raw) ? raw as Role : "biuro";
}
function requireRole(role: Role, allowed: Role[], what: string) {
  if (!allowed.includes(role)) throw new TRPCError({ code: "FORBIDDEN", message: `Rola „${role}” nie może: ${what}.` });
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
    const res = await d.insert(rawMaterials).values({ name: r.name, stockKg: null }).returning({ id: rawMaterials.id });
    rawIds.set(r.key, res[0].id);
  }
  for (let i = 0; i < prepared.products.length; i += 100) {
    await d.insert(products).values(prepared.products.slice(i, i + 100).map(({ rawKey, ...p }) => ({ ...p, rawMaterialId: rawIds.get(rawKey) ?? null, source: "stara strona" })));
  }
  const monthly = Object.entries(seed.monthly as unknown as Record<string, Record<string, [number, number]>>).flatMap(([ean, h]) => Object.entries(h).map(([month, [fba, fbm]]) => ({ ean, month, fba, fbm, source: "stara strona (Sellasist)" })));
  for (let i = 0; i < monthly.length; i += 200) await d.insert(salesMonthly).values(monthly.slice(i, i + 200)).onConflictDoNothing();
  console.log(`[Produkty] Wczytano ${prepared.products.length} produktów i ${prepared.rawMaterials.length} surowców ze starej strony.`);
  return true;
}

async function logChanges(entity: "product" | "raw", entityId: number, before: Record<string, unknown>, after: Record<string, unknown>, who: string) {
  const d = await db();
  const rows = Object.keys(after).filter(k => k !== "updatedAt" && String(before[k] ?? "") !== String(after[k] ?? "")).map(field => ({ entity, entityId, field, oldValue: before[field] == null ? null : String(before[field]), newValue: after[field] == null ? null : String(after[field]), who }));
  if (rows.length) await d.insert(productChanges).values(rows);
  return rows.length;
}

/** Kategorie i sprzedaż 30 dni z ostatniego dnia historii sprzedaży (arkusz „Braki”). */
async function latestSalesByEan() {
  const d = await db();
  const latest = (await d.select({ day: salesHistory.day }).from(salesHistory).orderBy(desc(salesHistory.day)).limit(1))[0]?.day;
  const map = new Map<string, { catFba: string | null; catFbm: string | null; salesFba30: number; salesFbm30: number }>();
  if (!latest) return map;
  for (const r of await d.select().from(salesHistory).where(eq(salesHistory.day, latest))) map.set(r.ean, { catFba: r.catFba, catFbm: r.catFbm, salesFba30: r.salesFba30, salesFbm30: r.salesFbm30 });
  return map;
}

function view(p: ProductRow, raw: RawMaterialRow | undefined, sales: ReturnType<Map<string, { catFba: string | null; catFbm: string | null; salesFba30: number; salesFbm30: number }>["get"]>, dup: Set<string>, siblings: number) {
  return {
    ...p,
    rawMaterial: raw ? { id: raw.id, name: raw.name, stockKg: raw.stockKg, stockUpdatedAt: raw.stockUpdatedAt, sharedWith: siblings } : null,
    unitsFromRaw: unitsFromRaw(raw?.stockKg ?? null, p.unitWeightG),
    catFba: sales?.catFba ?? null, catFbm: sales?.catFbm ?? null,
    salesFba30: sales?.salesFba30 ?? null, salesFbm30: sales?.salesFbm30 ?? null,
    issues: productIssues(p, raw, dup),
  };
}

const productInput = z.object({
  ean: z.string().trim().min(8, "EAN musi mieć co najmniej 8 znaków").max(20),
  namePl: z.string().trim().min(2, "Podaj nazwę PL").max(200),
  nameDe: z.string().trim().max(200).optional().nullable(),
  qtyPerSet: z.number().int().min(1).max(100),
  unitWeightG: z.number().positive().max(100000).optional().nullable(),
  vatRate: z.number().int().min(0).max(30),
  channelFba: z.boolean(),
  channelFbm: z.boolean(),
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

async function resolveRaw(input: { rawMaterialId?: number | null; newRawMaterialName?: string | null }) {
  if (input.newRawMaterialName) {
    const d = await db();
    const res = await d.insert(rawMaterials).values({ name: input.newRawMaterialName }).returning({ id: rawMaterials.id });
    return res[0].id;
  }
  return input.rawMaterialId ?? null;
}

export const productsRouter = router({
  list: protectedProcedure.query(async () => {
    await seedProductsIfEmpty();
    const d = await db();
    const [all, raws, sales, monthly] = await Promise.all([
      d.select().from(products).orderBy(asc(products.namePl)),
      d.select().from(rawMaterials),
      latestSalesByEan(),
      d.select().from(salesMonthly).orderBy(asc(salesMonthly.month)),
    ]);
    const rawById = new Map(raws.map(r => [r.id, r]));
    const counts = new Map<string, number>(); for (const p of all.filter(x => x.status === "active")) counts.set(p.ean, (counts.get(p.ean) ?? 0) + 1);
    const dup = new Set(Array.from(counts).filter(([, n]) => n > 1).map(([e]) => e));
    const usage = new Map<number, number>(); for (const p of all) if (p.rawMaterialId) usage.set(p.rawMaterialId, (usage.get(p.rawMaterialId) ?? 0) + 1);
    const months = Array.from(new Set(monthly.map(m => m.month))).sort().slice(-6);
    const spark = new Map<string, number[]>();
    for (const m of monthly) { if (!months.includes(m.month)) continue; const arr = spark.get(m.ean) ?? months.map(() => 0); arr[months.indexOf(m.month)] = m.fba + m.fbm; spark.set(m.ean, arr); }
    return {
      months,
      products: all.map(p => ({ ...view(p, p.rawMaterialId ? rawById.get(p.rawMaterialId) : undefined, sales.get(p.ean), dup, p.rawMaterialId ? (usage.get(p.rawMaterialId) ?? 1) - 1 : 0), spark: spark.get(p.ean) ?? null })),
      rawMaterials: raws.map(r => {
        const items = all.filter(p => p.rawMaterialId === r.id && p.status === "active").map(p => { const s = sales.get(p.ean); return { sales30: s ? s.salesFba30 + s.salesFbm30 : null, unitWeightG: p.unitWeightG }; });
        return { ...r, productCount: usage.get(r.id) ?? 0, ...rawUsage(r.stockKg, items) };
      }).sort((a, b) => a.name.localeCompare(b.name, "pl")),
    };
  }),

  get: protectedProcedure.input(z.object({ id: z.number().int().positive() })).query(async ({ input }) => {
    const d = await db();
    const p = (await d.select().from(products).where(eq(products.id, input.id)).limit(1))[0];
    if (!p) throw new TRPCError({ code: "NOT_FOUND", message: "Nie znaleziono produktu" });
    const raw = p.rawMaterialId ? (await d.select().from(rawMaterials).where(eq(rawMaterials.id, p.rawMaterialId)).limit(1))[0] : undefined;
    const siblings = p.rawMaterialId ? await d.select({ id: products.id, namePl: products.namePl, unitWeightG: products.unitWeightG }).from(products).where(eq(products.rawMaterialId, p.rawMaterialId)) : [];
    const changes = await d.select().from(productChanges).where(eq(productChanges.entityId, p.id)).orderBy(desc(productChanges.at)).limit(50);
    const monthly = await d.select().from(salesMonthly).where(eq(salesMonthly.ean, p.ean)).orderBy(asc(salesMonthly.month));
    const daily = await d.select({ day: salesHistory.day, fba: salesHistory.salesFba30, fbm: salesHistory.salesFbm30 }).from(salesHistory).where(eq(salesHistory.ean, p.ean)).orderBy(asc(salesHistory.day));
    const sales = (await latestSalesByEan()).get(p.ean);
    return { ...view(p, raw, sales, new Set(), siblings.length - 1), siblings: siblings.filter(s => s.id !== p.id), changes: changes.filter(c => c.entity === "product"), monthly, daily };
  }),

  create: protectedProcedure.input(productInput).mutation(async ({ ctx, input }) => {
    const role = roleFrom(ctx.req); requireRole(role, ["biuro"], "dodawać produktów");
    const d = await db();
    const { newRawMaterialName, rawStockKg, ...data } = input;
    // Bez wybranego surowca zakładamy własny surowiec produktu (nazwa z produktu) – wystarczy wpisać kg.
    const rawMaterialId = (await resolveRaw(input)) ?? (await d.insert(rawMaterials).values({ name: rawNameFromProduct(input.namePl) }).returning({ id: rawMaterials.id }))[0].id;
    if (rawStockKg != null) await d.update(rawMaterials).set({ stockKg: rawStockKg, stockUpdatedAt: new Date(), stockUpdatedBy: role }).where(eq(rawMaterials.id, rawMaterialId));
    const res = await d.insert(products).values({ ...data, rawMaterialId, source: "panel" }).returning({ id: products.id });
    await d.insert(productChanges).values({ entity: "product", entityId: res[0].id, field: "utworzono", newValue: input.namePl, who: role });
    return { id: res[0].id };
  }),

  update: protectedProcedure.input(productInput.partial().extend({ id: z.number().int().positive() })).mutation(async ({ ctx, input }) => {
    const role = roleFrom(ctx.req); requireRole(role, ["biuro"], "edytować produktów");
    const d = await db();
    const before = (await d.select().from(products).where(eq(products.id, input.id)).limit(1))[0];
    if (!before) throw new TRPCError({ code: "NOT_FOUND", message: "Nie znaleziono produktu" });
    const { id, newRawMaterialName, rawStockKg, ...patch } = input;
    const next: Record<string, unknown> = { ...patch };
    if (patch.orderBlocked === false) next.orderBlockReason = null;
    if (newRawMaterialName || input.rawMaterialId !== undefined) next.rawMaterialId = await resolveRaw(input);
    await d.update(products).set(next).where(eq(products.id, id));
    const changed = await logChanges("product", id, before, next, role);
    return { changed };
  }),

  setStatus: protectedProcedure.input(z.object({ id: z.number().int().positive(), status: z.enum(["active", "archived"]) })).mutation(async ({ ctx, input }) => {
    const role = roleFrom(ctx.req); requireRole(role, ["biuro"], "archiwizować produktów");
    const d = await db();
    const before = (await d.select().from(products).where(eq(products.id, input.id)).limit(1))[0];
    await d.update(products).set({ status: input.status }).where(eq(products.id, input.id));
    await logChanges("product", input.id, before ?? {}, { status: input.status }, role);
    return { ok: true };
  }),

  updateRaw: protectedProcedure.input(z.object({ id: z.number().int().positive(), name: z.string().trim().min(2).max(200).optional(), stockKg: z.number().min(0).max(1_000_000).nullable().optional(), notes: z.string().max(2000).nullable().optional() })).mutation(async ({ ctx, input }) => {
    const role = roleFrom(ctx.req);
    requireRole(role, input.name !== undefined ? ["biuro"] : ["biuro", "zakupy"], input.name !== undefined ? "zmieniać nazw surowców" : "zmieniać stanów surowca");
    const d = await db();
    const before = (await d.select().from(rawMaterials).where(eq(rawMaterials.id, input.id)).limit(1))[0];
    if (!before) throw new TRPCError({ code: "NOT_FOUND", message: "Nie znaleziono surowca" });
    const { id, ...patch } = input;
    const next: Record<string, unknown> = { ...patch };
    if (patch.stockKg !== undefined) { next.stockUpdatedAt = new Date(); next.stockUpdatedBy = role; }
    await d.update(rawMaterials).set(next).where(eq(rawMaterials.id, id));
    await logChanges("raw", id, before, patch, role);
    return { ok: true };
  }),

  createRaw: protectedProcedure.input(z.object({ name: z.string().trim().min(2).max(200), stockKg: z.number().min(0).nullable().optional() })).mutation(async ({ ctx, input }) => {
    const role = roleFrom(ctx.req); requireRole(role, ["biuro", "zakupy"], "dodawać surowców");
    const d = await db();
    const res = await d.insert(rawMaterials).values({ name: input.name, stockKg: input.stockKg ?? null, stockUpdatedAt: input.stockKg != null ? new Date() : null, stockUpdatedBy: input.stockKg != null ? role : null }).returning({ id: rawMaterials.id });
    return { id: res[0].id };
  }),

  /** Wstrzymanie / wznowienie zamawiania produktu z powodem. */
  setOrderBlock: protectedProcedure.input(z.object({ id: z.number().int().positive(), blocked: z.boolean(), reason: z.string().trim().max(500).optional().nullable() })).mutation(async ({ ctx, input }) => {
    const role = roleFrom(ctx.req); requireRole(role, ["biuro"], "wstrzymywać zamawiania");
    const d = await db();
    const before = (await d.select().from(products).where(eq(products.id, input.id)).limit(1))[0];
    if (!before) throw new TRPCError({ code: "NOT_FOUND", message: "Nie znaleziono produktu" });
    const next = { orderBlocked: input.blocked, orderBlockReason: input.blocked ? (input.reason || null) : null };
    await d.update(products).set(next).where(eq(products.id, input.id));
    await logChanges("product", input.id, before, next, role);
    return { ok: true };
  }),

  /** Łączenie zdublowanych surowców: produkty przechodzą do surowca docelowego, stany się sumują. */
  mergeRaw: protectedProcedure.input(z.object({ targetId: z.number().int().positive(), sourceIds: z.array(z.number().int().positive()).min(1).max(50), name: z.string().trim().min(2).max(200).optional() })).mutation(async ({ ctx, input }) => {
    const role = roleFrom(ctx.req); requireRole(role, ["biuro", "zakupy"], "łączyć surowców");
    const d = await db();
    const ids = Array.from(new Set([input.targetId, ...input.sourceIds]));
    const rows = await d.select().from(rawMaterials).where(inArray(rawMaterials.id, ids));
    const target = rows.find(r => r.id === input.targetId);
    if (!target || rows.length !== ids.length) throw new TRPCError({ code: "NOT_FOUND", message: "Nie znaleziono któregoś surowca" });
    const sources = rows.filter(r => r.id !== target.id);
    if (!sources.length) throw new TRPCError({ code: "BAD_REQUEST", message: "Zaznacz co najmniej dwa surowce" });
    const stockKg = mergedStock(rows.map(r => r.stockKg));
    const name = input.name || target.name;
    await d.update(products).set({ rawMaterialId: target.id }).where(inArray(products.rawMaterialId, sources.map(s => s.id)));
    await d.update(rawMaterials).set({ name, stockKg, stockUpdatedAt: stockKg != target.stockKg ? new Date() : target.stockUpdatedAt, stockUpdatedBy: stockKg != target.stockKg ? role : target.stockUpdatedBy }).where(eq(rawMaterials.id, target.id));
    await d.delete(rawMaterials).where(inArray(rawMaterials.id, sources.map(s => s.id)));
    await d.insert(productChanges).values({ entity: "raw", entityId: target.id, field: "połączono", oldValue: sources.map(s => `${s.name}${s.stockKg != null ? ` (${s.stockKg} kg)` : ""}`).join(", "), newValue: `${name}${stockKg != null ? ` (${stockKg} kg)` : ""}`, who: role });
    return { id: target.id, stockKg, merged: sources.length };
  }),

  rawHistory: protectedProcedure.input(z.object({ id: z.number().int().positive() })).query(async ({ input }) => {
    const d = await db();
    return (await d.select().from(productChanges).where(eq(productChanges.entityId, input.id)).orderBy(desc(productChanges.at)).limit(30)).filter(c => c.entity === "raw");
  }),

  exportCsv: protectedProcedure.input(z.object({ ids: z.array(z.number().int()).optional() }).optional()).query(async ({ input }) => {
    const d = await db();
    const all = input?.ids?.length ? await d.select().from(products).where(inArray(products.id, input.ids)) : await d.select().from(products).orderBy(asc(products.namePl));
    const raws = new Map((await d.select().from(rawMaterials)).map(r => [r.id, r]));
    return toCsv(all.map(p => { const r = p.rawMaterialId ? raws.get(p.rawMaterialId) : undefined; return { ...p, rawMaterial: r?.name ?? "", rawStockKg: r?.stockKg ?? "", status: p.status === "active" ? "aktywny" : "zarchiwizowany" }; }));
  }),

  /** Import CSV: najpierw podgląd zmian, potem zatwierdzenie. Dopasowanie po EAN; nowe EAN-y = nowe produkty. */
  importCsv: protectedProcedure.input(z.object({ csv: z.string().max(5_000_000), apply: z.boolean() })).mutation(async ({ ctx, input }) => {
    const role = roleFrom(ctx.req); requireRole(role, ["biuro"], "importować produktów");
    const d = await db();
    const rows = parseCsv(input.csv).map(csvRowToProduct);
    const all = await d.select().from(products);
    const byEan = new Map(all.map(p => [p.ean, p]));
    const raws = await d.select().from(rawMaterials);
    const rawByName = new Map(raws.map(r => [r.name.toLocaleLowerCase("pl-PL"), r]));
    const result = { created: 0, updated: 0, unchanged: 0, skipped: 0, errors: [] as string[], preview: [] as Array<{ ean: string; name: string; action: "nowy" | "zmiana" | "bez zmian" | "pominięty"; fields: string[] }> };
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      if (!r.ean) { result.skipped++; result.errors.push(`Wiersz ${i + 2}: brak EAN`); continue; }
      const existing = byEan.get(r.ean);
      const { rawMaterial, rawStockKg, ...fields } = r;
      const patch = Object.fromEntries(Object.entries(fields).filter(([k, v]) => v !== undefined && k !== "ean")) as Record<string, unknown>;
      if (!existing) {
        if (!r.namePl) { result.skipped++; result.errors.push(`Wiersz ${i + 2}: nowy produkt bez nazwy PL`); result.preview.push({ ean: r.ean, name: "—", action: "pominięty", fields: [] }); continue; }
        result.created++; result.preview.push({ ean: r.ean, name: r.namePl, action: "nowy", fields: Object.keys(patch) });
        if (input.apply) {
          const rawName = rawMaterial || rawNameFromProduct(r.namePl);
          const rawId = (rawMaterial ? rawByName.get(rawMaterial.toLocaleLowerCase("pl-PL"))?.id : undefined) ?? (await d.insert(rawMaterials).values({ name: rawName, stockKg: rawStockKg ?? null, stockUpdatedAt: rawStockKg != null ? new Date() : null, stockUpdatedBy: rawStockKg != null ? role : null }).returning({ id: rawMaterials.id }))[0].id;
          const res = await d.insert(products).values({ ean: r.ean, namePl: r.namePl, nameDe: r.nameDe ?? null, qtyPerSet: r.qtyPerSet ?? 1, unitWeightG: r.unitWeightG ?? null, vatRate: r.vatRate ?? 7, channelFba: r.channelFba ?? false, channelFbm: r.channelFbm ?? true, cartonQty: r.cartonQty ?? null, cartonsPerPallet: r.cartonsPerPallet ?? null, rawMaterialId: rawId, notes: r.notes ?? null, orderBlocked: r.orderBlocked ?? false, orderBlockReason: r.orderBlockReason ?? null, source: "import CSV" }).returning({ id: products.id });
          await d.insert(productChanges).values({ entity: "product", entityId: res[0].id, field: "utworzono (import CSV)", newValue: r.namePl, who: role });
        }
        continue;
      }
      const diff = Object.keys(patch).filter(k => String((existing as Record<string, unknown>)[k] ?? "") !== String(patch[k] ?? ""));
      if (!diff.length) { result.unchanged++; continue; }
      result.updated++; result.preview.push({ ean: r.ean, name: existing.namePl, action: "zmiana", fields: diff });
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
