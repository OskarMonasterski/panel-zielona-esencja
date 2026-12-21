import { z } from "zod";
import { and, desc, eq, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import {
  alerts,
  appSettings,
  products as productsTable,
  salesHistory,
  salesMonthly,
  type InsertSalesHistoryRow,
  type SalesHistoryRow,
} from "../drizzle/schema";
import { protectedProcedure, router } from "./_core/trpc";
import { getDb, getSheetsConfig } from "./db";
import { readSheetValues } from "./sheets";
import { DEFAULT_ALERT_PARAMS, generateAlerts, type AlertParams } from "./alertsLogic";
import {
  buildProducts,
  buildSalesSummary,
  DEFAULT_PARAMS,
  monthlyFromSnapshots,
  parseHistory,
  parseSettings,
  type SalesParams,
} from "./salesLogic";
import { describeError, logError } from "./errorLog";
import { requireRole, roleFrom } from "./products";
import { TRPCError } from "@trpc/server";
import { ENV } from "./_core/env";

/** Domyślny arkusz „Braki” (aktualizowany codziennie o 7:30) – ID z ustawień serwera (.env). */
export const DEFAULT_SALES_SHEET = process.env.SALES_SHEET_ID ?? "";
const SYNC_AFTER = { hour: 7, minute: 45 };

async function getSetting(key: string) {
  const db = await getDb();
  if (!db) return null;
  return (
    (await db.select().from(appSettings).where(eq(appSettings.key, key)).limit(1))[0]?.value ?? null
  );
}

async function setSetting(key: string, value: string) {
  const db = await getDb();
  if (!db) throw new Error("Baza danych jest niedostępna");
  await db
    .insert(appSettings)
    .values({ key, value })
    .onConflictDoUpdate({ target: appSettings.key, set: { value, updatedAt: new Date() } });
}

/** Parametry z arkusza „Braki” (zakładka Ustawienia). */
async function getSheetParams(): Promise<SalesParams> {
  const raw = await getSetting("sales.params");
  try {
    return raw ? { ...DEFAULT_PARAMS, ...JSON.parse(raw) } : DEFAULT_PARAMS;
  } catch {
    return DEFAULT_PARAMS;
  }
}

/**
 * Zasady zamawiania ustawione w panelu (Sprzedaż → Zasady zamawiania). Mają pierwszeństwo przed arkuszem;
 * puste pole = wartość z arkusza. Od 16.12: magazyn (FBM) zamawiamy przy zapasie poniżej 30 dni.
 */
export type PlanOverride = Partial<
  Pick<SalesParams, "fbaThresholdDays" | "fbaTargetDays" | "fbmReorderDays" | "fbmTargetDays">
>;
const DEFAULT_OVERRIDE: PlanOverride = { fbmReorderDays: 30 };
async function getPlanOverride(): Promise<PlanOverride> {
  const raw = await getSetting("sales.planOverride");
  if (!raw) return DEFAULT_OVERRIDE;
  try {
    return JSON.parse(raw) as PlanOverride;
  } catch {
    return DEFAULT_OVERRIDE;
  }
}

export async function getSalesParams(): Promise<SalesParams> {
  const sheet = await getSheetParams();
  const o = await getPlanOverride();
  const clean = Object.fromEntries(
    Object.entries(o).filter(([, v]) => typeof v === "number" && v > 0)
  );
  return { ...sheet, ...clean };
}

/** Konfiguracja odczytu: ID arkusza + klucz konta serwisowego (własny albo ten z Reklamacji). */
async function getSalesSheetsConfig(userId: number) {
  const spreadsheetId = (await getSetting("sales.spreadsheetId")) || DEFAULT_SALES_SHEET;
  const ticketsConfig = await getSheetsConfig(userId);
  if (!ticketsConfig || ticketsConfig.credentialType !== "serviceAccount") return null;
  return { ...ticketsConfig, spreadsheetId };
}

export async function upsertHistory(rows: InsertSalesHistoryRow[]) {
  const db = await getDb();
  if (!db) throw new Error("Baza danych jest niedostępna");
  for (let i = 0; i < rows.length; i += 200) {
    const chunk = rows.slice(i, i + 200);
    await db
      .insert(salesHistory)
      .values(chunk)
      .onConflictDoUpdate({
        target: [salesHistory.day, salesHistory.ean],
        set: {
          namePl: sql`excluded.namePl`,
          catFba: sql`excluded.catFba`,
          catFbm: sql`excluded.catFbm`,
          salesFba30: sql`excluded.salesFba30`,
          salesFbm30: sql`excluded.salesFbm30`,
          salesTotal30: sql`excluded.salesTotal30`,
          availFba: sql`excluded.availFba`,
          inboundFba: sql`excluded.inboundFba`,
          reservedFba: sql`excluded.reservedFba`,
          stockFbm: sql`excluded.stockFbm`,
          stockTotal: sql`excluded.stockTotal`,
        },
      });
  }
}

/** Uzupełnia brakujące miesiące (słupki) z dziennych odczytów – nie nadpisuje miesięcy ze starej strony/Sellasist. */
export async function buildMonthlyFromHistory() {
  const db = await getDb();
  if (!db) return 0;
  const hist = await db.select().from(salesHistory);
  const plan = monthlyFromSnapshots(
    Array.from(new Set(hist.map(h => h.day))),
    new Date().toLocaleDateString("sv-SE")
  );
  if (!plan.length) return 0;
  const existing = await db.select().from(salesMonthly);
  let added = 0;
  for (const { month, day, scale } of plan) {
    for (const h of hist.filter(x => x.day === day)) {
      const ex = existing.find(e => e.ean === h.ean && e.month === month);
      if (ex && !(ex.source ?? "").startsWith("auto")) continue;
      const row = {
        ean: h.ean,
        month,
        fba: Math.round(h.salesFba30 * scale),
        fbm: Math.round(h.salesFbm30 * scale),
        source: `auto: arkusz Braki ${day}`,
      };
      if (ex) await db.update(salesMonthly).set(row).where(eq(salesMonthly.id, ex.id));
      else {
        await db.insert(salesMonthly).values(row).onConflictDoNothing();
        added++;
      }
    }
  }
  return added;
}

export async function syncSales(userId: number) {
  const config = await getSalesSheetsConfig(userId);
  if (!config)
    throw new Error(
      "Brak klucza konta serwisowego Google. Wpisz go w ustawieniach Arkusza Google (Rejestr zgłoszeń) i udostępnij arkusz „Braki” adresowi tego konta."
    );
  const [historyValues, settingsValues] = await Promise.all([
    readSheetValues(config, "Historia!A:M"),
    readSheetValues(config, "Ustawienia!A:C").catch(() => [] as unknown[][]),
  ]);
  const rows = parseHistory(historyValues);
  if (!rows.length) throw new Error("Zakładka Historia jest pusta albo ma nieznane nagłówki.");
  await upsertHistory(rows);
  if (settingsValues.length)
    await setSetting("sales.params", JSON.stringify(parseSettings(settingsValues)));
  const days = Array.from(new Set(rows.map(r => r.day))).sort();
  const newAlerts = await createAlerts();
  await buildMonthlyFromHistory().catch(e => {
    console.error("[Sprzedaż] Miesiące:", e);
    void logError("zadanie", `Sprzedaż – miesiące: ${describeError(e).message}`, {
      detail: describeError(e).detail,
    });
  });
  const result = {
    rows: rows.length,
    days: days.length,
    latestDay: days.at(-1) ?? null,
    at: new Date().toISOString(),
    newAlerts,
  };
  await setSetting("sales.lastSync", JSON.stringify(result));
  await setSetting("sales.lastError", "");
  return result;
}

export async function getAlertParams(): Promise<AlertParams> {
  const raw = await getSetting("alerts.params");
  try {
    return raw ? { ...DEFAULT_ALERT_PARAMS, ...JSON.parse(raw) } : DEFAULT_ALERT_PARAMS;
  } catch {
    return DEFAULT_ALERT_PARAMS;
  }
}

/** Generuje powiadomienia dla aktualnych danych; duplikaty (ten sam klucz) są pomijane. */
export async function createAlerts() {
  const db = await getDb();
  if (!db) return 0;
  const candidates = generateAlerts(
    await loadHistory(),
    await getSalesParams(),
    await getAlertParams()
  );
  const count = async () =>
    Number((await db.select({ n: sql<number>`count(*)` }).from(alerts))[0]?.n ?? 0);
  const before = await count();
  for (const alert of candidates)
    await db.insert(alerts).values(alert).onConflictDoNothing({ target: alerts.dedupeKey });
  return (await count()) - before;
}

export async function loadHistory(): Promise<SalesHistoryRow[]> {
  const db = await getDb();
  if (!db) return [];
  return db.select().from(salesHistory);
}

/** Automatyczne pobieranie: raz dziennie, po 7:45 (arkusz aktualizuje się o 7:30). */
export function startSalesScheduler(userIdResolver: () => Promise<number | null>) {
  setTimeout(() => {
    buildMonthlyFromHistory()
      .then(n => {
        if (n) console.log(`[Sprzedaż] Dodano miesiące z arkusza: ${n} wierszy.`);
      })
      .catch(() => undefined);
  }, 15_000);
  const tick = async () => {
    try {
      const now = new Date();
      if (
        now.getHours() < SYNC_AFTER.hour ||
        (now.getHours() === SYNC_AFTER.hour && now.getMinutes() < SYNC_AFTER.minute)
      )
        return;
      const today = now.toLocaleDateString("sv-SE");
      const last = await getSetting("sales.lastAutoSyncDay");
      if (last === today && !(await getSetting("sales.lastError"))) return; // po błędzie ponawiamy co 10 minut
      const userId = await userIdResolver();
      if (!userId) return;
      await syncSales(userId);
      await setSetting("sales.lastAutoSyncDay", today); // przy błędzie spróbujemy ponownie za 10 minut
      console.log(`[Sprzedaż] Pobrano dane z arkusza (${today}).`);
    } catch (error) {
      await setSetting(
        "sales.lastError",
        error instanceof Error ? error.message : String(error)
      ).catch(() => undefined);
      void logError(
        "zadanie",
        `Automatyczne pobieranie sprzedaży: ${describeError(error).message}`,
        { detail: describeError(error).detail }
      );
    }
  };
  setTimeout(tick, 15_000);
  setInterval(tick, 10 * 60_000);
}

export const alertsRouter = router({
  list: protectedProcedure.query(async () => {
    const db = await getDb();
    if (!db) return { items: [], unread: 0 };
    const items = await db
      .select()
      .from(alerts)
      .where(isNull(alerts.dismissedAt))
      .orderBy(desc(alerts.id))
      .limit(60);
    const unread =
      (
        await db
          .select({ n: sql<number>`count(*)` })
          .from(alerts)
          .where(and(isNull(alerts.readAt), isNull(alerts.dismissedAt)))
      )[0]?.n ?? 0;
    return { items, unread: Number(unread) };
  }),
  markAllRead: protectedProcedure.mutation(async () => {
    const db = await getDb();
    if (!db) return { ok: false };
    await db.update(alerts).set({ readAt: new Date() }).where(isNull(alerts.readAt));
    return { ok: true };
  }),
  markRead: protectedProcedure
    .input(z.object({ id: z.number().int().positive() }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) return { ok: false };
      await db.update(alerts).set({ readAt: new Date() }).where(eq(alerts.id, input.id));
      return { ok: true };
    }),
  /** Usuwanie z listy – pojedynczo, przeczytane albo wszystkie. */
  dismiss: protectedProcedure
    .input(
      z.object({
        id: z.number().int().positive().optional(),
        scope: z.enum(["one", "read", "all"]),
      })
    )
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) return { ok: false };
      const now = new Date();
      if (input.scope === "one" && input.id)
        await db
          .update(alerts)
          .set({ dismissedAt: now, readAt: now })
          .where(eq(alerts.id, input.id));
      if (input.scope === "read")
        await db
          .update(alerts)
          .set({ dismissedAt: now })
          .where(and(isNull(alerts.dismissedAt), isNotNull(alerts.readAt)));
      if (input.scope === "all")
        await db
          .update(alerts)
          .set({ dismissedAt: now, readAt: now })
          .where(isNull(alerts.dismissedAt));
      return { ok: true };
    }),
  getParams: protectedProcedure.query(() => getAlertParams()),
  saveParams: protectedProcedure
    .input(
      z.object({
        lowStockDays: z.number().int().min(1).max(90),
        changePct: z.number().min(5).max(200),
        minSales: z.number().int().min(0).max(100000),
      })
    )
    .mutation(async ({ input }) => {
      await setSetting("alerts.params", JSON.stringify(input));
      return input;
    }),
});

const layoutSchema = z.object({
  widgets: z
    .array(
      z.object({
        id: z.string(),
        visible: z.boolean(),
        wide: z.boolean(),
        cols: z.number().int().min(1).max(12).optional(),
        h: z.number().int().min(100).max(3000).nullable().optional(),
        config: z.record(z.string(), z.string()).optional(),
      })
    )
    .max(40),
  kpis: z.array(z.string()).max(12),
  actions: z.object({
    open: z.boolean(),
    sales: z.boolean(),
    claims: z.boolean(),
    todos: z.boolean().optional(),
  }),
  scale: z.number().int().min(70).max(150).optional(),
});

/** Układ pulpitu – zapisywany osobno dla każdego użytkownika. */
/**
 * Układ Pulpitu. Z kontami – osobny dla każdego konta. Na laptopie (jedno wspólne konto) – osobny dla
 * każdego działu, żeby Magazyn ustawiał swój pulpit, nie ruszając pulpitu Biura (Biuro zostaje pod starym kluczem).
 */
const layoutKey = (ctx: { user: { id: number }; req: Parameters<typeof roleFrom>[0] }) => {
  const base = `dashboard.layout.${ctx.user.id}`;
  if (ENV.loginMode) return base;
  const role = roleFrom(ctx.req);
  return role === "biuro" ? base : `${base}.${role}`;
};
export const dashboardLayoutRouter = router({
  // `role` tylko po to, żeby strona trzymała osobny podręczny układ dla każdego działu.
  get: protectedProcedure
    .input(z.object({ role: z.string().max(20).optional() }).optional())
    .query(async ({ ctx }) => {
      const raw = await getSetting(layoutKey(ctx));
      try {
        return raw ? layoutSchema.parse(JSON.parse(raw)) : null;
      } catch {
        return null;
      }
    }),
  save: protectedProcedure.input(layoutSchema).mutation(async ({ ctx, input }) => {
    await setSetting(layoutKey(ctx), JSON.stringify(input));
    return input;
  }),
  reset: protectedProcedure.mutation(async ({ ctx }) => {
    const db = await getDb();
    if (db) await db.delete(appSettings).where(eq(appSettings.key, layoutKey(ctx)));
    return null;
  }),
});

const planField = z.number().int().min(1).max(365).nullable();
export const salesRouter = router({
  /** Zasady zamawiania: z arkusza, ustawione w panelu i obowiązujące. */
  planParams: protectedProcedure.query(async () => ({
    sheet: await getSheetParams(),
    panel: await getPlanOverride(),
    effective: await getSalesParams(),
  })),
  savePlanParams: protectedProcedure
    .input(
      z.object({
        fbaThresholdDays: planField,
        fbaTargetDays: planField,
        fbmReorderDays: planField,
        fbmTargetDays: planField,
      })
    )
    .mutation(async ({ ctx, input }) => {
      requireRole(roleFrom(ctx.req), ["biuro"], "zmieniać zasad zamawiania");
      if (
        input.fbaThresholdDays &&
        input.fbaTargetDays &&
        input.fbaTargetDays < input.fbaThresholdDays
      )
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "FBA: „wysyłamy na” musi być co najmniej tyle, co próg wysyłki.",
        });
      if (input.fbmReorderDays && input.fbmTargetDays && input.fbmTargetDays < input.fbmReorderDays)
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Magazyn: „zamawiamy na” musi być co najmniej tyle, co próg zamówienia.",
        });
      const o = Object.fromEntries(Object.entries(input).filter(([, v]) => v != null));
      await setSetting("sales.planOverride", JSON.stringify(o));
      return { ok: true, effective: await getSalesParams() };
    }),

  summary: protectedProcedure.query(async () =>
    buildSalesSummary(await loadHistory(), await getSalesParams())
  ),
  products: protectedProcedure.query(async () => {
    const { latestDay, days, products } = buildProducts(
      await loadHistory(),
      await getSalesParams()
    );
    const db = await getDb();
    const de = new Map(
      db
        ? (
            await db
              .select({ ean: productsTable.ean, nameDe: productsTable.nameDe })
              .from(productsTable)
          ).map(p => [p.ean, p.nameDe])
        : []
    );
    return {
      latestDay,
      daysCount: days.length,
      products: products.map(p => ({ ...p, nameDe: de.get(p.ean) ?? null })),
    };
  }),
  productHistory: protectedProcedure
    .input(z.object({ ean: z.string().min(1) }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) return [];
      const rows = await db
        .select()
        .from(salesHistory)
        .where(inArray(salesHistory.ean, [input.ean]));
      return rows.sort((a, b) => a.day.localeCompare(b.day));
    }),
  productMonthly: protectedProcedure
    .input(z.object({ ean: z.string().min(1) }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) return [];
      return (await db.select().from(salesMonthly).where(eq(salesMonthly.ean, input.ean)))
        .sort((a, b) => a.month.localeCompare(b.month))
        .map(m => ({ month: m.month, fba: m.fba, fbm: m.fbm }));
    }),
  status: protectedProcedure.query(async ({ ctx }) => {
    const lastSync = await getSetting("sales.lastSync");
    const config = await getSalesSheetsConfig(ctx.user.id);
    return {
      spreadsheetId: (await getSetting("sales.spreadsheetId")) || DEFAULT_SALES_SHEET,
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
      ticketsSheetIsSalesSheet:
        !!config &&
        (await getSheetsConfig(ctx.user.id))?.spreadsheetId ===
          ((await getSetting("sales.spreadsheetId")) || DEFAULT_SALES_SHEET),
      lastSync: lastSync
        ? (JSON.parse(lastSync) as {
            rows: number;
            days: number;
            latestDay: string | null;
            at: string;
            newAlerts?: number;
          })
        : null,
      lastError: (await getSetting("sales.lastError")) || null,
      params: await getSalesParams(),
    };
  }),
  saveSpreadsheet: protectedProcedure
    .input(z.object({ spreadsheetId: z.string().trim().min(10) }))
    .mutation(async ({ input }) => {
      const id = input.spreadsheetId.match(/\/d\/([a-zA-Z0-9_-]+)/)?.[1] ?? input.spreadsheetId;
      await setSetting("sales.spreadsheetId", id);
      return { spreadsheetId: id };
    }),
  sync: protectedProcedure.mutation(async ({ ctx }) => {
    try {
      const result = await syncSales(ctx.user.id);
      await setSetting("sales.lastAutoSyncDay", new Date().toLocaleDateString("sv-SE"));
      return result;
    } catch (error) {
      await setSetting("sales.lastError", error instanceof Error ? error.message : String(error));
      throw error;
    }
  }),
});
