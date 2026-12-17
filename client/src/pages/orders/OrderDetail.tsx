import { useEffect, useMemo, useState } from "react";
import { Skeleton } from "@/components/Skeleton";
import { Link, useLocation, useParams } from "wouter";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { useRole } from "@/hooks/useRole";
import { CatPair } from "@/pages/Sales";
import { SupplyBadge } from "@/pages/purchasing";
import { ProductName } from "@/components/ProductName";
import {
  AlertOctagon,
  Archive,
  ArchiveRestore,
  ArrowLeft,
  Ban,
  Printer,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  ExternalLink,
  Factory,
  FileText,
  History,
  Loader2,
  Lock,
  MessageSquare,
  Pencil,
  Plus,
  Save,
  Search,
  Send,
  Sparkles,
  Trash2,
  Truck,
  Undo2,
  Upload,
  X,
  Zap,
} from "lucide-react";
import { FromShortagesDialog } from "./FromShortages";
import { InfoLine, ProductHover, ProductInfoCard, useProductInfo } from "./ProductInfo";
import { printProductionSheet } from "./print";
import {
  downloadCsv,
  fmt,
  fmtDate,
  NamesDatalist,
  ProgressBar,
  ProgressLegend,
  RawInfo,
  StageChip,
  STAGE_LABEL,
  STAGE_ORDER,
  usePanelName,
  useRequireName,
  type OrderDetail as OrderData,
  type OrderLine,
} from "./shared";

/* ---------- Okno na środku ekranu ---------- */
function Modal({
  title,
  icon,
  onClose,
  children,
  wide,
}: {
  title: string;
  icon?: React.ReactNode;
  onClose: () => void;
  children: React.ReactNode;
  wide?: boolean;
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
        className={`modal-card ${wide ? "wide" : ""}`}
        onClick={e => e.stopPropagation()}
        role="dialog"
        aria-label={title}
      >
        <header>
          <h3>
            {icon}
            {title}
          </h3>
          <button className="sc-icon-btn" onClick={onClose} aria-label="Zamknij okno">
            <X size={16} />
          </button>
        </header>
        {children}
      </div>
    </div>
  );
}

/* ---------- Wpisanie wykonania (okno) ---------- */
export function ProducedButton({
  line,
}: {
  line: Pick<OrderLine, "id" | "total" | "producedQty"> & { product: { namePl: string } | null };
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        className="sc-chip tiny"
        onClick={e => {
          e.stopPropagation();
          setOpen(true);
        }}
      >
        <Factory size={12} />
        Wpisz wykonanie
      </button>
      {open && <ProducedDialog line={line} onClose={() => setOpen(false)} />}
    </>
  );
}
function ProducedDialog({
  line,
  onClose,
}: {
  line: Pick<OrderLine, "id" | "total" | "producedQty"> & { product: { namePl: string } | null };
  onClose: () => void;
}) {
  const utils = trpc.useUtils();
  const [name] = usePanelName();
  const remaining = Math.max(0, line.total - line.producedQty);
  const [qty, setQty] = useState(String(remaining || ""));
  const [who, setWho] = useState(name);
  const [note, setNote] = useState("");
  const [done, setDone] = useState<{
    qty: number;
    who: string;
    produced: number;
    total: number;
  } | null>(null);
  const m = trpc.orders.addProduced.useMutation({
    onSuccess: (r, v) => {
      setDone({ qty: v.qty, who: v.who, produced: r.produced, total: r.total });
      if (r.produced >= r.total)
        toast.success(
          `Zapisano wykonanie – pozycja gotowa (${fmt(r.produced)} z ${fmt(r.total)} szt.)`
        );
      utils.orders.invalidate();
    },
    onError: e => toast.error(e.message),
  });
  const n = Math.round(Number(qty.replace(",", ".")) || 0);
  const submit = () => {
    if (!n) {
      toast.error("Podaj ilość");
      return;
    }
    if (!who.trim()) {
      toast.error("Wpisz, kto wykonał");
      return;
    }
    m.mutate({ lineId: line.id, qty: n, who: who.trim(), note: note.trim() || null });
  };
  if (done)
    return (
      <Modal
        title="Zapisano wykonanie"
        icon={<CheckCircle2 size={18} className="ok-ico" />}
        onClose={onClose}
      >
        <div className="confirm-box ok">
          <b>{line.product?.namePl}</b>
          <span>
            {done.qty > 0 ? `Wykonano ${fmt(done.qty)} szt.` : `Korekta ${fmt(done.qty)} szt.`} ·
            wykonał(a) <b>{done.who}</b>
          </span>
          <span>
            Razem wykonane:{" "}
            <b>
              {fmt(done.produced)} z {fmt(done.total)} szt.
            </b>
            {done.produced >= done.total
              ? " – pozycja gotowa"
              : ` – zostało ${fmt(done.total - done.produced)} szt.`}
          </span>
        </div>
        <p className="sc-muted small">
          Wpis jest też w notatkach zamówienia, żeby biuro od razu go widziało.
        </p>
        <div className="pc-actions">
          <button className="button primary small" onClick={onClose}>
            OK
          </button>
        </div>
      </Modal>
    );
  return (
    <Modal title="Wpisz wykonanie" icon={<Factory size={17} />} onClose={onClose}>
      <div className="dlg-product">
        <b>{line.product?.namePl}</b>
        <span>
          Wykonano {fmt(line.producedQty)} z {fmt(line.total)} szt. · zostało{" "}
          <b>{fmt(remaining)}</b>
        </span>
      </div>
      <div className="dlg-grid">
        <label>
          Ile sztuk wykonano
          <input
            inputMode="numeric"
            value={qty}
            onChange={e => setQty(e.target.value)}
            autoFocus
            onKeyDown={e => {
              if (e.key === "Enter") submit();
            }}
          />
        </label>
        <label>
          Kto wykonał
          <input
            list="panel-names"
            value={who}
            onChange={e => setWho(e.target.value)}
            placeholder="imię"
            onKeyDown={e => {
              if (e.key === "Enter") submit();
            }}
          />
        </label>
        <label className="span2">
          Notatka dla biura (opcjonalnie)
          <input
            value={note}
            onChange={e => setNote(e.target.value)}
            placeholder="np. reszta jutro, czekamy na worki"
          />
        </label>
      </div>
      <p className="sc-muted small">
        Możesz wpisać część – resztę dopiszesz kolejnego dnia. Ujemna liczba = korekta pomyłki.
      </p>
      <div className="pc-actions">
        <button className="sc-chip" onClick={onClose}>
          Anuluj
        </button>
        <button className="button primary small" disabled={m.isPending} onClick={submit}>
          <Save size={13} />
          Zapisz wykonanie
        </button>
      </div>
    </Modal>
  );
}

/* ---------- Zgłoszenie braku przez produkcję ---------- */
export function ProblemDialog({
  line,
  reasons,
  onClose,
}: {
  line: Pick<OrderLine, "id" | "total" | "producedQty"> & { product: { namePl: string } | null };
  reasons: string[];
  onClose: () => void;
}) {
  const utils = trpc.useUtils();
  const requireName = useRequireName();
  const [reason, setReason] = useState("");
  const [qty, setQty] = useState("");
  const [note, setNote] = useState("");
  const [remember, setRemember] = useState(true);
  const m = trpc.orders.reportProblem.useMutation({
    onSuccess: () => {
      toast.success("Zgłoszono brak – biuro zobaczy to na liście zamówień");
      utils.orders.invalidate();
      onClose();
    },
    onError: e => toast.error(e.message),
  });
  const isNew = reason.trim() && !reasons.includes(reason.trim());
  const submit = () => {
    const who = requireName();
    if (!who) return;
    if (!reason.trim()) {
      toast.error("Wybierz albo wpisz powód");
      return;
    }
    const n = Math.round(Number(qty.replace(",", ".")) || 0);
    m.mutate({
      lineId: line.id,
      reason: reason.trim(),
      qty: n || null,
      note: note.trim() || null,
      who,
      remember: !!isNew && remember,
    });
  };
  return (
    <Modal
      title="Zgłoś brak / problem"
      icon={<AlertOctagon size={17} className="bad-ico" />}
      onClose={onClose}
    >
      <div className="dlg-product">
        <b>{line.product?.namePl}</b>
        <span>
          Do zrobienia {fmt(line.total)} szt. · wykonano {fmt(line.producedQty)}
        </span>
      </div>
      <b className="dlg-label">Powód</b>
      {reasons.length > 0 && (
        <div className="block-suggest">
          {reasons.map(r => (
            <button
              key={r}
              className={`sc-chip ${reason === r ? "on" : ""}`}
              onClick={() => setReason(r)}
            >
              {r}
            </button>
          ))}
        </div>
      )}
      <input
        className="dlg-input"
        value={reason}
        onChange={e => setReason(e.target.value)}
        placeholder="np. surowiec zepsuty, za mało surowca, awaria maszyny"
        autoFocus
      />
      {isNew && (
        <label className="block-remember">
          <input type="checkbox" checked={remember} onChange={e => setRemember(e.target.checked)} />
          Dodaj „{reason.trim()}” do listy powodów
        </label>
      )}
      <div className="dlg-grid">
        <label>
          Ilu sztuk nie da się zrobić (opcjonalnie)
          <input
            inputMode="numeric"
            value={qty}
            onChange={e => setQty(e.target.value)}
            placeholder={`np. ${Math.max(0, line.total - line.producedQty)}`}
          />
        </label>
        <label>
          Komentarz (opcjonalnie)
          <input
            value={note}
            onChange={e => setNote(e.target.value)}
            placeholder="np. dostawa surowca jutro"
          />
        </label>
      </div>
      <p className="sc-muted small">
        Pozycja zostaje w zamówieniu i świeci na czerwono. Biuro zdecyduje: korekta ilości,
        usunięcie albo czekamy (np. towar dojedzie jutro).
      </p>
      <div className="pc-actions">
        <button className="sc-chip" onClick={onClose}>
          Anuluj
        </button>
        <button className="button danger small" disabled={m.isPending} onClick={submit}>
          <AlertOctagon size={13} />
          Zgłoś brak
        </button>
      </div>
    </Modal>
  );
}

/* ---------- Korekta po wysłaniu na produkcję ---------- */
function CorrectionDialog({ line, onClose }: { line: OrderLine; onClose: () => void }) {
  const utils = trpc.useUtils();
  const requireName = useRequireName();
  const [fba, setFba] = useState(String(line.qtyFba));
  const [fbm, setFbm] = useState(String(line.qtyFbm));
  const [remove, setRemove] = useState(false);
  const [reason, setReason] = useState(line.problemReason ? `Brak: ${line.problemReason}` : "");
  const m = trpc.orders.correctLine.useMutation({
    onSuccess: () => {
      toast.success("Zapisano korektę – produkcja zobaczy ją w notatkach");
      utils.orders.invalidate();
      onClose();
    },
    onError: e => toast.error(e.message),
  });
  const num = (s: string) => Math.max(0, Math.round(Number(s.replace(",", ".")) || 0));
  const total = num(fba) + num(fbm);
  const submit = () => {
    const who = requireName();
    if (!who) return;
    if (reason.trim().length < 3) {
      toast.error("Wpisz powód korekty");
      return;
    }
    m.mutate(
      remove
        ? { id: line.id, remove: true, reason: reason.trim(), who }
        : { id: line.id, qtyFba: num(fba), qtyFbm: num(fbm), reason: reason.trim(), who }
    );
  };
  return (
    <Modal title="Korekta pozycji" icon={<Pencil size={16} />} onClose={onClose}>
      <div className="dlg-product">
        <b>{line.product?.namePl}</b>
        <span>
          Teraz: FBA {fmt(line.qtyFba)} + FBM {fmt(line.qtyFbm)} = {fmt(line.total)} szt. · wykonano{" "}
          {fmt(line.producedQty)}
        </span>
      </div>
      {line.problemReason && (
        <div className="problem-inline">
          <AlertOctagon size={14} />
          Zgłoszony brak: <b>{line.problemReason}</b>
          {line.problemQty ? ` – nie da się zrobić ${fmt(line.problemQty)} szt.` : ""}
        </div>
      )}
      <div className="seg corr-mode">
        <button className={!remove ? "on" : ""} onClick={() => setRemove(false)}>
          Zmień ilość
        </button>
        <button
          className={remove ? "on" : ""}
          disabled={line.producedQty > 0}
          onClick={() => setRemove(true)}
          title={line.producedQty > 0 ? "Wykonano już część – zmniejsz ilość do wykonanej" : ""}
        >
          Usuń pozycję
        </button>
      </div>
      {!remove && (
        <div className="dlg-grid">
          <label>
            Na FBA
            <input inputMode="numeric" value={fba} onChange={e => setFba(e.target.value)} />
          </label>
          <label>
            Na FBM
            <input inputMode="numeric" value={fbm} onChange={e => setFbm(e.target.value)} />
          </label>
          <span className="span2 corr-total">
            Nowa ilość: <b>{fmt(total)} szt.</b>
            {total < line.producedQty ? (
              <em className="warn-txt"> – nie mniej niż wykonane {fmt(line.producedQty)}</em>
            ) : (
              ""
            )}
            {line.producedQty > 0 && (
              <button
                className="link-btn"
                onClick={() => {
                  const p = line.producedQty;
                  const f = Math.min(line.qtyFba, p);
                  setFba(String(f));
                  setFbm(String(p - f));
                }}
              >
                ustaw na wykonane ({fmt(line.producedQty)})
              </button>
            )}
          </span>
        </div>
      )}
      <label className="dlg-label">
        Powód korekty (obowiązkowy)
        <input
          className="dlg-input"
          value={reason}
          onChange={e => setReason(e.target.value)}
          placeholder="np. surowiec zepsuty – zmniejszamy, reszta w nowym zamówieniu"
        />
      </label>
      <p className="sc-muted small">
        Korekta trafia do notatek zamówienia z Twoim imieniem i powodem, żeby produkcja od razu
        wiedziała, co się zmieniło. Nowe produkty dodaj w nowym zamówieniu.
      </p>
      <div className="pc-actions">
        <button className="sc-chip" onClick={onClose}>
          Anuluj
        </button>
        <button
          className={`button small ${remove ? "danger" : "primary"}`}
          disabled={m.isPending || (!remove && total < line.producedQty)}
          onClick={submit}
        >
          {remove ? (
            <>
              <Trash2 size={13} />
              Usuń pozycję
            </>
          ) : (
            <>
              <Save size={13} />
              Zapisz korektę
            </>
          )}
        </button>
      </div>
    </Modal>
  );
}

/* ---------- Potwierdzenie usunięcia ---------- */
function DeleteDialog({ order, onClose }: { order: OrderData; onClose: () => void }) {
  const [, navigate] = useLocation();
  const [typed, setTyped] = useState("");
  const m = trpc.orders.remove.useMutation({
    onSuccess: () => {
      toast.success(`Usunięto „${order.title}”`);
      navigate("/zamowienia");
    },
    onError: e => toast.error(e.message),
  });
  const draft = order.status === "szkic";
  return (
    <Modal
      title={draft ? "Usunąć szkic?" : "Usunąć zamówienie?"}
      icon={<Trash2 size={16} className="bad-ico" />}
      onClose={onClose}
    >
      <p>
        <b>{order.title}</b> · {order.lineCount} poz. · {fmt(order.qtyFba + order.qtyFbm)} szt.
      </p>
      {draft ? (
        <p className="sc-muted small">Szkic zniknie razem z pozycjami i notatkami.</p>
      ) : (
        <>
          <div className="problem-inline">
            <AlertOctagon size={14} />
            To zamówienie jest już u produkcji
            {order.progress.produced ? ` (wykonano ${fmt(order.progress.produced)} szt.)` : ""}.
            Usuń tylko, jeśli to pomyłka – zniknie na zawsze razem z historią, notatkami i listami
            PDF. Zakończone zamówienia przenieś raczej do archiwum.
          </div>
          <label className="dlg-label">
            <span>
              Aby potwierdzić, wpisz słowo <b>USUŃ</b>
            </span>
            <input
              className="dlg-input"
              value={typed}
              onChange={e => setTyped(e.target.value)}
              autoFocus
            />
          </label>
        </>
      )}
      <div className="pc-actions">
        <button className="sc-chip" onClick={onClose}>
          Anuluj
        </button>
        <button
          className="button danger small"
          disabled={m.isPending || (!draft && typed.trim().toUpperCase() !== "USUŃ")}
          onClick={() => m.mutate({ id: order.id })}
        >
          <Trash2 size={13} />
          Usuń na zawsze
        </button>
      </div>
    </Modal>
  );
}

/* ---------- Listy przewozowe: FBA i DHL (PDF) ---------- */
function WaybillSlot({
  orderId,
  kind,
  slot,
  editable,
}: {
  orderId: number;
  kind: "fba" | "dhl";
  slot: OrderData["waybills"]["fba"];
  editable: boolean;
}) {
  const utils = trpc.useUtils();
  const requireName = useRequireName();
  const [num, setNum] = useState(slot?.number ?? "");
  const [editing, setEditing] = useState(false);
  useEffect(() => setNum(slot?.number ?? ""), [slot?.number]);
  const set = trpc.orders.setWaybill.useMutation({
    onSuccess: () => {
      toast.success(`Zapisano list ${kind.toUpperCase()}`);
      setEditing(false);
      utils.orders.invalidate();
    },
    onError: e => toast.error(e.message),
  });
  const rm = trpc.orders.removeWaybill.useMutation({
    onSuccess: () => {
      toast.success(`Usunięto list ${kind.toUpperCase()}`);
      utils.orders.invalidate();
    },
    onError: e => toast.error(e.message),
  });
  const upload = (f: File) => {
    const who = requireName();
    if (!who) return;
    if (f.size > 25 * 1024 * 1024) {
      toast.error("Plik jest większy niż 25 MB");
      return;
    }
    const r = new FileReader();
    r.onload = () => {
      const b64 = String(r.result).split(",")[1] ?? "";
      set.mutate({
        orderId,
        kind,
        number: num.trim() || null,
        file: { name: f.name, base64: b64 },
        who,
      });
    };
    r.readAsDataURL(f);
  };
  const label = kind === "fba" ? "List FBA" : "List DHL";
  return (
    <div className={`wb-slot ${slot ? "has" : ""}`}>
      <div className="wb-slot-head">
        <Truck size={15} />
        <b>{label}</b>
        <small>{kind === "fba" ? "etykiety z Seller Central" : "z Eurohermesa"}</small>
      </div>
      {slot?.fileKey ? (
        <a
          className="wb-file"
          href={`/api/pliki/zamowienie/${orderId}/${kind}`}
          target="_blank"
          rel="noreferrer"
        >
          <FileText size={16} />
          <span>
            {slot.fileName}
            <small>
              {slot.size
                ? slot.size < 1024
                  ? `${slot.size} B · `
                  : `${fmt(slot.size / 1024, 0)} KB · `
                : ""}
              {fmtDate(slot.addedAt, true)}
              {slot.by ? ` · ${slot.by}` : ""}
            </small>
          </span>
          <ExternalLink size={13} />
        </a>
      ) : (
        <p className="sc-muted small">Brak pliku – możesz dodać teraz albo później.</p>
      )}
      {slot?.number && !editing && (
        <div className="wb-num">
          Numer: <b>{slot.number}</b>
        </div>
      )}
      {editable && (
        <div className="wb-actions">
          <label className="sc-chip">
            <Upload size={13} />
            {slot?.fileKey ? "Podmień PDF" : "Wgraj PDF"}
            <input
              type="file"
              accept="application/pdf,.pdf"
              hidden
              onChange={e => {
                const f = e.target.files?.[0];
                if (f) upload(f);
                e.target.value = "";
              }}
            />
          </label>
          {editing || !slot?.number ? (
            <span className="wb-num-edit">
              <input
                value={num}
                onChange={e => setNum(e.target.value)}
                placeholder="numer listu (opcjonalnie)"
                onKeyDown={e => {
                  if (e.key === "Enter" && num.trim()) {
                    const who = requireName();
                    if (who) set.mutate({ orderId, kind, number: num.trim(), who });
                  }
                }}
              />
              {num.trim() && num.trim() !== (slot?.number ?? "") && (
                <button
                  className="sc-chip"
                  onClick={() => {
                    const who = requireName();
                    if (who) set.mutate({ orderId, kind, number: num.trim(), who });
                  }}
                >
                  <Save size={13} />
                  Zapisz numer
                </button>
              )}
            </span>
          ) : (
            <button className="link-btn" onClick={() => setEditing(true)}>
              zmień numer
            </button>
          )}
          {slot && (
            <button
              className="sc-icon-btn"
              onClick={() => {
                const who = requireName();
                if (who) rm.mutate({ orderId, kind, who });
              }}
              aria-label={`Usuń ${label}`}
              title={`Usuń ${label}`}
            >
              <Trash2 size={13} />
            </button>
          )}
          {set.isPending && <Loader2 className="spin" size={14} />}
        </div>
      )}
    </div>
  );
}

/* ---------- Notatki (czat) ---------- */
const NOTE_KIND: Record<string, string> = {
  notatka: "Notatka",
  produkcja: "Produkcja",
  brak: "Brak",
  korekta: "Korekta",
};
function NotesChat({ order }: { order: OrderData }) {
  const utils = trpc.useUtils();
  const { role } = useRole();
  const [name] = usePanelName();
  const requireName = useRequireName();
  const [text, setText] = useState("");
  const [lineId, setLineId] = useState<string>("");
  const [editId, setEditId] = useState<number | null>(null);
  const [editText, setEditText] = useState("");
  const add = trpc.orders.addNote.useMutation({
    onSuccess: () => {
      setText("");
      setLineId("");
      utils.orders.invalidate();
    },
    onError: e => toast.error(e.message),
  });
  const edit = trpc.orders.editNote.useMutation({
    onSuccess: () => {
      setEditId(null);
      utils.orders.invalidate();
    },
    onError: e => toast.error(e.message),
  });
  const del = trpc.orders.deleteNote.useMutation({
    onSuccess: () => utils.orders.invalidate(),
    onError: e => toast.error(e.message),
  });
  const lineName = (id: number | null) =>
    id ? order.lines.find(l => l.id === id)?.product?.namePl : null;
  const submit = () => {
    const who = requireName();
    if (!who || !text.trim()) return;
    add.mutate({
      orderId: order.id,
      text: text.trim(),
      who,
      lineId: lineId ? Number(lineId) : null,
    });
  };
  return (
    <section className="sc-widget ord-box notes-chat">
      <h3>
        <MessageSquare size={15} />
        Notatki do zamówienia <small>{order.chat.length}</small>
      </h3>
      <div className="chat-list">
        {order.chat.length ? (
          order.chat.map(n => {
            const mine = n.who === name;
            const canEdit = n.kind === "notatka" && (mine || role === "biuro");
            return (
              <div key={n.id} className={`chat-msg k-${n.kind} ${mine ? "mine" : ""}`}>
                <div className="chat-head">
                  <span className={`chat-kind k-${n.kind}`}>{NOTE_KIND[n.kind] ?? n.kind}</span>
                  <b>{n.who ?? "—"}</b>
                  {n.role && <small>{n.role}</small>}
                  <small>
                    {fmtDate(n.at, true)}
                    {n.editedAt ? " · edytowano" : ""}
                  </small>
                  {canEdit && editId !== n.id && (
                    <span className="chat-tools">
                      <button
                        onClick={() => {
                          setEditId(n.id);
                          setEditText(n.text);
                        }}
                        aria-label="Edytuj notatkę"
                      >
                        <Pencil size={12} />
                      </button>
                      <button
                        onClick={() => del.mutate({ id: n.id, who: name || null })}
                        aria-label="Usuń notatkę"
                      >
                        <X size={12} />
                      </button>
                    </span>
                  )}
                </div>
                {lineName(n.lineId) && (
                  <div className="chat-line">dotyczy: {lineName(n.lineId)}</div>
                )}
                {editId === n.id ? (
                  <div className="chat-edit">
                    <textarea
                      rows={2}
                      value={editText}
                      onChange={e => setEditText(e.target.value)}
                      autoFocus
                    />
                    <div className="pc-actions">
                      <button className="sc-chip" onClick={() => setEditId(null)}>
                        Anuluj
                      </button>
                      <button
                        className="button primary small"
                        onClick={() =>
                          edit.mutate({ id: n.id, text: editText.trim(), who: name || null })
                        }
                      >
                        <Save size={12} />
                        Zapisz
                      </button>
                    </div>
                  </div>
                ) : (
                  <p>{n.text}</p>
                )}
              </div>
            );
          })
        ) : (
          <p className="sc-muted small">
            Brak notatek. Wpisy z produkcji (wykonanie, braki) i korekty biura pojawią się tu same.
          </p>
        )}
      </div>
      <div className="chat-input">
        <textarea
          rows={2}
          value={text}
          onChange={e => setText(e.target.value)}
          placeholder="Wpisz notatkę – widzą ją wszyscy (biuro, produkcja, magazyn, zakupy)"
          onKeyDown={e => {
            if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) submit();
          }}
        />
        <div className="chat-input-row">
          <select
            value={lineId}
            onChange={e => setLineId(e.target.value)}
            aria-label="Dotyczy pozycji"
          >
            <option value="">dotyczy całego zamówienia</option>
            {order.lines.map(l => (
              <option key={l.id} value={l.id}>
                {l.product?.namePl}
              </option>
            ))}
          </select>
          <button
            className="button primary small"
            disabled={!text.trim() || add.isPending}
            onClick={submit}
          >
            <Send size={13} />
            Dodaj notatkę
          </button>
        </div>
      </div>
    </section>
  );
}

/* ---------- Edycja ilości w szkicu ---------- */
function QtyCell({
  value,
  editable,
  onSave,
}: {
  value: number;
  editable: boolean;
  onSave: (n: number) => void;
}) {
  const [v, setV] = useState<string | null>(null);
  if (!editable) return <>{fmt(value)}</>;
  const save = () => {
    if (v === null) return;
    const n = Math.max(0, Math.round(Number(v.replace(",", ".")) || 0));
    setV(null);
    if (n !== value) onSave(n);
  };
  return (
    <input
      className={`qty-input ${v !== null ? "dirty" : ""}`}
      inputMode="numeric"
      value={v ?? String(value)}
      onChange={e => setV(e.target.value)}
      onBlur={save}
      onKeyDown={e => {
        if (e.key === "Enter") (e.target as HTMLInputElement).blur();
        if (e.key === "Escape") setV(null);
      }}
      onClick={e => e.stopPropagation()}
    />
  );
}

/* ---------- Dodawanie pozycji (tylko w szkicu) ---------- */
function LineAdder({ orderId, existing }: { orderId: number; existing: number[] }) {
  const utils = trpc.useUtils();
  const info = useProductInfo();
  const [name] = usePanelName();
  const pq = trpc.products.list.useQuery();
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [pick, setPick] = useState<{ id: number; namePl: string; ean: string } | null>(null);
  const [fba, setFba] = useState("");
  const [fbm, setFbm] = useState("");
  const add = trpc.orders.addLines.useMutation({
    onSuccess: () => {
      toast.success("Dodano pozycję");
      setPick(null);
      setQ("");
      setFba("");
      setFbm("");
      utils.orders.invalidate();
    },
    onError: e => toast.error(e.message),
  });
  const t = q.trim().toLocaleLowerCase("pl-PL");
  const hits = (pq.data?.products ?? [])
    .filter(
      p =>
        p.status === "active" &&
        t &&
        `${p.namePl} ${p.nameDe ?? ""} ${p.ean}`.toLocaleLowerCase("pl-PL").includes(t)
    )
    .slice(0, 12);
  const num = (s: string) => Math.max(0, Math.round(Number(s.replace(",", ".")) || 0));
  const submit = () => {
    if (!pick) return;
    add.mutate({
      orderId,
      who: name || null,
      lines: [{ productId: pick.id, qtyFba: num(fba), qtyFbm: num(fbm) }],
    });
  };
  return (
    <div className="line-adder">
      <div className="pp-wrap">
        {pick ? (
          <div className="picked">
            <b>{pick.namePl || pick.ean}</b>
            <small>EAN {pick.ean}</small>
            <button
              className="sc-icon-btn"
              onClick={() => setPick(null)}
              aria-label="Zmień produkt"
            >
              <X size={13} />
            </button>
          </div>
        ) : (
          <div className="sales-search">
            <Search size={15} />
            <input
              value={q}
              onChange={e => {
                setQ(e.target.value);
                setOpen(true);
              }}
              onFocus={() => setOpen(true)}
              onBlur={() => setTimeout(() => setOpen(false), 150)}
              placeholder="Dodaj produkt: wpisz nazwę lub EAN…"
            />
          </div>
        )}
        {open && !pick && hits.length > 0 && (
          <div className="pp-menu">
            {hits.map(p => (
              <button
                key={p.id}
                onMouseDown={() => {
                  setPick({ id: p.id, namePl: p.namePl, ean: p.ean });
                  setOpen(false);
                }}
              >
                <span className="cats">
                  <CatPair fba={p.catFba} fbm={p.catFbm} />
                </span>
                <span className="pp-name">
                  {p.namePl || "(bez nazwy)"}
                  <small>
                    {p.nameDe ? `${p.nameDe} · ` : ""}EAN {p.ean}
                    {existing.includes(p.id) ? " · już w zamówieniu" : ""}
                  </small>
                  <InfoLine ean={p.ean} info={info} />
                </span>
                {p.orderBlocked && (
                  <span className="block-chip">
                    <Ban size={11} />
                    Nie zamawiamy
                  </span>
                )}
              </button>
            ))}
          </div>
        )}
      </div>
      <label>
        Na FBA
        <input
          className="qty-input"
          inputMode="numeric"
          value={fba}
          onChange={e => setFba(e.target.value)}
          placeholder="0"
          onKeyDown={e => {
            if (e.key === "Enter") submit();
          }}
        />
      </label>
      <label>
        Na FBM
        <input
          className="qty-input"
          inputMode="numeric"
          value={fbm}
          onChange={e => setFbm(e.target.value)}
          placeholder="0"
          onKeyDown={e => {
            if (e.key === "Enter") submit();
          }}
        />
      </label>
      <span className="adder-total">= {fmt(num(fba) + num(fbm))} szt.</span>
      <button className="button primary small" disabled={!pick || add.isPending} onClick={submit}>
        <Plus size={13} />
        Dodaj
      </button>
      {pick && (
        <div className="adder-info">
          <ProductInfoCard productId={pick.id} ean={pick.ean} info={info} />
          {(() => {
            const sp = info.sales.get(pick.ean);
            return sp && (sp.fbmToOrder > 0 || sp.fbaToShip > 0) ? (
              <button
                className="sc-chip tiny"
                onClick={() => {
                  const total = Math.ceil(sp.fbmToOrder / 10) * 10;
                  const f = Math.min(sp.fbaToShip, total);
                  setFba(String(f));
                  setFbm(String(Math.max(0, total - f)));
                }}
              >
                Wpisz ilości z braków (
                {fmt(Math.min(sp.fbaToShip, Math.ceil(sp.fbmToOrder / 10) * 10))} +{" "}
                {fmt(
                  Math.max(
                    0,
                    Math.ceil(sp.fbmToOrder / 10) * 10 -
                      Math.min(sp.fbaToShip, Math.ceil(sp.fbmToOrder / 10) * 10)
                  )
                )}
                )
              </button>
            ) : null;
          })()}
        </div>
      )}
    </div>
  );
}

/* ---------- Strona zamówienia ---------- */
export default function OrderDetail() {
  const info = useProductInfo();
  const params = useParams<{ id: string }>();
  const id = Number(params.id);
  const [, navigate] = useLocation();
  const { can, role } = useRole();
  const [name] = usePanelName();
  const requireName = useRequireName();
  const utils = trpc.useUtils();
  const q = trpc.orders.get.useQuery({ id }, { enabled: Number.isFinite(id) });
  const statusesQ = trpc.products.list.useQuery();
  const statuses = statusesQ.data?.supplyStatuses ?? [];
  const [selected, setSelected] = useState<number[]>([]);
  const [shortages, setShortages] = useState(false);
  const [editTitle, setEditTitle] = useState<string | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [dialog, setDialog] = useState<
    { kind: "problem" | "correct"; line: OrderLine } | { kind: "delete" } | null
  >(null);
  const inv = () => utils.orders.invalidate();
  const onErr = (e: { message: string }) => toast.error(e.message);
  const update = trpc.orders.update.useMutation({
    onSuccess: () => {
      setEditTitle(null);
      inv();
    },
    onError: onErr,
  });
  const updateLine = trpc.orders.updateLine.useMutation({ onSuccess: inv, onError: onErr });
  const removeLine = trpc.orders.removeLine.useMutation({
    onSuccess: () => {
      toast.success("Usunięto pozycję");
      inv();
    },
    onError: onErr,
  });
  const send = trpc.orders.send.useMutation({
    onSuccess: () => {
      toast.success("Wysłano na produkcję – ilości są teraz zablokowane");
      inv();
    },
    onError: onErr,
  });
  const revert = trpc.orders.revertToDraft.useMutation({
    onSuccess: () => {
      toast.success("Cofnięto do szkicu – możesz edytować");
      inv();
    },
    onError: onErr,
  });
  const archive = trpc.orders.setArchived.useMutation({
    onSuccess: (_r, v) => {
      toast.success(v.archived ? "Przeniesiono do archiwum" : "Przywrócono z archiwum");
      inv();
    },
    onError: onErr,
  });
  const setStage = trpc.orders.setStage.useMutation({
    onSuccess: () => {
      toast.success("Zmieniono etap");
      setSelected([]);
      inv();
    },
    onError: onErr,
  });
  const setMm = trpc.orders.setMm.useMutation({
    onSuccess: (_r, v) => {
      toast.success(v.done ? `MM zaznaczone${v.who ? ` – ${v.who}` : ""}` : "MM cofnięte");
      inv();
    },
    onError: onErr,
  });
  const clearProblem = trpc.orders.clearProblem.useMutation({
    onSuccess: () => {
      toast.success("Brak oznaczony jako rozwiązany");
      inv();
    },
    onError: onErr,
  });
  const addLines = trpc.orders.addLines.useMutation({
    onSuccess: () => {
      toast.success("Dodano pozycje z braków");
      setShortages(false);
      inv();
    },
    onError: onErr,
  });
  const o = q.data;
  const isBiuro = can(["biuro"]);
  const stagesForRole = useMemo(
    () =>
      STAGE_ORDER.filter(
        s =>
          // Zamówienie kończy się na „Przyjęte na magazynie” (pakowanie i wyjazd – w Wysyłkach FBA).
          STAGE_ORDER.indexOf(s) <= 4 &&
          (role === "biuro" ||
            (role === "produkcja" && STAGE_ORDER.indexOf(s) <= 3) ||
            (role === "magazyn" && s === "przyjete"))
      ),
    [role]
  );
  const lines = useMemo(
    () =>
      [...(o?.lines ?? [])].sort(
        (a, b) => Number(b.priority) - Number(a.priority) || a.position - b.position
      ),
    [o?.lines]
  );

  if (q.isLoading)
    return (
      <main className="sales-page">
        <Skeleton />
      </main>
    );
  if (!o)
    return (
      <main className="sales-page">
        <p>
          Nie znaleziono zamówienia. <Link href="/zamowienia">Wróć do listy</Link>
        </p>
      </main>
    );
  const draft = o.status === "szkic";
  const sent = !draft;
  const doSend = () => {
    const who = requireName();
    if (!who) return;
    send.mutate({ id, who });
  };
  const exportOrder = () =>
    downloadCsv(`${o.title.replace(/[\s.()\/]+/g, "-")}.csv`, [
      [
        "EAN",
        "Produkt",
        "Nazwa DE",
        "Na FBA",
        "Na FBM",
        "Razem",
        "Kartony",
        "Pilne",
        "Etap",
        "Termin",
        "Wykonano",
        "Kto wykonał",
        "Zgłoszony brak",
        "Surowiec",
        "Potrzeba surowca kg",
        "Brakuje surowca kg",
        "MM",
        "Spakował(a)",
      ],
      ...lines.map(l => [
        l.product?.ean,
        l.product?.namePl,
        l.product?.nameDe,
        l.qtyFba,
        l.qtyFbm,
        l.total,
        l.cartons,
        l.priority ? "PILNE" : "",
        STAGE_LABEL[l.stage],
        l.plannedDate,
        l.producedQty,
        l.producedBy,
        l.problemReason ? `${l.problemReason}${l.problemQty ? ` (${l.problemQty} szt.)` : ""}` : "",
        l.raw?.name,
        l.alloc?.needKg != null ? String(l.alloc.needKg).replace(".", ",") : "",
        l.alloc?.missingKg != null ? String(l.alloc.missingKg).replace(".", ",") : "",
        l.qtyFba ? (l.mmDone ? "tak" : "nie") : "",
        l.packedBy,
      ]),
    ]);

  return (
    <main className={`sales-page order-detail ${draft ? "is-draft" : ""}`}>
      <NamesDatalist />
      <Link href="/zamowienia" className="back-link">
        <ArrowLeft size={14} />
        Lista zamówień
      </Link>
      <header className="sales-head">
        <div>
          {editTitle !== null ? (
            <div className="title-edit">
              <input
                value={editTitle}
                onChange={e => setEditTitle(e.target.value)}
                autoFocus
                onKeyDown={e => {
                  if (e.key === "Enter" && editTitle.trim())
                    update.mutate({ id, title: editTitle.trim() });
                  if (e.key === "Escape") setEditTitle(null);
                }}
              />
              <button
                className="button primary small"
                onClick={() => editTitle.trim() && update.mutate({ id, title: editTitle.trim() })}
              >
                <Save size={13} />
                Zapisz
              </button>
            </div>
          ) : (
            <h1>
              {o.title}{" "}
              {isBiuro && (
                <button
                  className="sc-icon-btn"
                  onClick={() => setEditTitle(o.title)}
                  aria-label="Zmień nazwę"
                >
                  <Pencil size={14} />
                </button>
              )}
              {o.archivedAt && <span className="stage-chip st-szkic">W archiwum</span>}
            </h1>
          )}
          <p>
            <StageChip stage={o.stage} /> · {o.createdBy ? `założył(a) ${o.createdBy}, ` : ""}
            {fmtDate(o.createdAt, true)}
            {o.sentAt
              ? ` · wysłano na produkcję ${fmtDate(o.sentAt, true)}${o.sentBy ? ` (${o.sentBy})` : ""}`
              : " · jeszcze nie wysłano na produkcję"}
          </p>
        </div>
        <div className="sales-head-actions">
          <button
            className="sc-chip print-btn"
            onClick={() =>
              printProductionSheet({
                title: o.title,
                subtitle: `${o.sentAt ? `Wysłano na produkcję ${fmtDate(o.sentAt, true)}${o.sentBy ? ` (${o.sentBy})` : ""}` : "SZKIC – jeszcze niewysłane na produkcję"}`,
                lines,
                who: name || null,
              })
            }
          >
            <Printer size={14} />
            Drukuj dla produkcji
          </button>
          <button className="sc-chip" onClick={exportOrder}>
            <Download size={14} />
            Eksport CSV
          </button>
          {isBiuro && sent && o.canRevert && (
            <button
              className="sc-chip"
              onClick={() => {
                const who = requireName();
                if (who) revert.mutate({ id, who });
              }}
              title="Możliwe, dopóki produkcja nic nie wpisała"
            >
              <Undo2 size={14} />
              Cofnij do szkicu
            </button>
          )}
          {isBiuro && o.complete && !o.archivedAt && (
            <button
              className="sc-chip"
              onClick={() => archive.mutate({ id, archived: true, who: name || null })}
            >
              <Archive size={14} />
              Do archiwum
            </button>
          )}
          {isBiuro && o.archivedAt && (
            <button
              className="sc-chip"
              onClick={() => archive.mutate({ id, archived: false, who: name || null })}
            >
              <ArchiveRestore size={14} />
              Przywróć z archiwum
            </button>
          )}
          {isBiuro && (
            <button className="sc-chip danger" onClick={() => setDialog({ kind: "delete" })}>
              <Trash2 size={14} />
              Usuń
            </button>
          )}
        </div>
      </header>

      <section className="sc-widget ord-summary">
        <div className="ord-sum-nums">
          <div>
            <span>Pozycji</span>
            <b>{o.lineCount}</b>
          </div>
          <div>
            <span>Na FBA</span>
            <b>{fmt(o.qtyFba)}</b>
          </div>
          <div>
            <span>Na FBM</span>
            <b>{fmt(o.qtyFbm)}</b>
          </div>
          <div>
            <span>Razem szt.</span>
            <b>{fmt(o.qtyFba + o.qtyFbm)}</b>
          </div>
          <div>
            <span>Wyprodukowano</span>
            <b>{fmt(o.progress.produced)}</b>
          </div>
          {o.problemCount > 0 && (
            <div className="sum-bad">
              <span>Zgłoszone braki</span>
              <b>{o.problemCount}</b>
            </div>
          )}
        </div>
        {o.lineCount > 0 && (
          <>
            <ProgressBar p={o.progress} big />
            <ProgressLegend />
          </>
        )}
      </section>

      {draft ? (
        isBiuro && (
          <div className="ord-toolbar">
            <LineAdder orderId={id} existing={o.lines.map(l => l.productId)} />
            <button className="sc-chip" onClick={() => setShortages(true)}>
              <Sparkles size={14} />
              Dodaj z braków
            </button>
          </div>
        )
      ) : (
        <div className="lock-note">
          <Lock size={14} />
          <span>
            <b>Zamówienie jest u produkcji – ilości i pozycje są zablokowane.</b>{" "}
            {isBiuro
              ? "Zmianę zrób przyciskiem „Korekta” przy pozycji (z powodem – trafi do notatek). Nowe produkty dodaj w nowym zamówieniu."
              : role === "produkcja"
                ? "Wpisujesz termin, wykonanie i zgłaszasz braki."
                : role === "magazyn"
                  ? "Zaznaczasz przyjęcie, spakowanie, wysyłkę i MM; dodajesz listy przewozowe."
                  : "Tylko podgląd."}
          </span>
        </div>
      )}
      {!isBiuro && draft && (
        <div className="role-note block">
          <Lock size={13} />
          To szkic biura – produkcja zobaczy go po wysłaniu.
        </div>
      )}

      {selected.length > 0 && stagesForRole.length > 0 && (
        <div className="bulk-bar">
          Zaznaczono {selected.length} poz. · ustaw etap:
          {stagesForRole.map(s => (
            <button
              key={s}
              className="sc-chip"
              onClick={() => {
                const who = requireName();
                if (who) setStage.mutate({ lineIds: selected, stage: s, who });
              }}
            >
              {STAGE_LABEL[s]}
            </button>
          ))}
          <button className="sc-chip" onClick={() => setSelected([])}>
            Anuluj
          </button>
        </div>
      )}

      <section className="sc-widget sales-table-wrap">
        <div className="table-scroll">
          <table className="sales-table ord-lines m-cards">
            <thead>
              <tr>
                {stagesForRole.length > 0 && sent && (
                  <th className="sel-col">
                    <input
                      type="checkbox"
                      checked={lines.length > 0 && selected.length === lines.length}
                      onChange={e => setSelected(e.target.checked ? lines.map(l => l.id) : [])}
                      aria-label="Zaznacz wszystkie"
                    />
                  </th>
                )}
                <th>Produkt</th>
                <th className="num">Na FBA</th>
                <th className="num">Na FBM</th>
                <th className="num">
                  Razem<small className="th-sub">kartony</small>
                </th>
                <th>
                  Surowiec<small className="th-sub">tylko informacja</small>
                </th>
                <th>Etap</th>
                <th>Termin produkcji</th>
                <th>
                  Wykonano<small className="th-sub">kto wykonał</small>
                </th>
                <th>
                  Magazyn<small className="th-sub">kto przyjął / spakował</small>
                </th>
              </tr>
            </thead>
            <tbody>
              {lines.map(l => (
                <tr
                  key={l.id}
                  className={`no-click ${selected.includes(l.id) ? "selected" : ""} ${l.priority ? "urgent" : ""} ${l.problemReason ? "has-problem" : ""}`}
                >
                  {stagesForRole.length > 0 && sent && (
                    <td className="sel-col">
                      <input
                        type="checkbox"
                        checked={selected.includes(l.id)}
                        onChange={e =>
                          setSelected(s =>
                            e.target.checked ? [...s, l.id] : s.filter(x => x !== l.id)
                          )
                        }
                        aria-label="Zaznacz pozycję"
                      />
                    </td>
                  )}
                  <td className="prod-cell">
                    <button
                      className={`urgent-btn ${l.priority ? "on" : ""}`}
                      disabled={!isBiuro}
                      onClick={() =>
                        updateLine.mutate({ id: l.id, priority: !l.priority, who: name || null })
                      }
                      title={
                        isBiuro
                          ? l.priority
                            ? "Kliknij, aby zdjąć „Pilne”"
                            : "Oznacz jako pilne"
                          : ""
                      }
                    >
                      <Zap size={12} />
                      {l.priority ? "PILNE" : "Oznacz jako pilne"}
                    </button>
                    {l.product ? (
                      <ProductHover productId={l.product.id} ean={l.product.ean} info={info}>
                        <ProductName
                          pl={l.product.namePl}
                          de={l.product.nameDe}
                          ean={l.product.ean}
                        />
                      </ProductHover>
                    ) : (
                      <ProductName pl={null} />
                    )}
                    <span className="prod-flags">
                      {l.product?.orderBlocked && (
                        <span className="block-chip" title={l.product.orderBlockReason ?? ""}>
                          <Ban size={11} />
                          Nie zamawiamy
                          {l.product.orderBlockReason ? `: ${l.product.orderBlockReason}` : ""}
                        </span>
                      )}
                      {l.raw?.supplyStatus && (
                        <SupplyBadge raw={l.raw} statuses={statuses} compact />
                      )}
                    </span>
                    {l.problemReason && (
                      <div className="problem-inline">
                        <AlertOctagon size={13} />
                        <span>
                          <b>Brak: {l.problemReason}</b>
                          {l.problemQty ? ` – nie da się zrobić ${fmt(l.problemQty)} szt.` : ""}
                          {l.problemNote ? ` · ${l.problemNote}` : ""}
                          <small>
                            {l.problemBy}
                            {l.problemAt ? ` · ${fmtDate(l.problemAt, true)}` : ""}
                          </small>
                        </span>
                        <span className="problem-actions">
                          {isBiuro && (
                            <button
                              className="sc-chip tiny"
                              onClick={() => setDialog({ kind: "correct", line: l })}
                            >
                              Korekta
                            </button>
                          )}
                          {can(["biuro", "produkcja"]) && (
                            <button
                              className="sc-chip tiny"
                              onClick={() => {
                                const who = requireName();
                                if (who) clearProblem.mutate({ lineId: l.id, who });
                              }}
                            >
                              Rozwiązane / czekamy dalej
                            </button>
                          )}
                        </span>
                      </div>
                    )}
                    <div className="line-actions">
                      {isBiuro && draft && (
                        <button
                          className="sc-icon-btn"
                          title="Usuń pozycję"
                          onClick={() => removeLine.mutate({ id: l.id, who: name || null })}
                          aria-label="Usuń pozycję"
                        >
                          <Trash2 size={13} />
                        </button>
                      )}
                      {isBiuro && sent && !l.problemReason && (
                        <button
                          className="sc-chip tiny"
                          onClick={() => setDialog({ kind: "correct", line: l })}
                        >
                          <Pencil size={11} />
                          Korekta
                        </button>
                      )}
                      {can(["biuro", "produkcja"]) &&
                        sent &&
                        !l.problemReason &&
                        l.producedQty < l.total && (
                          <button
                            className="sc-chip tiny warn"
                            onClick={() => setDialog({ kind: "problem", line: l })}
                          >
                            <AlertOctagon size={11} />
                            Zgłoś brak
                          </button>
                        )}
                    </div>
                  </td>
                  <td className="num">
                    <QtyCell
                      value={l.qtyFba}
                      editable={isBiuro && draft}
                      onSave={n => updateLine.mutate({ id: l.id, qtyFba: n, who: name || null })}
                    />
                  </td>
                  <td className="num">
                    <QtyCell
                      value={l.qtyFbm}
                      editable={isBiuro && draft}
                      onSave={n => updateLine.mutate({ id: l.id, qtyFbm: n, who: name || null })}
                    />
                  </td>
                  <td className="num strong">
                    {fmt(l.total)}
                    <small className="prod-ean">
                      {l.cartons != null ? `${fmt(l.cartons)} kart.` : "brak szt./karton"}
                    </small>
                  </td>
                  <td>
                    <RawInfo line={l} />
                  </td>
                  <td>
                    {stagesForRole.length > 0 && sent ? (
                      <select
                        className={`stage-select st-${l.stage}`}
                        value={l.stage}
                        onChange={e => {
                          const who = requireName();
                          if (who)
                            setStage.mutate({
                              lineIds: [l.id],
                              stage: e.target.value as (typeof STAGE_ORDER)[number],
                              who,
                            });
                        }}
                        aria-label="Etap pozycji"
                      >
                        {STAGE_ORDER.filter(
                          (s, i) =>
                            s === l.stage || (i <= 4 && !(role === "produkcja" && s === "przyjete"))
                        ).map(s => (
                          <option
                            key={s}
                            value={s}
                            disabled={!stagesForRole.includes(s) && s !== l.stage}
                          >
                            {STAGE_LABEL[s]}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <StageChip stage={draft ? "szkic" : l.stage} />
                    )}
                  </td>
                  <td>
                    {can(["biuro", "produkcja"]) && sent ? (
                      <input
                        type="date"
                        className="date-input"
                        value={l.plannedDate ?? ""}
                        onChange={e =>
                          updateLine.mutate({
                            id: l.id,
                            plannedDate: e.target.value || null,
                            who: name || null,
                          })
                        }
                        aria-label="Termin produkcji"
                      />
                    ) : l.plannedDate ? (
                      fmtDate(l.plannedDate)
                    ) : (
                      <span className="muted">—</span>
                    )}
                  </td>
                  <td>
                    <div className="produced-cell">
                      <span>
                        <b>{fmt(l.producedQty)}</b> / {fmt(l.total)}
                      </span>
                      <span className="mini-bar">
                        <i
                          style={{
                            width: `${l.total ? Math.min(100, (l.producedQty / l.total) * 100) : 0}%`,
                          }}
                        />
                      </span>
                      {l.producedBy && <small className="muted">{l.producedBy}</small>}
                      {sent && can(["biuro", "produkcja"]) && l.producedQty < l.total && (
                        <ProducedButton line={l} />
                      )}
                    </div>
                  </td>
                  <td className="small-cell">
                    {[
                      l.receivedBy && `przyjął(a): ${l.receivedBy}`,
                      l.packedBy && `spakował(a): ${l.packedBy}`,
                      l.shippedBy && `wysłał(a): ${l.shippedBy}`,
                    ]
                      .filter(Boolean)
                      .join(" · ") || <span className="muted">—</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!lines.length && (
            <div className="sc-empty">
              Brak pozycji.{" "}
              {isBiuro && draft ? "Dodaj produkt powyżej albo kliknij „Dodaj z braków”." : ""}
            </div>
          )}
        </div>
      </section>

      <div className="ord-bottom">
        <NotesChat order={o} />
      </div>

      <section className="sc-widget ord-box">
        <button className="history-toggle" onClick={() => setHistoryOpen(v => !v)}>
          <History size={15} />
          Historia zamówienia ({o.events.length})
          {historyOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
        </button>
        {historyOpen && (
          <ul className="pc-history">
            {o.events.map(e => {
              const line = o.lines.find(x => x.id === e.lineId);
              return (
                <li key={e.id}>
                  <History size={13} />
                  <div>
                    <b>{e.kind}</b>
                    {line ? ` · ${line.product?.namePl}` : ""}
                    {e.qty != null ? ` · ${fmt(e.qty)} szt.` : ""}
                    {e.note ? ` · ${e.note}` : ""}
                    <small>
                      {e.who ?? "—"}
                      {e.role ? ` (${e.role})` : ""} · {fmtDate(e.at, true)}
                    </small>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {isBiuro && draft && (
        <div className="draft-bar">
          <span>
            <b>Szkic</b> – możesz zostawić niekompletny i wrócić później. Produkcja zobaczy pozycje
            po kliknięciu „Wyślij na produkcję”.
          </span>
          <button
            className="sc-chip"
            onClick={() => {
              toast.success(`Zapisano szkic „${o.title}”`);
              navigate("/zamowienia");
            }}
          >
            <Save size={14} />
            Zapisz szkic
          </button>
          <button
            className="button primary"
            disabled={!o.lines.length || send.isPending}
            onClick={doSend}
            title={!o.lines.length ? "Dodaj chociaż jedną pozycję" : ""}
          >
            <Send size={15} />
            Wyślij na produkcję
          </button>
        </div>
      )}

      {shortages && (
        <FromShortagesDialog
          existingProductIds={o.lines.map(l => l.productId)}
          busy={addLines.isPending}
          onClose={() => setShortages(false)}
          onAdd={ls => addLines.mutate({ orderId: id, lines: ls, who: name || null })}
        />
      )}
      {dialog?.kind === "problem" && (
        <ProblemDialog
          line={dialog.line}
          reasons={o.problemReasons}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === "correct" && (
        <CorrectionDialog line={dialog.line} onClose={() => setDialog(null)} />
      )}
      {dialog?.kind === "delete" && <DeleteDialog order={o} onClose={() => setDialog(null)} />}
    </main>
  );
}
