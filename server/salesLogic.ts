/**
 * Logika modułu Sprzedaż: parsowanie arkusza „Braki” (zakładki Historia i Ustawienia)
 * oraz obliczenia decyzji FBA/FBM – te same wzory co w zakładkach FBA i FBM arkusza.
 */
import type { InsertSalesHistoryRow, SalesHistoryRow } from "../drizzle/schema";

export type SalesParams = {
  periodDays: number; // Okres sprzedaży (dni)
  fbmReorderDays: number; // FBM: punkt zamówienia (dni zapasu)
  fbmTargetDays: number; // FBM: zapas docelowy (dni)
  fbmAddFbaShipment: boolean; // FBM: doliczać wysyłkę na FBA
  fbaTargetDays: number; // FBA: zapas docelowy na Amazonie (dni)
  fbaThresholdDays: number; // FBA: próg wysyłki (dni)
};

export const DEFAULT_PARAMS: SalesParams = {
  periodDays: 30,
  fbmReorderDays: 45,
  fbmTargetDays: 60,
  fbmAddFbaShipment: true,
  fbaTargetDays: 35,
  fbaThresholdDays: 23,
};

export function toNumber(value: unknown) {
  if (typeof value === "number") return Number.isFinite(value) ? value : 0;
  const cleaned = String(value ?? "")
    .replace(/[\s ]/g, "")
    .replace("%", "")
    .replace(",", ".");
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? parsed : 0;
}

/** Data z arkusza: "2026-11-25", "25.11.2026" lub numer seryjny Google Sheets. */
export function parseDay(value: unknown): string | null {
  if (typeof value === "number" && value > 30000) {
    const date = new Date(Date.UTC(1899, 11, 30) + value * 86_400_000);
    return date.toISOString().slice(0, 10);
  }
  const text = String(value ?? "").trim();
  let m = text.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`;
  m = text.match(/^(\d{1,2})[./](\d{1,2})[./](\d{4})/);
  if (m) return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  return null;
}

const category = (value: unknown) => {
  const text = String(value ?? "")
    .trim()
    .toUpperCase();
  return ["A", "B", "C", "D"].includes(text) ? text : null;
};

const HEADER_KEYS: Record<string, keyof InsertSalesHistoryRow> = {
  data: "day",
  ean: "ean",
  "produkt (pl)": "namePl",
  "kat. fba": "catFba",
  "kat. fbm": "catFbm",
  "sprzedaż fba 30 dni": "salesFba30",
  "sprzedaż fbm 30 dni": "salesFbm30",
  "sprzedaż razem 30 dni": "salesTotal30",
  "dostępne fba": "availFba",
  "w drodze fba": "inboundFba",
  "rezerwacje fba": "reservedFba",
  "stan magazyn (fbm)": "stockFbm",
  "stan razem": "stockTotal",
};

/** Zakładka Historia → wiersze do bazy. Kolumny rozpoznawane po nagłówkach (kolejność może się zmienić). */
export function parseHistory(values: unknown[][]): InsertSalesHistoryRow[] {
  if (!values.length) return [];
  const header = values[0].map(cell =>
    String(cell ?? "")
      .trim()
      .toLocaleLowerCase("pl-PL")
  );
  const index = new Map<keyof InsertSalesHistoryRow, number>();
  header.forEach((name, i) => {
    const key = HEADER_KEYS[name];
    if (key) index.set(key, i);
  });
  for (const required of ["day", "ean", "namePl"] as const) {
    if (!index.has(required))
      throw new Error(
        `W zakładce Historia brakuje kolumny „${Object.keys(HEADER_KEYS).find(k => HEADER_KEYS[k] === required)}”.`
      );
  }
  const get = (row: unknown[], key: keyof InsertSalesHistoryRow) => {
    const i = index.get(key);
    return i === undefined ? undefined : row[i];
  };
  const rows: InsertSalesHistoryRow[] = [];
  for (const row of values.slice(1)) {
    const day = parseDay(get(row, "day"));
    const ean = String(get(row, "ean") ?? "").trim();
    if (!day || !ean) continue;
    const fba = Math.round(toNumber(get(row, "salesFba30")));
    const fbm = Math.round(toNumber(get(row, "salesFbm30")));
    const avail = Math.round(toNumber(get(row, "availFba")));
    const inbound = Math.round(toNumber(get(row, "inboundFba")));
    const stockFbm = Math.round(toNumber(get(row, "stockFbm")));
    rows.push({
      day,
      ean,
      namePl: String(get(row, "namePl") ?? "").trim() || ean,
      catFba: category(get(row, "catFba")),
      catFbm: category(get(row, "catFbm")),
      salesFba30: fba,
      salesFbm30: fbm,
      salesTotal30: index.has("salesTotal30")
        ? Math.round(toNumber(get(row, "salesTotal30")))
        : fba + fbm,
      availFba: avail,
      inboundFba: inbound,
      reservedFba: Math.round(toNumber(get(row, "reservedFba"))),
      stockFbm,
      stockTotal: index.has("stockTotal")
        ? Math.round(toNumber(get(row, "stockTotal")))
        : avail + inbound + stockFbm,
    });
  }
  return rows;
}

/** Zakładka Ustawienia → parametry obliczeń (brakujące wartości = domyślne z arkusza). */
export function parseSettings(values: unknown[][]): SalesParams {
  const params = { ...DEFAULT_PARAMS };
  for (const row of values) {
    const name = String(row[0] ?? "")
      .trim()
      .toLocaleLowerCase("pl-PL");
    const raw = row[1];
    if (!name || raw === undefined || raw === "") continue;
    if (name.startsWith("okres sprzedaży")) params.periodDays = toNumber(raw) || params.periodDays;
    else if (name.startsWith("fbm: punkt zamówienia"))
      params.fbmReorderDays = toNumber(raw) || params.fbmReorderDays;
    else if (name.startsWith("fbm: zapas docelowy"))
      params.fbmTargetDays = toNumber(raw) || params.fbmTargetDays;
    else if (name.startsWith("fbm: doliczać"))
      params.fbmAddFbaShipment = String(raw).trim().toUpperCase() !== "NIE";
    else if (name.startsWith("fba: zapas docelowy"))
      params.fbaTargetDays = toNumber(raw) || params.fbaTargetDays;
    else if (name.startsWith("fba: próg wysyłki"))
      params.fbaThresholdDays = toNumber(raw) || params.fbaThresholdDays;
  }
  return params;
}

const coverage = (stock: number, daily: number) => (daily > 0 ? Math.round(stock / daily) : null);
// Arkusz zaokrągla zapasy i progi w górę (ZAOKR.GÓRA); epsilon chroni przed błędami zmiennoprzecinkowymi.
const ceil = (value: number) => Math.ceil(value - 1e-9);

/** Decyzje dla jednego produktu – zgodnie z formułami zakładek FBA i FBM. */
export function computeProduct(
  row: Pick<SalesHistoryRow, "salesFba30" | "salesFbm30" | "availFba" | "inboundFba" | "stockFbm">,
  params: SalesParams
) {
  const dailyFba = row.salesFba30 / params.periodDays;
  const dailyFbm = row.salesFbm30 / params.periodDays;
  const onAmazon = row.availFba + row.inboundFba;
  const fbaTarget = ceil(dailyFba * params.fbaTargetDays);
  const fbaThreshold = ceil(dailyFba * params.fbaThresholdDays);
  const fbaToShip = Math.max(0, fbaTarget - onAmazon);
  const fbaDecision =
    dailyFba > 0 && onAmazon < fbaThreshold ? ("Wysłać" as const) : ("Ok" as const);
  const fbmReorderPoint = ceil(dailyFbm * params.fbmReorderDays);
  const fbmTarget = ceil(dailyFbm * params.fbmTargetDays);
  // Poza arkuszem: produkt, który trzeba wysłać na Amazon, a w magazynie nie ma na tę wysyłkę
  // (plus zapas na sprzedaż FBM), też trafia do zamówienia – nawet gdy od nas prawie się nie sprzedaje.
  const fbaNeed = fbaDecision === "Wysłać" && dailyFba > 0 ? fbaToShip : 0;
  const shortForFba = fbaNeed > 0 && row.stockFbm < fbaNeed + fbmReorderPoint;
  const fbmToOrder = Math.max(
    0,
    fbmTarget - row.stockFbm + (params.fbmAddFbaShipment || shortForFba ? fbaToShip : 0)
  );
  const fbmDecision =
    (dailyFbm > 0 && row.stockFbm < fbmReorderPoint) || shortForFba
      ? ("Zamówić" as const)
      : ("Ok" as const);
  return {
    dailyFba: Math.round(dailyFba * 10) / 10,
    dailyFbm: Math.round(dailyFbm * 10) / 10,
    coverageFba: coverage(row.availFba, dailyFba),
    coverageFbaWithInbound: coverage(onAmazon, dailyFba),
    coverageFbm: coverage(row.stockFbm, dailyFbm),
    fbaToShip: dailyFba > 0 ? fbaToShip : 0,
    fbaDecision,
    fbmToOrder: dailyFbm > 0 || shortForFba ? fbmToOrder : 0,
    fbmDecision,
    /** „Zamówić” tylko dlatego, że w magazynie brakuje towaru na wysyłkę FBA (reguła spoza arkusza). */
    fbmForFba: shortForFba && !(dailyFbm > 0 && row.stockFbm < fbmReorderPoint),
  };
}

const shiftDay = (day: string, delta: number) => {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
};

/** Najbliższy dostępny dzień ≤ podanego (gdy jakiś dzień nie został pobrany). */
function nearestDayAtOrBefore(days: string[], target: string) {
  let found: string | null = null;
  for (const day of days) if (day <= target) found = day;
  return found;
}

export const isCatA = (row: Pick<SalesHistoryRow, "catFba" | "catFbm">) =>
  row.catFba === "A" || row.catFbm === "A";

export function buildProducts(history: SalesHistoryRow[], params: SalesParams) {
  const days = Array.from(new Set(history.map(r => r.day))).sort();
  const latestDay = days.at(-1) ?? null;
  if (!latestDay) return { latestDay, days, products: [] as ReturnType<typeof productView>[] };
  const day7 = nearestDayAtOrBefore(days, shiftDay(latestDay, -7));
  const dayPrev = days.length > 1 ? days.at(-2)! : null;
  const byDay = new Map<string, Map<string, SalesHistoryRow>>();
  for (const row of history) {
    if (!byDay.has(row.day)) byDay.set(row.day, new Map());
    byDay.get(row.day)!.set(row.ean, row);
  }
  const latest = Array.from(byDay.get(latestDay)!.values());
  const totalSales = latest.reduce((sum, r) => sum + r.salesTotal30, 0) || 1;
  function productView(row: SalesHistoryRow) {
    const prev = dayPrev ? byDay.get(dayPrev)?.get(row.ean) : undefined;
    const week = day7 && day7 !== latestDay ? byDay.get(day7)?.get(row.ean) : undefined;
    return {
      ...row,
      ...computeProduct(row, params),
      share: Math.round((row.salesTotal30 / totalSales) * 1000) / 10,
      deltaPrev: prev ? row.salesTotal30 - prev.salesTotal30 : null,
      delta7: week ? row.salesTotal30 - week.salesTotal30 : null,
      delta7Pct:
        week && week.salesTotal30 > 0
          ? Math.round(((row.salesTotal30 - week.salesTotal30) / week.salesTotal30) * 1000) / 10
          : null,
    };
  }
  const products = latest.map(productView).sort((a, b) => b.salesTotal30 - a.salesTotal30);
  return { latestDay, days, products };
}

export function buildSalesSummary(history: SalesHistoryRow[], params: SalesParams) {
  const { latestDay, days, products } = buildProducts(history, params);
  // Trend kat. A: FBA = suma sprzedaży FBA produktów z kat. FBA „A”, FBM analogicznie.
  const trend = days.map(day => {
    const rows = history.filter(r => r.day === day);
    const fba = rows.filter(r => r.catFba === "A").reduce((s, r) => s + r.salesFba30, 0);
    const fbm = rows.filter(r => r.catFbm === "A").reduce((s, r) => s + r.salesFbm30, 0);
    return { day, fba, fbm, total: fba + fbm };
  });
  const totals = (list: typeof products) => ({
    fba: list.reduce((s, p) => s + p.salesFba30, 0),
    fbm: list.reduce((s, p) => s + p.salesFbm30, 0),
    total: list.reduce((s, p) => s + p.salesTotal30, 0),
  });
  const now = totals(products);
  const dayTotals = (day: string | null) => {
    if (!day) return null;
    const rows = history.filter(r => r.day === day);
    return {
      fba: rows.reduce((s, r) => s + r.salesFba30, 0),
      fbm: rows.reduce((s, r) => s + r.salesFbm30, 0),
      total: rows.reduce((s, r) => s + r.salesTotal30, 0),
    };
  };
  const weekDay = latestDay ? nearestDayAtOrBefore(days, shiftDay(latestDay, -7)) : null;
  const week = weekDay && weekDay !== latestDay ? dayTotals(weekDay) : null;
  const catA = products.filter(isCatA);
  const aTotals = totals(catA);
  return {
    latestDay,
    daysCount: days.length,
    firstDay: days[0] ?? null,
    kpis: {
      salesTotal30: now.total,
      salesFba30: now.fba,
      salesFbm30: now.fbm,
      delta7Total: week ? now.total - week.total : null,
      delta7Fba: week ? now.fba - week.fba : null,
      delta7Fbm: week ? now.fbm - week.fbm : null,
      comparedTo: week ? weekDay : null,
      productsCatAFba: products.filter(p => p.catFba === "A").length,
      productsCatAFbm: products.filter(p => p.catFbm === "A").length,
      shareCatA: now.total ? Math.round((aTotals.total / now.total) * 1000) / 10 : 0,
      toShipFba: products.filter(p => p.fbaDecision === "Wysłać").length,
      toShipFbaCatA: catA.filter(p => p.fbaDecision === "Wysłać").length,
      toOrderFbm: products.filter(p => p.fbmDecision === "Zamówić").length,
      toOrderFbmCatA: catA.filter(p => p.fbmDecision === "Zamówić").length,
      activeProducts: products.filter(p => p.salesTotal30 > 0).length,
    },
    trend,
    topA: catA.slice(0, 12),
    riskA: catA
      .filter(p => p.fbaDecision === "Wysłać" || p.fbmDecision === "Zamówić")
      .map(p => ({
        ...p,
        worstCoverage: Math.min(
          p.fbaDecision === "Wysłać" ? (p.coverageFbaWithInbound ?? 999) : 999,
          p.fbmDecision === "Zamówić" ? (p.coverageFbm ?? 999) : 999
        ),
      }))
      .sort((a, b) => a.worstCoverage - b.worstCoverage)
      .slice(0, 5),
    toShipList: products
      .filter(p => p.fbaDecision === "Wysłać")
      .sort((a, b) => Number(isCatA(b)) - Number(isCatA(a)) || b.fbaToShip - a.fbaToShip)
      .slice(0, 10),
    toOrderList: products
      .filter(p => p.fbmDecision === "Zamówić")
      .sort((a, b) => Number(isCatA(b)) - Number(isCatA(a)) || b.fbmToOrder - a.fbmToOrder)
      .slice(0, 10),
    moversPrev: products
      .filter(p => p.deltaPrev != null && p.salesTotal30 >= 100 && p.deltaPrev !== 0)
      .sort((a, b) => Math.abs(b.deltaPrev!) - Math.abs(a.deltaPrev!))
      .slice(0, 8),
    movers7: products
      .filter(p => p.delta7Pct != null && p.salesTotal30 >= 100)
      .sort((a, b) => Math.abs(b.delta7Pct!) - Math.abs(a.delta7Pct!))
      .slice(0, 8),
    riskACount: catA.filter(p => p.fbaDecision === "Wysłać" || p.fbmDecision === "Zamówić").length,
  };
}

/**
 * Miesiące z dziennych odczytów arkusza „Braki”: odczyt z 1. dnia następnego miesiąca (albo najbliższy w ciągu 3 dni,
 * ewentualnie ostatni dzień miesiąca) zawiera sumę sprzedaży z 30 dni ≈ cały miesiąc. Skalujemy do liczby dni miesiąca.
 */
export function monthlyFromSnapshots(
  days: string[],
  todayIso: string
): Array<{ month: string; day: string; scale: number }> {
  const set = new Set(days);
  const out: Array<{ month: string; day: string; scale: number }> = [];
  const months = Array.from(
    new Set(
      days
        .map(d => d.slice(0, 7))
        .concat(
          days.map(d => {
            const x = new Date(`${d}T00:00:00`);
            x.setDate(0);
            return x.toISOString().slice(0, 7);
          })
        )
    )
  ).sort();
  for (const m of months) {
    const [y, mo] = m.split("-").map(Number);
    const first = new Date(y, mo, 1); // 1. dzień następnego miesiąca
    const iso = (d: Date) =>
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    if (iso(first) > todayIso) continue; // miesiąc jeszcze trwa
    const daysInMonth = new Date(y, mo, 0).getDate();
    const plus = (k: number) => {
      const d = new Date(first);
      d.setDate(d.getDate() + k);
      return iso(d);
    };
    const candidates = [plus(0), iso(new Date(y, mo - 1, daysInMonth)), plus(1), plus(2), plus(3)];
    const day = candidates.find(d => set.has(d)) ?? null;
    if (day) out.push({ month: m, day, scale: daysInMonth / 30 });
  }
  return out;
}
