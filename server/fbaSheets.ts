import { SignJWT, importPKCS8 } from "jose";
import type { FbaBundle, FbaCatalogProduct, FbaOrder, FbaProduct, FbaSheetsConfig } from "../drizzle/schema";

export const FBA_SHEET_TABS = {
  products: "FBA_Produkty",
  bundles: "FBA_Zestawy",
  orders: "FBA_Zamówienia_DE",
} as const;
export const FBA_CATALOG_TABS = { single: "FBA_Katalog_Pojedyncze", bundle: "FBA_Katalog_Zestawy" } as const;
export const FBA_CATALOG_STATUSES = ["Aktywny", "Zarchiwizowany"] as const;
export type FbaCatalogCategory = keyof typeof FBA_CATALOG_TABS;

type FbaEntity = keyof typeof FBA_SHEET_TABS;
type FbaSheetRecord = FbaProduct | FbaBundle | FbaOrder;
type FbaGoogleConfig = Pick<FbaSheetsConfig, "spreadsheetId" | "singlesTabName" | "bundlesTabName" | "credentialType" | "credentialJson"> & { autocompleteTabName?: string };

const HEADERS: Record<FbaEntity, string[]> = {
  products: ["ID", "Nazwa produktu (PL)", "Kod EAN / SKU", "Ilość w kartonie jednostkowym"],
  bundles: ["ID", "Nazwa zestawu (PL/DE)", "SKU zestawu", "Ilość w kartonie jednostkowym"],
  orders: ["ID", "Status", "Uwagi / informacje z magazynu", "Kod EAN / SKU", "Nazwa PL", "Gramatura / opakowanie", "Zamawiana ilość (szt.)", "Pełna nazwa produktu DE (Amazon Title)", "Nazwa DE (autouzupełniona)", "Ilość w kartonie"],
};
const CATALOG_HEADERS = ["ID", "Nazwa PL", "Nazwa DE", "Kod EAN / SKU", "Ilość w kartonie", "Status"];
export const FBA_ORDER_STATUSES = ["Dostępny", "Trzeba zamówić", "Niedostępne u dostawcy"];

function recordValues(entity: FbaEntity, record: FbaSheetRecord) {
  if (entity === "products") {
    const product = record as FbaProduct;
    return [[product.id, product.name ?? "", product.sku, product.cartonQuantity ?? ""]];
  }
  if (entity === "bundles") {
    const bundle = record as FbaBundle;
    return [[bundle.id, bundle.name ?? "", bundle.bundleSku, bundle.cartonQuantity ?? ""]];
  }
  const order = record as FbaOrder;
  return [[order.id, order.status, order.warehouseNotes ?? "", order.productSku, order.productName ?? "", order.packagingWeight ?? "", order.quantity, order.amazonTitleDe ?? "", order.productNameDe ?? "", order.cartonQuantity ?? ""]];
}

async function serviceAccountToken(config: FbaGoogleConfig) {
  const credentials = JSON.parse(config.credentialJson) as { client_email: string; private_key: string; token_uri?: string };
  if (!credentials.client_email || !credentials.private_key) throw new Error("Nieprawidłowe dane konta serwisowego Google Sheets.");
  const key = await importPKCS8(credentials.private_key.replace(/\\n/g, "\n"), "RS256");
  const now = Math.floor(Date.now() / 1000);
  const assertion = await new SignJWT({ scope: "https://www.googleapis.com/auth/spreadsheets" })
    .setProtectedHeader({ alg: "RS256", typ: "JWT" })
    .setIssuer(credentials.client_email)
    .setAudience(credentials.token_uri ?? "https://oauth2.googleapis.com/token")
    .setIssuedAt(now)
    .setExpirationTime(now + 3600)
    .sign(key);
  const response = await fetch(credentials.token_uri ?? "https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }),
  });
  const body = await response.json() as { access_token?: string; error_description?: string };
  if (!response.ok || !body.access_token) throw new Error(body.error_description ?? "Nie udało się uwierzytelnić połączenia z Google Sheets.");
  return body.access_token;
}

async function request(config: FbaGoogleConfig, path: string, init?: RequestInit) {
  const auth = config.credentialType === "apiKey" ? `key=${encodeURIComponent(config.credentialJson)}` : `access_token=${encodeURIComponent(await serviceAccountToken(config))}`;
  const response = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${config.spreadsheetId}${path}${path.includes("?") ? "&" : "?"}${auth}`, {
    ...init,
    headers: { "content-type": "application/json", ...(init?.headers ?? {}) },
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error?.message ?? "Google Sheets odrzucił żądanie synchronizacji FBA.");
  return body;
}

export async function testFbaSheetsConnection(config: FbaGoogleConfig) {
  const body = await request(config, "?fields=spreadsheetId,sheets.properties.title");
  return {
    spreadsheetId: body.spreadsheetId as string | undefined,
    tabs: ((body.sheets ?? []) as Array<{ properties?: { title?: string } }>).map(sheet => sheet.properties?.title).filter((title): title is string => Boolean(title)),
  };
}

async function ensureTab(config: FbaGoogleConfig, entity: FbaEntity) {
  const title = FBA_SHEET_TABS[entity];
  const metadata = await request(config, "?fields=sheets.properties");
  const existing = (metadata.sheets ?? []).find((sheet: { properties?: { title?: string } }) => sheet.properties?.title === title);
  if (existing) {
    if (entity === "orders" && typeof existing.properties?.sheetId === "number") await ensureOrderStatusValidation(config, existing.properties.sheetId);
    return;
  }
  if (config.credentialType === "apiKey") throw new Error("Klucz API nie może tworzyć zakładek ani zapisywać modułu FBA. Użyj konta serwisowego JSON.");
  const created = await request(config, ":batchUpdate", { method: "POST", body: JSON.stringify({ requests: [{ addSheet: { properties: { title } } }] }) });
  const range = `${encodeURIComponent(title)}!A1:${String.fromCharCode(64 + HEADERS[entity].length)}1`;
  await request(config, `/values/${range}?valueInputOption=RAW`, { method: "PUT", body: JSON.stringify({ values: [HEADERS[entity]] }) });
  const sheetId = created.replies?.[0]?.addSheet?.properties?.sheetId;
  if (entity === "orders" && typeof sheetId === "number") await ensureOrderStatusValidation(config, sheetId);
}

async function ensureOrderStatusValidation(config: FbaGoogleConfig, sheetId: number) {
  await request(config, ":batchUpdate", {
    method: "POST",
    body: JSON.stringify({
      requests: [{
        setDataValidation: {
          range: { sheetId, startRowIndex: 1, startColumnIndex: 1, endColumnIndex: 2 },
          rule: { condition: { type: "ONE_OF_LIST", values: FBA_ORDER_STATUSES.map(userEnteredValue => ({ userEnteredValue })) }, strict: true, showCustomUi: true },
        },
      }],
    }),
  });
}

export async function syncFbaRecord(config: FbaGoogleConfig, entity: FbaEntity, record: FbaSheetRecord) {
  if (config.credentialType === "apiKey") throw new Error("Klucz API obsługuje tylko odczyt. Dwukierunkowa synchronizacja FBA wymaga konta serwisowego JSON.");
  await ensureTab(config, entity);
  const tab = FBA_SHEET_TABS[entity];
  const values = recordValues(entity, record);
  const sheetRow = record.sheetRow;
  if (sheetRow) {
    const range = `${encodeURIComponent(tab)}!A${sheetRow}:${String.fromCharCode(64 + HEADERS[entity].length)}${sheetRow}`;
    return request(config, `/values/${range}?valueInputOption=USER_ENTERED`, { method: "PUT", body: JSON.stringify({ values }) });
  }
  const range = `${encodeURIComponent(tab)}!A:${String.fromCharCode(64 + HEADERS[entity].length)}`;
  return request(config, `/values/${range}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`, { method: "POST", body: JSON.stringify({ values }) });
}

export function extractFbaSheetRow(updatedRange?: string) {
  const match = updatedRange?.match(/![A-Z]+(\d+):/);
  return match ? Number(match[1]) : undefined;
}

export type FbaImportedRow = { id?: number; sheetRow: number; values: Record<string, string | number | null | undefined> };

export async function readFbaSheetRows(config: FbaGoogleConfig, entity: FbaEntity): Promise<FbaImportedRow[]> {
  const tab = FBA_SHEET_TABS[entity];
  const columnEnd = String.fromCharCode(64 + HEADERS[entity].length);
  const body = await request(config, `/values/${encodeURIComponent(tab)}!A:${columnEnd}`);
  const rows = (body.values ?? []) as unknown[][];
  if (rows.length < 2) return [];
  return rows.slice(1).map((row, index) => {
    const cells = row.map(cell => cell == null ? "" : String(cell));
    const identifier = Number(cells[0]);
    const values = entity === "products"
      ? { name: cells[1] || null, sku: cells[2] || null, cartonQuantity: Number(cells[3]) || null }
      : entity === "bundles"
        ? { name: cells[1] || null, bundleSku: cells[2] || null, cartonQuantity: Number(cells[3]) || null }
        : { status: cells[1] || "Dostępny", warehouseNotes: cells[2] || null, productSku: cells[3] || null, productName: cells[4] || null, packagingWeight: cells[5] || null, quantity: Number(cells[6]), amazonTitleDe: cells[7] || null, productNameDe: cells[8] || null, cartonQuantity: Number(cells[9]) || null };
    return { id: Number.isInteger(identifier) && identifier > 0 ? identifier : undefined, sheetRow: index + 2, values };
  }).filter(row => entity === "orders" ? typeof row.values.productSku === "string" && row.values.productSku.length > 0 : true);
}

type CatalogColumns = { id: number; namePl: number; nameDe: number; eanSku: number; cartonQuantity: number; status: number; width: number };

function sheetColumn(index: number) {
  let value = index;
  let label = "";
  while (value > 0) {
    const remainder = (value - 1) % 26;
    label = String.fromCharCode(65 + remainder) + label;
    value = Math.floor((value - 1) / 26);
  }
  return label || "A";
}

async function catalogColumns(config: FbaGoogleConfig, tab: string): Promise<CatalogColumns> {
  const body = await request(config, `/values/${encodeURIComponent(tab)}!1:1`);
  const headers = ((body.values?.[0] ?? []) as unknown[]).map(cell => String(cell ?? "").trim().toLocaleLowerCase("pl-PL"));
  const locate = (match: (header: string) => boolean, fallback: number) => {
    const found = headers.findIndex(match);
    return found >= 0 ? found : fallback;
  };
  const namePl = locate(header => header.includes("nazwa") && header.includes("pl"), 0);
  const nameDe = headers.findIndex(header => header.includes("nazwa") && header.includes("de"));
  const eanSku = locate(header => header.includes("ean") || header.includes("sku"), Math.max(1, namePl + 1));
  const cartonQuantity = locate(header => header.includes("karton"), Math.max(eanSku + 1, 2));
  const status = headers.findIndex(header => header.includes("status"));
  const id = headers.findIndex(header => header === "id" || header.includes("identyfikator"));
  return { id, namePl, nameDe, eanSku, cartonQuantity, status, width: Math.max(headers.length, namePl + 1, eanSku + 1, cartonQuantity + 1, nameDe + 1, status + 1, id + 1) };
}

function catalogValues(record: FbaCatalogProduct, columns: CatalogColumns) {
  const values: Array<string | number> = Array.from({ length: columns.width }, () => "");
  if (columns.id >= 0) values[columns.id] = record.id;
  values[columns.namePl] = record.namePl;
  if (columns.nameDe >= 0) values[columns.nameDe] = record.nameDe ?? "";
  values[columns.eanSku] = record.eanSku;
  values[columns.cartonQuantity] = record.cartonQuantity ?? "";
  if (columns.status >= 0) values[columns.status] = record.status === "archived" ? "Zarchiwizowany" : "Aktywny";
  return [values];
}

function catalogTabName(config: FbaGoogleConfig, category: FbaCatalogCategory) {
  return category === "single" ? config.singlesTabName : config.bundlesTabName;
}

async function ensureCatalogTab(config: FbaGoogleConfig, category: FbaCatalogCategory) {
  const title = catalogTabName(config, category);
  const metadata = await request(config, "?fields=sheets.properties");
  const existing = (metadata.sheets ?? []).find((sheet: { properties?: { title?: string; sheetId?: number } }) => sheet.properties?.title === title);
  if (existing && typeof existing.properties?.sheetId === "number") {
    await ensureCatalogStatusValidation(config, existing.properties.sheetId);
    return;
  }
  if (config.credentialType === "apiKey") throw new Error("Klucz API nie może tworzyć zakładek katalogu ani zapisywać zmian. Użyj konta serwisowego JSON.");
  const created = await request(config, ":batchUpdate", { method: "POST", body: JSON.stringify({ requests: [{ addSheet: { properties: { title } } }] }) });
  await request(config, `/values/${encodeURIComponent(title)}!A1:F1?valueInputOption=RAW`, { method: "PUT", body: JSON.stringify({ values: [CATALOG_HEADERS] }) });
  const sheetId = created.replies?.[0]?.addSheet?.properties?.sheetId;
  if (typeof sheetId === "number") await ensureCatalogStatusValidation(config, sheetId);
}

async function ensureCatalogStatusValidation(config: FbaGoogleConfig, sheetId: number) {
  await request(config, ":batchUpdate", { method: "POST", body: JSON.stringify({ requests: [{ setDataValidation: { range: { sheetId, startRowIndex: 1, startColumnIndex: 5, endColumnIndex: 6 }, rule: { condition: { type: "ONE_OF_LIST", values: FBA_CATALOG_STATUSES.map(userEnteredValue => ({ userEnteredValue })) }, strict: true, showCustomUi: true } } }] }) });
}

export async function syncFbaCatalogRecord(config: FbaGoogleConfig, record: FbaCatalogProduct) {
  if (config.credentialType === "apiKey") throw new Error("Klucz API obsługuje wyłącznie odczyt. Zapis katalogu wymaga konta serwisowego JSON.");
  const category = record.category as FbaCatalogCategory;
  await ensureCatalogTab(config, category);
  const tab = catalogTabName(config, category);
  const columns = await catalogColumns(config, tab);
  const values = catalogValues(record, columns);
  const end = sheetColumn(columns.width);
  if (record.sheetRow) return request(config, `/values/${encodeURIComponent(tab)}!A${record.sheetRow}:${end}${record.sheetRow}?valueInputOption=USER_ENTERED`, { method: "PUT", body: JSON.stringify({ values }) });
  return request(config, `/values/${encodeURIComponent(tab)}!A:${end}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`, { method: "POST", body: JSON.stringify({ values }) });
}

export type FbaAutocompleteSheetRow = { sheetRow: number; values: { eanSku: string; namePl: string; packagingWeight: string | null; nameDe: string | null } };

export async function readFbaAutocompleteRows(config: FbaGoogleConfig): Promise<FbaAutocompleteSheetRow[]> {
  const tab = config.autocompleteTabName || "Katalog_Pojedyńcze";
  const body = await request(config, `/values/${encodeURIComponent(tab)}!A:Z`);
  const rows = (body.values ?? []) as unknown[][];
  if (rows.length < 2) return [];
  const headers = rows[0].map(cell => String(cell ?? "").trim().toLocaleLowerCase("pl-PL"));
  const locate = (match: (header: string) => boolean, fallback: number) => { const index = headers.findIndex(match); return index >= 0 ? index : fallback; };
  const eanColumn = locate(header => header.includes("ean") || header.includes("sku"), 0);
  const namePlColumn = locate(header => header.includes("nazwa") && header.includes("pl"), 1);
  const weightColumn = locate(header => header.includes("waga") || header.includes("gramatura") || header.includes("opakowanie"), 2);
  const nameDeColumn = locate(header => header.includes("nazwa") && header.includes("de"), 3);
  return rows.slice(1).map((row, index) => {
    const cells = row.map(cell => cell == null ? "" : String(cell).trim());
    return { sheetRow: index + 2, values: { eanSku: cells[eanColumn] ?? "", namePl: cells[namePlColumn] ?? "", packagingWeight: cells[weightColumn] || null, nameDe: cells[nameDeColumn] || null } };
  }).filter(row => Boolean(row.values.eanSku || row.values.namePl));
}

export type FbaCatalogSheetRow = { id?: number; sheetRow: number; values: { namePl: string; nameDe: string | null; eanSku: string; cartonQuantity: number | null; status: "active" | "archived" } };

export async function readFbaCatalogRows(config: FbaGoogleConfig, category: FbaCatalogCategory): Promise<FbaCatalogSheetRow[]> {
  const body = await request(config, `/values/${encodeURIComponent(catalogTabName(config, category))}!A:F`);
  const rows = (body.values ?? []) as unknown[][];
  if (rows.length < 2) return [];
  const headers = rows[0].map(cell => String(cell ?? "").trim().toLocaleLowerCase("pl-PL"));
  const column = (match: (header: string) => boolean, fallback: number) => {
    const index = headers.findIndex(match);
    return index >= 0 ? index : fallback;
  };
  const idColumn = headers.findIndex(header => header === "id" || header.includes("identyfikator"));
  const namePlColumn = column(header => header.includes("nazwa") && header.includes("pl"), 0);
  const nameDeColumn = headers.findIndex(header => header.includes("nazwa") && header.includes("de"));
  const codeColumn = column(header => header.includes("ean") || header.includes("sku"), 1);
  const cartonColumn = column(header => header.includes("karton"), 2);
  const statusColumn = headers.findIndex(header => header.includes("status"));
  return rows.slice(1).map((row, index) => {
    const cells = row.map(cell => cell == null ? "" : String(cell).trim());
    const id = Number(idColumn >= 0 ? cells[idColumn] : "");
    const statusValue = statusColumn >= 0 ? cells[statusColumn] : "Aktywny";
    const status: "active" | "archived" = statusValue.toLocaleLowerCase("pl-PL") === "zarchiwizowany" ? "archived" : "active";
    return { id: Number.isInteger(id) && id > 0 ? id : undefined, sheetRow: index + 2, values: { namePl: cells[namePlColumn] ?? "", nameDe: nameDeColumn >= 0 ? cells[nameDeColumn] || null : null, eanSku: cells[codeColumn] ?? "", cartonQuantity: Number(cells[cartonColumn]) || null, status } };
  }).filter(row => Boolean(row.values.namePl && row.values.eanSku));
}
