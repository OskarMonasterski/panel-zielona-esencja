import { describe, expect, it } from "vitest";
import { palletLimit, parseLabelPages, statusFromPacked } from "./labelsLogic";

const fba = (n: number, of: number) =>
  `FBA Karton ${n} von ${of} - 20kg\nABSENDER:\nGrüne Essenz GmbH\nRauschwalder Str. 48 B\n02826 Görlitz\nDeutschland\nEMPFÄNGER:\nAnmelder: Grüne Essenz GmbH\nAmazon - HAJ1\nZur Alten Molkerei 1\n38350 Helmstedt\nDeutschland\nFBA STA (23/11/2026 11:17)-HAJ1 Erstellt: 2026/11/23 12:17 CET (+01)FBA15MYQY5ZDU00000${n}\nEinzelne SKU\n4255751104446-FBA\nMenge 36 MHD 30.08.2029\nAgar 500g 36\nDIESES LABEL NICHT BESCHRIFTEN ODER BEKLEBEN`;
const dhl = (n: number) =>
  `DHL PAKETDHL Packet Label 175mm x 100 mm\nVon/From: Grüne Essenz\nAn/To: Amazon - HAJ1\nZur Alten Molkerei 1\n38350 Helmstedt\nGERMANY\n20 kg 1/1Shipment No.: 0034043506844261290${n}\nReferenz / Shipment Ref: FBA15MYQY5ZDU00000${n}`;

describe("etykiety", () => {
  it("czyta etykietę FBA", () => {
    const r = parseLabelPages([fba(1, 2), fba(2, 2)]);
    expect(r).toMatchObject({
      kind: "fba",
      fbaId: "FBA15MYQY5ZD",
      cartons: 2,
      qtyPerCarton: 36,
      sku: "4255751104446",
      destinationCode: "HAJ1",
      weightKg: 20,
      bestBefore: "30.08.2029",
      labelName: "Agar 500g",
    });
  });
  it("czyta etykiety DHL i łączy je po numerze FBA", () => {
    const r = parseLabelPages([dhl(2), dhl(1)]);
    expect(r).toMatchObject({ kind: "dhl", fbaId: "FBA15MYQY5ZD", count: 2, weightKg: 20 });
  });
  it("nie rozpoznaje obcych PDF", () =>
    expect(parseLabelPages(["Faktura VAT 123"]).kind).toBe("unknown"));
  it("limit palet: poniedziałek 2 auta, dodatkowe auto", () => {
    const s = { perTruck: 12, mondayTrucks: 2, extra: { "2026-12-02": 1 } };
    expect(palletLimit("2026-11-30", s)).toEqual({ trucks: 2, limit: 24 });
    expect(palletLimit("2026-12-01", s)).toEqual({ trucks: 1, limit: 12 });
    expect(palletLimit("2026-12-02", s)).toEqual({ trucks: 2, limit: 24 });
  });
  it("status z liczby spakowanych kartonów", () => {
    expect(statusFromPacked(0, 5)).toBe("zaplanowana");
    expect(statusFromPacked(2, 5)).toBe("w_trakcie");
    expect(statusFromPacked(5, 5)).toBe("spakowana");
  });
});
