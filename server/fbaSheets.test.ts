import { afterEach, describe, expect, it, vi } from "vitest";
import { FBA_ORDER_STATUSES, extractFbaSheetRow, readFbaAutocompleteRows, readFbaCatalogRows, syncFbaRecord, testFbaSheetsConnection } from "./fbaSheets";

const config = { id: 1, userId: 1, spreadsheetId: "sheet-id", sheetName: "Automatycznie", credentialType: "apiKey", credentialJson: "key", updatedAt: new Date() } as any;
const order = { id: 12, userId: 1, orderReference: "DE-12", productSku: "SKU-12", productName: "Produkt", quantity: 3, status: "Zgłoszone", requestedAt: new Date(), sheetRow: null, createdAt: new Date(), updatedAt: new Date() } as any;

afterEach(() => vi.unstubAllGlobals());

describe("Niemcy FBA — synchronizacja Sheets", () => {
  it("odczytuje numer wiersza z odpowiedzi centralnej zakładki", () => {
    expect(extractFbaSheetRow("FBA_Zamówienia_DE!A19:G19")).toBe(19);
  });

  it("nie pozwala zapisywać danych FBA kluczem API", async () => {
    await expect(syncFbaRecord(config, "orders", order)).rejects.toThrow("Klucz API obsługuje tylko odczyt");
  });

  it("udostępnia magazynowy słownik statusów dla kolumny w Sheets", () => {
    expect(FBA_ORDER_STATUSES).toEqual(["Dostępny", "Trzeba zamówić", "Niedostępne u dostawcy"]);
  });

  it("odczytuje katalog z nagłówkami bez technicznego ID i statusu", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => ({ values: [["Nazwa PL", "Nazwa DE", "Kod EAN / SKU", "Ilość w kartonie"], ["Pestki dyni 1kg", "Kürbiskerne 1kg", "4255751100066", "19"]] }) }));
    await expect(readFbaCatalogRows({ ...config, singlesTabName: "FBA_Katalog_Pojedyńcze", bundlesTabName: "FBA_Katalog_Zestawy" }, "single")).resolves.toEqual([{ sheetRow: 2, values: { namePl: "Pestki dyni 1kg", nameDe: "Kürbiskerne 1kg", eanSku: "4255751100066", cartonQuantity: 19, status: "active" } }]);
  });

  it("odczytuje żywy katalog autocomplete po nazwach nowych kolumn", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => ({ values: [["EAN / SKU", "Nazwa PL", "Waga", "Nazwa DE"], ["4255751100066", "Pestki dyni 1kg", "1 kg", "Kürbiskerne 1kg"]] }) }));
    await expect(readFbaAutocompleteRows({ ...config, autocompleteTabName: "Katalog_Pojedyńcze" })).resolves.toEqual([{ sheetRow: 2, values: { eanSku: "4255751100066", namePl: "Pestki dyni 1kg", packagingWeight: "1 kg", nameDe: "Kürbiskerne 1kg" } }]);
  });

  it("testuje niezależny arkusz FBA bez ujawniania poświadczeń", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => ({ spreadsheetId: "new-fba-sheet", sheets: [{ properties: { title: "FBA_Katalog_Pojedyńcze" } }, { properties: { title: "FBA_Katalog_Zestawy" } }] }) }));
    await expect(testFbaSheetsConnection({ ...config, spreadsheetId: "new-fba-sheet", singlesTabName: "FBA_Katalog_Pojedyńcze", bundlesTabName: "FBA_Katalog_Zestawy" })).resolves.toEqual({ spreadsheetId: "new-fba-sheet", tabs: ["FBA_Katalog_Pojedyńcze", "FBA_Katalog_Zestawy"] });
  });
});
