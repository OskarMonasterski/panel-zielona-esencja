import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { and, asc, desc, eq, gte, inArray, lte, ne } from "drizzle-orm";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import type { Express } from "express";
import { extractText, getDocumentProxy } from "unpdf";
import { alerts, orderLines, orders, products, shipmentEvents, shipments, type ShipmentRow } from "../drizzle/schema";
import { protectedProcedure, router } from "./_core/trpc";
import { dataDir, getDb } from "./db";
import { getOpt, roleFrom, setOpt, type Role } from "./products";
import { isoDay, nextWorkday, palletLimit, palletsFor, parseLabelPages, statusFromPacked, type DhlLabel, type FbaLabel } from "./labelsLogic";

async function db() {
  const d = await getDb();
  if (!d) throw new Error("Baza danych jest niedostępna");
  return d;
}
function requireRole(role: Role, allowed: Role[], what: string) {
  if (!allowed.includes(role)) throw new TRPCError({ code: "FORBIDDEN", message: `Rola „${role}” nie może: ${what}.` });
}
const who = z.string().trim().max(80).optional().nullable();
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const baseDir = () => path.join(dataDir(), "pliki", "wysylki");
const tmpDir = () => path.join(baseDir(), "tmp");
const TRANSPORT_KEY = "shipments.transport";
type Transport = { perTruck: number; mondayTrucks: number; extra: Record<string, number> };
const getTransport = async (): Promise<Transport> => ({ perTruck: 12, mondayTrucks: 2, extra: {}, ...(await getOpt<Partial<Transport>>(TRANSPORT_KEY, {})) });

async function logEvent(e: { shipmentId: number; kind: string; cartons?: number | null; who?: string | null; role: Role; note?: string | null }) {
  const d = await db();
  await d.insert(shipmentEvents).values({ shipmentId: e.shipmentId, kind: e.kind, cartons: e.cartons ?? null, who: e.who || null, role: e.role, note: e.note ?? null });
}
async function getShipment(id: number) {
  const d = await db();
  const s = (await d.select().from(shipments).where(eq(shipments.id, id)).limit(1))[0];
  if (!s) throw new TRPCError({ code: "NOT_FOUND", message: "Nie znaleziono wysyłki" });
  return s;
}
/** Usuwa pliki tymczasowe starsze niż dzień (porzucone podglądy etykiet). */
function cleanTmp() {
  try { for (const f of fs.readdirSync(tmpDir())) { const p = path.join(tmpDir(), f); if (Date.now() - fs.statSync(p).mtimeMs > 86_400_000) fs.unlinkSync(p); } } catch { /* brak folderu */ }
}
const safeTmp = (key: string) => { if (!/^[a-f0-9]{24}\.pdf$/.test(key)) throw new TRPCError({ code: "BAD_REQUEST", message: "Nieprawidłowy plik" }); return path.join(tmpDir(), key); };

async function readPdfPages(buf: Buffer): Promise<string[]> {
  const pdf = await getDocumentProxy(new Uint8Array(buf));
  const { text } = await extractText(pdf, { mergePages: false });
  return text as string[];
}

export function registerShipmentFileRoutes(app: Express) {
  app.get("/api/pliki/wysylka/:id/:kind", async (req, res) => {
    try {
      const id = Number(req.params.id); const kind = req.params.kind;
      if (!Number.isFinite(id) || (kind !== "fba" && kind !== "dhl")) { res.status(400).end(); return; }
      const s = await getShipment(id);
      const key = kind === "fba" ? s.fbaFile : s.dhlFile;
      const name = kind === "fba" ? s.fbaFileName : s.dhlFileName;
      if (!key) { res.status(404).send("Brak pliku"); return; }
      const file = path.join(baseDir(), String(id), path.basename(key));
      if (!fs.existsSync(file)) { res.status(404).send("Plik nie istnieje"); return; }
      res.setHeader("Content-Type", "application/pdf");
      res.setHeader("Content-Disposition", `${req.query.pobierz ? "attachment" : "inline"}; filename*=UTF-8''${encodeURIComponent(name || `${kind}.pdf`)}`);
      fs.createReadStream(file).pipe(res);
    } catch { res.status(404).end(); }
  });
}

function shipmentView(s: ShipmentRow, prod?: { id: number; namePl: string; nameDe: string | null; ean: string; cartonsPerPallet: number | null } | null) {
  return {
    ...s,
    product: prod ? { id: prod.id, namePl: prod.namePl, nameDe: prod.nameDe, ean: prod.ean } : null,
    pallets: palletsFor(s.cartons, prod?.cartonsPerPallet),
    hasFba: !!s.fbaFile, hasDhl: !!s.dhlFile,
  };
}

const itemInput = z.object({
  fbaTmp: z.string().nullable().optional(), fbaName: z.string().max(200).nullable().optional(),
  dhlTmp: z.string().nullable().optional(), dhlName: z.string().max(200).nullable().optional(),
  fbaId: z.string().max(20).nullable().optional(), productId: z.number().int().positive().nullable().optional(),
  sku: z.string().max(60).nullable().optional(), labelName: z.string().max(200).nullable().optional(),
  destination: z.string().max(200).nullable().optional(), destinationCode: z.string().max(10).nullable().optional(),
  cartons: z.number().int().min(1).max(5000), qtyPerCarton: z.number().int().min(0).max(100000).nullable().optional(),
  weightKg: z.number().min(0).max(1000).nullable().optional(), bestBefore: z.string().max(20).nullable().optional(),
  dhlCount: z.number().int().nullable().optional(), dhlRefOk: z.boolean().nullable().optional(),
  departureDate: day, rememberSku: z.boolean().optional(), notes: z.string().max(500).nullable().optional(),
});

export const shipmentsRouter = router({
  /** Odczyt etykiet: można wrzucić wiele PDF-ów naraz – pary FBA + DHL łączą się po numerze wysyłki. */
  parseLabels: protectedProcedure.input(z.object({ files: z.array(z.object({ name: z.string().max(200), base64: z.string().max(40_000_000) })).min(1).max(40) })).mutation(async ({ ctx, input }) => {
    requireRole(roleFrom(ctx.req), ["biuro"], "dodawać wysyłek");
    cleanTmp();
    fs.mkdirSync(tmpDir(), { recursive: true });
    const d = await db();
    const prods = await d.select().from(products);
    const existing = await d.select({ fbaId: shipments.fbaId, id: shipments.id, departureDate: shipments.departureDate }).from(shipments);
    const groups = new Map<string, { fbaId: string | null; fba?: FbaLabel & { tmp: string; name: string }; dhl?: Omit<DhlLabel, "refs"> & { tmp: string; name: string; refsOk: boolean } }>();
    const unknown: string[] = [];
    let n = 0;
    for (const f of input.files) {
      const buf = Buffer.from(f.base64, "base64");
      if (buf.subarray(0, 4).toString() !== "%PDF") { unknown.push(`${f.name} – to nie jest PDF`); continue; }
      let parsed;
      try { parsed = parseLabelPages(await readPdfPages(buf)); } catch { unknown.push(`${f.name} – nie udało się odczytać PDF`); continue; }
      if (parsed.kind === "unknown") { unknown.push(`${f.name} – nie wygląda na etykietę FBA ani DHL`); continue; }
      const tmp = `${crypto.randomBytes(12).toString("hex")}.pdf`;
      fs.writeFileSync(path.join(tmpDir(), tmp), buf);
      const key = parsed.fbaId ?? `bez-numeru-${n++}`;
      const g = groups.get(key) ?? { fbaId: parsed.fbaId };
      if (parsed.kind === "fba") g.fba = { ...parsed, tmp, name: f.name };
      else { const { refs, ...rest } = parsed; g.dhl = { ...rest, tmp, name: f.name, refsOk: refs.length > 0 && refs.every(r => r.startsWith(parsed.fbaId ?? "#")) }; }
      groups.set(key, g);
    }
    const items = Array.from(groups.values()).map(g => {
      const sku = g.fba?.sku ?? null;
      const match = sku ? prods.find(p => p.fbaSku === sku) ?? prods.find(p => p.ean === sku) ?? (g.fba?.ean ? prods.find(p => p.ean === g.fba!.ean) : undefined) : undefined;
      const warnings: string[] = [];
      if (!g.fba) warnings.push("Brak etykiety FBA – dodaj PDF z Amazona (z numerem wysyłki i liczbą kartonów).");
      if (!g.dhl) warnings.push("Brak etykiety DHL.");
      if (g.fba && g.dhl && g.dhl.count !== g.fba.cartons) warnings.push(`Liczba etykiet DHL (${g.dhl.count}) różni się od liczby kartonów (${g.fba.cartons}).`);
      if (g.dhl && !g.dhl.refsOk) warnings.push("Etykiety DHL mają inny numer wysyłki niż FBA.");
      if (g.fba && g.dhl && g.fba.weightKg && g.dhl.weightKg && Math.abs(g.fba.weightKg - g.dhl.weightKg) > 1) warnings.push(`Waga kartonu różni się: FBA ${g.fba.weightKg} kg, DHL ${g.dhl.weightKg} kg.`);
      const dup = g.fbaId ? existing.find(e => e.fbaId === g.fbaId) : undefined;
      if (dup) warnings.push(`Ta wysyłka już jest w panelu (wyjazd ${dup.departureDate}).`);
      return {
        fbaId: g.fbaId, duplicate: !!dup,
        fba: g.fba ? { tmp: g.fba.tmp, name: g.fba.name, cartons: g.fba.cartons, qtyPerCarton: g.fba.qtyPerCarton, sku: g.fba.sku, labelName: g.fba.labelName, destination: g.fba.destination, destinationCode: g.fba.destinationCode, weightKg: g.fba.weightKg, bestBefore: g.fba.bestBefore } : null,
        dhl: g.dhl ? { tmp: g.dhl.tmp, name: g.dhl.name, count: g.dhl.count, destination: g.dhl.destination, refsOk: g.dhl.refsOk } : null,
        product: match ? { id: match.id, namePl: match.namePl, ean: match.ean } : null,
        warnings,
      };
    });
    return { items, unknown, suggestedDate: nextWorkday(new Date()) };
  }),

  create: protectedProcedure.input(z.object({ items: z.array(itemInput).min(1).max(40), who })).mutation(async ({ ctx, input }) => {
    const role = roleFrom(ctx.req); requireRole(role, ["biuro"], "dodawać wysyłek");
    const d = await db();
    const ids: number[] = [];
    for (const it of input.items) {
      const res = await d.insert(shipments).values({
        fbaId: it.fbaId ?? null, productId: it.productId ?? null, sku: it.sku ?? null, labelName: it.labelName ?? null,
        destination: it.destination ?? null, destinationCode: it.destinationCode ?? null, cartons: it.cartons, qtyPerCarton: it.qtyPerCarton ?? null,
        totalQty: it.cartons * (it.qtyPerCarton ?? 0), cartonWeightKg: it.weightKg ?? null, bestBefore: it.bestBefore ?? null,
        departureDate: it.departureDate, dhlCount: it.dhlCount ?? null, dhlRefOk: it.dhlRefOk ?? null, notes: it.notes ?? null, createdBy: input.who || null,
      }).returning({ id: shipments.id });
      const id = res[0].id; ids.push(id);
      const dir = path.join(baseDir(), String(id)); fs.mkdirSync(dir, { recursive: true });
      const patch: Partial<ShipmentRow> = {};
      for (const kind of ["fba", "dhl"] as const) {
        const tmp = kind === "fba" ? it.fbaTmp : it.dhlTmp;
        if (!tmp) continue;
        const src = safeTmp(tmp);
        if (!fs.existsSync(src)) continue;
        const key = `${kind}-${Date.now()}.pdf`;
        fs.renameSync(src, path.join(dir, key));
        if (kind === "fba") Object.assign(patch, { fbaFile: key, fbaFileName: it.fbaName ?? "etykiety-fba.pdf" });
        else Object.assign(patch, { dhlFile: key, dhlFileName: it.dhlName ?? "etykiety-dhl.pdf" });
      }
      if (Object.keys(patch).length) await d.update(shipments).set(patch).where(eq(shipments.id, id));
      if (it.rememberSku && it.productId && it.sku) await d.update(products).set({ fbaSku: it.sku }).where(eq(products.id, it.productId));
      await logEvent({ shipmentId: id, kind: "utworzono", cartons: it.cartons, who: input.who, role, note: `wyjazd ${it.departureDate}` });
    }
    return { ids };
  }),

  /** Tydzień (lub zakres) dni wyjazdu z wysyłkami, limitami aut i licznikami kartonów. */
  week: protectedProcedure.input(z.object({ from: day, to: day })).query(async ({ input }) => {
    const d = await db();
    const rows = await d.select().from(shipments).where(and(gte(shipments.departureDate, input.from), lte(shipments.departureDate, input.to))).orderBy(asc(shipments.departureDate), asc(shipments.id));
    const prods = await d.select({ id: products.id, namePl: products.namePl, nameDe: products.nameDe, ean: products.ean, cartonsPerPallet: products.cartonsPerPallet }).from(products);
    const byId = new Map(prods.map(p => [p.id, p]));
    const tr = await getTransport();
    const list = rows.map(s => shipmentView(s, s.productId ? byId.get(s.productId) : null));
    const days: Array<{ date: string; trucks: number; limit: number; pallets: number; cartons: number; packed: number; count: number; problems: number; shipped: number }> = [];
    for (let dt = new Date(`${input.from}T00:00:00`); isoDay(dt) <= input.to; dt.setDate(dt.getDate() + 1)) {
      if (dt.getDay() === 0 || dt.getDay() === 6) continue;
      const iso = isoDay(dt); const items = list.filter(s => s.departureDate === iso);
      const { trucks, limit } = palletLimit(iso, tr);
      days.push({ date: iso, trucks, limit, pallets: items.reduce((a, s) => a + s.pallets, 0), cartons: items.reduce((a, s) => a + s.cartons, 0), packed: items.reduce((a, s) => a + Math.min(s.packedCartons, s.cartons), 0), count: items.length, problems: items.filter(s => s.status === "brak").length, shipped: items.filter(s => s.status === "wyslana").length });
    }
    return { days, shipments: list, transport: tr };
  }),

  /** Zaległe: wysyłki z minionych dni, które nie wyjechały (żeby nic nie zginęło). */
  overdue: protectedProcedure.query(async () => {
    const d = await db();
    const today = isoDay(new Date());
    const rows = await d.select().from(shipments).where(and(lte(shipments.departureDate, today), ne(shipments.status, "wyslana"))).orderBy(asc(shipments.departureDate));
    return rows.filter(r => r.departureDate < today).map(r => ({ id: r.id, departureDate: r.departureDate, labelName: r.labelName, fbaId: r.fbaId, status: r.status }));
  }),

  stats: protectedProcedure.query(async () => {
    const d = await db();
    const now = new Date();
    const start = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate());
    const today = start(now); const week = start(now); week.setDate(week.getDate() - ((week.getDay() + 6) % 7)); const month = new Date(now.getFullYear(), now.getMonth(), 1);
    const ev = await d.select().from(shipmentEvents).where(and(eq(shipmentEvents.kind, "spakowano"), gte(shipmentEvents.at, month < week ? month : week)));
    const sum = (from: Date) => ev.filter(e => e.at && e.at >= from).reduce((a, e) => a + (e.cartons ?? 0), 0);
    return { today: sum(today), week: sum(week), month: sum(month) };
  }),

  history: protectedProcedure.input(z.object({ id: z.number().int().positive() })).query(async ({ input }) => {
    const d = await db();
    return d.select().from(shipmentEvents).where(eq(shipmentEvents.shipmentId, input.id)).orderBy(desc(shipmentEvents.at)).limit(100);
  }),

  /** Archiwum: wysłane, najnowsze na górze. */
  archive: protectedProcedure.input(z.object({ q: z.string().max(100).optional() })).query(async ({ input }) => {
    const d = await db();
    const rows = await d.select().from(shipments).where(eq(shipments.status, "wyslana")).orderBy(desc(shipments.departureDate), desc(shipments.id)).limit(500);
    const prods = await d.select({ id: products.id, namePl: products.namePl, nameDe: products.nameDe, ean: products.ean, cartonsPerPallet: products.cartonsPerPallet }).from(products);
    const byId = new Map(prods.map(p => [p.id, p]));
    const t = (input.q ?? "").trim().toLocaleLowerCase("pl-PL");
    return rows.map(s => shipmentView(s, s.productId ? byId.get(s.productId) : null)).filter(s => !t || `${s.product?.namePl ?? ""} ${s.labelName ?? ""} ${s.fbaId ?? ""} ${s.product?.ean ?? ""} ${s.destination ?? ""}`.toLocaleLowerCase("pl-PL").includes(t));
  }),

  /** Magazyn wpisuje, ile kartonów spakował (można partiami). */
  setPacked: protectedProcedure.input(z.object({ id: z.number().int().positive(), packed: z.number().int().min(0).max(5000), who: z.string().trim().min(1, "Wpisz swoje imię w „Podpisujesz się jako”").max(80) })).mutation(async ({ ctx, input }) => {
    const role = roleFrom(ctx.req); requireRole(role, ["biuro", "magazyn"], "pakować wysyłek");
    const d = await db();
    const s = await getShipment(input.id);
    if (s.status === "wyslana") throw new TRPCError({ code: "BAD_REQUEST", message: "Wysyłka już wyjechała" });
    const packed = Math.min(input.packed, s.cartons);
    const status = statusFromPacked(packed, s.cartons);
    await d.update(shipments).set({ packedCartons: packed, status, packedBy: input.who, packedAt: status === "spakowana" ? new Date() : s.packedAt, problemNote: null }).where(eq(shipments.id, s.id));
    const delta = packed - Math.min(s.packedCartons, s.cartons);
    if (delta !== 0) await logEvent({ shipmentId: s.id, kind: "spakowano", cartons: delta, who: input.who, role, note: `${packed}/${s.cartons} kart.` });
    return { status };
  }),

  /** Auto wyjechało: wszystkie spakowane z danego dnia (albo wybrane) dostają status „wysłana”. */
  markShipped: protectedProcedure.input(z.object({ ids: z.array(z.number().int().positive()).min(1).max(200), who: z.string().trim().min(1, "Wpisz swoje imię w „Podpisujesz się jako”").max(80) })).mutation(async ({ ctx, input }) => {
    const role = roleFrom(ctx.req); requireRole(role, ["biuro", "magazyn"], "oznaczać wyjazdu");
    const d = await db();
    const rows = await d.select().from(shipments).where(inArray(shipments.id, input.ids));
    for (const s of rows) {
      if (s.status === "wyslana") continue;
      const extra = s.cartons - Math.min(s.packedCartons, s.cartons);
      await d.update(shipments).set({ status: "wyslana", shippedAt: new Date(), packedCartons: s.cartons, packedAt: s.packedAt ?? new Date(), packedBy: s.packedBy ?? input.who, problemNote: null }).where(eq(shipments.id, s.id));
      if (extra > 0) await logEvent({ shipmentId: s.id, kind: "spakowano", cartons: extra, who: input.who, role, note: "przy wyjeździe" });
      await logEvent({ shipmentId: s.id, kind: "wyjechało", cartons: s.cartons, who: input.who, role });
    }
    return { ok: true };
  }),

  undoShipped: protectedProcedure.input(z.object({ id: z.number().int().positive(), who })).mutation(async ({ ctx, input }) => {
    const role = roleFrom(ctx.req); requireRole(role, ["biuro", "magazyn"], "cofać wyjazdu");
    const d = await db();
    const s = await getShipment(input.id);
    await d.update(shipments).set({ status: "spakowana", shippedAt: null }).where(eq(shipments.id, s.id));
    await logEvent({ shipmentId: s.id, kind: "cofnięto wyjazd", who: input.who, role });
    return { ok: true };
  }),

  reportProblem: protectedProcedure.input(z.object({ id: z.number().int().positive(), note: z.string().trim().min(2, "Napisz, czego brakuje").max(300), who: z.string().trim().min(1, "Wpisz swoje imię w „Podpisujesz się jako”").max(80) })).mutation(async ({ ctx, input }) => {
    const role = roleFrom(ctx.req); requireRole(role, ["biuro", "magazyn"], "zgłaszać braków");
    const d = await db();
    const s = await getShipment(input.id);
    await d.update(shipments).set({ status: "brak", problemNote: input.note }).where(eq(shipments.id, s.id));
    await logEvent({ shipmentId: s.id, kind: "brak towaru", who: input.who, role, note: input.note });
    const p = s.productId ? (await d.select().from(products).where(eq(products.id, s.productId)).limit(1))[0] : undefined;
    await d.insert(alerts).values({ dedupeKey: `ship-problem-${s.id}-${Date.now()}`, kind: "problem", severity: "high", title: `Brak towaru do wysyłki: ${p?.namePl || s.labelName || s.fbaId}`, body: `Zgłosił(a) ${input.who}: ${input.note} · wyjazd ${s.departureDate} · ${s.cartons} kart.${s.fbaId ? ` · ${s.fbaId}` : ""}`, ean: p?.ean ?? null, day: isoDay(new Date()) }).onConflictDoNothing();
    return { ok: true };
  }),

  clearProblem: protectedProcedure.input(z.object({ id: z.number().int().positive(), who })).mutation(async ({ ctx, input }) => {
    const role = roleFrom(ctx.req); requireRole(role, ["biuro", "magazyn"], "zamykać braków");
    const d = await db();
    const s = await getShipment(input.id);
    await d.update(shipments).set({ status: statusFromPacked(s.packedCartons, s.cartons), problemNote: null }).where(eq(shipments.id, s.id));
    await logEvent({ shipmentId: s.id, kind: "brak rozwiązany", who: input.who, role });
    return { ok: true };
  }),

  update: protectedProcedure.input(z.object({ id: z.number().int().positive(), departureDate: day.optional(), notes: z.string().max(500).nullable().optional(), productId: z.number().int().positive().nullable().optional(), cartons: z.number().int().min(1).max(5000).optional(), qtyPerCarton: z.number().int().min(0).max(100000).optional(), who })).mutation(async ({ ctx, input }) => {
    const role = roleFrom(ctx.req); requireRole(role, ["biuro"], "zmieniać wysyłek");
    const d = await db();
    const s = await getShipment(input.id);
    const patch: Partial<ShipmentRow> = {};
    if (input.departureDate && input.departureDate !== s.departureDate) patch.departureDate = input.departureDate;
    if (input.notes !== undefined) patch.notes = input.notes;
    if (input.productId !== undefined) patch.productId = input.productId;
    if (input.cartons !== undefined || input.qtyPerCarton !== undefined) {
      patch.cartons = input.cartons ?? s.cartons; patch.qtyPerCarton = input.qtyPerCarton ?? s.qtyPerCarton;
      patch.totalQty = patch.cartons * (patch.qtyPerCarton ?? 0);
    }
    await d.update(shipments).set(patch).where(eq(shipments.id, s.id));
    if (patch.departureDate) await logEvent({ shipmentId: s.id, kind: "przeniesiono", who: input.who, role, note: `${s.departureDate} → ${patch.departureDate}` });
    return { ok: true };
  }),

  /** Podmiana etykiety (np. Amazon wygenerował nowe). */
  replaceLabel: protectedProcedure.input(z.object({ id: z.number().int().positive(), kind: z.enum(["fba", "dhl"]), file: z.object({ name: z.string().max(200), base64: z.string().max(40_000_000) }), who })).mutation(async ({ ctx, input }) => {
    const role = roleFrom(ctx.req); requireRole(role, ["biuro"], "zmieniać etykiet");
    const d = await db();
    const s = await getShipment(input.id);
    const buf = Buffer.from(input.file.base64, "base64");
    if (buf.subarray(0, 4).toString() !== "%PDF") throw new TRPCError({ code: "BAD_REQUEST", message: "To nie jest plik PDF" });
    const parsed = parseLabelPages(await readPdfPages(buf).catch(() => []));
    if (parsed.kind !== "unknown" && parsed.kind !== input.kind) throw new TRPCError({ code: "BAD_REQUEST", message: `To wygląda na etykietę ${parsed.kind.toUpperCase()}, a nie ${input.kind.toUpperCase()}` });
    const dir = path.join(baseDir(), String(s.id)); fs.mkdirSync(dir, { recursive: true });
    const key = `${input.kind}-${Date.now()}.pdf`;
    fs.writeFileSync(path.join(dir, key), buf);
    const old = input.kind === "fba" ? s.fbaFile : s.dhlFile;
    if (old) { try { fs.unlinkSync(path.join(dir, path.basename(old))); } catch { /* */ } }
    const patch: Partial<ShipmentRow> = input.kind === "fba" ? { fbaFile: key, fbaFileName: input.file.name } : { dhlFile: key, dhlFileName: input.file.name };
    if (parsed.kind === "fba") Object.assign(patch, { fbaId: parsed.fbaId, cartons: parsed.cartons, qtyPerCarton: parsed.qtyPerCarton, totalQty: parsed.cartons * (parsed.qtyPerCarton ?? 0), destination: parsed.destination, destinationCode: parsed.destinationCode, cartonWeightKg: parsed.weightKg, bestBefore: parsed.bestBefore, labelName: parsed.labelName, sku: parsed.sku });
    if (parsed.kind === "dhl") Object.assign(patch, { dhlCount: parsed.count, dhlRefOk: parsed.refs.every(r => r.startsWith((patch.fbaId ?? s.fbaId) ?? "#")) });
    await d.update(shipments).set(patch).where(eq(shipments.id, s.id));
    await logEvent({ shipmentId: s.id, kind: `nowa etykieta ${input.kind.toUpperCase()}`, who: input.who, role, note: input.file.name });
    return { ok: true };
  }),

  remove: protectedProcedure.input(z.object({ id: z.number().int().positive(), who })).mutation(async ({ ctx, input }) => {
    const role = roleFrom(ctx.req); requireRole(role, ["biuro"], "usuwać wysyłek");
    const d = await db();
    const s = await getShipment(input.id);
    await d.delete(shipments).where(eq(shipments.id, s.id));
    await d.delete(shipmentEvents).where(eq(shipmentEvents.shipmentId, s.id));
    try { fs.rmSync(path.join(baseDir(), String(s.id)), { recursive: true, force: true }); } catch { /* */ }
    return { ok: true };
  }),

  setTransport: protectedProcedure.input(z.object({ perTruck: z.number().int().min(1).max(60).optional(), mondayTrucks: z.number().int().min(1).max(5).optional(), date: day.optional(), extra: z.number().int().min(0).max(5).optional() })).mutation(async ({ ctx, input }) => {
    requireRole(roleFrom(ctx.req), ["biuro"], "zmieniać transportu");
    const tr = await getTransport();
    if (input.perTruck) tr.perTruck = input.perTruck;
    if (input.mondayTrucks) tr.mondayTrucks = input.mondayTrucks;
    if (input.date && input.extra !== undefined) { if (input.extra > 0) tr.extra[input.date] = input.extra; else delete tr.extra[input.date]; }
    const today = isoDay(new Date());
    for (const k of Object.keys(tr.extra)) if (k < today) delete tr.extra[k];
    await setOpt(TRANSPORT_KEY, tr);
    return tr;
  }),

  /** Część FBA z otwartych zamówień: co zamówiono na FBA, ile zrobiono i ile już jest w wysyłkach (od wysłania zamówienia). */
  fbaPool: protectedProcedure.query(async () => {
    const d = await db();
    const sent = (await d.select().from(orders).where(eq(orders.status, "wyslane"))).filter(o => !o.archivedAt);
    if (!sent.length) return [];
    const lines = (await d.select().from(orderLines).where(inArray(orderLines.orderId, sent.map(o => o.id)))).filter(l => l.qtyFba > 0);
    const prods = await d.select().from(products);
    const ships = await d.select().from(shipments);
    const byProduct = new Map<number, { productId: number; namePl: string; ean: string; ordered: number; produced: number; inShipments: number; orders: string[] }>();
    for (const l of lines) {
      const o = sent.find(x => x.id === l.orderId)!; const p = prods.find(x => x.id === l.productId); if (!p) continue;
      const e = byProduct.get(p.id) ?? { productId: p.id, namePl: p.namePl, ean: p.ean, ordered: 0, produced: 0, inShipments: 0, orders: [] };
      e.ordered += l.qtyFba;
      // Zrobione najpierw liczymy na FBA (tak pakuje się na Amazon), resztę na FBM.
      e.produced += Math.min(l.producedQty, l.qtyFba);
      if (!e.orders.includes(o.title)) e.orders.push(o.title);
      const since = o.sentAt ? o.sentAt.getTime() : 0;
      e.inShipments = ships.filter(s => s.productId === p.id && s.status !== "brak" && (s.createdAt?.getTime() ?? 0) >= since).reduce((a, s) => a + s.totalQty, 0);
      byProduct.set(p.id, e);
    }
    return Array.from(byProduct.values()).map(e => ({ ...e, toShip: Math.max(0, e.ordered - e.inShipments) })).sort((a, b) => b.toShip - a.toShip);
  }),
});
