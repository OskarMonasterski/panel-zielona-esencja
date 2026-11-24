import { describe, expect, it } from "vitest";
import { fbaOrderFields } from "./fbaRouter";
import { createFbaWebhookToken, isValidFbaWebhookToken } from "./fbaWebhook";

describe("Niemcy FBA — walidacja zamówień", () => {
  it("akceptuje dodatnią liczbę całkowitą w polu ilości", () => {
    expect(fbaOrderFields.safeParse({ productSku: "DE-SKU-01", quantity: 1, status: "Dostępny" }).success).toBe(true);
    expect(fbaOrderFields.safeParse({ productSku: "DE-SKU-01", quantity: 24, status: "Trzeba zamówić", warehouseNotes: "Brak na regale", packagingWeight: "1 kg", amazonTitleDe: "Produkt DE" }).success).toBe(true);
  });

  it("odrzuca zero, wartości ujemne i ułamkowe", () => {
    expect(fbaOrderFields.safeParse({ productSku: "DE-SKU-01", quantity: 0 }).success).toBe(false);
    expect(fbaOrderFields.safeParse({ productSku: "DE-SKU-01", quantity: -2 }).success).toBe(false);
    expect(fbaOrderFields.safeParse({ productSku: "DE-SKU-01", quantity: 1.5 }).success).toBe(false);
  });
});

describe("Niemcy FBA — webhook magazynu", () => {
  it("akceptuje wyłącznie token odpowiadający właścicielowi konfiguracji", () => {
    const token = createFbaWebhookToken(7);
    expect(isValidFbaWebhookToken(7, token)).toBe(true);
    expect(isValidFbaWebhookToken(8, token)).toBe(false);
    expect(isValidFbaWebhookToken(7, "nieprawidłowy-token")).toBe(false);
  });
});
