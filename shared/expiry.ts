/** Terminy ważności – wspólna logika strony i serwera (daty, statusy). */

export type ExpiryStatus = "exp" | "m1" | "m2" | "m3" | "ok";

/** Progi jak w legendzie arkusza „Daty ważności”: 1 / 2 / 3 miesiące do końca terminu. */
export const EXPIRY_STATUS: Record<ExpiryStatus, { label: string; action: string }> = {
  exp: { label: "Po terminie", action: "ściągnąć ze stanu" },
  m1: { label: "Do 1 miesiąca", action: "ściągnąć ze stanu" },
  m2: { label: "Do 2 miesięcy", action: "przeanalizować sprzedaż" },
  m3: { label: "Do 3 miesięcy", action: "krótka data – info na stronie" },
  ok: { label: "Powyżej 3 miesięcy", action: "normalna sprzedaż" },
};
export const EXPIRY_ORDER: ExpiryStatus[] = ["exp", "m1", "m2", "m3", "ok"];

const pad = (n: number) => String(n).padStart(2, "0");
/** Data lokalna jako RRRR-MM-DD (bez przesunięcia strefy, które daje toISOString). */
export const isoLocal = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

function make(y: number, m: number, d: number): string | null {
  const x = new Date(y, m - 1, d);
  if (x.getFullYear() !== y || x.getMonth() !== m - 1 || x.getDate() !== d) return null;
  if (y < 2000 || y > 2099) return null;
  return isoLocal(x);
}
const year = (s: string) => (s.length === 2 ? 2000 + Number(s) : Number(s));
const endOfMonth = (y: number, m: number) => (m >= 1 && m <= 12 ? make(y, m, new Date(y, m, 0).getDate()) : null);

/**
 * Termin wpisany skrótem → RRRR-MM-DD albo null.
 * 311226, 31122026, 31.12.26, 31.12.2026, 31-12-2026, 2026-12-31;
 * sam miesiąc i rok (1226, 12.26, 12/2026) = ostatni dzień miesiąca (jak „najlepiej spożyć przed końcem”).
 */
export function parseExpiry(input: string | null | undefined): string | null {
  const s = String(input ?? "").trim();
  if (!s) return null;
  let m: RegExpMatchArray | null;
  if ((m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/))) return make(+m[1], +m[2], +m[3]);
  if ((m = s.match(/^(\d{1,2})[.\/\- ](\d{1,2})[.\/\- ](\d{2}|\d{4})$/))) return make(year(m[3]), +m[2], +m[1]);
  if ((m = s.match(/^(\d{1,2})[.\/\- ](\d{2}|\d{4})$/))) return endOfMonth(year(m[2]), +m[1]);
  if (!/^\d+$/.test(s)) return null;
  if (s.length === 8) return make(+s.slice(4), +s.slice(2, 4), +s.slice(0, 2));
  if (s.length === 6) return make(2000 + +s.slice(4), +s.slice(2, 4), +s.slice(0, 2));
  if (s.length === 4) return endOfMonth(2000 + +s.slice(2), +s.slice(0, 2));
  return null;
}

/**
 * Pisanie daty DD.MM.RRRR: kropki dopisują się same (31122026 → 31.12.2026),
 * a kropka po jednej cyfrze dopisuje zero (1.2.2027 → 01.02.2027).
 */
export function formatDateTyping(raw: string): string {
  const seg = ["", "", ""];
  let i = 0;
  for (const ch of raw) {
    if (/\d/.test(ch)) {
      if (i < 2 && seg[i].length === 2) i++;
      if (seg[i].length < (i === 2 ? 4 : 2)) seg[i] += ch;
    } else if (/[.,\-\/ ]/.test(ch) && i < 2 && seg[i]) {
      seg[i] = seg[i].padStart(2, "0");
      i++;
    }
  }
  return seg[0] + (i >= 1 ? `.${seg[1]}` : "") + (i >= 2 ? `.${seg[2]}` : "");
}

/** Ile dni zostało do terminu (ujemne = po terminie). */
export function daysLeft(expDate: string, today: string): number {
  const [y1, m1, d1] = expDate.split("-").map(Number);
  const [y2, m2, d2] = today.split("-").map(Number);
  return Math.round((Date.UTC(y1, m1 - 1, d1) - Date.UTC(y2, m2 - 1, d2)) / 86_400_000);
}

export function expiryStatus(days: number): ExpiryStatus {
  return days < 0 ? "exp" : days <= 30 ? "m1" : days <= 60 ? "m2" : days <= 90 ? "m3" : "ok";
}

/** „za 12 dni”, „dziś”, „3 dni po terminie”. */
export function daysText(days: number): string {
  if (days === 0) return "dziś";
  if (days === 1) return "jutro";
  if (days === -1) return "1 dzień po terminie";
  return days < 0 ? `${-days} dni po terminie` : `za ${days} dni`;
}

/** RRRR-MM-DD → DD.MM.RRRR */
export const plDate = (iso: string) => { const [y, m, d] = iso.split("-"); return `${d}.${m}.${y}`; };

/** Czy partia była sprawdzana w miesiącu podanego dnia (RRRR-MM-DD). */
export const checkedThisMonth = (checkedDay: string | null | undefined, today: string) => !!checkedDay && checkedDay.slice(0, 7) === today.slice(0, 7);
