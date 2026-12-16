import { and, desc, eq, inArray } from "drizzle-orm";
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { drizzle } from "drizzle-orm/libsql";
import { migrate } from "drizzle-orm/libsql/migrator";
import { createClient } from "@libsql/client";
import fs from "node:fs";
import path from "node:path";
import {
  InsertSheetsConfig,
  InsertTicket,
  InsertUser,
  sheetsConfigs,
  teamMembers,
  tickets,
  users,
} from "../drizzle/schema";

let dbInstance: ReturnType<typeof drizzle> | null = null;
const secretKey = () =>
  createHash("sha256")
    .update(process.env.JWT_SECRET ?? "fallback-project-key")
    .digest();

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
    return Buffer.concat([
      decipher.update(Buffer.from(dataRaw, "base64")),
      decipher.final(),
    ]).toString("utf8");
  } catch {
    return value;
  }
}

/** Folder z danymi (baza i wgrane pliki, np. listy przewozowe PDF). */
export function dataDir() {
  return path.dirname(
    path.resolve(process.env.DATABASE_FILE || path.join(process.cwd(), "data", "bok.db"))
  );
}

let dbReady: Promise<ReturnType<typeof drizzle> | null> | null = null;

/** Lokalna baza SQLite. Plik: DATABASE_FILE lub ./data/bok.db obok aplikacji. */
export async function getDb() {
  if (dbInstance) return dbInstance;
  if (!dbReady) {
    dbReady = (async () => {
      try {
        const file = path.resolve(
          process.env.DATABASE_FILE || path.join(process.cwd(), "data", "bok.db")
        );
        fs.mkdirSync(path.dirname(file), { recursive: true });
        const client = createClient({ url: `file:${file}` });
        const db = drizzle(client);
        const migrationsFolder =
          process.env.MIGRATIONS_DIR || path.join(process.cwd(), "drizzle-sqlite");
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
  values.role = user.role ?? "user";
  updateSet.role = values.role;
  await db
    .insert(users)
    .values(values)
    .onConflictDoUpdate({ target: users.openId, set: updateSet });
}

export async function getUserByOpenId(openId: string) {
  const db = await getDb();
  if (!db) return undefined;
  return (await db.select().from(users).where(eq(users.openId, openId)).limit(1))[0];
}

export type TicketFilter = { month?: number; year?: number; recordType?: "reklamacja" | "zwrot" };

export function filterTicketsForWorkspace<
  T extends { ticketDate: string | null; recordType: string; syncStatus?: string },
>(rows: T[], filter?: TicketFilter) {
  return rows.filter(ticket => {
    const [year, month] = (ticket.ticketDate ?? "").split("-");
    return (
      ticket.syncStatus !== "usunięte" &&
      (!filter?.year || Number(year) === filter.year) &&
      (!filter?.month || Number(month) === filter.month) &&
      (!filter?.recordType || ticket.recordType === filter.recordType)
    );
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

export async function findTicketBySheetReference(
  _userId: number,
  sheetTab: string,
  sheetRow: number
) {
  const db = await getDb();
  if (!db) return undefined;
  return (
    await db
      .select()
      .from(tickets)
      .where(and(eq(tickets.sheetTab, sheetTab), eq(tickets.sheetRow, sheetRow)))
      .limit(1)
  )[0];
}

export async function createTicket(data: InsertTicket) {
  const db = await getDb();
  if (!db) throw new Error("Baza danych jest niedostępna");
  const result = await db.insert(tickets).values(data);
  return (
    await db
      .select()
      .from(tickets)
      .where(eq(tickets.id, Number(result.lastInsertRowid)))
      .limit(1)
  )[0];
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

export async function addTeamMember(
  userId: number,
  rawName: string,
  currentProfileName?: string | null
) {
  const db = await getDb();
  if (!db) throw new Error("Baza danych jest niedostępna");
  const name = rawName.trim();
  if (!name) throw new Error("Podaj imię i nazwisko użytkownika.");
  const members = await listTeamMembers(userId);
  const currentProfile = currentProfileName?.trim() || null;
  const matchesCurrentProfile =
    currentProfile?.toLocaleLowerCase("pl-PL") === name.toLocaleLowerCase("pl-PL");
  if (
    matchesCurrentProfile ||
    members.some(
      member => member.name.toLocaleLowerCase("pl-PL") === name.toLocaleLowerCase("pl-PL")
    )
  )
    throw new Error("Taki profil już istnieje.");
  if (members.length + (currentProfile ? 1 : 0) >= 4)
    throw new Error("Zespół może obejmować maksymalnie 4 profile.");
  const result = await db.insert(teamMembers).values({ userId, name });
  return (
    await db
      .select()
      .from(teamMembers)
      .where(eq(teamMembers.id, Number(result.lastInsertRowid)))
      .limit(1)
  )[0];
}

export async function getSheetsConfig(userId: number) {
  const db = await getDb();
  if (!db) return undefined;
  const row = (
    await db.select().from(sheetsConfigs).where(eq(sheetsConfigs.userId, userId)).limit(1)
  )[0];
  const sharedRow = row ?? (await db.select().from(sheetsConfigs).limit(1))[0];
  return sharedRow
    ? {
        ...sharedRow,
        spreadsheetId: normalizeSpreadsheetId(sharedRow.spreadsheetId),
        credentialJson: decryptSecret(sharedRow.credentialJson),
      }
    : undefined;
}

/** Przyjmuje samo ID albo pełny link do arkusza Google i zwraca ID. */
export function normalizeSpreadsheetId(value: string) {
  return value.trim().match(/\/d\/([a-zA-Z0-9_-]+)/)?.[1] ?? value.trim();
}

export async function touchUserPresence(userId: number) {
  const db = await getDb();
  if (!db) return undefined;
  await db.update(users).set({ lastSignedIn: new Date() }).where(eq(users.id, userId));
  return (
    await db
      .select({ id: users.id, name: users.name, lastSignedIn: users.lastSignedIn })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1)
  )[0];
}

export async function listTeamPresence() {
  const db = await getDb();
  if (!db) return [];
  return db
    .select({
      id: users.id,
      name: users.name,
      lastSignedIn: users.lastSignedIn,
      panelRole: users.panelRole,
    })
    .from(users)
    .where(eq(users.active, true))
    .orderBy(users.name);
}

export async function saveSheetsConfig(data: InsertSheetsConfig) {
  const db = await getDb();
  if (!db) throw new Error("Baza danych jest niedostępna");
  const normalized = {
    ...data,
    spreadsheetId: normalizeSpreadsheetId(data.spreadsheetId),
    sheetName: data.sheetName || "Automatycznie",
    credentialJson: encryptSecret(data.credentialJson),
  };
  await db
    .insert(sheetsConfigs)
    .values(normalized)
    .onConflictDoUpdate({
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
