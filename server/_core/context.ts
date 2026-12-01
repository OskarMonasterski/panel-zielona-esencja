import type { CreateExpressContextOptions } from "@trpc/server/adapters/express";
import type { User } from "../../drizzle/schema";
import { sdk } from "./sdk";
import * as db from "../db";
import { ENV } from "./env";

const LOCAL_OPEN_ID = "local-team";

/** Tryb lokalny: bez logowania Manusa każdy, kto otworzy panel, pracuje jako wspólne konto zespołu. */
export const isLocalMode = () => process.env.LOCAL_MODE === "1" || !ENV.oAuthServerUrl;

async function getLocalUser(): Promise<User | null> {
  let user = await db.getUserByOpenId(LOCAL_OPEN_ID);
  // Stara nazwa konta wspólnego („Zespół BOK”) → nowa, raz przy pierwszym uruchomieniu po aktualizacji.
  if (!user || user.name === "Zespół BOK") {
    await db.upsertUser({ openId: LOCAL_OPEN_ID, name: process.env.LOCAL_USER_NAME || "Zespół Zielona Esencja", loginMethod: "local", role: "admin" });
    user = await db.getUserByOpenId(LOCAL_OPEN_ID);
  }
  return user ?? null;
}

export type TrpcContext = {
  req: CreateExpressContextOptions["req"];
  res: CreateExpressContextOptions["res"];
  user: User | null;
};

export async function createContext(
  opts: CreateExpressContextOptions
): Promise<TrpcContext> {
  let user: User | null = null;

  try {
    user = isLocalMode() ? await getLocalUser() : await sdk.authenticateRequest(opts.req);
  } catch (error) {
    // Authentication is optional for public procedures.
    user = null;
  }

  return {
    req: opts.req,
    res: opts.res,
    user,
  };
}
