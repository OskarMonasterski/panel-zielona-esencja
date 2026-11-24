export type OrderCatalogItem = { eanSku: string; namePl: string; nameDe?: string | null; packagingWeight?: string | null; cartonQuantity?: number | null };

export type OrderAutofill = { productSku: string; productName: string; productNameDe: string; packagingWeight: string; cartonQuantity: number | null };

export function emptyOrderDraft() {
  return { productSku: "", productName: "", productNameDe: "", cartonQuantity: null, packagingWeight: "", quantity: 1, status: "Dostępny", warehouseNotes: "", amazonTitleDe: "" };
}

export function filterCatalogProducts<T extends OrderCatalogItem>(catalog: T[], query: string): T[] {
  const normalized = query.trim().toLocaleLowerCase("pl-PL");
  return catalog.filter(item => !normalized || [item.eanSku, item.namePl, item.nameDe, item.packagingWeight].some(field => String(field ?? "").toLocaleLowerCase("pl-PL").includes(normalized)));
}

export function autofillFromCatalog(product: OrderCatalogItem): OrderAutofill {
  return { productSku: product.eanSku, productName: product.namePl, productNameDe: product.nameDe ?? "", packagingWeight: product.packagingWeight ?? "", cartonQuantity: product.cartonQuantity ?? null };
}
