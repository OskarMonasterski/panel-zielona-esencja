import { useEffect, useMemo, useRef, useState } from "react";
import { useSearch } from "wouter";
import { toast } from "sonner";
import type { inferRouterOutputs } from "@trpc/server";
import type { AppRouter } from "../../../server/routers";
import { trpc } from "@/lib/trpc";
import { useRole } from "@/hooks/useRole";
import { SignedAs, usePanelName, useRequireName } from "@/pages/orders/shared";
import { AlertOctagon, AlertTriangle, Archive, CalendarDays, Check, CheckCircle2, ChevronLeft, ChevronRight, FileText, Loader2, PackageCheck, Plus, Search, Trash2, Truck, Undo2, Upload, X } from "lucide-react";

type Out = inferRouterOutputs<AppRouter>["shipments"];
type Ship = Out["week"]["shipments"][number];
type Parsed = Out["parseLabels"]["items"][number];

const fmt = (n: number | null | undefined, d = 0) => n == null ? "—" : n.toLocaleString("pl-PL", { maximumFractionDigits: d });
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const DOW = ["nd", "pon", "wt", "śr", "czw", "pt", "sob"];
const DOW_LONG = ["niedziela", "poniedziałek", "wtorek", "środa", "czwartek", "piątek", "sobota"];
const dayLabel = (s: string) => { const d = new Date(`${s}T00:00:00`); return `${DOW[d.getDay()]} ${d.toLocaleDateString("pl-PL", { day: "2-digit", month: "2-digit" })}`; };
const longDay = (s: string) => { const d = new Date(`${s}T00:00:00`); return `${DOW_LONG[d.getDay()]}, ${d.toLocaleDateString("pl-PL", { day: "numeric", month: "long" })}`; };
const mondayOf = (d: Date) => { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; };
const nextWorkday = (d = new Date()) => { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); while (x.getDay() === 0 || x.getDay() === 6) x.setDate(x.getDate() + 1); return iso(x); };
const STATUS: Record<string, { label: string; cls: string }> = {
  zaplanowana: { label: "Do spakowania", cls: "st-plan" }, w_trakcie: { label: "W trakcie", cls: "st-prog" },
  spakowana: { label: "Spakowana", cls: "st-done" }, wyslana: { label: "Wyjechała", cls: "st-sent" }, brak: { label: "Brak towaru", cls: "st-brak" },
};
const fileToB64 = (f: File) => new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(",")[1] ?? ""); r.onerror = rej; r.readAsDataURL(f); });

export default function Shipments() {
  const search = useSearch();
  const { can } = useRole();
  const isBiuro = can(["biuro"]);
  const [tab, setTab] = useState<"plan" | "pula" | "archiwum">("plan");
  const [weekStart, setWeekStart] = useState(() => mondayOf(new Date(`${nextWorkday()}T00:00:00`)));
  const [selected, setSelected] = useState(nextWorkday());
  const [adding, setAdding] = useState(false);
  useEffect(() => { const s = new URLSearchParams(search); const d = s.get("dzien"); if (d && /^\d{4}-\d{2}-\d{2}$/.test(d)) { setSelected(d); setWeekStart(mondayOf(new Date(`${d}T00:00:00`))); setTab("plan"); } }, [search]);
  const from = iso(weekStart); const toD = new Date(weekStart); toD.setDate(toD.getDate() + 4); const to = iso(toD);
  const week = trpc.shipments.week.useQuery({ from, to }, { refetchInterval: 30_000 });
  const stats = trpc.shipments.stats.useQuery(undefined, { refetchInterval: 60_000 });
  const overdue = trpc.shipments.overdue.useQuery();
  const shift = (n: number) => { const d = new Date(weekStart); d.setDate(d.getDate() + 7 * n); setWeekStart(d); const s = new Date(d); setSelected(iso(s)); };
  const thisWeek = () => { setWeekStart(mondayOf(new Date(`${nextWorkday()}T00:00:00`))); setSelected(nextWorkday()); };
  const today = iso(new Date());
  const dayInfo = week.data?.days.find(d => d.date === selected);
  const dayShips = (week.data?.shipments ?? []).filter(s => s.departureDate === selected);

  return <main className="sales-page shipments-page">
    <header className="sales-head">
      <div><h1>Wysyłki FBA</h1><p>Wyjazdy na Amazon pon–pt. Biuro wrzuca etykiety FBA i DHL, magazyn je drukuje, pakuje kartony i odhacza.</p></div>
      <div className="sales-head-actions"><SignedAs />{isBiuro && <button className="button primary small" onClick={() => setAdding(true)}><Plus size={14} />Nowa wysyłka</button>}</div>
    </header>

    <div className="ship-stats">
      <div><span>Spakowane kartony dziś</span><b>{fmt(stats.data?.today)}</b></div>
      <div><span>W tym tygodniu</span><b>{fmt(stats.data?.week)}</b></div>
      <div><span>W tym miesiącu</span><b>{fmt(stats.data?.month)}</b></div>
      {(overdue.data?.length ?? 0) > 0 && <button className="ship-overdue" onClick={() => { const d = overdue.data![0].departureDate; setSelected(d); setWeekStart(mondayOf(new Date(`${d}T00:00:00`))); setTab("plan"); }}><AlertTriangle size={15} /><span><b>{overdue.data!.length}</b> {overdue.data!.length === 1 ? "wysyłka z minionego dnia nie wyjechała" : "wysyłek z minionych dni nie wyjechało"}</span><small>kliknij, aby zobaczyć</small></button>}
    </div>

    <div className="seg pm-tabs" role="tablist">
      <button className={tab === "plan" ? "on" : ""} onClick={() => setTab("plan")}><CalendarDays size={14} />Plan wyjazdów</button>
      <button className={tab === "pula" ? "on" : ""} onClick={() => setTab("pula")}><PackageCheck size={14} />Do wysłania z zamówień</button>
      <button className={tab === "archiwum" ? "on" : ""} onClick={() => setTab("archiwum")}><Archive size={14} />Archiwum</button>
    </div>

    {tab === "plan" && <>
      <div className="ship-weeknav">
        <button className="sc-icon-btn" onClick={() => shift(-1)} aria-label="Poprzedni tydzień"><ChevronLeft size={16} /></button>
        <b>{new Date(`${from}T00:00:00`).toLocaleDateString("pl-PL", { day: "numeric", month: "long" })} – {new Date(`${to}T00:00:00`).toLocaleDateString("pl-PL", { day: "numeric", month: "long" })}</b>
        <button className="sc-icon-btn" onClick={() => shift(1)} aria-label="Następny tydzień"><ChevronRight size={16} /></button>
        <button className="link-btn" onClick={thisWeek}>bieżący tydzień</button>
      </div>
      <div className="ship-days">{(week.data?.days ?? []).map(d => <DayCard key={d.date} d={d} on={d.date === selected} today={d.date === today} past={d.date < today} onClick={() => setSelected(d.date)} />)}</div>
      {dayInfo && <DayPanel day={dayInfo} ships={dayShips} isBiuro={isBiuro} past={selected < today} onAdd={() => setAdding(true)} />}
      {week.isLoading && <div className="sc-muted"><Loader2 className="spin" size={16} /> Wczytywanie…</div>}
    </>}
    {tab === "pula" && <FbaPool />}
    {tab === "archiwum" && <ArchiveTab />}
    {adding && <AddDialog defaultDate={selected >= today ? selected : nextWorkday()} onClose={() => setAdding(false)} onCreated={d => { setSelected(d); setWeekStart(mondayOf(new Date(`${d}T00:00:00`))); setTab("plan"); }} />}
  </main>;
}

function DayCard({ d, on, today, past, onClick }: { d: Out["week"]["days"][number]; on: boolean; today: boolean; past: boolean; onClick: () => void }) {
  const fill = d.limit ? Math.min(100, (d.pallets / d.limit) * 100) : 0;
  const over = d.pallets > d.limit;
  return <button className={`ship-day ${on ? "on" : ""} ${past ? "past" : ""} ${over ? "over" : ""}`} onClick={onClick}>
    <div className="sd-head"><b>{dayLabel(d.date)}</b>{today && <span className="sd-today">dziś</span>}{d.trucks > 1 && <span className="sd-trucks"><Truck size={11} />×{d.trucks}</span>}</div>
    <div className="sd-count">{d.count ? <>{d.count} {d.count === 1 ? "wysyłka" : d.count < 5 ? "wysyłki" : "wysyłek"}</> : <span className="muted">brak wysyłek</span>}{d.problems > 0 && <span className="sd-prob"><AlertOctagon size={11} />{d.problems}</span>}</div>
    {d.count > 0 && <div className="sd-cartons">Kartony: <b>{d.packed}</b> / {d.cartons} spakowane</div>}
    <div className={`sd-bar ${over ? "over" : ""}`} title="Orientacyjne zapełnienie auta (kartony ÷ kartony na paletę)"><i style={{ width: `${fill}%` }} /></div>
    <div className="sd-pallets">≈ {fmt(d.pallets, 1)} / {d.limit} palet{d.shipped === d.count && d.count > 0 ? <span className="sd-gone"><Check size={11} />wyjechało</span> : null}</div>
  </button>;
}

function DayPanel({ day, ships, isBiuro, past, onAdd }: { day: Out["week"]["days"][number]; ships: Ship[]; isBiuro: boolean; past: boolean; onAdd: () => void }) {
  const utils = trpc.useUtils();
  const { can } = useRole();
  const requireName = useRequireName();
  const inv = () => utils.shipments.invalidate();
  const onErr = (e: { message: string }) => toast.error(e.message);
  const shipped = trpc.shipments.markShipped.useMutation({ onSuccess: () => { toast.success("Oznaczono: wyjechało"); inv(); }, onError: onErr });
  const transport = trpc.shipments.setTransport.useMutation({ onSuccess: () => { toast.success("Zapisano transport"); inv(); }, onError: onErr });
  const open = ships.filter(s => s.status !== "wyslana");
  const notPacked = open.filter(s => s.status !== "spakowana");
  const extra = (day.trucks - (new Date(`${day.date}T00:00:00`).getDay() === 1 ? 2 : 1));
  const canPack = can(["biuro", "magazyn"]);
  return <section className="sc-widget ship-panel">
    <div className="ship-panel-head">
      <div><h2>{longDay(day.date)}</h2><p className="sc-muted small">{day.trucks} {day.trucks === 1 ? "auto" : "auta"} · limit ≈ {day.limit} palet · zaplanowano ≈ {fmt(day.pallets, 1)} palet ({day.cartons} kartonów){day.pallets > day.limit ? " – może się nie zmieścić" : ""}</p></div>
      <div className="ship-panel-actions">
        {isBiuro && <span className="ship-extra">Dodatkowe auto: <button className="sc-icon-btn" disabled={extra <= 0} onClick={() => transport.mutate({ date: day.date, extra: Math.max(0, extra - 1) })} aria-label="Mniej aut">−</button><b>{extra}</b><button className="sc-icon-btn" onClick={() => transport.mutate({ date: day.date, extra: extra + 1 })} aria-label="Więcej aut">+</button></span>}
        {isBiuro && <button className="sc-chip" onClick={onAdd}><Plus size={14} />Dodaj wysyłkę na ten dzień</button>}
        {canPack && open.length > 0 && <button className="button primary small" onClick={() => {
          const who = requireName(); if (!who) return;
          if (notPacked.length && !window.confirm(`${notPacked.length} ${notPacked.length === 1 ? "wysyłka nie jest" : "wysyłki nie są"} oznaczone jako spakowane. Oznaczyć wszystko z tego dnia jako wyjechało?`)) return;
          shipped.mutate({ ids: open.map(s => s.id), who });
        }}><Truck size={14} />Auto wyjechało</button>}
      </div>
    </div>
    {past && open.length > 0 && <div className="ship-warn"><AlertTriangle size={14} />Ten dzień już minął, a te wysyłki nie są oznaczone jako wyjechane. Oznacz wyjazd albo przenieś je na inny dzień.</div>}
    {ships.length ? <div className="table-scroll"><table className="sales-table ship-table">
      <thead><tr><th>Produkt</th><th>Magazyn Amazon</th><th className="num">Kartony</th><th className="num">Sztuk</th><th>Etykiety</th><th>Status</th><th>Spakowano</th><th /></tr></thead>
      <tbody>{ships.map(s => <ShipRow key={s.id} s={s} isBiuro={isBiuro} canPack={canPack} />)}</tbody>
    </table></div> : <div className="sc-empty">Na ten dzień nie ma jeszcze wysyłek.{isBiuro ? " Kliknij „Nowa wysyłka” i wrzuć etykiety FBA i DHL." : ""}</div>}
  </section>;
}

function ShipRow({ s, isBiuro, canPack }: { s: Ship; isBiuro: boolean; canPack: boolean }) {
  const utils = trpc.useUtils();
  const requireName = useRequireName();
  const [name] = usePanelName();
  const inv = () => utils.shipments.invalidate();
  const onErr = (e: { message: string }) => toast.error(e.message);
  const [packed, setPacked] = useState<string | null>(null);
  const [menu, setMenu] = useState<"move" | "problem" | null>(null);
  const [moveTo, setMoveTo] = useState(s.departureDate);
  const [problem, setProblem] = useState("");
  const pack = trpc.shipments.setPacked.useMutation({ onSuccess: r => { toast.success(r.status === "spakowana" ? "Wysyłka spakowana" : "Zapisano spakowane kartony"); setPacked(null); inv(); }, onError: onErr });
  const update = trpc.shipments.update.useMutation({ onSuccess: () => { toast.success("Przeniesiono wysyłkę"); setMenu(null); inv(); }, onError: onErr });
  const report = trpc.shipments.reportProblem.useMutation({ onSuccess: () => { toast.success("Zgłoszono brak – biuro dostanie powiadomienie"); setMenu(null); setProblem(""); inv(); }, onError: onErr });
  const clear = trpc.shipments.clearProblem.useMutation({ onSuccess: () => { toast.success("Brak rozwiązany"); inv(); }, onError: onErr });
  const undo = trpc.shipments.undoShipped.useMutation({ onSuccess: () => { toast.success("Cofnięto wyjazd"); inv(); }, onError: onErr });
  const remove = trpc.shipments.remove.useMutation({ onSuccess: () => { toast.success("Usunięto wysyłkę"); inv(); }, onError: onErr });
  const replace = trpc.shipments.replaceLabel.useMutation({ onSuccess: () => { toast.success("Podmieniono etykietę"); inv(); }, onError: onErr });
  const savePacked = (n: number) => { const who = requireName(); if (!who) return; pack.mutate({ id: s.id, packed: n, who }); };
  const st = STATUS[s.status];
  const dhlOk = s.hasDhl && s.dhlCount === s.cartons && s.dhlRefOk !== false;
  const doReplace = async (kind: "fba" | "dhl", f: File) => replace.mutate({ id: s.id, kind, file: { name: f.name, base64: await fileToB64(f) }, who: name || null });
  return <>
    <tr className={`no-click ${s.status === "brak" ? "has-problem" : ""} ${s.status === "wyslana" ? "is-sent" : ""}`}>
      <td>{s.product ? <><b className="prod-name">{s.product.namePl}</b><small className="prod-ean">EAN {s.product.ean}</small></> : <><b className="prod-name">{s.labelName ?? "—"}</b><small className="warn-txt">nie przypisano produktu (SKU {s.sku ?? "?"})</small></>}
        <small className="prod-ean">{s.fbaId ?? "bez numeru FBA"}{s.bestBefore ? ` · MHD ${s.bestBefore}` : ""}</small>
        {s.status === "brak" && s.problemNote && <div className="problem-inline small"><AlertOctagon size={12} />Brak: {s.problemNote}{canPack && <button className="link-btn" onClick={() => clear.mutate({ id: s.id, who: name || null })}>rozwiązane</button>}</div>}
      </td>
      <td>{s.destinationCode ? <b>{s.destinationCode}</b> : null}<small className="prod-ean">{s.destination ?? "—"}</small></td>
      <td className="num strong">{s.cartons}<small className="prod-ean">{s.cartonWeightKg ? `${fmt(s.cartonWeightKg, 1)} kg/karton` : ""}</small></td>
      <td className="num">{fmt(s.totalQty)}<small className="prod-ean">{s.qtyPerCarton ? `${s.qtyPerCarton} szt./karton` : ""}</small></td>
      <td><div className="ship-labels">
        {s.hasFba ? <a className="label-btn" href={`/api/pliki/wysylka/${s.id}/fba`} target="_blank" rel="noreferrer"><FileText size={14} />FBA</a> : <span className="label-btn missing">brak FBA</span>}
        {s.hasDhl ? <a className={`label-btn ${dhlOk ? "" : "warn"}`} href={`/api/pliki/wysylka/${s.id}/dhl`} target="_blank" rel="noreferrer" title={dhlOk ? `Etykiety DHL pasują: ${s.dhlCount}/${s.cartons}` : `Sprawdź etykiety DHL: ${s.dhlCount ?? "?"} szt. na ${s.cartons} kartonów`}><FileText size={14} />DHL{dhlOk ? <Check size={12} /> : <AlertTriangle size={12} />}</a> : <span className="label-btn missing">brak DHL</span>}
        {isBiuro && s.status !== "wyslana" && <span className="label-replace">{(["fba", "dhl"] as const).map(k => <label key={k} title={`Podmień etykietę ${k.toUpperCase()}`}><Upload size={11} />{k.toUpperCase()}<input type="file" accept="application/pdf,.pdf" hidden onChange={e => { const f = e.target.files?.[0]; if (f) doReplace(k, f); e.target.value = ""; }} /></label>)}</span>}
      </div></td>
      <td><span className={`ship-status ${st.cls}`}>{st.label}</span>{s.packedBy && s.status !== "zaplanowana" && <small className="prod-ean">{s.packedBy}</small>}</td>
      <td>{s.status === "wyslana" ? <span className="muted small">{s.cartons}/{s.cartons}</span> : canPack ? <div className="ship-pack">
        <input inputMode="numeric" value={packed ?? String(s.packedCartons)} onChange={e => setPacked(e.target.value.replace(/\D/g, ""))} onBlur={() => { if (packed !== null && Number(packed) !== s.packedCartons) savePacked(Number(packed || 0)); else setPacked(null); }} onKeyDown={e => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} aria-label="Spakowane kartony" />
        <span>/ {s.cartons}</span>
        {s.packedCartons < s.cartons && <button className="sc-chip tiny" onClick={() => savePacked(s.cartons)}><Check size={12} />Wszystkie</button>}
      </div> : <span className="small">{s.packedCartons}/{s.cartons}</span>}</td>
      <td className="ship-actions">
        {s.status === "wyslana" ? (canPack && <button className="sc-icon-btn" title="Cofnij wyjazd" onClick={() => undo.mutate({ id: s.id, who: name || null })}><Undo2 size={14} /></button>) : <>
          {isBiuro && <button className="link-btn" onClick={() => setMenu(menu === "move" ? null : "move")}>przenieś</button>}
          {canPack && s.status !== "brak" && <button className="link-btn danger" onClick={() => setMenu(menu === "problem" ? null : "problem")}>brak towaru</button>}
          {isBiuro && <button className="sc-icon-btn" title="Usuń wysyłkę" onClick={() => { if (window.confirm(`Usunąć wysyłkę ${s.product?.namePl ?? s.labelName ?? ""} (${s.cartons} kart.) razem z etykietami?`)) remove.mutate({ id: s.id, who: name || null }); }}><Trash2 size={14} /></button>}
        </>}
      </td>
    </tr>
    {menu && <tr className="no-click ship-subrow"><td colSpan={8}>
      {menu === "move" ? <div className="ship-inline"><span>Przenieś na dzień:</span><input type="date" value={moveTo} onChange={e => setMoveTo(e.target.value)} /><button className="button primary small" disabled={!moveTo || moveTo === s.departureDate || update.isPending} onClick={() => { const dow = new Date(`${moveTo}T00:00:00`).getDay(); if ((dow === 0 || dow === 6) && !window.confirm("To weekend – na pewno?")) return; update.mutate({ id: s.id, departureDate: moveTo, who: name || null }); }}>Przenieś</button><button className="sc-chip" onClick={() => setMenu(null)}>Anuluj</button></div>
        : <div className="ship-inline"><span>Czego brakuje?</span><input value={problem} onChange={e => setProblem(e.target.value)} placeholder="np. brakuje 3 kartonów, uszkodzone opakowania…" autoFocus /><button className="button primary small danger" disabled={problem.trim().length < 2 || report.isPending} onClick={() => { const who = requireName(); if (who) report.mutate({ id: s.id, note: problem.trim(), who }); }}><AlertOctagon size={13} />Zgłoś brak</button><button className="sc-chip" onClick={() => setMenu(null)}>Anuluj</button></div>}
    </td></tr>}
  </>;
}

/* ---------- Nowa wysyłka: wrzucenie etykiet ---------- */
type Draft = Parsed & { productId: number | null; departureDate: string; include: boolean; manual: boolean };

function AddDialog({ defaultDate, onClose, onCreated }: { defaultDate: string; onClose: () => void; onCreated: (d: string) => void }) {
  const utils = trpc.useUtils();
  const [name] = usePanelName();
  const prods = trpc.products.list.useQuery();
  const productOptions = useMemo(() => (prods.data?.products ?? []).filter(p => p.status === "active").sort((a, b) => a.namePl.localeCompare(b.namePl, "pl")), [prods.data]);
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [unknown, setUnknown] = useState<string[]>([]);
  const [allDate, setAllDate] = useState(defaultDate);
  const [drag, setDrag] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const parse = trpc.shipments.parseLabels.useMutation({ onSuccess: r => {
    setUnknown(u => [...u, ...r.unknown]);
    setDrafts(prev => {
      const next = [...prev];
      for (const it of r.items) {
        const i = next.findIndex(x => x.fbaId && x.fbaId === it.fbaId);
        const base: Draft = { ...it, productId: it.product?.id ?? null, departureDate: allDate, include: !it.duplicate, manual: false };
        if (i >= 0) next[i] = { ...next[i], fba: it.fba ?? next[i].fba, dhl: it.dhl ?? next[i].dhl, product: next[i].product ?? it.product, productId: next[i].productId ?? it.product?.id ?? null, warnings: it.warnings.filter(w => !(w.startsWith("Brak etykiety") && ((w.includes("FBA") && next[i].fba) || (w.includes("DHL") && next[i].dhl)))) };
        else next.push(base);
      }
      return next;
    });
  }, onError: e => toast.error(e.message) });
  const create = trpc.shipments.create.useMutation({ onSuccess: (r, v) => { toast.success(r.ids.length === 1 ? "Dodano wysyłkę" : `Dodano ${r.ids.length} wysyłki`); utils.shipments.invalidate(); onCreated(v.items[0].departureDate); onClose(); }, onError: e => toast.error(e.message) });
  const addFiles = async (files: FileList | File[]) => {
    const list = Array.from(files).filter(f => /\.pdf$/i.test(f.name) || f.type === "application/pdf");
    if (!list.length) { toast.error("Wrzuć pliki PDF z etykietami"); return; }
    if (list.some(f => f.size > 30 * 1024 * 1024)) { toast.error("Któryś plik ma ponad 30 MB"); return; }
    parse.mutate({ files: await Promise.all(list.map(async f => ({ name: f.name, base64: await fileToB64(f) }))) });
  };
  const set = (i: number, patch: Partial<Draft>) => setDrafts(ds => ds.map((d, j) => j === i ? { ...d, ...patch } : d));
  const ready = drafts.filter(d => d.include && d.fba);
  const submit = () => create.mutate({ who: name || null, items: ready.map(d => ({
    fbaTmp: d.fba?.tmp ?? null, fbaName: d.fba?.name ?? null, dhlTmp: d.dhl?.tmp ?? null, dhlName: d.dhl?.name ?? null, fbaId: d.fbaId, productId: d.productId,
    sku: d.fba?.sku ?? null, labelName: d.fba?.labelName ?? null, destination: d.fba?.destination ?? d.dhl?.destination ?? null, destinationCode: d.fba?.destinationCode ?? null,
    cartons: d.fba!.cartons, qtyPerCarton: d.fba?.qtyPerCarton ?? null, weightKg: d.fba?.weightKg ?? null, bestBefore: d.fba?.bestBefore ?? null,
    dhlCount: d.dhl?.count ?? null, dhlRefOk: d.dhl ? d.dhl.refsOk : null, departureDate: d.departureDate, rememberSku: d.manual && !!d.productId,
  })) });
  const dow = new Date(`${allDate}T00:00:00`).getDay();
  return <div className="modal-backdrop" onClick={onClose}><div className="modal-card wide ship-add" onClick={e => e.stopPropagation()} role="dialog" aria-label="Nowa wysyłka">
    <header><h3><Truck size={17} />Nowa wysyłka FBA</h3><button className="sc-icon-btn" onClick={onClose} aria-label="Zamknij"><X size={16} /></button></header>
    <div className={`ship-drop ${drag ? "drag" : ""}`} onDragOver={e => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)} onDrop={e => { e.preventDefault(); setDrag(false); addFiles(e.dataTransfer.files); }} onClick={() => input.current?.click()}>
      {parse.isPending ? <><Loader2 className="spin" size={22} /><b>Czytam etykiety…</b></> : <><Upload size={22} /><b>Przeciągnij tutaj PDF-y z etykietami FBA i DHL</b><span>albo kliknij, żeby wybrać. Możesz wrzucić kilka par naraz – panel sam połączy FBA z DHL po numerze wysyłki i odczyta produkt, kartony, sztuki i magazyn Amazon.</span></>}
      <input ref={input} type="file" accept="application/pdf,.pdf" multiple hidden onChange={e => { if (e.target.files) addFiles(e.target.files); e.target.value = ""; }} />
    </div>
    {unknown.length > 0 && <div className="ship-warn"><AlertTriangle size={14} /><div>Nie rozpoznano: {unknown.join("; ")}</div></div>}
    {drafts.length > 0 && <>
      <div className="ship-alldate"><span>Dzień wyjazdu dla wszystkich:</span><input type="date" value={allDate} onChange={e => { setAllDate(e.target.value); setDrafts(ds => ds.map(d => ({ ...d, departureDate: e.target.value }))); }} />{(dow === 0 || dow === 6) && <span className="warn-txt small">to weekend</span>}</div>
      <div className="ship-drafts">{drafts.map((d, i) => <div key={i} className={`ship-draft ${d.include ? "" : "off"}`}>
        <label className="sd-inc"><input type="checkbox" checked={d.include} disabled={!d.fba} onChange={e => set(i, { include: e.target.checked })} /></label>
        <div className="sd-main">
          <div className="sd-top"><b>{d.fbaId ?? "Etykieta bez numeru"}</b>{d.fba && <span>{d.fba.cartons} kart. × {d.fba.qtyPerCarton ?? "?"} szt. = <b>{fmt(d.fba.cartons * (d.fba.qtyPerCarton ?? 0))} szt.</b></span>}{(d.fba?.destinationCode || d.fba?.destination) && <span className="muted">→ {[d.fba?.destinationCode, d.fba?.destination].filter(Boolean).join(" · ")}</span>}</div>
          <div className="sd-files"><span className={d.fba ? "ok" : "miss"}>{d.fba ? <CheckCircle2 size={13} /> : <X size={13} />}FBA {d.fba ? `(${d.fba.name})` : "– brak"}</span><span className={d.dhl ? (d.dhl.count === d.fba?.cartons ? "ok" : "warn") : "miss"}>{d.dhl ? <CheckCircle2 size={13} /> : <X size={13} />}DHL {d.dhl ? `${d.dhl.count} etykiet (${d.dhl.name})` : "– brak"}</span></div>
          <div className="sd-prod"><span>Produkt:</span><select value={d.productId ?? ""} onChange={e => set(i, { productId: e.target.value ? Number(e.target.value) : null, manual: true })}><option value="">— wybierz produkt —</option>{productOptions.map(p => <option key={p.id} value={p.id}>{p.namePl} · {p.ean}</option>)}</select>{d.fba?.labelName && <small className="muted">na etykiecie: {d.fba.labelName} · SKU {d.fba.sku}</small>}</div>
          {d.manual && d.productId && <small className="sd-remember">Panel zapamięta SKU {d.fba?.sku} dla tego produktu – następnym razem dopasuje go sam.</small>}
          {d.warnings.length > 0 && <ul className="sd-warn">{d.warnings.map((w, k) => <li key={k}><AlertTriangle size={12} />{w}</li>)}</ul>}
        </div>
        <div className="sd-date"><span>Wyjazd</span><input type="date" value={d.departureDate} onChange={e => set(i, { departureDate: e.target.value })} /></div>
      </div>)}</div>
    </>}
    <div className="pc-actions"><span className="pf-optional">{ready.length ? `Do dodania: ${ready.length} · ${ready.reduce((a, d) => a + (d.fba?.cartons ?? 0), 0)} kartonów` : "Wrzuć etykiety, żeby zobaczyć podgląd."}</span><button className="sc-chip" onClick={onClose}>Anuluj</button><button className="button primary small" disabled={!ready.length || create.isPending} onClick={submit}><Plus size={14} />Dodaj {ready.length > 1 ? `${ready.length} wysyłki` : "wysyłkę"}</button></div>
  </div></div>;
}

function FbaPool() {
  const q = trpc.shipments.fbaPool.useQuery();
  return <section className="sc-widget sales-table-wrap">
    <p className="sc-muted small widget-sub">Część FBA z zamówień wysłanych na produkcję: ile zamówiono na FBA, ile już zrobiono i ile jest w wysyłkach dodanych od wysłania zamówienia. Pomaga nie zapomnieć o niczym przy robieniu etykiet.</p>
    {q.isLoading ? <div className="sc-muted"><Loader2 className="spin" size={16} /> Wczytywanie…</div> : <div className="table-scroll"><table className="sales-table">
      <thead><tr><th>Produkt</th><th className="num">Na FBA w zamówieniach</th><th className="num">Zrobione</th><th className="num">W wysyłkach</th><th className="num">Zostało do wysłania</th><th>Zamówienia</th></tr></thead>
      <tbody>{(q.data ?? []).map(r => <tr key={r.productId} className="no-click"><td><b className="prod-name">{r.namePl}</b><small className="prod-ean">EAN {r.ean}</small></td><td className="num">{fmt(r.ordered)}</td><td className="num">{fmt(r.produced)}</td><td className="num">{fmt(r.inShipments)}</td><td className="num strong">{r.toShip ? fmt(r.toShip) : <span className="decision ok">wszystko</span>}</td><td className="small-cell">{r.orders.join(", ")}</td></tr>)}</tbody>
    </table>{!q.data?.length && <div className="sc-empty">Brak części FBA w otwartych zamówieniach.</div>}</div>}
  </section>;
}

function ArchiveTab() {
  const [text, setText] = useState("");
  const q = trpc.shipments.archive.useQuery({ q: text });
  return <>
    <div className="sales-filters"><div className="sales-search"><Search size={15} /><input value={text} onChange={e => setText(e.target.value)} placeholder="Szukaj: produkt, EAN, numer FBA, magazyn…" /></div></div>
    <section className="sc-widget sales-table-wrap">{q.isLoading ? <div className="sc-muted"><Loader2 className="spin" size={16} /> Wczytywanie…</div> : <div className="table-scroll"><table className="sales-table">
      <thead><tr><th>Wyjazd</th><th>Produkt</th><th>Numer FBA</th><th>Magazyn</th><th className="num">Kartony</th><th className="num">Sztuk</th><th>Spakował(a)</th><th>Etykiety</th></tr></thead>
      <tbody>{(q.data ?? []).map(s => <tr key={s.id} className="no-click"><td>{dayLabel(s.departureDate)}</td><td><b className="prod-name">{s.product?.namePl ?? s.labelName}</b><small className="prod-ean">{s.product ? `EAN ${s.product.ean}` : ""}</small></td><td className="mono small">{s.fbaId}</td><td>{s.destinationCode ?? ""}<small className="prod-ean">{s.destination}</small></td><td className="num">{s.cartons}</td><td className="num">{fmt(s.totalQty)}</td><td className="small-cell">{s.packedBy ?? "—"}</td><td><div className="ship-labels">{s.hasFba && <a className="label-btn" href={`/api/pliki/wysylka/${s.id}/fba`} target="_blank" rel="noreferrer"><FileText size={13} />FBA</a>}{s.hasDhl && <a className="label-btn" href={`/api/pliki/wysylka/${s.id}/dhl`} target="_blank" rel="noreferrer"><FileText size={13} />DHL</a>}</div></td></tr>)}</tbody>
    </table>{!q.data?.length && <div className="sc-empty">Brak wysłanych wysyłek.</div>}</div>}</section>
  </>;
}
