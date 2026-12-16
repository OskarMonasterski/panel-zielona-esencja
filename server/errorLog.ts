import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { desc, lt, sql } from "drizzle-orm";
import { errorLog } from "../drizzle/schema";
import { protectedProcedure, publicProcedure, router } from "./_core/trpc";
import { getDb } from "./db";
import { roleFrom } from "./products";
import { isoLocal } from "../shared/expiry";

/** Dziennik błędów panelu. Zapis nigdy nie rzuca wyjątku – błąd w dzienniku nie może zepsuć panelu. */
export type ErrorSource = "serwer" | "strona" | "zadanie" | "logowanie";
const KEEP_DAYS = 60;
const short = (s: string | null | undefined, n: number) =>
  (s ?? "").replace(/\s+$/g, "").slice(0, n) || null;

export async function logError(
  source: ErrorSource,
  message: string,
  extra: {
    detail?: string | null;
    page?: string | null;
    who?: string | null;
    role?: string | null;
  } = {}
) {
  try {
    const d = await getDb();
    if (!d) return;
    const msg = short(message, 500) ?? "Nieznany błąd";
    const now = new Date();
    const dedupeKey = `${source}|${msg}|${isoLocal(now)}`.slice(0, 700);
    await d
      .insert(errorLog)
      .values({
        source,
        message: msg,
        detail: short(extra.detail, 4000),
        page: short(extra.page, 300),
        who: short(extra.who, 80),
        role: short(extra.role, 20),
        dedupeKey,
        firstAt: now,
        lastAt: now,
      })
      .onConflictDoUpdate({
        target: errorLog.dedupeKey,
        set: {
          count: sql`${errorLog.count} + 1`,
          lastAt: now,
          detail: short(extra.detail, 4000),
          page: short(extra.page, 300),
        },
      });
  } catch (e) {
    console.warn("[Dziennik błędów] nie udało się zapisać:", e);
  }
}

/** Błąd z dowolnego miejsca → tekst + stos. */
export function describeError(e: unknown) {
  if (e instanceof Error) return { message: e.message || e.name, detail: e.stack ?? null };
  return { message: String(e), detail: null };
}

/** Błędy procesu (np. nieobsłużony wyjątek w automacie) – zapis do dziennika zamiast cichej awarii. */
export function startProcessErrorLogging() {
  process.on("unhandledRejection", reason => {
    const d = describeError(reason);
    console.error("[Nieobsłużony błąd]", reason);
    void logError("serwer", d.message, { detail: d.detail });
  });
  process.on("uncaughtException", err => {
    const d = describeError(err);
    console.error("[Nieobsłużony wyjątek]", err);
    void logError("serwer", d.message, { detail: d.detail });
  });
  // Sprzątanie starych wpisów raz na dobę.
  const prune = async () => {
    try {
      const d = await getDb();
      if (d)
        await d
          .delete(errorLog)
          .where(lt(errorLog.lastAt, new Date(Date.now() - KEEP_DAYS * 86_400_000)));
    } catch {
      /* */
    }
  };
  setTimeout(prune, 120_000);
  setInterval(prune, 24 * 3_600_000);
}

const recent = new Map<string, number>();
export const errorLogRouter = router({
  list: protectedProcedure.query(async () => {
    const d = await getDb();
    if (!d) return [];
    return d.select().from(errorLog).orderBy(desc(errorLog.lastAt)).limit(200);
  }),
  clear: protectedProcedure.mutation(async ({ ctx }) => {
    if (roleFrom(ctx.req) !== "biuro")
      throw new TRPCError({ code: "FORBIDDEN", message: "Dziennik czyści Biuro." });
    const d = await getDb();
    if (d) await d.delete(errorLog);
    return { ok: true };
  }),
  /** Błąd ze strony (przeglądarki). Ograniczenie: ten sam błąd najwyżej raz na minutę. */
  report: publicProcedure
    .input(
      z.object({
        message: z.string().max(2000),
        detail: z.string().max(8000).nullable().optional(),
        page: z.string().max(500).nullable().optional(),
        who: z.string().max(80).nullable().optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const key = input.message.slice(0, 200);
      const last = recent.get(key) ?? 0;
      if (Date.now() - last < 60_000) return { ok: true, skipped: true };
      recent.set(key, Date.now());
      if (recent.size > 500) recent.clear();
      await logError("strona", input.message, {
        detail: input.detail,
        page: input.page,
        who: input.who,
        role: roleFrom(ctx.req),
      });
      return { ok: true, skipped: false };
    }),
});
