import { describe, expect, it } from "vitest";
import seed from "./seed/oldSystem.json";
import {
  csvRowToProduct,
  namesLookSwapped,
  parseCsv,
  prepareOldSystemSeed,
  productIssues,
  rawNameFromProduct,
  toCsv,
  unitsFromRaw,
  type OldProduct,
} from "./productsLogic";
import { mergedStock, monthChanges, rawUsage } from "./productsLogic";

describe("import ze starej strony", () => {
  const prepared = prepareOldSystemSeed(seed.products as OldProduct[]);
  it("wczytuje wszystkie 301 produktów", () => expect(prepared.products).toHaveLength(301));
  it("łączy warianty w jeden surowiec (gluten 1 kg + wiadro 3 kg, kwasek 1 kg/5 kg/wiadro)", () => {
    const rawOf = (ean: string) => prepared.products.find(p => p.ean === ean)!.rawKey;
    expect(rawOf("4255751101186")).toBe(rawOf("4255751106747"));
    expect(
      new Set([rawOf("4255751102626"), rawOf("4255751102633"), rawOf("4255751106365")]).size
    ).toBe(1);
    expect(rawOf("4255751105382")).not.toBe(rawOf("4255751102763")); // siemię 5 kg ≠ siemię 1 kg (inne stany)
    const gluten = prepared.rawMaterials.find(r => r.key === rawOf("4255751101186"))!;
    expect(gluten).toMatchObject({ name: "Gluten pszenny", stockKg: 1847 });
  });
  it("poprawia zamienione nazwy PL/DE i oznacza je do sprawdzenia", () => {
    const p = prepared.products.find(x => x.ean === "4255751105603")!;
    expect(p.namePl).toBe("Ryż basmati 1 kg");
    expect(p.nameDe).toBe("Basmati Reis 1kg");
    expect(p.notes).toContain("zamienione");
    expect(namesLookSwapped("Gluten pszenny 1kg", "Weizengluten 1kg")).toBe(false);
  });
  it("przelicza wagę na gramy", () => {
    expect(prepared.products.find(x => x.ean === "4255751101186")!.unitWeightG).toBe(1000);
    expect(prepared.products.find(x => x.ean === "4255751101438")!.unitWeightG).toBe(500);
  });
});

describe("pomocnicze", () => {
  it("nazwa surowca bez gramatury", () => {
    expect(rawNameFromProduct("Kwasek cytrynowy 5kg wiadro")).toBe("Kwasek cytrynowy");
    expect(rawNameFromProduct("Kakao alkalizowane 10-12% (ciemne) 1kg")).toBe(
      "Kakao alkalizowane 10-12%"
    );
  });
  it("ile sztuk z surowca", () => {
    expect(unitsFromRaw(1847, 1000)).toBe(1847);
    expect(unitsFromRaw(588, 500)).toBe(1176);
    expect(unitsFromRaw(null, 500)).toBeNull();
  });
  it("braki w danych", () => {
    const issues = productIssues(
      {
        ean: "1",
        namePl: "Mąka",
        nameDe: null,
        unitWeightG: null,
        cartonQty: null,
        cartonsPerPallet: 8,
        channelFba: true,
        notes: null,
      },
      { stockKg: null },
      new Set(["1"])
    );
    expect(issues).toEqual(["noWeight", "noCarton", "noRawStock", "duplicateEan", "noNameDe"]);
  });
  it("CSV: eksport i ponowny import dają te same dane", () => {
    const csv = toCsv([
      {
        ean: "123",
        namePl: "Mąka; test",
        nameDe: "Mehl",
        qtyPerSet: 2,
        unitWeightG: 500,
        vatRate: 7,
        channelFba: true,
        channelFbm: false,
        cartonQty: 12,
        cartonsPerPallet: 8,
        rawMaterial: "Mąka",
        rawStockKg: 10.5,
        status: "active",
        notes: "",
      },
    ]);
    const rows = parseCsv(csv);
    expect(rows[0]).toMatchObject({ ean: "123", namePl: "Mąka; test", channelFba: "tak" });
    expect(csvRowToProduct(rows[0])).toMatchObject({
      ean: "123",
      qtyPerSet: 2,
      unitWeightG: 500,
      channelFba: true,
      channelFbm: false,
      rawStockKg: 10.5,
    });
  });
});

describe("surowce i trendy", () => {
  it("sumuje stany przy łączeniu", () => {
    expect(mergedStock([10, null, 5.5])).toBe(15.5);
    expect(mergedStock([null, null])).toBeNull();
  });
  it("liczy zmianę m/m", () => {
    expect(monthChanges([100, 120, 90, 0, 50])).toEqual([null, 20, -25, -100, null]);
  });
  it("liczy zużycie i pokrycie", () => {
    expect(
      rawUsage(300, [
        { sales30: 200, unitWeightG: 1000 },
        { sales30: 50, unitWeightG: 3000 },
      ])
    ).toEqual({ usage30Kg: 350, coverageDays: 25 });
    expect(rawUsage(null, [{ sales30: 1, unitWeightG: 1 }]).coverageDays).toBeNull();
  });
});

describe("statusy", () => {
  it("tworzy id z polskiej nazwy bez kolizji", async () => {
    const { slugId } = await import("./productsLogic");
    expect(slugId("Brak dokumentów", [])).toBe("brak-dokumentow");
    expect(slugId("Brak dokumentów", ["brak-dokumentow"])).toBe("brak-dokumentow-2");
    expect(slugId("Łódź", [])).toBe("lodz");
  });
});

describe("opcjonalne pola", () => {
  it("pusty produkt dostaje braki nazwy i EAN, bez duplikatu", () => {
    expect(
      productIssues(
        {
          ean: "",
          namePl: "",
          nameDe: "x",
          unitWeightG: 1,
          cartonQty: 1,
          cartonsPerPallet: 1,
          channelFba: false,
          notes: null,
        },
        { stockKg: 1 },
        new Set([""])
      )
    ).toEqual(["noName", "noEan"]);
  });
});
