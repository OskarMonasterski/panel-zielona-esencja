import { describe, expect, it } from "vitest";
import { daysLeft, daysText, expiryStatus, parseExpiry, checkedThisMonth, formatDateTyping } from "../shared/expiry";
import { parseImportText } from "./batchesLogic";

describe("terminy – wpisywanie daty", () => {
  it("rozumie skróty z magazynu", () => {
    expect(parseExpiry("311226")).toBe("2026-12-31");
    expect(parseExpiry("31122026")).toBe("2026-12-31");
    expect(parseExpiry("31.12.26")).toBe("2026-12-31");
    expect(parseExpiry("1.2.2027")).toBe("2027-02-01");
    expect(parseExpiry("2027-03-15")).toBe("2027-03-15");
    expect(parseExpiry("31/12/2026")).toBe("2026-12-31");
  });
  it("sam miesiąc i rok = koniec miesiąca", () => {
    expect(parseExpiry("1226")).toBe("2026-12-31");
    expect(parseExpiry("02.28")).toBe("2028-02-29");
    expect(parseExpiry("2/2027")).toBe("2027-02-28");
  });
  it("odrzuca błędne daty", () => {
    expect(parseExpiry("310226")).toBeNull();
    expect(parseExpiry("1326")).toBeNull();
    expect(parseExpiry("abc")).toBeNull();
    expect(parseExpiry("")).toBeNull();
    expect(parseExpiry("12345")).toBeNull();
  });
});

describe("terminy – pole daty", () => {
  it("dokłada kropki przy pisaniu", () => {
    const typing = (keys: string) => { let v = ""; for (const k of keys) v = formatDateTyping(v + k); return v; };
    expect(typing("31122026")).toBe("31.12.2026");
    expect(typing("31.12.2026")).toBe("31.12.2026");
    expect(typing("1.2.2027")).toBe("01.02.2027");
    expect(typing("311220269")).toBe("31.12.2026");
    expect(typing("31")).toBe("31");
    expect(typing("311")).toBe("31.1");
    expect(formatDateTyping("31.")).toBe("31.");
    expect(formatDateTyping("31-12-2026")).toBe("31.12.2026");
    expect(parseExpiry(typing("31122026"))).toBe("2026-12-31");
    expect(parseExpiry("09.2029")).toBe("2029-09-30");
  });
});

describe("terminy – statusy", () => {
  it("liczy dni i progi", () => {
    expect(daysLeft("2026-12-31", "2026-12-11")).toBe(20);
    expect(daysLeft("2026-12-10", "2026-12-11")).toBe(-1);
    expect(daysLeft("2027-03-29", "2026-12-11")).toBe(108);
    expect(expiryStatus(-1)).toBe("exp");
    expect(expiryStatus(0)).toBe("d7");
    expect(expiryStatus(7)).toBe("d7");
    expect(expiryStatus(8)).toBe("d30");
    expect(expiryStatus(30)).toBe("d30");
    expect(expiryStatus(60)).toBe("d60");
    expect(expiryStatus(61)).toBe("ok");
    expect(daysText(-3)).toBe("3 dni po terminie");
    expect(daysText(0)).toBe("dziś");
  });
  it("kontrola w tym miesiącu", () => {
    expect(checkedThisMonth("2026-12-01", "2026-12-11")).toBe(true);
    expect(checkedThisMonth("2026-11-30", "2026-12-11")).toBe(false);
    expect(checkedThisMonth(null, "2026-12-11")).toBe(false);
  });
});

describe("terminy – import z Excela", () => {
  it("czyta kolumny z tabulatorem, pomija nagłówek i sumuje duplikaty", () => {
    const r = parseImportText("EAN\tNazwa\tTermin\tIlość\n4255751101438\tBabka 500g\t31.12.2026\t24\n4255751101438\tBabka 500g\t311226\t6\n\n4255751101186\tGluten\t1227\t10");
    expect(r.problems).toEqual([]);
    expect(r.rows).toEqual([
      { line: 2, ean: "4255751101438", name: "Babka 500g", expDate: "2026-12-31", qty: 30 },
      { line: 5, ean: "4255751101186", name: "Gluten", expDate: "2027-12-31", qty: 10 },
    ]);
  });
  it("zgłasza złe wiersze ze średnikiem", () => {
    const r = parseImportText("4255751101438;Babka;32.12.2026;5\nxyz;a;b;c\n4255751101186;Gluten;31.12.2026;pięć");
    expect(r.rows).toEqual([]);
    expect(r.problems.map(p => [p.line, p.reason])).toEqual([
      [1, "nie rozpoznaję terminu ważności"],
      [2, "brak poprawnego kodu EAN w pierwszej kolumnie"],
      [3, "ilość musi być liczbą całkowitą"],
    ]);
  });
});
