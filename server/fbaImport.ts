export type ImportedCatalogItem = {
  category: "single" | "bundle";
  namePl: string;
  nameDe: string | null;
  eanSku: string;
  cartonQuantity: number | null;
  status: "active";
};

function text(value: unknown) {
  return value == null ? "" : String(value).trim();
}

function code(value: unknown) {
  return typeof value === "number" && Number.isInteger(value) ? String(value) : text(value);
}

function carton(value: unknown) {
  const quantity = Number(value);
  return Number.isInteger(quantity) && quantity > 0 ? quantity : null;
}

/** Maps the eight source columns of the `KODY` worksheet to catalog records. */
export function mapFbaWorkbookRow(row: unknown[]): ImportedCatalogItem[] {
  const [singleDe, singlePl, singleCode, singleCarton, bundleDe, bundlePl, bundleCode, bundleCarton] = row;
  const records: ImportedCatalogItem[] = [];
  if (text(singlePl) && code(singleCode)) records.push({ category: "single", namePl: text(singlePl), nameDe: text(singleDe) || null, eanSku: code(singleCode), cartonQuantity: carton(singleCarton), status: "active" });
  if (text(bundlePl) && code(bundleCode)) records.push({ category: "bundle", namePl: text(bundlePl), nameDe: text(bundleDe) || null, eanSku: code(bundleCode), cartonQuantity: carton(bundleCarton), status: "active" });
  return records;
}
