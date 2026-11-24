import express from "express";
import { afterEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({ getFbaOrder: vi.fn(), getFbaOrderBySheetRow: vi.fn(), markFbaCache: vi.fn(), updateFbaOrder: vi.fn() }));
const catalog = vi.hoisted(() => ({ reconcileFbaCatalog: vi.fn() }));
const fbaRouter = vi.hoisted(() => ({ refreshFbaFromSheets: vi.fn() }));
vi.mock("./db", () => db);
vi.mock("./fbaCatalog", () => catalog);
vi.mock("./fbaRouter", () => fbaRouter);

import { createFbaWebhookToken, registerFbaWebhookRoutes } from "./fbaWebhook";

async function request(body: Record<string, unknown>, token?: string) {
  const app = express();
  app.use(express.json());
  registerFbaWebhookRoutes(app);
  const server = await new Promise<ReturnType<typeof app.listen>>(resolve => {
    const instance = app.listen(0, () => resolve(instance));
  });
  const address = server.address();
  const port = typeof address === "object" && address ? address.port : 0;
  try {
    return await fetch(`http://127.0.0.1:${port}/api/webhooks/fba`, { method: "POST", headers: { "content-type": "application/json", ...(token ? { "x-fba-webhook-token": token } : {}) }, body: JSON.stringify(body) });
  } finally {
    await new Promise<void>(resolve => server.close(() => resolve()));
  }
}

afterEach(() => vi.clearAllMocks());

describe("Niemcy FBA — endpoint webhooku", () => {
  it("odrzuca żądanie z nieprawidłowym tokenem", async () => {
    const response = await request({ userId: 7, entity: "orders", id: 3, quantity: 1 }, "wrong-token");
    expect(response.status).toBe(401);
    expect(db.getFbaOrder).not.toHaveBeenCalled();
  });

  it("aktualizuje wiersz zamówienia po prawidłowym POST z magazynu", async () => {
    db.getFbaOrder.mockResolvedValue({ id: 3, userId: 7, productSku: "SKU-3", status: "Dostępny", sheetRow: 5 });
    db.updateFbaOrder.mockResolvedValue({ id: 3, quantity: 6, status: "Trzeba zamówić" });
    const response = await request({ userId: 7, entity: "orders", id: 3, sheetRow: 5, productSku: "SKU-3", productName: "Produkt", productNameDe: "Produkt DE", cartonQuantity: 12, packagingWeight: "1 kg", warehouseNotes: "Brak na regale", amazonTitleDe: "Produkt Amazon DE", quantity: 6, status: "Trzeba zamówić" }, createFbaWebhookToken(7));
    expect(response.status).toBe(200);
    expect(db.updateFbaOrder).toHaveBeenCalledWith(3, 7, expect.objectContaining({ quantity: 6, status: "Trzeba zamówić", warehouseNotes: "Brak na regale", packagingWeight: "1 kg", amazonTitleDe: "Produkt Amazon DE", productNameDe: "Produkt DE", cartonQuantity: 12, sheetRow: 5 }));
    expect(db.markFbaCache).toHaveBeenCalledWith(7, "webhook");
  });

  it("odrzuca ilość równą zero przekazaną przez arkusz", async () => {
    db.getFbaOrder.mockResolvedValue({ id: 3, userId: 7, productSku: "SKU-3", status: "Zgłoszone", sheetRow: 5 });
    const response = await request({ userId: 7, entity: "orders", id: 3, quantity: 0 }, createFbaWebhookToken(7));
    expect(response.status).toBe(422);
    expect(db.updateFbaOrder).not.toHaveBeenCalled();
  });

  it("rekonsyliuje zamówienia po usunięciu wiersza w arkuszu", async () => {
    fbaRouter.refreshFbaFromSheets.mockResolvedValue({ imported: 2, removed: 1 });
    const response = await request({ userId: 7, entity: "orders", action: "reconcile" }, createFbaWebhookToken(7));
    expect(response.status).toBe(200);
    expect(fbaRouter.refreshFbaFromSheets).toHaveBeenCalledWith(7);
    expect(db.markFbaCache).toHaveBeenCalledWith(7, "webhook");
  });

  it("rekonsyliuje katalog po sygnale zmiany struktury arkusza", async () => {
    catalog.reconcileFbaCatalog.mockResolvedValue({ created: 1, updated: 3, archived: 2 });
    const response = await request({ userId: 7, entity: "catalog", action: "reconcile" }, createFbaWebhookToken(7));
    expect(response.status).toBe(200);
    expect(catalog.reconcileFbaCatalog).toHaveBeenCalledWith(7);
    expect(db.markFbaCache).toHaveBeenCalledWith(7, "webhook");
  });
});
