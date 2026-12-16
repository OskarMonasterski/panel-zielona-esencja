/** Odczyt etykiet Amazon FBA i DHL z tekstu PDF (strona po stronie). Czysta logika – testowana w labelsLogic.test.ts. */

export type FbaLabel = {
  kind: "fba";
  fbaId: string;
  cartons: number;
  qtyPerCarton: number | null;
  sku: string | null;
  ean: string | null;
  labelName: string | null;
  destination: string | null;
  destinationCode: string | null;
  weightKg: number | null;
  bestBefore: string | null;
  pages: number;
};
export type DhlLabel = {
  kind: "dhl";
  fbaId: string | null;
  count: number;
  refs: string[];
  destination: string | null;
  weightKg: number | null;
};
export type ParsedLabel = FbaLabel | DhlLabel | { kind: "unknown" };

const FBA_ID = /(FBA[0-9A-Z]{8,10})U\d{6}/;

/** Miasto z kodem pocztowym (np. „38350 Helmstedt”) z linii adresu odbiorcy. */
function cityFrom(lines: string[], startIdx: number): string | null {
  for (let i = startIdx; i < Math.min(lines.length, startIdx + 6); i++) {
    const m = lines[i].match(/^(\d{5})\s+(.+)$/);
    if (m) return m[2].trim();
  }
  return null;
}

export function parseLabelPages(pages: string[]): ParsedLabel {
  const first = pages[0] ?? "";
  const all = pages.join("\n");
  if (/DHL PAKET|DHL Packet/i.test(first)) {
    const refs = pages
      .map(p => p.match(/Shipment Ref:\s*(FBA[0-9A-Z]{8,10}U\d{6})/)?.[1])
      .filter((x): x is string => !!x);
    const ids = Array.from(
      new Set(refs.map(r => r.match(FBA_ID)?.[1]).filter(Boolean))
    ) as string[];
    const lines = first.split("\n").map(l => l.trim());
    const toIdx = lines.findIndex(l => /^An\/To:/.test(l));
    const dest = toIdx >= 0 ? lines[toIdx].replace(/^An\/To:\s*/, "").trim() : null;
    const city = toIdx >= 0 ? cityFrom(lines, toIdx) : null;
    const w = first.match(/(\d+(?:[.,]\d+)?)\s*kg\s+\d+\/\d+/);
    const count = pages.filter(p => /DHL PAKET|DHL Packet/i.test(p)).length;
    return {
      kind: "dhl",
      fbaId: ids[0] ?? null,
      count,
      refs,
      destination: dest ? [dest, city].filter(Boolean).join(", ") : null,
      weightKg: w ? Number(w[1].replace(",", ".")) : null,
    };
  }
  const head = first.match(/Karton\s+\d+\s+von\s+(\d+)(?:\s*-\s*(\d+(?:[.,]\d+)?)\s*kg)?/i);
  const id = all.match(FBA_ID)?.[1];
  if (head && id) {
    const lines = first
      .split("\n")
      .map(l => l.trim())
      .filter(Boolean);
    const sku =
      first.match(/(\S+)-FBA\b/)?.[1] ?? first.match(/Einzelne SKU\s*\n?\s*(\S+)/)?.[1] ?? null;
    const ean = sku?.match(/^\d{8,14}$/) ? sku : (sku?.match(/(\d{13})/)?.[1] ?? null);
    const menge = first.match(/Menge\s+(\d+)/);
    const mhd = first.match(/MHD\s+(\d{2}\.\d{2}\.\d{4})/);
    const empIdx = lines.findIndex(l => /^EMPFÄNGER/i.test(l));
    // Po „Anmelder: …” jest nazwa magazynu Amazon (np. „Amazon - HAJ1” albo „Amazon Logistik Werne GmbH”).
    const anmIdx = lines.findIndex((l, i) => i > empIdx && /^Anmelder:/i.test(l));
    const destName = anmIdx >= 0 ? (lines[anmIdx + 1] ?? null) : null;
    const city = anmIdx >= 0 ? cityFrom(lines, anmIdx + 1) : null;
    const code =
      first.match(/FBA STA \([^)]*\)-([A-Z0-9]{3,5})/)?.[1] ??
      destName?.match(/\b([A-Z]{3}\d)\b/)?.[1] ??
      null;
    const nameLine = menge
      ? (lines[lines.findIndex(l => /^Menge\s+\d+/.test(l)) + 1] ?? null)
      : null;
    const labelName =
      nameLine && !/DIESES LABEL/i.test(nameLine)
        ? nameLine
            .replace(/\s+\d+\s*(szt\.?)?$/i, "")
            .replace(/\s+-\s*$/, "")
            .trim()
        : null;
    // Niektóre PDF-y mają każdą etykietę dwa razy – liczba kartonów jest w nagłówku („Karton 1 von 30”).
    return {
      kind: "fba",
      fbaId: id,
      cartons: Number(head[1]),
      qtyPerCarton: menge ? Number(menge[1]) : null,
      sku,
      ean,
      labelName,
      destination:
        [destName?.replace(/^Amazon - /, "Amazon "), city].filter(Boolean).join(", ") || null,
      destinationCode: code,
      weightKg: head[2] ? Number(head[2].replace(",", ".")) : null,
      bestBefore: mhd ? mhd[1] : null,
      pages: pages.length,
    };
  }
  return { kind: "unknown" };
}

/** Najbliższy dzień roboczy (pn–pt) od daty – dziś też się liczy. */
export function nextWorkday(from: Date): string {
  const d = new Date(from.getFullYear(), from.getMonth(), from.getDate());
  while (d.getDay() === 0 || d.getDay() === 6) d.setDate(d.getDate() + 1);
  return isoDay(d);
}
export const isoDay = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/** Limit palet na dzień: domyślny, poniedziałek (2 transporty), plus dodatkowe auta na konkretną datę. */
export function palletLimit(
  dateIso: string,
  s: { perTruck: number; mondayTrucks: number; extra: Record<string, number> }
): { trucks: number; limit: number } {
  const dow = new Date(`${dateIso}T00:00:00`).getDay();
  const trucks = (dow === 1 ? s.mondayTrucks : 1) + (s.extra[dateIso] ?? 0);
  return { trucks, limit: trucks * s.perTruck };
}

/** Orientacyjna liczba palet: kartony ÷ kartony na paletę (gdy brak danych – 8, jak domyślnie w produktach). */
export function palletsFor(cartons: number, cartonsPerPallet: number | null | undefined) {
  return cartons / (cartonsPerPallet && cartonsPerPallet > 0 ? cartonsPerPallet : 8);
}

export function statusFromPacked(
  packed: number,
  cartons: number
): "zaplanowana" | "w_trakcie" | "spakowana" {
  if (packed <= 0) return "zaplanowana";
  return packed >= cartons ? "spakowana" : "w_trakcie";
}
