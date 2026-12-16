import { describe, expect, it } from "vitest";
import { generateAlerts } from "./alertsLogic";
import { DEFAULT_PARAMS } from "./salesLogic";

const row = (day: string, ean: string, o: Partial<Record<string, unknown>> = {}) =>
  ({
    id: 0,
    day,
    ean,
    namePl: `Produkt ${ean}`,
    catFba: "A",
    catFbm: "A",
    salesFba30: 300,
    salesFbm30: 300,
    salesTotal30: 600,
    availFba: 400,
    inboundFba: 0,
    reservedFba: 0,
    stockFbm: 900,
    stockTotal: 1300,
    ...o,
  }) as any;

describe("generateAlerts", () => {
  it("pierwszy dzień: podsumowanie + kończący się towar kat. A", () => {
    const a = generateAlerts(
      [row("2026-11-25", "x", { availFba: 50 }), row("2026-11-25", "y")],
      DEFAULT_PARAMS
    );
    expect(a.map(x => x.kind).sort()).toEqual(["low_stock", "summary"]);
    expect(a.find(x => x.kind === "low_stock")).toMatchObject({ ean: "x", severity: "high" });
  });
  it("nie powtarza „kończy się”, gdy produkt był już poniżej progu dzień wcześniej", () => {
    const a = generateAlerts(
      [row("2026-11-25", "x", { availFba: 50 }), row("2026-11-26", "x", { availFba: 40 })],
      DEFAULT_PARAMS
    );
    expect(a.filter(x => x.kind === "low_stock")).toHaveLength(0);
  });
  it("nowa decyzja Wysłać i wzrost sprzedaży w tygodniu", () => {
    const a = generateAlerts(
      [
        row("2026-11-19", "x", { salesFba30: 300, salesTotal30: 600 }),
        row("2026-11-25", "x", { availFba: 400 }),
        row("2026-11-26", "x", { salesFba30: 450, salesTotal30: 750, availFba: 200 }),
      ],
      DEFAULT_PARAMS
    );
    expect(a.map(x => x.kind).sort()).toEqual(["growth", "ship", "summary"]);
    expect(a.find(x => x.kind === "growth")!.body).toContain("25%");
  });
  it("pomija małe produkty i kat. C/D przy zmianach sprzedaży", () => {
    const a = generateAlerts(
      [
        row("2026-11-19", "x", {
          catFba: "C",
          catFbm: "D",
          salesFba30: 40,
          salesFbm30: 10,
          salesTotal30: 50,
        }),
        row("2026-11-26", "x", {
          catFba: "C",
          catFbm: "D",
          salesFba30: 80,
          salesFbm30: 10,
          salesTotal30: 90,
        }),
      ],
      DEFAULT_PARAMS
    );
    expect(a.filter(x => x.kind === "growth")).toHaveLength(0);
  });
});
