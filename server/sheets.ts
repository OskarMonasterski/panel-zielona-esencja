import { SignJWT, importPKCS8 } from "jose";
import type { SheetsConfig, Ticket } from "../drizzle/schema";

const SHEETS_SCOPE = "https://www.googleapis.com/auth/spreadsheets";
const MONTH_NAMES = [
  "Styczeń",
  "Luty",
  "Marzec",
  "Kwiecień",
  "Maj",
  "Czerwiec",
  "Lipiec",
  "Sierpień",
  "Wrzesień",
  "Październik",
  "Listopad",
  "Grudzień",
];
const HEADERS = [
  "ID",
  "Data zgłoszenia",
  "Numer zamówienia",
  "Numer reklamacji",
  "Kwota",
  "Waluta",
  "Typ sprawy",
  "Przyczyna",
  "Kanał sprzedaży",
  "RW",
  "Status",
  "Produkt",
  "Notes",
  "Utworzono",
  "Zaktualizowano",
];

export type ImportedSheetTicket = {
  externalId?: number;
  sheetRow: number;
  sheetTab: string;
  data: Partial<Ticket>;
};

export function getSheetTabName(ticketDate?: string | null) {
  if (!ticketDate) return "Bez daty";
  const date = new Date(`${ticketDate}T12:00:00`);
  if (Number.isNaN(date.getTime())) return "Bez daty";
  return `${MONTH_NAMES[date.getMonth()]} ${date.getFullYear()}`;
}

function text(value: unknown) {
  return value == null ? "" : String(value);
}

function ticketValues(ticket: Ticket) {
  return [
    [
      ticket.id,
      ticket.ticketDate ?? "",
      ticket.orderNumber ?? "",
      ticket.claimNumber ?? "",
      ticket.amount ?? "",
      ticket.currency ?? "",
      ticket.caseType ?? "",
      ticket.reason ?? "",
      ticket.channel ?? "",
      ticket.rw ?? "",
      ticket.status ?? "",
      ticket.product ?? "",
      ticket.notes ?? "",
      ticket.createdAt.toISOString(),
      ticket.updatedAt.toISOString(),
    ],
  ];
}

async function serviceAccountToken(config: SheetsConfig) {
  const credentials = JSON.parse(config.credentialJson) as {
    client_email: string;
    private_key: string;
    token_uri?: string;
  };
  if (!credentials.client_email || !credentials.private_key)
    throw new Error("Nieprawidłowe dane konta serwisowego.");
  const key = await importPKCS8(credentials.private_key.replace(/\\n/g, "\n"), "RS256");
  const now = Math.floor(Date.now() / 1000);
  const assertion = await new SignJWT({ scope: SHEETS_SCOPE })
    .setProtectedHeader({ alg: "RS256", typ: "JWT" })
    .setIssuer(credentials.client_email)
    .setAudience(credentials.token_uri ?? "https://oauth2.googleapis.com/token")
    .setIssuedAt(now)
    .setExpirationTime(now + 3600)
    .sign(key);
  const response = await fetch(credentials.token_uri ?? "https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion,
    }),
  });
  const body = (await response.json()) as { access_token?: string; error_description?: string };
  if (!response.ok || !body.access_token)
    throw new Error(body.error_description ?? "Nie udało się uzyskać dostępu do Google Sheets.");
  return body.access_token;
}

async function authQuery(config: SheetsConfig) {
  return config.credentialType === "apiKey"
    ? `key=${encodeURIComponent(config.credentialJson)}`
    : `access_token=${encodeURIComponent(await serviceAccountToken(config))}`;
}

export async function sheetsRequest(config: SheetsConfig, path: string, init?: RequestInit) {
  const auth = await authQuery(config);
  const response = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${config.spreadsheetId}${path}${path.includes("?") ? "&" : "?"}${auth}`,
    {
      ...init,
      headers: { "content-type": "application/json", ...(init?.headers ?? {}) },
    }
  );
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error?.message ?? "Google Sheets odrzucił żądanie.");
  return body;
}

async function ensureSheetTab(config: SheetsConfig, sheetTab: string) {
  const metadata = await sheetsRequest(config, "?fields=sheets.properties");
  const exists = (metadata.sheets ?? []).some(
    (sheet: { properties?: { title?: string } }) => sheet.properties?.title === sheetTab
  );
  if (exists) return;
  if (config.credentialType === "apiKey")
    throw new Error(
      "Klucz API służy do odczytu. Do tworzenia zakładek użyj danych konta serwisowego JSON."
    );
  await sheetsRequest(config, ":batchUpdate", {
    method: "POST",
    body: JSON.stringify({ requests: [{ addSheet: { properties: { title: sheetTab } } }] }),
  });
  const range = `${encodeURIComponent(sheetTab)}!A1:O1`;
  await sheetsRequest(config, `/values/${range}?valueInputOption=RAW`, {
    method: "PUT",
    body: JSON.stringify({ values: [HEADERS] }),
  });
}

export async function appendTicketToSheet(config: SheetsConfig, ticket: Ticket) {
  if (config.credentialType === "apiKey")
    throw new Error(
      "Klucz API służy do odczytu. Do synchronizacji zmian użyj danych konta serwisowego JSON."
    );
  const sheetTab =
    ticket.sheetTab ||
    (ticket.recordType === "zwrot" ? "Zwroty" : getSheetTabName(ticket.ticketDate));
  await ensureSheetTab(config, sheetTab);
  const range = `${encodeURIComponent(sheetTab)}!A:O`;
  return sheetsRequest(
    config,
    `/values/${range}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`,
    { method: "POST", body: JSON.stringify({ values: ticketValues(ticket) }) }
  );
}

export async function updateTicketInSheet(config: SheetsConfig, ticket: Ticket) {
  if (config.credentialType === "apiKey")
    throw new Error(
      "Klucz API służy do odczytu. Do synchronizacji zmian użyj danych konta serwisowego JSON."
    );
  if (!ticket.sheetRow) return appendTicketToSheet(config, ticket);
  const sheetTab =
    ticket.sheetTab ||
    (ticket.recordType === "zwrot" ? "Zwroty" : getSheetTabName(ticket.ticketDate));
  await ensureSheetTab(config, sheetTab);
  const range = `${encodeURIComponent(sheetTab)}!A${ticket.sheetRow}:O${ticket.sheetRow}`;
  return sheetsRequest(config, `/values/${range}?valueInputOption=USER_ENTERED`, {
    method: "PUT",
    body: JSON.stringify({ values: ticketValues(ticket) }),
  });
}

export async function writeTechnicalIdToSheet(
  config: SheetsConfig,
  sheetTab: string,
  sheetRow: number,
  ticketId: number
) {
  if (config.credentialType === "apiKey") return;
  const range = `${encodeURIComponent(sheetTab)}!A${sheetRow}`;
  await sheetsRequest(config, `/values/${range}?valueInputOption=RAW`, {
    method: "PUT",
    body: JSON.stringify({ values: [[ticketId]] }),
  });
}

function isManagedTab(title: string, config: SheetsConfig) {
  return (
    title === "Zwroty" ||
    title === "Bez daty" ||
    new RegExp(`^(${MONTH_NAMES.join("|")}) \\d{4}$`).test(title) ||
    title === config.sheetName
  );
}

function valueOrNull(value: unknown) {
  const normalized = text(value).trim();
  return normalized || null;
}

function parseRows(values: unknown[][], sheetTab: string): ImportedSheetTicket[] {
  if (!values.length) return [];
  const header = values[0]?.map(text) ?? [];
  const isTargetFormat = header[0] === "ID";
  const hasOldHeader = !isTargetFormat && header[0]?.toLocaleLowerCase("pl-PL").includes("numer");
  const start = isTargetFormat || hasOldHeader ? 1 : 0;
  return values
    .slice(start)
    .map((row, index) => {
      const cells = row.map(text);
      const sheetRow = index + start + 1;
      if (isTargetFormat) {
        const id = Number(cells[0]);
        return {
          externalId: Number.isInteger(id) && id > 0 ? id : undefined,
          sheetRow,
          sheetTab,
          data: {
            recordType: sheetTab === "Zwroty" ? "zwrot" : "reklamacja",
            ticketDate: valueOrNull(cells[1]),
            orderNumber: valueOrNull(cells[2]),
            claimNumber: valueOrNull(cells[3]),
            amount: valueOrNull(cells[4])?.replace(",", ".") ?? null,
            currency: valueOrNull(cells[5]),
            caseType: valueOrNull(cells[6]),
            reason: valueOrNull(cells[7]),
            channel: valueOrNull(cells[8]),
            rw: valueOrNull(cells[9]),
            status: valueOrNull(cells[10]),
            product: valueOrNull(cells[11]),
            notes: valueOrNull(cells[12]),
            sheetTab,
            sheetRow,
            syncStatus: "zsynchronizowane",
            syncError: null,
          } as Partial<Ticket>,
        };
      }
      return {
        sheetRow,
        sheetTab,
        data: {
          recordType: sheetTab === "Zwroty" ? "zwrot" : "reklamacja",
          orderNumber: valueOrNull(cells[0]),
          caseType: valueOrNull(cells[1]),
          reason: valueOrNull(cells[2]),
          channel: valueOrNull(cells[3]),
          rw: valueOrNull(cells[4]),
          product: valueOrNull(cells[5]),
          notes: valueOrNull(cells[6]),
          sheetTab,
          sheetRow,
          syncStatus: "zsynchronizowane",
          syncError: null,
        } as Partial<Ticket>,
      };
    })
    .filter(row =>
      [
        row.data.ticketDate,
        row.data.orderNumber,
        row.data.claimNumber,
        row.data.amount,
        row.data.caseType,
        row.data.reason,
        row.data.channel,
        row.data.product,
        row.data.notes,
      ].some(value => value !== null && value !== "")
    );
}

export async function readTicketsFromSheet(config: SheetsConfig) {
  const metadata = await sheetsRequest(config, "?fields=sheets.properties");
  const tabs = (metadata.sheets ?? [])
    .map((sheet: { properties?: { title?: string } }) => sheet.properties?.title)
    .filter(
      (title: unknown): title is string => typeof title === "string" && isManagedTab(title, config)
    );
  const imported: ImportedSheetTicket[] = [];
  for (const sheetTab of tabs) {
    const range = `${encodeURIComponent(sheetTab)}!A:O`;
    const body = await sheetsRequest(config, `/values/${range}`);
    imported.push(...parseRows((body.values ?? []) as unknown[][], sheetTab));
  }
  return imported;
}

export async function testSheetsConnection(config: SheetsConfig) {
  const body = await sheetsRequest(config, "?includeGridData=false");
  return {
    title: body.properties?.title ?? "Połączono",
    sheetName: "Zakładki tworzone automatycznie",
  };
}

export function extractSheetRow(updatedRange?: string) {
  const match = updatedRange?.match(/![A-Z]+(\d+):/);
  return match ? Number(match[1]) : undefined;
}

/** Odczyt zakresu wartości (np. "Historia!A:M") z dowolnego arkusza. */
export async function readSheetValues(config: SheetsConfig, range: string) {
  const body = await sheetsRequest(config, `/values/${encodeURIComponent(range)}`);
  return (body.values ?? []) as unknown[][];
}
