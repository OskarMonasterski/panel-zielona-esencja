import { ask } from "@/components/Confirm";
import { WideTable } from "@/components/WideTable";
import { useEffect, useMemo, useState } from "react";
import { Skeleton } from "@/components/Skeleton";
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
import { SupplyBadge, OrderBlock, NoteBox, RawConfigTab } from "@/pages/purchasing";
import { Link } from "wouter";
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

type Out = inferRouterOutputs<AppRouter>["products"];
type Product = Out["list"]["products"][number];
type Raw = Out["list"]["rawMaterials"][number];
type SupplyStatus = Out["list"]["supplyStatuses"][number];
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
const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const nameOf = (p: { namePl: string; ean: string }) =>
  p.namePl.trim() || (p.ean ? `(bez nazwy) ${p.ean}` : "(bez nazwy)");

const fmt = (n: number | null | undefined, d = 0) =>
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
const parseKg = (s: string) => {
  const t = s.trim().replace(/\s/g, "").replace(",", ".");
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) && n >= 0 ? n : NaN;
};
const normName = (s: string) =>
  s
    .toLocaleLowerCase("pl-PL")
    .replace(/[^a-ząćęłńóśźż0-9]+/g, " ")
    .trim();

const ISSUE: Record<string, string> = {
  noName: "Brak nazwy PL",
  noEan: "Brak EAN",
  noWeight: "Brak wagi",
  noCarton: "Brak szt./karton",
  noPallet: "Brak kartonów/paletę",
  noRawStock: "Brak stanu surowca",
  duplicateEan: "Duplikat EAN",
  noNameDe: "Brak nazwy DE",
  checkNames: "Sprawdź nazwy",
};
const FIELD: Record<string, string> = {
  ean: "EAN",
  namePl: "Nazwa PL",
  nameDe: "Nazwa DE",
  qtyPerSet: "Szt. w zestawie",
  unitWeightG: "Waga (g)",
  vatRate: "VAT",
  channelFba: "FBA",
  channelFbm: "FBM",
  cartonQty: "Szt. w kartonie",
  cartonsPerPallet: "Kartonów/paleta",
  rawMaterialId: "Surowiec",
  status: "Status",
  notes: "Notatka",
  orderBlocked: "Wstrzymane zamawianie",
  orderBlockReason: "Powód wstrzymania",
  supplyStatus: "Dostępność surowca",
  supplyNote: "Komentarz zakupów",
  supplyEta: "Przewidywana dostawa",
  stockKg: "Stan surowca (kg)",
  name: "Nazwa surowca",
  utworzono: "Utworzono produkt",
  "utworzono (import CSV)": "Utworzono (import CSV)",
};
const MONTHS = ["sty", "lut", "mar", "kwi", "maj", "cze", "lip", "sie", "wrz", "paź", "lis", "gru"];
const monthLabel = (m: string) => {
  const [y, mm] = m.split("-");
  return `${MONTHS[Number(mm) - 1]} ${y.slice(2)}`;
};

/** Mini-trend z 6 miesięcy + zmiana ostatniego miesiąca do poprzedniego. */
function Spark({ values, months }: { values: number[] | null; months: string[] }) {
  if (!values?.length) return <span className="spark-empty">—</span>;
  const max = Math.max(...values, 1);
  const ch = monthChanges(values);
  const last = ch[ch.length - 1];
  const title = values
    .map(
      (v, i) =>
        `${monthLabel(months[i] ?? "")}: ${fmt(v)} szt.${ch[i] != null ? ` (${pctTxt(ch[i])})` : ""}`
    )
    .join("\n");
  return (
    <span className="spark-wrap" title={title}>
      <span className="spark">
        {values.map((v, i) => (
          <i key={i} style={{ height: `${Math.max(8, (v / max) * 100)}%` }} />
        ))}
      </span>
      <span
        title="Zmiana ostatniego miesiąca do poprzedniego"
        className={`spark-pct ${pctCls(last)}`}
      >
        {last == null ? "" : pctTxt(last)}
      </span>
    </span>
  );
}

function downloadText(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

/* ---------- Formularz produktu ---------- */
type Draft = {
  ean: string;
  namePl: string;
  nameDe: string;
  qtyPerSet: string;
  unitWeightG: string;
  vatRate: string;
  channelFba: boolean;
  channelFbm: boolean;
  cartonQty: string;
  cartonsPerPallet: string;
  rawMaterialId: string;
  newRawMaterialName: string;
  rawStockKg: string;
  notes: string;
};
const emptyDraft: Draft = {
  ean: "",
  namePl: "",
  nameDe: "",
  qtyPerSet: "1",
  unitWeightG: "",
  vatRate: "7",
  channelFba: false,
  channelFbm: true,
  cartonQty: "",
  cartonsPerPallet: "8",
  rawMaterialId: "",
  newRawMaterialName: "",
  rawStockKg: "",
  notes: "",
};
const toDraft = (p: Product): Draft => ({
  ean: p.ean,
  namePl: p.namePl,
  nameDe: p.nameDe ?? "",
  qtyPerSet: String(p.qtyPerSet),
  unitWeightG: p.unitWeightG == null ? "" : String(p.unitWeightG),
  vatRate: String(p.vatRate),
  channelFba: p.channelFba,
  channelFbm: p.channelFbm,
  cartonQty: p.cartonQty == null ? "" : String(p.cartonQty),
  cartonsPerPallet: p.cartonsPerPallet == null ? "" : String(p.cartonsPerPallet),
  rawMaterialId: p.rawMaterialId ? String(p.rawMaterialId) : "",
  newRawMaterialName: "",
  rawStockKg: "",
  notes: p.notes ?? "",
});
const numOrNull = (s: string) => {
  const t = s.trim().replace(",", ".");
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
};
const intOrNull = (s: string) => {
  const n = numOrNull(s);
  return n == null ? null : Math.round(n);
};
function draftToInput(d: Draft, isNew: boolean) {
  const kg = parseKg(d.rawStockKg);
  return {
    ean: d.ean.trim(),
    namePl: d.namePl.trim(),
    nameDe: d.nameDe.trim() || null,
    qtyPerSet: Math.max(1, intOrNull(d.qtyPerSet) ?? 1),
    unitWeightG: numOrNull(d.unitWeightG),
    vatRate: intOrNull(d.vatRate) ?? 7,
    channelFba: d.channelFba,
    channelFbm: d.channelFbm,
    cartonQty: intOrNull(d.cartonQty),
    cartonsPerPallet: intOrNull(d.cartonsPerPallet),
    rawMaterialId: d.rawMaterialId && d.rawMaterialId !== "new" ? Number(d.rawMaterialId) : null,
    newRawMaterialName: d.rawMaterialId === "new" ? d.newRawMaterialName.trim() || null : null,
    notes: d.notes.trim() || null,
    ...(isNew && kg != null && !Number.isNaN(kg) ? { rawStockKg: kg } : {}),
  };
}

function ProductForm({
  draft,
  setDraft,
  raws,
  disabled,
  isNew,
}: {
  draft: Draft;
  setDraft: (d: Draft) => void;
  raws: Raw[];
  disabled: boolean;
  isNew: boolean;
}) {
  const set = (k: keyof Draft, v: string | boolean) => setDraft({ ...draft, [k]: v });
  const field = (
    k: keyof Draft,
    label: string,
    props: React.InputHTMLAttributes<HTMLInputElement> = {}
  ) => (
    <label className="pf-field">
      <span>{label}</span>
      <input
        value={draft[k] as string}
        onChange={e => set(k, e.target.value)}
        disabled={disabled}
        {...props}
      />
    </label>
  );
  const ownRaw = draft.rawMaterialId === "";
  return (
    <div className="pf-grid">
      <div className="pf-section">Dane podstawowe</div>
      {field("namePl", "Nazwa PL", { placeholder: "np. Gluten pszenny 1kg" })}
      {field("nameDe", "Nazwa DE (Amazon)", { placeholder: "np. Weizengluten 1kg" })}
      {field("ean", "EAN", {
        inputMode: "numeric",
        placeholder: "13 cyfr – można dopisać później",
      })}
      <div className="pf-row2">
        {field("qtyPerSet", "Szt. w zestawie", { inputMode: "numeric" })}
        {field("vatRate", "VAT %", { inputMode: "numeric" })}
      </div>
      <div className="pf-field">
        <span>Kanały sprzedaży</span>
        <div className="pf-checks">
          <label>
            <input
              type="checkbox"
              checked={draft.channelFba}
              onChange={e => set("channelFba", e.target.checked)}
              disabled={disabled}
            />
            FBA
          </label>
          <label>
            <input
              type="checkbox"
              checked={draft.channelFbm}
              onChange={e => set("channelFbm", e.target.checked)}
              disabled={disabled}
            />
            FBM
          </label>
        </div>
      </div>
      <div className="pf-section">Logistyka</div>
      {field("unitWeightG", "Waga 1 szt. (g)", { inputMode: "decimal", placeholder: "np. 500" })}
      {field("cartonQty", "Szt. w kartonie zbiorczym", { inputMode: "numeric" })}
      {field("cartonsPerPallet", "Kartonów na palecie", { inputMode: "numeric" })}
      <div className="pf-section">Surowiec</div>
      {isNew &&
        ownRaw &&
        field("rawStockKg", "Stan surowca (kg) – opcjonalnie", {
          inputMode: "decimal",
          placeholder: "można wpisać później",
        })}
      <label className={`pf-field ${isNew && ownRaw ? "" : "pf-wide"}`}>
        <span>{isNew ? "Surowiec wspólny z innym produktem?" : "Surowiec"}</span>
        <select
          value={draft.rawMaterialId}
          onChange={e => set("rawMaterialId", e.target.value)}
          disabled={disabled}
        >
          <option value="">
            {isNew ? "Nie – własny surowiec (zakłada się sam)" : "— nie przypisano —"}
          </option>
          <option value="new">+ Nowy surowiec o innej nazwie…</option>
          <optgroup label="Wspólny z istniejącym surowcem">
            {raws.map(r => (
              <option key={r.id} value={r.id}>
                {r.name}
                {r.stockKg != null ? ` · ${fmt(r.stockKg, 1)} kg` : ""}
              </option>
            ))}
          </optgroup>
        </select>
      </label>
      {draft.rawMaterialId === "new" &&
        field("newRawMaterialName", "Nazwa nowego surowca", { placeholder: "np. Gluten pszenny" })}
      {isNew && (
        <p className="pf-hint pf-wide">
          Zostaw „własny surowiec” – wystarczy potem wpisać kg. Wspólny surowiec wybierz tylko, gdy
          kilka produktów robicie z tego samego worka (np. Gluten 1 kg i wiadro 3 kg) – wtedy stan
          liczy się raz, a nie podwójnie.
        </p>
      )}
      {!isNew && (
        <label className="pf-field pf-wide">
          <span>Notatka</span>
          <textarea
            rows={2}
            value={draft.notes}
            onChange={e => set("notes", e.target.value)}
            disabled={disabled}
          />
        </label>
      )}
    </div>
  );
}

/* ---------- Karta produktu ---------- */
function ProductCard({
  id,
  raws,
  reasons,
  statuses,
  onClose,
}: {
  id: number;
  raws: Raw[];
  reasons: string[];
  statuses: SupplyStatus[];
  onClose: () => void;
}) {
  const { can } = useRole();
  const utils = trpc.useUtils();
  const q = trpc.products.get.useQuery({ id });
  const [tab, setTab] = useState<"dane" | "sprzedaz" | "historia">("dane");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [supplyOpen, setSupplyOpen] = useState(false);
  const update = trpc.products.update.useMutation({
    onSuccess: r => {
      toast.success(r.changed ? `Zapisano (${r.changed} zmian)` : "Bez zmian");
      utils.products.invalidate();
      setDraft(null);
    },
    onError: e => toast.error(e.message),
  });
  const setStatus = trpc.products.setStatus.useMutation({
    onSuccess: () => {
      toast.success("Zmieniono status");
      utils.products.invalidate();
    },
    onError: e => toast.error(e.message),
  });
  const remove = trpc.products.remove.useMutation({
    onSuccess: r => {
      toast.success(r.name ? `Usunięto „${r.name}”` : "Usunięto produkt");
      utils.products.invalidate();
      onClose();
    },
    onError: e => toast.error(e.message, { duration: 8000 }),
  });
  const p = q.data;
  const editable = can(["biuro"]);
  useEffect(() => {
    setDraft(null);
  }, [id]);
  return (
    <>
      <div className="menu-overlay" onClick={onClose} />
      <aside className="sales-drawer product-card" role="dialog" aria-label="Karta produktu">
        {!p ? (
          <Skeleton />
        ) : (
          <>
            <header>
              <div>
                <div className="eyebrow">
                  {p.ean ? `EAN ${p.ean}` : "BRAK EAN"}
                  {p.status === "archived" && " · ZARCHIWIZOWANY"}
                </div>
                <h2>{nameOf(p)}</h2>
                <div className="pc-sub">{p.nameDe || <em>brak nazwy DE</em>}</div>
                <div className="pc-chips">
                  {p.channelFba && <span className="ch-chip fba">FBA</span>}
                  {p.channelFbm && <span className="ch-chip fbm">FBM</span>}
                  <span className="pc-cat">
                    Kategoria sprzedaży: FBA <CatBadge cat={p.catFba} /> FBM{" "}
                    <CatBadge cat={p.catFbm} />
                  </span>
                </div>
              </div>
              <button className="sc-icon-btn" onClick={onClose} aria-label="Zamknij kartę">
                <X size={16} />
              </button>
            </header>
            <OrderBlock p={p} editable={false} reasons={reasons} />
            {p.issues.length > 0 && (
              <div className="pc-issues">
                <AlertCircle size={14} />
                Do uzupełnienia: {p.issues.map(i => ISSUE[i]).join(", ")}
              </div>
            )}
            <div className="seg pc-tabs" role="group">
              {(
                [
                  ["dane", "Dane"],
                  ["sprzedaz", "Sprzedaż"],
                  ["historia", "Historia zmian"],
                ] as const
              ).map(([k, l]) => (
                <button key={k} className={tab === k ? "on" : ""} onClick={() => setTab(k)}>
                  {l}
                </button>
              ))}
            </div>

            {tab === "dane" &&
              (draft ? (
                <>
                  <ProductForm
                    draft={draft}
                    setDraft={setDraft}
                    raws={raws}
                    disabled={update.isPending}
                    isNew={false}
                  />
                  <div className="pc-actions">
                    <button className="sc-chip" onClick={() => setDraft(null)}>
                      Anuluj
                    </button>
                    <button
                      className="button primary small"
                      disabled={update.isPending}
                      onClick={() => update.mutate({ id, ...draftToInput(draft, false) })}
                    >
                      <Save size={14} />
                      Zapisz zmiany
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <NoteBox p={p} editable={editable} />
                  <div className="pc-raw">
                    <div className="pc-raw-head">
                      <FlaskConical size={15} />
                      <strong>Surowiec</strong>
                      {p.rawMaterial ? (
                        <span className="pc-raw-name-inline">{p.rawMaterial.name}</span>
                      ) : (
                        <span className="sc-muted small">
                          nie przypisano – ustaw w „Edytuj dane”
                        </span>
                      )}
                    </div>
                    {p.siblings.length > 0 && (
                      <div className="pc-raw-siblings">
                        Wspólny surowiec z: {p.siblings.map(s => s.namePl).join(", ")}
                      </div>
                    )}
                    <div className="pc-to-sales">
                      Stany, dostępność surowca i „Nie zamawiamy” są w Sprzedaży.
                      <Link href={`/sprzedaz?q=${encodeURIComponent(p.ean || p.namePl)}`}>
                        Otwórz w Sprzedaży →
                      </Link>
                    </div>
                  </div>
                  <dl className="pc-dl">
                    <dt>Szt. w zestawie</dt>
                    <dd>{p.qtyPerSet}</dd>
                    <dt>Waga 1 szt.</dt>
                    <dd>{weightTxt(p.unitWeightG)}</dd>
                    <dt>VAT</dt>
                    <dd>{p.vatRate}%</dd>
                    <dt>Szt. w kartonie zbiorczym</dt>
                    <dd>{fmt(p.cartonQty)}</dd>
                    <dt>Kartonów na palecie</dt>
                    <dd>{fmt(p.cartonsPerPallet)}</dd>
                    <dt>Sztuk na palecie</dt>
                    <dd>
                      {p.cartonQty && p.cartonsPerPallet
                        ? fmt(p.cartonQty * p.cartonsPerPallet)
                        : "—"}
                    </dd>
                  </dl>
                  <div className="pc-actions">
                    {editable ? (
                      <>
                        {p.status === "active" ? (
                          <button
                            className="sc-chip"
                            onClick={() => setStatus.mutate({ id, status: "archived" })}
                          >
                            <Archive size={14} />
                            Archiwizuj
                          </button>
                        ) : (
                          <button
                            className="sc-chip"
                            onClick={() => setStatus.mutate({ id, status: "active" })}
                          >
                            <ArchiveRestore size={14} />
                            Przywróć
                          </button>
                        )}
                        <button
                          className="sc-chip danger"
                          onClick={() =>
                            void ask(`Usunąć produkt „${p.namePl}” z Menedżera?`, {
                              danger: true,
                              ok: "Usuń produkt",
                              detail:
                                "Zniknie karta produktu, przypomnienia i historia zmian. Produktu użytego w zamówieniach albo wysyłkach nie da się usunąć – wtedy zarchiwizuj go.",
                            }).then(ok => {
                              if (ok) remove.mutate({ id });
                            })
                          }
                        >
                          <Trash2 size={14} />
                          Usuń
                        </button>
                        <button
                          className="button primary small"
                          onClick={() => setDraft(toDraft(p as unknown as Product))}
                        >
                          <Pencil size={14} />
                          Edytuj dane
                        </button>
                      </>
                    ) : (
                      <span className="sc-muted small">
                        <Lock size={13} /> Edycja produktów: tylko biuro
                      </span>
                    )}
                  </div>
                </>
              ))}

            {tab === "sprzedaz" && (
              <>
                <h3>Sprzedaż miesięczna (szt.)</h3>
                <MonthlySalesChart rows={p.monthly} />
                <h3>Sprzedaż z ostatnich 30 dni – w kolejnych dniach</h3>
                {p.daily.length ? (
                  <SalesTrendChart data={p.daily} height={180} />
                ) : (
                  <div className="sc-empty">Brak danych dziennych.</div>
                )}
              </>
            )}

            {tab === "historia" &&
              (p.changes.length ? (
                <ul className="pc-history">
                  {p.changes.map(ch => (
                    <li key={ch.id}>
                      <History size={13} />
                      <div>
                        <b>{FIELD[ch.field] ?? ch.field}</b>
                        {ch.oldValue != null || ch.newValue != null ? (
                          <>
                            : <s>{ch.oldValue ?? "—"}</s> → <span>{ch.newValue ?? "—"}</span>
                          </>
                        ) : null}
                        <small>
                          {ch.who ?? "—"} · {ch.at ? new Date(ch.at).toLocaleString("pl-PL") : ""}
                        </small>
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="sc-empty">Brak zmian od przeniesienia ze starej strony.</div>
              ))}
          </>
        )}
      </aside>
    </>
  );
}

/* ---------- Import CSV ---------- */
function ImportDialog({ onClose }: { onClose: () => void }) {
  const utils = trpc.useUtils();
  const [csv, setCsv] = useState<string | null>(null);
  const [fileName, setFileName] = useState("");
  const imp = trpc.products.importCsv.useMutation({ onError: e => toast.error(e.message) });
  const preview = imp.data;
  const read = (f: File) => {
    setFileName(f.name);
    const r = new FileReader();
    r.onload = () => {
      const t = String(r.result);
      setCsv(t);
      imp.mutate({ csv: t, apply: false });
    };
    r.readAsText(f, "utf-8");
  };
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-card"
        onClick={e => e.stopPropagation()}
        role="dialog"
        aria-label="Import CSV"
      >
        <header>
          <h3>Import produktów z CSV</h3>
          <button className="sc-icon-btn" onClick={onClose} aria-label="Zamknij okno">
            <X size={16} />
          </button>
        </header>
        <p className="sc-muted small">
          Produkty dopasowujemy po EAN: istniejące aktualizujemy (tylko wypełnione kolumny), nowe
          EAN-y dodajemy. Najprościej: pobierz <b>Eksport CSV</b>, popraw w Excelu i wgraj z
          powrotem. Najpierw zobaczysz podgląd zmian.
        </p>
        <label className="file-drop">
          <Upload size={18} />
          <span>{fileName || "Wybierz plik CSV…"}</span>
          <input
            type="file"
            accept=".csv,text/csv"
            onChange={e => e.target.files?.[0] && read(e.target.files[0])}
          />
        </label>
        {imp.isPending && (
          <div className="sc-muted">
            <Loader2 className="spin" size={16} /> Sprawdzanie…
          </div>
        )}
        {preview && (
          <>
            <div className="import-summary">
              <span className="ok">
                Nowe: <b>{preview.created}</b>
              </span>
              <span className="upd">
                Zmiany: <b>{preview.updated}</b>
              </span>
              <span>
                Bez zmian: <b>{preview.unchanged}</b>
              </span>
              {preview.skipped > 0 && (
                <span className="err">
                  Pominięte: <b>{preview.skipped}</b>
                </span>
              )}
            </div>
            {preview.errors.length > 0 && (
              <ul className="import-errors">
                {preview.errors.slice(0, 5).map(e => (
                  <li key={e}>{e}</li>
                ))}
              </ul>
            )}
            {preview.preview.length > 0 && (
              <div className="import-preview">
                <table className="sc-table compact">
                  <thead>
                    <tr>
                      <th>EAN</th>
                      <th>Produkt</th>
                      <th>Akcja</th>
                      <th>Pola</th>
                    </tr>
                  </thead>
                  <tbody>
                    {preview.preview.slice(0, 30).map((r, i) => (
                      <tr key={i}>
                        <td>{r.ean}</td>
                        <td>{r.name}</td>
                        <td>{r.action}</td>
                        <td className="muted">{r.fields.map(f => FIELD[f] ?? f).join(", ")}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <div className="pc-actions">
              <button className="sc-chip" onClick={onClose}>
                Anuluj
              </button>
              <button
                className="button primary small"
                disabled={!csv || imp.isPending || (!preview.created && !preview.updated)}
                onClick={() =>
                  imp.mutate(
                    { csv: csv!, apply: true },
                    {
                      onSuccess: r => {
                        toast.success(
                          `Zaimportowano: ${r.created} nowych, ${r.updated} zmienionych`
                        );
                        utils.products.invalidate();
                        onClose();
                      },
                    }
                  )
                }
              >
                Zatwierdź import
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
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
  const create = trpc.products.create.useMutation({
    onSuccess: r => {
      toast.success("Dodano produkt");
      utils.products.invalidate();
      setAdding(null);
      setOpenId(r.id);
    },
    onError: e => toast.error(e.message),
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (importing) setImporting(false);
      else if (adding) setAdding(null);
      else setOpenId(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [importing, adding]);
  const [rawInit, setRawInit] = useState<{ q: string; filter: string; key: number }>({
    q: "",
    filter: "",
    key: 0,
  });
  useEffect(() => {
    const s = new URLSearchParams(search);
    if (s.get("tab") === "surowce") {
      setTab("surowce");
      setRawInit(r => ({ q: s.get("q") ?? "", filter: s.get("filtr") ?? "", key: r.key + 1 }));
    } else if (s.get("q")) setQ(s.get("q")!);
  }, [search]);

  const data = listQuery.data;
  const all = data?.products ?? [];
  const raws = data?.rawMaterials ?? [];
  const months = data?.months ?? [];
  const statuses = data?.supplyStatuses ?? [];
  const reasons = data?.blockReasons ?? [];
  const [supplyOnly, setSupplyOnly] = useState(false);
  const lastChange = (p: Product) => {
    if (!p.spark) return null;
    const ch = monthChanges(p.spark);
    return ch[ch.length - 1];
  };
  const filtered = useMemo(() => {
    const t = q.trim().toLocaleLowerCase("pl-PL");
    const list = all.filter(
      p =>
        p.status === status &&
        (channel === "all" || (channel === "fba" ? p.channelFba : p.channelFbm)) &&
        (!issue ||
          (issue === "any"
            ? p.issues.some(i => i !== "noRawStock")
            : p.issues.includes(issue as never))) &&
        (!blockedOnly || p.orderBlocked) &&
        (!supplyOnly || !!p.rawMaterial?.supplyStatus) &&
        (!t ||
          `${p.namePl} ${p.nameDe ?? ""} ${p.ean} ${p.rawMaterial?.name ?? ""} ${p.notes ?? ""} ${p.orderBlockReason ?? ""}`
            .toLocaleLowerCase("pl-PL")
            .includes(t))
    );
    const val = (p: Product) =>
      sort.key === "sales"
        ? (p.salesFba30 ?? -1) + (p.salesFbm30 ?? 0)
        : sort.key === "unitsFromRaw"
          ? (p.unitsFromRaw ?? -1)
          : sort.key === "trend"
            ? (lastChange(p) ?? -1e9)
            : 0;
    return list.sort((a, b) =>
      sort.key === "namePl"
        ? a.namePl.localeCompare(b.namePl, "pl") * sort.dir
        : sort.key === "ean"
          ? a.ean.localeCompare(b.ean) * sort.dir
          : (val(a) - val(b)) * sort.dir
    );
  }, [all, q, channel, status, issue, blockedOnly, supplyOnly, sort]);
  const active = all.filter(p => p.status === "active");
  const issueCounts = useMemo(() => {
    const m: Record<string, number> = {};
    for (const p of active) for (const i of p.issues) m[i] = (m[i] ?? 0) + 1;
    m.any = active.filter(p => p.issues.some(i => i !== "noRawStock")).length;
    return m;
  }, [all]);
  const counts = {
    active: active.length,
    archived: all.length - active.length,
    fba: active.filter(p => p.channelFba).length,
    blocked: active.filter(p => p.orderBlocked).length,
    supply: active.filter(p => p.rawMaterial?.supplyStatus).length,
    noStock: raws.filter(r => r.stockKg == null && r.productCount > 0).length,
  };
  const th = (key: SortKey, label: string, cls = "") => (
    <th
      className={`sortable ${cls}`}
      onClick={() =>
        setSort(s => ({
          key,
          dir: s.key === key ? (s.dir === 1 ? -1 : 1) : key === "namePl" || key === "ean" ? 1 : -1,
        }))
      }
    >
      <span>
        {label}
        {sort.key === key && (sort.dir === 1 ? <ChevronUp size={12} /> : <ChevronDown size={12} />)}
      </span>
    </th>
  );
  const doExport = async () => {
    const r = await exportQuery.refetch();
    if (r.data) downloadText(`produkty-${new Date().toISOString().slice(0, 10)}.csv`, r.data);
  };

  return (
    <main className="sales-page products-page">
      <header className="sales-head">
        <div>
          <h1>Menedżer produktów</h1>
          <p>
            <b>{counts.active}</b> aktywnych · {counts.fba} na FBA ·{" "}
            <b className={counts.blocked ? "warn-txt" : ""}>{counts.blocked}</b> wstrzymanych ·{" "}
            {raws.length} surowców
          </p>
        </div>
        <div className="sales-head-actions">
          <button className="sc-chip" onClick={doExport}>
            <Download size={14} />
            Eksport CSV
          </button>
          {can(["biuro"]) && (
            <button className="sc-chip" onClick={() => setImporting(true)}>
              <Upload size={14} />
              Import CSV
            </button>
          )}
          {can(["biuro"]) ? (
            <button className="button primary small" onClick={() => setAdding({ ...emptyDraft })}>
              <Plus size={14} />
              Dodaj produkt
            </button>
          ) : (
            <span className="role-note">
              <Lock size={13} />
              Podgląd: {role} – edycja produktów tylko dla biura
            </span>
          )}
        </div>
      </header>

      <div className="seg pm-tabs" role="group">
        <button className={tab === "produkty" ? "on" : ""} onClick={() => setTab("produkty")}>
          <Package size={14} />
          Produkty
        </button>
        <button className={tab === "surowce" ? "on" : ""} onClick={() => setTab("surowce")}>
          <FlaskConical size={14} />
          Surowce
        </button>
      </div>

      {tab === "produkty" ? (
        <>
          <div className="sales-filters">
            <div className="sales-search">
              <Search size={15} />
              <input
                value={q}
                onChange={e => setQ(e.target.value)}
                placeholder="Szukaj: nazwa PL/DE, EAN, surowiec, notatka…"
              />
              {q && (
                <button onClick={() => setQ("")} aria-label="Wyczyść">
                  <X size={13} />
                </button>
              )}
            </div>
            <div className="seg" role="group" aria-label="Kanał">
              {(
                [
                  ["all", "Wszystkie"],
                  ["fba", "FBA"],
                  ["fbm", "FBM"],
                ] as const
              ).map(([k, l]) => (
                <button key={k} className={channel === k ? "on" : ""} onClick={() => setChannel(k)}>
                  {l}
                </button>
              ))}
            </div>
            <div className="seg" role="group" aria-label="Status">
              <button
                className={status === "active" ? "on" : ""}
                onClick={() => setStatus("active")}
              >
                Aktywne
              </button>
              <button
                className={status === "archived" ? "on" : ""}
                onClick={() => setStatus("archived")}
              >
                Archiwum ({counts.archived})
              </button>
            </div>
            <select
              className="sc-select"
              value={issue}
              onChange={e => setIssue(e.target.value)}
              aria-label="Braki w danych"
            >
              <option value="">Braki w danych: wszystkie produkty</option>
              <option value="any">
                Do uzupełnienia – bez stanów surowca ({issueCounts.any ?? 0})
              </option>
              {Object.entries(ISSUE).map(([k, l]) => (
                <option key={k} value={k}>
                  {l} ({issueCounts[k] ?? 0})
                </option>
              ))}
            </select>
          </div>
          <section className="sc-widget sales-table-wrap">
            {listQuery.isLoading ? (
              <Skeleton />
            ) : (
              <WideTable label="Produkty">
                <table className="sales-table pm-table m-cards">
                  <thead>
                    <tr>
                      <th title="Kategoria sprzedaży: A – najważniejsze … D – najmniejsza sprzedaż">
                        Kategoria
                      </th>
                      {th("namePl", "Produkt · nazwa DE · EAN")}
                      <th>Kanały sprzedaży</th>
                      <th className="num">Waga 1 szt.</th>
                      <th className="num">Szt. w kartonie</th>
                      <th className="num">Kartonów na palecie</th>
                      <th>Surowiec</th>
                      {th("sales", "Sprzedaż 30 dni (szt.)", "num")}
                      {th("trend", "Trend 6 mies. · zmiana m/m")}
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.map(p => (
                      <tr
                        key={p.id}
                        className={p.orderBlocked ? "blocked" : ""}
                        onClick={() => setOpenId(p.id)}
                        tabIndex={0}
                        onKeyDown={e => {
                          if (e.key === "Enter") setOpenId(p.id);
                        }}
                      >
                        <td className="cats">
                          <CatPair fba={p.catFba} fbm={p.catFbm} />
                        </td>
                        <td>
                          <ProductName pl={p.namePl} de={p.nameDe} ean={p.ean} />
                          <span className="prod-flags">
                            {p.nextReminder && (
                              <span
                                className={`rem-chip ${p.nextReminder.dueDate <= todayIso() ? "due" : ""}`}
                                title={`Przypomnienie ${p.nextReminder.dueDate}${p.nextReminder.note ? `: ${p.nextReminder.note}` : ""}`}
                              >
                                <AlarmClock size={11} />
                                {new Date(`${p.nextReminder.dueDate}T00:00:00`).toLocaleDateString(
                                  "pl-PL",
                                  { day: "2-digit", month: "2-digit" }
                                )}
                              </span>
                            )}
                            {p.orderBlocked && (
                              <span className="block-chip" title={p.orderBlockReason ?? ""}>
                                <Ban size={11} />
                                Nie zamawiamy{p.orderBlockReason ? `: ${p.orderBlockReason}` : ""}
                              </span>
                            )}
                            {p.notes && (
                              <span className="note-chip" title={p.notes}>
                                <StickyNote size={11} />
                                {p.notes.length > 42 ? `${p.notes.slice(0, 42)}…` : p.notes}
                              </span>
                            )}
                            {p.issues.filter(i => i !== "noRawStock").length > 0 && (
                              <span
                                className="issue-dot"
                                title={p.issues.map(i => ISSUE[i]).join(", ")}
                              >
                                {p.issues.filter(i => i !== "noRawStock").length}
                              </span>
                            )}
                          </span>
                        </td>
                        <td>
                          <span className="ch-chips">
                            {p.channelFba && <span className="ch-chip fba">FBA</span>}
                            {p.channelFbm && <span className="ch-chip fbm">FBM</span>}
                          </span>
                        </td>
                        <td className="num">{weightTxt(p.unitWeightG)}</td>
                        <td className="num">{fmt(p.cartonQty)}</td>
                        <td className="num">{fmt(p.cartonsPerPallet)}</td>
                        <td>
                          {p.rawMaterial ? (
                            <>
                              <span className="raw-name">{p.rawMaterial.name}</span>
                              {p.rawMaterial.sharedWith ? (
                                <small className="prod-ean">
                                  wspólny z {p.rawMaterial.sharedWith} prod.
                                </small>
                              ) : null}
                            </>
                          ) : (
                            <span className="warn-txt small">nie przypisano</span>
                          )}
                        </td>
                        <td className="num strong">
                          {p.salesFba30 == null ? (
                            <span className="muted">—</span>
                          ) : (
                            fmt(p.salesFba30 + (p.salesFbm30 ?? 0))
                          )}
                        </td>
                        <td>
                          <Spark values={p.spark} months={months} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {!filtered.length && (
                  <div className="sc-empty">Brak produktów dla wybranych filtrów.</div>
                )}
              </WideTable>
            )}
          </section>
        </>
      ) : (
        <RawConfigTab raws={raws} products={all} statuses={statuses} />
      )}

      {openId != null && (
        <ProductCard
          id={openId}
          raws={raws}
          reasons={reasons}
          statuses={statuses}
          onClose={() => setOpenId(null)}
        />
      )}
      {adding && (
        <div className="modal-backdrop" onClick={() => setAdding(null)}>
          <div
            className="modal-card wide"
            onClick={e => e.stopPropagation()}
            role="dialog"
            aria-label="Nowy produkt"
          >
            <header>
              <h3>Nowy produkt</h3>
              <button
                className="sc-icon-btn"
                onClick={() => setAdding(null)}
                aria-label="Zamknij okno"
              >
                <X size={16} />
              </button>
            </header>
            <ProductForm
              draft={adding}
              setDraft={setAdding}
              raws={raws}
              disabled={create.isPending}
              isNew
            />
            {adding.ean.trim() && all.some(p => p.ean === adding.ean.trim()) && (
              <div className="pc-issues">
                <AlertCircle size={14} />
                Produkt z tym EAN już istnieje.
              </div>
            )}
            {adding.namePl.trim() &&
              all.some(p => normName(p.namePl) === normName(adding.namePl)) && (
                <div className="pc-issues">
                  <AlertCircle size={14} />
                  Produkt o tej nazwie już jest w bazie – sprawdź, czy to nie duplikat.
                </div>
              )}
            <div className="pc-actions">
              <span className="pf-optional">
                Wystarczy nazwa albo EAN – resztę uzupełnisz później w karcie produktu.
              </span>
              <button className="sc-chip" onClick={() => setAdding(null)}>
                Anuluj
              </button>
              <button
                className="button primary small"
                disabled={create.isPending || (!adding.namePl.trim() && !adding.ean.trim())}
                onClick={() => create.mutate(draftToInput(adding, true))}
              >
                <Plus size={14} />
                Dodaj produkt
              </button>
            </div>
          </div>
        </div>
      )}
      {importing && <ImportDialog onClose={() => setImporting(false)} />}
    </main>
  );
}
