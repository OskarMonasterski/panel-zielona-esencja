import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useParams } from "wouter";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { useRole } from "@/hooks/useRole";
import { CatPair } from "@/pages/Sales";
import { SupplyBadge } from "@/pages/Products";
import { ArrowLeft, Ban, ChevronDown, ChevronUp, Download, Factory, History, Loader2, Lock, Pencil, Plus, Save, Search, Send, Sparkles, Star, Trash2, Truck, X } from "lucide-react";
import { FromShortagesDialog } from "./FromShortages";
import { downloadCsv, fmt, fmtDate, NamesDatalist, ProgressBar, ProgressLegend, RawInfo, SignedAs, StageChip, STAGE_LABEL, STAGE_ORDER, usePanelName, type OrderLine } from "./shared";

/** Wpisanie wykonanej partii – produkcja może oddawać pozycję w kilku podejściach. */
export function ProducedButton({ line }: { line: Pick<OrderLine, "id" | "total" | "producedQty"> & { product: { namePl: string } | null } }) {
  const utils = trpc.useUtils();
  const [name] = usePanelName();
  const [open, setOpen] = useState(false);
  const remaining = Math.max(0, line.total - line.producedQty);
  const [qty, setQty] = useState(String(remaining));
  const [who, setWho] = useState(name);
  const [note, setNote] = useState("");
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { if (open) { setQty(String(remaining || "")); setWho(name); setNote(""); } }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const m = trpc.orders.addProduced.useMutation({ onSuccess: r => { toast.success(`Zapisano wykonanie – razem ${fmt(r.produced)} z ${fmt(line.total)} szt.`); setOpen(false); utils.orders.invalidate(); }, onError: e => toast.error(e.message) });
  const submit = () => { const n = Math.round(Number(qty.replace(",", "."))); if (!n) { toast.error("Podaj ilość"); return; } if (!who.trim()) { toast.error("Wpisz, kto wykonał"); return; } m.mutate({ lineId: line.id, qty: n, who: who.trim(), note: note.trim() || null }); };
  return <div className="pop-wrap" ref={ref} onClick={e => e.stopPropagation()}>
    <button className="sc-chip tiny" onClick={() => setOpen(v => !v)}><Factory size={12} />Wpisz wykonanie</button>
    {open && <div className="pop-card">
      <b>Wykonanie: {line.product?.namePl}</b>
      <small className="muted">Zostało {fmt(remaining)} z {fmt(line.total)} szt. Możesz wpisać część – resztę dopiszesz kolejnego dnia. Ujemna liczba = korekta.</small>
      <label>Ile sztuk wykonano<input inputMode="numeric" value={qty} onChange={e => setQty(e.target.value)} autoFocus onKeyDown={e => { if (e.key === "Enter") submit(); }} /></label>
      <label>Kto wykonał<input list="panel-names" value={who} onChange={e => setWho(e.target.value)} placeholder="imię" onKeyDown={e => { if (e.key === "Enter") submit(); }} /></label>
      <label>Uwagi (opcjonalnie)<input value={note} onChange={e => setNote(e.target.value)} placeholder="np. reszta jutro" /></label>
      <div className="pc-actions"><button className="sc-chip" onClick={() => setOpen(false)}>Anuluj</button><button className="button primary small" disabled={m.isPending} onClick={submit}><Save size={13} />Zapisz</button></div>
    </div>}
  </div>;
}

function QtyCell({ value, editable, onSave }: { value: number; editable: boolean; onSave: (n: number) => void }) {
  const [v, setV] = useState<string | null>(null);
  if (!editable) return <>{fmt(value)}</>;
  const save = () => { if (v === null) return; const n = Math.max(0, Math.round(Number(v.replace(",", ".")) || 0)); setV(null); if (n !== value) onSave(n); };
  return <input className={`qty-input ${v !== null ? "dirty" : ""}`} inputMode="numeric" value={v ?? String(value)} onChange={e => setV(e.target.value)} onBlur={save} onKeyDown={e => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); if (e.key === "Escape") setV(null); }} onClick={e => e.stopPropagation()} />;
}

/** Dodawanie pozycji: wyszukaj produkt, wpisz ilość na FBA i FBM. */
function LineAdder({ orderId, existing }: { orderId: number; existing: number[] }) {
  const utils = trpc.useUtils();
  const [name] = usePanelName();
  const pq = trpc.products.list.useQuery();
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [pick, setPick] = useState<{ id: number; namePl: string; ean: string } | null>(null);
  const [fba, setFba] = useState("");
  const [fbm, setFbm] = useState("");
  const add = trpc.orders.addLines.useMutation({ onSuccess: () => { toast.success("Dodano pozycję"); setPick(null); setQ(""); setFba(""); setFbm(""); utils.orders.invalidate(); }, onError: e => toast.error(e.message) });
  const t = q.trim().toLocaleLowerCase("pl-PL");
  const hits = (pq.data?.products ?? []).filter(p => p.status === "active" && t && `${p.namePl} ${p.nameDe ?? ""} ${p.ean}`.toLocaleLowerCase("pl-PL").includes(t)).slice(0, 12);
  const num = (s: string) => Math.max(0, Math.round(Number(s.replace(",", ".")) || 0));
  const submit = () => { if (!pick) return; add.mutate({ orderId, who: name || null, lines: [{ productId: pick.id, qtyFba: num(fba), qtyFbm: num(fbm) }] }); };
  return <div className="line-adder">
    <div className="pp-wrap">
      {pick ? <div className="picked"><b>{pick.namePl || pick.ean}</b><small>{pick.ean}</small><button className="sc-icon-btn" onClick={() => setPick(null)} aria-label="Zmień produkt"><X size={13} /></button></div>
        : <div className="sales-search"><Search size={15} /><input value={q} onChange={e => { setQ(e.target.value); setOpen(true); }} onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 150)} placeholder="Dodaj produkt: wpisz nazwę lub EAN…" /></div>}
      {open && !pick && hits.length > 0 && <div className="pp-menu">{hits.map(p => <button key={p.id} onMouseDown={() => { setPick({ id: p.id, namePl: p.namePl, ean: p.ean }); setOpen(false); }}>
        <span className="cats"><CatPair fba={p.catFba} fbm={p.catFbm} /></span><span className="pp-name">{p.namePl || "(bez nazwy)"}<small>{p.ean}{existing.includes(p.id) ? " · już w zamówieniu" : ""}</small></span>
        {p.orderBlocked && <span className="block-chip"><Ban size={11} />Nie zamawiamy</span>}
      </button>)}</div>}
    </div>
    <label>Na FBA<input className="qty-input" inputMode="numeric" value={fba} onChange={e => setFba(e.target.value)} placeholder="0" onKeyDown={e => { if (e.key === "Enter") submit(); }} /></label>
    <label>Na FBM<input className="qty-input" inputMode="numeric" value={fbm} onChange={e => setFbm(e.target.value)} placeholder="0" onKeyDown={e => { if (e.key === "Enter") submit(); }} /></label>
    <span className="adder-total">= {fmt(num(fba) + num(fbm))} szt.</span>
    <button className="button primary small" disabled={!pick || add.isPending} onClick={submit}><Plus size={13} />Dodaj</button>
  </div>;
}

function Waybills({ orderId, list, editable }: { orderId: number; list: Array<{ number: string; note: string | null; addedAt: string; by: string | null }>; editable: boolean }) {
  const utils = trpc.useUtils();
  const [name] = usePanelName();
  const [num, setNum] = useState("");
  const [note, setNote] = useState("");
  const add = trpc.orders.addWaybill.useMutation({ onSuccess: () => { setNum(""); setNote(""); utils.orders.invalidate(); }, onError: e => toast.error(e.message) });
  const rm = trpc.orders.removeWaybill.useMutation({ onSuccess: () => utils.orders.invalidate(), onError: e => toast.error(e.message) });
  return <section className="sc-widget ord-box">
    <h3><Truck size={15} />Listy przewozowe</h3>
    {list.length ? <ul className="wb-list">{list.map((w, i) => <li key={i}><b>{w.number}</b>{w.note && <span>{w.note}</span>}<small>{fmtDate(w.addedAt)}{w.by ? ` · ${w.by}` : ""}</small>{editable && <button className="sc-icon-btn" onClick={() => rm.mutate({ orderId, index: i, who: name || null })} aria-label={`Usuń list ${w.number}`}><Trash2 size={13} /></button>}</li>)}</ul> : <p className="sc-muted small">Brak – możesz dodać teraz albo później, nie jest wymagane.</p>}
    {editable && <div className="wb-add"><input value={num} onChange={e => setNum(e.target.value)} placeholder="Numer listu (DHL / FBA)" onKeyDown={e => { if (e.key === "Enter" && num.trim()) add.mutate({ orderId, number: num.trim(), note: note.trim() || null, who: name || null }); }} /><input value={note} onChange={e => setNote(e.target.value)} placeholder="Uwagi (opcjonalnie)" /><button className="sc-chip" disabled={!num.trim() || add.isPending} onClick={() => add.mutate({ orderId, number: num.trim(), note: note.trim() || null, who: name || null })}><Plus size={13} />Dodaj</button></div>}
  </section>;
}

export default function OrderDetail() {
  const params = useParams<{ id: string }>();
  const id = Number(params.id);
  const [, navigate] = useLocation();
  const { can, role } = useRole();
  const [name] = usePanelName();
  const utils = trpc.useUtils();
  const q = trpc.orders.get.useQuery({ id }, { enabled: Number.isFinite(id) });
  const statusesQ = trpc.products.list.useQuery();
  const statuses = statusesQ.data?.supplyStatuses ?? [];
  const [selected, setSelected] = useState<number[]>([]);
  const [shortages, setShortages] = useState(false);
  const [editTitle, setEditTitle] = useState<string | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const inv = () => utils.orders.invalidate();
  const onErr = (e: { message: string }) => toast.error(e.message);
  const update = trpc.orders.update.useMutation({ onSuccess: () => { setEditTitle(null); inv(); }, onError: onErr });
  const updateLine = trpc.orders.updateLine.useMutation({ onSuccess: inv, onError: onErr });
  const removeLine = trpc.orders.removeLine.useMutation({ onSuccess: () => { toast.success("Usunięto pozycję"); inv(); }, onError: onErr });
  const send = trpc.orders.send.useMutation({ onSuccess: () => { toast.success("Wysłano do produkcji"); inv(); }, onError: onErr });
  const remove = trpc.orders.remove.useMutation({ onSuccess: () => { toast.success("Usunięto szkic"); navigate("/zamowienia"); }, onError: onErr });
  const setStage = trpc.orders.setStage.useMutation({ onSuccess: () => { toast.success("Zmieniono etap"); setSelected([]); inv(); }, onError: onErr });
  const setMm = trpc.orders.setMm.useMutation({ onSuccess: inv, onError: onErr });
  const addLines = trpc.orders.addLines.useMutation({ onSuccess: () => { toast.success("Dodano pozycje z braków"); setShortages(false); inv(); }, onError: onErr });
  const o = q.data;
  const isBiuro = can(["biuro"]);
  const stagesForRole = useMemo(() => STAGE_ORDER.filter(s => role === "biuro" || (role === "produkcja" && STAGE_ORDER.indexOf(s) <= 2) || (role === "magazyn" && STAGE_ORDER.indexOf(s) >= 3)), [role]);

  if (q.isLoading) return <main className="sales-page"><div className="sc-muted"><Loader2 className="spin" size={16} /> Wczytywanie…</div></main>;
  if (!o) return <main className="sales-page"><p>Nie znaleziono zamówienia. <Link href="/zamowienia">Wróć do listy</Link></p></main>;
  const draft = o.status === "szkic";
  const exportOrder = () => downloadCsv(`${o.title.replace(/[\s.()\/]+/g, "-")}.csv`, [["EAN", "Produkt", "Na FBA", "Na FBM", "Razem", "Kartony", "Priorytet", "Etap", "Termin", "Wykonano", "Kto wykonał", "Surowiec", "Potrzeba surowca kg", "Brakuje surowca kg", "MM", "Spakował(a)", "Uwagi"], ...o.lines.map(l => [l.product?.ean, l.product?.namePl, l.qtyFba, l.qtyFbm, l.total, l.cartons, l.priority ? "tak" : "", STAGE_LABEL[l.stage], l.plannedDate, l.producedQty, l.producedBy, l.raw?.name, l.alloc?.needKg != null ? String(l.alloc.needKg).replace(".", ",") : "", l.alloc?.missingKg != null ? String(l.alloc.missingKg).replace(".", ",") : "", l.qtyFba ? (l.mmDone ? "tak" : "nie") : "", l.packedBy, l.notes])]);

  return <main className="sales-page order-detail">
    <NamesDatalist />
    <Link href="/zamowienia" className="back-link"><ArrowLeft size={14} />Wszystkie zamówienia</Link>
    <header className="sales-head">
      <div>
        {editTitle !== null ? <div className="title-edit"><input value={editTitle} onChange={e => setEditTitle(e.target.value)} autoFocus onKeyDown={e => { if (e.key === "Enter" && editTitle.trim()) update.mutate({ id, title: editTitle.trim() }); if (e.key === "Escape") setEditTitle(null); }} /><button className="button primary small" onClick={() => editTitle.trim() && update.mutate({ id, title: editTitle.trim() })}><Save size={13} />Zapisz</button></div>
          : <h1>{o.title} {isBiuro && <button className="sc-icon-btn" onClick={() => setEditTitle(o.title)} aria-label="Zmień nazwę"><Pencil size={14} /></button>}</h1>}
        <p><StageChip stage={o.stage} /> · {o.createdBy ? `założył(a) ${o.createdBy}, ` : ""}{fmtDate(o.createdAt, true)}{o.sentAt ? ` · wysłano do produkcji ${fmtDate(o.sentAt, true)}${o.sentBy ? ` (${o.sentBy})` : ""}` : " · jeszcze nie wysłano do produkcji"}</p>
      </div>
      <div className="sales-head-actions">
        <SignedAs />
        <button className="sc-chip" onClick={exportOrder}><Download size={14} />Eksport CSV</button>
        {isBiuro && draft && <button className="sc-chip danger" onClick={() => { if (window.confirm(`Usunąć szkic „${o.title}”?`)) remove.mutate({ id }); }}><Trash2 size={14} />Usuń szkic</button>}
        {isBiuro && draft && <button className="button primary small" disabled={!o.lines.length || send.isPending} onClick={() => send.mutate({ id, who: name || null })}><Send size={14} />Wyślij do produkcji</button>}
      </div>
    </header>

    <section className="sc-widget ord-summary">
      <div className="ord-sum-nums">
        <div><span>Pozycji</span><b>{o.lineCount}</b></div>
        <div><span>Na FBA</span><b>{fmt(o.qtyFba)}</b></div>
        <div><span>Na FBM</span><b>{fmt(o.qtyFbm)}</b></div>
        <div><span>Razem szt.</span><b>{fmt(o.qtyFba + o.qtyFbm)}</b></div>
        <div><span>Wyprodukowano</span><b>{fmt(o.progress.produced)}</b></div>
      </div>
      {o.lineCount > 0 && <><ProgressBar p={o.progress} big /><ProgressLegend /></>}
      {draft && <p className="draft-note">To jest szkic – możesz go zostawić niekompletny i wrócić później. Produkcja zobaczy pozycje dopiero po kliknięciu „Wyślij do produkcji”. Brak surowca niczego nie blokuje – zakupy zobaczą, ile trzeba domówić.</p>}
    </section>

    {isBiuro && <div className="ord-toolbar"><LineAdder orderId={id} existing={o.lines.map(l => l.productId)} /><button className="sc-chip" onClick={() => setShortages(true)}><Sparkles size={14} />Dodaj z braków</button></div>}
    {!isBiuro && <div className="role-note block"><Lock size={13} />Podgląd: {role}. {role === "produkcja" ? "Wpisujesz termin, wykonanie (partiami) i kto wykonał." : role === "magazyn" ? "Zaznaczasz przyjęcie, spakowanie, wysyłkę i MM; dodajesz listy przewozowe." : "Tylko podgląd – zakupy widzą, ile surowca brakuje."}</div>}

    {selected.length > 0 && stagesForRole.length > 0 && <div className="bulk-bar">Zaznaczono {selected.length} poz. · ustaw etap:{stagesForRole.map(s => <button key={s} className="sc-chip" onClick={() => setStage.mutate({ lineIds: selected, stage: s, who: name || null })}>{STAGE_LABEL[s]}</button>)}<button className="sc-chip" onClick={() => setSelected([])}>Anuluj</button></div>}

    <section className="sc-widget sales-table-wrap">
      <div className="table-scroll"><table className="sales-table ord-lines">
        <thead><tr>
          {stagesForRole.length > 0 && <th className="sel-col"><input type="checkbox" checked={o.lines.length > 0 && selected.length === o.lines.length} onChange={e => setSelected(e.target.checked ? o.lines.map(l => l.id) : [])} aria-label="Zaznacz wszystkie" /></th>}
          <th>Produkt</th><th className="num">Na FBA</th><th className="num">Na FBM</th><th className="num">Razem<small className="th-sub">kartony</small></th><th>Surowiec<small className="th-sub">tylko informacja</small></th><th>Etap</th><th>Termin produkcji</th><th>Wykonano<small className="th-sub">kto wykonał</small></th><th title="MM – przesunięcie magazynowe (towar zdjęty ze stanu). Tylko pozycje na FBA.">MM<small className="th-sub">tylko FBA</small></th><th>Magazyn<small className="th-sub">kto przyjął / spakował</small></th>{isBiuro && <th />}
        </tr></thead>
        <tbody>{o.lines.map(l => <tr key={l.id} className={`no-click ${selected.includes(l.id) ? "selected" : ""}`}>
          {stagesForRole.length > 0 && <td className="sel-col"><input type="checkbox" checked={selected.includes(l.id)} onChange={e => setSelected(s => e.target.checked ? [...s, l.id] : s.filter(x => x !== l.id))} aria-label="Zaznacz pozycję" /></td>}
          <td>
            <button className={`prio-btn ${l.priority ? "on" : ""}`} disabled={!isBiuro} onClick={() => updateLine.mutate({ id: l.id, priority: !l.priority, who: name || null })} title={l.priority ? "Priorytet – kliknij, aby zdjąć" : "Oznacz jako priorytet"}><Star size={13} /></button>
            <span className="prod-name">{l.product?.namePl || l.product?.ean || "?"}</span><small className="prod-ean">{l.product?.ean}</small>
            <span className="prod-flags">
              {l.product?.orderBlocked && <span className="block-chip" title={l.product.orderBlockReason ?? ""}><Ban size={11} />Nie zamawiamy{l.product.orderBlockReason ? `: ${l.product.orderBlockReason}` : ""}</span>}
              {l.raw?.supplyStatus && <SupplyBadge raw={l.raw} statuses={statuses} compact />}
            </span>
          </td>
          <td className="num"><QtyCell value={l.qtyFba} editable={isBiuro} onSave={n => updateLine.mutate({ id: l.id, qtyFba: n, who: name || null })} /></td>
          <td className="num"><QtyCell value={l.qtyFbm} editable={isBiuro} onSave={n => updateLine.mutate({ id: l.id, qtyFbm: n, who: name || null })} /></td>
          <td className="num strong">{fmt(l.total)}<small className="prod-ean">{l.cartons != null ? `${fmt(l.cartons)} kart.` : "brak szt./karton"}</small></td>
          <td><RawInfo line={l} /></td>
          <td>{stagesForRole.length > 0 && !draft ? <select className={`stage-select st-${l.stage}`} value={l.stage} onChange={e => setStage.mutate({ lineIds: [l.id], stage: e.target.value as typeof STAGE_ORDER[number], who: name || null })} aria-label="Etap pozycji">
            {STAGE_ORDER.map(s => <option key={s} value={s} disabled={!stagesForRole.includes(s) && s !== l.stage}>{STAGE_LABEL[s]}</option>)}
          </select> : <StageChip stage={draft ? "szkic" : l.stage} />}</td>
          <td>{can(["biuro", "produkcja"]) ? <input type="date" className="date-input" value={l.plannedDate ?? ""} onChange={e => updateLine.mutate({ id: l.id, plannedDate: e.target.value || null, who: name || null })} aria-label="Termin produkcji" /> : l.plannedDate ? fmtDate(l.plannedDate) : <span className="muted">—</span>}</td>
          <td><div className="produced-cell">
            <span><b>{fmt(l.producedQty)}</b> / {fmt(l.total)}</span>
            <span className="mini-bar"><i style={{ width: `${l.total ? Math.min(100, (l.producedQty / l.total) * 100) : 0}%` }} /></span>
            {l.producedBy && <small className="muted">{l.producedBy}</small>}
            {!draft && can(["biuro", "produkcja"]) && l.producedQty < l.total && <ProducedButton line={l} />}
          </div></td>
          <td className="mm-cell">{l.qtyFba > 0 ? <label className={`mm-box ${l.mmDone ? "on" : ""}`} title={l.mmDone ? `MM zrobione${l.mmBy ? ` – ${l.mmBy}` : ""}${l.mmAt ? `, ${fmtDate(l.mmAt, true)}` : ""}` : "Zaznacz, gdy zrobicie przesunięcie magazynowe (towar zdjęty ze stanu)"}>
            <input type="checkbox" checked={l.mmDone} disabled={!can(["biuro", "magazyn"])} onChange={e => setMm.mutate({ lineId: l.id, done: e.target.checked, who: name || null })} />MM
            {l.mmDone && l.mmBy && <small>{l.mmBy}</small>}
          </label> : <span className="muted" title="Pozycja bez ilości na FBA – MM nie dotyczy">—</span>}</td>
          <td className="small-cell">{[l.receivedBy && `przyjął(a): ${l.receivedBy}`, l.packedBy && `spakował(a): ${l.packedBy}`, l.shippedBy && `wysłał(a): ${l.shippedBy}`].filter(Boolean).join(" · ") || <span className="muted">—</span>}</td>
          {isBiuro && <td><button className="sc-icon-btn" disabled={l.producedQty > 0} title={l.producedQty > 0 ? "Pozycja ma wpisane wykonanie – zmień ilość zamiast usuwać" : "Usuń pozycję"} onClick={() => removeLine.mutate({ id: l.id, who: name || null })} aria-label="Usuń pozycję"><Trash2 size={13} /></button></td>}
        </tr>)}</tbody>
      </table>{!o.lines.length && <div className="sc-empty">Brak pozycji. {isBiuro ? "Dodaj produkt powyżej albo kliknij „Dodaj z braków”." : ""}</div>}</div>
    </section>

    <div className="ord-bottom">
      <Waybills orderId={id} list={o.waybills} editable={can(["biuro", "magazyn"])} />
      <section className="sc-widget ord-box">
        <h3>Uwagi do zamówienia</h3>
        {isBiuro ? <NotesEdit value={o.notes} onSave={v => update.mutate({ id, notes: v })} /> : <p className="sc-muted small">{o.notes || "Brak uwag."}</p>}
      </section>
    </div>

    <section className="sc-widget ord-box">
      <button className="history-toggle" onClick={() => setHistoryOpen(v => !v)}><History size={15} />Historia zamówienia ({o.events.length}){historyOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}</button>
      {historyOpen && <ul className="pc-history">{o.events.map(e => { const line = o.lines.find(l => l.id === e.lineId); return <li key={e.id}><History size={13} /><div><b>{e.kind}</b>{line ? ` · ${line.product?.namePl}` : ""}{e.qty != null ? ` · ${fmt(e.qty)} szt.` : ""}{e.note ? ` · ${e.note}` : ""}<small>{e.who ?? "—"}{e.role ? ` (${e.role})` : ""} · {fmtDate(e.at, true)}</small></div></li>; })}</ul>}
    </section>

    {shortages && <FromShortagesDialog existingProductIds={o.lines.map(l => l.productId)} busy={addLines.isPending} onClose={() => setShortages(false)} onAdd={lines => addLines.mutate({ orderId: id, lines, who: name || null })} />}
  </main>;
}

function NotesEdit({ value, onSave }: { value: string | null; onSave: (v: string | null) => void }) {
  const [v, setV] = useState(value ?? "");
  useEffect(() => setV(value ?? ""), [value]);
  return <><textarea className="ord-notes" rows={3} value={v} onChange={e => setV(e.target.value)} placeholder="np. pilne na Black Friday, część FBA wysłać w pierwszej kolejności…" />
    {v !== (value ?? "") && <div className="pc-actions"><button className="button primary small" onClick={() => onSave(v.trim() || null)}><Save size={13} />Zapisz uwagi</button></div>}</>;
}
