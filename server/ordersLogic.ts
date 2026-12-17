/** Logika zamówień: etapy, przydział surowca bez dzielenia pozycji, postęp, propozycja z braków. */

export const STAGES = [
  "do_produkcji",
  "w_produkcji",
  "wyprodukowane",
  "do_magazynu",
  "przyjete",
  "spakowane",
  "wyslane",
] as const;
export type Stage = (typeof STAGES)[number];
export const STAGE_LABELS: Record<Stage | "szkic", string> = {
  szkic: "Szkic",
  do_produkcji: "U produkcji",
  w_produkcji: "W produkcji",
  wyprodukowane: "Wyprodukowane",
  do_magazynu: "Wysłane na magazyn",
  przyjete: "Przyjęte na magazynie",
  spakowane: "Spakowane",
  wyslane: "Wysłane",
};

/**
 * Zamówienie (do produkcji) kończy się na „Przyjęte na magazyn” – pakowanie i wysyłka to już etapy wysyłki FBA.
 * „Spakowane” i „Wysłane” zostają tylko dla starszych zamówień i liczą się jak zakończone.
 */
export const DONE_STAGES: readonly string[] = ["przyjete", "spakowane", "wyslane"];
export const isDoneStage = (s: string) => DONE_STAGES.includes(s);

/** Etap całego zamówienia = najwcześniejszy etap jego pozycji (szkic, dopóki nie wysłano do produkcji). */
export function orderStage(status: "szkic" | "wyslane", lineStages: Stage[]): Stage | "szkic" {
  if (status === "szkic") return "szkic";
  if (!lineStages.length) return "do_produkcji";
  const st = STAGES[Math.min(...lineStages.map(s => STAGES.indexOf(s)))];
  return isDoneStage(st) ? "przyjete" : st;
}

/** Po wpisaniu wykonania: komplet = „Wyprodukowane”, część = co najmniej „W produkcji”. Etapów magazynu nie cofamy. */
export function stageAfterProduction(stage: Stage, produced: number, total: number): Stage {
  const idx = STAGES.indexOf(stage);
  if (total > 0 && produced >= total)
    return idx < STAGES.indexOf("wyprodukowane") ? "wyprodukowane" : stage;
  if (produced > 0) return idx < STAGES.indexOf("w_produkcji") ? "w_produkcji" : stage;
  return stage;
}

export type AllocLine = {
  id: number;
  orderKey: number;
  priority: boolean;
  position: number;
  total: number;
  produced: number;
  rawId: number | null;
  weightG: number | null;
  /** Produkcja zgłosiła brak surowca: bez ilości = nic się nie da zrobić; z ilością = tyle sztuk mniej. */
  problem?: { qty: number | null } | null;
};
export type Alloc = {
  remaining: number;
  /** Ile z pozostałych sztuk da się zrobić z obecnego stanu surowca (po odjęciu wcześniejszych pozycji). */
  possible: number | null;
  needKg: number | null;
  missingKg: number | null;
  status: "done" | "ok" | "partial" | "none" | "unknown" | "problem";
  reason?: "noRaw" | "noStock" | "noWeight";
};

/**
 * Przydział surowca do pozycji: kolejność = starsze zamówienia najpierw, w zamówieniu najpierw priorytety, potem kolejność pozycji.
 * Wspólny surowiec (np. Gluten 1 kg i wiadro 3 kg) liczony raz. Pozycja nigdy nie jest dzielona – dostaje tylko informację „starczy na X z Y”.
 */
export function allocateRaw(
  lines: AllocLine[],
  stockByRaw: Map<number, number | null>
): Map<number, Alloc> {
  const left = new Map<number, number>();
  for (const [id, kg] of Array.from(stockByRaw)) if (kg != null) left.set(id, kg);
  const sorted = [...lines].sort(
    (a, b) =>
      a.orderKey - b.orderKey ||
      Number(b.priority) - Number(a.priority) ||
      a.position - b.position ||
      a.id - b.id
  );
  const out = new Map<number, Alloc>();
  for (const l of sorted) {
    const remaining = Math.max(0, l.total - l.produced);
    const needKg = l.weightG ? round1((remaining * l.weightG) / 1000) : null;
    if (remaining === 0) {
      out.set(l.id, { remaining, possible: 0, needKg: 0, missingKg: 0, status: "done" });
      continue;
    }
    if (l.problem) {
      // Zgłoszony brak = brak surowca, niezależnie od wpisanego stanu. Pozycja nie zabiera surowca innym.
      const cannot = l.problem.qty ? Math.min(remaining, l.problem.qty) : remaining;
      const possibleRaw =
        l.weightG && l.rawId != null && left.has(l.rawId)
          ? Math.floor((left.get(l.rawId)! * 1000) / l.weightG + 1e-9)
          : null;
      const possible = Math.max(0, Math.min(remaining - cannot, possibleRaw ?? remaining - cannot));
      if (l.weightG && l.rawId != null && left.has(l.rawId))
        left.set(l.rawId, Math.max(0, round3(left.get(l.rawId)! - (possible * l.weightG) / 1000)));
      out.set(l.id, {
        remaining,
        possible,
        needKg,
        missingKg: l.weightG ? round1(((remaining - possible) * l.weightG) / 1000) : null,
        status: "problem",
      });
      continue;
    }
    if (!l.weightG) {
      out.set(l.id, {
        remaining,
        possible: null,
        needKg: null,
        missingKg: null,
        status: "unknown",
        reason: "noWeight",
      });
      continue;
    }
    if (l.rawId == null) {
      out.set(l.id, {
        remaining,
        possible: null,
        needKg,
        missingKg: null,
        status: "unknown",
        reason: "noRaw",
      });
      continue;
    }
    if (!left.has(l.rawId)) {
      out.set(l.id, {
        remaining,
        possible: null,
        needKg,
        missingKg: null,
        status: "unknown",
        reason: "noStock",
      });
      continue;
    }
    const kg = left.get(l.rawId)!;
    const possible = Math.max(0, Math.min(remaining, Math.floor((kg * 1000) / l.weightG + 1e-9)));
    left.set(l.rawId, Math.max(0, round3(kg - (possible * l.weightG) / 1000)));
    const missingKg = round1(((remaining - possible) * l.weightG) / 1000);
    out.set(l.id, {
      remaining,
      possible,
      needKg,
      missingKg,
      status: possible >= remaining ? "ok" : possible > 0 ? "partial" : "none",
    });
  }
  return out;
}

/** Postęp zamówienia: % wyprodukowane, % możliwe z obecnego surowca, % bez surowca, % bez danych o surowcu. */
export function orderProgress(lines: Array<{ total: number; produced: number; alloc?: Alloc }>) {
  const total = lines.reduce((s, l) => s + l.total, 0);
  const produced = lines.reduce((s, l) => s + Math.min(l.produced, l.total), 0);
  let possible = 0,
    unknown = 0;
  for (const l of lines) {
    const rem = Math.max(0, l.total - l.produced);
    if (!l.alloc || l.alloc.possible == null) unknown += rem;
    else possible += l.alloc.possible;
  }
  const missing = Math.max(0, total - produced - possible - unknown);
  const p = (n: number) => (total ? Math.round((n / total) * 1000) / 10 : 0);
  return {
    total,
    produced,
    possible,
    unknown,
    missing,
    producedPct: p(produced),
    possiblePct: p(possible),
    unknownPct: p(unknown),
    missingPct: p(missing),
  };
}

/** Zaokrąglenie w górę do pełnych dziesiątek (1847 → 1850). */
export const roundUp10 = (n: number) => (n <= 0 ? 0 : Math.ceil(n / 10) * 10);

/**
 * Propozycja zamówienia z braków (moduł Sprzedaż): ilość do zrobienia = „Zamówić do magazynu” (ta liczba obejmuje już to, co trzeba wysłać na FBA).
 * Część FBA = „Wysłać na FBA” (nie więcej niż całość), reszta na FBM. Produkty tylko „do wysłania”, bez potrzeby zamawiania, wysyłamy ze stanu – nie trafiają do zamówienia.
 */
export function suggestFromShortages(
  items: Array<{ ean: string; fbaToShip: number; fbmToOrder: number }>,
  round: boolean
) {
  return items
    .filter(i => i.fbmToOrder > 0)
    .map(i => {
      const total = round ? roundUp10(i.fbmToOrder) : i.fbmToOrder;
      const qtyFba = Math.min(Math.max(0, i.fbaToShip), total);
      return { ean: i.ean, qtyFba, qtyFbm: total - qtyFba, total };
    });
}

/** Domyślny tytuł: „Zamówienie z 26.11”, a przy kolejnym tego dnia „Zamówienie z 26.11 (2)”. */
export function defaultTitle(date: Date, existingTitles: string[]) {
  const base = `Zamówienie z ${String(date.getDate()).padStart(2, "0")}.${String(date.getMonth() + 1).padStart(2, "0")}`;
  if (!existingTitles.includes(base)) return base;
  let i = 2;
  while (existingTitles.includes(`${base} (${i})`)) i++;
  return `${base} (${i})`;
}

const round1 = (n: number) => Math.round(n * 10) / 10;
const round3 = (n: number) => Math.round(n * 1000) / 1000;
