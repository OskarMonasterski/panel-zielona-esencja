import { and, desc, eq, inArray } from "drizzle-orm";
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { drizzle } from "drizzle-orm/libsql";
import { migrate } from "drizzle-orm/libsql/migrator";
import { createClient } from "@libsql/client";
import fs from "node:fs";
import path from "node:path";
import { FbaBundle, FbaCatalogProduct, FbaOrder, FbaProduct, InsertFbaBundle, InsertFbaCatalogProduct, InsertFbaOrder, InsertFbaProduct, InsertFbaSheetsConfig, InsertSheetsConfig, InsertTicket, InsertUser, fbaBundles, fbaCacheMeta, fbaCatalogProducts, fbaOrders, fbaProducts, fbaSheetsConfigs, fbaWorkspaceSettings, sheetsConfigs, teamMembers, tickets, users } from "../drizzle/schema";
import { ENV } from "./_core/env";

let dbInstance: ReturnType<typeof drizzle> | null = null;
const secretKey = () => createHash("sha256").update(process.env.JWT_SECRET ?? "fallback-project-key").digest();

function encryptSecret(value: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", secretKey(), iv);
  const encrypted = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return `${iv.toString("base64")}.${cipher.getAuthTag().toString("base64")}.${encrypted.toString("base64")}`;
}

function decryptSecret(value: string) {
  const [ivRaw, tagRaw, dataRaw] = value.split(".");
  if (!ivRaw || !tagRaw || !dataRaw) return value;
  try {
    const decipher = createDecipheriv("aes-256-gcm", secretKey(), Buffer.from(ivRaw, "base64"));
    decipher.setAuthTag(Buffer.from(tagRaw, "base64"));
    return Buffer.concat([decipher.update(Buffer.from(dataRaw, "base64")), decipher.final()]).toString("utf8");
  } catch {
    return value;
  }
}

let dbReady: Promise<ReturnType<typeof drizzle> | null> | null = null;

/** Lokalna baza SQLite. Plik: DATABASE_FILE lub ./data/bok.db obok aplikacji. */
export async function getDb() {
  if (dbInstance) return dbInstance;
  if (!dbReady) {
    dbReady = (async () => {
      try {
        const file = path.resolve(process.env.DATABASE_FILE || path.join(process.cwd(), "data", "bok.db"));
        fs.mkdirSync(path.dirname(file), { recursive: true });
        const client = createClient({ url: `file:${file}` });
        const db = drizzle(client);
        const migrationsFolder = process.env.MIGRATIONS_DIR || path.join(process.cwd(), "drizzle-sqlite");
        await migrate(db, { migrationsFolder });
        dbInstance = db;
        return db;
      } catch (error) {
        console.warn("[Database] Failed to open SQLite database:", error);
        dbReady = null;
        return null;
      }
    })();
  }
  return dbReady;
}

export async function upsertUser(user: InsertUser): Promise<void> {
  if (!user.openId) throw new Error("User openId is required for upsert");
  const db = await getDb();
  if (!db) return;
  const values: InsertUser = { openId: user.openId, lastSignedIn: user.lastSignedIn ?? new Date() };
  const updateSet: Record<string, unknown> = { lastSignedIn: values.lastSignedIn };
  for (const field of ["name", "email", "loginMethod"] as const) {
    if (user[field] !== undefined) {
      values[field] = user[field] ?? null;
      updateSet[field] = user[field] ?? null;
    }
  }
  values.role = user.role ?? (user.openId === ENV.ownerOpenId ? "admin" : "user");
  updateSet.role = values.role;
  await db.insert(users).values(values).onConflictDoUpdate({ target: users.openId, set: updateSet });
}

export async function getUserByOpenId(openId: string) {
  const db = await getDb();
  if (!db) return undefined;
  return (await db.select().from(users).where(eq(users.openId, openId)).limit(1))[0];
}

export type TicketFilter = { month?: number; year?: number; recordType?: "reklamacja" | "zwrot" };

export function filterTicketsForWorkspace<T extends { ticketDate: string | null; recordType: string; syncStatus?: string }>(rows: T[], filter?: TicketFilter) {
  return rows.filter(ticket => {
    const [year, month] = (ticket.ticketDate ?? "").split("-");
    return ticket.syncStatus !== "usunięte" && (!filter?.year || Number(year) === filter.year) && (!filter?.month || Number(month) === filter.month) && (!filter?.recordType || ticket.recordType === filter.recordType);
  });
}

export async function listTickets(_userId: number, filter?: TicketFilter) {
  const db = await getDb();
  if (!db) return [];
  const rows = await db.select().from(tickets).orderBy(desc(tickets.updatedAt));
  return filterTicketsForWorkspace(rows, filter);
}

export async function getTicketById(id: number, _userId?: number) {
  const db = await getDb();
  if (!db) return undefined;
  return (await db.select().from(tickets).where(eq(tickets.id, id)).limit(1))[0];
}

export async function findTicketBySheetReference(_userId: number, sheetTab: string, sheetRow: number) {
  const db = await getDb();
  if (!db) return undefined;
  return (await db.select().from(tickets).where(and(eq(tickets.sheetTab, sheetTab), eq(tickets.sheetRow, sheetRow))).limit(1))[0];
}

export async function createTicket(data: InsertTicket) {
  const db = await getDb();
  if (!db) throw new Error("Baza danych jest niedostępna");
  const result = await db.insert(tickets).values(data);
  return (await db.select().from(tickets).where(eq(tickets.id, Number(result.lastInsertRowid))).limit(1))[0];
}

export async function updateTicket(id: number, _userId: number, data: Partial<InsertTicket>) {
  const db = await getDb();
  if (!db) throw new Error("Baza danych jest niedostępna");
  await db.update(tickets).set(data).where(eq(tickets.id, id));
  return getTicketById(id);
}

export async function deleteTicket(id: number, _userId: number) {
  const db = await getDb();
  if (!db) throw new Error("Baza danych jest niedostępna");
  await db.delete(tickets).where(eq(tickets.id, id));
  return { success: true };
}

export async function listTeamMembers(_userId?: number) {
  const db = await getDb();
  if (!db) return [];
  return db.select().from(teamMembers).orderBy(teamMembers.createdAt);
}

export async function addTeamMember(userId: number, rawName: string, currentProfileName?: string | null) {
  const db = await getDb();
  if (!db) throw new Error("Baza danych jest niedostępna");
  const name = rawName.trim();
  if (!name) throw new Error("Podaj imię i nazwisko użytkownika.");
  const members = await listTeamMembers(userId);
  const currentProfile = currentProfileName?.trim() || null;
  const matchesCurrentProfile = currentProfile?.toLocaleLowerCase("pl-PL") === name.toLocaleLowerCase("pl-PL");
  if (matchesCurrentProfile || members.some(member => member.name.toLocaleLowerCase("pl-PL") === name.toLocaleLowerCase("pl-PL"))) throw new Error("Taki profil już istnieje.");
  if (members.length + (currentProfile ? 1 : 0) >= 4) throw new Error("Zespół może obejmować maksymalnie 4 profile.");
  const result = await db.insert(teamMembers).values({ userId, name });
  return (await db.select().from(teamMembers).where(eq(teamMembers.id, Number(result.lastInsertRowid))).limit(1))[0];
}

export async function getSheetsConfig(userId: number) {
  const db = await getDb();
  if (!db) return undefined;
  const row = (await db.select().from(sheetsConfigs).where(eq(sheetsConfigs.userId, userId)).limit(1))[0];
  const sharedRow = row ?? (await db.select().from(sheetsConfigs).limit(1))[0];
  return sharedRow ? { ...sharedRow, credentialJson: decryptSecret(sharedRow.credentialJson) } : undefined;
}

export async function touchUserPresence(userId: number) {
  const db = await getDb();
  if (!db) return undefined;
  await db.update(users).set({ lastSignedIn: new Date() }).where(eq(users.id, userId));
  return (await db.select({ id: users.id, name: users.name, lastSignedIn: users.lastSignedIn }).from(users).where(eq(users.id, userId)).limit(1))[0];
}

export async function listTeamPresence() {
  const db = await getDb();
  if (!db) return [];
  return db.select({ id: users.id, name: users.name, lastSignedIn: users.lastSignedIn }).from(users).orderBy(users.name);
}

export async function saveSheetsConfig(data: InsertSheetsConfig) {
  const db = await getDb();
  if (!db) throw new Error("Baza danych jest niedostępna");
  const normalized = { ...data, sheetName: data.sheetName || "Automatycznie", credentialJson: encryptSecret(data.credentialJson) };
  await db.insert(sheetsConfigs).values(normalized).onConflictDoUpdate({
    target: sheetsConfigs.userId,
    set: {
      spreadsheetId: normalized.spreadsheetId,
      sheetName: normalized.sheetName,
      credentialType: normalized.credentialType,
      credentialJson: normalized.credentialJson,
    },
  });
  return getSheetsConfig(data.userId);
}

export async function getFbaSheetsConfig(userId: number) {
  const db = await getDb();
  if (!db) return undefined;
  const row = (await db.select().from(fbaSheetsConfigs).where(eq(fbaSheetsConfigs.userId, userId)).limit(1))[0];
  return row ? { ...row, credentialJson: decryptSecret(row.credentialJson) } : undefined;
}

/** Resolves the explicitly configured FBA workspace instead of tying warehouse data to a browser profile. */
export async function getFbaWorkspaceUserId(requestedUserId: number) {
  const db = await getDb();
  if (!db) return requestedUserId;
  const workspace = (await db.select().from(fbaWorkspaceSettings).where(eq(fbaWorkspaceSettings.workspaceKey, "default-fba")).limit(1))[0];
  return workspace?.ownerUserId ?? requestedUserId;
}

export async function saveFbaSheetsConfig(data: InsertFbaSheetsConfig) {
  const db = await getDb();
  if (!db) throw new Error("Baza danych jest niedostępna");
  const normalized = {
    ...data,
    singlesTabName: data.singlesTabName || "FBA_Katalog_Pojedyncze",
    bundlesTabName: data.bundlesTabName || "FBA_Katalog_Zestawy",
    autocompleteTabName: data.autocompleteTabName || "Katalog_Pojedyńcze",
    credentialJson: encryptSecret(data.credentialJson),
  };
  await db.insert(fbaSheetsConfigs).values(normalized).onConflictDoUpdate({
    target: fbaSheetsConfigs.userId,
    set: {
      spreadsheetId: normalized.spreadsheetId,
      singlesTabName: normalized.singlesTabName,
      bundlesTabName: normalized.bundlesTabName,
      autocompleteTabName: normalized.autocompleteTabName,
      credentialType: normalized.credentialType,
      credentialJson: normalized.credentialJson,
    },
  });
  return getFbaSheetsConfig(data.userId);
}

export async function listFbaProducts(userId: number) {
  const db = await getDb();
  if (!db) return [];
  return db.select().from(fbaProducts).where(eq(fbaProducts.userId, userId)).orderBy(fbaProducts.sku);
}

export async function getFbaProduct(id: number, userId: number) {
  const db = await getDb();
  if (!db) return undefined;
  return (await db.select().from(fbaProducts).where(and(eq(fbaProducts.id, id), eq(fbaProducts.userId, userId))).limit(1))[0];
}

export async function createFbaProduct(data: InsertFbaProduct) {
  const db = await getDb();
  if (!db) throw new Error("Baza danych jest niedostępna");
  const result = await db.insert(fbaProducts).values(data);
  return (await db.select().from(fbaProducts).where(eq(fbaProducts.id, Number(result.lastInsertRowid))).limit(1))[0];
}

export async function updateFbaProduct(id: number, userId: number, data: Partial<InsertFbaProduct>) {
  const db = await getDb();
  if (!db) throw new Error("Baza danych jest niedostępna");
  await db.update(fbaProducts).set(data).where(and(eq(fbaProducts.id, id), eq(fbaProducts.userId, userId)));
  return getFbaProduct(id, userId);
}

export async function deleteFbaProduct(id: number, userId: number) {
  const db = await getDb();
  if (!db) throw new Error("Baza danych jest niedostępna");
  await db.delete(fbaProducts).where(and(eq(fbaProducts.id, id), eq(fbaProducts.userId, userId)));
  return { success: true };
}

export async function listFbaBundles(userId: number) {
  const db = await getDb();
  if (!db) return [];
  return db.select().from(fbaBundles).where(eq(fbaBundles.userId, userId)).orderBy(fbaBundles.bundleSku);
}

export async function getFbaBundle(id: number, userId: number) {
  const db = await getDb();
  if (!db) return undefined;
  return (await db.select().from(fbaBundles).where(and(eq(fbaBundles.id, id), eq(fbaBundles.userId, userId))).limit(1))[0];
}

export async function createFbaBundle(data: InsertFbaBundle) {
  const db = await getDb();
  if (!db) throw new Error("Baza danych jest niedostępna");
  const result = await db.insert(fbaBundles).values(data);
  return (await db.select().from(fbaBundles).where(eq(fbaBundles.id, Number(result.lastInsertRowid))).limit(1))[0];
}

export async function updateFbaBundle(id: number, userId: number, data: Partial<InsertFbaBundle>) {
  const db = await getDb();
  if (!db) throw new Error("Baza danych jest niedostępna");
  await db.update(fbaBundles).set(data).where(and(eq(fbaBundles.id, id), eq(fbaBundles.userId, userId)));
  return getFbaBundle(id, userId);
}

export async function deleteFbaBundle(id: number, userId: number) {
  const db = await getDb();
  if (!db) throw new Error("Baza danych jest niedostępna");
  await db.delete(fbaBundles).where(and(eq(fbaBundles.id, id), eq(fbaBundles.userId, userId)));
  return { success: true };
}

export type CatalogCategory = "single" | "bundle";

export async function listFbaCatalogProducts(userId: number, options?: { category?: CatalogCategory; includeArchived?: boolean }) {
  const db = await getDb();
  if (!db) return [];
  const filters = [eq(fbaCatalogProducts.userId, userId)];
  if (options?.category) filters.push(eq(fbaCatalogProducts.category, options.category));
  if (!options?.includeArchived) filters.push(eq(fbaCatalogProducts.status, "active"));
  return db.select().from(fbaCatalogProducts).where(and(...filters)).orderBy(fbaCatalogProducts.namePl);
}

export async function getFbaCatalogProduct(id: number, userId: number) {
  const db = await getDb();
  if (!db) return undefined;
  return (await db.select().from(fbaCatalogProducts).where(and(eq(fbaCatalogProducts.id, id), eq(fbaCatalogProducts.userId, userId))).limit(1))[0];
}

export async function getFbaCatalogProductByCode(userId: number, category: CatalogCategory, eanSku: string) {
  const db = await getDb();
  if (!db) return undefined;
  return (await db.select().from(fbaCatalogProducts).where(and(eq(fbaCatalogProducts.userId, userId), eq(fbaCatalogProducts.category, category), eq(fbaCatalogProducts.eanSku, eanSku))).limit(1))[0];
}

export async function createFbaCatalogProduct(data: InsertFbaCatalogProduct) {
  const db = await getDb();
  if (!db) throw new Error("Baza danych jest niedostępna");
  const result = await db.insert(fbaCatalogProducts).values(data);
  return (await db.select().from(fbaCatalogProducts).where(eq(fbaCatalogProducts.id, Number(result.lastInsertRowid))).limit(1))[0];
}

export async function updateFbaCatalogProduct(id: number, userId: number, data: Partial<InsertFbaCatalogProduct>) {
  const db = await getDb();
  if (!db) throw new Error("Baza danych jest niedostępna");
  await db.update(fbaCatalogProducts).set(data).where(and(eq(fbaCatalogProducts.id, id), eq(fbaCatalogProducts.userId, userId)));
  return getFbaCatalogProduct(id, userId);
}

export async function archiveMissingFbaCatalogProducts(userId: number, category: CatalogCategory, presentIds: number[]) {
  const db = await getDb();
  if (!db) throw new Error("Baza danych jest niedostępna");
  const active = await listFbaCatalogProducts(userId, { category });
  const removed = active.filter(product => !presentIds.includes(product.id));
  if (!removed.length) return 0;
  await db.update(fbaCatalogProducts).set({ status: "archived" }).where(inArray(fbaCatalogProducts.id, removed.map(product => product.id)));
  return removed.length;
}

export async function listFbaOrders(userId: number) {
  const db = await getDb();
  if (!db) return [];
  return db.select().from(fbaOrders).where(eq(fbaOrders.userId, userId)).orderBy(desc(fbaOrders.updatedAt));
}

export async function getFbaOrder(id: number, userId: number) {
  const db = await getDb();
  if (!db) return undefined;
  return (await db.select().from(fbaOrders).where(and(eq(fbaOrders.id, id), eq(fbaOrders.userId, userId))).limit(1))[0];
}

export async function getFbaOrderBySheetRow(userId: number, sheetRow: number) {
  const db = await getDb();
  if (!db) return undefined;
  return (await db.select().from(fbaOrders).where(and(eq(fbaOrders.userId, userId), eq(fbaOrders.sheetRow, sheetRow))).limit(1))[0];
}

export async function createFbaOrder(data: InsertFbaOrder) {
  const db = await getDb();
  if (!db) throw new Error("Baza danych jest niedostępna");
  const result = await db.insert(fbaOrders).values(data);
  return (await db.select().from(fbaOrders).where(eq(fbaOrders.id, Number(result.lastInsertRowid))).limit(1))[0];
}

export async function updateFbaOrder(id: number, userId: number, data: Partial<InsertFbaOrder>) {
  const db = await getDb();
  if (!db) throw new Error("Baza danych jest niedostępna");
  await db.update(fbaOrders).set(data).where(and(eq(fbaOrders.id, id), eq(fbaOrders.userId, userId)));
  return getFbaOrder(id, userId);
}

export async function deleteFbaOrder(id: number, userId: number) {
  const db = await getDb();
  if (!db) throw new Error("Baza danych jest niedostępna");
  await db.delete(fbaOrders).where(and(eq(fbaOrders.id, id), eq(fbaOrders.userId, userId)));
  return { success: true };
}

export async function getFbaCacheMeta(userId: number) {
  const db = await getDb();
  if (!db) return undefined;
  return (await db.select().from(fbaCacheMeta).where(eq(fbaCacheMeta.userId, userId)).limit(1))[0];
}

export async function markFbaCache(userId: number, type: "sheets" | "webhook") {
  const db = await getDb();
  if (!db) throw new Error("Baza danych jest niedostępna");
  const at = new Date();
  await db.insert(fbaCacheMeta).values({ userId, [type === "sheets" ? "lastSheetsSyncAt" : "lastWebhookAt"]: at }).onConflictDoUpdate({
    target: fbaCacheMeta.userId,
    set: { [type === "sheets" ? "lastSheetsSyncAt" : "lastWebhookAt"]: at },
  });
  return getFbaCacheMeta(userId);
}

export type FbaRecord = FbaProduct | FbaBundle | FbaOrder;
