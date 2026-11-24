import { createHmac, timingSafeEqual } from "node:crypto";
import type { Express, Request, Response } from "express";
import { getFbaOrder, getFbaOrderBySheetRow, markFbaCache, updateFbaOrder } from "./db";
import { refreshFbaFromSheets } from "./fbaRouter";
import { reconcileFbaCatalog } from "./fbaCatalog";

const WEBHOOK_HEADER = "x-fba-webhook-token";

export function createFbaWebhookToken(userId: number) {
  return createHmac("sha256", process.env.JWT_SECRET ?? "fallback-project-key").update(`fba-webhook:${userId}`).digest("hex");
}

export function isValidFbaWebhookToken(userId: number, token?: string | string[]) {
  if (typeof token !== "string") return false;
  const expected = createFbaWebhookToken(userId);
  const received = Buffer.from(token);
  const expectedBuffer = Buffer.from(expected);
  return received.length === expectedBuffer.length && timingSafeEqual(received, expectedBuffer);
}

function value(body: Record<string, unknown>, key: string) {
  const item = body[key];
  return typeof item === "string" ? item.trim() || null : item == null ? null : String(item);
}

export function registerFbaWebhookRoutes(app: Express) {
  app.post("/api/webhooks/fba", async (req: Request, res: Response) => {
    const payload = (req.body ?? {}) as Record<string, unknown>;
    const userId = Number(payload.userId);
    if (!Number.isInteger(userId) || userId <= 0 || !isValidFbaWebhookToken(userId, req.headers[WEBHOOK_HEADER])) {
      res.status(401).json({ error: "Nieprawidłowe uwierzytelnienie webhooku FBA." });
      return;
    }
    if (payload.entity === "catalog" && payload.action === "reconcile") {
      try {
        const result = await reconcileFbaCatalog(userId);
        await markFbaCache(userId, "webhook");
        res.status(200).json({ ok: true, catalog: result });
      } catch (error) {
        res.status(502).json({ error: error instanceof Error ? error.message : "Nie udało się odświeżyć katalogu z Google Sheets." });
      }
      return;
    }
    if (payload.entity === "orders" && payload.action === "reconcile") {
      try {
        const result = await refreshFbaFromSheets(userId);
        await markFbaCache(userId, "webhook");
        res.status(200).json({ ok: true, orders: result });
      } catch (error) {
        res.status(502).json({ error: error instanceof Error ? error.message : "Nie udało się odświeżyć zamówień DE z Google Sheets." });
      }
      return;
    }
    if (payload.entity !== "orders") {
      res.status(202).json({ accepted: true, skipped: "Obsługiwane są zmiany katalogu i wierszy zamówień DE." });
      return;
    }
    const rowId = Number(payload.id);
    const sheetRow = Number(payload.sheetRow);
    const target = (Number.isInteger(rowId) && rowId > 0 ? await getFbaOrder(rowId, userId) : undefined)
      ?? (Number.isInteger(sheetRow) && sheetRow > 1 ? await getFbaOrderBySheetRow(userId, sheetRow) : undefined);
    if (!target) {
      res.status(404).json({ error: "Nie znaleziono zamówienia FBA dla przekazanego wiersza." });
      return;
    }
    const quantity = Number(payload.quantity);
    if (!Number.isInteger(quantity) || quantity <= 0) {
      res.status(422).json({ error: "Ilość musi być dodatnią liczbą całkowitą." });
      return;
    }
    const updated = await updateFbaOrder(target.id, userId, {
      productSku: value(payload, "productSku") ?? target.productSku,
      productName: value(payload, "productName"),
      productNameDe: value(payload, "productNameDe"),
      cartonQuantity: Number(payload.cartonQuantity) > 0 ? Number(payload.cartonQuantity) : null,
      quantity,
      status: value(payload, "status") ?? target.status,
      warehouseNotes: value(payload, "warehouseNotes"),
      packagingWeight: value(payload, "packagingWeight"),
      amazonTitleDe: value(payload, "amazonTitleDe"),
      sheetRow: Number.isInteger(sheetRow) && sheetRow > 1 ? sheetRow : target.sheetRow,
    });
    await markFbaCache(userId, "webhook");
    res.status(200).json({ ok: true, order: updated });
  });
}
