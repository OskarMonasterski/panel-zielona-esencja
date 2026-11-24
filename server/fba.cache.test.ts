import { describe, expect, it, vi, beforeEach } from "vitest";

const db = vi.hoisted(() => ({
  createFbaBundle: vi.fn(), createFbaOrder: vi.fn(), createFbaProduct: vi.fn(), deleteFbaBundle: vi.fn(), deleteFbaOrder: vi.fn(), deleteFbaProduct: vi.fn(),
  getFbaBundle: vi.fn(), getFbaCacheMeta: vi.fn(), getFbaOrder: vi.fn(), getFbaProduct: vi.fn(), getFbaSheetsConfig: vi.fn(), getFbaWorkspaceUserId: vi.fn(async () => 1), listFbaBundles: vi.fn(), listFbaOrders: vi.fn(), listFbaProducts: vi.fn(), markFbaCache: vi.fn(), updateFbaBundle: vi.fn(), updateFbaOrder: vi.fn(), updateFbaProduct: vi.fn(),
}));
const sheets = vi.hoisted(() => ({ extractFbaSheetRow: vi.fn(), readFbaSheetRows: vi.fn(), syncFbaRecord: vi.fn() }));

vi.mock("./db", () => db);
vi.mock("./fbaSheets", () => sheets);
vi.mock("./fbaWebhook", () => ({ createFbaWebhookToken: vi.fn(() => "test-token") }));

import { fbaRouter, refreshFbaFromSheets } from "./fbaRouter";

beforeEach(() => vi.clearAllMocks());

describe("Niemcy FBA — cache i ręczne odświeżenie", () => {
  it("zwykłe wyświetlenie produktów korzysta wyłącznie z lokalnej bazy", async () => {
    db.listFbaProducts.mockResolvedValue([{ id: 1, sku: "LOCAL-01" }]);
    const caller = fbaRouter.createCaller({ user: { id: 7 } } as any);
    await expect(caller.products.list()).resolves.toEqual([{ id: 1, sku: "LOCAL-01" }]);
    expect(db.listFbaProducts).toHaveBeenCalledWith(1);
    expect(sheets.readFbaSheetRows).not.toHaveBeenCalled();
  });

  it("kieruje zamówienia DE z różnych profili do tego samego workspace", async () => {
    db.listFbaOrders.mockResolvedValue([{ id: 10, productSku: "SHARED-01" }]);
    const firstProfile = fbaRouter.createCaller({ user: { id: 7 } } as any);
    const secondProfile = fbaRouter.createCaller({ user: { id: 99 } } as any);
    await expect(firstProfile.orders.list()).resolves.toEqual([{ id: 10, productSku: "SHARED-01" }]);
    await expect(secondProfile.orders.list()).resolves.toEqual([{ id: 10, productSku: "SHARED-01" }]);
    expect(db.listFbaOrders).toHaveBeenNthCalledWith(1, 1);
    expect(db.listFbaOrders).toHaveBeenNthCalledWith(2, 1);
  });

  it("udostępnia tę samą konfigurację Google Sheets wszystkim profilom zespołu", async () => {
    db.getFbaSheetsConfig.mockResolvedValue({ spreadsheetId: "shared-fba-sheet", singlesTabName: "FBA_Katalog_Pojedyńcze", bundlesTabName: "FBA_Katalog_Zestawy" });
    db.getFbaCacheMeta.mockResolvedValue(null);
    const firstProfile = fbaRouter.createCaller({ user: { id: 7 } } as any);
    const secondProfile = fbaRouter.createCaller({ user: { id: 99 } } as any);
    await expect(firstProfile.meta()).resolves.toMatchObject({ userId: 1, spreadsheetId: "shared-fba-sheet", sheetsConfigured: true });
    await expect(secondProfile.meta()).resolves.toMatchObject({ userId: 1, spreadsheetId: "shared-fba-sheet", sheetsConfigured: true });
    expect(db.getFbaSheetsConfig).toHaveBeenCalledWith(1);
  });

  it("ręczne odświeżenie importuje wiersze z centralnego arkusza i aktualizuje cache", async () => {
    db.getFbaSheetsConfig.mockResolvedValue({ spreadsheetId: "sheet", singlesTabName: "FBA_Katalog_Pojedyńcze", bundlesTabName: "FBA_Katalog_Zestawy", credentialType: "serviceAccount" });
    sheets.readFbaSheetRows.mockResolvedValueOnce([{ id: 2, sheetRow: 4, values: { sku: "SKU-2", name: "Produkt" } }]).mockResolvedValueOnce([]).mockResolvedValueOnce([]);
    db.getFbaProduct.mockResolvedValue({ id: 2, userId: 7, sku: "SKU-2" });
    await expect(refreshFbaFromSheets(7)).resolves.toEqual({ imported: 1, removed: 0 });
    expect(db.updateFbaProduct).toHaveBeenCalledWith(2, 7, expect.objectContaining({ sheetRow: 4, sku: "SKU-2" }));
    expect(db.markFbaCache).toHaveBeenCalledWith(7, "sheets");
  });

  it("usuwa lokalne zamówienie, którego wiersz zniknął z arkusza", async () => {
    db.getFbaSheetsConfig.mockResolvedValue({ spreadsheetId: "sheet", singlesTabName: "FBA_Katalog_Pojedyńcze", bundlesTabName: "FBA_Katalog_Zestawy", credentialType: "serviceAccount" });
    sheets.readFbaSheetRows.mockResolvedValue([]);
    db.listFbaOrders.mockResolvedValue([{ id: 11, userId: 7, sheetRow: 9, productSku: "SKU-11" }]);
    await expect(refreshFbaFromSheets(7)).resolves.toEqual({ imported: 0, removed: 1 });
    expect(db.deleteFbaOrder).toHaveBeenCalledWith(11, 7);
  });
});
