import { describe, expect, it } from "vitest";
import {
  allocateRaw,
  defaultTitle,
  orderProgress,
  orderStage,
  roundUp10,
  stageAfterProduction,
  suggestFromShortages,
  type AllocLine,
} from "./ordersLogic";

const line = (o: Partial<AllocLine> & { id: number }): AllocLine => ({
  orderKey: 1,
  priority: false,
  position: o.id,
  total: 0,
  produced: 0,
  rawId: 1,
  weightG: 500,
  ...o,
});

describe("przydział surowca", () => {
  it("babka: 8000 szt. po 500 g, surowca 1250 kg → starczy na 2500, brakuje 2750 kg, pozycja się nie dzieli", () => {
    const a = allocateRaw([line({ id: 1, total: 8000 })], new Map([[1, 1250]])).get(1)!;
    expect(a).toMatchObject({
      remaining: 8000,
      possible: 2500,
      needKg: 4000,
      missingKg: 2750,
      status: "partial",
    });
  });
  it("wspólny surowiec liczony raz, priorytet przed zwykłą pozycją", () => {
    const m = allocateRaw(
      [
        line({ id: 1, total: 1000, weightG: 1000 }),
        line({ id: 2, total: 300, weightG: 3000, priority: true }),
      ],
      new Map([[1, 1500]])
    );
    expect(m.get(2)!.possible).toBe(300); // 900 kg
    expect(m.get(1)!.possible).toBe(600); // zostało 600 kg
  });
  it("starsze zamówienie ma pierwszeństwo, wykonane sztuki nie potrzebują surowca", () => {
    const m = allocateRaw(
      [
        line({ id: 1, orderKey: 2, total: 100 }),
        line({ id: 2, orderKey: 1, total: 100, produced: 40 }),
      ],
      new Map([[1, 40]])
    );
    expect(m.get(2)!).toMatchObject({ remaining: 60, possible: 60 });
    expect(m.get(1)!).toMatchObject({ possible: 20, status: "partial" });
  });
  it("brak stanu, wagi lub surowca = nieznane", () => {
    const m = allocateRaw(
      [
        line({ id: 1, total: 10 }),
        line({ id: 2, total: 10, weightG: null }),
        line({ id: 3, total: 10, rawId: null }),
      ],
      new Map([[1, null]])
    );
    expect(m.get(1)!.reason).toBe("noStock");
    expect(m.get(2)!.reason).toBe("noWeight");
    expect(m.get(3)!.reason).toBe("noRaw");
  });
});

describe("postęp i etapy", () => {
  it("liczy procenty", () => {
    const p = orderProgress([
      {
        total: 100,
        produced: 50,
        alloc: { remaining: 50, possible: 30, needKg: 0, missingKg: 0, status: "partial" },
      },
      { total: 100, produced: 0 },
    ]);
    expect(p).toMatchObject({ producedPct: 25, possiblePct: 15, unknownPct: 50, missingPct: 10 });
  });
  it("etap zamówienia = najwcześniejszy etap pozycji", () => {
    expect(orderStage("szkic", ["wyslane"])).toBe("szkic");
    expect(orderStage("wyslane", ["spakowane", "w_produkcji"])).toBe("w_produkcji");
  });
  it("wykonanie przesuwa etap, ale nie cofa magazynu", () => {
    expect(stageAfterProduction("do_produkcji", 10, 100)).toBe("w_produkcji");
    expect(stageAfterProduction("w_produkcji", 100, 100)).toBe("wyprodukowane");
    expect(stageAfterProduction("spakowane", 100, 100)).toBe("spakowane");
  });
});

describe("z braków", () => {
  it("zaokrągla w górę do dziesiątek i dzieli FBA/FBM", () => {
    expect(roundUp10(1847)).toBe(1850);
    expect(roundUp10(10)).toBe(10);
    expect(
      suggestFromShortages(
        [
          { ean: "1", fbaToShip: 300, fbmToOrder: 1847 },
          { ean: "2", fbaToShip: 50, fbmToOrder: 0 },
          { ean: "3", fbaToShip: 90, fbmToOrder: 41 },
        ],
        true
      )
    ).toEqual([
      { ean: "1", qtyFba: 300, qtyFbm: 1550, total: 1850 },
      { ean: "3", qtyFba: 50, qtyFbm: 0, total: 50 },
    ]);
  });
  it("tytuł z datą", () => {
    const d = new Date(2026, 10, 26);
    expect(defaultTitle(d, [])).toBe("Zamówienie z 26.11");
    expect(defaultTitle(d, ["Zamówienie z 26.11"])).toBe("Zamówienie z 26.11 (2)");
  });
});

describe("brak zgłoszony przez produkcję", () => {
  it("bez ilości: nic nie da się zrobić mimo stanu, surowiec zostaje dla innych", () => {
    const m = allocateRaw(
      [line({ id: 1, total: 100, problem: { qty: null } }), line({ id: 2, total: 100 })],
      new Map([[1, 1000]])
    );
    expect(m.get(1)!).toMatchObject({ status: "problem", possible: 0, missingKg: 50 });
    expect(m.get(2)!).toMatchObject({ status: "ok", possible: 100 });
  });
  it("z ilością: tyle sztuk mniej", () => {
    const a = allocateRaw(
      [line({ id: 1, total: 100, problem: { qty: 30 } })],
      new Map([[1, 1000]])
    ).get(1)!;
    expect(a).toMatchObject({ status: "problem", possible: 70, missingKg: 15 });
  });
});
