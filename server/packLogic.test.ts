import { describe, expect, it } from "vitest";
import { expectedSeconds, secPerCarton, statsByPerson } from "./packLogic";

const S = (who: string, productId: number, cartons: number | null, seconds: number | null) => ({
  who,
  productId,
  cartons,
  seconds,
});
describe("czas pakowania", () => {
  it("średnia na karton pomija sesje bez kartonów i zbyt krótkie", () => {
    expect(
      secPerCarton([S("a", 1, 10, 600), S("a", 1, 0, 300), S("a", 1, 5, 2), S("b", 1, 10, 1200)])
    ).toBe(90);
  });
  it("oczekiwany czas: produkt (min. 2 sesje), inaczej ogólnie", () => {
    expect(expectedSeconds(10, 60, 2, 100)).toBe(600);
    expect(expectedSeconds(10, 60, 1, 100)).toBe(1000);
    expect(expectedSeconds(0, 60, 5, 100)).toBeNull();
    expect(expectedSeconds(3, null, 0, null)).toBeNull();
  });
  it("statystyki na osobę", () => {
    const r = statsByPerson([S("Kasia", 1, 10, 600), S("Kasia", 2, 20, 1200), S("Ola", 1, 5, 600)]);
    expect(r[0]).toMatchObject({ who: "Kasia", cartons: 30, secPerCarton: 60, perHour: 60 });
    expect(r[1]).toMatchObject({ who: "Ola", secPerCarton: 120, perHour: 30 });
  });
});
