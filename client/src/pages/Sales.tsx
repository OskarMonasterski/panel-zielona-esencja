import { useEffect, useMemo, useState } from "react";
import { useSearch } from "wouter";
import { toast } from "sonner";
import type { inferRouterOutputs } from "@trpc/server";
import type { AppRouter } from "../../../server/routers";
import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";
import { SalesTrendChart } from "@/components/SalesTrendChart";
import { ArrowDown, ArrowUp, ChevronDown, ChevronUp, Download, ExternalLink, Loader2, RefreshCw, Search, Settings2, X } from "lucide-react";

type Product = inferRouterOutputs<AppRouter>["sales"]["products"]["products"][number];
type SortKey = "namePl" | "salesTotal30" | "salesFba30" | "salesFbm30" | "delta7" | "share" | "coverageFbaWithInbound" | "coverageFbm" | "fbaToShip" | "fbmToOrder";

const fmt = (n: number | null | undefined) => n == null ? "—" : n.toLocaleString("pl-PL");
export const pct = (n: number) => `${n.toLocaleString("pl-PL", { maximumFractionDigits: 1 })}%`;
const fmtDay = (day?: string | null) => day ? new Date(`${day}T00:00:00`).toLocaleDateString("pl-PL", { day: "numeric", month: "long", year: "numeric" }) : "—";

export function CatBadge({ cat }: { cat: string | null }) {
  return cat ? <span className={`cat-badge cat-${cat.toLowerCase()}`}>{cat}</span> : <span className="cat-badge cat-none">–</span>;
}

export function Delta({ value, pct }: { value: number | null; pct?: number | null }) {
  if (value == null) return <span className="delta none" title="Brak danych sprzed tygodnia">—</span>;
  if (value === 0) return <span className="delta flat">0</span>;
  const up = value > 0;
  return <span className={`delta ${up ? "up" : "down"}`}>{up ? <ArrowUp size={12} /> : <ArrowDown size={12} />}{fmt(Math.abs(value))}{pct != null ? <small> ({up ? "+" : "−"}{Math.abs(pct).toLocaleString("pl-PL")}%)</small> : null}</span>;
}

export function Coverage({ days, warn }: { days: number | null; warn: boolean }) {
  if (days == null) return <span className="cov none">—</span>;
  return <span className={`cov ${warn ? "warn" : days > 60 ? "high" : "ok"}`}>{days === 1 ? "1 dzień" : `${days} dni`}</span>;
}

function ProductDrawer({ product, onClose }: { product: Product; onClose: () => void }) {
  const historyQuery = trpc.sales.productHistory.useQuery({ ean: product.ean });
  const data = (historyQuery.data ?? []).map(r => ({ day: r.day, fba: r.salesFba30, fbm: r.salesFbm30 }));
  return <>
    <div className="menu-overlay" onClick={onClose} />
    <aside className="sales-drawer" role="dialog" aria-label={product.namePl}>
      <header><div><div className="eyebrow">EAN {product.ean}</div><h2>{product.namePl}</h2><div className="sales-drawer-cats">Kat. FBA <CatBadge cat={product.catFba} /> Kat. FBM <CatBadge cat={product.catFbm} /></div></div><button className="sc-icon-btn" onClick={onClose} aria-label="Zamknij"><X size={16} /></button></header>
      <section className="drawer-stats">
        <div><span>Sprzedaż 30 dni</span><b>{fmt(product.salesTotal30)}</b><small>FBA {fmt(product.salesFba30)} · FBM {fmt(product.salesFbm30)}</small></div>
        <div><span>Zmiana 7 dni</span><b><Delta value={product.delta7} pct={product.delta7Pct} /></b><small>udział {pct(product.share)} sprzedaży</small></div>
        <div><span>Dziennie</span><b>{fmt(product.dailyFba + product.dailyFbm)}</b><small>FBA {product.dailyFba} · FBM {product.dailyFbm}</small></div>
      </section>
      <h3>Historia sprzedaży (30 dni kroczące)</h3>
      {historyQuery.isLoading ? <div className="sc-muted"><Loader2 className="spin" size={16} /> Wczytywanie…</div> : <SalesTrendChart data={data} height={200} />}
      {data.length < 2 && <p className="sc-muted small">Historia od {fmtDay(data[0]?.day)}. Linia trendu pojawi się po kolejnych dniach pobrań.</p>}
      <div className="drawer-grid">
        <section><h3>FBA (Amazon)</h3>
          <dl><dt>Dostępne</dt><dd>{fmt(product.availFba)}</dd><dt>W drodze</dt><dd>{fmt(product.inboundFba)}</dd><dt>Rezerwacje</dt><dd>{fmt(product.reservedFba)}</dd><dt>Pokrycie (dost. + w drodze)</dt><dd><Coverage days={product.coverageFbaWithInbound} warn={product.fbaDecision === "Wysłać"} /></dd><dt>Decyzja</dt><dd><span className={`decision ${product.fbaDecision === "Wysłać" ? "act" : "ok"}`}>{product.fbaDecision === "Wysłać" ? `Wysłać ${fmt(product.fbaToShip)} szt.` : "Ok"}</span></dd></dl>
        </section>
        <section><h3>FBM (magazyn)</h3>
          <dl><dt>Stan w magazynie</dt><dd>{fmt(product.stockFbm)}</dd><dt>Pokrycie</dt><dd><Coverage days={product.coverageFbm} warn={product.fbmDecision === "Zamówić"} /></dd><dt>Decyzja</dt><dd><span className={`decision ${product.fbmDecision === "Zamówić" ? "act" : "ok"}`}>{product.fbmDecision === "Zamówić" ? `Zamówić ${fmt(product.fbmToOrder)} szt.` : "Ok"}</span></dd></dl>
        </section>
      </div>
    </aside>
  </>;
}

export default function Sales() {
  const { isAuthenticated } = useAuth();
  const search = useSearch();
  const utils = trpc.useUtils();
  const productsQuery = trpc.sales.products.useQuery(undefined, { enabled: isAuthenticated, refetchOnWindowFocus: true });
  const statusQuery = trpc.sales.status.useQuery(undefined, { enabled: isAuthenticated });
  const [query, setQuery] = useState("");
  const [cat, setCat] = useState<"all" | "A" | "B" | "C" | "D">("all");
  const [catBasis, setCatBasis] = useState<"any" | "fba" | "fbm">("any");
  const [decision, setDecision] = useState<"all" | "ship" | "order">("all");
  const [onlySelling, setOnlySelling] = useState(true);
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: "salesTotal30", dir: -1 });
  const [selected, setSelected] = useState<Product | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const [sheetId, setSheetId] = useState("");

  useEffect(() => {
    const params = new URLSearchParams(search);
    if (params.get("q") !== null) setQuery(params.get("q") ?? "");
    const d = params.get("decyzja");
    if (d === "wyslac") setDecision("ship");
    if (d === "zamowic") setDecision("order");
    const k = params.get("kat")?.toUpperCase();
    if (k === "A" || k === "B" || k === "C" || k === "D") setCat(k);
  }, [search]);
  useEffect(() => { if (statusQuery.data) setSheetId(statusQuery.data.spreadsheetId); }, [statusQuery.data]);

  const sync = trpc.sales.sync.useMutation({
    onSuccess: r => { toast.success(`Pobrano ${fmt(r.rows)} wierszy z arkusza (ostatni dzień: ${fmtDay(r.latestDay)})${r.newAlerts ? ` · nowe powiadomienia: ${r.newAlerts}` : ""}`); utils.sales.invalidate(); utils.alerts.invalidate(); },
    onError: e => { toast.error(e.message); utils.sales.status.invalidate(); },
  });
  const alertParamsQuery = trpc.alerts.getParams.useQuery(undefined, { enabled: isAuthenticated });
  const [ap, setAp] = useState({ lowStockDays: 7, changePct: 20, minSales: 100 });
  useEffect(() => { if (alertParamsQuery.data) setAp(alertParamsQuery.data); }, [alertParamsQuery.data]);
  const saveAp = trpc.alerts.saveParams.useMutation({ onSuccess: () => { toast.success("Zapisano progi powiadomień"); utils.alerts.invalidate(); } });
  const saveSheet = trpc.sales.saveSpreadsheet.useMutation({ onSuccess: () => { toast.success("Zapisano ID arkusza"); utils.sales.status.invalidate(); } });

  const products = productsQuery.data?.products ?? [];
  const filtered = useMemo(() => {
    const q = query.trim().toLocaleLowerCase("pl-PL");
    const list = products.filter(p => {
      if (onlySelling && p.salesTotal30 <= 0) return false;
      if (q && !`${p.namePl} ${p.ean}`.toLocaleLowerCase("pl-PL").includes(q)) return false;
      if (cat !== "all") {
        const match = catBasis === "fba" ? p.catFba === cat : catBasis === "fbm" ? p.catFbm === cat : p.catFba === cat || p.catFbm === cat;
        if (!match) return false;
      }
      if (decision === "ship" && p.fbaDecision !== "Wysłać") return false;
      if (decision === "order" && p.fbmDecision !== "Zamówić") return false;
      return true;
    });
    const val = (p: Product) => p[sort.key] ?? (sort.dir === 1 ? Infinity : -Infinity);
    return list.sort((a, b) => sort.key === "namePl" ? a.namePl.localeCompare(b.namePl, "pl") * sort.dir : ((val(a) as number) - (val(b) as number)) * sort.dir);
  }, [products, query, cat, catBasis, decision, onlySelling, sort]);

  const totals = useMemo(() => ({
    fba: filtered.reduce((s, p) => s + p.salesFba30, 0),
    fbm: filtered.reduce((s, p) => s + p.salesFbm30, 0),
    ship: filtered.filter(p => p.fbaDecision === "Wysłać").length,
    order: filtered.filter(p => p.fbmDecision === "Zamówić").length,
  }), [filtered]);

  const th = (key: SortKey, label: string, cls = "") => <th className={`sortable ${cls}`} onClick={() => setSort(s => ({ key, dir: s.key === key ? (s.dir === 1 ? -1 : 1) : (key === "namePl" ? 1 : -1) }))} aria-sort={sort.key === key ? (sort.dir === 1 ? "ascending" : "descending") : "none"}>
    <span>{label}{sort.key === key && (sort.dir === 1 ? <ChevronUp size={12} /> : <ChevronDown size={12} />)}</span>
  </th>;

  const exportCsv = () => {
    const head = ["EAN", "Produkt", "Kat. FBA", "Kat. FBM", "Sprzedaż FBA 30 dni", "Sprzedaż FBM 30 dni", "Razem", "Zmiana 7 dni", "Udział %", "Dostępne FBA", "W drodze FBA", "Pokrycie FBA (dni)", "Stan FBM", "Pokrycie FBM (dni)", "Decyzja FBA", "Ile wysłać", "Decyzja FBM", "Ile zamówić"];
    const rows = filtered.map(p => [p.ean, p.namePl, p.catFba ?? "", p.catFbm ?? "", p.salesFba30, p.salesFbm30, p.salesTotal30, p.delta7 ?? "", String(p.share).replace(".", ","), p.availFba, p.inboundFba, p.coverageFbaWithInbound ?? "", p.stockFbm, p.coverageFbm ?? "", p.fbaDecision, p.fbaToShip, p.fbmDecision, p.fbmToOrder]);
    const csv = [head, ...rows].map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(";")).join("\n");
    const url = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a"); a.href = url; a.download = `sprzedaz-${productsQuery.data?.latestDay ?? "dane"}.csv`; a.click(); URL.revokeObjectURL(url);
  };

  const st = statusQuery.data;
  const empty = !productsQuery.isLoading && products.length === 0;

  return <main className="sales-page">
    <header className="sales-head">
      <div><h1>Sprzedaż FBA / FBM</h1><p>Dane z arkusza „Braki” · stan na <b>{fmtDay(productsQuery.data?.latestDay)}</b>{st?.lastSync ? ` · pobrano ${new Date(st.lastSync.at).toLocaleString("pl-PL", { day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit" })}` : ""} · historia: {(productsQuery.data?.daysCount ?? 0) === 1 ? "1 dzień" : `${productsQuery.data?.daysCount ?? 0} dni`}</p></div>
      <div className="sales-head-actions">
        <button className="sc-chip" onClick={exportCsv} disabled={!filtered.length}><Download size={14} />Eksport CSV</button>
        <button className="sc-chip" onClick={() => sync.mutate()} disabled={sync.isPending}><RefreshCw size={14} className={sync.isPending ? "spin" : ""} />{sync.isPending ? "Pobieranie…" : "Pobierz z arkusza"}</button>
        <div className="sales-settings-wrap">
          <button className="sc-icon-btn" onClick={() => setShowSettings(v => !v)} aria-label="Ustawienia źródła danych" title="Źródło danych"><Settings2 size={15} /></button>
          {showSettings && st && <div className="sales-settings">
            <strong>Źródło danych</strong>
            <label>ID arkusza Google<input value={sheetId} onChange={e => setSheetId(e.target.value)} /></label>
            <div className="sales-settings-row"><button className="text-action" onClick={() => saveSheet.mutate({ spreadsheetId: sheetId })}>Zapisz</button><a className="text-action" href={`https://docs.google.com/spreadsheets/d/${st.spreadsheetId}/edit`} target="_blank" rel="noreferrer">Otwórz arkusz <ExternalLink size={12} /></a></div>
            <p>Zakładki: <b>Historia</b> (A:M) i <b>Ustawienia</b>. Automatyczne pobieranie codziennie po 7:45, gdy panel jest włączony.</p>
            <p className={st.hasCredentials ? "ok" : "warn"}>{st.hasCredentials ? "Klucz konta serwisowego: zapisany (z ustawień Arkusza Google)." : "Brak klucza konta serwisowego – wpisz go w Rejestrze zgłoszeń → ustawienia Arkusza Google."}</p>
            {st.serviceAccountEmail && <p>Udostępnij arkusz (Wyświetlający) adresowi:<br /><b className="mono">{st.serviceAccountEmail}</b></p>}
            {st.ticketsSheetIsSalesSheet && <p className="warn">Uwaga: w ustawieniach Rejestru zgłoszeń wpisany jest arkusz „Braki”. Reklamacje powinny wskazywać swój arkusz „Reklamacje”.</p>}
            {st.lastError && <p className="warn">Ostatni błąd: {st.lastError}</p>}
            <strong className="settings-sub">Progi powiadomień</strong>
            <div className="settings-grid">
              <label>Kończy się (kat. A), dni zapasu poniżej<input type="number" min={1} max={90} value={ap.lowStockDays} onChange={e => setAp({ ...ap, lowStockDays: Number(e.target.value) })} /></label>
              <label>Zmiana sprzedaży w tydzień, % od<input type="number" min={5} max={200} value={ap.changePct} onChange={e => setAp({ ...ap, changePct: Number(e.target.value) })} /></label>
              <label>Tylko produkty od (szt./30 dni)<input type="number" min={0} value={ap.minSales} onChange={e => setAp({ ...ap, minSales: Number(e.target.value) })} /></label>
            </div>
            <div className="sales-settings-row"><button className="text-action" onClick={() => saveAp.mutate(ap)}>Zapisz progi</button></div>
          </div>}
        </div>
      </div>
    </header>

    <div className="sales-filters">
      <div className="sales-search"><Search size={15} /><input value={query} onChange={e => setQuery(e.target.value)} placeholder="Szukaj produktu lub EAN…" />{query && <button onClick={() => setQuery("")} aria-label="Wyczyść"><X size={13} /></button>}</div>
      <div className="seg" role="group" aria-label="Kategoria">{(["all", "A", "B", "C", "D"] as const).map(k => <button key={k} className={cat === k ? "on" : ""} onClick={() => setCat(k)}>{k === "all" ? "Wszystkie" : `Kat. ${k}`}</button>)}</div>
      <select value={catBasis} onChange={e => setCatBasis(e.target.value as typeof catBasis)} aria-label="Kategoria według kanału"><option value="any">kat. FBA lub FBM</option><option value="fba">kat. FBA</option><option value="fbm">kat. FBM</option></select>
      <select value={decision} onChange={e => setDecision(e.target.value as typeof decision)} aria-label="Decyzja"><option value="all">Wszystkie decyzje</option><option value="ship">Do wysłania na FBA</option><option value="order">Do zamówienia (FBM)</option></select>
      <label className="sales-check"><input type="checkbox" checked={onlySelling} onChange={e => setOnlySelling(e.target.checked)} />Tylko ze sprzedażą</label>
    </div>

    <div className="sales-summary-line"><b>{fmt(filtered.length)}</b> produktów · FBA <b>{fmt(totals.fba)}</b> szt. · FBM <b>{fmt(totals.fbm)}</b> szt. (30 dni) · do wysłania <b>{totals.ship}</b> · do zamówienia <b>{totals.order}</b></div>

    <section className="sc-widget sales-table-wrap">
      {productsQuery.isLoading ? <div className="sc-muted"><Loader2 className="spin" size={16} /> Wczytywanie…</div>
        : empty ? <div className="sales-empty"><strong>Brak danych sprzedaży</strong><p>Kliknij „Pobierz z arkusza”. Potrzebny jest klucz konta serwisowego Google z dostępem do arkusza „Braki”.</p>{st?.lastError && <p className="sales-error">Ostatni błąd: {st.lastError}</p>}<button className="button primary" onClick={() => sync.mutate()} disabled={sync.isPending}><RefreshCw size={15} className={sync.isPending ? "spin" : ""} />{sync.isPending ? "Pobieranie…" : "Pobierz z arkusza"}</button></div>
        : <div className="table-scroll"><table className="sales-table">
          <thead><tr><th>Kat.<br /><small>FBA/FBM</small></th>{th("namePl", "Produkt")}{th("salesFba30", "FBA 30 dni", "num")}{th("salesFbm30", "FBM 30 dni", "num")}{th("salesTotal30", "Razem", "num")}{th("delta7", "Zmiana 7 dni", "num")}{th("share", "Udział", "num")}{th("coverageFbaWithInbound", "Pokrycie FBA", "num")}{th("coverageFbm", "Pokrycie FBM", "num")}{th("fbaToShip", "Wysłać na FBA", "num")}{th("fbmToOrder", "Zamówić", "num")}</tr></thead>
          <tbody>{filtered.map(p => <tr key={p.ean} onClick={() => setSelected(p)} tabIndex={0} onKeyDown={e => { if (e.key === "Enter") setSelected(p); }}>
            <td className="cats"><CatBadge cat={p.catFba} /><CatBadge cat={p.catFbm} /></td>
            <td><span className="prod-name">{p.namePl}</span><small className="prod-ean">{p.ean}</small></td>
            <td className="num">{fmt(p.salesFba30)}</td>
            <td className="num">{fmt(p.salesFbm30)}</td>
            <td className="num strong">{fmt(p.salesTotal30)}</td>
            <td className="num"><Delta value={p.delta7} /></td>
            <td className="num muted">{pct(p.share)}</td>
            <td className="num"><Coverage days={p.coverageFbaWithInbound} warn={p.fbaDecision === "Wysłać"} /></td>
            <td className="num"><Coverage days={p.coverageFbm} warn={p.fbmDecision === "Zamówić"} /></td>
            <td className="num">{p.fbaDecision === "Wysłać" ? <span className="decision act">{fmt(p.fbaToShip)}</span> : <span className="decision ok">Ok</span>}</td>
            <td className="num">{p.fbmDecision === "Zamówić" ? <span className="decision act">{fmt(p.fbmToOrder)}</span> : <span className="decision ok">Ok</span>}</td>
          </tr>)}</tbody>
        </table></div>}
    </section>
    {selected && <ProductDrawer product={selected} onClose={() => setSelected(null)} />}
  </main>;
}
