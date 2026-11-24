import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  archiveMissingFbaCatalogProducts: vi.fn(), createFbaCatalogProduct: vi.fn(), getFbaCatalogProduct: vi.fn(), getFbaCatalogProductByCode: vi.fn(), getFbaSheetsConfig: vi.fn(), getFbaWorkspaceUserId: vi.fn(async (userId: number) => userId), listFbaCatalogProducts: vi.fn(), markFbaCache: vi.fn(), updateFbaCatalogProduct: vi.fn(),
}));
const sheets = vi.hoisted(() => ({ extractFbaSheetRow: vi.fn(), readFbaAutocompleteRows: vi.fn(), readFbaCatalogRows: vi.fn(), syncFbaCatalogRecord: vi.fn() }));

vi.mock("./db", () => db);
vi.mock("./fbaSheets", () => sheets);

import { fbaCatalogRouter, reconcileFbaCatalog } from "./fbaCatalog";

beforeEach(() => vi.clearAllMocks());

describe("Wspólny katalog FBA", () => {
  it("udostępnia wyłącznie aktywne pozycje przekazane przez warstwę danych", async () => {
    db.listFbaCatalogProducts.mockResolvedValue([{ id: 1, namePl: "Pestki dyni 1kg", status: "active" }]);
    const caller = fbaCatalogRouter.createCaller({ user: { id: 1 } } as any);
    await expect(caller.list({ category: "single", query: "dyni" })).resolves.toEqual([{ id: 1, namePl: "Pestki dyni 1kg", status: "active" }]);
    expect(db.listFbaCatalogProducts).toHaveBeenCalledWith(1, { category: "single" });
  });

  it("czyta żywy katalog autocomplete i mapuje go do pól zamówienia", async () => {
    db.getFbaSheetsConfig.mockResolvedValue({ spreadsheetId: "sheet", autocompleteTabName: "Katalog_Pojedyńcze" });
    sheets.readFbaAutocompleteRows.mockResolvedValue([{ sheetRow: 2, values: { eanSku: "4255751100066", namePl: "Pestki dyni 1kg", packagingWeight: "1 kg", nameDe: "Kürbiskerne 1kg" } }]);
    const caller = fbaCatalogRouter.createCaller({ user: { id: 8 } } as any);
    await expect(caller.autocomplete.list({ query: "kürb" })).resolves.toEqual([{ id: 2, category: "single", sheetRow: 2, eanSku: "4255751100066", namePl: "Pestki dyni 1kg", nameDe: "Kürbiskerne 1kg", packagingWeight: "1 kg" }]);
    expect(sheets.readFbaAutocompleteRows).toHaveBeenCalledWith(expect.objectContaining({ autocompleteTabName: "Katalog_Pojedyńcze" }));
  });

  it("udostępnia i aktualizuje ten sam katalog dla dwóch różnych profili", async () => {
    db.getFbaWorkspaceUserId.mockResolvedValue(1);
    db.listFbaCatalogProducts.mockResolvedValue([{ id: 2, userId: 1, namePl: "Agar 500g", status: "active" }]);
    db.getFbaCatalogProduct.mockResolvedValue({ id: 2, userId: 1, namePl: "Agar 500g", eanSku: "4255751104446", cartonQuantity: 36, category: "single", status: "active" });
    db.updateFbaCatalogProduct.mockResolvedValue({ id: 2, userId: 1, cartonQuantity: 40 });
    db.getFbaSheetsConfig.mockResolvedValue(undefined);
    const firstProfile = fbaCatalogRouter.createCaller({ user: { id: 7 } } as any);
    const secondProfile = fbaCatalogRouter.createCaller({ user: { id: 99 } } as any);
    await expect(firstProfile.list({ category: "single" })).resolves.toEqual([{ id: 2, userId: 1, namePl: "Agar 500g", status: "active" }]);
    await expect(secondProfile.update({ id: 2, cartonQuantity: 40 })).resolves.toMatchObject({ record: { id: 2, cartonQuantity: 40 }, syncError: null });
    expect(db.listFbaCatalogProducts).toHaveBeenCalledWith(1, { category: "single" });
    expect(db.updateFbaCatalogProduct).toHaveBeenCalledWith(2, 1, expect.objectContaining({ cartonQuantity: 40 }));
  });

  it("tworzy lub aktualizuje lokalny cache i archiwizuje pozycje usunięte z arkusza", async () => {
    db.getFbaSheetsConfig.mockResolvedValue({ spreadsheetId: "sheet", singlesTabName: "FBA_Katalog_Pojedyńcze", bundlesTabName: "FBA_Katalog_Zestawy", credentialType: "serviceAccount" });
    sheets.readFbaCatalogRows.mockResolvedValueOnce([{ id: 4, sheetRow: 2, values: { namePl: "Pestki dyni 1kg", nameDe: "Kürbiskerne 1kg", eanSku: "4255751100066", cartonQuantity: 19, status: "active" } }]).mockResolvedValueOnce([]);
    db.getFbaCatalogProduct.mockResolvedValue({ id: 4, userId: 1 });
    db.updateFbaCatalogProduct.mockResolvedValue({ id: 4 });
    db.archiveMissingFbaCatalogProducts.mockResolvedValueOnce(1).mockResolvedValueOnce(2);
    await expect(reconcileFbaCatalog(1)).resolves.toEqual({ created: 0, updated: 1, archived: 3 });
    expect(db.updateFbaCatalogProduct).toHaveBeenCalledWith(4, 1, expect.objectContaining({ sheetRow: 2, namePl: "Pestki dyni 1kg" }));
    expect(db.markFbaCache).toHaveBeenCalledWith(1, "sheets");
  });

  it("dopasowuje wiersz nowego arkusza bez ID po kategorii i kodzie EAN/SKU", async () => {
    db.getFbaSheetsConfig.mockResolvedValue({ spreadsheetId: "sheet", singlesTabName: "FBA_Katalog_Pojedyńcze", bundlesTabName: "FBA_Katalog_Zestawy", credentialType: "serviceAccount" });
    sheets.readFbaCatalogRows.mockResolvedValueOnce([{ sheetRow: 2, values: { namePl: "Pestki dyni 1kg", nameDe: "Kürbiskerne 1kg", eanSku: "4255751100066", cartonQuantity: 19, status: "active" } }]).mockResolvedValueOnce([]);
    db.getFbaCatalogProductByCode.mockResolvedValue({ id: 8, userId: 1, eanSku: "4255751100066" });
    db.updateFbaCatalogProduct.mockResolvedValue({ id: 8 });
    db.archiveMissingFbaCatalogProducts.mockResolvedValue(0);
    await expect(reconcileFbaCatalog(1)).resolves.toEqual({ created: 0, updated: 1, archived: 0 });
    expect(db.getFbaCatalogProductByCode).toHaveBeenCalledWith(1, "single", "4255751100066");
    expect(db.updateFbaCatalogProduct).toHaveBeenCalledWith(8, 1, expect.objectContaining({ sheetRow: 2, namePl: "Pestki dyni 1kg" }));
  });
});
