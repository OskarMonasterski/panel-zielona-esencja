/** Wspólne elementy zakupowe: stan i dostępność surowca, „Nie zamawiamy”, notatka, lista surowców. Używane w Sprzedaży i Menedżerze produktów. */
import { useEffect, useMemo, useState } from "react";
import { Link } from "wouter";
import { readSheet } from "read-excel-file/browser";
import { toast } from "sonner";
import type { inferRouterOutputs } from "@trpc/server";
import type { AppRouter } from "../../../server/routers";
import { trpc } from "@/lib/trpc";
import { useRole } from "@/hooks/useRole";
import {
  AlarmClock,
  AlertCircle,
  Archive,
  ArchiveRestore,
  Ban,
  CalendarClock,
  Settings2,
  Trash2,
  Truck,
  ChevronDown,
  ChevronUp,
  Download,
  FlaskConical,
  History,
  Loader2,
  Lock,
  Merge,
  Package,
  Pencil,
  Play,
  Plus,
  Save,
  Search,
  StickyNote,
  Upload,
  X,
} from "lucide-react";

export type Out = inferRouterOutputs<AppRouter>["products"];
export type Product = Out["list"]["products"][number];
export type Raw = Out["list"]["rawMaterials"][number];
export type SupplyStatus = Out["list"]["supplyStatuses"][number];
type Tone = SupplyStatus["tone"];
const TONES: Array<[Tone, string]> = [
  ["red", "Czerwony"],
  ["orange", "Pomarańczowy"],
  ["blue", "Niebieski"],
  ["green", "Zielony"],
  ["gray", "Szary"],
];
const etaTxt = (eta: string | null | undefined) =>
  eta
    ? new Date(`${eta}T00:00:00`).toLocaleDateString("pl-PL", { day: "2-digit", month: "2-digit" })
    : "";
export const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
export const nameOf = (p: { namePl: string; ean: string }) =>
  p.namePl.trim() || (p.ean ? `(bez nazwy) ${p.ean}` : "(bez nazwy)");

export const fmt = (n: number | null | undefined, d = 0) =>
  n == null ? "—" : n.toLocaleString("pl-PL", { maximumFractionDigits: d });
const weightTxt = (g: number | null) =>
  g == null ? "—" : g >= 1000 ? `${fmt(g / 1000, 2)} kg` : `${fmt(g, 2)} g`;
const pctTxt = (v: number | null) =>
  v == null
    ? "—"
    : `${v > 0 ? "+" : ""}${v.toLocaleString("pl-PL", { maximumFractionDigits: 0 })}%`;
const pctCls = (v: number | null) =>
  v == null ? "flat" : v >= 5 ? "up" : v <= -5 ? "down" : "flat";
const monthChanges = (vals: number[]) =>
  vals.map((v, i) =>
    i === 0 || !vals[i - 1] ? null : Math.round(((v - vals[i - 1]) / vals[i - 1]) * 1000) / 10
  );
export const parseKg = (s: string) => {
  const t = s.trim().replace(/\s/g, "").replace(",", ".");
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) && n >= 0 ? n : NaN;
};
export const normName = (s: string) =>
  s
    .toLocaleLowerCase("pl-PL")
    .replace(/[^a-ząćęłńóśźż0-9]+/g, " ")
    .trim();

/* ---------- Edycja stanu surowca w miejscu ---------- */
export function StockEdit({
  raw,
  compact,
}: {
  raw: { id: number; name: string; stockKg: number | null };
  compact?: boolean;
}) {
  const utils = trpc.useUtils();
  const [val, setVal] = useState<string | null>(null);
  const update = trpc.products.updateRaw.useMutation({
    onSuccess: () => {
      toast.success(`Zapisano stan: ${raw.name}`);
      setVal(null);
      utils.products.invalidate();
    },
    onError: e => toast.error(e.message),
  });
  const save = () => {
    if (val === null) return;
    const n = parseKg(val);
    if (Number.isNaN(n)) {
      toast.error("Podaj liczbę kilogramów");
      return;
    }
    if (n === raw.stockKg) {
      setVal(null);
      return;
    }
    update.mutate({
      id: raw.id,
      stockKg: n,
      who: (() => {
        try {
          return localStorage.getItem("panelName") || null;
        } catch {
          return null;
        }
      })(),
    });
  };
  return (
    <input
      className={`stock-input ${val !== null ? "dirty" : ""} ${compact ? "" : "wide"}`}
      inputMode="decimal"
      value={val ?? (raw.stockKg == null ? "" : String(raw.stockKg).replace(".", ","))}
      placeholder="wpisz kg"
      onChange={e => setVal(e.target.value)}
      onBlur={save}
      onKeyDown={e => {
        if (e.key === "Enter") (e.target as HTMLInputElement).blur();
        if (e.key === "Escape") {
          e.stopPropagation();
          setVal(null);
        }
      }}
      onClick={e => e.stopPropagation()}
      aria-label={`Stan surowca ${raw.name} w kg`}
    />
  );
}

/* ---------- Dostępność surowca (zakupy) ---------- */
export function SupplyBadge({
  raw,
  statuses,
  compact,
}: {
  raw: { supplyStatus: string | null; supplyNote: string | null; supplyEta: string | null };
  statuses: SupplyStatus[];
  compact?: boolean;
}) {
  if (!raw.supplyStatus) return null;
  const st = statuses.find(x => x.id === raw.supplyStatus) ?? {
    id: raw.supplyStatus,
    label: raw.supplyStatus,
    tone: "gray" as Tone,
  };
  return (
    <span
      className={`supply-badge tone-${st.tone}`}
      title={[
        st.label,
        raw.supplyEta ? `dostawa ok. ${etaTxt(raw.supplyEta)}` : "",
        raw.supplyNote ?? "",
      ]
        .filter(Boolean)
        .join(" · ")}
    >
      <Truck size={11} />
      {st.label}
      {raw.supplyEta && <> · {etaTxt(raw.supplyEta)}</>}
      {!compact && raw.supplyNote && <em> – {raw.supplyNote}</em>}
    </span>
  );
}

export function SupplyEditor({
  raw,
  statuses,
  onDone,
}: {
  raw: {
    id: number;
    name: string;
    supplyStatus: string | null;
    supplyNote: string | null;
    supplyEta: string | null;
  };
  statuses: SupplyStatus[];
  onDone: () => void;
}) {
  const utils = trpc.useUtils();
  const [status, setStatusVal] = useState<string | null>(raw.supplyStatus);
  const [note, setNote] = useState(raw.supplyNote ?? "");
  const [eta, setEta] = useState(raw.supplyEta ?? "");
  const m = trpc.products.setSupply.useMutation({
    onSuccess: () => {
      toast.success(`Zapisano dostępność: ${raw.name}`);
      utils.products.invalidate();
      onDone();
    },
    onError: e => toast.error(e.message),
  });
  return (
    <div className="supply-editor" onClick={e => e.stopPropagation()}>
      <div className="supply-options">
        <button className={`supply-opt ${!status ? "on" : ""}`} onClick={() => setStatusVal(null)}>
          Bez uwag
        </button>
        {statuses.map(st => (
          <button
            key={st.id}
            className={`supply-opt tone-${st.tone} ${status === st.id ? "on" : ""}`}
            onClick={() => setStatusVal(st.id)}
          >
            {st.label}
          </button>
        ))}
      </div>
      {status && (
        <div className="supply-fields">
          <input
            value={note}
            onChange={e => setNote(e.target.value)}
            placeholder="Komentarz, np. dostawca czeka na zbiory, cena +20%"
          />
          <label>
            <CalendarClock size={13} />
            Dostawa ok.
            <input type="date" value={eta} onChange={e => setEta(e.target.value)} />
          </label>
        </div>
      )}
      <div className="pc-actions">
        <button className="sc-chip" onClick={onDone}>
          Anuluj
        </button>
        <button
          className="button primary small"
          disabled={m.isPending}
          onClick={() =>
            m.mutate({ id: raw.id, status, note: note.trim() || null, eta: eta || null })
          }
        >
          <Save size={13} />
          Zapisz
        </button>
      </div>
    </div>
  );
}

export function SupplyStatusesDialog({
  statuses,
  onClose,
}: {
  statuses: SupplyStatus[];
  onClose: () => void;
}) {
  const utils = trpc.useUtils();
  const [list, setList] = useState<Array<{ id?: string; label: string; tone: Tone }>>(
    statuses.map(s => ({ ...s }))
  );
  const m = trpc.products.saveSupplyStatuses.useMutation({
    onSuccess: () => {
      toast.success("Zapisano statusy");
      utils.products.invalidate();
      onClose();
    },
    onError: e => toast.error(e.message),
  });
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-card wide"
        onClick={e => e.stopPropagation()}
        role="dialog"
        aria-label="Statusy dostępności"
      >
        <header>
          <h3>Statusy dostępności surowca</h3>
          <button className="sc-icon-btn" onClick={onClose} aria-label="Zamknij okno">
            <X size={16} />
          </button>
        </header>
        <p className="sc-muted small">
          Własna lista statusów, które zakupy ustawiają przy surowcu. Kolor pomaga szybko odróżnić
          „brak” od „w drodze”.
        </p>
        <div className="status-list">
          {list.map((st, i) => (
            <div key={i} className="status-row">
              <span className={`supply-badge tone-${st.tone}`}>
                <Truck size={11} />
                {st.label || "…"}
              </span>
              <input
                value={st.label}
                onChange={e =>
                  setList(l => l.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))
                }
                placeholder="Nazwa statusu"
              />
              <select
                value={st.tone}
                onChange={e =>
                  setList(l =>
                    l.map((x, j) => (j === i ? { ...x, tone: e.target.value as Tone } : x))
                  )
                }
              >
                {TONES.map(([t, l]) => (
                  <option key={t} value={t}>
                    {l}
                  </option>
                ))}
              </select>
              <button
                className="sc-icon-btn"
                onClick={() => setList(l => l.filter((_, j) => j !== i))}
                aria-label="Usuń status"
              >
                <Trash2 size={14} />
              </button>
            </div>
          ))}
        </div>
        <button
          className="sc-chip"
          onClick={() => setList(l => [...l, { label: "", tone: "orange" }])}
        >
          <Plus size={14} />
          Dodaj status
        </button>
        <div className="pc-actions">
          <button className="sc-chip" onClick={onClose}>
            Anuluj
          </button>
          <button
            className="button primary small"
            disabled={m.isPending || list.some(x => !x.label.trim())}
            onClick={() => m.mutate(list.map(x => ({ ...x, label: x.label.trim() })))}
          >
            <Save size={13} />
            Zapisz
          </button>
        </div>
      </div>
    </div>
  );
}

/* ---------- Wstrzymanie zamawiania ---------- */
const isoPlus = (days: number, months = 0) => {
  const d = new Date();
  d.setMonth(d.getMonth() + months);
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const REMIND_OPTIONS: Array<[string, () => string | null]> = [
  ["Bez przypomnienia", () => null],
  ["Za tydzień", () => isoPlus(7)],
  ["Za 2 tygodnie", () => isoPlus(14)],
  ["Za miesiąc", () => isoPlus(0, 1)],
  ["Za 3 miesiące", () => isoPlus(0, 3)],
  ["Za pół roku", () => isoPlus(0, 6)],
];
const plDate = (iso: string) => new Date(`${iso}T00:00:00`).toLocaleDateString("pl-PL");

/** Wybór „kiedy sprawdzić ponownie” – szybkie terminy albo własna data. */
function RemindPicker({
  value,
  onChange,
}: {
  value: string | null;
  onChange: (v: string | null) => void;
}) {
  return (
    <div className="block-suggest remind-picker">
      {REMIND_OPTIONS.map(([l, f]) => {
        const v = f();
        return (
          <button
            key={l}
            className={`sc-chip ${value === v ? "on" : ""}`}
            onClick={() => onChange(v)}
          >
            {l}
          </button>
        );
      })}
      <input
        type="date"
        value={value ?? ""}
        onChange={e => onChange(e.target.value || null)}
        aria-label="Własna data przypomnienia"
      />
    </div>
  );
}

/** „Nie zamawiamy” + przypomnienie w jednym miejscu. */
export function OrderBlock({
  p,
  editable,
  reasons,
}: {
  p: { id: number; orderBlocked: boolean; orderBlockReason: string | null };
  editable: boolean;
  reasons: string[];
}) {
  const utils = trpc.useUtils();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [remember, setRemember] = useState(true);
  const [remindAt, setRemindAt] = useState<string | null>(null);
  const [changeDate, setChangeDate] = useState(false);
  const who = (() => {
    try {
      return localStorage.getItem("panelName") || null;
    } catch {
      return null;
    }
  })();
  const remQ = trpc.reminders.forProduct.useQuery({ productId: p.id }, { enabled: p.orderBlocked });
  const next = (remQ.data ?? []).find(r => !r.doneAt);
  const saveReasons = trpc.products.saveBlockReasons.useMutation({
    onSuccess: () => utils.products.list.invalidate(),
    onError: e => toast.error(e.message),
  });
  const m = trpc.products.setOrderBlock.useMutation({
    onSuccess: (_r, v) => {
      toast.success(
        !v.blocked
          ? "Wznowiono zamawianie"
          : v.remindAt
            ? `Nie zamawiamy – przypomnę ${plDate(v.remindAt)}`
            : v.remindAt === null && changeDate
              ? "Usunięto przypomnienie"
              : "Wstrzymano zamawianie",
        v.blocked && v.remindAt
          ? {
              description:
                "Tego dnia przyjdzie powiadomienie w dzwonku, dymek Windows i wiadomość na Slacku.",
            }
          : undefined
      );
      setOpen(false);
      setReason("");
      setRemindAt(null);
      setChangeDate(false);
      utils.products.invalidate();
      utils.reminders.invalidate();
    },
    onError: e => toast.error(e.message),
  });
  const isNew = reason.trim() && !reasons.includes(reason.trim());
  const submit = () => {
    const r = reason.trim();
    if (!r) return;
    if (isNew && remember) saveReasons.mutate([...reasons, r]);
    m.mutate({ id: p.id, blocked: true, reason: r, remindAt, who });
  };
  if (p.orderBlocked)
    return (
      <div className="block-banner">
        <Ban size={16} />
        <div>
          <b>Nie zamawiamy</b>
          {p.orderBlockReason && <span>{p.orderBlockReason}</span>}
          <span className="block-remind">
            <AlarmClock size={12} />
            {next ? (
              <>
                Sprawdzić ponownie: <b>{plDate(next.dueDate)}</b>
              </>
            ) : (
              "Bez przypomnienia"
            )}
            {editable && !changeDate && (
              <button
                className="link-btn"
                onClick={() => {
                  setChangeDate(true);
                  setRemindAt(next?.dueDate ?? null);
                }}
              >
                {next ? "zmień" : "ustaw przypomnienie"}
              </button>
            )}
          </span>
          {changeDate && (
            <div className="block-remind-edit">
              <RemindPicker value={remindAt} onChange={setRemindAt} />
              <div className="pc-actions">
                <button className="sc-chip" onClick={() => setChangeDate(false)}>
                  Anuluj
                </button>
                <button
                  className="button primary small"
                  disabled={m.isPending}
                  onClick={() => m.mutate({ id: p.id, blocked: true, remindAt, who })}
                >
                  Zapisz
                </button>
              </div>
            </div>
          )}
        </div>
        {editable && !changeDate && (
          <button className="sc-chip" onClick={() => m.mutate({ id: p.id, blocked: false, who })}>
            <Play size={13} />
            Wznów
          </button>
        )}
      </div>
    );
  if (!editable) return null;
  if (!open)
    return (
      <button className="block-link" onClick={() => setOpen(true)}>
        <Ban size={13} />
        Wstrzymaj zamawianie…
      </button>
    );
  return (
    <div className="block-form">
      <b>Dlaczego nie zamawiamy?</b>
      {reasons.length > 0 ? (
        <div className="block-suggest">
          {reasons.map(r => (
            <span key={r} className={`reason-chip ${reason === r ? "on" : ""}`}>
              <button onClick={() => setReason(r)}>{r}</button>
              <button
                className="x"
                onClick={() => saveReasons.mutate(reasons.filter(x => x !== r))}
                aria-label={`Usuń powód ${r}`}
                title="Usuń z listy"
              >
                <X size={11} />
              </button>
            </span>
          ))}
        </div>
      ) : (
        <p className="sc-muted small block-empty">
          Nie macie jeszcze zapisanych powodów – wpisz pierwszy, zapisze się na liście do ponownego
          użycia.
        </p>
      )}
      <input
        value={reason}
        onChange={e => setReason(e.target.value)}
        placeholder="Wpisz powód, np. brak papierów na import"
        autoFocus
        onKeyDown={e => {
          if (e.key === "Enter") submit();
        }}
      />
      {isNew && (
        <label className="block-remember">
          <input type="checkbox" checked={remember} onChange={e => setRemember(e.target.checked)} />
          Dodaj „{reason.trim()}” do listy powodów
        </label>
      )}
      <b className="block-q2">
        <AlarmClock size={13} />
        Kiedy sprawdzić ponownie?
      </b>
      <RemindPicker value={remindAt} onChange={setRemindAt} />
      <div className="pc-actions">
        <span className="pf-optional">
          {remindAt
            ? `Przypomnienie: ${plDate(remindAt)} – w dzwonku, dymek Windows i Slack.`
            : "Bez przypomnienia."}
        </span>
        <button className="sc-chip" onClick={() => setOpen(false)}>
          Anuluj
        </button>
        <button
          className="button primary small"
          disabled={!reason.trim() || m.isPending}
          onClick={submit}
        >
          <Ban size={13} />
          Wstrzymaj
        </button>
      </div>
    </div>
  );
}

/* ---------- Notatka ---------- */
export function NoteBox({
  p,
  editable,
}: {
  p: { id: number; notes: string | null };
  editable: boolean;
}) {
  const utils = trpc.useUtils();
  const [val, setVal] = useState<string | null>(null);
  const m = trpc.products.update.useMutation({
    onSuccess: () => {
      toast.success("Zapisano notatkę");
      setVal(null);
      utils.products.invalidate();
    },
    onError: e => toast.error(e.message),
  });
  if (val === null)
    return (
      <div className="note-box">
        <div className="note-head">
          <StickyNote size={14} />
          <strong>Notatka</strong>
          {editable && (
            <button className="note-edit" onClick={() => setVal(p.notes ?? "")}>
              {p.notes ? "Edytuj" : "+ Dodaj notatkę"}
            </button>
          )}
        </div>
        {p.notes ? <p>{p.notes}</p> : <p className="muted">Brak notatki.</p>}
      </div>
    );
  return (
    <div className="note-box editing">
      <div className="note-head">
        <StickyNote size={14} />
        <strong>Notatka</strong>
      </div>
      <textarea
        rows={3}
        value={val}
        onChange={e => setVal(e.target.value)}
        autoFocus
        placeholder="np. nie zamawiać przed sezonem, zmiana dostawcy od stycznia…"
      />
      <div className="pc-actions">
        <button className="sc-chip" onClick={() => setVal(null)}>
          Anuluj
        </button>
        <button
          className="button primary small"
          disabled={m.isPending}
          onClick={() => m.mutate({ id: p.id, notes: val.trim() || null })}
        >
          <Save size={13} />
          Zapisz
        </button>
      </div>
    </div>
  );
}

/* ---------- Surowce i zakupy (w Sprzedaży) ---------- */
type RawFilter = "all" | "noStock" | "supply" | "production";
/** Widok zakupowy: stany, sprzedaż, na ile starczy, dostępność, braki z produkcji. Stan kg wpisują zakupy, produkcja i biuro; dostępność – zakupy i biuro. */
export function RawMaterialsTab({
  raws,
  products,
  statuses,
  initialQ = "",
  initialFilter = "",
}: {
  raws: Raw[];
  products: Product[];
  statuses: SupplyStatus[];
  initialQ?: string;
  initialFilter?: string;
}) {
  const { can } = useRole();
  const [q, setQ] = useState(initialQ);
  const [filter, setFilter] = useState<RawFilter>(
    initialFilter === "produkcja" ? "production" : "all"
  );
  const [editSupply, setEditSupply] = useState<number | null>(null);
  const [statusesOpen, setStatusesOpen] = useState(false);
  const [subiekt, setSubiekt] = useState(false);
  const canStock = can(["biuro", "zakupy", "produkcja"]);
  const canSupply = can(["biuro", "zakupy"]);
  const byRaw = useMemo(() => {
    const m = new Map<number, Product[]>();
    for (const p of products)
      if (p.rawMaterialId && p.status === "active")
        m.set(p.rawMaterialId, [...(m.get(p.rawMaterialId) ?? []), p]);
    return m;
  }, [products]);
  const used = raws.filter(r => r.productCount > 0);
  const cnt = {
    noStock: used.filter(r => r.stockKg == null).length,
    supply: raws.filter(r => r.supplyStatus).length,
    production: raws.filter(r => r.productionProblems.length).length,
  };
  /** Sprzedaż z 30 dni wszystkich produktów z danego surowca – w sztukach i w przeliczeniu na kg (żeby zakupy wiedziały, ile schodzi). */
  const salesOf = (r: Raw) => {
    const ps = byRaw.get(r.id) ?? [];
    let szt = 0,
      kg = 0,
      known = false;
    for (const p of ps) {
      if (p.salesFba30 == null) continue;
      known = true;
      const n = p.salesFba30 + (p.salesFbm30 ?? 0);
      szt += n;
      kg += (n * (p.unitWeightG ?? 0)) / 1000;
    }
    return known ? { szt, kg } : null;
  };
  const t = q.trim().toLocaleLowerCase("pl-PL");
  const list = used
    .concat(
      raws.filter(r => r.productCount === 0 && (r.supplyStatus || r.productionProblems.length))
    )
    .filter(
      r =>
        (filter === "all" ||
          (filter === "noStock"
            ? r.stockKg == null
            : filter === "supply"
              ? !!r.supplyStatus
              : r.productionProblems.length > 0)) &&
        (!t ||
          `${r.name} ${(byRaw.get(r.id) ?? []).map(p => `${p.namePl} ${p.ean}`).join(" ")}`
            .toLocaleLowerCase("pl-PL")
            .includes(t))
    )
    .sort(
      (a, b) =>
        b.productionProblems.length - a.productionProblems.length ||
        (salesOf(b)?.kg ?? -1) - (salesOf(a)?.kg ?? -1)
    );

  return (
    <>
      <div className="raw-kpis">
        <button
          className={`raw-kpi bad ${filter === "production" ? "on" : ""}`}
          onClick={() => setFilter(f => (f === "production" ? "all" : "production"))}
        >
          <b>{cnt.production}</b>
          <span>brak zgłoszony przez produkcję</span>
        </button>
        <button
          className={`raw-kpi ${filter === "noStock" ? "on" : ""}`}
          onClick={() => setFilter(f => (f === "noStock" ? "all" : "noStock"))}
        >
          <b>{cnt.noStock}</b>
          <span>bez wpisanego stanu</span>
        </button>
        <button
          className={`raw-kpi warn ${filter === "supply" ? "on" : ""}`}
          onClick={() => setFilter(f => (f === "supply" ? "all" : "supply"))}
        >
          <b>{cnt.supply}</b>
          <span>z uwagami zakupów (brak, dostawa, problem)</span>
        </button>
      </div>
      <div className="sales-filters">
        <div className="sales-search">
          <Search size={15} />
          <input
            value={q}
            onChange={e => setQ(e.target.value)}
            placeholder="Szukaj surowca lub produktu…"
          />
          {q && (
            <button onClick={() => setQ("")} aria-label="Wyczyść">
              <X size={13} />
            </button>
          )}
        </div>
        <div className="seg" role="group" aria-label="Filtr">
          {(
            [
              ["all", "Wszystkie"],
              ["production", "Zgłoszone przez produkcję"],
              ["noStock", "Bez stanu"],
              ["supply", "Uwagi zakupów"],
            ] as const
          ).map(([k, l]) => (
            <button key={k} className={filter === k ? "on" : ""} onClick={() => setFilter(k)}>
              {l}
            </button>
          ))}
        </div>
        {canStock && (
          <button className="button primary small" onClick={() => setSubiekt(true)}>
            <Upload size={14} />
            Wczytaj stany z Subiekta
          </button>
        )}
        {canSupply && (
          <button className="sc-chip" onClick={() => setStatusesOpen(true)}>
            <Settings2 size={14} />
            Statusy dostępności
          </button>
        )}
        {!canStock && (
          <span className="role-note">
            <Lock size={13} />
            Stany wpisują: zakupy, produkcja i biuro
          </span>
        )}
      </div>
      <section className="sc-widget sales-table-wrap">
        <div className="table-scroll sticky-head">
          <table className="sales-table raw-table m-cards">
            <thead>
              <tr>
                <th>Surowiec</th>
                <th className="num">Stan (kg)</th>
                <th className="num">
                  Sprzedaż 30 dni<small className="th-sub">produkty z surowca</small>
                </th>
                <th>Wystarczy na (szt.)</th>
                <th>Dostępność (zakupy)</th>
                <th>Stan wpisany</th>
              </tr>
            </thead>
            <tbody>
              {list.map(r => {
                const ps = byRaw.get(r.id) ?? [];
                return (
                  <tr key={r.id} className="no-click">
                    <td>
                      <span className="raw-name">{r.name}</span>
                      {r.productionProblems.length > 0 && (
                        <div className="prod-problem-box">
                          {r.productionProblems.map((pp, i) => (
                            <div key={i}>
                              <AlertCircle size={12} />
                              <span>
                                <b>Brak zgłoszony przez produkcję:</b> {pp.reason}
                                {pp.qty ? ` – nie da się zrobić ${fmt(pp.qty)} szt.` : ""}
                                <small>
                                  {pp.productName} · {pp.orderTitle}
                                  {pp.by ? ` · ${pp.by}` : ""}
                                  {pp.at ? ` · ${new Date(pp.at).toLocaleDateString("pl-PL")}` : ""}
                                </small>
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </td>
                    <td className="num">
                      {canStock ? (
                        <StockEdit raw={r} compact />
                      ) : r.stockKg == null ? (
                        <span className="muted">nie wpisano</span>
                      ) : (
                        fmt(r.stockKg, 1)
                      )}
                    </td>
                    <td className="num">
                      {(() => {
                        const so = salesOf(r);
                        return so ? (
                          <>
                            <b>{fmt(so.szt)} szt.</b>
                            <small className="prod-ean">≈ {fmt(so.kg, 0)} kg surowca</small>
                          </>
                        ) : (
                          <span className="muted">—</span>
                        );
                      })()}
                    </td>
                    <td>
                      <div className="raw-products">
                        {ps.length ? (
                          ps.map(p => (
                            <span
                              key={p.id}
                              className={`raw-prod ${p.orderBlocked ? "blocked" : ""}`}
                              title={[
                                p.nameDe ? `DE: ${p.nameDe}` : "",
                                p.ean ? `EAN ${p.ean}` : "",
                                p.orderBlocked ? `Nie zamawiamy: ${p.orderBlockReason ?? ""}` : "",
                              ]
                                .filter(Boolean)
                                .join("\n")}
                            >
                              {nameOf(p)}
                              <b>
                                {p.unitsFromRaw == null
                                  ? r.stockKg == null
                                    ? ""
                                    : " · brak wagi"
                                  : ` · ${fmt(p.unitsFromRaw)} szt.`}
                              </b>
                            </span>
                          ))
                        ) : (
                          <span className="muted">brak aktywnych produktów</span>
                        )}
                      </div>
                    </td>
                    <td className="supply-cell">
                      {editSupply === r.id ? (
                        <SupplyEditor
                          raw={r}
                          statuses={statuses}
                          onDone={() => setEditSupply(null)}
                        />
                      ) : (
                        <>
                          {r.supplyStatus ? (
                            <SupplyBadge raw={r} statuses={statuses} />
                          ) : (
                            <span className="muted">bez uwag</span>
                          )}
                          {canSupply && (
                            <button className="note-edit" onClick={() => setEditSupply(r.id)}>
                              {r.supplyStatus ? "Zmień" : "Zgłoś"}
                            </button>
                          )}
                          {r.supplyStatus && r.supplyUpdatedAt && (
                            <small className="supply-meta">
                              {new Date(r.supplyUpdatedAt).toLocaleDateString("pl-PL")}
                              {r.supplyUpdatedBy ? ` · ${r.supplyUpdatedBy}` : ""}
                            </small>
                          )}
                        </>
                      )}
                    </td>
                    <td className="muted small-cell">
                      {r.stockUpdatedAt
                        ? `${new Date(r.stockUpdatedAt).toLocaleDateString("pl-PL")}${r.stockUpdatedBy ? ` · ${r.stockUpdatedBy}` : ""}`
                        : "—"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {!list.length && <div className="sc-empty">Brak surowców dla wybranych filtrów.</div>}
        </div>
      </section>
      <p className="raw-foot">
        „Wystarczy na” = stan surowca ÷ waga sztuki. Stan wpisujecie wtedy, gdy zamawiacie dany
        produkt – nie trzeba go aktualizować codziennie. Nowe surowce, zmiana nazw i łączenie
        duplikatów – w Menedżerze produktów → Surowce.
      </p>
      {statusesOpen && (
        <SupplyStatusesDialog statuses={statuses} onClose={() => setStatusesOpen(false)} />
      )}
      {subiekt && <SubiektImport raws={raws} onClose={() => setSubiekt(false)} />}
    </>
  );
}

/* ---------- Import stanów z Subiekta GT ---------- */
const numPl = (v: unknown): number | null => {
  if (typeof v === "number") return v;
  const t = String(v ?? "")
    .replace(/\s|\u00a0/g, "")
    .replace(",", ".");
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
};
/** Wiersze z Subiekta: z pliku Excel albo wklejone (Ctrl+C z listy). Szuka kolumn „Nazwa” i „Stan”. */
function rowsFromTable(table: unknown[][]): Array<{ name: string; stock: number | null }> {
  const norm = (v: unknown) =>
    String(v ?? "")
      .trim()
      .toLocaleLowerCase("pl-PL");
  const hi = table.findIndex(
    r => r.some(c => norm(c) === "nazwa") && r.some(c => norm(c) === "stan")
  );
  const head = hi >= 0 ? table[hi] : null;
  const ni = head ? head.findIndex(c => norm(c) === "nazwa") : 0;
  const si = head ? head.findIndex(c => norm(c) === "stan") : 1;
  const out: Array<{ name: string; stock: number | null }> = [];
  for (const r of table.slice(hi + 1)) {
    const name = String(r[ni] ?? "").trim();
    if (!name) continue;
    out.push({ name, stock: numPl(r[si]) });
  }
  return out;
}
type Preview = Out["subiektPreview"][number] & { rawId: number | null };
function SubiektImport({ raws, onClose }: { raws: Raw[]; onClose: () => void }) {
  const utils = trpc.useUtils();
  const [paste, setPaste] = useState("");
  const [rows, setRows] = useState<Preview[] | null>(null);
  const [view, setView] = useState<"match" | "check" | "none" | "nz">("match");
  const who = (() => {
    try {
      return localStorage.getItem("panelName") || null;
    } catch {
      return null;
    }
  })();
  const preview = trpc.products.subiektPreview.useMutation({
    onSuccess: r => {
      setRows(r.map(x => ({ ...x, rawId: x.nz ? null : (x.match?.id ?? null) })));
      setView("match");
    },
    onError: e => toast.error(e.message),
  });
  const apply = trpc.products.subiektApply.useMutation({
    onSuccess: r => {
      toast.success(`Zapisano stany: ${r.saved} surowców (zmienionych: ${r.changed})`, {
        description: "Pary nazw są zapamiętane – następnym razem dopasują się same.",
      });
      utils.products.invalidate();
      utils.orders.invalidate();
      onClose();
    },
    onError: e => toast.error(e.message),
  });
  const send = (table: unknown[][]) => {
    const r = rowsFromTable(table);
    if (!r.length) {
      toast.error("Nie znalazłem nazw i stanów – sprawdź, czy są kolumny „Nazwa” i „Stan”.");
      return;
    }
    preview.mutate({ rows: r.slice(0, 5000) });
  };
  const onFile = async (f: File) => {
    try {
      if (/\.xlsx$/i.test(f.name)) {
        const sheet = await readSheet(f);
        send(sheet as unknown as unknown[][]);
      } else {
        const text = await f.text();
        send(text.split(/\r?\n/).map(l => l.split(l.includes("\t") ? "\t" : ";")));
      }
    } catch {
      toast.error("Nie udało się odczytać pliku – zapisz go jako .xlsx albo wklej listę.");
    }
  };
  const set = (i: number, rawId: number | null) =>
    setRows(rs => rs && rs.map((r, j) => (j === i ? { ...r, rawId } : r)));
  const byName = useMemo(
    () => [...raws].sort((a, b) => a.name.localeCompare(b.name, "pl")),
    [raws]
  );
  const groups = rows
    ? {
        match: rows.filter(r => !r.nz && r.match),
        check: rows.filter(r => !r.nz && !r.match && r.suggestions.length),
        none: rows.filter(r => !r.nz && !r.match && !r.suggestions.length),
        nz: rows.filter(r => r.nz),
      }
    : null;
  const chosen = (rows ?? []).filter(r => r.rawId && r.stock != null);
  const dupTargets = (() => {
    const c = new Map<number, number>();
    chosen.forEach(r => c.set(r.rawId!, (c.get(r.rawId!) ?? 0) + 1));
    return new Set(
      Array.from(c)
        .filter(([, n]) => n > 1)
        .map(([k]) => k)
    );
  })();
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-card wide subiekt-dialog"
        onClick={e => e.stopPropagation()}
        role="dialog"
        aria-label="Stany z Subiekta"
      >
        <header>
          <h3>
            <Upload size={16} />
            Wczytaj stany surowców z Subiekta GT
          </h3>
          <button className="sc-icon-btn" onClick={onClose} aria-label="Zamknij">
            <X size={16} />
          </button>
        </header>
        {!rows ? (
          <>
            <ol className="subiekt-steps">
              <li>
                W Subiekcie otwórz <b>Towary i usługi</b> i wpisz w filtrze <b>surowiec</b>.
              </li>
              <li>
                Zapisz listę do Excela (tak jak plik „Surowiec.xlsx”) <b>albo</b> zaznacz wszystko
                (Ctrl+A) i skopiuj (Ctrl+C).
              </li>
              <li>
                Wybierz plik poniżej albo wklej skopiowaną listę. Panel sam dopasuje nazwy – za
                pierwszym razem sprawdzisz pary, potem będą zapamiętane.
              </li>
            </ol>
            <div className="subiekt-inputs">
              <label className="button primary small">
                <Upload size={14} />
                Wybierz plik (.xlsx / .csv)
                <input
                  type="file"
                  accept=".xlsx,.csv,.txt"
                  hidden
                  onChange={e => {
                    const f = e.target.files?.[0];
                    if (f) onFile(f);
                    e.target.value = "";
                  }}
                />
              </label>
              <span className="muted small">albo</span>
              <textarea
                rows={5}
                value={paste}
                onChange={e => setPaste(e.target.value)}
                placeholder="Wklej tutaj listę skopiowaną z Subiekta (Nazwa, Stan, …)"
              />
              <button
                className="sc-chip"
                disabled={!paste.trim() || preview.isPending}
                onClick={() => send(paste.split(/\r?\n/).map(l => l.split("\t")))}
              >
                Wczytaj wklejone
              </button>
            </div>
            {preview.isPending && (
              <div className="sc-muted">
                <Loader2 className="spin" size={16} /> Dopasowuję nazwy…
              </div>
            )}
          </>
        ) : (
          <>
            <div className="seg" role="group">
              <button className={view === "match" ? "on" : ""} onClick={() => setView("match")}>
                Dopasowane ({groups!.match.length})
              </button>
              <button className={view === "check" ? "on" : ""} onClick={() => setView("check")}>
                Do sprawdzenia – podobne nazwy ({groups!.check.length})
              </button>
              <button className={view === "none" ? "on" : ""} onClick={() => setView("none")}>
                Nie ma w panelu ({groups!.none.length})
              </button>
              {groups!.nz.length > 0 && (
                <button className={view === "nz" ? "on" : ""} onClick={() => setView("nz")}>
                  NZ – nie zamawiamy ({groups!.nz.length})
                </button>
              )}
            </div>
            <p className="sc-muted small widget-sub">
              {view === "match"
                ? "Te same nazwy albo pary zapamiętane wcześniej – stany zapiszą się od razu."
                : view === "check"
                  ? "Panel znalazł podobne nazwy, ale nie jest pewny. Kliknij właściwy surowiec albo zostaw „pomiń”."
                  : view === "nz"
                    ? "„NZ” w Subiekcie = nie zamawiać. Te surowce są pomijane – nie zapisują się w panelu (chyba że sam wybierzesz surowiec)."
                    : "Tych surowców z Subiekta nie ma w panelu (np. przyprawy spoza Amazona). Możesz je pominąć albo przypisać ręcznie."}
            </p>
            <div className="table-scroll subiekt-table">
              <table className="sales-table">
                <thead>
                  <tr>
                    <th>Nazwa w Subiekcie</th>
                    <th className="num">Stan w Subiekcie</th>
                    <th>Surowiec w panelu</th>
                    <th className="num">Teraz w panelu</th>
                  </tr>
                </thead>
                <tbody>
                  {rows
                    .map((r, i) => ({ r, i }))
                    .filter(({ r }) => groups![view].includes(r))
                    .map(({ r, i }) => {
                      const cur = raws.find(x => x.id === r.rawId);
                      return (
                        <tr key={i} className="no-click">
                          <td>
                            <b>{r.name}</b>
                            {r.match && <small className="prod-ean">{r.match.how}</small>}
                          </td>
                          <td className="num">
                            {r.stock == null ? (
                              <span className="warn-txt">brak liczby</span>
                            ) : (
                              `${fmt(r.stock, 2)} kg`
                            )}
                          </td>
                          <td>
                            <div className="subiekt-pick">
                              <select
                                value={r.rawId ?? ""}
                                onChange={e =>
                                  set(i, e.target.value ? Number(e.target.value) : null)
                                }
                              >
                                <option value="">— pomiń —</option>
                                {r.suggestions.length > 0 && (
                                  <optgroup label="Podobne nazwy">
                                    {r.suggestions.map(sg => (
                                      <option key={`s${sg.id}`} value={sg.id}>
                                        {sg.name}
                                        {sg.products ? ` (${sg.products} prod.)` : ""}
                                      </option>
                                    ))}
                                  </optgroup>
                                )}
                                <optgroup label="Wszystkie surowce">
                                  {byName.map(x => (
                                    <option key={x.id} value={x.id}>
                                      {x.name}
                                    </option>
                                  ))}
                                </optgroup>
                              </select>
                              {!r.rawId &&
                                r.suggestions.slice(0, 1).map(sg => (
                                  <button
                                    key={sg.id}
                                    className="sc-chip tiny"
                                    onClick={() => set(i, sg.id)}
                                  >
                                    {sg.name}
                                  </button>
                                ))}
                              {r.rawId && dupTargets.has(r.rawId) && (
                                <small className="warn-txt">
                                  ten surowiec jest wybrany kilka razy
                                </small>
                              )}
                            </div>
                          </td>
                          <td className="num">
                            {cur ? (
                              cur.stockKg == null ? (
                                <span className="muted">nie wpisano</span>
                              ) : (
                                `${fmt(cur.stockKg, 1)} kg`
                              )
                            ) : (
                              <span className="muted">—</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            </div>
          </>
        )}
        <div className="pc-actions">
          {rows && (
            <button className="link-btn" onClick={() => setRows(null)}>
              ← wczytaj inny plik
            </button>
          )}
          <span className="pf-optional">
            {rows
              ? `Zapiszę stany ${chosen.length} surowców${dupTargets.size ? " · popraw podwójne przypisania" : ""}`
              : ""}
          </span>
          <button className="sc-chip" onClick={onClose}>
            Anuluj
          </button>
          {rows && (
            <button
              className="button primary small"
              disabled={!chosen.length || dupTargets.size > 0 || apply.isPending}
              onClick={() =>
                apply.mutate({
                  who,
                  items: chosen.map(r => ({
                    rawId: r.rawId!,
                    subiektName: r.name,
                    stockKg: r.stock!,
                  })),
                })
              }
            >
              <Save size={14} />
              Zapisz stany ({chosen.length})
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

/* ---------- Surowce – konfiguracja (w Menedżerze produktów) ---------- */
/** Porządki w liście surowców: nowe, zmiana nazwy, łączenie duplikatów. Stany i dostępność są w Sprzedaży → Surowce i zakupy. */
export function RawConfigTab({
  raws,
  products,
  statuses,
}: {
  raws: Raw[];
  products: Product[];
  statuses: SupplyStatus[];
}) {
  const { can } = useRole();
  const utils = trpc.useUtils();
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<"all" | "dupes" | "unused">("all");
  const [selected, setSelected] = useState<number[]>([]);
  const [mergeTarget, setMergeTarget] = useState<number | null>(null);
  const [mergeName, setMergeName] = useState("");
  const [newRaw, setNewRaw] = useState<string | null>(null);
  const [rename, setRename] = useState<{ id: number; name: string } | null>(null);
  const [statusesOpen, setStatusesOpen] = useState(false);
  const createRaw = trpc.products.createRaw.useMutation({
    onSuccess: () => {
      toast.success("Dodano surowiec");
      utils.products.invalidate();
      setNewRaw(null);
    },
    onError: e => toast.error(e.message),
  });
  const renameM = trpc.products.updateRaw.useMutation({
    onSuccess: () => {
      toast.success("Zmieniono nazwę surowca");
      utils.products.invalidate();
      setRename(null);
    },
    onError: e => toast.error(e.message),
  });
  const merge = trpc.products.mergeRaw.useMutation({
    onSuccess: r => {
      toast.success(
        `Połączono ${r.merged + 1} surowce${r.stockKg != null ? ` · stan ${fmt(r.stockKg, 1)} kg` : ""}`
      );
      setSelected([]);
      setMergeTarget(null);
      setMergeName("");
      utils.products.invalidate();
    },
    onError: e => toast.error(e.message),
  });
  const canEdit = can(["biuro", "zakupy"]);
  const canRename = can(["biuro"]);
  const byRaw = useMemo(() => {
    const m = new Map<number, Product[]>();
    for (const p of products)
      if (p.rawMaterialId && p.status === "active")
        m.set(p.rawMaterialId, [...(m.get(p.rawMaterialId) ?? []), p]);
    return m;
  }, [products]);
  const dupeKeys = useMemo(() => {
    const c = new Map<string, number>();
    for (const r of raws) c.set(normName(r.name), (c.get(normName(r.name)) ?? 0) + 1);
    return new Set(
      Array.from(c)
        .filter(([, n]) => n > 1)
        .map(([k]) => k)
    );
  }, [raws]);
  const cnt = {
    dupes: raws.filter(r => dupeKeys.has(normName(r.name))).length,
    unused: raws.filter(r => r.productCount === 0).length,
  };
  const t = q.trim().toLocaleLowerCase("pl-PL");
  const list = raws
    .filter(
      r =>
        (filter === "all" ||
          (filter === "dupes" ? dupeKeys.has(normName(r.name)) : r.productCount === 0)) &&
        (!t ||
          `${r.name} ${(byRaw.get(r.id) ?? []).map(p => `${p.namePl} ${p.ean}`).join(" ")}`
            .toLocaleLowerCase("pl-PL")
            .includes(t))
    )
    .sort((a, b) => a.name.localeCompare(b.name, "pl"));
  const sel = raws.filter(r => selected.includes(r.id));
  const target = sel.find(r => r.id === mergeTarget) ?? sel[0];
  const known = sel.filter(r => r.stockKg != null);
  const sumStock = known.length ? known.reduce((s, r) => s + (r.stockKg ?? 0), 0) : null;
  const toggle = (id: number) =>
    setSelected(s => (s.includes(id) ? s.filter(x => x !== id) : [...s, id]));

  return (
    <>
      <div className="raw-config-note">
        <FlaskConical size={14} />
        Tu porządkujecie listę surowców. Stany kg, dostępność i braki z produkcji są w{" "}
        <Link href="/sprzedaz?tab=surowce">Sprzedaż FBA/FBM → Surowce i zakupy</Link>
      </div>
      <div className="sales-filters">
        <div className="sales-search">
          <Search size={15} />
          <input
            value={q}
            onChange={e => setQ(e.target.value)}
            placeholder="Szukaj surowca lub produktu…"
          />
          {q && (
            <button onClick={() => setQ("")} aria-label="Wyczyść">
              <X size={13} />
            </button>
          )}
        </div>
        <div className="seg" role="group" aria-label="Filtr">
          {(
            [
              ["all", `Wszystkie (${raws.length})`],
              ["dupes", `Możliwe duplikaty (${cnt.dupes})`],
              ["unused", `Bez produktów (${cnt.unused})`],
            ] as const
          ).map(([k, l]) => (
            <button key={k} className={filter === k ? "on" : ""} onClick={() => setFilter(k)}>
              {l}
            </button>
          ))}
        </div>
        {canEdit && (
          <button className="sc-chip" onClick={() => setNewRaw("")}>
            <Plus size={14} />
            Nowy surowiec
          </button>
        )}
        {canEdit && (
          <button className="sc-chip" onClick={() => setStatusesOpen(true)}>
            <Settings2 size={14} />
            Statusy dostępności
          </button>
        )}
        {!canEdit && (
          <span className="role-note">
            <Lock size={13} />
            Zmiany w surowcach: biuro i zakupy
          </span>
        )}
      </div>
      {newRaw !== null && (
        <div className="raw-new">
          <input
            placeholder="Nazwa surowca"
            value={newRaw}
            autoFocus
            onChange={e => setNewRaw(e.target.value)}
            onKeyDown={e => {
              if (e.key === "Enter" && newRaw.trim().length >= 2)
                createRaw.mutate({ name: newRaw.trim(), stockKg: null });
            }}
          />
          <button
            className="button primary small"
            disabled={newRaw.trim().length < 2 || createRaw.isPending}
            onClick={() => createRaw.mutate({ name: newRaw.trim(), stockKg: null })}
          >
            Dodaj
          </button>
          <button className="sc-chip" onClick={() => setNewRaw(null)}>
            Anuluj
          </button>
        </div>
      )}
      {canEdit && sel.length >= 2 && target && (
        <div className="merge-bar">
          <Merge size={16} />
          <div className="merge-main">
            <b>Połącz {sel.length} surowce w jeden</b>
            <span>
              Produkty: {sel.reduce((s, r) => s + r.productCount, 0)} · stan po połączeniu:{" "}
              <b>{sumStock == null ? "nie wpisano" : `${fmt(sumStock, 1)} kg`}</b> (suma)
            </span>
          </div>
          <label>
            Zostaw nazwę{" "}
            <select value={target.id} onChange={e => setMergeTarget(Number(e.target.value))}>
              {sel.map(r => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
          </label>
          <input
            value={mergeName}
            onChange={e => setMergeName(e.target.value)}
            placeholder="lub wpisz nową nazwę"
          />
          <button className="sc-chip" onClick={() => setSelected([])}>
            Anuluj
          </button>
          <button
            className="button primary small"
            disabled={merge.isPending}
            onClick={() =>
              merge.mutate({
                targetId: target.id,
                sourceIds: sel.filter(r => r.id !== target.id).map(r => r.id),
                name: mergeName.trim() || undefined,
              })
            }
          >
            <Merge size={13} />
            Połącz
          </button>
        </div>
      )}
      {canEdit && sel.length === 1 && (
        <div className="merge-hint">Zaznacz jeszcze jeden surowiec, aby je połączyć.</div>
      )}
      <section className="sc-widget sales-table-wrap">
        <div className="table-scroll sticky-head">
          <table className="sales-table raw-table m-cards">
            <thead>
              <tr>
                {canEdit && <th className="sel-col" aria-label="Zaznacz" />}
                <th>Surowiec</th>
                <th>Produkty z tego surowca</th>
                <th className="num">Stan (kg)</th>
              </tr>
            </thead>
            <tbody>
              {list.map(r => {
                const ps = byRaw.get(r.id) ?? [];
                const dupe = dupeKeys.has(normName(r.name));
                return (
                  <tr
                    key={r.id}
                    className={`no-click ${selected.includes(r.id) ? "selected" : ""}`}
                  >
                    {canEdit && (
                      <td className="sel-col">
                        <input
                          type="checkbox"
                          checked={selected.includes(r.id)}
                          onChange={() => toggle(r.id)}
                          aria-label={`Zaznacz ${r.name}`}
                        />
                      </td>
                    )}
                    <td>
                      {rename?.id === r.id ? (
                        <span className="raw-rename">
                          <input
                            value={rename.name}
                            autoFocus
                            onChange={e => setRename({ id: r.id, name: e.target.value })}
                            onKeyDown={e => {
                              if (e.key === "Enter" && rename.name.trim().length >= 2)
                                renameM.mutate({ id: r.id, name: rename.name.trim() });
                              if (e.key === "Escape") setRename(null);
                            }}
                          />
                          <button
                            className="button primary small"
                            disabled={rename.name.trim().length < 2 || renameM.isPending}
                            onClick={() => renameM.mutate({ id: r.id, name: rename.name.trim() })}
                          >
                            Zapisz
                          </button>
                          <button className="sc-chip" onClick={() => setRename(null)}>
                            Anuluj
                          </button>
                        </span>
                      ) : (
                        <>
                          <span className="raw-name">{r.name}</span>
                          {canRename && (
                            <button
                              className="raw-rename-btn"
                              onClick={() => setRename({ id: r.id, name: r.name })}
                              title="Zmień nazwę surowca"
                            >
                              <Pencil size={11} />
                              zmień nazwę
                            </button>
                          )}
                        </>
                      )}
                      {dupe && (
                        <button
                          className="dupe-chip"
                          onClick={() => {
                            setFilter("dupes");
                            setQ(r.name);
                            setSelected(
                              raws.filter(x => normName(x.name) === normName(r.name)).map(x => x.id)
                            );
                          }}
                          disabled={!canEdit}
                          title="Zaznacz surowce o tej samej nazwie do połączenia"
                        >
                          duplikat nazwy
                        </button>
                      )}
                    </td>
                    <td>
                      <div className="raw-products">
                        {ps.length ? (
                          ps.map(p => (
                            <span key={p.id} className="raw-prod">
                              {nameOf(p)}
                            </span>
                          ))
                        ) : (
                          <span className="muted">brak aktywnych produktów</span>
                        )}
                      </div>
                    </td>
                    <td className="num muted">{r.stockKg == null ? "—" : fmt(r.stockKg, 1)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {!list.length && <div className="sc-empty">Brak surowców dla wybranych filtrów.</div>}
        </div>
      </section>
      {statusesOpen && (
        <SupplyStatusesDialog statuses={statuses} onClose={() => setStatusesOpen(false)} />
      )}
    </>
  );
}
