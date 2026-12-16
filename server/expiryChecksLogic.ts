/** Kontrole terminów – czysta logika (bez bazy), testowana osobno. */
export type CheckResult = "ok" | "korekta" | "zeszlo" | "nowa_data" | "dodano";

const MONTHS = [
  "styczeń",
  "luty",
  "marzec",
  "kwiecień",
  "maj",
  "czerwiec",
  "lipiec",
  "sierpień",
  "wrzesień",
  "październik",
  "listopad",
  "grudzień",
];

/** „Kontrola – grudzień 2026”, druga w tym samym miesiącu: „… (2)”. */
export function checkTitle(month: string, nth = 1): string {
  const [y, m] = month.split("-").map(Number);
  return `Kontrola – ${MONTHS[m - 1]} ${y}${nth > 1 ? ` (${nth})` : ""}`;
}

export function checkSummary(results: Array<CheckResult | null | undefined>) {
  const s = {
    total: results.length,
    checked: 0,
    ok: 0,
    korekta: 0,
    zeszlo: 0,
    nowa_data: 0,
    dodano: 0,
    niesprawdzone: 0,
  };
  for (const r of results) {
    if (!r) {
      s.niesprawdzone++;
      continue;
    }
    s.checked++;
    s[r]++;
  }
  return s;
}

/** Przypomnienie na Pulpicie: od 20. dnia miesiąca, gdy w tym miesiącu nie zakończono kontroli. */
export function needsReminder(dayOfMonth: number, doneThisMonth: boolean, fromDay = 20) {
  return !doneThisMonth && dayOfMonth >= fromDay;
}
