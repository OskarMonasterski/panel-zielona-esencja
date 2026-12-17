import { integer, real, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

// SQLite (lokalna baza). Kolumny dziesiętne trzymamy jako tekst, tak jak zwracał je MySQL.
const ts = (name: string) => integer(name, { mode: "timestamp" });

export const users = sqliteTable(
  "users",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    openId: text("openId").notNull().unique(),
    name: text("name"),
    email: text("email"),
    loginMethod: text("loginMethod"),
    role: text("role", { enum: ["user", "manager", "admin"] })
      .default("user")
      .notNull(),
    createdAt: ts("createdAt")
      .$defaultFn(() => new Date())
      .notNull(),
    updatedAt: ts("updatedAt")
      .$defaultFn(() => new Date())
      .$onUpdate(() => new Date())
      .notNull(),
    lastSignedIn: ts("lastSignedIn")
      .$defaultFn(() => new Date())
      .notNull(),
    /* Konta z logowaniem (panel na serwerze). Lokalnie (laptop) nieużywane. */
    login: text("login"),
    passwordHash: text("passwordHash"),
    panelRole: text("panelRole", { enum: ["biuro", "magazyn", "produkcja", "zakupy"] }),
    active: integer("active", { mode: "boolean" }).notNull().default(true),
    mustChangePassword: integer("mustChangePassword", { mode: "boolean" }).notNull().default(false),
    failedLogins: integer("failedLogins").notNull().default(0),
    lockedUntil: ts("lockedUntil"),
  },
  t => [uniqueIndex("users_login").on(t.login)]
);

/** Sesje logowania: w przeglądarce ciasteczko z losowym kluczem, w bazie tylko jego skrót. */
export const sessions = sqliteTable("sessions", {
  id: text("id").primaryKey(),
  userId: integer("userId").notNull(),
  createdAt: ts("createdAt")
    .$defaultFn(() => new Date())
    .notNull(),
  expiresAt: ts("expiresAt").notNull(),
  lastSeenAt: ts("lastSeenAt")
    .$defaultFn(() => new Date())
    .notNull(),
  userAgent: text("userAgent"),
  ip: text("ip"),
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
  createdAt: ts("createdAt")
    .$defaultFn(() => new Date())
    .notNull(),
  updatedAt: ts("updatedAt")
    .$defaultFn(() => new Date())
    .$onUpdate(() => new Date())
    .notNull(),
});

export const sheetsConfigs = sqliteTable("sheetsConfigs", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  userId: integer("userId").notNull().unique(),
  spreadsheetId: text("spreadsheetId").notNull(),
  sheetName: text("sheetName").default("Automatycznie").notNull(),
  credentialType: text("credentialType").notNull(),
  credentialJson: text("credentialJson").notNull(),
  updatedAt: ts("updatedAt")
    .$defaultFn(() => new Date())
    .$onUpdate(() => new Date())
    .notNull(),
});

export const teamMembers = sqliteTable("teamMembers", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  userId: integer("userId").notNull(),
  name: text("name").notNull(),
  createdAt: ts("createdAt")
    .$defaultFn(() => new Date())
    .notNull(),
});

/** Codzienny zrzut sprzedaży z arkusza „Braki”, zakładka Historia (jeden wiersz = produkt w danym dniu). */
export const salesHistory = sqliteTable(
  "salesHistory",
  {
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
  },
  table => [uniqueIndex("salesHistory_day_ean").on(table.day, table.ean)]
);

/** Powiadomienia generowane po pobraniu danych sprzedaży (wspólne dla zespołu). */
export const alerts = sqliteTable(
  "alerts",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    dedupeKey: text("dedupeKey").notNull(),
    kind: text("kind", {
      enum: ["low_stock", "ship", "order", "growth", "drop", "summary", "reminder", "problem"],
    }).notNull(),
    severity: text("severity", { enum: ["high", "medium", "info"] }).notNull(),
    title: text("title").notNull(),
    body: text("body").notNull(),
    ean: text("ean"),
    day: text("day").notNull(),
    createdAt: ts("createdAt").$defaultFn(() => new Date()),
    readAt: ts("readAt"),
    /** Usunięte z listy (zostaje w bazie, żeby to samo powiadomienie nie wróciło przy kolejnym pobraniu danych). */
    dismissedAt: ts("dismissedAt"),
  },
  table => [uniqueIndex("alerts_dedupe").on(table.dedupeKey)]
);

/** Surowiec – z jednego surowca może powstawać kilka produktów (np. gluten 1 kg i wiadro 3 kg). */
export const rawMaterials = sqliteTable("rawMaterials", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  stockKg: real("stockKg"),
  stockUpdatedAt: ts("stockUpdatedAt"),
  stockUpdatedBy: text("stockUpdatedBy"),
  /** Dostępność od zakupów: id statusu z listy (np. „W dostawie”), komentarz i przewidywana data dostawy. */
  supplyStatus: text("supplyStatus"),
  supplyNote: text("supplyNote"),
  supplyEta: text("supplyEta"),
  supplyUpdatedAt: ts("supplyUpdatedAt"),
  supplyUpdatedBy: text("supplyUpdatedBy"),
  /** Nazwa towaru w Subiekcie GT, z którą sparowano surowiec (import stanów z listy Subiekta). */
  subiektName: text("subiektName"),
  notes: text("notes"),
  createdAt: ts("createdAt").$defaultFn(() => new Date()),
  updatedAt: ts("updatedAt")
    .$defaultFn(() => new Date())
    .$onUpdate(() => new Date()),
});

/** Produkt (Menedżer produktów). Waga sztuki w gramach; potrzeba surowca = waga × liczba sztuk. */
export const products = sqliteTable("products", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  ean: text("ean").notNull(),
  namePl: text("namePl").notNull(),
  nameDe: text("nameDe"),
  qtyPerSet: integer("qtyPerSet").notNull().default(1),
  unitWeightG: real("unitWeightG"),
  vatRate: integer("vatRate").notNull().default(7),
  channelFba: integer("channelFba", { mode: "boolean" }).notNull().default(false),
  channelFbm: integer("channelFbm", { mode: "boolean" }).notNull().default(true),
  cartonQty: integer("cartonQty"),
  cartonsPerPallet: integer("cartonsPerPallet"),
  rawMaterialId: integer("rawMaterialId"),
  status: text("status", { enum: ["active", "archived"] })
    .notNull()
    .default("active"),
  /** Wstrzymane zamawianie (np. brak dokumentów, nieopłacalny) – z powodem widocznym przy produkcie. */
  orderBlocked: integer("orderBlocked", { mode: "boolean" }).notNull().default(false),
  orderBlockReason: text("orderBlockReason"),
  notes: text("notes"),
  source: text("source"),
  /** SKU na Amazonie, jeśli inne niż „EAN-FBA” (zapamiętywane przy parowaniu etykiet). */
  fbaSku: text("fbaSku"),
  createdAt: ts("createdAt").$defaultFn(() => new Date()),
  updatedAt: ts("updatedAt")
    .$defaultFn(() => new Date())
    .$onUpdate(() => new Date()),
});

/** Historia zmian produktów i surowców (kto, co, kiedy). */
export const productChanges = sqliteTable("productChanges", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  entity: text("entity", { enum: ["product", "raw"] }).notNull(),
  entityId: integer("entityId").notNull(),
  field: text("field").notNull(),
  oldValue: text("oldValue"),
  newValue: text("newValue"),
  who: text("who"),
  at: ts("at").$defaultFn(() => new Date()),
});

/** Sprzedaż miesięczna produktu (raporty Sellasist / stara strona) – do trendów i sezonowości. */
export const salesMonthly = sqliteTable(
  "salesMonthly",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    ean: text("ean").notNull(),
    month: text("month").notNull(),
    fba: integer("fba").notNull().default(0),
    fbm: integer("fbm").notNull().default(0),
    source: text("source"),
  },
  table => [uniqueIndex("salesMonthly_ean_month").on(table.ean, table.month)]
);

/** Proste ustawienia aplikacji (klucz → wartość). */
export const appSettings = sqliteTable("appSettings", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  updatedAt: ts("updatedAt")
    .$defaultFn(() => new Date())
    .$onUpdate(() => new Date()),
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
export type ProductRow = typeof products.$inferSelect;
export type InsertProductRow = typeof products.$inferInsert;
export type RawMaterialRow = typeof rawMaterials.$inferSelect;
export type InsertRawMaterialRow = typeof rawMaterials.$inferInsert;

/* ---------- Zamówienia (biuro → produkcja → magazyn) ---------- */
export const ORDER_STAGES = [
  "do_produkcji",
  "w_produkcji",
  "wyprodukowane",
  "do_magazynu",
  "przyjete",
  "spakowane",
  "wyslane",
] as const;

/** Zamówienie = dokument z datą i własną listą pozycji. Szkic można zapisać niekompletny. */
export const orders = sqliteTable("orders", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  title: text("title").notNull(),
  status: text("status", { enum: ["szkic", "wyslane"] })
    .notNull()
    .default("szkic"),
  notes: text("notes"),
  /** Listy przewozowe (JSON: [{number, note, addedAt, by}]) – dodawane kiedy wygodnie, nie są wymagane. */
  waybills: text("waybills").notNull().default("[]"),
  createdBy: text("createdBy"),
  sentAt: ts("sentAt"),
  sentBy: text("sentBy"),
  /** Zakończone zamówienia trafiają do archiwum (znikają z listy, można je przywrócić). */
  archivedAt: ts("archivedAt"),
  createdAt: ts("createdAt").$defaultFn(() => new Date()),
  updatedAt: ts("updatedAt")
    .$defaultFn(() => new Date())
    .$onUpdate(() => new Date()),
});

/** Pozycja zamówienia: całe zapotrzebowanie na Amazon, rozdzielone na FBA i FBM. Nigdy nie dzieli się sama. */
export const orderLines = sqliteTable("orderLines", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  orderId: integer("orderId").notNull(),
  productId: integer("productId").notNull(),
  position: integer("position").notNull().default(0),
  qtyFba: integer("qtyFba").notNull().default(0),
  qtyFbm: integer("qtyFbm").notNull().default(0),
  priority: integer("priority", { mode: "boolean" }).notNull().default(false),
  stage: text("stage", { enum: ORDER_STAGES }).notNull().default("do_produkcji"),
  plannedDate: text("plannedDate"),
  producedQty: integer("producedQty").notNull().default(0),
  producedBy: text("producedBy"),
  receivedBy: text("receivedBy"),
  packedBy: text("packedBy"),
  shippedBy: text("shippedBy"),
  /** MM – przesunięcie magazynowe zrobione (tylko pozycje z ilością na FBA). */
  mmDone: integer("mmDone", { mode: "boolean" }).notNull().default(false),
  mmBy: text("mmBy"),
  mmAt: ts("mmAt"),
  /** Brak zgłoszony przez produkcję (np. surowiec zepsuty) – biuro decyduje, co dalej. */
  problemReason: text("problemReason"),
  problemQty: integer("problemQty"),
  problemNote: text("problemNote"),
  problemBy: text("problemBy"),
  problemAt: ts("problemAt"),
  notes: text("notes"),
  createdAt: ts("createdAt").$defaultFn(() => new Date()),
  updatedAt: ts("updatedAt")
    .$defaultFn(() => new Date())
    .$onUpdate(() => new Date()),
});

/** Historia zamówienia: wykonania produkcji (partie), zmiany etapów, MM, listy przewozowe. */
export const orderEvents = sqliteTable("orderEvents", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  orderId: integer("orderId").notNull(),
  lineId: integer("lineId"),
  kind: text("kind").notNull(),
  qty: integer("qty"),
  who: text("who"),
  role: text("role"),
  note: text("note"),
  at: ts("at").$defaultFn(() => new Date()),
});
export type OrderRow = typeof orders.$inferSelect;
export type OrderLineRow = typeof orderLines.$inferSelect;

/** Notatki do zamówienia (czat): pisane ręcznie oraz automatyczne – z produkcji, zgłoszone braki, korekty. Widoczne dla wszystkich. */
export const orderNotes = sqliteTable("orderNotes", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  orderId: integer("orderId").notNull(),
  lineId: integer("lineId"),
  kind: text("kind").notNull().default("notatka"),
  text: text("text").notNull(),
  who: text("who"),
  role: text("role"),
  editedAt: ts("editedAt"),
  at: ts("at").$defaultFn(() => new Date()),
});

/** Notatki do wysyłki FBA – jak w zamówieniach (rozmowa biura z magazynem), opcjonalnie przy produkcie. */
export const shipmentNotes = sqliteTable("shipmentNotes", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  shipmentId: integer("shipmentId").notNull(),
  itemId: integer("itemId"),
  text: text("text").notNull(),
  who: text("who"),
  role: text("role"),
  editedAt: ts("editedAt"),
  at: ts("at").$defaultFn(() => new Date()),
});

/** Przypomnienia przy produkcie (np. „sprawdzić za miesiąc, czy znowu się opłaca”). */
export const productReminders = sqliteTable("productReminders", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  productId: integer("productId").notNull(),
  dueDate: text("dueDate").notNull(),
  note: text("note"),
  createdBy: text("createdBy"),
  notifiedAt: ts("notifiedAt"),
  /** Kiedy przypomnienie poszło na Slacka (#powiadomienia-sprzedazowe). */
  slackSentAt: ts("slackSentAt"),
  doneAt: ts("doneAt"),
  createdAt: ts("createdAt").$defaultFn(() => new Date()),
});

/** Prywatne zadania („Do zrobienia”) – przypisane do imienia, później do konta. */
export const todos = sqliteTable("todos", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  owner: text("owner").notNull(),
  text: text("text").notNull(),
  dueDate: text("dueDate"),
  doneAt: ts("doneAt"),
  createdAt: ts("createdAt").$defaultFn(() => new Date()),
});

/** Zgłoszenia błędów na stronie (wysyłka na Slacka – później, przez webhook). */
export const bugReports = sqliteTable("bugReports", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  text: text("text").notNull(),
  page: text("page"),
  who: text("who"),
  role: text("role"),
  status: text("status", { enum: ["nowe", "zrobione"] })
    .notNull()
    .default("nowe"),
  /** Kiedy zgłoszenie poszło na Slacka (#strona_poprawki). */
  slackSentAt: ts("slackSentAt"),
  createdAt: ts("createdAt").$defaultFn(() => new Date()),
});

/** Wysyłka FBA: jeden wyjazd (dzień) z listą produktów – jak zamówienie. */
export const shipments = sqliteTable("shipments", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  title: text("title").notNull(),
  departureDate: text("departureDate").notNull(),
  notes: text("notes"),
  createdBy: text("createdBy"),
  shippedAt: ts("shippedAt"),
  shippedBy: text("shippedBy"),
  /** receivedAt/By – nieużywane (był krok „Towar przyjęty”); packedAt/By – cała wysyłka spakowana. */
  receivedAt: ts("receivedAt"),
  receivedBy: text("receivedBy"),
  packedAt: ts("packedAt"),
  packedBy: text("packedBy"),
  createdAt: ts("createdAt").$defaultFn(() => new Date()),
  updatedAt: ts("updatedAt")
    .$defaultFn(() => new Date())
    .$onUpdate(() => new Date()),
});

/** Produkt w wysyłce: kartony, etykieta FBA i DHL (PDF), MM i spakowane kartony. */
export const shipmentItems = sqliteTable("shipmentItems", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  shipmentId: integer("shipmentId").notNull(),
  productId: integer("productId").notNull(),
  position: integer("position").notNull().default(0),
  cartons: integer("cartons").notNull().default(0),
  qtyPerCarton: integer("qtyPerCarton"),
  totalQty: integer("totalQty").notNull().default(0),
  fbaFile: text("fbaFile"),
  fbaFileName: text("fbaFileName"),
  fbaId: text("fbaId"),
  destinationCode: text("destinationCode"),
  dhlFile: text("dhlFile"),
  dhlFileName: text("dhlFileName"),
  mmDone: integer("mmDone", { mode: "boolean" }).notNull().default(false),
  mmBy: text("mmBy"),
  mmAt: ts("mmAt"),
  packedCartons: integer("packedCartons").notNull().default(0),
  packedBy: text("packedBy"),
  packedAt: ts("packedAt"),
  problemNote: text("problemNote"),
  notes: text("notes"),
  notesBy: text("notesBy"),
  notesAt: ts("notesAt"),
  /** Etykiety (FBA/DHL) wydrukowane – kto i kiedy zaznaczył. */
  labelsPrintedAt: ts("labelsPrintedAt"),
  labelsPrintedBy: text("labelsPrintedBy"),
  fbaPrintedAt: ts("fbaPrintedAt"),
  fbaPrintedBy: text("fbaPrintedBy"),
  /** Pilne – pakować w pierwszej kolejności. */
  urgent: integer("urgent", { mode: "boolean" }).notNull().default(false),
  createdAt: ts("createdAt").$defaultFn(() => new Date()),
});

/** Czas pakowania: od „Start” do „Stop” (albo do spakowania wszystkich kartonów) – do statystyk i średnich. */
export const packSessions = sqliteTable("packSessions", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  shipmentId: integer("shipmentId").notNull(),
  itemId: integer("itemId").notNull(),
  productId: integer("productId").notNull(),
  who: text("who").notNull(),
  startedAt: ts("startedAt").notNull(),
  endedAt: ts("endedAt"),
  packedAtStart: integer("packedAtStart").notNull().default(0),
  cartons: integer("cartons"),
  seconds: integer("seconds"),
});

/** Historia wysyłki (kto co zrobił) – także do licznika spakowanych kartonów. */
export const shipmentEvents = sqliteTable("shipmentEvents", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  shipmentId: integer("shipmentId").notNull(),
  itemId: integer("itemId"),
  kind: text("kind").notNull(),
  cartons: integer("cartons"),
  who: text("who"),
  role: text("role"),
  note: text("note"),
  at: ts("at").$defaultFn(() => new Date()),
});
export type ShipmentRow = typeof shipments.$inferSelect;
export type ShipmentItemRow = typeof shipmentItems.$inferSelect;

/**
 * Terminy ważności: partia = EAN + data ważności (+ ilość i uwagi, nieobowiązkowe).
 * Produkt nie musi być w Menedżerze (nowy produkt, zmieniony EAN) – wtedy nazwa zapisuje się przy partii.
 */
export const batches = sqliteTable(
  "batches",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    ean: text("ean").notNull(),
    /** Nazwa, gdy produktu nie ma w Menedżerze (inaczej nazwa jest brana z Menedżera po EAN). */
    name: text("name"),
    /** Termin ważności, RRRR-MM-DD. */
    expDate: text("expDate").notNull(),
    /** Ilość szt. – nieobowiązkowa (ważna głównie, gdy produkt ma kilka terminów). */
    qty: integer("qty"),
    /** Krótka uwaga, np. „promka do 31.12 – potem RW”. */
    note: text("note"),
    /** Skąd partia: panel albo arkusz Google. */
    source: text("source").notNull().default("panel"),
    /** Ostatnia kontrola (kto i kiedy potwierdził). */
    checkedAt: ts("checkedAt"),
    checkedBy: text("checkedBy"),
    createdBy: text("createdBy"),
    createdAt: ts("createdAt").$defaultFn(() => new Date()),
    updatedAt: ts("updatedAt")
      .$defaultFn(() => new Date())
      .$onUpdate(() => new Date()),
  },
  t => [uniqueIndex("batches_ean_exp").on(t.ean, t.expDate)]
);
/** Historia partii: dodano / korekta / sprawdzono / zeszło / arkusz / uwaga. */
export const batchEvents = sqliteTable("batchEvents", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  batchId: integer("batchId").notNull(),
  ean: text("ean").notNull(),
  expDate: text("expDate").notNull(),
  kind: text("kind").notNull(),
  qtyBefore: integer("qtyBefore"),
  qtyAfter: integer("qtyAfter"),
  who: text("who"),
  role: text("role"),
  at: ts("at").$defaultFn(() => new Date()),
});
export type BatchRow = typeof batches.$inferSelect;

/** Kontrola terminów (np. „Kontrola – grudzień 2026”): lista partii do sprawdzenia, zakończona zostaje w historii. */
export const expiryChecks = sqliteTable("expiryChecks", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  /** Miesiąc kontroli, RRRR-MM. */
  month: text("month").notNull(),
  title: text("title").notNull(),
  status: text("status", { enum: ["w_toku", "zakonczona"] })
    .notNull()
    .default("w_toku"),
  createdBy: text("createdBy"),
  createdAt: ts("createdAt").$defaultFn(() => new Date()),
  finishedBy: text("finishedBy"),
  finishedAt: ts("finishedAt"),
  /** Podsumowanie zapisane przy zakończeniu (JSON). */
  summary: text("summary"),
});
/** Pozycja kontroli = partia w chwili utworzenia listy (+ partie dopisane w trakcie). */
export const expiryCheckItems = sqliteTable("expiryCheckItems", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  checkId: integer("checkId").notNull(),
  batchId: integer("batchId"),
  ean: text("ean").notNull(),
  name: text("name"),
  expDate: text("expDate").notNull(),
  qtyBefore: integer("qtyBefore"),
  /** Wynik: ok / korekta / zeszlo / nowa_data / dodano; pusty = jeszcze nie sprawdzone. */
  result: text("result"),
  qtyAfter: integer("qtyAfter"),
  newDate: text("newDate"),
  /** Uwaga partii z chwili sprawdzenia (żeby „Cofnij” przy „Zeszło” przywróciło ją razem z uwagą). */
  note: text("note"),
  who: text("who"),
  at: ts("at"),
  position: integer("position").notNull().default(0),
});
export type ExpiryCheckRow = typeof expiryChecks.$inferSelect;
export type ExpiryCheckItemRow = typeof expiryCheckItems.$inferSelect;

/** Dziennik błędów (Ustawienia → System): błędy serwera i strony; ten sam błąd tego samego dnia zwiększa licznik. */
export const errorLog = sqliteTable(
  "errorLog",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    /** serwer / strona / zadanie (automaty w tle). */
    source: text("source").notNull(),
    message: text("message").notNull(),
    detail: text("detail"),
    page: text("page"),
    who: text("who"),
    role: text("role"),
    /** Klucz do łączenia powtórzeń: źródło + treść + dzień. */
    dedupeKey: text("dedupeKey").notNull(),
    count: integer("count").notNull().default(1),
    firstAt: ts("firstAt").$defaultFn(() => new Date()),
    lastAt: ts("lastAt").$defaultFn(() => new Date()),
  },
  t => [uniqueIndex("errorLog_dedupe").on(t.dedupeKey)]
);

/* ---------- Centrum wiadomości (Amazon, eBay…) ---------- */
export const MSG_CHANNELS = [
  "amazon",
  "ebay",
  "allegro",
  "inpost",
  "temu",
  "erli",
  "inne",
] as const;
/** Rynek rozmowy: Niemcy albo Polska (pole marketplace). */
export const MSG_MARKETS = ["DE", "PL"] as const;
export const MSG_STATUSES = ["nowa", "w_toku", "odpowiedziana", "zamknieta"] as const;
/** Rozmowa z kupującym. externalId – identyfikator z Amazona/eBaya (przy pobieraniu przez API), żeby nie dublować. */
export const msgThreads = sqliteTable(
  "msgThreads",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    // Platforma: wbudowana (MSG_CHANNELS) albo dodana w panelu (Wiadomości → Dodaj platformę).
    channel: text("channel").notNull(),
    marketplace: text("marketplace"),
    externalId: text("externalId"),
    buyerName: text("buyerName"),
    buyerId: text("buyerId"),
    orderNumber: text("orderNumber"),
    subject: text("subject"),
    product: text("product"),
    status: text("status", { enum: MSG_STATUSES }).notNull().default("nowa"),
    assignedTo: text("assignedTo"),
    unread: integer("unread", { mode: "boolean" }).notNull().default(true),
    lastMessageAt: ts("lastMessageAt").$defaultFn(() => new Date()),
    createdBy: text("createdBy"),
    createdAt: ts("createdAt").$defaultFn(() => new Date()),
  },
  t => [uniqueIndex("msgThreads_ext").on(t.channel, t.externalId)]
);
/** Pojedyncza wiadomość: przychodząca (od kupującego) albo nasza odpowiedź. Odpowiedź: do_wyslania → wyslana (albo blad). */
export const msgMessages = sqliteTable("msgMessages", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  threadId: integer("threadId").notNull(),
  direction: text("direction", { enum: ["in", "out", "note"] }).notNull(),
  body: text("body").notNull(),
  author: text("author"),
  externalId: text("externalId"),
  sendStatus: text("sendStatus", { enum: ["do_wyslania", "wyslana", "blad"] }),
  sendError: text("sendError"),
  sentBy: text("sentBy"),
  sentAt: ts("sentAt"),
  at: ts("at").$defaultFn(() => new Date()),
});
/** Gotowe odpowiedzi; w treści {imie}, {zamowienie}, {produkt}. */
export const msgTemplates = sqliteTable("msgTemplates", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  title: text("title").notNull(),
  body: text("body").notNull(),
  lang: text("lang").notNull().default("de"),
  position: integer("position").notNull().default(0),
  createdAt: ts("createdAt").$defaultFn(() => new Date()),
});
export type MsgThreadRow = typeof msgThreads.$inferSelect;
export type MsgMessageRow = typeof msgMessages.$inferSelect;
