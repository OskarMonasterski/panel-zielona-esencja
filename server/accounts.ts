import type { Request, Response, NextFunction } from "express";
import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { and, asc, eq, isNotNull, lt, ne, sql } from "drizzle-orm";
import { sessions, users, type User } from "../drizzle/schema";
import { getDb } from "./db";
import { ENV } from "./_core/env";
import { protectedProcedure, publicProcedure, router } from "./_core/trpc";
import {
  hashPassword,
  lockMinutes,
  newSessionToken,
  normLogin,
  parseCookies,
  passwordProblem,
  sessionId,
  tempPassword,
  verifyPassword,
} from "./authLogic";
import { logError } from "./errorLog";

/**
 * Konta i logowanie (panel na serwerze, PANEL_LOGIN=1).
 * Rola (dział) jest zapisana przy koncie i sprawdzana na serwerze. Administrator (Oskar)
 * zakłada konta, nadaje hasła tymczasowe i może podglądać panel jako inny dział.
 */
export const COOKIE = "panel_sess";
export const PANEL_ROLES = ["biuro", "magazyn", "produkcja", "zakupy"] as const;
export type PanelRole = (typeof PANEL_ROLES)[number];
export type PanelAuth = {
  userId: number;
  name: string;
  role: PanelRole;
  admin: boolean;
  manager: boolean;
  mustChange: boolean;
};
/** Uprawnienia konta: pracownik (swój dział), kierownik (podgląd wszystkich działów), administrator (do tego konta i kopie). */
export const ACCESS = ["user", "manager", "admin"] as const;

async function db() {
  const d = await getDb();
  if (!d) throw new Error("Baza danych jest niedostępna");
  return d;
}
const accountOpenId = (login: string) => `acct:${login}`;
const ipOf = (req: Request) =>
  String(req.headers["x-forwarded-for"] ?? req.socket.remoteAddress ?? "")
    .split(",")[0]
    .trim()
    .slice(0, 64);

function setCookie(res: Response, token: string, maxAgeMs: number) {
  res.cookie(COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: ENV.cookieSecure,
    path: "/",
    maxAge: maxAgeMs,
  });
}
function clearCookie(res: Response) {
  res.clearCookie(COOKIE, { httpOnly: true, sameSite: "lax", secure: ENV.cookieSecure, path: "/" });
}

/** Kto jest zalogowany – z ciasteczka sesji. Odświeża „ostatnio widziany” najwyżej co 5 minut. */
export async function userFromSession(req: Request): Promise<User | null> {
  const token = parseCookies(req.headers.cookie)[COOKIE];
  if (!token) return null;
  const d = await db();
  const id = sessionId(token);
  const s = (await d.select().from(sessions).where(eq(sessions.id, id)).limit(1))[0];
  if (!s || s.expiresAt.getTime() < Date.now()) return null;
  const u = (await d.select().from(users).where(eq(users.id, s.userId)).limit(1))[0];
  if (!u || !u.active) return null;
  if (Date.now() - s.lastSeenAt.getTime() > 5 * 60_000) {
    await d.update(sessions).set({ lastSeenAt: new Date() }).where(eq(sessions.id, id));
    await d.update(users).set({ lastSignedIn: new Date() }).where(eq(users.id, u.id));
  }
  return u;
}
export function authOf(u: User): PanelAuth {
  return {
    userId: u.id,
    name: u.name || u.login || "",
    role: (u.panelRole as PanelRole) || "biuro",
    admin: u.role === "admin",
    manager: u.role === "manager" || u.role === "admin",
    mustChange: u.mustChangePassword,
  };
}

/** Pierwsze konto administratora z ustawień serwera (gdy w bazie nie ma jeszcze kont). */
export async function ensureAdminAccount() {
  if (!ENV.loginMode) return;
  const d = await db();
  const n = Number(
    (
      await d
        .select({ n: sql<number>`count(*)` })
        .from(users)
        .where(isNotNull(users.login))
    )[0]?.n ?? 0
  );
  if (n > 0) return;
  const login = normLogin(ENV.adminLogin);
  if (!login || !ENV.adminPassword) {
    console.warn(
      "[konta] Brak kont. Ustaw PANEL_ADMIN_LOGIN i PANEL_ADMIN_PASSWORD, żeby utworzyć pierwsze konto administratora."
    );
    return;
  }
  await d
    .insert(users)
    .values({
      openId: accountOpenId(login),
      login,
      name: ENV.adminName || ENV.adminLogin,
      loginMethod: "password",
      role: "admin",
      panelRole: "biuro",
      passwordHash: hashPassword(ENV.adminPassword),
      mustChangePassword: true,
    });
  console.log(
    `[konta] Utworzono konto administratora „${login}” – przy pierwszym logowaniu panel poprosi o zmianę hasła.`
  );
}

/** Pliki do pobrania (/api/kopie, /api/pliki) – tylko po zalogowaniu; kopie bazy tylko dla administratora. */
export function requireLoginFor(opts: { admin?: boolean } = {}) {
  return async (req: Request, res: Response, next: NextFunction) => {
    if (!ENV.loginMode) return next();
    try {
      const u = await userFromSession(req);
      if (!u) return res.status(401).send("Zaloguj się do panelu.");
      if (u.mustChangePassword) return res.status(403).send("Najpierw ustaw własne hasło.");
      if (opts.admin && u.role !== "admin") return res.status(403).send("Tylko administrator.");
      next();
    } catch (e) {
      next(e);
    }
  };
}

const loginInput = z.object({
  login: z.string().trim().min(1).max(60),
  password: z.string().min(1).max(200),
});
const roleInput = z.enum(PANEL_ROLES);
const nameInput = z.string().trim().min(1, "Wpisz imię").max(80);
const loginField = z
  .string()
  .trim()
  .min(2, "Login: co najmniej 2 znaki")
  .max(40)
  .regex(
    /^[a-z0-9ąćęłńóśźżäöüß._-]+$/i,
    "Login: litery, cyfry, kropka, myślnik, podkreślnik – bez spacji"
  );

function requireAdmin(ctx: { user: User | null }) {
  if (!ENV.loginMode)
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "Konta działają tylko na serwerze z logowaniem (PANEL_LOGIN=1).",
    });
  if (!ctx.user || ctx.user.role !== "admin")
    throw new TRPCError({ code: "FORBIDDEN", message: "Kontami zarządza administrator." });
}
async function adminsLeft(exceptId: number) {
  const d = await db();
  return Number(
    (
      await d
        .select({ n: sql<number>`count(*)` })
        .from(users)
        .where(
          and(
            eq(users.role, "admin"),
            eq(users.active, true),
            isNotNull(users.login),
            ne(users.id, exceptId)
          )
        )
    )[0]?.n ?? 0
  );
}

export const accountsRouter = router({
  /** Kim jestem + tryb panelu (lokalny bez logowania / konta). */
  me: publicProcedure.query(({ ctx }) => {
    const u = ctx.user;
    return {
      mode: ENV.loginMode ? ("login" as const) : ("local" as const),
      user: u
        ? {
            id: u.id,
            name: u.name || u.login || "",
            login: u.login,
            role: (u.panelRole as PanelRole) || null,
            admin: u.role === "admin",
            manager: u.role === "manager",
            mustChangePassword: !!u.mustChangePassword,
          }
        : null,
    };
  }),

  login: publicProcedure.input(loginInput).mutation(async ({ ctx, input }) => {
    if (!ENV.loginMode) return { ok: true };
    const d = await db();
    const login = normLogin(input.login);
    const u = (await d.select().from(users).where(eq(users.login, login)).limit(1))[0];
    const bad = () =>
      new TRPCError({ code: "UNAUTHORIZED", message: "Nieprawidłowy login lub hasło." });
    if (!u || !u.active) {
      verifyPassword(input.password, "scrypt$x$xxxx");
      throw bad();
    }
    if (u.lockedUntil && u.lockedUntil.getTime() > Date.now()) {
      const min = Math.ceil((u.lockedUntil.getTime() - Date.now()) / 60_000);
      throw new TRPCError({
        code: "TOO_MANY_REQUESTS",
        message: `Za dużo błędnych prób. Spróbuj za ${min} min albo poproś administratora o nowe hasło.`,
      });
    }
    if (!verifyPassword(input.password, u.passwordHash)) {
      const failed = u.failedLogins + 1;
      const lock = lockMinutes(failed);
      await d
        .update(users)
        .set({
          failedLogins: failed,
          lockedUntil: lock ? new Date(Date.now() + lock * 60_000) : null,
        })
        .where(eq(users.id, u.id));
      if (failed === 5)
        await logError("logowanie", `5 błędnych prób logowania na konto „${u.login}”`, {
          detail: `IP: ${ipOf(ctx.req)}`,
        });
      throw bad();
    }
    const token = newSessionToken();
    const days = ENV.sessionDays;
    await d
      .insert(sessions)
      .values({
        id: sessionId(token),
        userId: u.id,
        expiresAt: new Date(Date.now() + days * 86400_000),
        userAgent: String(ctx.req.headers["user-agent"] ?? "").slice(0, 200),
        ip: ipOf(ctx.req),
      });
    await d
      .update(users)
      .set({ failedLogins: 0, lockedUntil: null, lastSignedIn: new Date() })
      .where(eq(users.id, u.id));
    await d.delete(sessions).where(lt(sessions.expiresAt, new Date()));
    setCookie(ctx.res, token, days * 86400_000);
    return { ok: true, mustChangePassword: u.mustChangePassword };
  }),

  logout: publicProcedure.mutation(async ({ ctx }) => {
    const token = parseCookies(ctx.req.headers.cookie)[COOKIE];
    if (token) {
      const d = await db();
      await d.delete(sessions).where(eq(sessions.id, sessionId(token)));
    }
    clearCookie(ctx.res);
    return { success: true } as const;
  }),

  /** Zmiana własnego hasła (też obowiązkowa po haśle tymczasowym). Wylogowuje inne urządzenia. */
  changePassword: protectedProcedure
    .input(z.object({ current: z.string().max(200), next: z.string().max(200) }))
    .mutation(async ({ ctx, input }) => {
      if (!ENV.loginMode)
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Na laptopie panel działa bez haseł.",
        });
      const u = ctx.user;
      if (!verifyPassword(input.current, u.passwordHash))
        throw new TRPCError({ code: "BAD_REQUEST", message: "Obecne hasło jest nieprawidłowe." });
      const problem = passwordProblem(input.next, u.login ?? undefined);
      if (problem) throw new TRPCError({ code: "BAD_REQUEST", message: problem });
      if (input.next === input.current)
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Nowe hasło musi być inne niż obecne.",
        });
      const d = await db();
      await d
        .update(users)
        .set({ passwordHash: hashPassword(input.next), mustChangePassword: false })
        .where(eq(users.id, u.id));
      const token = parseCookies(ctx.req.headers.cookie)[COOKIE];
      const keep = token ? sessionId(token) : "";
      await d.delete(sessions).where(and(eq(sessions.userId, u.id), ne(sessions.id, keep)));
      return { ok: true };
    }),

  /* ---------- Administrator ---------- */
  list: protectedProcedure.query(async ({ ctx }) => {
    requireAdmin(ctx);
    const d = await db();
    const rows = await d
      .select()
      .from(users)
      .where(isNotNull(users.login))
      .orderBy(asc(users.name));
    const live = await d
      .select({ userId: sessions.userId, n: sql<number>`count(*)` })
      .from(sessions)
      .where(sql`${sessions.expiresAt} > ${Date.now()}`)
      .groupBy(sessions.userId);
    const sess = new Map(live.map(x => [x.userId, Number(x.n)]));
    return rows.map(u => ({
      id: u.id,
      login: u.login!,
      name: u.name || u.login!,
      role: (u.panelRole as PanelRole) || "biuro",
      access: (u.role as (typeof ACCESS)[number]) || "user",
      admin: u.role === "admin",
      active: u.active,
      mustChangePassword: u.mustChangePassword,
      locked: !!u.lockedUntil && u.lockedUntil.getTime() > Date.now(),
      lastSignedIn: u.lastSignedIn,
      sessions: sess.get(u.id) ?? 0,
      self: u.id === ctx.user.id,
    }));
  }),

  create: protectedProcedure
    .input(
      z.object({
        login: loginField,
        name: nameInput,
        role: roleInput,
        access: z.enum(ACCESS).default("user"),
      })
    )
    .mutation(async ({ ctx, input }) => {
      requireAdmin(ctx);
      const d = await db();
      const login = normLogin(input.login);
      if ((await d.select({ id: users.id }).from(users).where(eq(users.login, login)).limit(1))[0])
        throw new TRPCError({ code: "CONFLICT", message: `Login „${login}” jest już zajęty.` });
      const password = tempPassword();
      await d
        .insert(users)
        .values({
          openId: accountOpenId(login),
          login,
          name: input.name,
          loginMethod: "password",
          role: input.access,
          panelRole: input.role,
          passwordHash: hashPassword(password),
          mustChangePassword: true,
        });
      return { login, password };
    }),

  update: protectedProcedure
    .input(
      z.object({
        id: z.number().int().positive(),
        name: nameInput.optional(),
        role: roleInput.optional(),
        access: z.enum(ACCESS).optional(),
        active: z.boolean().optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      requireAdmin(ctx);
      const d = await db();
      const u = (await d.select().from(users).where(eq(users.id, input.id)).limit(1))[0];
      if (!u || !u.login)
        throw new TRPCError({ code: "NOT_FOUND", message: "Nie ma takiego konta." });
      const losingAdmin =
        (input.access !== undefined && input.access !== "admin" && u.role === "admin") ||
        (input.active === false && u.role === "admin");
      if (losingAdmin && (await adminsLeft(u.id)) === 0)
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Musi zostać co najmniej jeden aktywny administrator.",
        });
      const patch: Partial<typeof users.$inferInsert> = {};
      if (input.name !== undefined) patch.name = input.name;
      if (input.role !== undefined) patch.panelRole = input.role;
      if (input.access !== undefined) patch.role = input.access;
      if (input.active !== undefined) patch.active = input.active;
      await d.update(users).set(patch).where(eq(users.id, u.id));
      if (input.active === false) await d.delete(sessions).where(eq(sessions.userId, u.id));
      return { ok: true };
    }),

  /** Nowe hasło tymczasowe (osoba zapomniała). Wylogowuje ją wszędzie i zdejmuje blokadę. */
  resetPassword: protectedProcedure
    .input(z.object({ id: z.number().int().positive() }))
    .mutation(async ({ ctx, input }) => {
      requireAdmin(ctx);
      const d = await db();
      const u = (await d.select().from(users).where(eq(users.id, input.id)).limit(1))[0];
      if (!u || !u.login)
        throw new TRPCError({ code: "NOT_FOUND", message: "Nie ma takiego konta." });
      const password = tempPassword();
      await d
        .update(users)
        .set({
          passwordHash: hashPassword(password),
          mustChangePassword: true,
          failedLogins: 0,
          lockedUntil: null,
        })
        .where(eq(users.id, u.id));
      await d.delete(sessions).where(eq(sessions.userId, u.id));
      return { login: u.login, password };
    }),

  logoutEverywhere: protectedProcedure
    .input(z.object({ id: z.number().int().positive() }))
    .mutation(async ({ ctx, input }) => {
      requireAdmin(ctx);
      const d = await db();
      await d.delete(sessions).where(eq(sessions.userId, input.id));
      return { ok: true };
    }),

  remove: protectedProcedure
    .input(z.object({ id: z.number().int().positive() }))
    .mutation(async ({ ctx, input }) => {
      requireAdmin(ctx);
      if (input.id === ctx.user.id)
        throw new TRPCError({ code: "BAD_REQUEST", message: "Nie możesz usunąć własnego konta." });
      const d = await db();
      const u = (await d.select().from(users).where(eq(users.id, input.id)).limit(1))[0];
      if (!u || !u.login) return { ok: true };
      if (u.role === "admin" && (await adminsLeft(u.id)) === 0)
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Musi zostać co najmniej jeden aktywny administrator.",
        });
      // Konto zostaje w bazie jako nieaktywne (historia „kto zrobił” zostaje czytelna); login się zwalnia.
      await d
        .update(users)
        .set({
          active: false,
          login: null,
          passwordHash: null,
          openId: `removed:${u.id}:${Date.now()}`,
        })
        .where(eq(users.id, u.id));
      await d.delete(sessions).where(eq(sessions.userId, u.id));
      return { ok: true };
    }),
});
