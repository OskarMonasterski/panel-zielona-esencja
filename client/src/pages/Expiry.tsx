import { useEffect, useMemo, useRef, useState } from "react";
import { useSearch } from "wouter";
import { toast } from "sonner";
import type { inferRouterOutputs } from "@trpc/server";
import type { AppRouter } from "../../../server/routers";
import { trpc } from "@/lib/trpc";
import { useRole } from "@/hooks/useRole";
import { Skeleton } from "@/components/Skeleton";
import { SignedAs, useRequireName } from "@/pages/orders/shared";
import { CalendarClock, Check, ClipboardCheck, Copy, FileSpreadsheet, Info, ScanBarcode, Search, Undo2, Upload } from "lucide-react";
import { EXPIRY_ORDER, EXPIRY_STATUS, daysLeft, daysText, expiryStatus, formatDateTyping, parseExpiry, plDate, type ExpiryStatus } from "@shared/expiry";

type Out = inferRouterOutputs<AppRouter>["batches"];
type Batch = Out["list"]["batches"][number];
type Product = Out["catalog"][number];
type Tab = "przyjecie" | "kontrola" | "raport" | "import";

const fmt = (n: number) => n.toLocaleString("pl-PL");
const longDate = (iso: string) => new Date(`${iso}T00:00:00`).toLocaleDateString("pl-PL", { day: "numeric", month: "long", year: "numeric" });
const partie = (n: number) => (n === 1 ? "partia" : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? "partie" : "partii");

export function ExpiryPill({ status, days }: { status: ExpiryStatus; days?: number }) {
  return <span className={`exp-pill s-${status}`}><i />{days == null ? EXPIRY_STATUS[status].label : daysText(days)}</span>;
}

export default function Expiry() {
  const search = useSearch();
  const { role, can } = useRole();
  const canEdit = can(["biuro", "magazyn"]);
  const [tab, setTab] = useState<Tab>("przyjecie");
  const [statusFilter, setStatusFilter] = useState<ExpiryStatus | "">("");
  const list = trpc.batches.list.useQuery(undefined, { refetchInterval: 30_000 });
  const catalog = trpc.batches.catalog.useQuery(undefined, { staleTime: 5 * 60_000 });

  useEffect(() => {
    const s = new URLSearchParams(search);
    const t = s.get("tab") as Tab | null; if (t && ["przyjecie", "kontrola", "raport", "import"].includes(t)) setTab(t);
    const f = s.get("status") as ExpiryStatus | null; if (f && f in EXPIRY_STATUS) { setStatusFilter(f); setTab("kontrola"); }
  }, [search]);
  useEffect(() => { if (!canEdit && (tab === "przyjecie" || tab === "import")) setTab("kontrola"); }, [canEdit, tab]);

  const sum = list.data?.summary;
  const ctl = list.data?.control;
  return <main className="sales-page expiry-page">
    <header className="sales-head">
      <div><h1>Terminy ważności</h1><p>Partie towaru od najkrótszego terminu · dziś <b>{list.data ? plDate(list.data.today) : "…"}</b></p></div>
      <div className="sales-head-actions">{canEdit && <SignedAs />}</div>
    </header>

    {!canEdit && <div className="exp-readonly"><Info size={15} />Podgląd: terminy wpisuje i poprawia Magazyn albo Biuro. Twoja rola („{role}”) widzi listę i raport.</div>}

    <div className="exp-tiles">
      {EXPIRY_ORDER.map(k => <button key={k} className={`exp-tile s-${k} ${statusFilter === k && tab === "kontrola" ? "on" : ""}`} onClick={() => { setStatusFilter(k); setTab("kontrola"); }}>
        <i />
        <span>{EXPIRY_STATUS[k].label}</span>
        <b>{sum ? sum[k].batches : "–"}</b>
        <small>{sum ? `${partie(sum[k].batches)} · ${fmt(sum[k].qty)} szt.` : " "}</small>
      </button>)}
    </div>

    <div className="seg pm-tabs" role="tablist">
      {canEdit && <button className={tab === "przyjecie" ? "on" : ""} onClick={() => setTab("przyjecie")}><ScanBarcode size={14} />Przyjęcie</button>}
      <button className={tab === "kontrola" ? "on" : ""} onClick={() => setTab("kontrola")}><ClipboardCheck size={14} />Kontrola miesięczna{ctl && ctl.total > 0 && <em className="exp-tab-count">{ctl.checked}/{ctl.total}</em>}</button>
      <button className={tab === "raport" ? "on" : ""} onClick={() => setTab("raport")}><CalendarClock size={14} />Raport</button>
      {canEdit && <button className={tab === "import" ? "on" : ""} onClick={() => setTab("import")}><Upload size={14} />Import z Excela</button>}
    </div>

    {list.isLoading || !list.data ? <Skeleton /> : <>
      {tab === "przyjecie" && canEdit && <Intake batches={list.data.batches} catalog={catalog.data ?? []} today={list.data.today} />}
      {tab === "kontrola" && <Control batches={list.data.batches} control={list.data.control} canEdit={canEdit} status={statusFilter} setStatus={setStatusFilter} />}
      {tab === "raport" && <Report batches={list.data.batches} today={list.data.today} />}
      {tab === "import" && canEdit && <Import />}
    </>}
  </main>;
}

/* ---------- Przyjęcie: skan EAN → termin → ilość ---------- */
function Intake({ batches, catalog, today }: { batches: Batch[]; catalog: Product[]; today: string }) {
  const utils = trpc.useUtils();
  const requireName = useRequireName();
  const [ean, setEan] = useState("");
  const [product, setProduct] = useState<Product | null>(null);
  const [nameQ, setNameQ] = useState("");
  const [unknown, setUnknown] = useState(false);
  const [date, setDate] = useState("");
  const [qty, setQty] = useState("");
  const [session, setSession] = useState<Array<{ key: number; name: string; ean: string; expDate: string; qty: number; merged: boolean; total: number }>>([]);
  const eanRef = useRef<HTMLInputElement>(null), nameRef = useRef<HTMLInputElement>(null), dateRef = useRef<HTMLInputElement>(null), qtyRef = useRef<HTMLInputElement>(null);
  const byEan = useMemo(() => new Map(catalog.map(p => [p.ean, p])), [catalog]);
  const parsed = parseExpiry(date);
  const add = trpc.batches.add.useMutation({ onError: e => toast.error(e.message) });

  // Fokus przechodzi sam: po skanie do terminu, przy nieznanym kodzie do wyszukiwania po nazwie, po zapisie z powrotem do EAN.
  const [focusTo, setFocusTo] = useState<"ean" | "name" | "date" | "qty" | null>("ean");
  useEffect(() => {
    if (!focusTo) return;
    ({ ean: eanRef, name: nameRef, date: dateRef, qty: qtyRef })[focusTo].current?.focus();
    setFocusTo(null);
  }, [focusTo, unknown, product]);
  const pick = (p: Product) => { setProduct(p); setEan(p.ean); setUnknown(false); setNameQ(""); setFocusTo("date"); };
  const scan = () => {
    const code = ean.trim().replace(/\s/g, "");
    if (!code) return;
    const p = byEan.get(code);
    if (p) pick(p);
    else { setProduct(null); setUnknown(true); setFocusTo("name"); }
  };
  const nameHits = useMemo(() => {
    const q = nameQ.trim().toLocaleLowerCase("pl-PL");
    if (q.length < 2) return [];
    return catalog.filter(p => `${p.namePl} ${p.ean}`.toLocaleLowerCase("pl-PL").includes(q)).slice(0, 6);
  }, [nameQ, catalog]);
  const reset = () => { setEan(""); setProduct(null); setUnknown(false); setNameQ(""); setDate(""); setQty(""); setFocusTo("ean"); };
  const save = () => {
    const who = requireName(); if (!who) return;
    if (!product) { toast.error("Najpierw zeskanuj produkt"); setFocusTo("ean"); return; }
    if (!parsed) { toast.error("Wpisz pełną datę ważności, np. 31.12.2026"); setFocusTo("date"); return; }
    const n = Number(qty);
    if (!Number.isInteger(n) || n <= 0) { toast.error("Podaj ilość sztuk"); qtyRef.current?.focus(); return; }
    add.mutate({ productId: product.id, expDate: parsed, qty: n, who }, {
      onSuccess: r => {
        setSession(s => [{ key: Date.now(), name: product.namePl, ean: product.ean, expDate: parsed, qty: n, merged: r.merged, total: r.qty }, ...s].slice(0, 30));
        toast.success(r.merged ? `Dodano ${n} szt. do partii ${plDate(parsed)} (razem ${r.qty})` : `Zapisano: ${product.namePl}, ${plDate(parsed)}, ${n} szt.`);
        utils.batches.list.invalidate(); utils.dashboardExtra.get.invalidate();
        reset();
      },
    });
  };
  const stock = product ? batches.filter(b => b.productId === product.id) : [];
  const preview = parsed ? daysLeft(parsed, today) : null;

  return <>
    <section className="sc-widget exp-scan">
      <div className="exp-scan-grid">
        <label className="exp-field ean"><span>Kod EAN – zeskanuj</span>
          <input ref={eanRef} value={ean} inputMode="numeric" placeholder="Zeskanuj kod…" onChange={e => { setEan(e.target.value); setProduct(null); setUnknown(false); }} onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); scan(); } }} />
        </label>
        <div className="exp-field prod"><span>Produkt</span>
          {product ? <div className="exp-prod"><b>{product.namePl}</b><small>EAN {product.ean}</small></div>
            : unknown ? <div className="exp-find">
              <input ref={nameRef} value={nameQ} placeholder="Nie znam tego kodu – wpisz nazwę produktu" onChange={e => setNameQ(e.target.value)} onKeyDown={e => { if (e.key === "Enter" && nameHits[0]) { e.preventDefault(); pick(nameHits[0]); } }} />
              {nameHits.length > 0 && <div className="exp-hits">{nameHits.map(p => <button key={p.id} onClick={() => pick(p)}><b>{p.namePl}</b><small>{p.ean}</small></button>)}</div>}
            </div>
            : <div className="exp-prod empty">Nazwa uzupełni się po skanie</div>}
        </div>
        <label className="exp-field date"><span>Termin ważności</span>
          <input ref={dateRef} value={date} inputMode="numeric" placeholder="DD.MM.RRRR" onChange={e => setDate(formatDateTyping(e.target.value))} onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); if (parsed) setFocusTo("qty"); else toast.error("Wpisz pełną datę, np. 31.12.2026"); } }} />
        </label>
        <label className="exp-field qty"><span>Ilość szt.</span>
          <input ref={qtyRef} value={qty} inputMode="numeric" placeholder="0" onChange={e => setQty(e.target.value.replace(/\D/g, ""))} onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); save(); } }} />
        </label>
        <button className="button primary exp-save" disabled={add.isPending} onClick={save}><Check size={15} />Zapisz partię</button>
      </div>
      <div className="exp-hint">
        {parsed && preview != null ? <><ExpiryPill status={expiryStatus(preview)} days={preview} /><span>{longDate(parsed)}</span></>
          : date ? <span className="exp-note">Wpisz pełną datę z opakowania, np. <b>31.12.2026</b> – kropki dopiszą się same.</span>
          : <span className="exp-note">Skaner wpisze kod i Enter → data ważności (DD.MM.RRRR) → Enter → ilość → Enter.</span>}
      </div>
      {stock.length > 0 && <div className="exp-stock"><span>Na stanie tego produktu:</span>{stock.map(b => <span key={b.id} className="exp-chip"><ExpiryPill status={b.status} />{plDate(b.expDate)} · <b>{fmt(b.qty)} szt.</b></span>)}</div>}
    </section>

    <section className="sc-widget">
      <header><h3>Dodane w tej sesji</h3>{session.length > 0 && <span className="sc-muted small">{session.length} {session.length === 1 ? "wpis" : "wpisów"}</span>}</header>
      {session.length ? <div className="table-scroll"><table className="sc-table">
        <thead><tr><th>Produkt</th><th>Termin</th><th className="num">Dodano</th><th className="num">Razem w partii</th></tr></thead>
        <tbody>{session.map(s => { const d = daysLeft(s.expDate, today); return <tr key={s.key}><td><b>{s.name}</b><small className="prod-ean"> {s.ean}</small></td><td><ExpiryPill status={expiryStatus(d)} /> {plDate(s.expDate)}</td><td className="num">+{fmt(s.qty)}</td><td className="num">{fmt(s.total)}{s.merged && <small className="prod-ean"> (dopisane do istniejącej)</small>}</td></tr>; })}</tbody>
      </table></div> : <div className="sc-empty"><ScanBarcode size={20} /><span>Zeskanuj pierwszy produkt. Ta sama data przy tym samym produkcie dopisuje się do istniejącej partii.</span></div>}
    </section>
  </>;
}

/* ---------- Kontrola miesięczna ---------- */
function Control({ batches, control, canEdit, status, setStatus }: { batches: Batch[]; control: Out["list"]["control"]; canEdit: boolean; status: ExpiryStatus | ""; setStatus: (s: ExpiryStatus | "") => void }) {
  const [q, setQ] = useState("");
  const [onlyUnchecked, setOnlyUnchecked] = useState(false);
  const rows = useMemo(() => {
    const s = q.trim().toLocaleLowerCase("pl-PL");
    return batches.filter(b => (!s || b.ean.includes(s) || b.name.toLocaleLowerCase("pl-PL").includes(s)) && (!status || b.status === status) && (!onlyUnchecked || !b.checkedNow));
  }, [batches, q, status, onlyUnchecked]);
  const pct = control.total ? Math.round((control.checked / control.total) * 100) : 0;
  const tableRef = useRef<HTMLTableSectionElement>(null);
  const focusQty = (id?: number) => setTimeout(() => { const el = id ? tableRef.current?.querySelector<HTMLInputElement>(`tr[data-id="${id}"] .qty-input`) : tableRef.current?.querySelector<HTMLInputElement>(".qty-input"); el?.focus(); el?.select(); }, 30);

  return <>
    <div className="sales-filters">
      <div className="sales-search"><Search size={15} /><input value={q} onChange={e => setQ(e.target.value)} placeholder="Zeskanuj EAN albo wpisz nazwę…" onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); focusQty(); } }} /></div>
      <select value={status} onChange={e => setStatus(e.target.value as ExpiryStatus | "")}><option value="">Wszystkie terminy</option>{EXPIRY_ORDER.map(k => <option key={k} value={k}>{EXPIRY_STATUS[k].label}</option>)}</select>
      <label className="exp-check"><input type="checkbox" checked={onlyUnchecked} onChange={e => setOnlyUnchecked(e.target.checked)} />tylko niesprawdzone w tym miesiącu</label>
    </div>
    <section className="sc-widget">
      <div className="exp-progress"><div><b>Sprawdzone w tym miesiącu: {control.checked} z {control.total}</b><span className="sc-muted small">{canEdit ? "Popraw ilość i naciśnij Enter (albo ✓) – partia zapisze się jako sprawdzona dziś. Ilość 0 lub „Zeszło” usuwa partię." : "Postęp comiesięcznej kontroli magazynu."}</span></div><span className="exp-bar"><i style={{ width: `${pct}%` }} /></span></div>
      {rows.length ? <div className="table-scroll"><table className="sales-table exp-table">
        <thead><tr><th>Termin</th><th>Produkt</th><th>Data ważności</th><th className="num">Ilość szt.</th><th>Ostatnia kontrola</th>{canEdit && <th />}</tr></thead>
        <tbody ref={tableRef}>{rows.map((b, i) => <ControlRow key={b.id} b={b} canEdit={canEdit} onNext={() => focusQty(rows[i + 1]?.id)} />)}</tbody>
      </table></div> : <div className="sc-empty"><ClipboardCheck size={20} /><span>{batches.length ? "Brak partii dla tych filtrów." : "Nie ma jeszcze żadnych partii – dodaj je w „Przyjęcie” albo zaimportuj listę z Excela."}</span></div>}
    </section>
  </>;
}

function ControlRow({ b, canEdit, onNext }: { b: Batch; canEdit: boolean; onNext: () => void }) {
  const utils = trpc.useUtils();
  const requireName = useRequireName();
  const [val, setVal] = useState<string | null>(null);
  const [dateEdit, setDateEdit] = useState<string | null>(null);
  const inv = () => { utils.batches.list.invalidate(); utils.dashboardExtra.get.invalidate(); };
  const restore = trpc.batches.restore.useMutation({ onSuccess: () => { toast.success("Przywrócono partię"); inv(); }, onError: e => toast.error(e.message) });
  const undo = (who: string) => ({ label: "Cofnij", onClick: () => restore.mutate({ productId: b.productId, expDate: b.expDate, qty: b.qty, who }) });
  const setQty = trpc.batches.setQty.useMutation({ onSuccess: (r, v) => { setVal(null); inv(); if (r.removed) toast.success(`Zeszło: ${b.name} ${plDate(b.expDate)}`, { action: undo(v.who) }); }, onError: e => toast.error(e.message) });
  const remove = trpc.batches.remove.useMutation({ onSuccess: (_r, v) => { inv(); toast.success(`Zeszło: ${b.name} ${plDate(b.expDate)}`, { action: undo(v.who) }); }, onError: e => toast.error(e.message) });
  const setDate = trpc.batches.setDate.useMutation({ onSuccess: r => { setDateEdit(null); inv(); toast.success(r.merged ? "Data poprawiona – połączono z istniejącą partią" : "Data poprawiona"); }, onError: e => toast.error(e.message) });
  const confirm = () => {
    const who = requireName(); if (!who) return;
    const n = val === null ? b.qty : Number(val || 0);
    if (!Number.isInteger(n) || n < 0) { toast.error("Wpisz poprawną ilość"); return; }
    setQty.mutate({ id: b.id, qty: n, who });
  };
  const saveDate = () => {
    if (dateEdit === null) return;
    const iso = parseExpiry(dateEdit);
    if (!iso) { toast.error("Wpisz pełną datę, np. 31.12.2026"); return; }
    const who = requireName(); if (!who) return;
    if (iso === b.expDate) { setDateEdit(null); return; }
    setDate.mutate({ id: b.id, expDate: iso, who });
  };
  const dirty = val !== null && Number(val || 0) !== b.qty;
  return <tr data-id={b.id} className={b.checkedNow ? "exp-done" : ""}>
    <td><ExpiryPill status={b.status} days={b.days} /></td>
    <td><b>{b.name}</b><small className="prod-ean">EAN {b.ean}{b.archived ? " · produkt zarchiwizowany" : ""}</small></td>
    <td className="nowrap">{canEdit && dateEdit !== null
      ? <input className="exp-date-input" autoFocus inputMode="numeric" placeholder="DD.MM.RRRR" value={dateEdit} onChange={e => setDateEdit(formatDateTyping(e.target.value))} onBlur={saveDate} onKeyDown={e => { if (e.key === "Enter") saveDate(); if (e.key === "Escape") setDateEdit(null); }} />
      : canEdit ? <button className="exp-date-btn" title="Popraw datę (np. pomyłka przy wpisywaniu)" onClick={() => setDateEdit(plDate(b.expDate))}>{plDate(b.expDate)}</button> : plDate(b.expDate)}</td>
    <td className="num">{canEdit
      ? <input className={`qty-input ${dirty ? "dirty" : ""}`} inputMode="numeric" value={val ?? String(b.qty)} onFocus={e => e.target.select()} onChange={e => setVal(e.target.value.replace(/\D/g, ""))} onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); confirm(); onNext(); } if (e.key === "Escape") setVal(null); }} aria-label={`Ilość: ${b.name}`} />
      : <b>{fmt(b.qty)}</b>}</td>
    <td className="small">{b.checkedDay ? <>{b.checkedNow && <Check size={12} className="ok-ico" />}{plDate(b.checkedDay)}{b.checkedBy && <span className="exp-who"> · {b.checkedBy}</span>}</> : <span className="sc-muted">—</span>}</td>
    {canEdit && <td><div className="exp-actions">
      <button className="sc-chip" disabled={setQty.isPending} onClick={confirm} title="Potwierdź ilość – sprawdzone dziś"><Check size={13} />{dirty ? "Zapisz" : "OK"}</button>
      <button className="sc-chip danger" disabled={remove.isPending} onClick={() => { const who = requireName(); if (who) remove.mutate({ id: b.id, who }); }} title="Partia zeszła – usuń z listy">Zeszło</button>
    </div></td>}
  </tr>;
}

/* ---------- Raport ---------- */
function Report({ batches, today }: { batches: Batch[]; today: string }) {
  const [horizon, setHorizon] = useState(60);
  const [fallback, setFallback] = useState<string | null>(null);
  const groups = useMemo(() => EXPIRY_ORDER.map(k => ({ k, rows: batches.filter(b => b.status === k && b.days <= horizon) })).filter(g => g.rows.length), [batches, horizon]);
  const text = () => {
    let t = `RAPORT TERMINÓW WAŻNOŚCI – ${plDate(today)}\n`;
    for (const g of groups) {
      t += `\n${EXPIRY_STATUS[g.k].label.toUpperCase()} (${g.rows.length} ${partie(g.rows.length)}, ${fmt(g.rows.reduce((a, b) => a + b.qty, 0))} szt.)\n`;
      for (const b of g.rows) t += `- ${b.name} (EAN ${b.ean}) – termin ${plDate(b.expDate)} – ${fmt(b.qty)} szt. – ${daysText(b.days)}\n`;
    }
    return groups.length ? t : `${t}\nBrak partii w wybranym zakresie.\n`;
  };
  const csv = () => ["EAN;Produkt;Termin;Ilość;Dni do końca;Status;Ostatnia kontrola;Kto sprawdził",
    ...groups.flatMap(g => g.rows.map(b => [b.ean, `"${b.name.replace(/"/g, '""')}"`, plDate(b.expDate), b.qty, b.days, EXPIRY_STATUS[b.status].label, b.checkedDay ? plDate(b.checkedDay) : "", b.checkedBy ?? ""].join(";")))].join("\n");
  const copy = async (value: string, what: string) => {
    setFallback(null);
    try { await navigator.clipboard.writeText(value); toast.success(`${what} skopiowany – wklej do maila albo Excela`); }
    catch { setFallback(value); toast.message("Zaznaczyłem tekst poniżej – skopiuj go Ctrl+C"); }
  };
  return <>
    <div className="sales-filters">
      <select value={horizon} onChange={e => setHorizon(Number(e.target.value))}>
        <option value={30}>Terminy do 30 dni</option><option value={60}>Terminy do 60 dni</option><option value={90}>Terminy do 90 dni</option><option value={100000}>Wszystkie partie</option>
      </select>
      <button className="button primary small" onClick={() => copy(text(), "Raport")}><Copy size={14} />Kopiuj raport (do maila)</button>
      <button className="sc-chip" onClick={() => copy(csv(), "CSV")}><FileSpreadsheet size={14} />Kopiuj do Excela</button>
      <span className="sc-muted small">Przeterminowane są zawsze w raporcie.</span>
    </div>
    {fallback && <textarea className="exp-fallback" readOnly value={fallback} ref={el => { el?.focus(); el?.select(); }} />}
    {groups.length ? groups.map(g => <section key={g.k} className="sc-widget exp-group">
      <header><h3><ExpiryPill status={g.k} /></h3><span className="sc-muted small">{g.rows.length} {partie(g.rows.length)} · {fmt(g.rows.reduce((a, b) => a + b.qty, 0))} szt.</span></header>
      <div className="table-scroll"><table className="sc-table">
        <thead><tr><th>Produkt</th><th>EAN</th><th>Termin</th><th>Ile dni</th><th className="num">Ilość szt.</th><th>Ostatnia kontrola</th></tr></thead>
        <tbody>{g.rows.map(b => <tr key={b.id}><td><b>{b.name}</b></td><td className="muted">{b.ean}</td><td className="nowrap">{plDate(b.expDate)}</td><td className="nowrap">{daysText(b.days)}</td><td className="num">{fmt(b.qty)}</td><td className="small">{b.checkedDay ? `${plDate(b.checkedDay)}${b.checkedBy ? ` · ${b.checkedBy}` : ""}` : "—"}</td></tr>)}</tbody>
      </table></div>
    </section>) : <section className="sc-widget"><div className="sc-empty"><CalendarClock size={20} /><span>Brak partii w wybranym zakresie.</span></div></section>}
  </>;
}

/* ---------- Import z Excela ---------- */
function Import() {
  const utils = trpc.useUtils();
  const requireName = useRequireName();
  const [text, setText] = useState("");
  const imp = trpc.batches.import.useMutation({ onError: e => toast.error(e.message) });
  const [check, setCheck] = useState<Out["import"] | null>(null);
  const run = (dryRun: boolean) => {
    const who = requireName(); if (!who) return;
    imp.mutate({ text, dryRun, who }, { onSuccess: r => {
      if (dryRun) { setCheck(r); return; }
      toast.success(`Zaimportowano: ${r.added} nowych partii, ${r.merged} dopisanych do istniejących`);
      setCheck(null); setText(""); utils.batches.list.invalidate(); utils.dashboardExtra.get.invalidate();
    } });
  };
  return <section className="sc-widget exp-import">
    <header><h3>Import obecnej listy z Excela</h3></header>
    <p className="exp-note">Zaznacz w Excelu 4 kolumny: <b>EAN · Nazwa · Termin · Ilość</b>, skopiuj i wklej poniżej. Nagłówek zostanie pominięty, te same EAN + termin zsumują się. Produkty rozpoznajemy po EAN z Menedżera produktów – nieznane kody pokażę do sprawdzenia, nic nie zakładam sam.</p>
    <textarea value={text} onChange={e => { setText(e.target.value); setCheck(null); }} placeholder={"4255751101438\tBabka jajowata łuska 500g\t31.12.2026\t24"} />
    <div className="exp-import-actions">
      <button className="sc-chip" disabled={!text.trim() || imp.isPending} onClick={() => run(true)}><Search size={14} />Sprawdź</button>
      <button className="button primary small" disabled={!check || check.ready === 0 || imp.isPending} onClick={() => run(false)}><Upload size={14} />Importuj {check ? `${check.ready} partii` : ""}</button>
    </div>
    {check && <div className="exp-import-result">
      <div className="exp-ready"><Check size={13} /><span>Gotowe do importu: <b>{check.ready}</b> {partie(check.ready)}</span></div>
      {check.skippedZero > 0 && <div className="exp-note small">Pominięte z ilością 0: {check.skippedZero}</div>}
      {check.unknown.length > 0 && <div className="warn-box"><b>Nieznane EAN ({check.unknown.length})</b> – nie ma ich w Menedżerze produktów, zostaną pominięte:<ul>{check.unknown.slice(0, 15).map(u => <li key={u.line}>wiersz {u.line}: {u.ean}{u.name ? ` – ${u.name}` : ""}</li>)}</ul>{check.unknown.length > 15 && <span>…i {check.unknown.length - 15} więcej</span>}</div>}
      {check.problems.length > 0 && <div className="warn-box"><b>Wiersze do poprawy ({check.problems.length})</b><ul>{check.problems.slice(0, 15).map(p => <li key={p.line}>wiersz {p.line}: {p.reason} <small>({p.text})</small></li>)}</ul></div>}
    </div>}
    <p className="exp-note small"><Undo2 size={12} className="ok-ico" />Partię dodaną przez pomyłkę usuniesz w „Kontrola miesięczna” przyciskiem „Zeszło”.</p>
  </section>;
}
