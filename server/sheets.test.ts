import { generateKeyPairSync } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  appendTicketToSheet,
  extractSheetRow,
  getSheetTabName,
  readTicketsFromSheet,
  updateTicketInSheet,
} from "./sheets";

const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const config = {
  id: 1,
  userId: 1,
  spreadsheetId: "sheet-id",
  sheetName: "Automatycznie",
  credentialType: "serviceAccount",
  credentialJson: JSON.stringify({
    client_email: "demo@example.com",
    private_key: privateKey.export({ type: "pkcs8", format: "pem" }),
  }),
  updatedAt: new Date(),
} as any;
const ticket = {
  id: 4,
  userId: 1,
  ticketDate: "2026-08-12",
  orderNumber: "123",
  claimNumber: "RMA-4",
  amount: "45.00",
  currency: "EUR",
  caseType: "Zwrot środków",
  reason: "Zła jakość",
  channel: "Amazon",
  rw: "TAK",
  status: "Nowe",
  product: "P",
  notes: "N",
  author: "Oskar",
  month: "Sierpień 2026",
  syncStatus: "lokalnie",
  syncError: null,
  sheetRow: 42,
  sheetTab: "Sierpień 2026",
  createdAt: new Date("2026-08-12T10:00:00Z"),
  updatedAt: new Date("2026-08-12T10:00:00Z"),
} as any;

describe("Google Sheets synchronizacja", () => {
  afterEach(() => vi.restoreAllMocks());

  it("tworzy nazwę zakładki z miesiąca i roku zgłoszenia", () => {
    expect(getSheetTabName("2026-08-12")).toBe("Sierpień 2026");
    expect(getSheetTabName()).toBe("Bez daty");
  });

  it("odczytuje numer wiersza z zakresu dynamicznej zakładki", () => {
    expect(extractSheetRow("Sierpień 2026!A42:O42")).toBe(42);
  });

  it("blokuje zapis kluczem API z czytelnym ograniczeniem", async () => {
    await expect(
      appendTicketToSheet({ ...config, credentialType: "apiKey", credentialJson: "key" }, ticket)
    ).rejects.toThrow("Klucz API służy do odczytu");
  });

  it("tworzy brakującą zakładkę i serializuje komplet pól bez autora lokalnego", async () => {
    const calls: Array<{ url: string; body?: string }> = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (url: any, init?: RequestInit) => {
      calls.push({
        url: String(url),
        body: typeof init?.body === "string" ? init.body : undefined,
      });
      if (String(url).includes("oauth2.googleapis.com"))
        return new Response(JSON.stringify({ access_token: "token" }), { status: 200 });
      if (String(url).includes("fields=sheets.properties"))
        return new Response(JSON.stringify({ sheets: [] }), { status: 200 });
      if (String(url).includes(":batchUpdate"))
        return new Response(JSON.stringify({}), { status: 200 });
      if (String(url).includes("A1%3AO1")) return new Response(JSON.stringify({}), { status: 200 });
      return new Response(JSON.stringify({ updates: { updatedRange: "Sierpień 2026!A7:O7" } }), {
        status: 200,
      });
    });
    await expect(appendTicketToSheet({ ...ticket, ...config }, ticket)).resolves.toMatchObject({
      updates: { updatedRange: "Sierpień 2026!A7:O7" },
    });
    expect(calls.some(call => call.url.includes(":batchUpdate"))).toBe(true);
    const appendCall = calls.find(call => call.url.includes(":append"));
    expect(JSON.parse(appendCall?.body ?? "{}").values[0]).toHaveLength(15);
    expect(JSON.stringify(JSON.parse(appendCall?.body ?? "{}"))).not.toContain("Oskar");
  });

  it("aktualizuje wiersz w zakładce miesiąc–rok zamiast dopisywać duplikat", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (url: any) => {
      if (String(url).includes("oauth2.googleapis.com"))
        return new Response(JSON.stringify({ access_token: "token" }), { status: 200 });
      if (String(url).includes("fields=sheets.properties"))
        return new Response(
          JSON.stringify({ sheets: [{ properties: { title: "Sierpień 2026" } }] }),
          { status: 200 }
        );
      return new Response(JSON.stringify({ updatedRange: "Sierpień 2026!A42:O42" }), {
        status: 200,
      });
    });
    await expect(updateTicketInSheet(config, ticket)).resolves.toBeTruthy();
    expect(
      vi.mocked(globalThis.fetch).mock.calls.some(([url]) => String(url).includes("A42:O42"))
    ).toBe(true);
  });

  it("kieruje rekord typu zwrot do zakładki Zwroty", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (url: any) => {
      if (String(url).includes("oauth2.googleapis.com"))
        return new Response(JSON.stringify({ access_token: "token" }), { status: 200 });
      if (String(url).includes("fields=sheets.properties"))
        return new Response(JSON.stringify({ sheets: [{ properties: { title: "Zwroty" } }] }), {
          status: 200,
        });
      return new Response(JSON.stringify({ updates: { updatedRange: "Zwroty!A7:O7" } }), {
        status: 200,
      });
    });
    await appendTicketToSheet(
      config as any,
      { ...ticket, recordType: "zwrot", sheetTab: "Zwroty" } as any
    );
    expect(
      vi.mocked(globalThis.fetch).mock.calls.some(([url]) => String(url).includes("Zwroty"))
    ).toBe(true);
  });

  it("oznacza rekordy zaimportowane z zakładki Zwroty jako zwroty", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (url: any) => {
      if (String(url).includes("oauth2.googleapis.com"))
        return new Response(JSON.stringify({ access_token: "token" }), { status: 200 });
      if (String(url).includes("fields=sheets.properties"))
        return new Response(JSON.stringify({ sheets: [{ properties: { title: "Zwroty" } }] }), {
          status: 200,
        });
      return new Response(
        JSON.stringify({
          values: [
            ["ID", "Data zgłoszenia"],
            ["7", "2026-08-12"],
          ],
        }),
        { status: 200 }
      );
    });
    await expect(readTicketsFromSheet(config as any)).resolves.toEqual([
      expect.objectContaining({
        externalId: 7,
        sheetTab: "Zwroty",
        data: expect.objectContaining({ recordType: "zwrot" }),
      }),
    ]);
  });
});
