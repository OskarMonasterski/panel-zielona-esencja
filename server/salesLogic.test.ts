import { describe, expect, it } from "vitest";
import {
  buildSalesSummary,
  computeProduct,
  DEFAULT_PARAMS,
  parseDay,
  parseHistory,
  parseSettings,
} from "./salesLogic";

const header = [
  "Data",
  "EAN",
  "Produkt (PL)",
  "Kat. FBA",
  "Kat. FBM",
  "Sprzedaż FBA 30 dni",
  "Sprzedaż FBM 30 dni",
  "Sprzedaż razem 30 dni",
  "Dostępne FBA",
  "W drodze FBA",
  "Rezerwacje FBA",
  "Stan magazyn (FBM)",
  "Stan razem",
];

describe("computeProduct – zgodność z zakładkami FBA/FBM arkusza", () => {
  it("Babka jajowata: FBA Ok, ile wysłać 1792, pokrycie 22/27 dni", () => {
    const r = computeProduct(
      { salesFba30: 6444, salesFbm30: 314, availFba: 4646, inboundFba: 1080, stockFbm: 3674 },
      DEFAULT_PARAMS
    );
    expect(r).toMatchObject({
      dailyFba: 214.8,
      coverageFba: 22,
      coverageFbaWithInbound: 27,
      fbaToShip: 1792,
      fbaDecision: "Ok",
    });
  });
  it("Gluten pszenny: Wysłać 924, FBM Zamówić 4756", () => {
    const r = computeProduct(
      { salesFba30: 1280, salesFbm30: 2111, availFba: 380, inboundFba: 190, stockFbm: 390 },
      DEFAULT_PARAMS
    );
    expect(r).toMatchObject({
      coverageFba: 9,
      coverageFbaWithInbound: 13,
      fbaToShip: 924,
      fbaDecision: "Wysłać",
      coverageFbm: 6,
      fbmToOrder: 4756,
      fbmDecision: "Zamówić",
    });
  });
  it("Kotlety sojowe: FBM ile zamówić 1590 (z doliczoną wysyłką FBA 393)", () => {
    const r = computeProduct(
      { salesFba30: 410, salesFbm30: 613, availFba: 38, inboundFba: 48, stockFbm: 29 },
      DEFAULT_PARAMS
    );
    expect(r).toMatchObject({
      fbaToShip: 393,
      coverageFbm: 1,
      fbmToOrder: 1590,
      fbmDecision: "Zamówić",
    });
  });
  it("Warzywa suszone: ile wysłać 341", () => {
    expect(
      computeProduct(
        { salesFba30: 602, salesFbm30: 448, availFba: 362, inboundFba: 0, stockFbm: 223 },
        DEFAULT_PARAMS
      ).fbaToShip
    ).toBe(341);
  });
});

describe("computeProduct – braki w magazynie na wysyłkę FBA (reguła spoza arkusza)", () => {
  const P = {
    ...DEFAULT_PARAMS,
    fbaThresholdDays: 30,
    fbaTargetDays: 35,
    fbmReorderDays: 30,
    fbmTargetDays: 60,
  };
  it("mała sprzedaż FBM, duża FBA: w magazynie mniej niż do wysłania → Zamówić", () => {
    // ~Siemię lniane: FBA 8,7/dz, FBM 0,2/dz, wysłać 119, w magazynie 43
    const r = computeProduct(
      { salesFba30: 261, salesFbm30: 6, availFba: 186, inboundFba: 0, stockFbm: 43 },
      P
    );
    expect(r.fbaDecision).toBe("Wysłać");
    expect(r.fbmDecision).toBe("Zamówić");
    expect(r.fbmForFba).toBe(true);
    expect(r.fbmToOrder).toBe(r.fbaToShip + Math.ceil(0.2 * 60) - 43);
  });
  it("sprzedaż tylko na FBA i pusty magazyn → Zamówić tyle, ile trzeba wysłać", () => {
    const r = computeProduct(
      { salesFba30: 300, salesFbm30: 0, availFba: 50, inboundFba: 0, stockFbm: 100 },
      P
    );
    expect(r.fbaToShip).toBe(300);
    expect(r.fbmDecision).toBe("Zamówić");
    expect(r.fbmToOrder).toBe(200);
  });
  it("w magazynie starczy na wysyłkę i zapas FBM → bez zmian (Ok)", () => {
    const r = computeProduct(
      { salesFba30: 300, salesFbm30: 0, availFba: 50, inboundFba: 0, stockFbm: 400 },
      P
    );
    expect(r.fbmDecision).toBe("Ok");
    expect(r.fbmForFba).toBe(false);
  });
});

describe("parsowanie arkusza", () => {
  it("rozpoznaje daty w różnych formatach", () => {
    expect(parseDay("2026-11-25")).toBe("2026-11-25");
    expect(parseDay("25.11.2026")).toBe("2026-11-25");
    expect(parseDay(46351)).toBe("2026-11-25");
    expect(parseDay("")).toBeNull();
  });
  it("czyta Historię po nagłówkach i pomija puste wiersze", () => {
    const rows = parseHistory([
      header,
      [
        "2026-11-25",
        "4255751101438",
        "Babka",
        "A",
        "A",
        "6 444",
        "314",
        "6758",
        "4646",
        "1080",
        "370",
        "3674",
        "9400",
      ],
      ["", "", ""],
    ]);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      day: "2026-11-25",
      catFba: "A",
      salesFba30: 6444,
      salesTotal30: 6758,
      stockTotal: 9400,
    });
  });
  it("czyta parametry z Ustawień", () => {
    const p = parseSettings([
      ["Parametr", "Wartość"],
      ["FBA: próg wysyłki (dni)", "20"],
      ["FBM: doliczać wysyłkę na FBA (TAK/NIE)", "NIE"],
    ]);
    expect(p).toMatchObject({ fbaThresholdDays: 20, fbmAddFbaShipment: false, fbaTargetDays: 35 });
  });
});

describe("buildSalesSummary", () => {
  it("liczy trend kat. A i zmianę tygodniową", () => {
    const mk = (
      day: string,
      ean: string,
      fba: number,
      fbm: number,
      catFba: string | null,
      catFbm: string | null
    ) => ({
      id: 0,
      day,
      ean,
      namePl: ean,
      catFba,
      catFbm,
      salesFba30: fba,
      salesFbm30: fbm,
      salesTotal30: fba + fbm,
      availFba: 100,
      inboundFba: 0,
      reservedFba: 0,
      stockFbm: 100,
      stockTotal: 200,
    });
    const history = [
      mk("2026-11-18", "x", 300, 100, "A", "B"),
      mk("2026-11-18", "y", 50, 400, "C", "A"),
      mk("2026-11-25", "x", 330, 90, "A", "B"),
      mk("2026-11-25", "y", 40, 450, "C", "A"),
    ];
    const s = buildSalesSummary(history, DEFAULT_PARAMS);
    expect(s.trend).toEqual([
      { day: "2026-11-18", fba: 300, fbm: 400, total: 700 },
      { day: "2026-11-25", fba: 330, fbm: 450, total: 780 },
    ]);
    expect(s.kpis).toMatchObject({
      salesTotal30: 910,
      delta7Total: 60,
      comparedTo: "2026-11-18",
      productsCatAFba: 1,
      productsCatAFbm: 1,
    });
    expect(s.topA[0]).toMatchObject({ ean: "y", delta7: 40 });
  });
});
