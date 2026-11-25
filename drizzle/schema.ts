import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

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

export type User = typeof users.$inferSelect;
export type InsertUser = typeof users.$inferInsert;
export type Ticket = typeof tickets.$inferSelect;
export type InsertTicket = typeof tickets.$inferInsert;
export type SheetsConfig = typeof sheetsConfigs.$inferSelect;
export type InsertSheetsConfig = typeof sheetsConfigs.$inferInsert;
export type TeamMember = typeof teamMembers.$inferSelect;
export type InsertTeamMember = typeof teamMembers.$inferInsert;
