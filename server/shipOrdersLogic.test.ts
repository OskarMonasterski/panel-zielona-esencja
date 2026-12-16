import { describe, expect, it } from "vitest";
import { linesToShip } from "./shipOrdersLogic";

const L = (id: number, orderId: number, productId: number, qtyFba: number, stage = "przyjete") => ({
  id,
  orderId,
  productId,
  qtyFba,
  stage,
});

describe("linesToShip", () => {
  it("bierze pozycje od najstarszego zamówienia, dopóki starcza sztuk", () => {
    const r = linesToShip(new Map([[1, 150]]), [L(3, 9, 1, 100), L(1, 5, 1, 100), L(2, 7, 1, 100)]);
    expect(r.map(l => l.id)).toEqual([1, 2]);
  });
  it("pomija pozycje jeszcze w produkcji, już wysłane i bez ilości na FBA", () => {
    const r = linesToShip(new Map([[1, 999]]), [
      L(1, 1, 1, 10, "wyprodukowane"),
      L(2, 1, 1, 10, "wyslane"),
      L(3, 1, 1, 0),
      L(4, 1, 1, 10, "spakowane"),
    ]);
    expect(r.map(l => l.id)).toEqual([4]);
  });
  it("nie rusza innych produktów", () => {
    expect(linesToShip(new Map([[1, 50]]), [L(1, 1, 2, 10)])).toEqual([]);
  });
});
