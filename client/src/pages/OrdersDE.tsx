import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { startLogin } from "@/const";
import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";
import { toast } from "sonner";
import { autofillFromCatalog, emptyOrderDraft, filterCatalogProducts } from "@/lib/fbaOrderUtils";
import { ClipboardList, Cloud, FileSpreadsheet, Loader2, Printer, RefreshCw, Search, Settings2 } from "lucide-react";

type CatalogRow = { id: number; category: "single"; eanSku: string; namePl: string; nameDe: string | null; packagingWeight: string | null; sheetRow: number };
type OrderDraft = { productSku: string; productName: string; productNameDe: string; packagingWeight: string; quantity: number; status: string; warehouseNotes: string; amazonTitleDe: string };

const statuses = ["Dostępny", "Trzeba zamówić", "Niedostępne u dostawcy"];
const emptyDraft = (): OrderDraft => emptyOrderDraft();
const value = (input: unknown) => input == null ? "" : String(input);

export function ProductPicker({ catalog, draft, onPick }: { catalog: CatalogRow[]; draft: OrderDraft; onPick: (product: CatalogRow) => void }) {
  const [query, setQuery] = useState(draft.productSku);
  const [open, setOpen] = useState(false);
  const [menuPosition, setMenuPosition] = useState({ left: 0, top: 0, width: 0 });
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => { setQuery(draft.productSku); }, [draft.productSku]);
  const results = useMemo(() => filterCatalogProducts(catalog, query).slice(0, 10), [catalog, query]);
  const updateMenuPosition = () => {
    const input = inputRef.current;
    if (!input) return;
    const rect = input.getBoundingClientRect();
    setMenuPosition({ left: rect.left, top: rect.bottom + 6, width: Math.max(rect.width, 280) });
  };
  useLayoutEffect(() => {
    if (!open || results.length === 0) return;
    updateMenuPosition();
    const handleViewportChange = () => updateMenuPosition();
    window.addEventListener("resize", handleViewportChange);
    window.addEventListener("scroll", handleViewportChange, true);
    return () => {
      window.removeEventListener("resize", handleViewportChange);
      window.removeEventListener("scroll", handleViewportChange, true);
    };
  }, [open, results.length]);
  const menu = open && results.length > 0 && typeof document !== "undefined" ? createPortal(
    <div className="fba-autocomplete-menu" style={{ position: "fixed", left: menuPosition.left, top: menuPosition.top, width: menuPosition.width, zIndex: 9999 }} role="listbox">
      {results.map(product => <button type="button" key={product.id} onMouseDown={event => event.preventDefault()} onClick={() => { onPick(product); setQuery(product.eanSku); setOpen(false); }}><strong>{product.eanSku}</strong><span>{product.namePl}{product.nameDe ? ` · ${product.nameDe}` : ""}</span><small>{product.packagingWeight || "Brak wagi"}</small></button>)}
    </div>,
    document.body,
  ) : null;
  return <div className="fba-autocomplete">
    <input ref={inputRef} data-grid-cell value={query} onFocus={() => { setOpen(true); window.requestAnimationFrame(updateMenuPosition); }} onBlur={() => window.setTimeout(() => setOpen(false), 140)} onChange={event => { setQuery(event.target.value); setOpen(true); }} placeholder="Nazwa PL/DE, EAN lub SKU" />
    {menu}
  </div>;
}

function printOrders(orders: Array<{ productSku: string; productName: string | null; productNameDe?: string | null; packagingWeight: string | null; quantity: number; status: string }>) {
  const rows = orders.map(order => `<tr><td>${order.productSku}</td><td>${order.productName ?? ""}</td><td>${order.packagingWeight ?? ""}</td><td>${order.productNameDe ?? ""}</td><td>${order.quantity}</td><td>${order.status}</td></tr>`).join("");
  const popup = window.open("", "_blank", "width=1200,height=800");
  if (!popup) { toast.error("Przeglądarka zablokowała okno wydruku."); return; }
  popup.document.write(`<!doctype html><html lang="pl"><head><meta charset="utf-8"><title>Lista kompletacyjna Zamówienia DE</title><style>body{font:14px Arial;color:#102120;padding:28px}h1{color:#003420}table{width:100%;border-collapse:collapse;margin-top:20px}th,td{border:1px solid #cdd8d0;padding:8px;text-align:left}th{background:#e8f5e5}@media print{button{display:none}}</style></head><body><h1>Lista kompletacyjna · Zamówienia DE</h1><p>Wygenerowano: ${new Date().toLocaleString("pl-PL")}</p><table><thead><tr><th>EAN / SKU</th><th>Nazwa PL</th><th>Waga</th><th>Nazwa DE</th><th>Kartony / ilość</th><th>Status</th></tr></thead><tbody>${rows || `<tr><td colspan="6">Brak zamówień do wydruku.</td></tr>`}</tbody></table><script>window.onload=()=>window.print()</script></body></html>`);
  popup.document.close();
}

export default function OrdersDE() {
  const { loading, isAuthenticated } = useAuth();
  const utils = trpc.useUtils();
  const gridRef = useRef<HTMLDivElement>(null);
  const [search, setSearch] = useState("");
  const [showConnection, setShowConnection] = useState(false);
  const [newOrder, setNewOrder] = useState<OrderDraft>(emptyDraft());
  const [drafts, setDrafts] = useState<Record<number, OrderDraft>>({});
  const autocompleteQuery = trpc.fbaCatalog.autocomplete.list.useQuery(undefined, { enabled: isAuthenticated, refetchInterval: 15_000, refetchOnWindowFocus: true });
  const ordersQuery = trpc.fba.orders.list.useQuery(undefined, { enabled: isAuthenticated, refetchInterval: 15_000, refetchOnWindowFocus: true });
  const meta = trpc.fba.meta.useQuery(undefined, { enabled: isAuthenticated });
  const catalog = (autocompleteQuery.data ?? []) as CatalogRow[];
  const orders = (ordersQuery.data ?? []) as Array<{ id: number; productSku: string; productName: string | null; productNameDe?: string | null; packagingWeight: string | null; quantity: number; status: string; warehouseNotes: string | null; amazonTitleDe: string | null }>;
  const visibleOrders = useMemo(() => { const q = search.trim().toLocaleLowerCase("pl-PL"); return !q ? orders : orders.filter(order => [order.productSku, order.productName, order.productNameDe, order.packagingWeight, order.status].some(field => value(field).toLocaleLowerCase("pl-PL").includes(q))); }, [orders, search]);
  const refresh = () => { utils.fba.orders.list.invalidate(); utils.fbaCatalog.autocomplete.list.invalidate(); utils.fba.meta.invalidate(); };
  const create = trpc.fba.orders.create.useMutation({ onSuccess: result => { result.syncError ? toast.warning(`Zamówienie zapisano lokalnie: ${result.syncError}`) : toast.success("Zamówienie zapisano w FBA_Zamówienia_DE"); setNewOrder(emptyDraft()); refresh(); }, onError: error => toast.error(error.message) });
  const update = trpc.fba.orders.update.useMutation({ onSuccess: result => { result.syncError ? toast.warning(`Wiersz zapisano lokalnie: ${result.syncError}`) : toast.success("Wiersz zamówienia zaktualizowany"); refresh(); }, onError: error => toast.error(error.message) });
  const pick = (product: CatalogRow, setter: (draft: OrderDraft) => void) => setter({ ...emptyDraft(), ...autofillFromCatalog(product) });
  const draftFor = (order: typeof orders[number]) => drafts[order.id] ?? { productSku: order.productSku, productName: value(order.productName), productNameDe: value(order.productNameDe), packagingWeight: value(order.packagingWeight), quantity: order.quantity, status: order.status, warehouseNotes: value(order.warehouseNotes), amazonTitleDe: value(order.amazonTitleDe) };
  const keyDown = (event: React.KeyboardEvent<HTMLElement>) => { if (event.key !== "Enter") return; event.preventDefault(); const cells = Array.from(gridRef.current?.querySelectorAll<HTMLElement>("[data-grid-cell]") ?? []); cells[cells.indexOf(event.currentTarget) + 1]?.focus(); };
  if (loading) return <div className="loading-screen"><Loader2 className="spin" />Ładowanie Zamówień DE…</div>;
  if (!isAuthenticated) return <div className="login-screen"><section className="login-card"><div className="eyebrow">ZIELONA ESENCJA / MAGAZYN DE</div><h1>Zamówienia DE,<br /><em>bez przestojów.</em></h1><p>Zaloguj się, aby pracować na wspólnym katalogu i liście kompletacyjnej.</p><button className="button primary" onClick={() => startLogin()}>Zaloguj się</button></section></div>;
  const sheetUrl = meta.data?.spreadsheetId ? `https://docs.google.com/spreadsheets/d/${meta.data.spreadsheetId}/edit` : "";
  return <main className="fba-main orders-page"><header className="fba-topbar"><div><div className="eyebrow">OPERACJE MAGAZYNOWE / DE</div><h1>Zamówienia DE</h1><p>Edytowalna lista zamówień z żywym katalogiem Katalog_Pojedyńcze i szybkim wydrukiem dla magazynu.</p></div><div className="fba-head-controls"><div className={`fba-connection ${meta.data?.sheetsConfigured ? "ready" : ""}`}><button onClick={() => setShowConnection(current => !current)} aria-expanded={showConnection}><Cloud size={16} /><span>{meta.data?.sheetsConfigured ? "Google Sheets połączony" : "Google Sheets niepołączony"}</span><Settings2 size={15} /></button>{showConnection && <div className="fba-connection-popover"><strong>{meta.data?.sheetsConfigured ? "Niezależny arkusz FBA gotowy" : "Skonfiguruj niezależny arkusz FBA"}</strong><span>Autocomplete czyta zakładkę: {meta.data?.autocompleteTabName ?? "Katalog_Pojedyńcze"}.</span></div>}</div>{sheetUrl ? <a className="icon-action sheet-link" href={sheetUrl} target="_blank" rel="noreferrer"><FileSpreadsheet size={18} /><span>Otwórz Google Sheets</span></a> : <button className="icon-action" onClick={() => { window.location.href = "/niemcy-fba"; }}><FileSpreadsheet size={18} /><span>Skonfiguruj FBA Sheets</span></button>}<button className="icon-action only-icon" onClick={refresh} title="Odśwież zamówienia i katalog"><RefreshCw size={18} /></button></div></header>
    <section className="orders-summary"><div><span>AKTYWNE ZAMÓWIENIA</span><strong>{String(orders.length).padStart(2, "0")}</strong></div><div><span>DO WYDRUKU</span><strong>{String(visibleOrders.length).padStart(2, "0")}</strong></div><button className="button ghost" onClick={() => printOrders(visibleOrders)}><Printer size={16} />Drukuj / Pobierz PDF</button></section>
    <section className="fba-panel catalog-panel"><div className="fba-panel-head"><div><div className="eyebrow">KATALOG_Pojedyńcze / FBA_Zamówienia_DE</div><h2>Lista kompletacyjna</h2></div><div className="search-control"><Search size={16} /><input value={search} onChange={event => setSearch(event.target.value)} placeholder="Szukaj po EAN, SKU, nazwie, wadze lub statusie…" /></div></div><div className="orders-table-actions"><span>{Object.keys(drafts).length ? `${Object.keys(drafts).length} wiersz(e) ze zmianami` : "Zmiany zapiszesz po edycji wiersza"}</span><button className="button ghost" onClick={() => Object.entries(drafts).forEach(([id, draft]) => update.mutate({ id: Number(id), ...draft }))} disabled={!Object.keys(drafts).length || update.isPending}>Zapisz zmiany</button></div><div className="fba-table-scroll" ref={gridRef}><table className="fba-table orders-table"><thead><tr><th>EAN / SKU</th><th>Nazwa PL</th><th>Waga</th><th>Nazwa DE</th><th>Kartony / ilość</th><th>Status</th></tr></thead><tbody>{visibleOrders.map(order => { const draft = draftFor(order); return <tr key={order.id}><td><ProductPicker catalog={catalog} draft={draft} onPick={product => setDrafts(current => ({ ...current, [order.id]: { ...draft, ...autofillFromCatalog(product) } }))} /></td><td><input data-grid-cell value={draft.productName} onChange={event => setDrafts(current => ({ ...current, [order.id]: { ...draft, productName: event.target.value } }))} onKeyDown={keyDown} /></td><td><input data-grid-cell value={draft.packagingWeight} onChange={event => setDrafts(current => ({ ...current, [order.id]: { ...draft, packagingWeight: event.target.value } }))} onKeyDown={keyDown} /></td><td><input data-grid-cell value={draft.productNameDe} onChange={event => setDrafts(current => ({ ...current, [order.id]: { ...draft, productNameDe: event.target.value } }))} onKeyDown={keyDown} /></td><td><input data-grid-cell inputMode="numeric" min="1" type="number" value={draft.quantity} onChange={event => setDrafts(current => ({ ...current, [order.id]: { ...draft, quantity: Math.max(1, Number(event.target.value) || 1) } }))} onKeyDown={keyDown} /></td><td><select data-grid-cell value={draft.status} onChange={event => setDrafts(current => ({ ...current, [order.id]: { ...draft, status: event.target.value } }))} onKeyDown={keyDown}>{statuses.map(status => <option key={status} value={status}>{status}</option>)}</select></td></tr>; })}<tr className="new-order-row"><td><ProductPicker catalog={catalog} draft={newOrder} onPick={product => pick(product, draft => setNewOrder(draft))} /></td><td><input data-grid-cell value={newOrder.productName} onChange={event => setNewOrder(current => ({ ...current, productName: event.target.value }))} onKeyDown={keyDown} /></td><td><input data-grid-cell value={newOrder.packagingWeight} onChange={event => setNewOrder(current => ({ ...current, packagingWeight: event.target.value }))} onKeyDown={keyDown} /></td><td><input data-grid-cell value={newOrder.productNameDe} onChange={event => setNewOrder(current => ({ ...current, productNameDe: event.target.value }))} onKeyDown={keyDown} /></td><td><input data-grid-cell inputMode="numeric" min="1" type="number" value={newOrder.quantity} onChange={event => setNewOrder(current => ({ ...current, quantity: Math.max(1, Number(event.target.value) || 1) }))} onKeyDown={keyDown} /></td><td><select data-grid-cell value={newOrder.status} onChange={event => setNewOrder(current => ({ ...current, status: event.target.value }))} onKeyDown={keyDown}>{statuses.map(status => <option key={status} value={status}>{status}</option>)}</select></td></tr></tbody></table></div><div className="orders-table-actions new-order-actions"><span>Nowy wiersz zostanie dopisany do FBA_Zamówienia_DE.</span><button className="button primary" onClick={() => create.mutate(newOrder)} disabled={!newOrder.productSku || create.isPending}>Dodaj zamówienie</button></div></section>
    <footer className="fba-footer-actions"><a className="button ghost" href="/niemcy-fba">← Wróć do Magazyn DE</a><button className="button primary" onClick={() => printOrders(visibleOrders)}><ClipboardList size={16} />Drukuj listę kompletacyjną</button></footer>
  </main>;
}
