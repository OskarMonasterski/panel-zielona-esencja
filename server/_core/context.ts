import type { CreateExpressContextOptions } from "@trpc/server/adapters/express";
import type { User } from "../../drizzle/schema";
import * as db from "../db";
import { ENV } from "./env";
import { authOf, userFromSession, type PanelAuth } from "../accounts";

export type RequestWithAuth = CreateExpressContextOptions["req"] & { panelAuth?: PanelAuth | null };

const LOCAL_OPEN_ID = "local-team";

/**
 * Kto pracuje w panelu:
 * - za serwerem z logowaniem (AUTH_USER_HEADER) – użytkownik z nagłówka, który ustawia ten serwer;
 * - lokalnie (laptop) – wspólne konto zespołu, bez logowania.
 */
export const isLocalMode = () => !ENV.authUserHeader && !ENV.loginMode;

async function getLocalUser(): Promise<User | null> {
  let user = await db.getUserByOpenId(LOCAL_OPEN_ID);
  // Stara nazwa konta wspólnego („Zespół BOK”) → nowa, raz przy pierwszym uruchomieniu po aktualizacji.
  if (!user || user.name === "Zespół BOK") {
    await db.upsertUser({
      openId: LOCAL_OPEN_ID,
      name: process.env.LOCAL_USER_NAME || "Zespół Zielona Esencja",
      loginMethod: "local",
      role: "admin",
    });
    user = await db.getUserByOpenId(LOCAL_OPEN_ID);
  }
  return user ?? null;
}

async function getProxyUser(login: string): Promise<User | null> {
  const name = login.trim().slice(0, 80);
  if (!name) return null;
  const openId = `proxy:${name.toLowerCase()}`;
  await db.upsertUser({ openId, name, loginMethod: "proxy" });
  return (await db.getUserByOpenId(openId)) ?? null;
}

export type TrpcContext = {
  req: CreateExpressContextOptions["req"];
  res: CreateExpressContextOptions["res"];
  user: User | null;
};

export async function createContext(opts: CreateExpressContextOptions): Promise<TrpcContext> {
  let user: User | null = null;
  try {
    if (ENV.loginMode) {
      // Konta panelu: użytkownik z ciasteczka sesji; rola (dział) z konta – patrz roleFrom().
      user = await userFromSession(opts.req);
      (opts.req as RequestWithAuth).panelAuth = user ? authOf(user) : null;
      // Po haśle tymczasowym – dopóki nie ustawi własnego, panel nic nie pokazuje (poza zmianą hasła).
      const path = opts.req.path || "";
      if (user?.mustChangePassword && !/auth\.(me|changePassword|logout)/.test(path)) user = null;
    } else if (isLocalMode()) user = await getLocalUser();
    else {
      const raw = opts.req.headers[ENV.authUserHeader];
      user = await getProxyUser(Array.isArray(raw) ? (raw[0] ?? "") : (raw ?? ""));
    }
  } catch {
    user = null;
  }
  return { req: opts.req, res: opts.res, user };
}
