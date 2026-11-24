import { useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "@/_core/hooks/useAuth";
import { startLogin } from "@/const";
import { trpc } from "@/lib/trpc";
import { toast } from "sonner";
import { Archive, Box, Boxes, Cloud, Copy, ExternalLink, FileSpreadsheet, Loader2, Plus, RefreshCw, Save, Search, Settings2, X } from "lucide-react";

type CatalogCategory = "single" | "bundle";
type CatalogRow = { id: number; category: CatalogCategory; namePl: string; nameDe: string | null; eanSku: string; cartonQuantity: number | null; status: "active" | "archived" };
type CatalogDraft = { category: CatalogCategory; namePl: string; nameDe: string; eanSku: string; cartonQuantity: number | null };
type FbaSettingsDraft = { spreadsheetId: string; singlesTabName: string; bundlesTabName: string; autocompleteTabName: string; credentialType: "apiKey" | "serviceAccount"; credentialJson: string };

const blankCatalog = (category: CatalogCategory): CatalogDraft => ({ category, namePl: "", nameDe: "", eanSku: "", cartonQuantity: null });
const defaultFbaSettings = (): FbaSettingsDraft => ({ spreadsheetId: "1acb0lJRQKr_6CcpfNYih_sxDFRigkvyMJHCFpwepfIg", singlesTabName: "FBA_Katalog_Pojedyńcze", bundlesTabName: "FBA_Katalog_Zestawy", autocompleteTabName: "Katalog_Pojedyńcze", credentialType: "serviceAccount", credentialJson: "" });
const text = (value?: string | null) => value ?? "";

function ProductAutocomplete({ catalog, value, onChange, onKeyDown }: { catalog: CatalogRow[]; value: string; onChange: (sku: string, name: string) => void; onKeyDown?: (event: React.KeyboardEvent<HTMLInputElement>) => void }) {
  const [open, setOpen] = useState(false);
  const results = useMemo(() => {
    const query = value.trim().toLocaleLowerCase("pl-PL");
    return catalog.filter(item => !query || `${item.eanSku} ${item.namePl} ${item.nameDe ?? ""}`.toLocaleLowerCase("pl-PL").includes(query)).slice(0, 8);
  }, [catalog, value]);
  return <div className="fba-autocomplete">
    <input data-grid-cell value={value} onFocus={() => setOpen(true)} onBlur={() => window.setTimeout(() => setOpen(false), 130)} onChange={event => onChange(event.target.value, "")} onKeyDown={onKeyDown} placeholder="EAN lub SKU" />
    {open && results.length > 0 && <div className="fba-autocomplete-menu">{results.map(item => <button key={item.id} type="button" onMouseDown={event => event.preventDefault()} onClick={() => { onChange(item.eanSku, item.namePl); setOpen(false); }}><strong>{item.eanSku}</strong><span>{item.namePl}</span></button>)}</div>}
  </div>;
}

export default function Fba() {
  const { loading, isAuthenticated } = useAuth();
  const utils = trpc.useUtils();
  const gridRef = useRef<HTMLDivElement>(null);
  const [tab, setTab] = useState<"single" | "bundle">("single");
  const [search, setSearch] = useState("");
  const [showConnection, setShowConnection] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showAddCatalog, setShowAddCatalog] = useState(false);
  const [catalogDraft, setCatalogDraft] = useState<CatalogDraft>(() => blankCatalog("single"));
  const [settingsDraft, setSettingsDraft] = useState<FbaSettingsDraft>(defaultFbaSettings);
  const [cartonEdits, setCartonEdits] = useState<Record<number, number | null>>({});

  const singlesInput = useMemo(() => ({ category: "single" as const }), []);
  const bundlesInput = useMemo(() => ({ category: "bundle" as const }), []);
  const singlesQuery = trpc.fbaCatalog.list.useQuery(singlesInput, { enabled: isAuthenticated, refetchInterval: 15_000, refetchOnWindowFocus: true });
  const bundlesQuery = trpc.fbaCatalog.list.useQuery(bundlesInput, { enabled: isAuthenticated, refetchInterval: 15_000, refetchOnWindowFocus: true });
  const metaQuery = trpc.fba.meta.useQuery(undefined, { enabled: isAuthenticated });
  const settingsQuery = trpc.fba.settings.getConfig.useQuery(undefined, { enabled: isAuthenticated });
  const catalog = useMemo(() => [...(singlesQuery.data ?? []), ...(bundlesQuery.data ?? [])] as CatalogRow[], [singlesQuery.data, bundlesQuery.data]);
  const activeCatalog = ((tab === "single" ? singlesQuery.data : bundlesQuery.data) ?? []) as CatalogRow[];
  const visibleCatalog = useMemo(() => {
    const query = search.trim().toLocaleLowerCase("pl-PL");
    return !query ? activeCatalog : activeCatalog.filter(item => [item.namePl, item.nameDe, item.eanSku].some(value => value?.toLocaleLowerCase("pl-PL").includes(query)));
  }, [activeCatalog, search]);

  const refreshQueries = () => { utils.fbaCatalog.list.invalidate(); utils.fba.meta.invalidate(); utils.fba.settings.getConfig.invalidate(); };
  useEffect(() => {
    const config = settingsQuery.data;
    if (!config) return;
    setSettingsDraft({ spreadsheetId: config.spreadsheetId, singlesTabName: config.singlesTabName, bundlesTabName: config.bundlesTabName, autocompleteTabName: config.autocompleteTabName ?? "Katalog_Pojedyńcze", credentialType: config.credentialType as "apiKey" | "serviceAccount", credentialJson: "" });
  }, [settingsQuery.data]);

  const createCatalog = trpc.fbaCatalog.create.useMutation({ onSuccess: result => { result.syncError ? toast.warning(`Produkt zapisano lokalnie: ${result.syncError}`) : toast.success("Produkt dopisano do Google Sheets"); setShowAddCatalog(false); setCatalogDraft(blankCatalog("single")); refreshQueries(); }, onError: error => toast.error(error.message) });
  const updateCatalog = trpc.fbaCatalog.update.useMutation({ onSuccess: result => { result.syncError ? toast.warning(`Zmieniono lokalnie: ${result.syncError}`) : toast.success("Pakowność zaktualizowana"); refreshQueries(); }, onError: error => toast.error(error.message) });
  const archiveCatalog = trpc.fbaCatalog.archive.useMutation({ onSuccess: result => { result.syncError ? toast.warning(`Pozycję zarchiwizowano lokalnie: ${result.syncError}`) : toast.success("Pozycja zarchiwizowana"); refreshQueries(); }, onError: error => toast.error(error.message) });
  const refreshCatalog = trpc.fbaCatalog.refresh.useMutation({ onSuccess: result => { toast.success(`Odczyt z arkusza: ${result.created} dodano, ${result.updated} zaktualizowano, ${result.archived} zarchiwizowano.`); refreshQueries(); }, onError: error => toast.error(error.message) });
  const refreshActiveCategory = trpc.fbaCatalog.refreshCategory.useMutation({ onSuccess: () => utils.fbaCatalog.list.invalidate(), onError: error => toast.error(error.message) });
  const pushCatalog = trpc.fbaCatalog.pushAll.useMutation({ onSuccess: result => { result.errors.length ? toast.warning(`Wysłano ${result.synced} pozycji; ${result.errors.length} wymaga uwagi.`) : toast.success(`Wysłano ${result.synced} pozycji katalogu do Sheets`); refreshQueries(); }, onError: error => toast.error(error.message) });
  const saveFbaSettings = trpc.fba.settings.saveConfig.useMutation({ onSuccess: () => { toast.success("Niezależne ustawienia arkusza FBA zapisane"); setShowSettings(false); refreshQueries(); }, onError: error => toast.error(error.message) });
  const testFbaSettings = trpc.fba.settings.test.useMutation({ onSuccess: result => toast.success(`Połączenie działa. Zakładki: ${result.tabs.join(", ")}`), onError: error => toast.error(error.message) });

  useEffect(() => {
    if (!isAuthenticated) return;
    refreshActiveCategory.mutate({ category: tab });
  }, [isAuthenticated, tab]);

  const sheetUrl = metaQuery.data?.spreadsheetId ? `https://docs.google.com/spreadsheets/d/${metaQuery.data.spreadsheetId}/edit` : "";
  const appOrigin = typeof window === "undefined" ? "https://twoja-domena" : window.location.origin;
  const appsScript = [
    `const WEBHOOK_URL = ${JSON.stringify(`${appOrigin}/api/webhooks/fba`)};`,
    `const WEBHOOK_TOKEN = ${JSON.stringify(metaQuery.data?.webhookToken ?? "wczytywanie…")};`,
    `const USER_ID = ${metaQuery.data?.userId ?? 1};`,
    `const SINGLE_TAB = ${JSON.stringify(metaQuery.data?.singlesTabName ?? "FBA_Katalog_Pojedyńcze")};`,
    `const BUNDLE_TAB = ${JSON.stringify(metaQuery.data?.bundlesTabName ?? "FBA_Katalog_Zestawy")};`,
    `const ORDER_TAB = ${JSON.stringify("FBA_Zamówienia_DE")};`,
    "",
    "function installFbaTriggers() {",
    "  ScriptApp.getProjectTriggers().forEach(t => { if (['onFbaEdit', 'onFbaChange'].includes(t.getHandlerFunction())) ScriptApp.deleteTrigger(t); });",
    "  ScriptApp.newTrigger('onFbaEdit').forSpreadsheet(SpreadsheetApp.getActive()).onEdit().create();",
    "  ScriptApp.newTrigger('onFbaChange').forSpreadsheet(SpreadsheetApp.getActive()).onChange().create();",
    "}",
    "",
    "function notify(payload) {",
    "  UrlFetchApp.fetch(WEBHOOK_URL, { method: 'post', contentType: 'application/json', headers: { 'x-fba-webhook-token': WEBHOOK_TOKEN }, payload: JSON.stringify({ userId: USER_ID, ...payload }), muteHttpExceptions: true });",
    "}",
    "",
    "function onFbaEdit(e) {",
    "  const title = e.range.getSheet().getName();",
    "  if ([SINGLE_TAB, BUNDLE_TAB].includes(title)) notify({ entity: 'catalog', action: 'reconcile' });",
    "  if (title === ORDER_TAB && e.range.getRow() > 1) {",
    "    const row = e.range.getSheet().getRange(e.range.getRow(), 1, 1, 10).getValues()[0];",
    "    notify({ entity: 'orders', action: 'update', id: row[0], sheetRow: e.range.getRow(), status: row[1], warehouseNotes: row[2], productSku: row[3], productName: row[4], packagingWeight: row[5], quantity: row[6], amazonTitleDe: row[7], productNameDe: row[8], cartonQuantity: row[9] });",
    "  }",
    "}",
    "",
    "function onFbaChange(e) {",
    "  if (['INSERT_ROW', 'REMOVE_ROW', 'EDIT'].includes(e.changeType)) notify({ entity: 'catalog', action: 'reconcile' });",
    "  if (['INSERT_ROW', 'REMOVE_ROW'].includes(e.changeType)) notify({ entity: 'orders', action: 'reconcile' });",
    "}",
  ].join("\n");
  const copyScript = async () => { await navigator.clipboard.writeText(appsScript); toast.success("Skrypt Apps Script został skopiowany"); };
  const openAddModal = () => { const category: CatalogCategory = tab === "bundle" ? "bundle" : "single"; setCatalogDraft(blankCatalog(category)); setShowAddCatalog(true); };

  if (loading) return <div className="loading-screen"><Loader2 className="spin" />Ładowanie modułu FBA…</div>;
  if (!isAuthenticated) return <div className="login-screen"><section className="login-card"><div className="eyebrow">ZIELONA ESENCJA / FBA</div><h1>Magazyn DE,<br /><em>pod kontrolą.</em></h1><p>Zaloguj się, aby pracować na katalogu produktów i zamówieniach magazynowych.</p><button className="button primary" onClick={() => startLogin()}>Zaloguj się</button></section></div>;

  const metric = (key: "single" | "bundle") => `fba-kpi ${tab === key ? "active" : ""}`;
  return <main className="fba-main">
    <header className="fba-topbar"><div><div className="eyebrow">OPERACJE MAGAZYNOWE / DE</div><h1>Magazyn DE</h1><p>Katalog produktów i zamówienia w jednym spokojnym przepływie magazynowym.</p></div>
      <div className="fba-head-controls"><div className={`fba-connection ${metaQuery.data?.sheetsConfigured ? "ready" : ""}`}><button onClick={() => setShowConnection(value => !value)} aria-expanded={showConnection}><Cloud size={16} /><span>{metaQuery.data?.sheetsConfigured ? "Google Sheets połączony" : "Google Sheets niepołączony"}</span><Settings2 size={15} /></button>{showConnection && <div className="fba-connection-popover"><strong>{metaQuery.data?.sheetsConfigured ? "Niezależny arkusz FBA gotowy" : "Skonfiguruj niezależny arkusz FBA"}</strong><span>{metaQuery.data?.cache?.lastWebhookAt ? "Webhook odebrał ostatnią zmianę magazynową." : "Webhook oczekuje na pierwszą zmianę."}</span><button className="text-action" onClick={() => setShowSettings(true)}><Settings2 size={14} />Ustawienia arkusza FBA</button><button className="text-action" onClick={copyScript}><Copy size={14} />Kopiuj Apps Script</button></div>}</div>{sheetUrl ? <a className="icon-action sheet-link" href={sheetUrl} target="_blank" rel="noreferrer"><FileSpreadsheet size={18} /><span>Otwórz Google Sheets</span><ExternalLink size={13} /></a> : <button className="icon-action" onClick={() => setShowSettings(true)}><FileSpreadsheet size={18} /><span>Skonfiguruj FBA Sheets</span></button>}<button className="icon-action only-icon" onClick={() => refreshCatalog.mutate()} disabled={refreshCatalog.isPending} title="Odczytaj katalog z arkusza"><RefreshCw className={refreshCatalog.isPending ? "spin" : ""} size={18} /></button></div></header>
    <section className="fba-status-grid"><button className={metric("single")} onClick={() => setTab("single")}><span>Produkty pojedyncze</span><strong>{String(singlesQuery.data?.length ?? 0).padStart(2, "0")}</strong><Box size={29} /></button><button className={metric("bundle")} onClick={() => setTab("bundle")}><span>Zestawy</span><strong>{String(bundlesQuery.data?.length ?? 0).padStart(2, "0")}</strong><Boxes size={29} /></button><article className={metaQuery.data?.sheetsConfigured ? "is-ready" : ""}><span>Stan katalogu</span><strong>{metaQuery.data?.sheetsConfigured ? "Gotowy" : "Wymaga połączenia"}</strong><small>{metaQuery.data?.cache?.lastSheetsSyncAt ? "Cache zgodny z ostatnim odczytem" : "Oczekuje na pierwszy odczyt"}</small></article></section>
    <nav className="fba-tabs" aria-label="Zakładki Magazyn DE"><button className={tab === "single" ? "active" : ""} onClick={() => setTab("single")}><Box size={17} />Produkty pojedyncze</button><button className={tab === "bundle" ? "active" : ""} onClick={() => setTab("bundle")}><Boxes size={17} />Zestawy</button></nav>
    <section className="fba-panel catalog-panel"><div className="fba-panel-head"><div><div className="eyebrow">WSPÓLNY KATALOG</div><h2>{tab === "single" ? "Produkty pojedyncze" : "Zestawy"}</h2></div><button className="button primary" onClick={openAddModal}><Plus size={16} />Dodaj nowy produkt</button></div><div className="catalog-toolbar"><div className="search-control"><Search size={16} /><input value={search} onChange={event => setSearch(event.target.value)} placeholder="Szukaj po nazwie PL, DE, EAN lub SKU…" /></div><span>{visibleCatalog.length} aktywnych pozycji</span></div><div className="fba-table-scroll"><table className="fba-table catalog-table"><thead><tr><th>Nazwa PL</th><th>Nazwa DE</th><th>Kod EAN / SKU</th><th>Ilość w kartonie</th><th>Status</th><th /></tr></thead><tbody>{visibleCatalog.map(item => { const carton = cartonEdits[item.id] ?? item.cartonQuantity; return <tr key={item.id}><td><strong>{item.namePl}</strong></td><td>{item.nameDe || "—"}</td><td><code>{item.eanSku}</code></td><td><input className="carton-inline" inputMode="numeric" value={carton ?? ""} onChange={event => { if (/^\d*$/.test(event.target.value)) setCartonEdits(all => ({ ...all, [item.id]: event.target.value ? Number(event.target.value) : null })); }} onBlur={() => { if (carton !== item.cartonQuantity && carton && carton > 0) updateCatalog.mutate({ id: item.id, cartonQuantity: carton }); }} placeholder="—" /></td><td><span className="catalog-status active">Aktywny</span></td><td className="fba-actions"><button className="danger" onClick={() => { if (confirm("Zarchiwizować produkt?")) archiveCatalog.mutate({ id: item.id }); }} title="Archiwizuj"><Archive size={15} /></button></td></tr>; })}{visibleCatalog.length === 0 && <tr><td colSpan={6} className="empty-row"><strong>Brak aktywnych pozycji</strong><span>Dodaj produkt ręcznie lub odśwież katalog z Google Sheets.</span></td></tr>}</tbody></table></div></section>
    <footer className="fba-footer-actions"><button className="button ghost" onClick={() => refreshCatalog.mutate()} disabled={refreshCatalog.isPending}><Cloud size={16} />Odczytaj katalog z Sheets</button><button className="button primary" onClick={() => pushCatalog.mutate()} disabled={pushCatalog.isPending}><RefreshCw className={pushCatalog.isPending ? "spin" : ""} size={16} />Wyślij katalog do Sheets</button></footer>
    {showAddCatalog && <div className="modal-backdrop" onClick={() => setShowAddCatalog(false)}><section className="catalog-modal" onClick={event => event.stopPropagation()}><button className="modal-close" onClick={() => setShowAddCatalog(false)}><X size={19} /></button><div className="eyebrow">NOWY PRODUKT FBA</div><h2>{catalogDraft.category === "single" ? "Produkt pojedynczy" : "Zestaw"}</h2><div className="catalog-form"><label className="field-control"><span>Kategoria</span><select value={catalogDraft.category} onChange={event => setCatalogDraft(current => ({ ...current, category: event.target.value as CatalogCategory }))}><option value="single">Produkt pojedynczy</option><option value="bundle">Zestaw</option></select></label><label className="field-control"><span>Nazwa PL</span><input autoFocus value={catalogDraft.namePl} onChange={event => setCatalogDraft(current => ({ ...current, namePl: event.target.value }))} /></label><label className="field-control"><span>Nazwa DE</span><input value={catalogDraft.nameDe} onChange={event => setCatalogDraft(current => ({ ...current, nameDe: event.target.value }))} /></label><label className="field-control"><span>Kod EAN / SKU</span><input value={catalogDraft.eanSku} onChange={event => setCatalogDraft(current => ({ ...current, eanSku: event.target.value }))} /></label><label className="field-control"><span>Ilość w kartonie</span><input inputMode="numeric" value={catalogDraft.cartonQuantity ?? ""} onChange={event => { if (/^\d*$/.test(event.target.value)) setCatalogDraft(current => ({ ...current, cartonQuantity: event.target.value ? Number(event.target.value) : null })); }} /></label></div><button className="button primary catalog-submit" onClick={() => createCatalog.mutate(catalogDraft)} disabled={!catalogDraft.namePl || !catalogDraft.eanSku || createCatalog.isPending}><Plus size={16} />Dodaj do katalogu</button></section></div>}
    {showSettings && <div className="modal-backdrop" onClick={() => setShowSettings(false)}><section className="catalog-modal" onClick={event => event.stopPropagation()}><button className="modal-close" onClick={() => setShowSettings(false)}><X size={19} /></button><div className="eyebrow">NIEZALEŻNE POŁĄCZENIE FBA</div><h2>Arkusz Google Magazyn DE</h2><p className="modal-intro">To połączenie nie zmienia konfiguracji Reklamacji. Pozostaw pole poświadczeń puste, aby zachować zapisany dostęp.</p><div className="catalog-form"><label className="field-control"><span>Spreadsheet ID / URL</span><input value={settingsDraft.spreadsheetId} onChange={event => setSettingsDraft(current => ({ ...current, spreadsheetId: event.target.value }))} /></label><label className="field-control"><span>Typ dostępu</span><select value={settingsDraft.credentialType} onChange={event => setSettingsDraft(current => ({ ...current, credentialType: event.target.value as FbaSettingsDraft["credentialType"] }))}><option value="serviceAccount">Konto serwisowe JSON</option><option value="apiKey">Klucz API (tylko odczyt)</option></select></label><label className="field-control"><span>Zakładka: Produkty pojedyncze</span><input value={settingsDraft.singlesTabName} onChange={event => setSettingsDraft(current => ({ ...current, singlesTabName: event.target.value }))} /></label><label className="field-control"><span>Zakładka: Zestawy</span><input value={settingsDraft.bundlesTabName} onChange={event => setSettingsDraft(current => ({ ...current, bundlesTabName: event.target.value }))} /></label><label className="field-control"><span>Zakładka: Autocomplete produktów</span><input value={settingsDraft.autocompleteTabName} onChange={event => setSettingsDraft(current => ({ ...current, autocompleteTabName: event.target.value }))} /></label><label className="field-control full"><span>Poświadczenia (opcjonalnie przy zmianie)</span><textarea rows={4} value={settingsDraft.credentialJson} placeholder="Zachowano bezpiecznie — wklej tylko, aby zastąpić." onChange={event => setSettingsDraft(current => ({ ...current, credentialJson: event.target.value }))} /></label></div><div className="modal-actions"><button className="button ghost" onClick={() => testFbaSettings.mutate()} disabled={testFbaSettings.isPending}><Cloud size={16} />Testuj połączenie</button><button className="button primary" onClick={() => saveFbaSettings.mutate(settingsDraft)} disabled={saveFbaSettings.isPending}><Save size={16} />Zapisz ustawienia FBA</button></div></section></div>}
  </main>;
}
