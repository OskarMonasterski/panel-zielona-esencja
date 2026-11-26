import { useEffect, useMemo, useRef, useState } from "react";
import { useSearch } from "wouter";
import { toast } from "sonner";
import type { inferRouterOutputs } from "@trpc/server";
import type { AppRouter } from "../../../server/routers";
import { trpc } from "@/lib/trpc";
import { useRole } from "@/hooks/useRole";
import { SalesTrendChart, seriesColors } from "@/components/SalesTrendChart";
import { useTheme } from "@/contexts/ThemeContext";
import { CatBadge } from "@/pages/Sales";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { AlertCircle, Archive, ArchiveRestore, ChevronDown, ChevronUp, Download, FlaskConical, History, Loader2, Lock, Package, Pencil, Plus, Save, Search, Upload, X } from "lucide-react";

type Out = inferRouterOutputs<AppRouter>["products"];
type Product = Out["list"]["products"][number];
type Raw = Out["list"]["rawMaterials"][number];

const fmt = (n: number | null | undefined, d = 0) => n == null ? "—" : n.toLocaleString("pl-PL", { maximumFractionDigits: d });
const weightTxt = (g: number | null) => g == null ? "—" : g >= 1000 ? `${fmt(g / 1000, 2)} kg` : `${fmt(g, 2)} g`;
const ISSUE: Record<string, string> = { noWeight: "Brak wagi", noCarton: "Brak szt./karton", noPallet: "Brak kartonów/paletę", noRawStock: "Brak stanu surowca", duplicateEan: "Duplikat EAN", noNameDe: "Brak nazwy DE", checkNames: "Sprawdź nazwy" };
const FIELD: Record<string, string> = { ean: "EAN", namePl: "Nazwa PL", nameDe: "Nazwa DE", qtyPerSet: "Szt. w zestawie", unitWeightG: "Waga (g)", vatRate: "VAT", channelFba: "FBA", channelFbm: "FBM", cartonQty: "Szt. w kartonie", cartonsPerPallet: "Kartonów/paleta", rawMaterialId: "Surowiec", status: "Status", notes: "Uwagi", utworzono: "Utworzono produkt", "utworzono (import CSV)": "Utworzono (import CSV)", stockKg: "Stan surowca (kg)", name: "Nazwa surowca" };
const monthLabel = (m: string) => { const [y, mm] = m.split("-"); return `${["sty", "lut", "mar", "kwi", "maj", "cze", "lip", "sie", "wrz", "paź", "lis", "gru"][Number(mm) - 1]} ${y.slice(2)}`; };

function Spark({ values }: { values: number[] | null }) {
  if (!values?.length) return <span className="spark-empty">—</span>;
  const max = Math.max(...values, 1);
  return <span className="spark" title={values.map(v => fmt(v)).join(" · ")}>{values.map((v, i) => <i key={i} style={{ height: `${Math.max(8, (v / max) * 100)}%` }} />)}</span>;
}

function downloadText(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a"); a.href = url; a.download = name; a.click(); URL.revokeObjectURL(url);
}

/* ---------- Formularz produktu (dodawanie i edycja) ---------- */
type Draft = { ean: string; namePl: string; nameDe: string; qtyPerSet: string; unitWeightG: string; vatRate: string; channelFba: boolean; channelFbm: boolean; cartonQty: string; cartonsPerPallet: string; rawMaterialId: string; newRawMaterialName: string; notes: string };
const emptyDraft: Draft = { ean: "", namePl: "", nameDe: "", qtyPerSet: "1", unitWeightG: "", vatRate: "7", channelFba: false, channelFbm: true, cartonQty: "", cartonsPerPallet: "8", rawMaterialId: "", newRawMaterialName: "", notes: "" };
const toDraft = (p: Product): Draft => ({ ean: p.ean, namePl: p.namePl, nameDe: p.nameDe ?? "", qtyPerSet: String(p.qtyPerSet), unitWeightG: p.unitWeightG == null ? "" : String(p.unitWeightG), vatRate: String(p.vatRate), channelFba: p.channelFba, channelFbm: p.channelFbm, cartonQty: p.cartonQty == null ? "" : String(p.cartonQty), cartonsPerPallet: p.cartonsPerPallet == null ? "" : String(p.cartonsPerPallet), rawMaterialId: p.rawMaterialId ? String(p.rawMaterialId) : "", newRawMaterialName: "", notes: p.notes ?? "" });
const numOrNull = (s: string) => { const t = s.trim().replace(",", "."); if (!t) return null; const n = Number(t); return Number.isFinite(n) ? n : null; };
function draftToInput(d: Draft) {
  return {
    ean: d.ean.trim(), namePl: d.namePl.trim(), nameDe: d.nameDe.trim() || null, qtyPerSet: Math.max(1, Math.round(numOrNull(d.qtyPerSet) ?? 1)),
    unitWeightG: numOrNull(d.unitWeightG), vatRate: Math.round(numOrNull(d.vatRate) ?? 7), channelFba: d.channelFba, channelFbm: d.channelFbm,
    cartonQty: numOrNull(d.cartonQty) == null ? null : Math.round(numOrNull(d.cartonQty)!), cartonsPerPallet: numOrNull(d.cartonsPerPallet) == null ? null : Math.round(numOrNull(d.cartonsPerPallet)!),
    rawMaterialId: d.rawMaterialId && d.rawMaterialId !== "new" ? Number(d.rawMaterialId) : null, newRawMaterialName: d.rawMaterialId === "new" ? d.newRawMaterialName.trim() || null : null, notes: d.notes.trim() || null,
  };
}

function ProductForm({ draft, setDraft, raws, disabled }: { draft: Draft; setDraft: (d: Draft) => void; raws: Raw[]; disabled: boolean }) {
  const set = (k: keyof Draft, v: string | boolean) => setDraft({ ...draft, [k]: v });
  const field = (k: keyof Draft, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => <label className="pf-field"><span>{label}</span><input value={draft[k] as string} onChange={e => set(k, e.target.value)} disabled={disabled} {...props} /></label>;
  return <div className="pf-grid">
    <div className="pf-section">Dane podstawowe</div>
    {field("namePl", "Nazwa PL *", { placeholder: "np. Gluten pszenny 1kg" })}
    {field("nameDe", "Nazwa DE (Amazon)", { placeholder: "np. Weizengluten 1kg" })}
    {field("ean", "EAN *", { inputMode: "numeric", placeholder: "13 cyfr" })}
    <div className="pf-row2">{field("qtyPerSet", "Szt. w zestawie", { inputMode: "numeric" })}{field("vatRate", "VAT %", { inputMode: "numeric" })}</div>
    <div className="pf-field"><span>Kanały sprzedaży</span><div className="pf-checks"><label><input type="checkbox" checked={draft.channelFba} onChange={e => set("channelFba", e.target.checked)} disabled={disabled} />FBA</label><label><input type="checkbox" checked={draft.channelFbm} onChange={e => set("channelFbm", e.target.checked)} disabled={disabled} />FBM</label></div></div>
    <div className="pf-section">Logistyka</div>
    {field("unitWeightG", "Waga 1 szt. (g)", { inputMode: "decimal", placeholder: "np. 500" })}
    {field("cartonQty", "Szt. w kartonie zbiorczym", { inputMode: "numeric" })}
    {field("cartonsPerPallet", "Kartonów na palecie", { inputMode: "numeric" })}
    <div className="pf-section">Surowiec</div>
    <label className="pf-field pf-wide"><span>Z jakiego surowca powstaje</span>
      <select value={draft.rawMaterialId} onChange={e => set("rawMaterialId", e.target.value)} disabled={disabled}>
        <option value="">— nie przypisano —</option>
        <option value="new">+ Nowy surowiec…</option>
        {raws.map(r => <option key={r.id} value={r.id}>{r.name}{r.stockKg != null ? ` · ${fmt(r.stockKg, 1)} kg` : " · stan nieznany"}</option>)}
      </select>
    </label>
    {draft.rawMaterialId === "new" && field("newRawMaterialName", "Nazwa nowego surowca", { placeholder: "np. Gluten pszenny" })}
    <label className="pf-field pf-wide"><span>Uwagi</span><textarea rows={2} value={draft.notes} onChange={e => set("notes", e.target.value)} disabled={disabled} /></label>
  </div>;
}

/* ---------- Karta produktu ---------- */
function ProductCard({ id, raws, onClose }: { id: number; raws: Raw[]; onClose: () => void }) {
  const { can } = useRole();
  const { theme } = useTheme();
  const c = seriesColors(theme);
  const utils = trpc.useUtils();
  const q = trpc.products.get.useQuery({ id });
  const [tab, setTab] = useState<"dane" | "sprzedaz" | "historia">("dane");
  const [draft, setDraft] = useState<Draft | null>(null);
  const update = trpc.products.update.useMutation({ onSuccess: r => { toast.success(r.changed ? `Zapisano (${r.changed} zmian)` : "Bez zmian"); utils.products.invalidate(); setDraft(null); }, onError: e => toast.error(e.message) });
  const setStatus = trpc.products.setStatus.useMutation({ onSuccess: () => { toast.success("Zmieniono status"); utils.products.invalidate(); }, onError: e => toast.error(e.message) });
  const p = q.data;
  const editable = can(["biuro"]);
  useEffect(() => { setDraft(null); }, [id]);
  return <>
    <div className="menu-overlay" onClick={onClose} />
    <aside className="sales-drawer product-card" role="dialog" aria-label="Karta produktu">
      {!p ? <div className="sc-muted"><Loader2 className="spin" size={16} /> Wczytywanie…</div> : <>
        <header>
          <div><div className="eyebrow">EAN {p.ean}{p.status === "archived" && " · ZARCHIWIZOWANY"}</div><h2>{p.namePl}</h2><div className="pc-sub">{p.nameDe || <em>brak nazwy DE</em>}</div>
            <div className="pc-chips">{p.channelFba && <span className="ch-chip fba">FBA</span>}{p.channelFbm && <span className="ch-chip fbm">FBM</span>}<span className="pc-cat">Kat. FBA <CatBadge cat={p.catFba} /> FBM <CatBadge cat={p.catFbm} /></span></div>
          </div>
          <button className="sc-icon-btn" onClick={onClose} aria-label="Zamknij"><X size={16} /></button>
        </header>
        {p.issues.length > 0 && <div className="pc-issues"><AlertCircle size={14} />Do uzupełnienia: {p.issues.map(i => ISSUE[i]).join(", ")}</div>}
        <div className="seg pc-tabs" role="tablist">{([["dane", "Dane"], ["sprzedaz", "Sprzedaż"], ["historia", "Historia zmian"]] as const).map(([k, l]) => <button key={k} className={tab === k ? "on" : ""} onClick={() => setTab(k)}>{l}</button>)}</div>

        {tab === "dane" && (draft ? <>
          <ProductForm draft={draft} setDraft={setDraft} raws={raws} disabled={update.isPending} />
          <div className="pc-actions"><button className="sc-chip" onClick={() => setDraft(null)}>Anuluj</button><button className="button primary small" disabled={update.isPending} onClick={() => update.mutate({ id, ...draftToInput(draft) })}><Save size={14} />Zapisz zmiany</button></div>
        </> : <>
          <dl className="pc-dl">
            <dt>Szt. w zestawie</dt><dd>{p.qtyPerSet}</dd>
            <dt>Waga 1 szt.</dt><dd>{weightTxt(p.unitWeightG)}</dd>
            <dt>VAT</dt><dd>{p.vatRate}%</dd>
            <dt>Szt. w kartonie zbiorczym</dt><dd>{fmt(p.cartonQty)}</dd>
            <dt>Kartonów na palecie</dt><dd>{fmt(p.cartonsPerPallet)}</dd>
            <dt>Sztuk na palecie</dt><dd>{p.cartonQty && p.cartonsPerPallet ? fmt(p.cartonQty * p.cartonsPerPallet) : "—"}</dd>
            <dt>Sprzedaż 30 dni</dt><dd>{p.salesFba30 == null ? "—" : `FBA ${fmt(p.salesFba30)} · FBM ${fmt(p.salesFbm30)}`}</dd>
          </dl>
          <div className="pc-raw">
            <div className="pc-raw-head"><FlaskConical size={15} /><strong>Surowiec</strong></div>
            {p.rawMaterial ? <>
              <div className="pc-raw-name">{p.rawMaterial.name}</div>
              <div className="pc-raw-stats"><span>Na stanie: <b>{p.rawMaterial.stockKg == null ? "nieznany" : `${fmt(p.rawMaterial.stockKg, 1)} kg`}</b></span><span>Wystarczy na: <b>{p.unitsFromRaw == null ? "—" : `${fmt(p.unitsFromRaw)} szt.`}</b></span></div>
              {p.siblings.length > 0 && <div className="pc-raw-siblings">Ten sam surowiec: {p.siblings.map(s => s.namePl).join(", ")}</div>}
              {p.rawMaterial.stockUpdatedAt && <small>Stan z {new Date(p.rawMaterial.stockUpdatedAt).toLocaleDateString("pl-PL")}</small>}
            </> : <div className="sc-muted small">Nie przypisano surowca.</div>}
          </div>
          {p.notes && <div className="pc-notes">{p.notes}</div>}
          <div className="pc-actions">
            {editable ? <>
              {p.status === "active" ? <button className="sc-chip" onClick={() => setStatus.mutate({ id, status: "archived" })}><Archive size={14} />Archiwizuj</button> : <button className="sc-chip" onClick={() => setStatus.mutate({ id, status: "active" })}><ArchiveRestore size={14} />Przywróć</button>}
              <button className="button primary small" onClick={() => setDraft(toDraft(p as unknown as Product))}><Pencil size={14} />Edytuj</button>
            </> : <span className="sc-muted small"><Lock size={13} /> Edycja produktów: tylko biuro</span>}
          </div>
        </>)}

        {tab === "sprzedaz" && <>
          <h3>Sprzedaż miesięczna (szt.)</h3>
          {p.monthly.length ? <div className="pc-monthly"><ResponsiveContainer width="100%" height={210}>
            <BarChart data={p.monthly.map(m => ({ month: monthLabel(m.month), FBA: m.fba, FBM: m.fbm }))} margin={{ top: 6, right: 6, bottom: 0, left: 0 }}>
              <CartesianGrid stroke={c.grid} vertical={false} /><XAxis dataKey="month" tick={{ fill: c.axis, fontSize: 11 }} axisLine={{ stroke: c.grid }} tickLine={false} /><YAxis tick={{ fill: c.axis, fontSize: 11 }} axisLine={false} tickLine={false} width={44} />
              <Tooltip cursor={{ fill: "rgba(120,140,125,.12)" }} contentStyle={{ borderRadius: 10, border: `1px solid ${c.grid}`, background: c.surface, fontSize: 12 }} formatter={(v: number) => `${fmt(v)} szt.`} />
              <Bar dataKey="FBA" stackId="s" fill={c.fba} stroke={c.surface} strokeWidth={1} /><Bar dataKey="FBM" stackId="s" fill={c.fbm} stroke={c.surface} strokeWidth={1} radius={[4, 4, 0, 0]} />
            </BarChart></ResponsiveContainer>
            <div className="chart-legend small"><span><i style={{ background: c.fba }} />FBA</span><span><i style={{ background: c.fbm }} />FBM</span><span className="sc-muted">Źródło: raporty Sellasist ze starej strony (brak czerwca).</span></div>
          </div> : <div className="sc-empty">Brak sprzedaży miesięcznej dla tego produktu.</div>}
          <h3>Sprzedaż z ostatnich 30 dni – w kolejnych dniach</h3>
          {p.daily.length ? <SalesTrendChart data={p.daily} height={180} /> : <div className="sc-empty">Brak danych dziennych.</div>}
        </>}

        {tab === "historia" && (p.changes.length ? <ul className="pc-history">{p.changes.map(ch => <li key={ch.id}><History size={13} /><div><b>{FIELD[ch.field] ?? ch.field}</b>{ch.oldValue != null || ch.newValue != null ? <>: <s>{ch.oldValue ?? "—"}</s> → <span>{ch.newValue ?? "—"}</span></> : null}<small>{ch.who ?? "—"} · {ch.at ? new Date(ch.at).toLocaleString("pl-PL") : ""}</small></div></li>)}</ul> : <div className="sc-empty">Brak zmian od przeniesienia ze starej strony.</div>)}
      </>}
    </aside>
  </>;
}

/* ---------- Import CSV ---------- */
function ImportDialog({ onClose }: { onClose: () => void }) {
  const utils = trpc.useUtils();
  const [csv, setCsv] = useState<string | null>(null);
  const [fileName, setFileName] = useState("");
  const imp = trpc.products.importCsv.useMutation({ onError: e => toast.error(e.message) });
  const preview = imp.data;
  const read = (f: File) => { setFileName(f.name); const r = new FileReader(); r.onload = () => { const t = String(r.result); setCsv(t); imp.mutate({ csv: t, apply: false }); }; r.readAsText(f, "utf-8"); };
  return <div className="modal-backdrop" onClick={onClose}><div className="modal-card" onClick={e => e.stopPropagation()} role="dialog" aria-label="Import CSV">
    <header><h3>Import produktów z CSV</h3><button className="sc-icon-btn" onClick={onClose} aria-label="Zamknij"><X size={16} /></button></header>
    <p className="sc-muted small">Produkty dopasowujemy po EAN: istniejące aktualizujemy (tylko wypełnione kolumny), nowe EAN-y dodajemy. Najprostszy sposób: pobierz <b>Eksport CSV</b>, popraw w Excelu i wgraj z powrotem. Najpierw zobaczysz podgląd zmian.</p>
    <label className="file-drop"><Upload size={18} /><span>{fileName || "Wybierz plik CSV…"}</span><input type="file" accept=".csv,text/csv" onChange={e => e.target.files?.[0] && read(e.target.files[0])} /></label>
    {imp.isPending && <div className="sc-muted"><Loader2 className="spin" size={16} /> Sprawdzanie…</div>}
    {preview && <>
      <div className="import-summary"><span className="ok">Nowe: <b>{preview.created}</b></span><span className="upd">Zmiany: <b>{preview.updated}</b></span><span>Bez zmian: <b>{preview.unchanged}</b></span>{preview.skipped > 0 && <span className="err">Pominięte: <b>{preview.skipped}</b></span>}</div>
      {preview.errors.length > 0 && <ul className="import-errors">{preview.errors.slice(0, 5).map(e => <li key={e}>{e}</li>)}</ul>}
      {preview.preview.length > 0 && <div className="import-preview"><table className="sc-table compact"><thead><tr><th>EAN</th><th>Produkt</th><th>Akcja</th><th>Pola</th></tr></thead><tbody>{preview.preview.slice(0, 30).map((r, i) => <tr key={i}><td>{r.ean}</td><td>{r.name}</td><td>{r.action}</td><td className="muted">{r.fields.map(f => FIELD[f] ?? f).join(", ")}</td></tr>)}</tbody></table></div>}
      <div className="pc-actions"><button className="sc-chip" onClick={onClose}>Anuluj</button><button className="button primary small" disabled={!csv || imp.isPending || (!preview.created && !preview.updated)} onClick={() => imp.mutate({ csv: csv!, apply: true }, { onSuccess: r => { toast.success(`Zaimportowano: ${r.created} nowych, ${r.updated} zmienionych`); utils.products.invalidate(); onClose(); } })}>Zatwierdź import</button></div>
    </>}
  </div></div>;
}

/* ---------- Strona ---------- */
type SortKey = "namePl" | "sales" | "unitsFromRaw" | "ean";
export default function Products() {
  const { role, can } = useRole();
  const search = useSearch();
  const utils = trpc.useUtils();
  const listQuery = trpc.products.list.useQuery();
  const [tab, setTab] = useState<"produkty" | "surowce">("produkty");
  const [q, setQ] = useState("");
  const [channel, setChannel] = useState<"all" | "fba" | "fbm">("all");
  const [status, setStatus] = useState<"active" | "archived">("active");
  const [issuesOnly, setIssuesOnly] = useState(false);
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: "sales", dir: -1 });
  const [openId, setOpenId] = useState<number | null>(null);
  const [adding, setAdding] = useState<Draft | null>(null);
  const [importing, setImporting] = useState(false);
  const exportQuery = trpc.products.exportCsv.useQuery(undefined, { enabled: false });
  const create = trpc.products.create.useMutation({ onSuccess: r => { toast.success("Dodano produkt"); utils.products.invalidate(); setAdding(null); setOpenId(r.id); }, onError: e => toast.error(e.message) });
  useEffect(() => { const onKey = (e: KeyboardEvent) => { if (e.key !== "Escape") return; if (importing) setImporting(false); else if (adding) setAdding(null); else setOpenId(null); }; window.addEventListener("keydown", onKey); return () => window.removeEventListener("keydown", onKey); }, [importing, adding]);
  useEffect(() => { const s = new URLSearchParams(search); if (s.get("q")) setQ(s.get("q")!); if (s.get("tab") === "surowce") setTab("surowce"); }, [search]);

  const data = listQuery.data;
  const all = data?.products ?? [];
  const raws = data?.rawMaterials ?? [];
  const filtered = useMemo(() => {
    const t = q.trim().toLocaleLowerCase("pl-PL");
    const list = all.filter(p => p.status === status && (channel === "all" || (channel === "fba" ? p.channelFba : p.channelFbm)) && (!issuesOnly || p.issues.length > 0) && (!t || `${p.namePl} ${p.nameDe ?? ""} ${p.ean} ${p.rawMaterial?.name ?? ""}`.toLocaleLowerCase("pl-PL").includes(t)));
    const val = (p: Product) => sort.key === "sales" ? (p.salesFba30 ?? -1) + (p.salesFbm30 ?? 0) : sort.key === "unitsFromRaw" ? (p.unitsFromRaw ?? -1) : 0;
    return list.sort((a, b) => sort.key === "namePl" ? a.namePl.localeCompare(b.namePl, "pl") * sort.dir : sort.key === "ean" ? a.ean.localeCompare(b.ean) * sort.dir : (val(a) - val(b)) * sort.dir);
  }, [all, q, channel, status, issuesOnly, sort]);
  const counts = useMemo(() => ({ active: all.filter(p => p.status === "active").length, archived: all.filter(p => p.status === "archived").length, issues: all.filter(p => p.status === "active" && p.issues.length).length, fba: all.filter(p => p.status === "active" && p.channelFba).length }), [all]);
  const th = (key: SortKey, label: string, cls = "") => <th className={`sortable ${cls}`} onClick={() => setSort(s => ({ key, dir: s.key === key ? (s.dir === 1 ? -1 : 1) : key === "namePl" || key === "ean" ? 1 : -1 }))}><span>{label}{sort.key === key && (sort.dir === 1 ? <ChevronUp size={12} /> : <ChevronDown size={12} />)}</span></th>;
  const doExport = async () => { const r = await exportQuery.refetch(); if (r.data) downloadText(`produkty-${new Date().toISOString().slice(0, 10)}.csv`, r.data); };

  return <main className="sales-page products-page">
    <header className="sales-head">
      <div><h1>Menedżer produktów</h1><p><b>{counts.active}</b> aktywnych produktów · {counts.fba} na FBA · <b className={counts.issues ? "warn-txt" : ""}>{counts.issues}</b> do uzupełnienia · {raws.length} surowców</p></div>
      <div className="sales-head-actions">
        <button className="sc-chip" onClick={doExport}><Download size={14} />Eksport CSV</button>
        {can(["biuro"]) && <button className="sc-chip" onClick={() => setImporting(true)}><Upload size={14} />Import CSV</button>}
        {can(["biuro"]) ? <button className="button primary small" onClick={() => setAdding({ ...emptyDraft })}><Plus size={14} />Dodaj produkt</button> : <span className="role-note"><Lock size={13} />Podgląd: {role} – edycja produktów tylko dla biura</span>}
      </div>
    </header>

    <div className="seg pm-tabs" role="tablist"><button className={tab === "produkty" ? "on" : ""} onClick={() => setTab("produkty")}><Package size={14} />Produkty</button><button className={tab === "surowce" ? "on" : ""} onClick={() => setTab("surowce")}><FlaskConical size={14} />Surowce</button></div>

    {tab === "produkty" ? <>
      <div className="sales-filters">
        <div className="sales-search"><Search size={15} /><input value={q} onChange={e => setQ(e.target.value)} placeholder="Szukaj: nazwa PL/DE, EAN, surowiec…" />{q && <button onClick={() => setQ("")} aria-label="Wyczyść"><X size={13} /></button>}</div>
        <div className="seg" role="group" aria-label="Kanał">{([["all", "Wszystkie"], ["fba", "FBA"], ["fbm", "FBM"]] as const).map(([k, l]) => <button key={k} className={channel === k ? "on" : ""} onClick={() => setChannel(k)}>{l}</button>)}</div>
        <div className="seg" role="group" aria-label="Status"><button className={status === "active" ? "on" : ""} onClick={() => setStatus("active")}>Aktywne</button><button className={status === "archived" ? "on" : ""} onClick={() => setStatus("archived")}>Archiwum ({counts.archived})</button></div>
        <label className="sales-check"><input type="checkbox" checked={issuesOnly} onChange={e => setIssuesOnly(e.target.checked)} />Tylko do uzupełnienia ({counts.issues})</label>
      </div>
      <section className="sc-widget sales-table-wrap">
        {listQuery.isLoading ? <div className="sc-muted"><Loader2 className="spin" size={16} /> Wczytywanie…</div> : <div className="table-scroll"><table className="sales-table pm-table">
          <thead><tr><th>Kat.</th>{th("namePl", "Produkt")}{th("ean", "EAN")}<th>Kanały</th><th className="num">Waga</th><th className="num">Szt./karton</th><th className="num">Kart./paleta</th><th>Surowiec</th>{th("unitsFromRaw", "Z surowca", "num")}{th("sales", "Sprzedaż 30 dni", "num")}<th>Trend (6 mies.)</th></tr></thead>
          <tbody>{filtered.map(p => <tr key={p.id} onClick={() => setOpenId(p.id)} tabIndex={0} onKeyDown={e => { if (e.key === "Enter") setOpenId(p.id); }}>
            <td className="cats"><CatBadge cat={p.catFba} /><CatBadge cat={p.catFbm} /></td>
            <td><span className="prod-name">{p.namePl}</span><small className="prod-ean">{p.nameDe || "— brak nazwy DE"}</small>{p.issues.length > 0 && <span className="issue-dot" title={p.issues.map(i => ISSUE[i]).join(", ")}>{p.issues.length}</span>}</td>
            <td className="mono-cell">{p.ean}</td>
            <td><span className="ch-chips">{p.channelFba && <span className="ch-chip fba">FBA</span>}{p.channelFbm && <span className="ch-chip fbm">FBM</span>}</span></td>
            <td className="num">{weightTxt(p.unitWeightG)}</td>
            <td className="num">{fmt(p.cartonQty)}</td>
            <td className="num">{fmt(p.cartonsPerPallet)}</td>
            <td>{p.rawMaterial ? <><span className="raw-name">{p.rawMaterial.name}</span><small className="prod-ean">{p.rawMaterial.stockKg == null ? "stan nieznany" : `${fmt(p.rawMaterial.stockKg, 1)} kg`}{p.rawMaterial.sharedWith ? ` · +${p.rawMaterial.sharedWith} prod.` : ""}</small></> : <span className="muted">—</span>}</td>
            <td className="num">{p.unitsFromRaw == null ? <span className="muted">—</span> : `${fmt(p.unitsFromRaw)} szt.`}</td>
            <td className="num strong">{p.salesFba30 == null ? <span className="muted">—</span> : fmt(p.salesFba30 + (p.salesFbm30 ?? 0))}</td>
            <td><Spark values={p.spark} /></td>
          </tr>)}</tbody>
        </table>{!filtered.length && <div className="sc-empty">Brak produktów dla wybranych filtrów.</div>}</div>}
      </section>
    </> : <RawMaterialsTab raws={raws} products={all} />}

    {openId != null && <ProductCard id={openId} raws={raws} onClose={() => setOpenId(null)} />}
    {adding && <div className="modal-backdrop" onClick={() => setAdding(null)}><div className="modal-card wide" onClick={e => e.stopPropagation()} role="dialog" aria-label="Nowy produkt">
      <header><h3>Nowy produkt</h3><button className="sc-icon-btn" onClick={() => setAdding(null)} aria-label="Zamknij"><X size={16} /></button></header>
      <ProductForm draft={adding} setDraft={setAdding} raws={raws} disabled={create.isPending} />
      {adding.ean.trim() && all.some(p => p.ean === adding.ean.trim()) && <div className="pc-issues"><AlertCircle size={14} />Produkt z tym EAN już istnieje.</div>}
      <div className="pc-actions"><button className="sc-chip" onClick={() => setAdding(null)}>Anuluj</button><button className="button primary small" disabled={create.isPending || !adding.namePl.trim() || adding.ean.trim().length < 8} onClick={() => create.mutate(draftToInput(adding))}><Plus size={14} />Dodaj produkt</button></div>
    </div></div>}
    {importing && <ImportDialog onClose={() => setImporting(false)} />}
  </main>;
}

/* ---------- Zakładka Surowce ---------- */
function RawMaterialsTab({ raws, products }: { raws: Raw[]; products: Product[] }) {
  const { can } = useRole();
  const utils = trpc.useUtils();
  const [q, setQ] = useState("");
  const [onlyMissing, setOnlyMissing] = useState(false);
  const [edit, setEdit] = useState<Record<number, string>>({});
  const [newRaw, setNewRaw] = useState<{ name: string; stockKg: string } | null>(null);
  const inputRefs = useRef<Record<number, HTMLInputElement | null>>({});
  const updateRaw = trpc.products.updateRaw.useMutation({ onSuccess: () => { utils.products.invalidate(); }, onError: e => toast.error(e.message) });
  const createRaw = trpc.products.createRaw.useMutation({ onSuccess: () => { toast.success("Dodano surowiec"); utils.products.invalidate(); setNewRaw(null); }, onError: e => toast.error(e.message) });
  const canStock = can(["biuro", "zakupy"]);
  const byRaw = useMemo(() => { const m = new Map<number, Product[]>(); for (const p of products) if (p.rawMaterialId && p.status === "active") m.set(p.rawMaterialId, [...(m.get(p.rawMaterialId) ?? []), p]); return m; }, [products]);
  const list = raws.filter(r => (!onlyMissing || r.stockKg == null) && (!q.trim() || `${r.name} ${(byRaw.get(r.id) ?? []).map(p => p.namePl).join(" ")}`.toLocaleLowerCase("pl-PL").includes(q.trim().toLocaleLowerCase("pl-PL"))));
  const save = (r: Raw) => {
    const v = edit[r.id]; if (v === undefined) return;
    const n = v.trim() === "" ? null : Number(v.replace(",", "."));
    if (n !== null && !Number.isFinite(n)) { toast.error("Podaj liczbę kilogramów"); return; }
    if (n === r.stockKg) { setEdit(e => { const c = { ...e }; delete c[r.id]; return c; }); return; }
    updateRaw.mutate({ id: r.id, stockKg: n }, { onSuccess: () => { toast.success(`Zapisano stan: ${r.name}`); setEdit(e => { const c = { ...e }; delete c[r.id]; return c; }); } });
  };
  return <>
    <div className="sales-filters">
      <div className="sales-search"><Search size={15} /><input value={q} onChange={e => setQ(e.target.value)} placeholder="Szukaj surowca lub produktu…" /></div>
      <label className="sales-check"><input type="checkbox" checked={onlyMissing} onChange={e => setOnlyMissing(e.target.checked)} />Tylko bez stanu ({raws.filter(r => r.stockKg == null).length})</label>
      {canStock && <button className="sc-chip" onClick={() => setNewRaw({ name: "", stockKg: "" })}><Plus size={14} />Nowy surowiec</button>}
      {!canStock && <span className="role-note"><Lock size={13} />Stany surowca wpisują: biuro i zakupy</span>}
    </div>
    {newRaw && <div className="raw-new"><input placeholder="Nazwa surowca" value={newRaw.name} onChange={e => setNewRaw({ ...newRaw, name: e.target.value })} /><input placeholder="Stan (kg)" inputMode="decimal" value={newRaw.stockKg} onChange={e => setNewRaw({ ...newRaw, stockKg: e.target.value })} /><button className="button primary small" disabled={newRaw.name.trim().length < 2} onClick={() => createRaw.mutate({ name: newRaw.name.trim(), stockKg: newRaw.stockKg.trim() ? Number(newRaw.stockKg.replace(",", ".")) : null })}>Dodaj</button><button className="sc-chip" onClick={() => setNewRaw(null)}>Anuluj</button></div>}
    <section className="sc-widget sales-table-wrap"><div className="table-scroll"><table className="sales-table raw-table">
      <thead><tr><th>Surowiec</th><th className="num">Stan (kg)</th><th>Produkty z tego surowca</th><th>Aktualizacja</th></tr></thead>
      <tbody>{list.map(r => { const ps = byRaw.get(r.id) ?? []; return <tr key={r.id} className="no-click">
        <td><span className="raw-name">{r.name}</span></td>
        <td className="num">{canStock ? <input ref={el => { inputRefs.current[r.id] = el; }} className={`stock-input ${edit[r.id] !== undefined ? "dirty" : ""}`} inputMode="decimal" value={edit[r.id] ?? (r.stockKg == null ? "" : String(r.stockKg).replace(".", ","))} placeholder="nieznany" onChange={e => setEdit(s => ({ ...s, [r.id]: e.target.value }))} onBlur={() => save(r)} onKeyDown={e => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); if (e.key === "Escape") setEdit(s => { const c = { ...s }; delete c[r.id]; return c; }); }} aria-label={`Stan surowca ${r.name} w kg`} /> : r.stockKg == null ? <span className="muted">nieznany</span> : fmt(r.stockKg, 1)}</td>
        <td><div className="raw-products">{ps.length ? ps.map(p => <span key={p.id} className="raw-prod">{p.namePl}<small>{p.unitsFromRaw == null ? "" : ` · ${fmt(p.unitsFromRaw)} szt.`}</small></span>) : <span className="muted">brak aktywnych produktów</span>}</div></td>
        <td className="muted small-cell">{r.stockUpdatedAt ? `${new Date(r.stockUpdatedAt).toLocaleDateString("pl-PL")}${r.stockUpdatedBy ? ` · ${r.stockUpdatedBy}` : ""}` : "—"}</td>
      </tr>; })}</tbody>
    </table>{!list.length && <div className="sc-empty">Brak surowców.</div>}</div></section>
  </>;
}
