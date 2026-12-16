/**
 * Menedżer produktów – logika bez bazy danych (łatwa do testowania):
 * import danych ze starej strony, grupowanie surowców, wykrywanie braków w danych, CSV.
 */

export type OldProduct = {
  ean: string;
  namePl: string;
  nameDe: string;
  qtyPerSet: number;
  cartonQty: number;
  cartonsPerPallet: number;
  weight: number | null;
  unit: string;
  vat: number;
  fba: boolean;
  fbm: boolean;
  rawKg: number | null;
};

const PL_CHARS = /[ąćęłńóśźż]/i;
const DE_HINTS =
  /[äöüß]|\b(und|mit|getrocknet|gemahlen|ganz|geschält|pulver|samen|blüten|tee|nüsse|bohnen|zucker|salz|mehl|flocken|reis|box)\b/i;

/** W starej bazie część produktów ma zamienione nazwy PL i DE – wykrywamy to po znakach i słowach. */
export function namesLookSwapped(namePl: string, nameDe: string) {
  const plLooksGerman = DE_HINTS.test(namePl) && !PL_CHARS.test(namePl);
  const deLooksPolish = PL_CHARS.test(nameDe) && !/[äöüß]/i.test(nameDe);
  return plLooksGerman && deLooksPolish;
}

export function toGrams(weight: number | null, unit: string) {
  if (weight == null || !Number.isFinite(weight) || weight <= 0) return null;
  return unit === "kg" ? Math.round(weight * 1000 * 1000) / 1000 : weight;
}

/** Nazwa surowca = nazwa produktu bez gramatury i opakowania („Gluten pszenny wiadro 3kg” → „Gluten pszenny”). */
export function rawNameFromProduct(namePl: string) {
  return (
    namePl
      .replace(/\(.*?\)/g, " ")
      .replace(/\b\d+([.,]\d+)?\s*(kg|g|ml|l)\b/gi, " ")
      .replace(/\b(wiadro|box|opakowanie|worek)\b/gi, " ")
      .replace(/[,–-]\s*$/, "")
      .replace(/\s+/g, " ")
      .trim() || namePl
  );
}

const firstWord = (s: string) => s.trim().split(/\s+/)[0]?.toLocaleLowerCase("pl-PL") ?? "";

export type PreparedSeed = {
  rawMaterials: Array<{ key: string; name: string; stockKg: number | null }>;
  products: Array<{
    ean: string;
    namePl: string;
    nameDe: string | null;
    qtyPerSet: number;
    unitWeightG: number | null;
    vatRate: number;
    channelFba: boolean;
    channelFbm: boolean;
    cartonQty: number | null;
    cartonsPerPallet: number | null;
    rawKey: string;
    notes: string | null;
  }>;
};

/**
 * Przygotowuje dane ze starej strony:
 * - poprawia zamienione nazwy PL/DE (z adnotacją do sprawdzenia),
 * - łączy produkty w jeden surowiec, gdy mają ten sam stan surowca (kg) i to samo pierwsze słowo nazwy
 *   (np. Kwasek cytrynowy 1 kg / 5 kg / 5 kg wiadro → jeden surowiec 1154 kg).
 */
export function prepareOldSystemSeed(list: OldProduct[]): PreparedSeed {
  const rawByKey = new Map<string, { key: string; name: string; stockKg: number | null }>();
  const products: PreparedSeed["products"] = [];
  for (const p of list) {
    const swapped = namesLookSwapped(p.namePl, p.nameDe);
    const namePl = (swapped ? p.nameDe : p.namePl).trim().replace(/[,\s]+$/, "");
    const nameDe = (swapped ? p.namePl : p.nameDe).trim().replace(/[,\s]+$/, "") || null;
    const groupable = p.rawKg != null && p.rawKg > 0;
    const key = groupable
      ? `kg:${p.rawKg}:${firstWord(namePl)}`
      : `ean:${p.ean}:${products.length}`;
    if (!rawByKey.has(key))
      rawByKey.set(key, { key, name: rawNameFromProduct(namePl), stockKg: p.rawKg });
    const notes: string[] = [];
    if (swapped) notes.push("Nazwy PL/DE były zamienione w starej bazie – sprawdź.");
    products.push({
      ean: p.ean.trim(),
      namePl,
      nameDe,
      qtyPerSet: p.qtyPerSet || 1,
      unitWeightG: toGrams(p.weight, p.unit),
      vatRate: p.vat || 7,
      channelFba: p.fba,
      channelFbm: p.fbm,
      cartonQty: p.cartonQty > 0 ? p.cartonQty : null,
      cartonsPerPallet: p.cartonsPerPallet > 0 ? p.cartonsPerPallet : null,
      rawKey: key,
      notes: notes.join(" ") || null,
    });
  }
  return { rawMaterials: Array.from(rawByKey.values()), products };
}

export type ProductIssue =
  | "noName"
  | "noEan"
  | "noWeight"
  | "noCarton"
  | "noPallet"
  | "noRawStock"
  | "duplicateEan"
  | "noNameDe"
  | "checkNames";
export const ISSUE_LABELS: Record<ProductIssue, string> = {
  noName: "Brak nazwy PL",
  noEan: "Brak EAN",
  noWeight: "Brak wagi",
  noCarton: "Brak szt./karton",
  noPallet: "Brak kartonów/paletę",
  noRawStock: "Brak stanu surowca",
  duplicateEan: "Duplikat EAN",
  noNameDe: "Brak nazwy DE",
  checkNames: "Sprawdź nazwy",
};

/** Braki w danych produktu – pokazywane jako znaczniki „Do uzupełnienia”. */
export function productIssues(
  p: {
    ean: string;
    namePl: string;
    nameDe: string | null;
    unitWeightG: number | null;
    cartonQty: number | null;
    cartonsPerPallet: number | null;
    channelFba: boolean;
    notes: string | null;
  },
  raw: { stockKg: number | null } | undefined,
  duplicateEans: Set<string>
): ProductIssue[] {
  const out: ProductIssue[] = [];
  if (!p.namePl.trim()) out.push("noName");
  if (!p.ean.trim()) out.push("noEan");
  if (!p.unitWeightG) out.push("noWeight");
  if (p.channelFba && !p.cartonQty) out.push("noCarton");
  if (p.channelFba && !p.cartonsPerPallet) out.push("noPallet");
  if (!raw || raw.stockKg == null) out.push("noRawStock");
  if (p.ean.trim() && duplicateEans.has(p.ean)) out.push("duplicateEan");
  if (!p.nameDe) out.push("noNameDe");
  if (p.notes?.includes("zamienione")) out.push("checkNames");
  return out;
}

/** Ile sztuk produktu da się zrobić z surowca na stanie. */
/** Zmiana procentowa miesiąc do miesiąca (null, gdy poprzedni miesiąc = 0). */
export function monthChanges(values: number[]) {
  return values.map((v, i) =>
    i === 0 || !values[i - 1] ? null : Math.round(((v - values[i - 1]) / values[i - 1]) * 1000) / 10
  );
}

/** Zużycie surowca: kg w 30 dni = sprzedaż 30 dni × waga sztuki; na ile dni wystarczy stan. */
export function rawUsage(
  stockKg: number | null,
  items: Array<{ sales30: number | null; unitWeightG: number | null }>
) {
  const usage30Kg =
    Math.round(
      items.reduce((s, it) => s + ((it.sales30 ?? 0) * (it.unitWeightG ?? 0)) / 1000, 0) * 10
    ) / 10;
  const coverageDays =
    stockKg == null || usage30Kg <= 0 ? null : Math.floor(stockKg / (usage30Kg / 30));
  return { usage30Kg, coverageDays };
}

/** Łączenie surowców: stany się sumują (puste pomijamy; wszystkie puste = brak stanu). */
export function mergedStock(stocks: Array<number | null>) {
  const known = stocks.filter((s): s is number => s != null);
  return known.length ? Math.round(known.reduce((a, b) => a + b, 0) * 1000) / 1000 : null;
}

export function unitsFromRaw(stockKg: number | null, unitWeightG: number | null) {
  if (stockKg == null || !unitWeightG) return null;
  return Math.floor((stockKg * 1000) / unitWeightG);
}

/* ---------- CSV (separator „;”, kodowanie UTF-8 z BOM – otwiera się poprawnie w Excelu) ---------- */
export const CSV_COLUMNS = [
  ["ean", "EAN"],
  ["namePl", "Nazwa PL"],
  ["nameDe", "Nazwa DE"],
  ["qtyPerSet", "Szt. w zestawie"],
  ["unitWeightG", "Waga 1 szt. (g)"],
  ["vatRate", "VAT %"],
  ["channelFba", "FBA (tak/nie)"],
  ["channelFbm", "FBM (tak/nie)"],
  ["cartonQty", "Szt. w kartonie"],
  ["cartonsPerPallet", "Kartonów na palecie"],
  ["rawMaterial", "Surowiec"],
  ["rawStockKg", "Stan surowca (kg)"],
  ["status", "Status"],
  ["orderBlocked", "Wstrzymane zamawianie (tak/nie)"],
  ["orderBlockReason", "Powód wstrzymania"],
  ["notes", "Uwagi"],
] as const;

export function toCsv(rows: Array<Record<string, unknown>>) {
  const esc = (v: unknown) => {
    const s = v == null ? "" : typeof v === "boolean" ? (v ? "tak" : "nie") : String(v);
    return /[";\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return (
    "﻿" +
    [
      CSV_COLUMNS.map(c => c[1]).join(";"),
      ...rows.map(r => CSV_COLUMNS.map(c => esc(r[c[0]])).join(";")),
    ].join("\r\n")
  );
}

/** Parser CSV (obsługuje „;” lub „,”, cudzysłowy, nagłówki po polsku lub technicznie). */
export function parseCsv(text: string) {
  const clean = text.replace(/^﻿/, "");
  const firstLine = clean.split(/\r?\n/, 1)[0] ?? "";
  const sep =
    (firstLine.match(/;/g)?.length ?? 0) >= (firstLine.match(/,/g)?.length ?? 0) ? ";" : ",";
  const rows: string[][] = [];
  let row: string[] = [],
    cell = "",
    quoted = false;
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (quoted) {
      if (ch === '"' && clean[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === sep) {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && clean[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += ch;
  }
  if (cell || row.length) {
    row.push(cell);
    rows.push(row);
  }
  const header = (rows.shift() ?? []).map(h => h.trim().toLocaleLowerCase("pl-PL"));
  const keyFor = (h: string) =>
    CSV_COLUMNS.find(c => c[1].toLocaleLowerCase("pl-PL") === h || c[0].toLowerCase() === h)?.[0];
  const keys = header.map(keyFor);
  return rows
    .filter(r => r.some(c => c.trim()))
    .map(r => {
      const o: Record<string, string> = {};
      keys.forEach((k, i) => {
        if (k) o[k] = (r[i] ?? "").trim();
      });
      return o;
    });
}

const num = (v: string | undefined) => {
  if (v == null || v.trim() === "") return undefined;
  const n = Number(v.replace(/\s/g, "").replace(",", "."));
  return Number.isFinite(n) ? n : undefined;
};
const bool = (v: string | undefined) =>
  v == null || v === "" ? undefined : /^(tak|t|1|yes|true|x)$/i.test(v.trim());

/** Wiersz CSV → zmiany produktu (tylko wypełnione pola). */
export function csvRowToProduct(r: Record<string, string>) {
  return {
    ean: r.ean?.trim() || undefined,
    namePl: r.namePl?.trim() || undefined,
    nameDe: r.nameDe?.trim() || undefined,
    qtyPerSet: num(r.qtyPerSet),
    unitWeightG: num(r.unitWeightG),
    vatRate: num(r.vatRate),
    channelFba: bool(r.channelFba),
    channelFbm: bool(r.channelFbm),
    cartonQty: num(r.cartonQty),
    cartonsPerPallet: num(r.cartonsPerPallet),
    rawMaterial: r.rawMaterial?.trim() || undefined,
    rawStockKg: num(r.rawStockKg),
    orderBlocked: bool(r.orderBlocked),
    orderBlockReason: r.orderBlockReason?.trim() || undefined,
    notes: r.notes?.trim() || undefined,
  };
}

/* ---------- Własne listy statusów (powody wstrzymania, dostępność surowca) ---------- */
export type SupplyTone = "red" | "orange" | "blue" | "green" | "gray";
export type SupplyStatus = { id: string; label: string; tone: SupplyTone };
export const DEFAULT_SUPPLY_STATUSES: SupplyStatus[] = [
  { id: "brak", label: "Brak towaru", tone: "red" },
  { id: "dostawa", label: "W dostawie", tone: "blue" },
  { id: "problem", label: "Problem z towarem", tone: "orange" },
];
export function slugId(label: string, taken: string[]) {
  const base =
    label
      .toLocaleLowerCase("pl-PL")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/ł/g, "l")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 30) || "status";
  let id = base,
    i = 2;
  while (taken.includes(id)) id = `${base}-${i++}`;
  return id;
}

/** Dopasowanie nazw surowców (Subiekt ↔ panel): normalizacja i podobieństwo par liter (0–1). */
export const normRawName = (s: string) =>
  s
    .toLocaleLowerCase("pl-PL")
    .replace(/\(.*?\)/g, " ")
    .replace(/\b(nz|ss)\b/g, " ")
    .replace(/[^a-ząćęłńóśźż0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
export function nameSimilarity(a: string, b: string) {
  const x = normRawName(a),
    y = normRawName(b);
  if (!x || !y) return 0;
  if (x === y) return 1;
  const grams = (s: string) => {
    const g = new Map<string, number>();
    for (let i = 0; i < s.length - 1; i++) {
      const k = s.slice(i, i + 2);
      g.set(k, (g.get(k) ?? 0) + 1);
    }
    return g;
  };
  const gx = grams(x),
    gy = grams(y);
  let inter = 0;
  gx.forEach((n, k) => {
    inter += Math.min(n, gy.get(k) ?? 0);
  });
  const dice = (2 * inter) / (Math.max(1, x.length - 1) + Math.max(1, y.length - 1));
  // Premia, gdy jedna nazwa zawiera drugą (np. „Garam Masala Premium” ↔ „Garam Masala”).
  return Math.min(0.99, x.includes(y) || y.includes(x) ? Math.max(dice, 0.85) : dice);
}
