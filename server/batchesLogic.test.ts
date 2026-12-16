import { describe, expect, it } from "vitest";
import {
  daysLeft,
  daysText,
  expiryStatus,
  parseExpiry,
  checkedThisMonth,
  formatDateTyping,
} from "../shared/expiry";
import { parseImportText, sheetValuesToText, spreadsheetIdFrom } from "./batchesLogic";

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
    const typing = (keys: string) => {
      let v = "";
      for (const k of keys) v = formatDateTyping(v + k);
      return v;
    };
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

describe("terminy – import z arkusza", () => {
  it("bez nagłówka: EAN, nazwa, termin, ilość, uwagi; sumuje duplikaty", () => {
    const r = parseImportText(
      "4255751101438\tBabka 500g\t31.12.2026\t24\n4255751101438\tBabka 500g\t31.12.2026\t6\tpromka\n\n4255751101186\tGluten\t12.2027\t"
    );
    expect(r.problems).toEqual([]);
    expect(r.rows).toEqual([
      {
        line: 1,
        ean: "4255751101438",
        name: "Babka 500g",
        expDate: "2026-12-31",
        qty: 30,
        note: "promka",
      },
      {
        line: 4,
        ean: "4255751101186",
        name: "Gluten",
        expDate: "2027-12-31",
        qty: null,
        note: null,
      },
    ]);
  });
  it("arkusz „Daty ważności”: kolumny po nagłówku, uwagi z kilku kolumn, wiersze bez daty pominięte", () => {
    const sheet = [
      "Lista produktów wg terminów ważności — rosnąco ",
      "Lp.\tKod (EAN)\tData ważności\tIlość zrobionmych RW  \tInformacja czy ściągnięte ze stanu \tUwagi\tE.K",
      "28\t4255751105566\t17.01.2027\t\t\t30 szt. z krótkim terminem reszta z 24.05.2027\tpromka do 31.12 - potem RW\t\tpilnować dluższych terminów",
      "33\t4255751103982\t16.03.2027",
      "2\t4255751107102\t31.08.2026\t5\tzrobione RW",
      "36\t4255751106075\t-\t\t\tByło robione RW",
      "",
      "Legenda – kontrola terminów ważności",
      "Czerwony — ok. 1 miesiąc do końca terminu: produkt od razu ściągam ze stanu.",
    ].join("\n");
    const r = parseImportText(sheet);
    expect(r.problems).toEqual([]);
    expect(r.noDate).toBe(1);
    expect(r.rows).toEqual([
      {
        line: 3,
        ean: "4255751105566",
        name: null,
        expDate: "2027-01-17",
        qty: null,
        note: "30 szt. z krótkim terminem reszta z 24.05.2027 · promka do 31.12 - potem RW · pilnować dluższych terminów",
      },
      { line: 4, ean: "4255751103982", name: null, expDate: "2027-03-16", qty: null, note: null },
      {
        line: 5,
        ean: "4255751107102",
        name: null,
        expDate: "2026-08-31",
        qty: null,
        note: "Ilość zrobionmych RW: 5 · zrobione RW",
      },
    ]);
  });
  it("zgłasza złe wiersze ze średnikiem", () => {
    const r = parseImportText(
      "4255751101438;Babka;32.12.2026;5\n4255751101186;Gluten;31.12.2026;pięć"
    );
    expect(r.rows).toEqual([]);
    expect(r.problems.map(p => [p.line, p.reason])).toEqual([
      [1, "nie rozpoznaję daty „32.12.2026”"],
      [2, "ilość musi być liczbą całkowitą"],
    ]);
  });
});

describe("terminy – odczyt z Google Sheets API", () => {
  it("wartości z API czyta tak samo jak wklejony tekst", () => {
    const values = [
      ["Lista produktów wg terminów ważności — rosnąco "],
      [
        "Lp.",
        "Kod (EAN)",
        "Data ważności",
        "Ilość zrobionmych RW  ",
        "Informacja czy ściągnięte ze stanu ",
        "Uwagi",
        "E.K",
      ],
      [
        "50",
        "4255751104668",
        "24.01.2027",
        "",
        "",
        "",
        "promka przedlużona do 10.01.2027 - potem RW\ni nie zamawiamy",
      ],
      ["5", "4255751106495", "-", "", "", "Nie ma na stanie"],
      [],
      ["Legenda"],
    ];
    const r = parseImportText(sheetValuesToText(values));
    expect(r.noDate).toBe(1);
    expect(r.rows).toEqual([
      {
        line: 3,
        ean: "4255751104668",
        name: null,
        expDate: "2027-01-24",
        qty: null,
        note: "promka przedlużona do 10.01.2027 - potem RW i nie zamawiamy",
      },
    ]);
  });
  it("ID arkusza z linku", () => {
    expect(
      spreadsheetIdFrom(
        "https://docs.google.com/spreadsheets/d/1lwlSxnVHNEeFAuscofbxjFf1kcHmxrj_QfQjdH18HwA/edit?gid=0"
      )
    ).toBe("1lwlSxnVHNEeFAuscofbxjFf1kcHmxrj_QfQjdH18HwA");
    expect(spreadsheetIdFrom(" abc123456789 ")).toBe("abc123456789");
  });
});

import { checkSummary, checkTitle, needsReminder } from "./expiryChecksLogic";
describe("kontrole terminów", () => {
  it("tytuł i podsumowanie", () => {
    expect(checkTitle("2026-12")).toBe("Kontrola – grudzień 2026");
    expect(checkTitle("2027-01", 2)).toBe("Kontrola – styczeń 2027 (2)");
    expect(checkSummary(["ok", "ok", "zeszlo", null, "dodano", "korekta", "nowa_data"])).toEqual({
      total: 7,
      checked: 6,
      ok: 2,
      korekta: 1,
      zeszlo: 1,
      nowa_data: 1,
      dodano: 1,
      niesprawdzone: 1,
    });
  });
  it("przypomnienie od 20. dnia, gdy nie ma zakończonej kontroli", () => {
    expect(needsReminder(19, false)).toBe(false);
    expect(needsReminder(20, false)).toBe(true);
    expect(needsReminder(28, true)).toBe(false);
  });
});
