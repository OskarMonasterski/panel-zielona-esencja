import { describe, expect, it } from "vitest";
import { autofillFromCatalog, emptyOrderDraft, filterCatalogProducts } from "./fbaOrderUtils";

describe("FBA order catalog helpers", () => {
  const catalog = [
    { eanSku: "590001", namePl: "Pestki dyni", nameDe: "Kürbiskerne", packagingWeight: "1 kg", cartonQuantity: 12 },
    { eanSku: "SET-01", namePl: "Zestaw śniadaniowy", nameDe: "Frühstück Set", cartonQuantity: 4 },
  ];

  it("matches Polish, German and EAN/SKU queries", () => {
    expect(filterCatalogProducts(catalog, "dyni")).toHaveLength(1);
    expect(filterCatalogProducts(catalog, "kürb")).toHaveLength(1);
    expect(filterCatalogProducts(catalog, "SET-01")).toHaveLength(1);
    expect(filterCatalogProducts(catalog, "1 kg")).toHaveLength(1);
  });

  it("autofills the order fields from a catalog item", () => {
    expect(autofillFromCatalog(catalog[0])).toEqual({ productSku: "590001", productName: "Pestki dyni", productNameDe: "Kürbiskerne", packagingWeight: "1 kg", cartonQuantity: 12 });
  });

  it("returns the clean draft used after save", () => {
    const reset = emptyOrderDraft();
    expect(reset).toMatchObject({ productSku: "", productName: "", productNameDe: "", cartonQuantity: null, quantity: 1, status: "Dostępny" });
  });
});
