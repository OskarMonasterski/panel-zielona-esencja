import { describe, expect, it } from "vitest";
import { mapFbaWorkbookRow } from "./fbaImport";

describe("Import ProduktówFBA", () => {
  it("mapuje jeden wiersz arkusza na produkt pojedynczy i zestaw z pakownością", () => {
    const records = mapFbaWorkbookRow(["Pumpkin seeds 1kg", "Pestki dyni 1kg", 4255751100066, 19, "Pumpkin duo", "Zestaw pestki dyni", "BND-001", 12]);
    expect(records).toEqual([
      { category: "single", namePl: "Pestki dyni 1kg", nameDe: "Pumpkin seeds 1kg", eanSku: "4255751100066", cartonQuantity: 19, status: "active" },
      { category: "bundle", namePl: "Zestaw pestki dyni", nameDe: "Pumpkin duo", eanSku: "BND-001", cartonQuantity: 12, status: "active" },
    ]);
  });

  it("pomija niekompletne strony wiersza i nie tworzy nieaktywnego produktu", () => {
    expect(mapFbaWorkbookRow(["", "", "", "", "Mieszanka", "Zestaw mieszany", "BND-002", "36"])).toEqual([
      { category: "bundle", namePl: "Zestaw mieszany", nameDe: "Mieszanka", eanSku: "BND-002", cartonQuantity: 36, status: "active" },
    ]);
  });
});
