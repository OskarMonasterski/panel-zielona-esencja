import { integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

// SQLite (lokalna baza). Kolumny dziesiętne trzymamy jako tekst, tak jak zwracał je MySQL.
const ts = (name: string) => integer(name, { mode: "timestamp" });

export const users = sqliteTable("users", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  openId: text("openId").notNull().unique(),
  name: text("name"),
  email: text("email"),
  loginMethod: text("loginMethod"),
  role: text("role", { enum: ["user", "admin"] }).default("user").notNull(),
  createdAt: ts("createdAt").$defaultFn(() => new Date()).notNull(),
  updatedAt: ts("updatedAt").$defaultFn(() => new Date()).$onUpdate(() => new Date()).notNull(),
  lastSignedIn: ts("lastSignedIn").$defaultFn(() => new Date()).notNull(),
});

export const tickets = sqliteTable("tickets", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  userId: integer("userId").notNull(),
  recordType: text("recordType").default("reklamacja").notNull(),
  ticketDate: text("ticketDate"),
  orderNumber: text("orderNumber"),
  claimNumber: text("claimNumber"),
  amount: text("amount"),
  currency: text("currency", { enum: ["PLN", "EUR"] }),
  caseType: text("caseType"),
  reason: text("reason"),
  channel: text("channel"),
  rw: text("rw"),
  status: text("status"),
  product: text("product"),
  notes: text("notes"),
  author: text("author"),
  month: text("month"),
  syncStatus: text("syncStatus").default("niezsynchronizowane").notNull(),
  syncError: text("syncError"),
  sheetRow: integer("sheetRow"),
  sheetTab: text("sheetTab"),
  createdAt: ts("createdAt").$defaultFn(() => new Date()).notNull(),
  updatedAt: ts("updatedAt").$defaultFn(() => new Date()).$onUpdate(() => new Date()).notNull(),
});

export const sheetsConfigs = sqliteTable("sheetsConfigs", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  userId: integer("userId").notNull().unique(),
  spreadsheetId: text("spreadsheetId").notNull(),
  sheetName: text("sheetName").default("Automatycznie").notNull(),
  credentialType: text("credentialType").notNull(),
  credentialJson: text("credentialJson").notNull(),
  updatedAt: ts("updatedAt").$defaultFn(() => new Date()).$onUpdate(() => new Date()).notNull(),
});

export const teamMembers = sqliteTable("teamMembers", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  userId: integer("userId").notNull(),
  name: text("name").notNull(),
  createdAt: ts("createdAt").$defaultFn(() => new Date()).notNull(),
});

/** Codzienny zrzut sprzedaży z arkusza „Braki”, zakładka Historia (jeden wiersz = produkt w danym dniu). */
export const salesHistory = sqliteTable("salesHistory", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  day: text("day").notNull(),
  ean: text("ean").notNull(),
  namePl: text("namePl").notNull(),
  catFba: text("catFba"),
  catFbm: text("catFbm"),
  salesFba30: integer("salesFba30").notNull().default(0),
  salesFbm30: integer("salesFbm30").notNull().default(0),
  salesTotal30: integer("salesTotal30").notNull().default(0),
  availFba: integer("availFba").notNull().default(0),
  inboundFba: integer("inboundFba").notNull().default(0),
  reservedFba: integer("reservedFba").notNull().default(0),
  stockFbm: integer("stockFbm").notNull().default(0),
  stockTotal: integer("stockTotal").notNull().default(0),
}, table => [uniqueIndex("salesHistory_day_ean").on(table.day, table.ean)]);

/** Powiadomienia generowane po pobraniu danych sprzedaży (wspólne dla zespołu). */
export const alerts = sqliteTable("alerts", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  dedupeKey: text("dedupeKey").notNull(),
  kind: text("kind", { enum: ["low_stock", "ship", "order", "growth", "drop", "summary"] }).notNull(),
  severity: text("severity", { enum: ["high", "medium", "info"] }).notNull(),
  title: text("title").notNull(),
  body: text("body").notNull(),
  ean: text("ean"),
  day: text("day").notNull(),
  createdAt: ts("createdAt").$defaultFn(() => new Date()),
  readAt: ts("readAt"),
}, table => [uniqueIndex("alerts_dedupe").on(table.dedupeKey)]);

/** Proste ustawienia aplikacji (klucz → wartość). */
export const appSettings = sqliteTable("appSettings", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  updatedAt: ts("updatedAt").$defaultFn(() => new Date()).$onUpdate(() => new Date()),
});

export type User = typeof users.$inferSelect;
export type InsertUser = typeof users.$inferInsert;
export type Ticket = typeof tickets.$inferSelect;
export type InsertTicket = typeof tickets.$inferInsert;
export type SheetsConfig = typeof sheetsConfigs.$inferSelect;
export type InsertSheetsConfig = typeof sheetsConfigs.$inferInsert;
export type TeamMember = typeof teamMembers.$inferSelect;
export type InsertTeamMember = typeof teamMembers.$inferInsert;
export type SalesHistoryRow = typeof salesHistory.$inferSelect;
export type InsertSalesHistoryRow = typeof salesHistory.$inferInsert;
export type AlertRow = typeof alerts.$inferSelect;
export type InsertAlertRow = typeof alerts.$inferInsert;
