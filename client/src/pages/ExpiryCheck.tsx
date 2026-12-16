import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useParams } from "wouter";
import { toast } from "sonner";
import type { inferRouterOutputs } from "@trpc/server";
import type { AppRouter } from "../../../server/routers";
import { trpc } from "@/lib/trpc";
import { useRole } from "@/hooks/useRole";
import { Skeleton } from "@/components/Skeleton";
import { SignedAs, useRequireName } from "@/pages/orders/shared";
import { ExpiryPill } from "@/pages/Expiry";
import {
  ArrowLeft,
  Check,
  CheckCheck,
  ClipboardCheck,
  Flag,
  Lock,
  MessageSquareText,
  Plus,
  Search,
  Trash2,
  Undo2,
  X,
} from "lucide-react";
import { daysLeft, expiryStatus, formatDateTyping, parseExpiry, plDate } from "@shared/expiry";

type Out = inferRouterOutputs<AppRouter>["expiryChecks"];
type CheckItem = Out["get"]["items"][number];
type Summary = Out["get"]["check"]["summary"];

const fmt = (n: number) => n.toLocaleString("pl-PL");
const when = (d: Date | string | null | undefined) =>
  d
    ? new Date(d).toLocaleString("pl-PL", {
        day: "numeric",
        month: "numeric",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      })
    : "—";
const MONTHS = [
  "styczeń",
  "luty",
  "marzec",
  "kwiecień",
  "maj",
  "czerwiec",
  "lipiec",
  "sierpień",
  "wrzesień",
  "październik",
  "listopad",
  "grudzień",
];
const monthName = (ym: string) => {
  const [y, m] = ym.split("-").map(Number);
  return `${MONTHS[m - 1]} ${y}`;
};
const RESULT: Record<string, { label: string; cls: string }> = {
  ok: { label: "OK", cls: "r-ok" },
  korekta: { label: "Poprawiona ilość", cls: "r-fix" },
  nowa_data: { label: "Nowa data", cls: "r-fix" },
  zeszlo: { label: "Zeszło", cls: "r-gone" },
  dodano: { label: "Dopisana", cls: "r-new" },
};

function SummaryChips({ s }: { s: Summary }) {
  return (
    <div className="chk-sum">
      <span className="r-ok">
        OK: <b>{s.ok}</b>
      </span>
      {s.korekta > 0 && (
        <span className="r-fix">
          poprawione ilości: <b>{s.korekta}</b>
        </span>
      )}
      {s.nowa_data > 0 && (
        <span className="r-fix">
          nowe daty: <b>{s.nowa_data}</b>
        </span>
      )}
      {s.zeszlo > 0 && (
        <span className="r-gone">
          zeszło: <b>{s.zeszlo}</b>
        </span>
      )}
      {s.dodano > 0 && (
        <span className="r-new">
          dopisane: <b>{s.dodano}</b>
        </span>
      )}
      {s.niesprawdzone > 0 && (
        <span className="r-none">
          niesprawdzone: <b>{s.niesprawdzone}</b>
        </span>
      )}
    </div>
  );
}

/* ---------- Zakładka „Kontrole” na stronie terminów ---------- */
export function ChecksTab({ canEdit }: { canEdit: boolean }) {
  const [, navigate] = useLocation();
  const requireName = useRequireName();
  const list = trpc.expiryChecks.list.useQuery(undefined, { refetchInterval: 30_000 });
  const create = trpc.expiryChecks.create.useMutation({
    onSuccess: r => navigate(`/terminy/kontrola/${r.id}`),
    onError: e => toast.error(e.message),
  });
  const now = new Date();
  const month = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  const open = list.data?.find(c => c.status === "w_toku");
  const done = (list.data ?? []).filter(c => c.status === "zakonczona");
  const doneThisMonth = done.find(c => c.month === month);
  if (list.isLoading) return <Skeleton />;
  return (
    <>
      <section className="sc-widget chk-current">
        {open ? (
          <>
            <div className="chk-head">
              <div>
                <span className="ship-status st-prog">W toku</span>
                <h2>{open.title}</h2>
                <p className="exp-note small">
                  Założył(a) {open.createdBy ?? "—"} · {when(open.createdAt)}
                </p>
              </div>
              <Link href={`/terminy/kontrola/${open.id}`} className="button primary small">
                <ClipboardCheck size={14} />
                {canEdit ? "Kontynuuj kontrolę" : "Zobacz"}
              </Link>
            </div>
            <div className="chk-progress">
              <span className="exp-bar">
                <i
                  style={{
                    width: `${open.summary.total ? Math.round((open.summary.checked / open.summary.total) * 100) : 0}%`,
                  }}
                />
              </span>
              <span className="chk-progress-txt">
                <b>
                  {open.summary.checked} z {open.summary.total}
                </b>{" "}
                sprawdzone
              </span>
            </div>
          </>
        ) : (
          <div className="chk-head">
            <div>
              <h2>
                {doneThisMonth
                  ? `Kontrola za ${monthName(month)} zrobiona`
                  : `Kontrola za ${monthName(month)}`}
              </h2>
              <p className="exp-note small">
                {doneThisMonth
                  ? `Zakończył(a) ${doneThisMonth.finishedBy ?? "—"} · ${when(doneThisMonth.finishedAt)}. Możesz zrobić kolejną, jeśli trzeba.`
                  : "Lista obejmie wszystkie partie z terminami. Sprawdzasz po kolei albo „Zaznacz wszystkie → OK” i poprawiasz tylko to, co się nie zgadza."}
              </p>
            </div>
            {canEdit && (
              <button
                className="button primary small"
                disabled={create.isPending}
                onClick={() => {
                  const who = requireName();
                  if (who) create.mutate({ who });
                }}
              >
                <Plus size={14} />
                Nowa kontrola – {monthName(month)}
              </button>
            )}
          </div>
        )}
      </section>
      <section className="sc-widget">
        <header>
          <h3>Zakończone kontrole</h3>
          <span className="sc-muted small">{done.length ? `${done.length}` : ""}</span>
        </header>
        {done.length ? (
          <div className="table-scroll">
            <table className="sales-table chk-list m-cards">
              <thead>
                <tr>
                  <th>Kontrola</th>
                  <th>Zakończył(a)</th>
                  <th>Kiedy</th>
                  <th className="num">Partie</th>
                  <th>Wynik</th>
                </tr>
              </thead>
              <tbody>
                {done.map(c => (
                  <tr
                    key={c.id}
                    tabIndex={0}
                    onClick={() => navigate(`/terminy/kontrola/${c.id}`)}
                    onKeyDown={e => {
                      if (e.key === "Enter") navigate(`/terminy/kontrola/${c.id}`);
                    }}
                  >
                    <td>
                      <b className="ord-link">{c.title}</b>
                    </td>
                    <td>{c.finishedBy ?? "—"}</td>
                    <td className="nowrap small">{when(c.finishedAt)}</td>
                    <td className="num">{c.summary.total}</td>
                    <td>
                      <SummaryChips s={c.summary} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="sc-empty">
            <ClipboardCheck size={20} />
            <span>Jeszcze nie ma zakończonych kontroli.</span>
          </div>
        )}
      </section>
    </>
  );
}

/* ---------- Strona jednej kontroli: /terminy/kontrola/:id ---------- */
export default function ExpiryCheckPage() {
  const params = useParams<{ id: string }>();
  const checkId = Number(params.id);
  const [, navigate] = useLocation();
  const { can } = useRole();
  const canEdit = can(["biuro", "magazyn"]);
  const utils = trpc.useUtils();
  const requireName = useRequireName();
  const q = trpc.expiryChecks.get.useQuery({ id: checkId }, { refetchInterval: 20_000 });
  const [filter, setFilter] = useState<"todo" | "all" | "done">("todo");
  const finishedLoaded = q.data?.check.status === "zakonczona";
  useEffect(() => {
    if (finishedLoaded) setFilter("all");
  }, [finishedLoaded]);
  const [text, setText] = useState("");
  const [sel, setSel] = useState<Set<number>>(new Set());
  const [finishOpen, setFinishOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const inv = () => {
    utils.expiryChecks.invalidate();
    utils.batches.list.invalidate();
    utils.dashboardExtra.get.invalidate();
  };
  const ok = trpc.expiryChecks.ok.useMutation({
    onSuccess: r => {
      setSel(new Set());
      inv();
      toast.success(`Sprawdzone: ${r.done}`, {
        description: r.failed.length
          ? `${r.failed.length} pozycji nie ma już na liście terminów – zostały pominięte.`
          : undefined,
      });
    },
    onError: e => toast.error(e.message),
  });
  const finish = trpc.expiryChecks.finish.useMutation({
    onSuccess: () => {
      setFinishOpen(false);
      inv();
      toast.success("Kontrola zakończona i zapisana");
    },
    onError: e => toast.error(e.message),
  });
  const remove = trpc.expiryChecks.remove.useMutation({
    onSuccess: () => {
      inv();
      navigate("/terminy?tab=kontrole");
      toast.success("Usunięto pustą kontrolę");
    },
    onError: e => toast.error(e.message),
  });

  const data = q.data;
  const isOpen = data?.check.status === "w_toku";
  const editable = canEdit && isOpen;
  const rows = useMemo(() => {
    const s = text.trim().toLocaleLowerCase("pl-PL");
    return (data?.items ?? []).filter(
      i =>
        (filter === "all" || (filter === "todo" ? !i.result : !!i.result)) &&
        (!s ||
          i.ean.includes(s) ||
          i.name.toLocaleLowerCase("pl-PL").includes(s) ||
          (i.noteNow ?? "").toLocaleLowerCase("pl-PL").includes(s))
    );
  }, [data, filter, text]);
  useEffect(() => {
    setSel(new Set());
  }, [filter, text]);
  const selectable = rows.filter(r => r.result !== "zeszlo" && !r.batchGone);
  const allSel = selectable.length > 0 && selectable.every(r => sel.has(r.id));
  const toggleAll = () => setSel(allSel ? new Set() : new Set(selectable.map(r => r.id)));
  const toggle = (id: number) =>
    setSel(s => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const tableRef = useRef<HTMLTableSectionElement>(null);
  const focusNext = (id?: number) =>
    setTimeout(() => {
      const el = id
        ? tableRef.current?.querySelector<HTMLInputElement>(`tr[data-id="${id}"] .qty-input`)
        : null;
      el?.focus();
      el?.select();
    }, 60);

  if (q.isLoading)
    return (
      <main className="sales-page expiry-page">
        <Skeleton />
      </main>
    );
  if (!data)
    return (
      <main className="sales-page expiry-page">
        <div className="sc-empty">
          Nie znaleziono kontroli. <Link href="/terminy?tab=kontrole">Wróć do kontroli</Link>
        </div>
      </main>
    );
  const s = data.check.summary;
  const pct = s.total ? Math.round((s.checked / s.total) * 100) : 0;

  return (
    <main className="sales-page expiry-page chk-page">
      <header className="sales-head">
        <div>
          <Link href="/terminy?tab=kontrole" className="link-btn back-link">
            <ArrowLeft size={14} />
            Terminy ważności · Kontrole
          </Link>
          <h1>{data.check.title}</h1>
          <p>
            {isOpen ? (
              <>
                W toku · założył(a) {data.check.createdBy ?? "—"}, {when(data.check.createdAt)}
              </>
            ) : (
              <>
                <span className="chk-lock">
                  <Lock size={12} />
                </span>{" "}
                Zakończona przez <b>{data.check.finishedBy ?? "—"}</b>,{" "}
                {when(data.check.finishedAt)}
              </>
            )}
          </p>
        </div>
        <div className="sales-head-actions">
          {editable && <SignedAs />}
          {editable && (
            <button className="button primary small" onClick={() => setFinishOpen(true)}>
              <Flag size={14} />
              Zakończ kontrolę
            </button>
          )}
        </div>
      </header>

      <section className="sc-widget chk-top">
        <div className="chk-progress big">
          <span className="exp-bar">
            <i style={{ width: `${pct}%` }} />
          </span>
          <span className="chk-progress-txt">
            <b>
              {s.checked} z {s.total}
            </b>{" "}
            sprawdzone
            {s.niesprawdzone > 0 && isOpen ? (
              <span className="exp-note"> · zostało {s.niesprawdzone}</span>
            ) : null}
          </span>
        </div>
        <SummaryChips s={s} />
      </section>

      <div className="sales-filters chk-filters">
        <div className="seg">
          <button className={filter === "todo" ? "on" : ""} onClick={() => setFilter("todo")}>
            Do sprawdzenia ({s.niesprawdzone})
          </button>
          <button className={filter === "done" ? "on" : ""} onClick={() => setFilter("done")}>
            Sprawdzone ({s.checked})
          </button>
          <button className={filter === "all" ? "on" : ""} onClick={() => setFilter("all")}>
            Wszystkie ({s.total})
          </button>
        </div>
        <div className="sales-search">
          <Search size={15} />
          <input
            value={text}
            onChange={e => setText(e.target.value)}
            placeholder="Zeskanuj EAN albo wpisz nazwę…"
            onKeyDown={e => {
              if (e.key === "Enter" && rows[0]) focusNext(rows[0].id);
            }}
          />
        </div>
        {editable && (
          <button className="sc-chip" onClick={() => setAddOpen(true)}>
            <Plus size={14} />
            Dopisz partię z półki
          </button>
        )}
      </div>

      {editable && selectable.length > 0 && (
        <div className="chk-bulk">
          <label className="exp-check">
            <input type="checkbox" checked={allSel} onChange={toggleAll} />
            Zaznacz wszystkie widoczne ({selectable.length})
          </label>
          <button
            className="button primary small"
            disabled={!sel.size || ok.isPending}
            onClick={() => {
              const who = requireName();
              if (who) ok.mutate({ itemIds: Array.from(sel), who });
            }}
          >
            <CheckCheck size={14} />
            OK zaznaczone{sel.size ? ` (${sel.size})` : ""}
          </button>
          <span className="exp-note small chk-bulk-hint">
            Zaznacz wszystko, odznacz to, co się nie zgadza, i popraw tylko te pozycje.
          </span>
        </div>
      )}

      <section className="sc-widget">
        {rows.length ? (
          <div className="table-scroll">
            <table className="sales-table exp-table chk-table">
              <thead>
                <tr>
                  {editable && (
                    <th>
                      <span className="sr-only">Zaznacz</span>
                    </th>
                  )}
                  <th>Termin</th>
                  <th>Produkt</th>
                  <th>Data ważności</th>
                  <th className="num">Ilość szt.</th>
                  <th>Uwagi</th>
                  <th>Wynik</th>
                  {editable && (
                    <th>
                      <span className="sr-only">Zaznacz</span>
                    </th>
                  )}
                </tr>
              </thead>
              <tbody ref={tableRef}>
                {rows.map((it, i) => (
                  <CheckRow
                    key={it.id}
                    it={it}
                    editable={editable}
                    selected={sel.has(it.id)}
                    onToggle={() => toggle(it.id)}
                    onNext={() => focusNext(rows[i + 1]?.id)}
                    onChanged={inv}
                  />
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="sc-empty">
            <ClipboardCheck size={20} />
            <span>
              {s.total === 0
                ? "Ta kontrola nie ma pozycji – na liście terminów nie było partii. Dopisz partie z półki albo usuń kontrolę."
                : filter === "todo"
                  ? isOpen
                    ? "Wszystko sprawdzone – możesz zakończyć kontrolę."
                    : "Brak niesprawdzonych pozycji."
                  : "Brak pozycji dla tych filtrów."}
            </span>
            {filter === "todo" && editable && s.total > 0 && (
              <button className="button primary small" onClick={() => setFinishOpen(true)}>
                <Flag size={14} />
                Zakończ kontrolę
              </button>
            )}
          </div>
        )}
      </section>
      {editable && s.checked === 0 && (
        <p className="exp-note small">
          Kontrola założona przez pomyłkę?{" "}
          <button
            className="link-btn danger-link"
            disabled={remove.isPending}
            onClick={() => remove.mutate({ id: checkId })}
          >
            <Trash2 size={12} />
            Usuń tę pustą kontrolę
          </button>
        </p>
      )}

      {finishOpen && (
        <Dialog title="Zakończ kontrolę" onClose={() => setFinishOpen(false)}>
          <p>
            Po zakończeniu kontrola zostanie zapisana z Twoim imieniem i datą. Nie da się jej już
            zmieniać – kolejne zmiany robisz na liście partii albo w nowej kontroli.
          </p>
          <SummaryChips s={s} />
          {s.niesprawdzone > 0 && (
            <div className="warn-box">
              <b>{s.niesprawdzone}</b>{" "}
              {s.niesprawdzone === 1
                ? "pozycja nie jest sprawdzona"
                : "pozycji nie jest sprawdzonych"}{" "}
              – zostaną zapisane jako niesprawdzone.
            </div>
          )}
          <div className="modal-actions">
            <button className="sc-chip" onClick={() => setFinishOpen(false)}>
              Wróć
            </button>
            <button
              className="button primary small"
              disabled={finish.isPending}
              onClick={() => {
                const who = requireName();
                if (who) finish.mutate({ id: checkId, who });
              }}
            >
              <Flag size={14} />
              Zakończ i zapisz
            </button>
          </div>
        </Dialog>
      )}
      {addOpen && <AddFound checkId={checkId} onClose={() => setAddOpen(false)} onDone={inv} />}
    </main>
  );
}

function Dialog({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [onClose]);
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-card chk-dialog"
        onClick={e => e.stopPropagation()}
        role="dialog"
        aria-label={title}
      >
        <header>
          <h3>{title}</h3>
          <button className="sc-icon-btn" onClick={onClose} aria-label="Zamknij okno">
            <X size={16} />
          </button>
        </header>
        {children}
      </div>
    </div>
  );
}

function CheckRow({
  it,
  editable,
  selected,
  onToggle,
  onNext,
  onChanged,
}: {
  it: CheckItem;
  editable: boolean;
  selected: boolean;
  onToggle: () => void;
  onNext: () => void;
  onChanged: () => void;
}) {
  const requireName = useRequireName();
  const [val, setVal] = useState<string | null>(null);
  const [dateEdit, setDateEdit] = useState<string | null>(null);
  const [noteEdit, setNoteEdit] = useState<string | null>(null);
  const err = (e: { message: string }) => toast.error(e.message);
  const ok = trpc.expiryChecks.ok.useMutation({ onSuccess: onChanged, onError: err });
  const setQty = trpc.expiryChecks.setQty.useMutation({
    onSuccess: () => {
      setVal(null);
      onChanged();
    },
    onError: err,
  });
  const zeszlo = trpc.expiryChecks.zeszlo.useMutation({ onSuccess: onChanged, onError: err });
  const setDate = trpc.expiryChecks.setDate.useMutation({
    onSuccess: r => {
      setDateEdit(null);
      onChanged();
      if (r.merged) toast.success("Połączono z istniejącą partią o tej dacie");
    },
    onError: err,
  });
  const reset = trpc.expiryChecks.reset.useMutation({ onSuccess: onChanged, onError: err });
  const setNote = trpc.batches.setNote.useMutation({
    onSuccess: () => {
      setNoteEdit(null);
      onChanged();
    },
    onError: err,
  });
  const gone = it.result === "zeszlo";
  const r = it.result ? RESULT[it.result] : null;
  const shownQty = gone ? "0" : (val ?? (it.qtyNow == null ? "" : String(it.qtyNow)));
  const saveQty = () => {
    const who = requireName();
    if (!who) return;
    const n = val === null ? (it.qtyNow ?? null) : val === "" ? null : Number(val);
    if (n !== null && (!Number.isInteger(n) || n < 0)) {
      toast.error("Wpisz poprawną ilość");
      return;
    }
    if (val === null || n === it.qtyNow) ok.mutate({ itemIds: [it.id], who });
    else setQty.mutate({ itemId: it.id, qty: n, who });
  };
  const saveDate = () => {
    if (dateEdit === null) return;
    const iso = parseExpiry(dateEdit);
    if (!iso) {
      toast.error("Wpisz pełną datę, np. 31.12.2026");
      return;
    }
    if (iso === it.date) {
      setDateEdit(null);
      return;
    }
    const who = requireName();
    if (!who) return;
    setDate.mutate({ itemId: it.id, expDate: iso, who });
  };
  const saveNote = () => {
    if (noteEdit === null || !it.batchId) return;
    if (noteEdit.trim() === (it.noteNow ?? "")) {
      setNoteEdit(null);
      return;
    }
    const who = requireName();
    if (!who) return;
    setNote.mutate({ id: it.batchId, note: noteEdit.trim(), who });
  };
  const days = daysLeft(it.date, new Date().toLocaleDateString("sv-SE"));
  return (
    <tr data-id={it.id} className={`${it.result ? "exp-done" : ""} ${gone ? "chk-gone" : ""}`}>
      {editable && (
        <td className="chk-sel">
          {!gone && !it.batchGone && (
            <input
              type="checkbox"
              checked={selected}
              onChange={onToggle}
              aria-label={`Zaznacz: ${it.name}`}
            />
          )}
        </td>
      )}
      <td>
        <ExpiryPill status={expiryStatus(days)} days={days} />
      </td>
      <td>
        <b>{it.name}</b>
        <small className="prod-ean">
          EAN {it.ean}
          {!it.inCatalog && <span className="exp-outside">spoza Menedżera</span>}
        </small>
      </td>
      <td className="nowrap">
        {editable && !gone && dateEdit !== null ? (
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
        ) : editable && !gone ? (
          <button
            className="exp-date-btn"
            title="Inna data na opakowaniu? Kliknij i popraw"
            onClick={() => setDateEdit(plDate(it.date))}
          >
            {plDate(it.date)}
          </button>
        ) : (
          plDate(it.date)
        )}
        {it.newDate && <small className="prod-ean">było {plDate(it.expDate)}</small>}
      </td>
      <td className="num">
        {editable && !gone ? (
          <input
            className={`qty-input ${val !== null ? "dirty" : ""}`}
            inputMode="numeric"
            placeholder="—"
            value={shownQty}
            onFocus={e => e.target.select()}
            onChange={e => setVal(e.target.value.replace(/\D/g, ""))}
            onKeyDown={e => {
              if (e.key === "Enter") {
                e.preventDefault();
                saveQty();
                onNext();
              }
              if (e.key === "Escape") setVal(null);
            }}
            aria-label={`Ilość: ${it.name}`}
          />
        ) : (
          <b>{gone ? "0" : it.qtyNow == null ? "—" : fmt(it.qtyNow)}</b>
        )}
        {it.result === "korekta" && it.qtyBefore != null && (
          <small className="prod-ean">było {fmt(it.qtyBefore)}</small>
        )}
      </td>
      <td className="exp-note-cell">
        {editable && !gone && it.batchId && noteEdit !== null ? (
          <input
            className="exp-note-input"
            autoFocus
            maxLength={300}
            value={noteEdit}
            onChange={e => setNoteEdit(e.target.value)}
            onBlur={saveNote}
            onKeyDown={e => {
              if (e.key === "Enter") saveNote();
              if (e.key === "Escape") setNoteEdit(null);
            }}
          />
        ) : editable && !gone && it.batchId ? (
          <button
            className={`exp-note-btn ${it.noteNow ? "" : "empty"}`}
            onClick={() => setNoteEdit(it.noteNow ?? "")}
          >
            {it.noteNow || (
              <>
                <MessageSquareText size={13} />
                dodaj uwagę
              </>
            )}
          </button>
        ) : (
          <span className="small">{it.noteNow ?? ""}</span>
        )}
      </td>
      <td>
        {r ? (
          <span className={`chk-result ${r.cls}`}>{r.label}</span>
        ) : it.batchGone ? (
          <span className="chk-result r-none">usunięta z listy</span>
        ) : (
          <span className="chk-result r-none">{editable ? "do sprawdzenia" : "niesprawdzona"}</span>
        )}
        {it.who && <small className="prod-ean">{it.who}</small>}
      </td>
      {editable && (
        <td>
          <div className="exp-actions">
            {!gone && !it.batchGone && (
              <button
                className="sc-chip"
                disabled={ok.isPending || setQty.isPending}
                onClick={saveQty}
              >
                <Check size={13} />
                {val !== null ? "Zapisz" : "OK"}
              </button>
            )}
            {!gone && !it.batchGone && (
              <button
                className="sc-chip danger"
                disabled={zeszlo.isPending}
                onClick={() => {
                  const who = requireName();
                  if (who) zeszlo.mutate({ itemId: it.id, who });
                }}
              >
                Zeszło
              </button>
            )}
            {it.result && it.result !== "dodano" && (
              <button
                className="sc-icon-btn"
                title="Cofnij wynik tej pozycji"
                aria-label="Cofnij"
                disabled={reset.isPending}
                onClick={() => {
                  const who = requireName();
                  if (who) reset.mutate({ itemId: it.id, who });
                }}
              >
                <Undo2 size={14} />
              </button>
            )}
          </div>
        </td>
      )}
    </tr>
  );
}

/* Partia znaleziona na półce, której nie było na liście */
function AddFound({
  checkId,
  onClose,
  onDone,
}: {
  checkId: number;
  onClose: () => void;
  onDone: () => void;
}) {
  const requireName = useRequireName();
  const catalog = trpc.batches.catalog.useQuery(undefined, { staleTime: 5 * 60_000 });
  const [ean, setEan] = useState("");
  const [name, setName] = useState("");
  const [date, setDate] = useState("");
  const [qty, setQty] = useState("");
  const [note, setNote] = useState("");
  const product = useMemo(() => catalog.data?.find(p => p.ean === ean.trim()), [catalog.data, ean]);
  const parsed = parseExpiry(date);
  const add = trpc.expiryChecks.add.useMutation({
    onSuccess: r => {
      toast.success(
        r.merged
          ? "Ta partia już była na liście – oznaczona jako sprawdzona"
          : "Dopisano partię do kontroli"
      );
      onDone();
      onClose();
    },
    onError: e => toast.error(e.message),
  });
  const save = () => {
    const who = requireName();
    if (!who) return;
    const code = ean.trim();
    if (!/^\d{6,14}$/.test(code)) {
      toast.error("Zeskanuj EAN");
      return;
    }
    if (!product && name.trim().length < 2) {
      toast.error("Tego EAN nie ma w Menedżerze – wpisz nazwę produktu");
      return;
    }
    if (!parsed) {
      toast.error("Wpisz pełną datę, np. 31.12.2026");
      return;
    }
    const n = qty === "" ? null : Number(qty);
    add.mutate({
      checkId,
      ean: code,
      name: product ? null : name.trim(),
      expDate: parsed,
      qty: n,
      note: note.trim() || null,
      who,
    });
  };
  const preview = parsed ? daysLeft(parsed, new Date().toLocaleDateString("sv-SE")) : null;
  return (
    <Dialog title="Dopisz partię z półki" onClose={onClose}>
      <div className="chk-add">
        <label className="exp-field ean">
          <span>Kod EAN</span>
          <input
            autoFocus
            value={ean}
            inputMode="numeric"
            placeholder="Zeskanuj kod…"
            onChange={e => setEan(e.target.value)}
          />
        </label>
        <div className="exp-field">
          <span>Produkt</span>
          {product ? (
            <div className="exp-prod">
              <b>{product.namePl}</b>
              <small>z Menedżera</small>
            </div>
          ) : ean.trim().length >= 6 ? (
            <input
              value={name}
              placeholder="Nie ma w Menedżerze – wpisz nazwę"
              onChange={e => setName(e.target.value)}
            />
          ) : (
            <div className="exp-prod empty">Uzupełni się po skanie</div>
          )}
        </div>
        <label className="exp-field date">
          <span>Data ważności</span>
          <input
            value={date}
            inputMode="numeric"
            placeholder="DD.MM.RRRR"
            onChange={e => setDate(formatDateTyping(e.target.value))}
          />
        </label>
        <label className="exp-field qty">
          <span>
            Ilość szt. <em>(opcjonalnie)</em>
          </span>
          <input
            value={qty}
            inputMode="numeric"
            placeholder="—"
            onChange={e => setQty(e.target.value.replace(/\D/g, ""))}
          />
        </label>
        <label className="exp-field note">
          <span>
            Uwagi <em>(opcjonalnie)</em>
          </span>
          <input
            value={note}
            maxLength={300}
            onChange={e => setNote(e.target.value)}
            onKeyDown={e => {
              if (e.key === "Enter") save();
            }}
          />
        </label>
      </div>
      {preview != null && (
        <div className="exp-hint">
          <ExpiryPill status={expiryStatus(preview)} days={preview} />
        </div>
      )}
      <div className="modal-actions">
        <button className="sc-chip" onClick={onClose}>
          Anuluj
        </button>
        <button className="button primary small" disabled={add.isPending} onClick={save}>
          <Plus size={14} />
          Dopisz
        </button>
      </div>
    </Dialog>
  );
}
