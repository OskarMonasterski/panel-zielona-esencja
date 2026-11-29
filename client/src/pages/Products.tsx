import { useEffect, useMemo, useState } from "react";
import { useSearch } from "wouter";
import { toast } from "sonner";
import type { inferRouterOutputs } from "@trpc/server";
import type { AppRouter } from "../../../server/routers";
import { trpc } from "@/lib/trpc";
import { useRole } from "@/hooks/useRole";
import { SalesTrendChart } from "@/components/SalesTrendChart";
import { CatBadge, CatPair } from "@/pages/Sales";
import { ProductName } from "@/components/ProductName";
import { MonthlySalesChart } from "@/components/MonthlySalesChart";
import { AlarmClock, AlertCircle, Archive, ArchiveRestore, Ban, CalendarClock, Settings2, Trash2, Truck, ChevronDown, ChevronUp, Download, FlaskConical, History, Loader2, Lock, Merge, Package, Pencil, Play, Plus, Save, Search, StickyNote, Upload, X } from "lucide-react";

type Out = inferRouterOutputs<AppRouter>["products"];
type Product = Out["list"]["products"][number];
type Raw = Out["list"]["rawMaterials"][number];
type SupplyStatus = Out["list"]["supplyStatuses"][number];
type Tone = SupplyStatus["tone"];
const TONES: Array<[Tone, string]> = [["red", "Czerwony"], ["orange", "Pomarańczowy"], ["blue", "Niebieski"], ["green", "Zielony"], ["gray", "Szary"]];
const etaTxt = (eta: string | null | undefined) => eta ? new Date(`${eta}T00:00:00`).toLocaleDateString("pl-PL", { day: "2-digit", month: "2-digit" }) : "";
const todayIso = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const nameOf = (p: { namePl: string; ean: string }) => p.namePl.trim() || (p.ean ? `(bez nazwy) ${p.ean}` : "(bez nazwy)");

const fmt = (n: number | null | undefined, d = 0) => n == null ? "—" : n.toLocaleString("pl-PL", { maximumFractionDigits: d });
const weightTxt = (g: number | null) => g == null ? "—" : g >= 1000 ? `${fmt(g / 1000, 2)} kg` : `${fmt(g, 2)} g`;
const pctTxt = (v: number | null) => v == null ? "—" : `${v > 0 ? "+" : ""}${v.toLocaleString("pl-PL", { maximumFractionDigits: 0 })}%`;
const pctCls = (v: number | null) => v == null ? "flat" : v >= 5 ? "up" : v <= -5 ? "down" : "flat";
const monthChanges = (vals: number[]) => vals.map((v, i) => i === 0 || !vals[i - 1] ? null : Math.round(((v - vals[i - 1]) / vals[i - 1]) * 1000) / 10);
const parseKg = (s: string) => { const t = s.trim().replace(/\s/g, "").replace(",", "."); if (!t) return null; const n = Number(t); return Number.isFinite(n) && n >= 0 ? n : NaN; };
const normName = (s: string) => s.toLocaleLowerCase("pl-PL").replace(/[^a-ząćęłńóśźż0-9]+/g, " ").trim();

const ISSUE: Record<string, string> = { noName: "Brak nazwy PL", noEan: "Brak EAN", noWeight: "Brak wagi", noCarton: "Brak szt./karton", noPallet: "Brak kartonów/paletę", noRawStock: "Brak stanu surowca", duplicateEan: "Duplikat EAN", noNameDe: "Brak nazwy DE", checkNames: "Sprawdź nazwy" };
const FIELD: Record<string, string> = { ean: "EAN", namePl: "Nazwa PL", nameDe: "Nazwa DE", qtyPerSet: "Szt. w zestawie", unitWeightG: "Waga (g)", vatRate: "VAT", channelFba: "FBA", channelFbm: "FBM", cartonQty: "Szt. w kartonie", cartonsPerPallet: "Kartonów/paleta", rawMaterialId: "Surowiec", status: "Status", notes: "Notatka", orderBlocked: "Wstrzymane zamawianie", orderBlockReason: "Powód wstrzymania", supplyStatus: "Dostępność surowca", supplyNote: "Komentarz zakupów", supplyEta: "Przewidywana dostawa", stockKg: "Stan surowca (kg)", name: "Nazwa surowca", utworzono: "Utworzono produkt", "utworzono (import CSV)": "Utworzono (import CSV)" };
const MONTHS = ["sty", "lut", "mar", "kwi", "maj", "cze", "lip", "sie", "wrz", "paź", "lis", "gru"];
const monthLabel = (m: string) => { const [y, mm] = m.split("-"); return `${MONTHS[Number(mm) - 1]} ${y.slice(2)}`; };

/** Mini-trend z 6 miesięcy + zmiana ostatniego miesiąca do poprzedniego. */
function Spark({ values, months }: { values: number[] | null; months: string[] }) {
  if (!values?.length) return <span className="spark-empty">—</span>;
  const max = Math.max(...values, 1);
  const ch = monthChanges(values);
  const last = ch[ch.length - 1];
  const title = values.map((v, i) => `${monthLabel(months[i] ?? "")}: ${fmt(v)} szt.${ch[i] != null ? ` (${pctTxt(ch[i])})` : ""}`).join("\n");
  return <span className="spark-wrap" title={title}>
    <span className="spark">{values.map((v, i) => <i key={i} style={{ height: `${Math.max(8, (v / max) * 100)}%` }} />)}</span>
    <span title="Zmiana ostatniego miesiąca do poprzedniego" className={`spark-pct ${pctCls(last)}`}>{last == null ? "" : pctTxt(last)}</span>
  </span>;
}

function downloadText(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a"); a.href = url; a.download = name; a.click(); URL.revokeObjectURL(url);
}

/* ---------- Formularz produktu ---------- */
type Draft = { ean: string; namePl: string; nameDe: string; qtyPerSet: string; unitWeightG: string; vatRate: string; channelFba: boolean; channelFbm: boolean; cartonQty: string; cartonsPerPallet: string; rawMaterialId: string; newRawMaterialName: string; rawStockKg: string; notes: string };
const emptyDraft: Draft = { ean: "", namePl: "", nameDe: "", qtyPerSet: "1", unitWeightG: "", vatRate: "7", channelFba: false, channelFbm: true, cartonQty: "", cartonsPerPallet: "8", rawMaterialId: "", newRawMaterialName: "", rawStockKg: "", notes: "" };
const toDraft = (p: Product): Draft => ({ ean: p.ean, namePl: p.namePl, nameDe: p.nameDe ?? "", qtyPerSet: String(p.qtyPerSet), unitWeightG: p.unitWeightG == null ? "" : String(p.unitWeightG), vatRate: String(p.vatRate), channelFba: p.channelFba, channelFbm: p.channelFbm, cartonQty: p.cartonQty == null ? "" : String(p.cartonQty), cartonsPerPallet: p.cartonsPerPallet == null ? "" : String(p.cartonsPerPallet), rawMaterialId: p.rawMaterialId ? String(p.rawMaterialId) : "", newRawMaterialName: "", rawStockKg: "", notes: p.notes ?? "" });
const numOrNull = (s: string) => { const t = s.trim().replace(",", "."); if (!t) return null; const n = Number(t); return Number.isFinite(n) ? n : null; };
const intOrNull = (s: string) => { const n = numOrNull(s); return n == null ? null : Math.round(n); };
function draftToInput(d: Draft, isNew: boolean) {
  const kg = parseKg(d.rawStockKg);
  return {
    ean: d.ean.trim(), namePl: d.namePl.trim(), nameDe: d.nameDe.trim() || null, qtyPerSet: Math.max(1, intOrNull(d.qtyPerSet) ?? 1),
    unitWeightG: numOrNull(d.unitWeightG), vatRate: intOrNull(d.vatRate) ?? 7, channelFba: d.channelFba, channelFbm: d.channelFbm,
    cartonQty: intOrNull(d.cartonQty), cartonsPerPallet: intOrNull(d.cartonsPerPallet),
    rawMaterialId: d.rawMaterialId && d.rawMaterialId !== "new" ? Number(d.rawMaterialId) : null, newRawMaterialName: d.rawMaterialId === "new" ? d.newRawMaterialName.trim() || null : null,
    notes: d.notes.trim() || null,
    ...(isNew && kg != null && !Number.isNaN(kg) ? { rawStockKg: kg } : {}),
  };
}

function ProductForm({ draft, setDraft, raws, disabled, isNew }: { draft: Draft; setDraft: (d: Draft) => void; raws: Raw[]; disabled: boolean; isNew: boolean }) {
  const set = (k: keyof Draft, v: string | boolean) => setDraft({ ...draft, [k]: v });
  const field = (k: keyof Draft, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => <label className="pf-field"><span>{label}</span><input value={draft[k] as string} onChange={e => set(k, e.target.value)} disabled={disabled} {...props} /></label>;
  const ownRaw = draft.rawMaterialId === "";
  return <div className="pf-grid">
    <div className="pf-section">Dane podstawowe</div>
    {field("namePl", "Nazwa PL", { placeholder: "np. Gluten pszenny 1kg" })}
    {field("nameDe", "Nazwa DE (Amazon)", { placeholder: "np. Weizengluten 1kg" })}
    {field("ean", "EAN", { inputMode: "numeric", placeholder: "13 cyfr – można dopisać później" })}
    <div className="pf-row2">{field("qtyPerSet", "Szt. w zestawie", { inputMode: "numeric" })}{field("vatRate", "VAT %", { inputMode: "numeric" })}</div>
    <div className="pf-field"><span>Kanały sprzedaży</span><div className="pf-checks"><label><input type="checkbox" checked={draft.channelFba} onChange={e => set("channelFba", e.target.checked)} disabled={disabled} />FBA</label><label><input type="checkbox" checked={draft.channelFbm} onChange={e => set("channelFbm", e.target.checked)} disabled={disabled} />FBM</label></div></div>
    <div className="pf-section">Logistyka</div>
    {field("unitWeightG", "Waga 1 szt. (g)", { inputMode: "decimal", placeholder: "np. 500" })}
    {field("cartonQty", "Szt. w kartonie zbiorczym", { inputMode: "numeric" })}
    {field("cartonsPerPallet", "Kartonów na palecie", { inputMode: "numeric" })}
    <div className="pf-section">Surowiec</div>
    {isNew && ownRaw && field("rawStockKg", "Stan surowca (kg) – opcjonalnie", { inputMode: "decimal", placeholder: "można wpisać później" })}
    <label className={`pf-field ${isNew && ownRaw ? "" : "pf-wide"}`}><span>{isNew ? "Surowiec wspólny z innym produktem?" : "Surowiec"}</span>
      <select value={draft.rawMaterialId} onChange={e => set("rawMaterialId", e.target.value)} disabled={disabled}>
        <option value="">{isNew ? "Nie – własny surowiec (zakłada się sam)" : "— nie przypisano —"}</option>
        <option value="new">+ Nowy surowiec o innej nazwie…</option>
        <optgroup label="Wspólny z istniejącym surowcem">
          {raws.map(r => <option key={r.id} value={r.id}>{r.name}{r.stockKg != null ? ` · ${fmt(r.stockKg, 1)} kg` : ""}</option>)}
        </optgroup>
      </select>
    </label>
    {draft.rawMaterialId === "new" && field("newRawMaterialName", "Nazwa nowego surowca", { placeholder: "np. Gluten pszenny" })}
    {isNew && <p className="pf-hint pf-wide">Zostaw „własny surowiec” – wystarczy potem wpisać kg. Wspólny surowiec wybierz tylko, gdy kilka produktów robicie z tego samego worka (np. Gluten 1 kg i wiadro 3 kg) – wtedy stan liczy się raz, a nie podwójnie.</p>}
    {!isNew && <label className="pf-field pf-wide"><span>Notatka</span><textarea rows={2} value={draft.notes} onChange={e => set("notes", e.target.value)} disabled={disabled} /></label>}
  </div>;
}

/* ---------- Edycja stanu surowca w miejscu ---------- */
function StockEdit({ raw, compact }: { raw: { id: number; name: string; stockKg: number | null }; compact?: boolean }) {
  const utils = trpc.useUtils();
  const [val, setVal] = useState<string | null>(null);
  const update = trpc.products.updateRaw.useMutation({ onSuccess: () => { toast.success(`Zapisano stan: ${raw.name}`); setVal(null); utils.products.invalidate(); }, onError: e => toast.error(e.message) });
  const save = () => {
    if (val === null) return;
    const n = parseKg(val);
    if (Number.isNaN(n)) { toast.error("Podaj liczbę kilogramów"); return; }
    if (n === raw.stockKg) { setVal(null); return; }
    update.mutate({ id: raw.id, stockKg: n });
  };
  return <input className={`stock-input ${val !== null ? "dirty" : ""} ${compact ? "" : "wide"}`} inputMode="decimal" value={val ?? (raw.stockKg == null ? "" : String(raw.stockKg).replace(".", ","))} placeholder="wpisz kg"
    onChange={e => setVal(e.target.value)} onBlur={save} onKeyDown={e => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); if (e.key === "Escape") { e.stopPropagation(); setVal(null); } }} onClick={e => e.stopPropagation()} aria-label={`Stan surowca ${raw.name} w kg`} />;
}

/* ---------- Dostępność surowca (zakupy) ---------- */
export function SupplyBadge({ raw, statuses, compact }: { raw: { supplyStatus: string | null; supplyNote: string | null; supplyEta: string | null }; statuses: SupplyStatus[]; compact?: boolean }) {
  if (!raw.supplyStatus) return null;
  const st = statuses.find(x => x.id === raw.supplyStatus) ?? { id: raw.supplyStatus, label: raw.supplyStatus, tone: "gray" as Tone };
  return <span className={`supply-badge tone-${st.tone}`} title={[st.label, raw.supplyEta ? `dostawa ok. ${etaTxt(raw.supplyEta)}` : "", raw.supplyNote ?? ""].filter(Boolean).join(" · ")}>
    <Truck size={11} />{st.label}{raw.supplyEta && <> · {etaTxt(raw.supplyEta)}</>}{!compact && raw.supplyNote && <em> – {raw.supplyNote}</em>}
  </span>;
}

function SupplyEditor({ raw, statuses, onDone }: { raw: { id: number; name: string; supplyStatus: string | null; supplyNote: string | null; supplyEta: string | null }; statuses: SupplyStatus[]; onDone: () => void }) {
  const utils = trpc.useUtils();
  const [status, setStatusVal] = useState<string | null>(raw.supplyStatus);
  const [note, setNote] = useState(raw.supplyNote ?? "");
  const [eta, setEta] = useState(raw.supplyEta ?? "");
  const m = trpc.products.setSupply.useMutation({ onSuccess: () => { toast.success(`Zapisano dostępność: ${raw.name}`); utils.products.invalidate(); onDone(); }, onError: e => toast.error(e.message) });
  return <div className="supply-editor" onClick={e => e.stopPropagation()}>
    <div className="supply-options">
      <button className={`supply-opt ${!status ? "on" : ""}`} onClick={() => setStatusVal(null)}>Bez uwag</button>
      {statuses.map(st => <button key={st.id} className={`supply-opt tone-${st.tone} ${status === st.id ? "on" : ""}`} onClick={() => setStatusVal(st.id)}>{st.label}</button>)}
    </div>
    {status && <div className="supply-fields">
      <input value={note} onChange={e => setNote(e.target.value)} placeholder="Komentarz, np. dostawca czeka na zbiory, cena +20%" />
      <label><CalendarClock size={13} />Dostawa ok.<input type="date" value={eta} onChange={e => setEta(e.target.value)} /></label>
    </div>}
    <div className="pc-actions"><button className="sc-chip" onClick={onDone}>Anuluj</button><button className="button primary small" disabled={m.isPending} onClick={() => m.mutate({ id: raw.id, status, note: note.trim() || null, eta: eta || null })}><Save size={13} />Zapisz</button></div>
  </div>;
}

function SupplyStatusesDialog({ statuses, onClose }: { statuses: SupplyStatus[]; onClose: () => void }) {
  const utils = trpc.useUtils();
  const [list, setList] = useState<Array<{ id?: string; label: string; tone: Tone }>>(statuses.map(s => ({ ...s })));
  const m = trpc.products.saveSupplyStatuses.useMutation({ onSuccess: () => { toast.success("Zapisano statusy"); utils.products.invalidate(); onClose(); }, onError: e => toast.error(e.message) });
  return <div className="modal-backdrop" onClick={onClose}><div className="modal-card wide" onClick={e => e.stopPropagation()} role="dialog" aria-label="Statusy dostępności">
    <header><h3>Statusy dostępności surowca</h3><button className="sc-icon-btn" onClick={onClose} aria-label="Zamknij okno"><X size={16} /></button></header>
    <p className="sc-muted small">Własna lista statusów, które zakupy ustawiają przy surowcu. Kolor pomaga szybko odróżnić „brak” od „w drodze”.</p>
    <div className="status-list">{list.map((st, i) => <div key={i} className="status-row">
      <span className={`supply-badge tone-${st.tone}`}><Truck size={11} />{st.label || "…"}</span>
      <input value={st.label} onChange={e => setList(l => l.map((x, j) => j === i ? { ...x, label: e.target.value } : x))} placeholder="Nazwa statusu" />
      <select value={st.tone} onChange={e => setList(l => l.map((x, j) => j === i ? { ...x, tone: e.target.value as Tone } : x))}>{TONES.map(([t, l]) => <option key={t} value={t}>{l}</option>)}</select>
      <button className="sc-icon-btn" onClick={() => setList(l => l.filter((_, j) => j !== i))} aria-label="Usuń status"><Trash2 size={14} /></button>
    </div>)}</div>
    <button className="sc-chip" onClick={() => setList(l => [...l, { label: "", tone: "orange" }])}><Plus size={14} />Dodaj status</button>
    <div className="pc-actions"><button className="sc-chip" onClick={onClose}>Anuluj</button><button className="button primary small" disabled={m.isPending || list.some(x => !x.label.trim())} onClick={() => m.mutate(list.map(x => ({ ...x, label: x.label.trim() })))}><Save size={13} />Zapisz</button></div>
  </div></div>;
}

/* ---------- Wstrzymanie zamawiania ---------- */
const isoPlus = (days: number, months = 0) => { const d = new Date(); d.setMonth(d.getMonth() + months); d.setDate(d.getDate() + days); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const REMIND_OPTIONS: Array<[string, () => string | null]> = [["Bez przypomnienia", () => null], ["Za tydzień", () => isoPlus(7)], ["Za 2 tygodnie", () => isoPlus(14)], ["Za miesiąc", () => isoPlus(0, 1)], ["Za 3 miesiące", () => isoPlus(0, 3)], ["Za pół roku", () => isoPlus(0, 6)]];
const plDate = (iso: string) => new Date(`${iso}T00:00:00`).toLocaleDateString("pl-PL");

/** Wybór „kiedy sprawdzić ponownie” – szybkie terminy albo własna data. */
function RemindPicker({ value, onChange }: { value: string | null; onChange: (v: string | null) => void }) {
  return <div className="block-suggest remind-picker">{REMIND_OPTIONS.map(([l, f]) => { const v = f(); return <button key={l} className={`sc-chip ${value === v ? "on" : ""}`} onClick={() => onChange(v)}>{l}</button>; })}<input type="date" value={value ?? ""} onChange={e => onChange(e.target.value || null)} aria-label="Własna data przypomnienia" /></div>;
}

/** „Nie zamawiamy” + przypomnienie w jednym miejscu. */
function OrderBlock({ p, editable, reasons }: { p: { id: number; orderBlocked: boolean; orderBlockReason: string | null }; editable: boolean; reasons: string[] }) {
  const utils = trpc.useUtils();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [remember, setRemember] = useState(true);
  const [remindAt, setRemindAt] = useState<string | null>(null);
  const [changeDate, setChangeDate] = useState(false);
  const who = (() => { try { return localStorage.getItem("panelName") || null; } catch { return null; } })();
  const remQ = trpc.reminders.forProduct.useQuery({ productId: p.id }, { enabled: p.orderBlocked });
  const next = (remQ.data ?? []).find(r => !r.doneAt);
  const saveReasons = trpc.products.saveBlockReasons.useMutation({ onSuccess: () => utils.products.list.invalidate(), onError: e => toast.error(e.message) });
  const m = trpc.products.setOrderBlock.useMutation({ onSuccess: (_r, v) => {
    toast.success(!v.blocked ? "Wznowiono zamawianie" : v.remindAt ? `Nie zamawiamy – przypomnę ${plDate(v.remindAt)}` : v.remindAt === null && changeDate ? "Usunięto przypomnienie" : "Wstrzymano zamawianie", v.blocked && v.remindAt ? { description: "Tego dnia przyjdzie powiadomienie w dzwonku, dymek Windows i wiadomość na Slacku." } : undefined);
    setOpen(false); setReason(""); setRemindAt(null); setChangeDate(false); utils.products.invalidate(); utils.reminders.invalidate();
  }, onError: e => toast.error(e.message) });
  const isNew = reason.trim() && !reasons.includes(reason.trim());
  const submit = () => { const r = reason.trim(); if (!r) return; if (isNew && remember) saveReasons.mutate([...reasons, r]); m.mutate({ id: p.id, blocked: true, reason: r, remindAt, who }); };
  if (p.orderBlocked) return <div className="block-banner">
    <Ban size={16} />
    <div>
      <b>Nie zamawiamy</b>{p.orderBlockReason && <span>{p.orderBlockReason}</span>}
      <span className="block-remind"><AlarmClock size={12} />{next ? <>Sprawdzić ponownie: <b>{plDate(next.dueDate)}</b></> : "Bez przypomnienia"}{editable && !changeDate && <button className="link-btn" onClick={() => { setChangeDate(true); setRemindAt(next?.dueDate ?? null); }}>{next ? "zmień" : "ustaw przypomnienie"}</button>}</span>
      {changeDate && <div className="block-remind-edit"><RemindPicker value={remindAt} onChange={setRemindAt} /><div className="pc-actions"><button className="sc-chip" onClick={() => setChangeDate(false)}>Anuluj</button><button className="button primary small" disabled={m.isPending} onClick={() => m.mutate({ id: p.id, blocked: true, remindAt, who })}>Zapisz</button></div></div>}
    </div>
    {editable && !changeDate && <button className="sc-chip" onClick={() => m.mutate({ id: p.id, blocked: false, who })}><Play size={13} />Wznów</button>}
  </div>;
  if (!editable) return null;
  if (!open) return <button className="block-link" onClick={() => setOpen(true)}><Ban size={13} />Wstrzymaj zamawianie…</button>;
  return <div className="block-form">
    <b>Dlaczego nie zamawiamy?</b>
    {reasons.length > 0 ? <div className="block-suggest">{reasons.map(r => <span key={r} className={`reason-chip ${reason === r ? "on" : ""}`}><button onClick={() => setReason(r)}>{r}</button><button className="x" onClick={() => saveReasons.mutate(reasons.filter(x => x !== r))} aria-label={`Usuń powód ${r}`} title="Usuń z listy"><X size={11} /></button></span>)}</div>
      : <p className="sc-muted small block-empty">Nie macie jeszcze zapisanych powodów – wpisz pierwszy, zapisze się na liście do ponownego użycia.</p>}
    <input value={reason} onChange={e => setReason(e.target.value)} placeholder="Wpisz powód, np. brak papierów na import" autoFocus onKeyDown={e => { if (e.key === "Enter") submit(); }} />
    {isNew && <label className="block-remember"><input type="checkbox" checked={remember} onChange={e => setRemember(e.target.checked)} />Dodaj „{reason.trim()}” do listy powodów</label>}
    <b className="block-q2"><AlarmClock size={13} />Kiedy sprawdzić ponownie?</b>
    <RemindPicker value={remindAt} onChange={setRemindAt} />
    <div className="pc-actions"><span className="pf-optional">{remindAt ? `Przypomnienie: ${plDate(remindAt)} – w dzwonku, dymek Windows i Slack.` : "Bez przypomnienia."}</span><button className="sc-chip" onClick={() => setOpen(false)}>Anuluj</button><button className="button primary small" disabled={!reason.trim() || m.isPending} onClick={submit}><Ban size={13} />Wstrzymaj</button></div>
  </div>;
}

/* ---------- Notatka ---------- */
function NoteBox({ p, editable }: { p: { id: number; notes: string | null }; editable: boolean }) {
  const utils = trpc.useUtils();
  const [val, setVal] = useState<string | null>(null);
  const m = trpc.products.update.useMutation({ onSuccess: () => { toast.success("Zapisano notatkę"); setVal(null); utils.products.invalidate(); }, onError: e => toast.error(e.message) });
  if (val === null) return <div className="note-box">
    <div className="note-head"><StickyNote size={14} /><strong>Notatka</strong>{editable && <button className="note-edit" onClick={() => setVal(p.notes ?? "")}>{p.notes ? "Edytuj" : "+ Dodaj notatkę"}</button>}</div>
    {p.notes ? <p>{p.notes}</p> : <p className="muted">Brak notatki.</p>}
  </div>;
  return <div className="note-box editing">
    <div className="note-head"><StickyNote size={14} /><strong>Notatka</strong></div>
    <textarea rows={3} value={val} onChange={e => setVal(e.target.value)} autoFocus placeholder="np. nie zamawiać przed sezonem, zmiana dostawcy od stycznia…" />
    <div className="pc-actions"><button className="sc-chip" onClick={() => setVal(null)}>Anuluj</button><button className="button primary small" disabled={m.isPending} onClick={() => m.mutate({ id: p.id, notes: val.trim() || null })}><Save size={13} />Zapisz</button></div>
  </div>;
}

/* ---------- Karta produktu ---------- */
function ProductCard({ id, raws, reasons, statuses, onClose }: { id: number; raws: Raw[]; reasons: string[]; statuses: SupplyStatus[]; onClose: () => void }) {
  const { can } = useRole();
  const utils = trpc.useUtils();
  const q = trpc.products.get.useQuery({ id });
  const [tab, setTab] = useState<"dane" | "sprzedaz" | "historia">("dane");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [supplyOpen, setSupplyOpen] = useState(false);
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
          <div><div className="eyebrow">{p.ean ? `EAN ${p.ean}` : "BRAK EAN"}{p.status === "archived" && " · ZARCHIWIZOWANY"}</div><h2>{nameOf(p)}</h2><div className="pc-sub">{p.nameDe || <em>brak nazwy DE</em>}</div>
            <div className="pc-chips">{p.channelFba && <span className="ch-chip fba">FBA</span>}{p.channelFbm && <span className="ch-chip fbm">FBM</span>}<span className="pc-cat">Kategoria sprzedaży: FBA <CatBadge cat={p.catFba} /> FBM <CatBadge cat={p.catFbm} /></span></div>
          </div>
          <button className="sc-icon-btn" onClick={onClose} aria-label="Zamknij kartę"><X size={16} /></button>
        </header>
        <OrderBlock p={p} editable={editable} reasons={reasons} />
        {p.issues.length > 0 && <div className="pc-issues"><AlertCircle size={14} />Do uzupełnienia: {p.issues.map(i => ISSUE[i]).join(", ")}</div>}
        <div className="seg pc-tabs" role="tablist">{([["dane", "Dane"], ["sprzedaz", "Sprzedaż"], ["historia", "Historia zmian"]] as const).map(([k, l]) => <button key={k} className={tab === k ? "on" : ""} onClick={() => setTab(k)}>{l}</button>)}</div>

        {tab === "dane" && (draft ? <>
          <ProductForm draft={draft} setDraft={setDraft} raws={raws} disabled={update.isPending} isNew={false} />
          <div className="pc-actions"><button className="sc-chip" onClick={() => setDraft(null)}>Anuluj</button><button className="button primary small" disabled={update.isPending} onClick={() => update.mutate({ id, ...draftToInput(draft, false) })}><Save size={14} />Zapisz zmiany</button></div>
        </> : <>
          <NoteBox p={p} editable={editable} />
          <div className="pc-raw">
            <div className="pc-raw-head"><FlaskConical size={15} /><strong>Surowiec</strong>{p.rawMaterial && <span className="pc-raw-name-inline">{p.rawMaterial.name}</span>}</div>
            {p.rawMaterial ? <>
              <div className="pc-raw-stats">
                <label>Na stanie: {can(["biuro", "zakupy"]) ? <><StockEdit raw={p.rawMaterial} /> kg</> : <b>{p.rawMaterial.stockKg == null ? "nie wpisano" : `${fmt(p.rawMaterial.stockKg, 1)} kg`}</b>}</label>
                <span>Wystarczy na: <b>{p.unitsFromRaw == null ? "—" : `${fmt(p.unitsFromRaw)} szt.`}</b></span>
              </div>
              <div className="pc-supply">{p.rawMaterial.supplyStatus ? <SupplyBadge raw={p.rawMaterial} statuses={statuses} /> : <span className="sc-muted small">Zakupy: bez uwag</span>}
                {can(["biuro", "zakupy"]) && !supplyOpen && <button className="note-edit" onClick={() => setSupplyOpen(true)}>Zmień dostępność</button>}</div>
              {supplyOpen && <SupplyEditor raw={p.rawMaterial} statuses={statuses} onDone={() => setSupplyOpen(false)} />}
              {p.siblings.length > 0 && <div className="pc-raw-siblings">Wspólny surowiec z: {p.siblings.map(s => s.namePl).join(", ")}</div>}
              {p.rawMaterial.stockKg != null && p.rawMaterial.stockUpdatedAt && <small>Stan wpisany {new Date(p.rawMaterial.stockUpdatedAt).toLocaleDateString("pl-PL")}</small>}
            </> : <div className="sc-muted small">Nie przypisano surowca.</div>}
          </div>
          <div className="pc-stock">
            <div className="pc-stock-head"><Package size={15} /><strong>Stan produktu</strong>{p.stock && <small>z arkusza „Braki”, {new Date(`${p.stock.day}T00:00:00`).toLocaleDateString("pl-PL")}</small>}</div>
            {p.stock ? <div className="pc-stock-grid">
              <div><span>FBA – dostępne na Amazonie</span><b>{fmt(p.stock.availFba)}</b></div>
              <div><span>FBA – w drodze do Amazona</span><b>{fmt(p.stock.inboundFba)}</b></div>
              <div><span>FBA – zarezerwowane</span><b>{fmt(p.stock.reservedFba)}</b></div>
              <div><span>FBM – w naszym magazynie</span><b>{fmt(p.stock.stockFbm)}</b></div>
            </div> : <div className="sc-muted small">Brak tego produktu w danych sprzedaży (arkusz „Braki”).</div>}
          </div>
          <dl className="pc-dl">
            <dt>Szt. w zestawie</dt><dd>{p.qtyPerSet}</dd>
            <dt>Waga 1 szt.</dt><dd>{weightTxt(p.unitWeightG)}</dd>
            <dt>VAT</dt><dd>{p.vatRate}%</dd>
            <dt>Szt. w kartonie zbiorczym</dt><dd>{fmt(p.cartonQty)}</dd>
            <dt>Kartonów na palecie</dt><dd>{fmt(p.cartonsPerPallet)}</dd>
            <dt>Sztuk na palecie</dt><dd>{p.cartonQty && p.cartonsPerPallet ? fmt(p.cartonQty * p.cartonsPerPallet) : "—"}</dd>
            <dt>Sprzedaż 30 dni</dt><dd>{p.salesFba30 == null ? "—" : `FBA ${fmt(p.salesFba30)} · FBM ${fmt(p.salesFbm30)}`}</dd>
          </dl>
          <div className="pc-actions">
            {editable ? <>
              {p.status === "active" ? <button className="sc-chip" onClick={() => setStatus.mutate({ id, status: "archived" })}><Archive size={14} />Archiwizuj</button> : <button className="sc-chip" onClick={() => setStatus.mutate({ id, status: "active" })}><ArchiveRestore size={14} />Przywróć</button>}
              <button className="button primary small" onClick={() => setDraft(toDraft(p as unknown as Product))}><Pencil size={14} />Edytuj dane</button>
            </> : <span className="sc-muted small"><Lock size={13} /> Edycja produktów: tylko biuro</span>}
          </div>
        </>)}

        {tab === "sprzedaz" && <>
          <h3>Sprzedaż miesięczna (szt.)</h3>
          <MonthlySalesChart rows={p.monthly} />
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
    <header><h3>Import produktów z CSV</h3><button className="sc-icon-btn" onClick={onClose} aria-label="Zamknij okno"><X size={16} /></button></header>
    <p className="sc-muted small">Produkty dopasowujemy po EAN: istniejące aktualizujemy (tylko wypełnione kolumny), nowe EAN-y dodajemy. Najprościej: pobierz <b>Eksport CSV</b>, popraw w Excelu i wgraj z powrotem. Najpierw zobaczysz podgląd zmian.</p>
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
type SortKey = "namePl" | "sales" | "unitsFromRaw" | "ean" | "trend";
export default function Products() {
  const { role, can } = useRole();
  const search = useSearch();
  const utils = trpc.useUtils();
  const listQuery = trpc.products.list.useQuery();
  const [tab, setTab] = useState<"produkty" | "surowce">("produkty");
  const [q, setQ] = useState("");
  const [channel, setChannel] = useState<"all" | "fba" | "fbm">("all");
  const [status, setStatus] = useState<"active" | "archived">("active");
  const [issue, setIssue] = useState<string>("");
  const [blockedOnly, setBlockedOnly] = useState(false);
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: "sales", dir: -1 });
  const [openId, setOpenId] = useState<number | null>(null);
  const [adding, setAdding] = useState<Draft | null>(null);
  const [importing, setImporting] = useState(false);
  const exportQuery = trpc.products.exportCsv.useQuery(undefined, { enabled: false });
  const create = trpc.products.create.useMutation({ onSuccess: r => { toast.success("Dodano produkt"); utils.products.invalidate(); setAdding(null); setOpenId(r.id); }, onError: e => toast.error(e.message) });
  useEffect(() => { const onKey = (e: KeyboardEvent) => { if (e.key !== "Escape") return; if (importing) setImporting(false); else if (adding) setAdding(null); else setOpenId(null); }; window.addEventListener("keydown", onKey); return () => window.removeEventListener("keydown", onKey); }, [importing, adding]);
  const [rawInit, setRawInit] = useState<{ q: string; filter: string; key: number }>({ q: "", filter: "", key: 0 });
  useEffect(() => { const s = new URLSearchParams(search); if (s.get("tab") === "surowce") { setTab("surowce"); setRawInit(r => ({ q: s.get("q") ?? "", filter: s.get("filtr") ?? "", key: r.key + 1 })); } else if (s.get("q")) setQ(s.get("q")!); }, [search]);

  const data = listQuery.data;
  const all = data?.products ?? [];
  const raws = data?.rawMaterials ?? [];
  const months = data?.months ?? [];
  const statuses = data?.supplyStatuses ?? [];
  const reasons = data?.blockReasons ?? [];
  const [supplyOnly, setSupplyOnly] = useState(false);
  const lastChange = (p: Product) => { if (!p.spark) return null; const ch = monthChanges(p.spark); return ch[ch.length - 1]; };
  const filtered = useMemo(() => {
    const t = q.trim().toLocaleLowerCase("pl-PL");
    const list = all.filter(p => p.status === status && (channel === "all" || (channel === "fba" ? p.channelFba : p.channelFbm)) && (!issue || (issue === "any" ? p.issues.some(i => i !== "noRawStock") : p.issues.includes(issue as never))) && (!blockedOnly || p.orderBlocked) && (!supplyOnly || !!p.rawMaterial?.supplyStatus) && (!t || `${p.namePl} ${p.nameDe ?? ""} ${p.ean} ${p.rawMaterial?.name ?? ""} ${p.notes ?? ""} ${p.orderBlockReason ?? ""}`.toLocaleLowerCase("pl-PL").includes(t)));
    const val = (p: Product) => sort.key === "sales" ? (p.salesFba30 ?? -1) + (p.salesFbm30 ?? 0) : sort.key === "unitsFromRaw" ? (p.unitsFromRaw ?? -1) : sort.key === "trend" ? (lastChange(p) ?? -1e9) : 0;
    return list.sort((a, b) => sort.key === "namePl" ? a.namePl.localeCompare(b.namePl, "pl") * sort.dir : sort.key === "ean" ? a.ean.localeCompare(b.ean) * sort.dir : (val(a) - val(b)) * sort.dir);
  }, [all, q, channel, status, issue, blockedOnly, supplyOnly, sort]);
  const active = all.filter(p => p.status === "active");
  const issueCounts = useMemo(() => { const m: Record<string, number> = {}; for (const p of active) for (const i of p.issues) m[i] = (m[i] ?? 0) + 1; m.any = active.filter(p => p.issues.some(i => i !== "noRawStock")).length; return m; }, [all]);
  const counts = { active: active.length, archived: all.length - active.length, fba: active.filter(p => p.channelFba).length, blocked: active.filter(p => p.orderBlocked).length, supply: active.filter(p => p.rawMaterial?.supplyStatus).length, noStock: raws.filter(r => r.stockKg == null && r.productCount > 0).length };
  const th = (key: SortKey, label: string, cls = "") => <th className={`sortable ${cls}`} onClick={() => setSort(s => ({ key, dir: s.key === key ? (s.dir === 1 ? -1 : 1) : key === "namePl" || key === "ean" ? 1 : -1 }))}><span>{label}{sort.key === key && (sort.dir === 1 ? <ChevronUp size={12} /> : <ChevronDown size={12} />)}</span></th>;
  const doExport = async () => { const r = await exportQuery.refetch(); if (r.data) downloadText(`produkty-${new Date().toISOString().slice(0, 10)}.csv`, r.data); };

  return <main className="sales-page products-page">
    <header className="sales-head">
      <div><h1>Menedżer produktów</h1><p><b>{counts.active}</b> aktywnych · {counts.fba} na FBA · <b className={counts.blocked ? "warn-txt" : ""}>{counts.blocked}</b> wstrzymanych · {raws.length} surowców, <b className={counts.noStock ? "warn-txt" : ""}>{counts.noStock}</b> bez wpisanego stanu</p></div>
      <div className="sales-head-actions">
        <button className="sc-chip" onClick={doExport}><Download size={14} />Eksport CSV</button>
        {can(["biuro"]) && <button className="sc-chip" onClick={() => setImporting(true)}><Upload size={14} />Import CSV</button>}
        {can(["biuro"]) ? <button className="button primary small" onClick={() => setAdding({ ...emptyDraft })}><Plus size={14} />Dodaj produkt</button> : <span className="role-note"><Lock size={13} />Podgląd: {role} – edycja produktów tylko dla biura</span>}
      </div>
    </header>

    <div className="seg pm-tabs" role="tablist"><button className={tab === "produkty" ? "on" : ""} onClick={() => setTab("produkty")}><Package size={14} />Produkty</button><button className={tab === "surowce" ? "on" : ""} onClick={() => setTab("surowce")}><FlaskConical size={14} />Surowce</button></div>

    {tab === "produkty" ? <>
      <div className="sales-filters">
        <div className="sales-search"><Search size={15} /><input value={q} onChange={e => setQ(e.target.value)} placeholder="Szukaj: nazwa PL/DE, EAN, surowiec, notatka…" />{q && <button onClick={() => setQ("")} aria-label="Wyczyść"><X size={13} /></button>}</div>
        <div className="seg" role="group" aria-label="Kanał">{([["all", "Wszystkie"], ["fba", "FBA"], ["fbm", "FBM"]] as const).map(([k, l]) => <button key={k} className={channel === k ? "on" : ""} onClick={() => setChannel(k)}>{l}</button>)}</div>
        <div className="seg" role="group" aria-label="Status"><button className={status === "active" ? "on" : ""} onClick={() => setStatus("active")}>Aktywne</button><button className={status === "archived" ? "on" : ""} onClick={() => setStatus("archived")}>Archiwum ({counts.archived})</button></div>
        <label className="sales-check"><input type="checkbox" checked={blockedOnly} onChange={e => setBlockedOnly(e.target.checked)} />Nie zamawiamy ({counts.blocked})</label>
        <label className="sales-check"><input type="checkbox" checked={supplyOnly} onChange={e => setSupplyOnly(e.target.checked)} />Uwagi zakupów ({counts.supply})</label>
        <select className="sc-select" value={issue} onChange={e => setIssue(e.target.value)} aria-label="Braki w danych">
          <option value="">Braki w danych: wszystkie produkty</option>
          <option value="any">Do uzupełnienia – bez stanów surowca ({issueCounts.any ?? 0})</option>
          {Object.entries(ISSUE).map(([k, l]) => <option key={k} value={k}>{l} ({issueCounts[k] ?? 0})</option>)}
        </select>
      </div>
      <section className="sc-widget sales-table-wrap">
        {listQuery.isLoading ? <div className="sc-muted"><Loader2 className="spin" size={16} /> Wczytywanie…</div> : <div className="table-scroll"><table className="sales-table pm-table">
          <thead><tr><th title="Kategoria sprzedaży: A – najważniejsze … D – najmniejsza sprzedaż">Kategoria</th>{th("namePl", "Produkt · nazwa DE · EAN")}<th>Kanały sprzedaży</th><th className="num">Waga 1 szt.</th><th className="num">Szt. w kartonie</th><th className="num">Kartonów na palecie</th><th>Surowiec i jego stan</th>{th("unitsFromRaw", "Z surowca wyjdzie", "num")}{th("sales", "Sprzedaż 30 dni (szt.)", "num")}{th("trend", "Trend 6 mies. · zmiana m/m")}</tr></thead>
          <tbody>{filtered.map(p => <tr key={p.id} className={p.orderBlocked ? "blocked" : ""} onClick={() => setOpenId(p.id)} tabIndex={0} onKeyDown={e => { if (e.key === "Enter") setOpenId(p.id); }}>
            <td className="cats"><CatPair fba={p.catFba} fbm={p.catFbm} /></td>
            <td><ProductName pl={p.namePl} de={p.nameDe} ean={p.ean} />
              <span className="prod-flags">
                {p.nextReminder && <span className={`rem-chip ${p.nextReminder.dueDate <= todayIso() ? "due" : ""}`} title={`Przypomnienie ${p.nextReminder.dueDate}${p.nextReminder.note ? `: ${p.nextReminder.note}` : ""}`}><AlarmClock size={11} />{new Date(`${p.nextReminder.dueDate}T00:00:00`).toLocaleDateString("pl-PL", { day: "2-digit", month: "2-digit" })}</span>}
                {p.orderBlocked && <span className="block-chip" title={p.orderBlockReason ?? ""}><Ban size={11} />Nie zamawiamy{p.orderBlockReason ? `: ${p.orderBlockReason}` : ""}</span>}
                {p.notes && <span className="note-chip" title={p.notes}><StickyNote size={11} />{p.notes.length > 42 ? `${p.notes.slice(0, 42)}…` : p.notes}</span>}
                {p.issues.filter(i => i !== "noRawStock").length > 0 && <span className="issue-dot" title={p.issues.map(i => ISSUE[i]).join(", ")}>{p.issues.filter(i => i !== "noRawStock").length}</span>}
              </span>
            </td>
            <td><span className="ch-chips">{p.channelFba && <span className="ch-chip fba">FBA</span>}{p.channelFbm && <span className="ch-chip fbm">FBM</span>}</span></td>
            <td className="num">{weightTxt(p.unitWeightG)}</td>
            <td className="num">{fmt(p.cartonQty)}</td>
            <td className="num">{fmt(p.cartonsPerPallet)}</td>
            <td>{p.rawMaterial ? <><span className="raw-name">{p.rawMaterial.name}</span><small className="prod-ean">{p.rawMaterial.stockKg == null ? <span className="warn-txt">stan do wpisania</span> : `${fmt(p.rawMaterial.stockKg, 1)} kg`}{p.rawMaterial.sharedWith ? ` · wspólny z ${p.rawMaterial.sharedWith} prod.` : ""}</small>{p.rawMaterial.supplyStatus && <SupplyBadge raw={p.rawMaterial} statuses={statuses} compact />}</> : <span className="muted">—</span>}</td>
            <td className="num">{p.unitsFromRaw == null ? <span className="muted">—</span> : `${fmt(p.unitsFromRaw)} szt.`}</td>
            <td className="num strong">{p.salesFba30 == null ? <span className="muted">—</span> : fmt(p.salesFba30 + (p.salesFbm30 ?? 0))}</td>
            <td><Spark values={p.spark} months={months} /></td>
          </tr>)}</tbody>
        </table>{!filtered.length && <div className="sc-empty">Brak produktów dla wybranych filtrów.</div>}</div>}
      </section>
    </> : <RawMaterialsTab key={rawInit.key} raws={raws} products={all} statuses={statuses} initialQ={rawInit.q} initialFilter={rawInit.filter} />}

    {openId != null && <ProductCard id={openId} raws={raws} reasons={reasons} statuses={statuses} onClose={() => setOpenId(null)} />}
    {adding && <div className="modal-backdrop" onClick={() => setAdding(null)}><div className="modal-card wide" onClick={e => e.stopPropagation()} role="dialog" aria-label="Nowy produkt">
      <header><h3>Nowy produkt</h3><button className="sc-icon-btn" onClick={() => setAdding(null)} aria-label="Zamknij okno"><X size={16} /></button></header>
      <ProductForm draft={adding} setDraft={setAdding} raws={raws} disabled={create.isPending} isNew />
      {adding.ean.trim() && all.some(p => p.ean === adding.ean.trim()) && <div className="pc-issues"><AlertCircle size={14} />Produkt z tym EAN już istnieje.</div>}
      {adding.namePl.trim() && all.some(p => normName(p.namePl) === normName(adding.namePl)) && <div className="pc-issues"><AlertCircle size={14} />Produkt o tej nazwie już jest w bazie – sprawdź, czy to nie duplikat.</div>}
      <div className="pc-actions"><span className="pf-optional">Wystarczy nazwa albo EAN – resztę uzupełnisz później w karcie produktu.</span><button className="sc-chip" onClick={() => setAdding(null)}>Anuluj</button><button className="button primary small" disabled={create.isPending || (!adding.namePl.trim() && !adding.ean.trim())} onClick={() => create.mutate(draftToInput(adding, true))}><Plus size={14} />Dodaj produkt</button></div>
    </div></div>}
    {importing && <ImportDialog onClose={() => setImporting(false)} />}
  </main>;
}

/* ---------- Zakładka Surowce ---------- */
type RawFilter = "all" | "noStock" | "supply" | "dupes" | "production";
function RawMaterialsTab({ raws, products, statuses, initialQ = "", initialFilter = "" }: { raws: Raw[]; products: Product[]; statuses: SupplyStatus[]; initialQ?: string; initialFilter?: string }) {
  const { can } = useRole();
  const utils = trpc.useUtils();
  const [q, setQ] = useState(initialQ);
  const [filter, setFilter] = useState<RawFilter>(initialFilter === "produkcja" ? "production" : "all");
  const [selected, setSelected] = useState<number[]>([]);
  const [mergeTarget, setMergeTarget] = useState<number | null>(null);
  const [mergeName, setMergeName] = useState("");
  const [newRaw, setNewRaw] = useState<{ name: string; stockKg: string } | null>(null);
  const [editSupply, setEditSupply] = useState<number | null>(null);
  const [statusesOpen, setStatusesOpen] = useState(false);
  const createRaw = trpc.products.createRaw.useMutation({ onSuccess: () => { toast.success("Dodano surowiec"); utils.products.invalidate(); setNewRaw(null); }, onError: e => toast.error(e.message) });
  const merge = trpc.products.mergeRaw.useMutation({ onSuccess: r => { toast.success(`Połączono ${r.merged + 1} surowce${r.stockKg != null ? ` · stan ${fmt(r.stockKg, 1)} kg` : ""}`); setSelected([]); setMergeTarget(null); setMergeName(""); utils.products.invalidate(); }, onError: e => toast.error(e.message) });
  const canStock = can(["biuro", "zakupy"]);
  const byRaw = useMemo(() => { const m = new Map<number, Product[]>(); for (const p of products) if (p.rawMaterialId && p.status === "active") m.set(p.rawMaterialId, [...(m.get(p.rawMaterialId) ?? []), p]); return m; }, [products]);
  const dupeKeys = useMemo(() => { const c = new Map<string, number>(); for (const r of raws) c.set(normName(r.name), (c.get(normName(r.name)) ?? 0) + 1); return new Set(Array.from(c).filter(([, n]) => n > 1).map(([k]) => k)); }, [raws]);
  const used = raws.filter(r => r.productCount > 0);
  const cnt = { noStock: used.filter(r => r.stockKg == null).length, supply: raws.filter(r => r.supplyStatus).length, dupes: raws.filter(r => dupeKeys.has(normName(r.name))).length, production: raws.filter(r => r.productionProblems.length).length };
  /** Sprzedaż z 30 dni wszystkich produktów z danego surowca – w sztukach i w przeliczeniu na kg (żeby zakupy wiedziały, ile schodzi). */
  const salesOf = (r: Raw) => { const ps = byRaw.get(r.id) ?? []; let szt = 0, kg = 0, known = false; for (const p of ps) { if (p.salesFba30 == null) continue; known = true; const n = p.salesFba30 + (p.salesFbm30 ?? 0); szt += n; kg += (n * (p.unitWeightG ?? 0)) / 1000; } return known ? { szt, kg } : null; };
  const t = q.trim().toLocaleLowerCase("pl-PL");
  const list = raws.filter(r => (filter === "all" || (filter === "noStock" ? r.productCount > 0 && r.stockKg == null : filter === "supply" ? !!r.supplyStatus : filter === "production" ? r.productionProblems.length > 0 : dupeKeys.has(normName(r.name)))) && (!t || `${r.name} ${(byRaw.get(r.id) ?? []).map(p => `${p.namePl} ${p.ean}`).join(" ")}`.toLocaleLowerCase("pl-PL").includes(t)))
    .sort((a, b) => b.productionProblems.length - a.productionProblems.length);
  const sel = raws.filter(r => selected.includes(r.id));
  const target = sel.find(r => r.id === mergeTarget) ?? sel[0];
  const known = sel.filter(r => r.stockKg != null);
  const sumStock = known.length ? known.reduce((s, r) => s + (r.stockKg ?? 0), 0) : null;
  const toggle = (id: number) => setSelected(s => s.includes(id) ? s.filter(x => x !== id) : [...s, id]);

  return <>
    <div className="raw-kpis four">
      <button className={`raw-kpi bad ${filter === "production" ? "on" : ""}`} onClick={() => setFilter(f => f === "production" ? "all" : "production")}><b>{cnt.production}</b><span>brak zgłoszony przez produkcję</span></button>
      <button className={`raw-kpi ${filter === "noStock" ? "on" : ""}`} onClick={() => setFilter(f => f === "noStock" ? "all" : "noStock")}><b>{cnt.noStock}</b><span>bez wpisanego stanu</span></button>
      <button className={`raw-kpi warn ${filter === "supply" ? "on" : ""}`} onClick={() => setFilter(f => f === "supply" ? "all" : "supply")}><b>{cnt.supply}</b><span>z uwagami zakupów (brak, dostawa, problem)</span></button>
      <button className={`raw-kpi ${filter === "dupes" ? "on" : ""}`} onClick={() => setFilter(f => f === "dupes" ? "all" : "dupes")}><b>{cnt.dupes}</b><span>możliwe duplikaty nazw</span></button>
    </div>
    <div className="sales-filters">
      <div className="sales-search"><Search size={15} /><input value={q} onChange={e => setQ(e.target.value)} placeholder="Szukaj surowca lub produktu…" /></div>
      <div className="seg" role="group" aria-label="Filtr">{([["all", "Wszystkie"], ["production", "Zgłoszone przez produkcję"], ["noStock", "Bez stanu"], ["supply", "Uwagi zakupów"], ["dupes", "Duplikaty"]] as const).map(([k, l]) => <button key={k} className={filter === k ? "on" : ""} onClick={() => setFilter(k)}>{l}</button>)}</div>
      {canStock && <button className="sc-chip" onClick={() => setNewRaw({ name: "", stockKg: "" })}><Plus size={14} />Nowy surowiec</button>}
      {canStock && <button className="sc-chip" onClick={() => setStatusesOpen(true)}><Settings2 size={14} />Statusy dostępności</button>}
      {!canStock && <span className="role-note"><Lock size={13} />Stany i dostępność wpisują: biuro i zakupy</span>}
    </div>
    {newRaw && <div className="raw-new"><input placeholder="Nazwa surowca" value={newRaw.name} onChange={e => setNewRaw({ ...newRaw, name: e.target.value })} /><input placeholder="Stan (kg) – opcjonalnie" inputMode="decimal" value={newRaw.stockKg} onChange={e => setNewRaw({ ...newRaw, stockKg: e.target.value })} /><button className="button primary small" disabled={newRaw.name.trim().length < 2} onClick={() => { const kg = parseKg(newRaw.stockKg); createRaw.mutate({ name: newRaw.name.trim(), stockKg: kg == null || Number.isNaN(kg) ? null : kg }); }}>Dodaj</button><button className="sc-chip" onClick={() => setNewRaw(null)}>Anuluj</button></div>}
    {canStock && sel.length >= 2 && target && <div className="merge-bar">
      <Merge size={16} />
      <div className="merge-main"><b>Połącz {sel.length} surowce w jeden</b><span>Produkty: {sel.reduce((s, r) => s + r.productCount, 0)} · stan po połączeniu: <b>{sumStock == null ? "nie wpisano" : `${fmt(sumStock, 1)} kg`}</b> (suma)</span></div>
      <label>Zostaw nazwę <select value={target.id} onChange={e => setMergeTarget(Number(e.target.value))}>{sel.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}</select></label>
      <input value={mergeName} onChange={e => setMergeName(e.target.value)} placeholder="lub wpisz nową nazwę" />
      <button className="sc-chip" onClick={() => setSelected([])}>Anuluj</button>
      <button className="button primary small" disabled={merge.isPending} onClick={() => merge.mutate({ targetId: target.id, sourceIds: sel.filter(r => r.id !== target.id).map(r => r.id), name: mergeName.trim() || undefined })}><Merge size={13} />Połącz</button>
    </div>}
    {canStock && sel.length === 1 && <div className="merge-hint">Zaznacz jeszcze jeden surowiec, aby je połączyć.</div>}
    <section className="sc-widget sales-table-wrap"><div className="table-scroll"><table className="sales-table raw-table">
      <thead><tr>{canStock && <th className="sel-col" aria-label="Zaznacz" />}<th>Surowiec</th><th className="num">Stan (kg)</th><th className="num">Sprzedaż 30 dni<small className="th-sub">produkty z surowca</small></th><th>Wystarczy na (szt.)</th><th>Dostępność (zakupy)</th><th>Aktualizacja</th></tr></thead>
      <tbody>{list.map(r => { const ps = byRaw.get(r.id) ?? []; const dupe = dupeKeys.has(normName(r.name)); return <tr key={r.id} className={`no-click ${selected.includes(r.id) ? "selected" : ""}`}>
        {canStock && <td className="sel-col"><input type="checkbox" checked={selected.includes(r.id)} onChange={() => toggle(r.id)} aria-label={`Zaznacz ${r.name}`} /></td>}
        <td><span className="raw-name">{r.name}</span>
          {r.productionProblems.length > 0 && <div className="prod-problem-box">{r.productionProblems.map((pp, i) => <div key={i}><AlertCircle size={12} /><span><b>Brak zgłoszony przez produkcję:</b> {pp.reason}{pp.qty ? ` – nie da się zrobić ${fmt(pp.qty)} szt.` : ""}<small>{pp.productName} · {pp.orderTitle}{pp.by ? ` · ${pp.by}` : ""}{pp.at ? ` · ${new Date(pp.at).toLocaleDateString("pl-PL")}` : ""}</small></span></div>)}</div>}
          {dupe && <button className="dupe-chip" onClick={() => { setFilter("dupes"); setQ(r.name); setSelected(raws.filter(x => normName(x.name) === normName(r.name)).map(x => x.id)); }} disabled={!canStock} title="Zaznacz surowce o tej samej nazwie do połączenia">duplikat nazwy</button>}</td>
        <td className="num">{canStock ? <StockEdit raw={r} compact /> : r.stockKg == null ? <span className="muted">nie wpisano</span> : fmt(r.stockKg, 1)}</td>
        <td className="num">{(() => { const so = salesOf(r); return so ? <><b>{fmt(so.szt)} szt.</b><small className="prod-ean">≈ {fmt(so.kg, 0)} kg surowca</small></> : <span className="muted">—</span>; })()}</td>
        <td><div className="raw-products">{ps.length ? ps.map(p => <span key={p.id} className={`raw-prod ${p.orderBlocked ? "blocked" : ""}`} title={p.orderBlocked ? `Nie zamawiamy: ${p.orderBlockReason ?? ""}` : ""}>{nameOf(p)}<b>{p.unitsFromRaw == null ? (r.stockKg == null ? "" : " · brak wagi") : ` · ${fmt(p.unitsFromRaw)} szt.`}</b></span>) : <span className="muted">brak aktywnych produktów</span>}</div></td>
        <td className="supply-cell">{editSupply === r.id ? <SupplyEditor raw={r} statuses={statuses} onDone={() => setEditSupply(null)} /> : <>
          {r.supplyStatus ? <SupplyBadge raw={r} statuses={statuses} /> : <span className="muted">bez uwag</span>}
          {canStock && <button className="note-edit" onClick={() => setEditSupply(r.id)}>{r.supplyStatus ? "Zmień" : "Zgłoś"}</button>}
          {r.supplyStatus && r.supplyUpdatedAt && <small className="supply-meta">{new Date(r.supplyUpdatedAt).toLocaleDateString("pl-PL")}{r.supplyUpdatedBy ? ` · ${r.supplyUpdatedBy}` : ""}</small>}
        </>}</td>
        <td className="muted small-cell">{r.stockUpdatedAt ? `${new Date(r.stockUpdatedAt).toLocaleDateString("pl-PL")}${r.stockUpdatedBy ? ` · ${r.stockUpdatedBy}` : ""}` : "—"}</td>
      </tr>; })}</tbody>
    </table>{!list.length && <div className="sc-empty">Brak surowców dla wybranych filtrów.</div>}</div></section>
    <p className="raw-foot">„Wystarczy na” = stan surowca ÷ waga sztuki. Stan wpisujecie wtedy, gdy zamawiacie dany produkt – nie trzeba go aktualizować codziennie.</p>
    {statusesOpen && <SupplyStatusesDialog statuses={statuses} onClose={() => setStatusesOpen(false)} />}
  </>;
}
