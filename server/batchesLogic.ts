import { parseExpiry } from "../shared/expiry";

export type ImportRow = {
  line: number;
  ean: string;
  name: string | null;
  expDate: string;
  qty: number | null;
  note: string | null;
};
export type ImportProblem = { line: number; text: string; reason: string };

export const NOTE_MAX = 300;
const clean = (c: string) => c.trim().replace(/^"|"$/g, "").trim();
export const joinNotes = (parts: Array<string | null | undefined>) => {
  const uniq = Array.from(new Set(parts.map(p => (p ?? "").trim()).filter(Boolean)));
  return uniq.length ? uniq.join(" · ").slice(0, NOTE_MAX) : null;
};

type Cols = {
  ean: number;
  name: number | null;
  date: number;
  qty: number | null;
  skip: Set<number>;
  headers: string[];
};

/** Rozpoznaje kolumny po nagłówku (np. „Kod (EAN)”, „Data ważności”, „Ilość”, „Uwagi”). */
function detectHeader(cells: string[]): Cols | null {
  if (cells.some(c => /^\d{8,}$/.test(c.replace(/\s/g, "")))) return null;
  const low = cells.map(c => c.toLocaleLowerCase("pl-PL"));
  const ean = low.findIndex(c => /ean|kod/.test(c));
  const date = low.findIndex(c => /(data|termin)/.test(c) && !/rw/.test(c));
  if (ean < 0 || date < 0) return null;
  const nameI = low.findIndex(c => /nazwa|produkt/.test(c));
  const qtyI = low.findIndex(
    (c, i) => i !== ean && i !== date && /ilo[śs][ćc]|szt/.test(c) && !/rw/.test(c)
  );
  const skip = new Set(low.flatMap((c, i) => (/^lp\.?$/.test(c.trim()) ? [i] : [])));
  return {
    ean,
    name: nameI >= 0 ? nameI : null,
    date,
    qty: qtyI >= 0 ? qtyI : null,
    skip,
    headers: cells,
  };
}
/** Bez nagłówka: EAN, nazwa, termin, ilość, dalej uwagi. */
const POSITIONAL: Cols = { ean: 0, name: 1, date: 2, qty: 3, skip: new Set(), headers: [] };

/**
 * Lista wklejona z Google Sheets albo Excela (tabulator lub średnik).
 * Wiersze bez daty („-”, puste) są pomijane; te same EAN + termin łączą się (ilości się sumują, uwagi dopisują).
 */
export function parseImportText(text: string): {
  rows: ImportRow[];
  problems: ImportProblem[];
  noDate: number;
} {
  const rows = new Map<string, ImportRow>();
  const problems: ImportProblem[] = [];
  let noDate = 0;
  let cols: Cols | null = null;
  text.split(/\r?\n/).forEach((raw, i) => {
    const line = i + 1;
    if (!raw.trim()) return;
    const cells = raw.split(raw.includes("\t") ? "\t" : ";").map(clean);
    const header = detectHeader(cells);
    if (header) {
      cols = header;
      return;
    }
    const c = cols ?? POSITIONAL;
    const ean = (cells[c.ean] ?? "").replace(/\s/g, "").replace(/^'/, "");
    if (!/^\d{6,14}$/.test(ean)) {
      // Tytuły, legendy i opisy pod tabelą – pomijamy bez zgłaszania, chyba że wiersz wygląda na dane.
      if (/\d{8,}/.test(raw))
        problems.push({
          line,
          text: raw.slice(0, 80),
          reason: "brak poprawnego kodu EAN w kolumnie EAN",
        });
      return;
    }
    const rawDate = cells[c.date] ?? "";
    if (!rawDate || /^[-–—]+$/.test(rawDate)) {
      noDate++;
      return;
    }
    const expDate = parseExpiry(rawDate);
    if (!expDate) {
      problems.push({ line, text: raw.slice(0, 80), reason: `nie rozpoznaję daty „${rawDate}”` });
      return;
    }
    let qty: number | null = null;
    const rawQty = c.qty != null ? (cells[c.qty] ?? "").replace(/\s|szt\.?/gi, "") : "";
    if (rawQty) {
      const n = Number(rawQty.replace(",", "."));
      if (!Number.isInteger(n) || n < 0) {
        problems.push({ line, text: raw.slice(0, 80), reason: "ilość musi być liczbą całkowitą" });
        return;
      }
      qty = n;
    }
    const used = new Set([
      c.ean,
      c.date,
      ...(c.name != null ? [c.name] : []),
      ...(c.qty != null ? [c.qty] : []),
      ...Array.from(c.skip),
    ]);
    const note = joinNotes(
      cells.map((v, k) => {
        if (used.has(k) || !v) return null;
        const h = (c.headers[k] ?? "").trim();
        return /^\d+([.,]\d+)?$/.test(v) && h ? `${h}: ${v}` : v;
      })
    );
    const key = `${ean}|${expDate}`;
    const prev = rows.get(key);
    if (prev) {
      prev.qty = prev.qty == null && qty == null ? null : (prev.qty ?? 0) + (qty ?? 0);
      prev.note = joinNotes([prev.note, note]);
    } else
      rows.set(key, {
        line,
        ean,
        name: c.name != null ? cells[c.name] || null : null,
        expDate,
        qty,
        note,
      });
  });
  return { rows: Array.from(rows.values()), problems, noDate };
}

/** Wartości z Google Sheets API → tekst jak po skopiowaniu z arkusza (tabulatory), żeby użyć tego samego odczytu. */
export function sheetValuesToText(values: unknown[][]): string {
  return values
    .map(row => (row ?? []).map(c => String(c ?? "").replace(/[\t\r\n]+/g, " ")).join("\t"))
    .join("\n");
}

/** ID arkusza z linku albo samo ID. */
export function spreadsheetIdFrom(input: string): string {
  return input.trim().match(/\/d\/([a-zA-Z0-9_-]+)/)?.[1] ?? input.trim();
}
