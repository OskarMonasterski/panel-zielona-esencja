import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { and, eq } from "drizzle-orm";
import { appSettings, batchEvents, batches, products, type BatchRow } from "../drizzle/schema";
import { protectedProcedure, router } from "./_core/trpc";
import { getDb, getSheetsConfig } from "./db";
import { roleFrom, type Role } from "./products";
import { sheetsRequest, readSheetValues } from "./sheets";
import {
  NOTE_MAX,
  joinNotes,
  parseImportText,
  sheetValuesToText,
  spreadsheetIdFrom,
  type ImportRow,
} from "./batchesLogic";
import {
  checkedThisMonth,
  daysLeft,
  expiryStatus,
  isoLocal,
  type ExpiryStatus,
} from "../shared/expiry";

/** Terminy ważności (partie: EAN + data, ilość i uwagi nieobowiązkowe). Zmienia Magazyn i Biuro, reszta tylko podgląd. */
export const EDITORS: Role[] = ["biuro", "magazyn"];
/** Arkusz „Daty ważności” (Oskar) – domyślne źródło do odświeżania. */
export const DEFAULT_EXPIRY_SHEET = "1lwlSxnVHNEeFAuscofbxjFf1kcHmxrj_QfQjdH18HwA";
const K = {
  sheet: "expiry.spreadsheetId",
  last: "expiry.lastSync",
  error: "expiry.lastError",
  dismissed: "expiry.dismissed",
} as const;

export async function db() {
  const d = await getDb();
  if (!d) throw new Error("Baza danych jest niedostępna");
  return d;
}
async function getSetting(key: string) {
  const d = await db();
  return (
    (await d.select().from(appSettings).where(eq(appSettings.key, key)).limit(1))[0]?.value ?? null
  );
}
async function setSetting(key: string, value: string) {
  const d = await db();
  await d
    .insert(appSettings)
    .values({ key, value })
    .onConflictDoUpdate({ target: appSettings.key, set: { value, updatedAt: new Date() } });
}
export function requireEditor(role: Role) {
  if (!EDITORS.includes(role))
    throw new TRPCError({
      code: "FORBIDDEN",
      message: `Terminy zmienia Magazyn albo Biuro – rola „${role}” ma tylko podgląd.`,
    });
}
const whoReq = z.string().trim().min(1, "Wpisz swoje imię w „Podpisujesz się jako”").max(80);
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data w formacie RRRR-MM-DD");
const eanZ = z
  .string()
  .trim()
  .regex(/^\d{6,14}$/, "EAN to 6–14 cyfr");
const qty = z.number().int().min(0).max(1_000_000);
const qtyOpt = qty.nullable().optional();
const note = z.string().trim().max(NOTE_MAX).nullable().optional();
export const addN = (a: number | null, b: number | null | undefined) =>
  a == null && b == null ? null : (a ?? 0) + (b ?? 0);
export const today = () => isoLocal(new Date());
export const keyOf = (ean: string, expDate: string) => `${ean}|${expDate}`;

export async function logEvent(
  b: Pick<BatchRow, "id" | "ean" | "expDate">,
  kind: string,
  qtyBefore: number | null,
  qtyAfter: number | null,
  who: string,
  role: Role | "arkusz"
) {
  const d = await db();
  await d
    .insert(batchEvents)
    .values({
      batchId: b.id,
      ean: b.ean,
      expDate: b.expDate,
      kind,
      qtyBefore,
      qtyAfter,
      who,
      role,
    });
}
export async function getBatch(id: number) {
  const d = await db();
  const b = (await d.select().from(batches).where(eq(batches.id, id)).limit(1))[0];
  if (!b)
    throw new TRPCError({
      code: "NOT_FOUND",
      message: "Tej partii już nie ma – ktoś ją zmienił albo usunął. Odśwież listę.",
    });
  return b;
}
export async function findBatch(ean: string, expDate: string) {
  const d = await db();
  return (
    await d
      .select()
      .from(batches)
      .where(and(eq(batches.ean, ean), eq(batches.expDate, expDate)))
      .limit(1)
  )[0];
}

/** Partie usunięte w panelu („Zeszło”) – odświeżanie z arkusza nie przywraca ich. */
async function getDismissed(): Promise<Set<string>> {
  try {
    return new Set(JSON.parse((await getSetting(K.dismissed)) ?? "[]") as string[]);
  } catch {
    return new Set();
  }
}
export async function setDismissed(key: string, on: boolean) {
  const s = await getDismissed();
  if (on) s.add(key);
  else s.delete(key);
  await setSetting(K.dismissed, JSON.stringify(Array.from(s).slice(-2000)));
}

type AddOpts = {
  name?: string | null;
  note?: string | null;
  kind?: string;
  source?: "panel" | "arkusz";
  markChecked?: boolean;
};
/** Dodaje partię albo dopisuje do istniejącej (ten sam EAN + data = jedna partia). */
export async function addBatch(
  ean: string,
  expDate: string,
  n: number | null,
  who: string,
  role: Role | "arkusz",
  o: AddOpts = {}
) {
  const d = await db();
  const checked = o.markChecked === false ? {} : { checkedAt: new Date(), checkedBy: who };
  const ex = await findBatch(ean, expDate);
  if (ex) {
    const q = addN(ex.qty, n);
    await d
      .update(batches)
      .set({
        qty: q,
        note: joinNotes([ex.note, o.note]),
        name: ex.name ?? o.name ?? null,
        ...checked,
      })
      .where(eq(batches.id, ex.id));
    await logEvent(ex, o.kind ?? "dodano", ex.qty, q, who, role);
    return { id: ex.id, merged: true, qty: q };
  }
  const [row] = await d
    .insert(batches)
    .values({
      ean,
      expDate,
      qty: n,
      name: o.name || null,
      note: o.note || null,
      source: o.source ?? "panel",
      ...checked,
      createdBy: who,
    })
    .returning();
  await logEvent(row, o.kind ?? "dodano", null, n, who, role);
  return { id: row.id, merged: false, qty: n };
}

/** Zmiana daty partii; gdy partia z nową datą już jest – sztuki i uwagi się łączą. Zwraca id partii z nową datą. */
export async function changeBatchDate(b: BatchRow, expDate: string, who: string, role: Role) {
  const d = await db();
  if (b.expDate === expDate) return { merged: false, id: b.id };
  await setDismissed(keyOf(b.ean, b.expDate), true);
  await setDismissed(keyOf(b.ean, expDate), false);
  const other = await findBatch(b.ean, expDate);
  if (other) {
    const q = addN(other.qty, b.qty);
    await d
      .update(batches)
      .set({ qty: q, note: joinNotes([other.note, b.note]), checkedAt: new Date(), checkedBy: who })
      .where(eq(batches.id, other.id));
    await d.delete(batches).where(eq(batches.id, b.id));
    await logEvent(other, `połączono z ${b.expDate}`, other.qty, q, who, role);
    return { merged: true, id: other.id };
  }
  await d
    .update(batches)
    .set({ expDate, checkedAt: new Date(), checkedBy: who })
    .where(eq(batches.id, b.id));
  await logEvent({ ...b, expDate }, `zmiana daty z ${b.expDate}`, b.qty, b.qty, who, role);
  return { merged: false, id: b.id };
}

export type BatchView = Awaited<ReturnType<typeof listBatches>>["batches"][number];

/** Wszystkie partie z nazwą (z Menedżera po EAN albo zapisaną), dniami do terminu i statusem – od najkrótszego terminu. */
export async function listBatches() {
  const d = await db();
  const t = today();
  const rows = await d.select().from(batches);
  const prods = await d
    .select({
      id: products.id,
      namePl: products.namePl,
      ean: products.ean,
      status: products.status,
    })
    .from(products);
  const byEan = new Map(prods.map(p => [p.ean, p]));
  const list = rows
    .map(r => {
      const days = daysLeft(r.expDate, t);
      const checkedDay = r.checkedAt ? isoLocal(r.checkedAt) : null;
      const p = byEan.get(r.ean);
      return {
        id: r.id,
        ean: r.ean,
        inCatalog: !!p,
        name: p?.namePl ?? r.name ?? `Produkt spoza Menedżera`,
        archived: p?.status === "archived",
        expDate: r.expDate,
        qty: r.qty,
        note: r.note,
        source: r.source,
        days,
        status: expiryStatus(days) as ExpiryStatus,
        checkedDay,
        checkedBy: r.checkedBy,
        checkedNow: checkedThisMonth(checkedDay, t),
      };
    })
    .sort((a, b) => a.expDate.localeCompare(b.expDate) || a.name.localeCompare(b.name, "pl"));
  const sum = (s: ExpiryStatus) => {
    const x = list.filter(b => b.status === s);
    return { batches: x.length, qty: x.reduce((a, b) => a + (b.qty ?? 0), 0) };
  };
  return {
    today: t,
    batches: list,
    summary: { exp: sum("exp"), d7: sum("d7"), d30: sum("d30"), d60: sum("d60"), ok: sum("ok") },
    control: { checked: list.filter(b => b.checkedNow).length, total: list.length },
  };
}

/** Zapis wierszy z arkusza: nowe partie dochodzą, pusta uwaga w panelu dostaje uwagę z arkusza. Nic nie jest usuwane ani nadpisywane. */
async function applySheetRows(
  rows: ImportRow[],
  who: string,
  role: Role | "arkusz",
  dryRun: boolean
) {
  const d = await db();
  const dismissed = await getDismissed();
  const cat = new Set((await d.select({ ean: products.ean }).from(products)).map(p => p.ean));
  let added = 0,
    notes = 0,
    skippedDismissed = 0,
    existing = 0;
  const outside: Array<{ line: number; ean: string; name: string | null }> = [];
  for (const r of rows) {
    if (r.qty === 0) continue;
    if (dismissed.has(keyOf(r.ean, r.expDate))) {
      skippedDismissed++;
      continue;
    }
    if (!cat.has(r.ean)) outside.push({ line: r.line, ean: r.ean, name: r.name });
    const ex = await findBatch(r.ean, r.expDate);
    if (ex) {
      existing++;
      if (!ex.note && r.note) {
        notes++;
        if (!dryRun) {
          await d.update(batches).set({ note: r.note }).where(eq(batches.id, ex.id));
          await logEvent(ex, `uwaga z arkusza: ${r.note}`, ex.qty, ex.qty, who, role);
        }
      }
      continue;
    }
    added++;
    if (!dryRun)
      await addBatch(r.ean, r.expDate, r.qty, who, role, {
        name: r.name,
        note: r.note,
        kind: "z arkusza",
        source: "arkusz",
        markChecked: false,
      });
  }
  return {
    added,
    notes,
    existing,
    skippedDismissed,
    outside,
    past: rows.filter(r => r.expDate < today() && !dismissed.has(keyOf(r.ean, r.expDate))).length,
  };
}

/** Konfiguracja odczytu: ID arkusza terminów + klucz konta serwisowego z ustawień Arkusza Google. */
async function expirySheetConfig(userId: number) {
  const spreadsheetId = (await getSetting(K.sheet)) || DEFAULT_EXPIRY_SHEET;
  const base = await getSheetsConfig(userId);
  return {
    spreadsheetId,
    config: base && base.credentialType === "serviceAccount" ? { ...base, spreadsheetId } : null,
    base,
  };
}

export async function syncExpirySheet(userId: number, who: string, role: Role | "arkusz") {
  const { config } = await expirySheetConfig(userId);
  if (!config)
    throw new Error(
      "Brak klucza konta serwisowego – wpisz go w Rejestrze zgłoszeń → ustawienia Arkusza Google."
    );
  try {
    const meta = (await sheetsRequest(
      config,
      "?fields=properties.title,sheets.properties.title"
    )) as { properties?: { title?: string }; sheets?: Array<{ properties?: { title?: string } }> };
    const tab = meta.sheets?.[0]?.properties?.title;
    if (!tab) throw new Error("Arkusz nie ma żadnej zakładki.");
    const values = await readSheetValues(config, `'${tab.replace(/'/g, "''")}'!A1:Z2000`);
    const parsed = parseImportText(sheetValuesToText(values));
    const res = await applySheetRows(parsed.rows, who, role, false);
    const result = {
      at: new Date().toISOString(),
      title: meta.properties?.title ?? null,
      tab,
      rows: parsed.rows.length,
      noDate: parsed.noDate,
      problems: parsed.problems.length,
      ...res,
      outside: res.outside.length,
    };
    await setSetting(K.last, JSON.stringify(result));
    await setSetting(K.error, "");
    return {
      ...result,
      problemList: parsed.problems.slice(0, 15),
      outsideList: res.outside.slice(0, 15),
    };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    const hint = /403|permission|PERMISSION/i.test(msg)
      ? " – udostępnij arkusz (Wyświetlający) adresowi konta serwisowego podanemu w „Źródło danych”."
      : "";
    await setSetting(K.error, `${new Date().toLocaleString("pl-PL")}: ${msg}${hint}`);
    throw new Error(`Nie udało się odczytać arkusza: ${msg}${hint}`);
  }
}

export const batchesRouter = router({
  list: protectedProcedure.query(() => listBatches()),

  /** Kartoteka do skanowania: EAN → produkt. */
  catalog: protectedProcedure.query(async () => {
    const d = await db();
    return d
      .select({ id: products.id, namePl: products.namePl, ean: products.ean })
      .from(products)
      .where(eq(products.status, "active"));
  }),

  add: protectedProcedure
    .input(
      z.object({
        ean: eanZ,
        name: z.string().trim().max(200).nullable().optional(),
        expDate: day,
        qty: qtyOpt,
        note,
        who: whoReq,
      })
    )
    .mutation(async ({ ctx, input }) => {
      const role = roleFrom(ctx.req);
      requireEditor(role);
      await setDismissed(keyOf(input.ean, input.expDate), false);
      return addBatch(input.ean, input.expDate, input.qty ?? null, input.who, role, {
        name: input.name,
        note: input.note,
      });
    }),

  /** Kontrola: wpisana ilość (ta sama albo pusta = potwierdzenie). 0 = partia zeszła i znika z listy. */
  setQty: protectedProcedure
    .input(z.object({ id: z.number().int().positive(), qty: qty.nullable(), who: whoReq }))
    .mutation(async ({ ctx, input }) => {
      const role = roleFrom(ctx.req);
      requireEditor(role);
      const d = await db();
      const b = await getBatch(input.id);
      if (input.qty === 0) {
        await d.delete(batches).where(eq(batches.id, b.id));
        await setDismissed(keyOf(b.ean, b.expDate), true);
        await logEvent(b, "zeszło", b.qty, 0, input.who, role);
        return { removed: true };
      }
      await d
        .update(batches)
        .set({ qty: input.qty, checkedAt: new Date(), checkedBy: input.who })
        .where(eq(batches.id, b.id));
      await logEvent(
        b,
        input.qty === b.qty ? "sprawdzono" : "korekta",
        b.qty,
        input.qty,
        input.who,
        role
      );
      return { removed: false };
    }),

  /** Krótka uwaga przy partii (promocja, RW, nie zamawiamy…). Pusta = usuń uwagę. */
  setNote: protectedProcedure
    .input(
      z.object({
        id: z.number().int().positive(),
        note: z.string().trim().max(NOTE_MAX),
        who: whoReq,
      })
    )
    .mutation(async ({ ctx, input }) => {
      const role = roleFrom(ctx.req);
      requireEditor(role);
      const d = await db();
      const b = await getBatch(input.id);
      if ((b.note ?? "") === input.note) return { ok: true };
      await d
        .update(batches)
        .set({ note: input.note || null })
        .where(eq(batches.id, b.id));
      await logEvent(
        b,
        input.note ? `uwaga: ${input.note}` : "usunięto uwagę",
        b.qty,
        b.qty,
        input.who,
        role
      );
      return { ok: true };
    }),

  /** Poprawka pomyłki w dacie. Gdy taka partia już jest – łączą się. */
  setDate: protectedProcedure
    .input(z.object({ id: z.number().int().positive(), expDate: day, who: whoReq }))
    .mutation(async ({ ctx, input }) => {
      const role = roleFrom(ctx.req);
      requireEditor(role);
      const r = await changeBatchDate(await getBatch(input.id), input.expDate, input.who, role);
      return { merged: r.merged };
    }),

  remove: protectedProcedure
    .input(z.object({ id: z.number().int().positive(), who: whoReq }))
    .mutation(async ({ ctx, input }) => {
      const role = roleFrom(ctx.req);
      requireEditor(role);
      const d = await db();
      const b = await getBatch(input.id);
      await d.delete(batches).where(eq(batches.id, b.id));
      await setDismissed(keyOf(b.ean, b.expDate), true);
      await logEvent(b, "zeszło", b.qty, 0, input.who, role);
      return { ean: b.ean, name: b.name, expDate: b.expDate, qty: b.qty, note: b.note };
    }),

  /** Cofnięcie „Zeszło” – przywraca partię z tą samą ilością i uwagą. */
  restore: protectedProcedure
    .input(
      z.object({
        ean: eanZ,
        name: z.string().nullable().optional(),
        expDate: day,
        qty: qtyOpt,
        note,
        who: whoReq,
      })
    )
    .mutation(async ({ ctx, input }) => {
      const role = roleFrom(ctx.req);
      requireEditor(role);
      await setDismissed(keyOf(input.ean, input.expDate), false);
      return addBatch(input.ean, input.expDate, input.qty ?? null, input.who, role, {
        name: input.name,
        note: input.note,
        kind: "cofnięto",
      });
    }),

  /** Lista wklejona ręcznie (Google Sheets / Excel) – te same zasady co odświeżanie z arkusza. */
  import: protectedProcedure
    .input(
      z.object({ text: z.string().max(2_000_000), dryRun: z.boolean().default(false), who: whoReq })
    )
    .mutation(async ({ ctx, input }) => {
      const role = roleFrom(ctx.req);
      requireEditor(role);
      const parsed = parseImportText(input.text);
      const res = await applySheetRows(parsed.rows, input.who, role, input.dryRun);
      return { ...res, problems: parsed.problems, noDate: parsed.noDate };
    }),

  /** Połączony arkusz: ID, ostatnie odświeżenie, adres konta serwisowego. */
  sheetStatus: protectedProcedure.query(async ({ ctx }) => {
    const { spreadsheetId, config } = await expirySheetConfig(ctx.user.id);
    const last = await getSetting(K.last);
    return {
      spreadsheetId,
      hasCredentials: !!config,
      serviceAccountEmail: (() => {
        try {
          return config
            ? ((JSON.parse(config.credentialJson).client_email as string) ?? null)
            : null;
        } catch {
          return null;
        }
      })(),
      lastSync: last
        ? (JSON.parse(last) as {
            at: string;
            title: string | null;
            tab: string;
            added: number;
            notes: number;
            existing: number;
            skippedDismissed: number;
            outside: number;
            noDate: number;
            problems: number;
          })
        : null,
      lastError: (await getSetting(K.error)) || null,
    };
  }),
  saveSheet: protectedProcedure
    .input(z.object({ spreadsheetId: z.string().trim().min(10) }))
    .mutation(async ({ ctx, input }) => {
      const role = roleFrom(ctx.req);
      if (role !== "biuro")
        throw new TRPCError({ code: "FORBIDDEN", message: "Arkusz źródłowy zmienia Biuro." });
      const id = spreadsheetIdFrom(input.spreadsheetId);
      await setSetting(K.sheet, id);
      return { spreadsheetId: id };
    }),
  /** „Odśwież z arkusza”: dopisuje nowe partie z połączonego arkusza Google. */
  syncSheet: protectedProcedure
    .input(z.object({ who: whoReq }))
    .mutation(async ({ ctx, input }) => {
      const role = roleFrom(ctx.req);
      requireEditor(role);
      return syncExpirySheet(ctx.user.id, input.who, role);
    }),

  /** Historia jednego EAN (kto, kiedy, co zmienił). */
  history: protectedProcedure.input(z.object({ ean: eanZ })).query(async ({ input }) => {
    const d = await db();
    const rows = await d.select().from(batchEvents).where(eq(batchEvents.ean, input.ean));
    return rows.sort((a, b) => (b.at?.getTime() ?? 0) - (a.at?.getTime() ?? 0)).slice(0, 50);
  }),
});
