import { useEffect, useMemo, useRef, useState } from "react";
import { useSearch } from "wouter";
import { toast } from "sonner";
import type { inferRouterOutputs } from "@trpc/server";
import type { AppRouter } from "../../../server/routers";
import { trpc } from "@/lib/trpc";
import { useRole } from "@/hooks/useRole";
import { Skeleton } from "@/components/Skeleton";
import { SignedAs, useRequireName } from "@/pages/orders/shared";
import { ChecksTab } from "@/pages/ExpiryCheck";
import {
  CalendarClock,
  Check,
  ClipboardCheck,
  ExternalLink,
  Info,
  ListChecks,
  MessageSquareText,
  PackagePlus,
  RefreshCw,
  ScanBarcode,
  Search,
  Settings2,
  Undo2,
  Upload,
} from "lucide-react";
import {
  EXPIRY_ORDER,
  EXPIRY_STATUS,
  daysLeft,
  daysText,
  expiryStatus,
  formatDateTyping,
  parseExpiry,
  plDate,
  type ExpiryStatus,
} from "@shared/expiry";

type Out = inferRouterOutputs<AppRouter>["batches"];
type Batch = Out["list"]["batches"][number];
type Product = { ean: string; namePl: string; outside?: boolean };
type Tab = "przyjecie" | "lista" | "kontrole" | "raport" | "import";

const fmt = (n: number) => n.toLocaleString("pl-PL");
const fmtQty = (n: number | null) => (n == null ? "—" : `${fmt(n)} szt.`);
const sumQty = (rows: Array<{ qty: number | null }>) => rows.reduce((a, b) => a + (b.qty ?? 0), 0);
const longDate = (iso: string) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString("pl-PL", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
const partie = (n: number) =>
  n === 1
    ? "partia"
    : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20)
      ? "partie"
      : "partii";
const NOTE_MAX = 300;

export function ExpiryPill({ status, days }: { status: ExpiryStatus; days?: number }) {
  return (
    <span className={`exp-pill s-${status}`}>
      <i />
      {days == null ? EXPIRY_STATUS[status].label : daysText(days)}
    </span>
  );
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
    const t = (s.get("tab") === "kontrola" ? "kontrole" : s.get("tab")) as Tab | null;
    if (t && ["przyjecie", "lista", "kontrole", "raport", "import"].includes(t)) setTab(t);
    const f = s.get("status") as ExpiryStatus | null;
    if (f && f in EXPIRY_STATUS) {
      setStatusFilter(f);
      setTab("lista");
    }
  }, [search]);
  useEffect(() => {
    if (!canEdit && (tab === "przyjecie" || tab === "import")) setTab("lista");
  }, [canEdit, tab]);

  const sum = list.data?.summary;
  const overview = trpc.expiryChecks.overview.useQuery(undefined, { staleTime: 20_000 });
  const openCheck = overview.data?.open;
  return (
    <main className="sales-page expiry-page">
      <header className="sales-head">
        <div>
          <h1>Terminy ważności</h1>
          <SheetLine />
        </div>
        <div className="sales-head-actions">
          {canEdit && <SheetSync />}
          {canEdit && <SignedAs />}
        </div>
      </header>

      {!canEdit && (
        <div className="exp-readonly">
          <Info size={15} />
          Podgląd: terminy wpisuje i poprawia Magazyn albo Biuro. Twoja rola („{role}”) widzi listę
          i raport.
        </div>
      )}

      <div className="exp-tiles">
        {EXPIRY_ORDER.map(k => (
          <button
            key={k}
            className={`exp-tile s-${k} ${statusFilter === k && tab === "lista" ? "on" : ""}`}
            onClick={() => {
              setStatusFilter(k);
              setTab("lista");
            }}
          >
            <i />
            <span>{EXPIRY_STATUS[k].label}</span>
            <b>{sum ? sum[k].batches : "–"}</b>
            <small>
              {sum
                ? `${partie(sum[k].batches)}${sum[k].qty ? ` · ${fmt(sum[k].qty)} szt.` : ""}`
                : " "}
            </small>
          </button>
        ))}
      </div>

      <div className="seg pm-tabs" role="group">
        {canEdit && (
          <button className={tab === "przyjecie" ? "on" : ""} onClick={() => setTab("przyjecie")}>
            <ScanBarcode size={14} />
            Przyjęcie
          </button>
        )}
        <button className={tab === "lista" ? "on" : ""} onClick={() => setTab("lista")}>
          <ListChecks size={14} />
          Lista partii{list.data && <em className="exp-tab-count">{list.data.batches.length}</em>}
        </button>
        <button className={tab === "kontrole" ? "on" : ""} onClick={() => setTab("kontrole")}>
          <ClipboardCheck size={14} />
          Kontrole
          {openCheck && (
            <em className="exp-tab-count open">
              w toku {openCheck.summary.checked}/{openCheck.summary.total}
            </em>
          )}
        </button>
        <button className={tab === "raport" ? "on" : ""} onClick={() => setTab("raport")}>
          <CalendarClock size={14} />
          Raport
        </button>
        {canEdit && (
          <button className={tab === "import" ? "on" : ""} onClick={() => setTab("import")}>
            <Upload size={14} />
            Wklej listę
          </button>
        )}
      </div>

      {list.isLoading || !list.data ? (
        <Skeleton />
      ) : (
        <>
          {tab === "przyjecie" && canEdit && (
            <Intake
              batches={list.data.batches}
              catalog={catalog.data ?? []}
              today={list.data.today}
            />
          )}
          {tab === "lista" && (
            <Control
              batches={list.data.batches}
              canEdit={canEdit}
              status={statusFilter}
              setStatus={setStatusFilter}
            />
          )}
          {tab === "kontrole" && <ChecksTab canEdit={canEdit} />}
          {tab === "raport" && <Report batches={list.data.batches} today={list.data.today} />}
          {tab === "import" && canEdit && <Import />}
        </>
      )}
    </main>
  );
}

/* ---------- Przyjęcie: skan EAN → data → (ilość, uwagi) ---------- */
type SessionRow = {
  key: number;
  name: string;
  ean: string;
  expDate: string;
  qty: number | null;
  note: string | null;
  merged: boolean;
  total: number | null;
};
function Intake({
  batches,
  catalog,
  today,
}: {
  batches: Batch[];
  catalog: Product[];
  today: string;
}) {
  const utils = trpc.useUtils();
  const requireName = useRequireName();
  const [ean, setEan] = useState("");
  const [product, setProduct] = useState<Product | null>(null);
  const [nameQ, setNameQ] = useState("");
  const [unknown, setUnknown] = useState(false);
  const [date, setDate] = useState("");
  const [qty, setQty] = useState("");
  const [note, setNote] = useState("");
  const [session, setSession] = useState<SessionRow[]>([]);
  const eanRef = useRef<HTMLInputElement>(null),
    nameRef = useRef<HTMLInputElement>(null),
    dateRef = useRef<HTMLInputElement>(null),
    qtyRef = useRef<HTMLInputElement>(null);
  const byEan = useMemo(() => new Map(catalog.map(p => [p.ean, p])), [catalog]);
  const parsed = parseExpiry(date);
  const add = trpc.batches.add.useMutation({ onError: e => toast.error(e.message) });

  // Fokus przechodzi sam: po skanie do daty, przy nieznanym kodzie do wyszukiwania po nazwie, po zapisie z powrotem do EAN.
  const [focusTo, setFocusTo] = useState<"ean" | "name" | "date" | "qty" | null>("ean");
  useEffect(() => {
    if (!focusTo) return;
    ({ ean: eanRef, name: nameRef, date: dateRef, qty: qtyRef })[focusTo].current?.focus();
    setFocusTo(null);
  }, [focusTo, unknown, product]);
  const pick = (p: Product) => {
    setProduct(p);
    setEan(p.ean);
    setUnknown(false);
    setNameQ("");
    setFocusTo("date");
  };
  const pickOutside = () => {
    const code = ean.trim().replace(/\s/g, "");
    if (!/^\d{6,14}$/.test(code)) {
      toast.error("EAN to 6–14 cyfr");
      setFocusTo("ean");
      return;
    }
    pick({ ean: code, namePl: nameQ.trim(), outside: true });
  };
  const scan = () => {
    const code = ean.trim().replace(/\s/g, "");
    if (!code) return;
    const p = byEan.get(code);
    if (p) pick(p);
    else {
      setProduct(null);
      setUnknown(true);
      setFocusTo("name");
    }
  };
  const nameHits = useMemo(() => {
    const q = nameQ.trim().toLocaleLowerCase("pl-PL");
    if (q.length < 2) return [];
    return catalog
      .filter(p => `${p.namePl} ${p.ean}`.toLocaleLowerCase("pl-PL").includes(q))
      .slice(0, 5);
  }, [nameQ, catalog]);
  const reset = () => {
    setEan("");
    setProduct(null);
    setUnknown(false);
    setNameQ("");
    setDate("");
    setQty("");
    setNote("");
    setFocusTo("ean");
  };
  const save = () => {
    const who = requireName();
    if (!who) return;
    if (!product) {
      toast.error("Najpierw zeskanuj produkt");
      setFocusTo("ean");
      return;
    }
    if (!parsed) {
      toast.error("Wpisz pełną datę ważności, np. 31.12.2026");
      setFocusTo("date");
      return;
    }
    const n = qty === "" ? null : Number(qty);
    if (n !== null && (!Number.isInteger(n) || n <= 0)) {
      toast.error("Ilość musi być większa od zera – albo zostaw puste");
      setFocusTo("qty");
      return;
    }
    const noteText = note.trim() || null;
    add.mutate(
      {
        ean: product.ean,
        name: product.outside ? product.namePl : null,
        expDate: parsed,
        qty: n,
        note: noteText,
        who,
      },
      {
        onSuccess: r => {
          setSession(s =>
            [
              {
                key: Date.now(),
                name: product.namePl,
                ean: product.ean,
                expDate: parsed,
                qty: n,
                note: noteText,
                merged: r.merged,
                total: r.qty,
              },
              ...s,
            ].slice(0, 30)
          );
          toast.success(
            r.merged
              ? `Dopisano do istniejącej partii ${plDate(parsed)}${r.qty != null ? ` (razem ${r.qty} szt.)` : ""}`
              : `Zapisano: ${product.namePl}, ${plDate(parsed)}${n != null ? `, ${n} szt.` : ""}`
          );
          utils.batches.list.invalidate();
          utils.dashboardExtra.get.invalidate();
          reset();
        },
      }
    );
  };
  const stock = product ? batches.filter(b => b.ean === product.ean) : [];
  const preview = parsed ? daysLeft(parsed, today) : null;
  const enterTo = (fn: () => void) => (e: React.KeyboardEvent) => {
    if (e.key === "Enter") {
      e.preventDefault();
      fn();
    }
  };

  return (
    <>
      <section className="sc-widget exp-scan">
        <div className="exp-scan-grid">
          <label className="exp-field ean">
            <span>Kod EAN – zeskanuj</span>
            <input
              ref={eanRef}
              value={ean}
              inputMode="numeric"
              placeholder="Zeskanuj kod…"
              onChange={e => {
                setEan(e.target.value);
                setProduct(null);
                setUnknown(false);
              }}
              onKeyDown={enterTo(scan)}
            />
          </label>
          <div className="exp-field prod">
            <span>Produkt</span>
            {product ? (
              <div className={`exp-prod ${product.outside ? "outside" : ""}`}>
                <b>{product.namePl}</b>
                <small>
                  EAN {product.ean}
                  {product.outside ? " · spoza Menedżera produktów" : ""}
                </small>
              </div>
            ) : unknown ? (
              <div className="exp-find">
                <input
                  ref={nameRef}
                  value={nameQ}
                  placeholder="Tego EAN nie ma w Menedżerze – wpisz nazwę produktu"
                  onChange={e => setNameQ(e.target.value)}
                  onKeyDown={enterTo(() => {
                    if (nameQ.trim().length >= 2) pickOutside();
                  })}
                />
                {nameQ.trim().length >= 2 && (
                  <div className="exp-hits">
                    <button className="exp-hit-new" onClick={pickOutside}>
                      <PackagePlus size={14} />
                      <span>
                        <b>
                          Zapisz pod EAN {ean.trim()} jako „{nameQ.trim()}”
                        </b>
                        <small>
                          nowy produkt albo zmieniony EAN – nie musi być w Menedżerze (Enter)
                        </small>
                      </span>
                    </button>
                    {nameHits.map(p => (
                      <button key={p.ean} onClick={() => pick(p)}>
                        <b>{p.namePl}</b>
                        <small>z Menedżera · {p.ean}</small>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div className="exp-prod empty">Nazwa uzupełni się po skanie</div>
            )}
          </div>
          <label className="exp-field date">
            <span>Data ważności</span>
            <input
              ref={dateRef}
              value={date}
              inputMode="numeric"
              placeholder="DD.MM.RRRR"
              onChange={e => setDate(formatDateTyping(e.target.value))}
              onKeyDown={enterTo(() => {
                if (parsed) setFocusTo("qty");
                else toast.error("Wpisz pełną datę, np. 31.12.2026");
              })}
            />
          </label>
          <label className="exp-field qty">
            <span>
              Ilość szt. <em>(opcjonalnie)</em>
            </span>
            <input
              ref={qtyRef}
              value={qty}
              inputMode="numeric"
              placeholder="—"
              onChange={e => setQty(e.target.value.replace(/\D/g, ""))}
              onKeyDown={enterTo(save)}
            />
          </label>
          <label className="exp-field note">
            <span>
              Uwagi <em>(opcjonalnie)</em>
            </span>
            <input
              value={note}
              maxLength={NOTE_MAX}
              placeholder="np. promka do 31.12 – potem RW"
              onChange={e => setNote(e.target.value)}
              onKeyDown={enterTo(save)}
            />
          </label>
          <button className="button primary exp-save" disabled={add.isPending} onClick={save}>
            <Check size={15} />
            Zapisz
          </button>
        </div>
        <div className="exp-hint">
          {parsed && preview != null ? (
            <>
              <ExpiryPill status={expiryStatus(preview)} days={preview} />
              <span>{longDate(parsed)}</span>
            </>
          ) : date ? (
            <span className="exp-note">
              Wpisz pełną datę z opakowania, np. <b>31.12.2026</b> – kropki dopiszą się same.
            </span>
          ) : (
            <span className="exp-note">
              Skaner wpisze kod i Enter → data ważności → Enter → (ilość) → Enter. Ilość wpisuj, gdy
              produkt ma kilka różnych terminów.
            </span>
          )}
        </div>
        {stock.length > 0 && (
          <div className="exp-stock">
            <span>Ten produkt ma już terminy:</span>
            {stock.map(b => (
              <span key={b.id} className="exp-chip">
                <ExpiryPill status={b.status} />
                {plDate(b.expDate)}
                {b.qty != null && (
                  <>
                    {" "}
                    · <b>{fmt(b.qty)} szt.</b>
                  </>
                )}
              </span>
            ))}
          </div>
        )}
      </section>

      <section className="sc-widget">
        <header>
          <h3>Dodane w tej sesji</h3>
          {session.length > 0 && (
            <span className="sc-muted small">
              {session.length} {session.length === 1 ? "wpis" : "wpisów"}
            </span>
          )}
        </header>
        {session.length ? (
          <div className="table-scroll">
            <table className="sc-table">
              <thead>
                <tr>
                  <th>Produkt</th>
                  <th>Data ważności</th>
                  <th className="num">Ilość</th>
                  <th>Uwagi</th>
                </tr>
              </thead>
              <tbody>
                {session.map(s => {
                  const d = daysLeft(s.expDate, today);
                  return (
                    <tr key={s.key}>
                      <td>
                        <b>{s.name}</b>
                        <small className="prod-ean"> {s.ean}</small>
                      </td>
                      <td className="nowrap">
                        <ExpiryPill status={expiryStatus(d)} /> {plDate(s.expDate)}
                      </td>
                      <td className="num">
                        {s.qty != null ? `+${fmt(s.qty)}` : "—"}
                        {s.merged && (
                          <small className="prod-ean">
                            {" "}
                            dopisane do istniejącej
                            {s.total != null ? ` (razem ${fmt(s.total)})` : ""}
                          </small>
                        )}
                      </td>
                      <td className="small">{s.note ?? ""}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="sc-empty">
            <ScanBarcode size={20} />
            <span>
              Zeskanuj pierwszy produkt. Ta sama data przy tym samym produkcie dopisuje się do
              istniejącej partii.
            </span>
          </div>
        )}
      </section>
    </>
  );
}

/* ---------- Lista partii (przegląd i poprawki na bieżąco; comiesięczne sprawdzenie robi się w „Kontrole”) ---------- */
function Control({
  batches,
  canEdit,
  status,
  setStatus,
}: {
  batches: Batch[];
  canEdit: boolean;
  status: ExpiryStatus | "";
  setStatus: (s: ExpiryStatus | "") => void;
}) {
  const [q, setQ] = useState("");
  const [onlyUnchecked, setOnlyUnchecked] = useState(false);
  const rows = useMemo(() => {
    const s = q.trim().toLocaleLowerCase("pl-PL");
    return batches.filter(
      b =>
        (!s ||
          b.ean.includes(s) ||
          b.name.toLocaleLowerCase("pl-PL").includes(s) ||
          (b.note ?? "").toLocaleLowerCase("pl-PL").includes(s)) &&
        (!status || b.status === status) &&
        (!onlyUnchecked || !b.checkedNow)
    );
  }, [batches, q, status, onlyUnchecked]);
  const tableRef = useRef<HTMLTableSectionElement>(null);
  const focusQty = (id?: number) =>
    setTimeout(() => {
      const el = id
        ? tableRef.current?.querySelector<HTMLInputElement>(`tr[data-id="${id}"] .qty-input`)
        : tableRef.current?.querySelector<HTMLInputElement>(".qty-input");
      el?.focus();
      el?.select();
    }, 30);

  return (
    <>
      <div className="sales-filters">
        <div className="sales-search">
          <Search size={15} />
          <input
            value={q}
            onChange={e => setQ(e.target.value)}
            placeholder="Zeskanuj EAN, wpisz nazwę albo słowo z uwag…"
            onKeyDown={e => {
              if (e.key === "Enter") {
                e.preventDefault();
                focusQty();
              }
            }}
          />
        </div>
        <select value={status} onChange={e => setStatus(e.target.value as ExpiryStatus | "")}>
          <option value="">Wszystkie terminy</option>
          {EXPIRY_ORDER.map(k => (
            <option key={k} value={k}>
              {EXPIRY_STATUS[k].label}
            </option>
          ))}
        </select>
        <label className="exp-check">
          <input
            type="checkbox"
            checked={onlyUnchecked}
            onChange={e => setOnlyUnchecked(e.target.checked)}
          />
          niesprawdzane w tym miesiącu
        </label>
      </div>
      <section className="sc-widget">
        <p className="exp-note small exp-list-help">
          {canEdit ? (
            <>
              Wszystkie partie z terminami. Poprawiasz na bieżąco: ilość (Enter), datę i uwagę –
              kliknięciem. „Zeszło” albo ilość 0 usuwa partię. Comiesięczne sprawdzenie całej listy
              robisz w zakładce <b>Kontrole</b>.
            </>
          ) : (
            "Wszystkie partie z terminami, od najkrótszego."
          )}
        </p>
        {rows.length ? (
          <div className="table-scroll">
            <table className="sales-table exp-table">
              <thead>
                <tr>
                  <th>Termin</th>
                  <th>Produkt</th>
                  <th>Data ważności</th>
                  <th className="num">Ilość szt.</th>
                  <th>Uwagi</th>
                  <th>Ostatnia kontrola</th>
                  {canEdit && (
                    <th>
                      <span className="sr-only">Zaznacz</span>
                    </th>
                  )}
                </tr>
              </thead>
              <tbody ref={tableRef}>
                {rows.map((b, i) => (
                  <ControlRow
                    key={b.id}
                    b={b}
                    canEdit={canEdit}
                    onNext={() => focusQty(rows[i + 1]?.id)}
                  />
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="sc-empty">
            <ClipboardCheck size={20} />
            <span>
              {batches.length
                ? "Brak partii dla tych filtrów."
                : "Nie ma jeszcze żadnych partii – dodaj je w „Przyjęcie” albo wczytaj z arkusza."}
            </span>
          </div>
        )}
      </section>
    </>
  );
}

function ControlRow({ b, canEdit, onNext }: { b: Batch; canEdit: boolean; onNext: () => void }) {
  const utils = trpc.useUtils();
  const requireName = useRequireName();
  const [val, setVal] = useState<string | null>(null);
  const [dateEdit, setDateEdit] = useState<string | null>(null);
  const [noteEdit, setNoteEdit] = useState<string | null>(null);
  const inv = () => {
    utils.batches.list.invalidate();
    utils.dashboardExtra.get.invalidate();
  };
  const restore = trpc.batches.restore.useMutation({
    onSuccess: () => {
      toast.success("Przywrócono partię");
      inv();
    },
    onError: e => toast.error(e.message),
  });
  const undo = (who: string) => ({
    label: "Cofnij",
    onClick: () =>
      restore.mutate({
        ean: b.ean,
        name: b.inCatalog ? null : b.name,
        expDate: b.expDate,
        qty: b.qty,
        note: b.note,
        who,
      }),
  });
  const setQty = trpc.batches.setQty.useMutation({
    onSuccess: (r, v) => {
      setVal(null);
      inv();
      if (r.removed)
        toast.success(`Zeszło: ${b.name} ${plDate(b.expDate)}`, { action: undo(v.who) });
    },
    onError: e => toast.error(e.message),
  });
  const remove = trpc.batches.remove.useMutation({
    onSuccess: (_r, v) => {
      inv();
      toast.success(`Zeszło: ${b.name} ${plDate(b.expDate)}`, { action: undo(v.who) });
    },
    onError: e => toast.error(e.message),
  });
  const setDate = trpc.batches.setDate.useMutation({
    onSuccess: r => {
      setDateEdit(null);
      inv();
      toast.success(
        r.merged ? "Data poprawiona – połączono z istniejącą partią" : "Data poprawiona"
      );
    },
    onError: e => toast.error(e.message),
  });
  const setNote = trpc.batches.setNote.useMutation({
    onSuccess: () => {
      setNoteEdit(null);
      inv();
    },
    onError: e => toast.error(e.message),
  });
  const confirm = () => {
    const who = requireName();
    if (!who) return;
    const n = val === null ? b.qty : val === "" ? null : Number(val);
    if (n !== null && (!Number.isInteger(n) || n < 0)) {
      toast.error("Wpisz poprawną ilość");
      return;
    }
    setQty.mutate({ id: b.id, qty: n, who });
  };
  const saveDate = () => {
    if (dateEdit === null) return;
    const iso = parseExpiry(dateEdit);
    if (!iso) {
      toast.error("Wpisz pełną datę, np. 31.12.2026");
      return;
    }
    const who = requireName();
    if (!who) return;
    if (iso === b.expDate) {
      setDateEdit(null);
      return;
    }
    setDate.mutate({ id: b.id, expDate: iso, who });
  };
  const saveNote = () => {
    if (noteEdit === null) return;
    if (noteEdit.trim() === (b.note ?? "")) {
      setNoteEdit(null);
      return;
    }
    const who = requireName();
    if (!who) return;
    setNote.mutate({ id: b.id, note: noteEdit.trim(), who });
  };
  const shown = val ?? (b.qty == null ? "" : String(b.qty));
  const dirty = val !== null && (val === "" ? null : Number(val)) !== b.qty;
  return (
    <tr data-id={b.id} className={b.checkedNow ? "exp-done" : ""}>
      <td>
        <ExpiryPill status={b.status} days={b.days} />
      </td>
      <td>
        <b>{b.name}</b>
        <small className="prod-ean">
          EAN {b.ean}
          {b.archived ? " · produkt zarchiwizowany" : ""}
          {!b.inCatalog && <span className="exp-outside">spoza Menedżera</span>}
        </small>
      </td>
      <td className="nowrap">
        {canEdit && dateEdit !== null ? (
          <input
            className="exp-date-input"
            autoFocus
            inputMode="numeric"
            placeholder="DD.MM.RRRR"
            value={dateEdit}
            onChange={e => setDateEdit(formatDateTyping(e.target.value))}
            onBlur={saveDate}
            onKeyDown={e => {
              if (e.key === "Enter") saveDate();
              if (e.key === "Escape") setDateEdit(null);
            }}
          />
        ) : canEdit ? (
          <button
            className="exp-date-btn"
            title="Popraw datę"
            onClick={() => setDateEdit(plDate(b.expDate))}
          >
            {plDate(b.expDate)}
          </button>
        ) : (
          plDate(b.expDate)
        )}
      </td>
      <td className="num">
        {canEdit ? (
          <input
            className={`qty-input ${dirty ? "dirty" : ""}`}
            inputMode="numeric"
            placeholder="—"
            value={shown}
            onFocus={e => e.target.select()}
            onChange={e => setVal(e.target.value.replace(/\D/g, ""))}
            onKeyDown={e => {
              if (e.key === "Enter") {
                e.preventDefault();
                confirm();
                onNext();
              }
              if (e.key === "Escape") setVal(null);
            }}
            aria-label={`Ilość: ${b.name}`}
          />
        ) : (
          <b>{b.qty == null ? "—" : fmt(b.qty)}</b>
        )}
      </td>
      <td className="exp-note-cell">
        {canEdit && noteEdit !== null ? (
          <input
            className="exp-note-input"
            autoFocus
            maxLength={NOTE_MAX}
            value={noteEdit}
            placeholder="np. promka do 31.12 – potem RW"
            onChange={e => setNoteEdit(e.target.value)}
            onBlur={saveNote}
            onKeyDown={e => {
              if (e.key === "Enter") saveNote();
              if (e.key === "Escape") setNoteEdit(null);
            }}
          />
        ) : canEdit ? (
          <button
            className={`exp-note-btn ${b.note ? "" : "empty"}`}
            title="Dodaj lub popraw uwagę"
            onClick={() => setNoteEdit(b.note ?? "")}
          >
            {b.note || (
              <>
                <MessageSquareText size={13} />
                dodaj uwagę
              </>
            )}
          </button>
        ) : (
          <span className="small">{b.note ?? ""}</span>
        )}
      </td>
      <td className="small nowrap">
        {b.checkedDay ? (
          <>
            {b.checkedNow && <Check size={12} className="ok-ico" />}
            {plDate(b.checkedDay)}
            {b.checkedBy && <span className="exp-who"> · {b.checkedBy}</span>}
          </>
        ) : (
          <span className="sc-muted">—</span>
        )}
      </td>
      {canEdit && (
        <td>
          <div className="exp-actions">
            {dirty && (
              <button
                className="sc-chip"
                disabled={setQty.isPending}
                onClick={confirm}
                title="Zapisz ilość"
              >
                <Check size={13} />
                Zapisz
              </button>
            )}
            <button
              className="sc-chip danger"
              disabled={remove.isPending}
              onClick={() => {
                const who = requireName();
                if (who) remove.mutate({ id: b.id, who });
              }}
              title="Partia zeszła – usuń z listy"
            >
              Zeszło
            </button>
          </div>
        </td>
      )}
    </tr>
  );
}

/* ---------- Raport ---------- */
function Report({ batches }: { batches: Batch[]; today: string }) {
  const [horizon, setHorizon] = useState(60);
  const groups = useMemo(
    () =>
      EXPIRY_ORDER.map(k => ({
        k,
        rows: batches.filter(b => b.status === k && b.days <= horizon),
      })).filter(g => g.rows.length),
    [batches, horizon]
  );
  const groupInfo = (rows: Batch[]) => {
    const q = sumQty(rows);
    return `${rows.length} ${partie(rows.length)}${q ? `, ${fmt(q)} szt.` : ""}`;
  };
  return (
    <>
      <div className="sales-filters">
        <select value={horizon} onChange={e => setHorizon(Number(e.target.value))}>
          <option value={30}>Terminy do 30 dni</option>
          <option value={60}>Terminy do 60 dni</option>
          <option value={90}>Terminy do 90 dni</option>
          <option value={100000}>Wszystkie partie</option>
        </select>
        <span className="sc-muted small">Produkty po terminie są zawsze w raporcie.</span>
      </div>
      {groups.length ? (
        groups.map(g => (
          <section key={g.k} className="sc-widget exp-group">
            <header>
              <h3>
                <ExpiryPill status={g.k} />
              </h3>
              <span className="sc-muted small">{groupInfo(g.rows)}</span>
            </header>
            <div className="table-scroll">
              <table className="sc-table exp-report stack-sm">
                <thead>
                  <tr>
                    <th>Produkt</th>
                    <th>EAN</th>
                    <th>Data ważności</th>
                    <th>Ile dni</th>
                    <th className="num">Ilość</th>
                    <th>Uwagi</th>
                    <th>Ostatnia kontrola</th>
                  </tr>
                </thead>
                <tbody>
                  {g.rows.map(b => (
                    <tr key={b.id}>
                      <td>
                        <b>{b.name}</b>
                      </td>
                      <td className="muted">{b.ean}</td>
                      <td className="nowrap">{plDate(b.expDate)}</td>
                      <td className="nowrap">{daysText(b.days)}</td>
                      <td className="num">{fmtQty(b.qty)}</td>
                      <td className="small exp-note-col">{b.note ?? ""}</td>
                      <td className="small nowrap">
                        {b.checkedDay
                          ? `${plDate(b.checkedDay)}${b.checkedBy ? ` · ${b.checkedBy}` : ""}`
                          : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        ))
      ) : (
        <section className="sc-widget">
          <div className="sc-empty">
            <CalendarClock size={20} />
            <span>Brak partii w wybranym zakresie.</span>
          </div>
        </section>
      )}
    </>
  );
}

/* ---------- Połączony arkusz Google: informacja, odświeżanie, źródło ---------- */
const when = (iso: string) =>
  new Date(iso).toLocaleString("pl-PL", {
    day: "numeric",
    month: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
function SheetLine() {
  const st = trpc.batches.sheetStatus.useQuery(undefined, { staleTime: 30_000 });
  const d = st.data;
  return (
    <p>
      Arkusz <b>„{d?.lastSync?.title ?? "Daty ważności"}”</b>
      {d?.lastSync ? ` · odświeżono ${when(d.lastSync.at)}` : " · jeszcze nie odświeżany"}
      {d?.lastError ? (
        <span className="warn-txt"> · ostatnie odświeżenie nie powiodło się</span>
      ) : null}{" "}
      · partie od najkrótszego terminu
    </p>
  );
}
function SheetSync() {
  const utils = trpc.useUtils();
  const requireName = useRequireName();
  const { can } = useRole();
  const st = trpc.batches.sheetStatus.useQuery(undefined, { staleTime: 30_000 });
  const [open, setOpen] = useState(false);
  const [sheetId, setSheetId] = useState("");
  useEffect(() => {
    if (st.data) setSheetId(st.data.spreadsheetId);
  }, [st.data?.spreadsheetId]);
  const sync = trpc.batches.syncSheet.useMutation({
    onSuccess: r => {
      toast.success(
        r.added
          ? `Z arkusza dodano ${r.added} ${partie(r.added)}${r.notes ? `, uzupełniono ${r.notes} uwag` : ""}`
          : `Arkusz bez nowych partii${r.notes ? ` – uzupełniono ${r.notes} uwag` : ""}`,
        {
          description: r.outside
            ? `${r.outside} z EAN spoza Menedżera produktów – zapisane z EAN.`
            : undefined,
        }
      );
      utils.batches.invalidate();
      utils.dashboardExtra.get.invalidate();
    },
    onError: e => {
      toast.error(e.message);
      utils.batches.sheetStatus.invalidate();
    },
  });
  const save = trpc.batches.saveSheet.useMutation({
    onSuccess: () => {
      toast.success("Zapisano arkusz źródłowy");
      utils.batches.sheetStatus.invalidate();
    },
    onError: e => toast.error(e.message),
  });
  const d = st.data;
  return (
    <>
      <button
        className="sc-chip"
        disabled={sync.isPending}
        onClick={() => {
          const who = requireName();
          if (who) sync.mutate({ who });
        }}
      >
        <RefreshCw size={14} className={sync.isPending ? "spin" : ""} />
        {sync.isPending ? "Odświeżanie…" : "Odśwież z arkusza"}
      </button>
      <div className="sales-settings-wrap">
        <button
          className="sc-icon-btn"
          onClick={() => setOpen(v => !v)}
          aria-label="Arkusz źródłowy"
          title="Arkusz źródłowy"
        >
          <Settings2 size={15} />
        </button>
        {open && d && (
          <div className="sales-settings">
            <strong>Arkusz źródłowy</strong>
            <label>
              ID albo link arkusza Google
              <input
                value={sheetId}
                disabled={!can(["biuro"])}
                onChange={e => setSheetId(e.target.value)}
              />
            </label>
            <div className="sales-settings-row">
              {can(["biuro"]) && (
                <button
                  className="text-action"
                  onClick={() => save.mutate({ spreadsheetId: sheetId })}
                >
                  Zapisz
                </button>
              )}
              <a
                className="text-action"
                href={`https://docs.google.com/spreadsheets/d/${d.spreadsheetId}/edit`}
                target="_blank"
                rel="noreferrer"
              >
                Otwórz arkusz <ExternalLink size={12} />
              </a>
            </div>
            <p>
              Czytana jest pierwsza zakładka. Kolumny rozpoznawane po nagłówkach: <b>EAN / Kod</b>,{" "}
              <b>Data ważności</b>, <b>Ilość</b> (jeśli jest), <b>Uwagi</b> i pozostałe kolumny z
              tekstem.
            </p>
            <p>
              „Odśwież” dopisuje nowe partie i uzupełnia puste uwagi. Niczego nie usuwa i nie
              nadpisuje zmian z panelu; partie oznaczone „Zeszło” nie wracają.
            </p>
            <p className={d.hasCredentials ? "ok" : "warn"}>
              {d.hasCredentials
                ? "Klucz konta serwisowego: zapisany (z ustawień Arkusza Google)."
                : "Brak klucza konta serwisowego – wpisz go w Rejestrze zgłoszeń → ustawienia Arkusza Google."}
            </p>
            {d.serviceAccountEmail && (
              <p>
                Udostępnij arkusz (Wyświetlający) adresowi:
                <br />
                <b className="mono">{d.serviceAccountEmail}</b>
              </p>
            )}
            {d.lastSync && (
              <p>
                Ostatnio: {when(d.lastSync.at)} · zakładka „{d.lastSync.tab}” · nowe:{" "}
                {d.lastSync.added}, już były: {d.lastSync.existing}, bez daty: {d.lastSync.noDate}
                {d.lastSync.skippedDismissed
                  ? `, pominięte (Zeszło): ${d.lastSync.skippedDismissed}`
                  : ""}
              </p>
            )}
            {d.lastError && <p className="warn">Ostatni błąd: {d.lastError}</p>}
          </div>
        )}
      </div>
    </>
  );
}

/* ---------- Wklejenie listy (Google Sheets / Excel) ---------- */
function Import() {
  const utils = trpc.useUtils();
  const requireName = useRequireName();
  const [text, setText] = useState("");
  const imp = trpc.batches.import.useMutation({ onError: e => toast.error(e.message) });
  const [check, setCheck] = useState<Out["import"] | null>(null);
  const run = (dryRun: boolean) => {
    const who = requireName();
    if (!who) return;
    imp.mutate(
      { text, dryRun, who },
      {
        onSuccess: r => {
          if (dryRun) {
            setCheck(r);
            return;
          }
          toast.success(
            `Wczytano ${r.added} ${partie(r.added)}${r.notes ? `, uzupełniono ${r.notes} uwag` : ""}`
          );
          setCheck(null);
          setText("");
          utils.batches.list.invalidate();
          utils.dashboardExtra.get.invalidate();
        },
      }
    );
  };
  return (
    <section className="sc-widget exp-import">
      <header>
        <h3>Wklej listę z arkusza</h3>
      </header>
      <p className="exp-note">
        Połączony arkusz odświeżasz przyciskiem <b>„Odśwież z arkusza”</b> u góry – bez kopiowania.
        Tutaj możesz jednorazowo wkleić inną listę: zaznacz tabelę <b>razem z nagłówkiem</b>, Ctrl+C
        i wklej. Kolumny rozpoznam po nagłówkach: <b>EAN / Kod</b>, <b>Data ważności</b>,{" "}
        <b>Ilość</b> (jeśli jest) i <b>Uwagi</b>. Wiersze bez daty („-”) i opisy pod tabelą pominę.
      </p>
      <textarea
        value={text}
        onChange={e => {
          setText(e.target.value);
          setCheck(null);
        }}
        placeholder={
          "Lp.\tKod (EAN)\tData ważności\t…\tUwagi\n28\t4255751105566\t17.01.2027\t…\tpromka do 31.12 – potem RW"
        }
      />
      <div className="exp-import-actions">
        <button
          className="sc-chip"
          disabled={!text.trim() || imp.isPending}
          onClick={() => run(true)}
        >
          <Search size={14} />
          Sprawdź
        </button>
        <button
          className="button primary small"
          disabled={!check || (check.added === 0 && check.notes === 0) || imp.isPending}
          onClick={() => run(false)}
        >
          <Upload size={14} />
          Wczytaj {check ? `${check.added} ${partie(check.added)}` : ""}
        </button>
      </div>
      {check && (
        <div className="exp-import-result">
          <div className="exp-ready">
            <Check size={13} />
            <span>
              Nowe partie: <b>{check.added}</b>
              {check.notes ? (
                <>
                  {" "}
                  · uwagi do uzupełnienia: <b>{check.notes}</b>
                </>
              ) : null}
            </span>
          </div>
          {(check.existing > 0 || check.noDate > 0 || check.skippedDismissed > 0) && (
            <div className="exp-note small">
              Pominięte:{" "}
              {[
                check.existing && `${check.existing} już w panelu`,
                check.noDate && `${check.noDate} bez daty („-”)`,
                check.skippedDismissed &&
                  `${check.skippedDismissed} oznaczonych wcześniej „Zeszło”`,
              ]
                .filter(Boolean)
                .join(", ")}
              .
            </div>
          )}
          {check.outside.length > 0 && (
            <div className="exp-note small">
              <b>{check.outside.length}</b> z EAN spoza Menedżera produktów – zapiszą się z samym
              EAN{check.outside.some(o => o.name) ? " i nazwą z arkusza" : ""}:{" "}
              {check.outside
                .slice(0, 8)
                .map(o => o.ean)
                .join(", ")}
              {check.outside.length > 8 ? "…" : ""}
            </div>
          )}
          {check.past > 0 && (
            <div className="warn-box">
              W tym <b>{check.past}</b> {check.past === 1 ? "partia jest" : "partii jest"} już po
              terminie – po wczytaniu sprawdź je w „Lista partii” (np. jeśli RW jest zrobione,
              kliknij „Zeszło”).
            </div>
          )}
          {check.problems.length > 0 && (
            <div className="warn-box">
              <b>Wiersze do poprawy ({check.problems.length})</b>
              <ul>
                {check.problems.slice(0, 15).map(p => (
                  <li key={p.line}>
                    wiersz {p.line}: {p.reason} <small>({p.text})</small>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
      <p className="exp-note small">
        <Undo2 size={12} className="ok-ico" />
        Wczytane partie nie liczą się jako kontrola – pierwszą kontrolę robi magazyn w panelu.
        Partię dodaną przez pomyłkę usuniesz przyciskiem „Zeszło”.
      </p>
    </section>
  );
}
