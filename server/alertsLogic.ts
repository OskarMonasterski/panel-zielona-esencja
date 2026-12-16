/**
 * Reguły powiadomień sprzedażowych – liczone po każdym pobraniu danych z arkusza.
 * Porównujemy ostatni dzień z poprzednim (nowe decyzje, przekroczenie progu zapasu)
 * oraz z dniem sprzed tygodnia (wzrost / spadek sprzedaży).
 */
import type { InsertAlertRow, SalesHistoryRow } from "../drizzle/schema";
import { buildProducts, type SalesParams } from "./salesLogic";

export type AlertParams = {
  lowStockDays: number; // zapas kat. A poniżej tylu dni = „kończy się”
  changePct: number; // zmiana sprzedaży 30 dni w tygodniu (w %), od której powiadamiamy
  minSales: number; // minimalna sprzedaż 30 dni, żeby zmiana była istotna
};
export const DEFAULT_ALERT_PARAMS: AlertParams = { lowStockDays: 7, changePct: 20, minSales: 100 };

const fmt = (n: number) => n.toLocaleString("pl-PL");
const dayLabel = (day: string) => {
  const [, m, d] = day.split("-");
  return `${d}.${m}`;
};
const daysTxt = (d: number) => (d === 1 ? "1 dzień" : `${d} dni`);
/** Numer tygodnia (do deduplikacji powiadomień o zmianie sprzedaży – max 1 na tydzień na produkt). */
function weekKey(day: string) {
  const d = new Date(`${day}T00:00:00Z`);
  const thursday = new Date(d);
  thursday.setUTCDate(d.getUTCDate() + 3 - ((d.getUTCDay() + 6) % 7));
  const yearStart = new Date(Date.UTC(thursday.getUTCFullYear(), 0, 4));
  return `${thursday.getUTCFullYear()}-W${String(1 + Math.round(((thursday.getTime() - yearStart.getTime()) / 86_400_000 - 3 + ((yearStart.getUTCDay() + 6) % 7)) / 7)).padStart(2, "0")}`;
}

export function generateAlerts(
  history: SalesHistoryRow[],
  params: SalesParams,
  alertParams: AlertParams = DEFAULT_ALERT_PARAMS
): InsertAlertRow[] {
  const current = buildProducts(history, params);
  const day = current.latestDay;
  if (!day) return [];
  const out: InsertAlertRow[] = [];
  const prevDay = current.days.length > 1 ? current.days.at(-2)! : null;
  const prev = prevDay
    ? new Map(
        buildProducts(
          history.filter(r => r.day <= prevDay),
          params
        ).products.map(p => [p.ean, p])
      )
    : null;

  const toShip = current.products.filter(p => p.fbaDecision === "Wysłać");
  const toOrder = current.products.filter(p => p.fbmDecision === "Zamówić");
  out.push({
    dedupeKey: `summary:${day}`,
    kind: "summary",
    severity: "info",
    day,
    title: `Dane sprzedaży z ${dayLabel(day)}`,
    body: `Wysłać na FBA: ${toShip.length} produktów (kat. A: ${toShip.filter(p => p.catFba === "A" || p.catFbm === "A").length}). Zamówić do magazynu: ${toOrder.length} (kat. A: ${toOrder.filter(p => p.catFba === "A" || p.catFbm === "A").length}).`,
  });

  for (const p of current.products) {
    const before = prev?.get(p.ean);
    // 1) Kończy się towar (tylko kat. A, tylko gdy właśnie przekroczył próg – albo pierwszy dzień historii)
    const fbaLow =
      p.catFba === "A" &&
      p.coverageFbaWithInbound != null &&
      p.coverageFbaWithInbound < alertParams.lowStockDays;
    const fbaLowBefore = before
      ? before.catFba === "A" &&
        before.coverageFbaWithInbound != null &&
        before.coverageFbaWithInbound < alertParams.lowStockDays
      : false;
    if (fbaLow && !fbaLowBefore)
      out.push({
        dedupeKey: `low_stock:fba:${p.ean}:${day}`,
        kind: "low_stock",
        severity: "high",
        ean: p.ean,
        day,
        title: `Kończy się na FBA: ${p.namePl}`,
        body: `Zapas na Amazonie (z towarem w drodze) wystarczy na ${daysTxt(p.coverageFbaWithInbound!)}. Wysłać ${fmt(p.fbaToShip)} szt.`,
      });
    const fbmLow =
      p.catFbm === "A" && p.coverageFbm != null && p.coverageFbm < alertParams.lowStockDays;
    const fbmLowBefore = before
      ? before.catFbm === "A" &&
        before.coverageFbm != null &&
        before.coverageFbm < alertParams.lowStockDays
      : false;
    if (fbmLow && !fbmLowBefore)
      out.push({
        dedupeKey: `low_stock:fbm:${p.ean}:${day}`,
        kind: "low_stock",
        severity: "high",
        ean: p.ean,
        day,
        title: `Kończy się w magazynie: ${p.namePl}`,
        body: `Stan ${fmt(p.stockFbm)} szt. wystarczy na ${daysTxt(p.coverageFbm!)}. Zamówić ${fmt(p.fbmToOrder)} szt.`,
      });

    // 2) Nowa decyzja (kat. A i B, tylko zmiana względem poprzedniego dnia)
    const important = (c: string | null) => c === "A" || c === "B";
    if (
      before &&
      p.fbaDecision === "Wysłać" &&
      before.fbaDecision !== "Wysłać" &&
      important(p.catFba) &&
      !fbaLow
    )
      out.push({
        dedupeKey: `ship:${p.ean}:${day}`,
        kind: "ship",
        severity: "medium",
        ean: p.ean,
        day,
        title: `Do wysłania na FBA: ${p.namePl}`,
        body: `Nowa decyzja „Wysłać” – ${fmt(p.fbaToShip)} szt. Pokrycie: ${daysTxt(p.coverageFbaWithInbound ?? 0)}.`,
      });
    if (
      before &&
      p.fbmDecision === "Zamówić" &&
      before.fbmDecision !== "Zamówić" &&
      important(p.catFbm) &&
      !fbmLow
    )
      out.push({
        dedupeKey: `order:${p.ean}:${day}`,
        kind: "order",
        severity: "medium",
        ean: p.ean,
        day,
        title: `Do zamówienia: ${p.namePl}`,
        body: `Nowa decyzja „Zamówić” – ${fmt(p.fbmToOrder)} szt. Pokrycie w magazynie: ${daysTxt(p.coverageFbm ?? 0)}.`,
      });

    // 3) Wzrost / spadek sprzedaży w tygodniu (kat. A i B, minimalna skala, max 1 na tydzień)
    if (
      p.delta7Pct != null &&
      p.salesTotal30 >= alertParams.minSales &&
      Math.abs(p.delta7Pct) >= alertParams.changePct &&
      (important(p.catFba) || important(p.catFbm))
    ) {
      const up = p.delta7Pct > 0;
      out.push({
        dedupeKey: `${up ? "growth" : "drop"}:${p.ean}:${weekKey(day)}`,
        kind: up ? "growth" : "drop",
        severity: up ? "info" : "medium",
        ean: p.ean,
        day,
        title: `${up ? "Wzrost" : "Spadek"} sprzedaży: ${p.namePl}`,
        body: `Sprzedaż 30 dni ${up ? "wzrosła" : "spadła"} o ${Math.abs(p.delta7Pct).toLocaleString("pl-PL")}% w tydzień (${fmt(p.salesTotal30 - (p.delta7 ?? 0))} → ${fmt(p.salesTotal30)} szt.).`,
      });
    }
  }
  return out;
}
