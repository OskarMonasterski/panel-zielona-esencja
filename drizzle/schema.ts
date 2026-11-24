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

export const fbaProducts = sqliteTable("fbaProducts", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  userId: integer("userId").notNull(),
  sku: text("sku").notNull(),
  name: text("name"),
  ean: text("ean"),
  weightKg: text("weightKg"),
  lengthCm: text("lengthCm"),
  widthCm: text("widthCm"),
  heightCm: text("heightCm"),
  supplier: text("supplier"),
  purchasePrice: text("purchasePrice"),
  currency: text("fbaProductCurrency", { enum: ["EUR", "PLN"] }).default("EUR"),
  cartonQuantity: integer("cartonQuantity"),
  availabilityStatus: text("availabilityStatus").default("Dostępny").notNull(),
  sheetRow: integer("sheetRow"),
  createdAt: ts("createdAt").$defaultFn(() => new Date()).notNull(),
  updatedAt: ts("updatedAt").$defaultFn(() => new Date()).$onUpdate(() => new Date()).notNull(),
});

export const fbaBundles = sqliteTable("fbaBundles", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  userId: integer("userId").notNull(),
  bundleSku: text("bundleSku").notNull(),
  name: text("name"),
  components: text("components"),
  assemblyCost: text("assemblyCost"),
  currency: text("fbaBundleCurrency", { enum: ["EUR", "PLN"] }).default("EUR"),
  cartonQuantity: integer("cartonQuantity"),
  relationshipMap: text("relationshipMap"),
  availabilityStatus: text("availabilityStatus").default("Do weryfikacji").notNull(),
  sheetRow: integer("sheetRow"),
  createdAt: ts("createdAt").$defaultFn(() => new Date()).notNull(),
  updatedAt: ts("updatedAt").$defaultFn(() => new Date()).$onUpdate(() => new Date()).notNull(),
});

export const fbaCatalogProducts = sqliteTable("fbaCatalogProducts", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  userId: integer("userId").notNull(),
  category: text("fbaCatalogCategory", { enum: ["single", "bundle"] }).notNull(),
  namePl: text("namePl").notNull(),
  nameDe: text("nameDe"),
  eanSku: text("eanSku").notNull(),
  cartonQuantity: integer("cartonQuantity"),
  status: text("fbaCatalogStatus", { enum: ["active", "archived"] }).default("active").notNull(),
  sheetRow: integer("sheetRow"),
  createdAt: ts("createdAt").$defaultFn(() => new Date()).notNull(),
  updatedAt: ts("updatedAt").$defaultFn(() => new Date()).$onUpdate(() => new Date()).notNull(),
});

export const fbaSheetsConfigs = sqliteTable("fbaSheetsConfigs", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  userId: integer("userId").notNull().unique(),
  spreadsheetId: text("spreadsheetId").notNull(),
  singlesTabName: text("singlesTabName").default("FBA_Katalog_Pojedyncze").notNull(),
  bundlesTabName: text("bundlesTabName").default("FBA_Katalog_Zestawy").notNull(),
  autocompleteTabName: text("autocompleteTabName").default("Katalog_Pojedyńcze").notNull(),
  credentialType: text("credentialType").notNull(),
  credentialJson: text("credentialJson").notNull(),
  updatedAt: ts("updatedAt").$defaultFn(() => new Date()).$onUpdate(() => new Date()).notNull(),
});

export const fbaOrders = sqliteTable("fbaOrders", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  userId: integer("userId").notNull(),
  orderReference: text("orderReference"),
  productSku: text("productSku").notNull(),
  productName: text("productName"),
  productNameDe: text("productNameDe"),
  cartonQuantity: integer("cartonQuantity"),
  quantity: integer("quantity").notNull(),
  status: text("status").default("Zgłoszone").notNull(),
  warehouseNotes: text("warehouseNotes"),
  packagingWeight: text("packagingWeight"),
  amazonTitleDe: text("amazonTitleDe"),
  requestedAt: ts("requestedAt").$defaultFn(() => new Date()).notNull(),
  sheetRow: integer("sheetRow"),
  createdAt: ts("createdAt").$defaultFn(() => new Date()).notNull(),
  updatedAt: ts("updatedAt").$defaultFn(() => new Date()).$onUpdate(() => new Date()).notNull(),
});

export const fbaCacheMeta = sqliteTable("fbaCacheMeta", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  userId: integer("userId").notNull().unique(),
  lastSheetsSyncAt: ts("lastSheetsSyncAt"),
  lastWebhookAt: ts("lastWebhookAt"),
  updatedAt: ts("updatedAt").$defaultFn(() => new Date()).$onUpdate(() => new Date()).notNull(),
});

/** Singleton configuration selecting the one workspace shared by the whole FBA team. */
export const fbaWorkspaceSettings = sqliteTable("fbaWorkspaceSettings", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  workspaceKey: text("workspaceKey").notNull().unique(),
  ownerUserId: integer("ownerUserId").notNull(),
  createdAt: ts("createdAt").$defaultFn(() => new Date()).notNull(),
  updatedAt: ts("updatedAt").$defaultFn(() => new Date()).$onUpdate(() => new Date()).notNull(),
});

export type User = typeof users.$inferSelect;
export type InsertUser = typeof users.$inferInsert;
export type Ticket = typeof tickets.$inferSelect;
export type InsertTicket = typeof tickets.$inferInsert;
export type SheetsConfig = typeof sheetsConfigs.$inferSelect;
export type InsertSheetsConfig = typeof sheetsConfigs.$inferInsert;
export type TeamMember = typeof teamMembers.$inferSelect;
export type InsertTeamMember = typeof teamMembers.$inferInsert;
export type FbaProduct = typeof fbaProducts.$inferSelect;
export type InsertFbaProduct = typeof fbaProducts.$inferInsert;
export type FbaBundle = typeof fbaBundles.$inferSelect;
export type InsertFbaBundle = typeof fbaBundles.$inferInsert;
export type FbaCatalogProduct = typeof fbaCatalogProducts.$inferSelect;
export type InsertFbaCatalogProduct = typeof fbaCatalogProducts.$inferInsert;
export type FbaOrder = typeof fbaOrders.$inferSelect;
export type InsertFbaOrder = typeof fbaOrders.$inferInsert;
export type FbaCacheMeta = typeof fbaCacheMeta.$inferSelect;
export type FbaSheetsConfig = typeof fbaSheetsConfigs.$inferSelect;
export type InsertFbaSheetsConfig = typeof fbaSheetsConfigs.$inferInsert;
export type FbaWorkspaceSettings = typeof fbaWorkspaceSettings.$inferSelect;
