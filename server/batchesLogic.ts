import { parseExpiry } from "../shared/expiry";

export type ImportRow = { line: number; ean: string; name: string | null; expDate: string; qty: number };
export type ImportProblem = { line: number; text: string; reason: string };

/**
 * Lista wklejona z Excela (kolumny: EAN, nazwa, termin, ilość – tabulator albo średnik).
 * Nagłówek i puste wiersze są pomijane; te same EAN + termin są sumowane.
 */
export function parseImportText(text: string): { rows: ImportRow[]; problems: ImportProblem[] } {
  const rows = new Map<string, ImportRow>();
  const problems: ImportProblem[] = [];
  text.split(/\r?\n/).forEach((raw, i) => {
    const line = i + 1;
    if (!raw.trim()) return;
    const cols = raw.split(raw.includes("\t") ? "\t" : ";").map(c => c.trim().replace(/^"|"$/g, "").trim());
    const ean = (cols[0] ?? "").replace(/\s/g, "").replace(/^'/, "");
    if (!/^\d{6,14}$/.test(ean)) {
      if (line > 1 || /\d{6,}/.test(raw)) problems.push({ line, text: raw.slice(0, 80), reason: "brak poprawnego kodu EAN w pierwszej kolumnie" });
      return;
    }
    const expDate = parseExpiry(cols[2]);
    if (!expDate) { problems.push({ line, text: raw.slice(0, 80), reason: "nie rozpoznaję terminu ważności" }); return; }
    const qty = Number((cols[3] ?? "").replace(/\s/g, "").replace(",", "."));
    if (!Number.isInteger(qty) || qty < 0) { problems.push({ line, text: raw.slice(0, 80), reason: "ilość musi być liczbą całkowitą" }); return; }
    const key = `${ean}|${expDate}`;
    const prev = rows.get(key);
    if (prev) prev.qty += qty;
    else rows.set(key, { line, ean, name: cols[1] || null, expDate, qty });
  });
  return { rows: Array.from(rows.values()), problems };
}
