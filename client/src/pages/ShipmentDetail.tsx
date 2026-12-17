import { PackTimer, PrintedMark } from "@/components/PackTimer";
import { ask } from "@/components/Confirm";
import { useMemo, useState } from "react";
import { Skeleton } from "@/components/Skeleton";
import { Link, useLocation, useParams } from "wouter";
import { toast } from "sonner";
import type { inferRouterOutputs } from "@trpc/server";
import type { AppRouter } from "../../../server/routers";
import { trpc } from "@/lib/trpc";
import { useRole } from "@/hooks/useRole";
import { usePanelName, useRequireName } from "@/pages/orders/shared";
import { fmt, longDay, SHIP_STATUS } from "@/pages/Shipments";
import { useProductInfo } from "@/pages/orders/ProductInfo";
import {
  AlertOctagon,
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronUp,
  FileText,
  History,
  Loader2,
  Package,
  PackageCheck,
  MessageSquare,
  Pencil,
  Send,
  Plus,
  Search,
  StickyNote,
  Trash2,
  Truck,
  Undo2,
  Upload,
  Users,
  X,
  Zap,
} from "lucide-react";

type Detail = inferRouterOutputs<AppRouter>["shipments"]["get"];
type Item = Detail["items"][number];
const fileToB64 = (f: File) =>
  new Promise<string>((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result).split(",")[1] ?? "");
    r.onerror = rej;
    r.readAsDataURL(f);
  });

export default function ShipmentDetail() {
  const params = useParams<{ id: string }>();
  const id = Number(params.id);
  const [, navigate] = useLocation();
  const { can } = useRole();
  const isBiuro = can(["biuro"]);
  const canPack = can(["biuro", "magazyn"]);
  const [name] = usePanelName();
  const requireName = useRequireName();
  const utils = trpc.useUtils();
  const q = trpc.shipments.get.useQuery(
    { id },
    { enabled: Number.isFinite(id), refetchInterval: 20_000 }
  );
  const [editTitle, setEditTitle] = useState<string | null>(null);
  const [editDate, setEditDate] = useState<string | null>(null);
  const [pool, setPool] = useState(false);
  const [history, setHistory] = useState(false);
  const inv = () => utils.shipments.invalidate();
  const onErr = (e: { message: string }) => toast.error(e.message);
  const update = trpc.shipments.update.useMutation({
    onSuccess: () => {
      setEditTitle(null);
      setEditDate(null);
      inv();
    },
    onError: onErr,
  });
  const shipped = trpc.shipments.markShipped.useMutation({
    onSuccess: r => {
      toast.success(
        `Wysyłka wyjechała – jest w archiwum${r.orderLines ? `. W zamówieniach ${r.orderLines} ${r.orderLines === 1 ? "pozycja ma" : "poz. ma"} etap „Wysłane”` : ""}`
      );
      inv();
      utils.orders.invalidate();
    },
    onError: onErr,
  });
  const undo = trpc.shipments.undoShipped.useMutation({
    onSuccess: r => {
      toast.success(
        `Cofnięto wyjazd${r.orderLines ? ` – ${r.orderLines} poz. w zamówieniach wróciło do poprzedniego etapu` : ""}`
      );
      inv();
      utils.orders.invalidate();
    },
    onError: onErr,
  });
  const stage = trpc.shipments.setStage.useMutation({
    onSuccess: (_r, v) => {
      if (v.done) toast.success("Wysyłka spakowana");
      inv();
    },
    onError: onErr,
  });
  const remove = trpc.shipments.remove.useMutation({
    onSuccess: () => {
      toast.success("Usunięto wysyłkę");
      utils.shipments.invalidate();
      navigate("/wysylki");
    },
    onError: onErr,
  });
  const s = q.data;
  if (q.isLoading)
    return (
      <main className="sales-page">
        <Skeleton />
      </main>
    );
  if (!s)
    return (
      <main className="sales-page">
        <p>
          Nie znaleziono wysyłki. <Link href="/wysylki">Wróć do listy</Link>
        </p>
      </main>
    );
  const sent = s.status === "wyslana";
  const st = SHIP_STATUS[s.status];
  const notPacked = s.items.filter(i => i.status !== "spakowana").length;
  const pct = s.cartons ? Math.round((s.packed / s.cartons) * 100) : 0;

  return (
    <main className="sales-page shipment-detail">
      <Link href={`/wysylki?dzien=${s.departureDate}`} className="back-link">
        <ArrowLeft size={14} />
        Plan wyjazdów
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
                    update.mutate({ id, title: editTitle.trim(), who: name || null });
                  if (e.key === "Escape") setEditTitle(null);
                }}
              />
              <button
                className="button primary small"
                onClick={() =>
                  editTitle.trim() &&
                  update.mutate({ id, title: editTitle.trim(), who: name || null })
                }
              >
                Zapisz
              </button>
              <button className="sc-chip" onClick={() => setEditTitle(null)}>
                Anuluj
              </button>
            </div>
          ) : (
            <h1>
              {s.title}{" "}
              {isBiuro && !sent && (
                <button
                  className="sc-icon-btn"
                  onClick={() => setEditTitle(s.title)}
                  aria-label="Zmień nazwę"
                >
                  <Pencil size={14} />
                </button>
              )}
            </h1>
          )}
          <p>
            <span className={`ship-status ${st.cls}`}>{st.label}</span> · wyjazd:{" "}
            {editDate !== null ? (
              <span className="ship-inline-date">
                <input type="date" value={editDate} onChange={e => setEditDate(e.target.value)} />
                <button
                  className="button primary small"
                  disabled={!editDate}
                  onClick={() => update.mutate({ id, departureDate: editDate, who: name || null })}
                >
                  Zapisz
                </button>
                <button className="sc-chip" onClick={() => setEditDate(null)}>
                  Anuluj
                </button>
              </span>
            ) : (
              <>
                <b>{longDay(s.departureDate)}</b>
                {isBiuro && !sent && (
                  <button className="link-btn" onClick={() => setEditDate(s.departureDate)}>
                    zmień dzień
                  </button>
                )}
              </>
            )}
            {s.createdBy ? ` · założył(a) ${s.createdBy}` : ""}
            {sent && s.shippedAt
              ? ` · wyjechała ${new Date(s.shippedAt).toLocaleString("pl-PL", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}${s.shippedBy ? ` (${s.shippedBy})` : ""}`
              : ""}
          </p>
        </div>
        <div className="sales-head-actions">
          {sent
            ? canPack && (
                <button className="sc-chip" onClick={() => undo.mutate({ id, who: name || null })}>
                  <Undo2 size={14} />
                  Cofnij wyjazd
                </button>
              )
            : canPack &&
              s.items.length > 0 &&
              (!s.packedAt ? (
                <button
                  className={s.allPacked ? "button primary small" : "sc-chip"}
                  onClick={() => {
                    const who = requireName();
                    if (!who) return;
                    if (s.allPacked) {
                      stage.mutate({ id, step: "spakowana", done: true, who });
                      return;
                    }
                    void ask(
                      `${notPacked} ${notPacked === 1 ? "produkt nie jest" : "produkty nie są"} jeszcze spakowane do końca. Oznaczyć całą wysyłkę jako spakowaną?`,
                      { ok: "Tak, spakowana" }
                    ).then(ok => {
                      if (ok) stage.mutate({ id, step: "spakowana", done: true, who });
                    });
                  }}
                >
                  <Package size={14} />
                  Wysyłka spakowana
                </button>
              ) : (
                <button
                  className="button primary small"
                  onClick={() => {
                    const who = requireName();
                    if (who) shipped.mutate({ id, who });
                  }}
                >
                  <Truck size={14} />
                  Wysyłka wyjechała
                </button>
              ))}
          {isBiuro && (
            <button
              className="sc-chip danger"
              onClick={() => {
                void ask(`Usunąć „${s.title}” razem z etykietami? Tego nie da się cofnąć.`, {
                  danger: true,
                  ok: "Usuń",
                }).then(ok => {
                  if (ok) remove.mutate({ id, who: name || null });
                });
              }}
            >
              <Trash2 size={14} />
              Usuń
            </button>
          )}
        </div>
      </header>

      <ol className="ship-steps" aria-label="Etapy wysyłki">
        {[
          { k: "plan", label: "Do spakowania", at: s.createdAt, by: s.createdBy, done: true },
          {
            k: "pakowanie",
            label: "W pakowaniu",
            at: null,
            by: null,
            done: s.packed > 0 || !!s.packedAt,
            info: `${s.packed} / ${s.cartons} kart.`,
          },
          {
            k: "spakowana",
            label: "Spakowana",
            at: s.packedAt,
            by: s.packedBy,
            done: !!s.packedAt,
          },
          {
            k: "wyslana",
            label: "Wyjechała",
            at: s.shippedAt,
            by: s.shippedBy,
            done: !!s.shippedAt,
          },
        ].map((st, i, arr) => {
          const current = st.done && !arr[i + 1]?.done;
          const undoable = canPack && !sent && current && st.k === "spakowana";
          return (
            <li key={st.k} className={`${st.done ? "done" : ""} ${current ? "current" : ""}`}>
              <i>{st.done ? <Check size={12} /> : i + 1}</i>
              <span>
                <b>{st.label}</b>
                {st.done && st.at ? (
                  <small>
                    {new Date(st.at).toLocaleString("pl-PL", {
                      day: "2-digit",
                      month: "2-digit",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                    {st.by ? ` · ${st.by}` : ""}
                  </small>
                ) : (
                  <small>
                    {"info" in st && st.info
                      ? st.info
                      : st.k === "spakowana"
                        ? "wszystkie kartony gotowe"
                        : st.k === "wyslana"
                          ? "kurier zabrał"
                          : ""}
                  </small>
                )}
                {undoable && (
                  <button
                    className="link-btn"
                    onClick={() => {
                      const who = requireName();
                      if (who)
                        stage.mutate({
                          id,
                          step: "spakowana",
                          done: false,
                          who,
                        });
                    }}
                  >
                    cofnij
                  </button>
                )}
              </span>
            </li>
          );
        })}
      </ol>

      <section className="sc-widget ord-summary">
        <div className="ord-sum-nums">
          <div>
            <span>Produkty</span>
            <b>{s.itemCount}</b>
          </div>
          <div>
            <span>Kartony</span>
            <b>{s.cartons}</b>
          </div>
          <div>
            <span>Sztuk na Amazon</span>
            <b>{fmt(s.qty)}</b>
            {s.units !== s.qty && (
              <small className="prod-ean">= {fmt(s.units)} szt. produktu</small>
            )}
          </div>
          <div>
            <span>≈ Palety</span>
            <b>{fmt(s.pallets, 1)}</b>
            <small className="prod-ean">
              limit dnia ≈ {s.limit} ({s.trucks} {s.trucks === 1 ? "auto" : "auta"})
            </small>
          </div>
          <div>
            <span>MM zrobione</span>
            <b>
              {s.mmDone} / {s.itemCount}
            </b>
          </div>
        </div>
        <div className="ship-progress">
          <span className="ship-mini-bar big">
            <i style={{ width: `${pct}%` }} />
          </span>
          <b>
            Spakowane: {s.packed} / {s.cartons} kartonów ({pct}%)
          </b>
        </div>
      </section>

      {isBiuro && !sent && (
        <div className="ord-toolbar">
          <ItemAdder shipmentId={id} existing={s.items.map(i => i.productId)} />
          <button className="sc-chip" onClick={() => setPool(true)}>
            <PackageCheck size={14} />
            Dodaj z zamówień (FBA)
          </button>
        </div>
      )}

      <section className="sc-widget sales-table-wrap">
        {s.items.length ? (
          <div className="table-scroll">
            <table className="sales-table ship-table m-cards">
              <thead>
                <tr>
                  <th>Produkt</th>
                  <th>
                    Ilość<small className="th-sub">kartony × sztuk w kartonie</small>
                  </th>
                  <th>
                    Etykiety<small className="th-sub">plik · wydruk</small>
                  </th>
                  <th title="MM – przesunięcie magazynowe">MM</th>
                  <th>Pakowanie</th>
                  <th>
                    <span className="sr-only">Akcje</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {[...s.items]
                  .sort((a, b) => Number(b.urgent) - Number(a.urgent))
                  .map(it => (
                    <ItemRow
                      key={it.id}
                      it={it}
                      sent={sent}
                      isBiuro={isBiuro}
                      canPack={canPack}
                      noteCount={s.chat.filter(n => n.itemId === it.id).length}
                    />
                  ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="sc-empty">
            <PackageCheck size={22} />
            <span>
              Wysyłka jest pusta.
              {isBiuro
                ? " Dodaj produkt w polu powyżej, a potem wgraj pod nim etykietę FBA i DHL."
                : ""}
            </span>
            {isBiuro && !sent && (
              <button className="button primary small" onClick={() => setPool(true)}>
                <PackageCheck size={14} />
                Dodaj z zamówień (FBA)
              </button>
            )}
          </div>
        )}
      </section>

      <ShipmentNotes s={s} />

      <section className="sc-widget ord-box ord-history">
        <button className="history-toggle" onClick={() => setHistory(h => !h)}>
          <History size={15} />
          Historia wysyłki ({s.events.length})
          {history ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
        </button>
        {history && (
          <ul className="pc-history">
            {s.events.map(e => {
              const it = s.items.find(x => x.id === e.itemId);
              return (
                <li key={e.id}>
                  <History size={13} />
                  <div>
                    <b>{e.kind}</b>
                    {it ? ` · ${it.product?.namePl}` : ""}
                    {e.cartons ? ` · ${e.cartons} kart.` : ""}
                    {e.note ? ` · ${e.note}` : ""}
                    <small>
                      {e.who ?? "—"} · {e.at ? new Date(e.at).toLocaleString("pl-PL") : ""}
                    </small>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
      {pool && (
        <PoolDialog
          shipmentId={id}
          existing={s.items.map(i => i.productId)}
          onClose={() => setPool(false)}
        />
      )}
    </main>
  );
}

function LabelSlot({
  it,
  kind,
  editable,
  canPrint,
}: {
  it: Item;
  kind: "fba" | "dhl";
  editable: boolean;
  canPrint: boolean;
}) {
  const utils = trpc.useUtils();
  const [name] = usePanelName();
  const set = trpc.shipments.setLabel.useMutation({
    onSuccess: r => {
      toast.success(
        `Dodano etykietę ${kind.toUpperCase()}`,
        r.filled ? { description: `Uzupełniono z etykiety: ${r.filled}` } : undefined
      );
      utils.shipments.invalidate();
    },
    onError: e => toast.error(e.message),
  });
  const rm = trpc.shipments.removeLabel.useMutation({
    onSuccess: () => {
      toast.success("Usunięto etykietę");
      utils.shipments.invalidate();
    },
    onError: e => toast.error(e.message),
  });
  const has = kind === "fba" ? it.hasFba : it.hasDhl;
  const fileName = kind === "fba" ? it.fbaFileName : it.dhlFileName;
  const upload = async (f: File) => {
    if (f.size > 30 * 1024 * 1024) {
      toast.error("Plik ma ponad 30 MB");
      return;
    }
    set.mutate({
      itemId: it.id,
      kind,
      file: { name: f.name, base64: await fileToB64(f) },
      who: name || null,
    });
  };
  return (
    <div className={`label-line ${has ? "has" : ""}`}>
      <span className="label-kind">{kind.toUpperCase()}</span>
      {has ? (
        <a
          className="label-btn"
          href={`/api/pliki/wysylka/${it.id}/${kind}`}
          target="_blank"
          rel="noreferrer"
          title={`Otwórz: ${fileName ?? ""}`}
        >
          <FileText size={13} />
          PDF
        </a>
      ) : (
        <span className="label-btn missing">brak</span>
      )}
      {editable && (
        <label className="label-up" title={has ? "Podmień PDF" : "Wgraj PDF"}>
          <Upload size={12} />
          {has ? "podmień" : "wgraj"}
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
      )}
      {editable && has && (
        <button
          className="label-rm"
          onClick={() => rm.mutate({ itemId: it.id, kind, who: name || null })}
          title="Usuń etykietę"
          aria-label={`Usuń etykietę ${kind.toUpperCase()}`}
        >
          <X size={11} />
        </button>
      )}
      {set.isPending && <Loader2 className="spin" size={13} />}
      {has && <PrintedMark it={it} kind={kind} canPack={canPrint} />}
      {kind === "fba" && it.fbaId && (
        <small className="label-ref">
          {it.fbaId}
          {it.destinationCode ? ` · ${it.destinationCode}` : ""}
        </small>
      )}
    </div>
  );
}

/** Notatki do wysyłki – tak samo jak w zamówieniach: rozmowa biura z magazynem, opcjonalnie przy produkcie. */
function ShipmentNotes({ s }: { s: Detail }) {
  const utils = trpc.useUtils();
  const { role } = useRole();
  const [name] = usePanelName();
  const requireName = useRequireName();
  const [text, setText] = useState("");
  const [itemId, setItemId] = useState("");
  const [editId, setEditId] = useState<number | null>(null);
  const [editText, setEditText] = useState("");
  const inv = () => utils.shipments.invalidate();
  const onError = (e: { message: string }) => toast.error(e.message);
  const add = trpc.shipments.addNote.useMutation({
    onSuccess: () => {
      setText("");
      setItemId("");
      inv();
    },
    onError,
  });
  const edit = trpc.shipments.editNote.useMutation({
    onSuccess: () => {
      setEditId(null);
      inv();
    },
    onError,
  });
  const del = trpc.shipments.deleteNote.useMutation({ onSuccess: inv, onError });
  const itemName = (id: number | null) =>
    id ? s.items.find(i => i.id === id)?.product?.namePl : null;
  const submit = () => {
    const who = requireName();
    if (!who || !text.trim()) return;
    add.mutate({
      shipmentId: s.id,
      text: text.trim(),
      who,
      itemId: itemId ? Number(itemId) : null,
    });
  };
  return (
    <section className="sc-widget ord-box notes-chat" id="notatki">
      <h3>
        <MessageSquare size={15} />
        Notatki do wysyłki <small>{s.chat.length}</small>
      </h3>
      <div className="chat-list">
        {s.chat.length ? (
          s.chat.map(n => {
            const mine = n.who === name;
            const canEdit = mine || role === "biuro";
            return (
              <div key={n.id} className={`chat-msg k-notatka ${mine ? "mine" : ""}`}>
                <div className="chat-head">
                  <span className="chat-kind k-notatka">Notatka</span>
                  <b>{n.who ?? "—"}</b>
                  {n.role && <small>{n.role}</small>}
                  <small>
                    {new Date(n.at as unknown as string).toLocaleString("pl-PL", {
                      day: "2-digit",
                      month: "2-digit",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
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
                        onClick={() => {
                          const who = requireName();
                          if (who) del.mutate({ id: n.id, who });
                        }}
                        aria-label="Usuń notatkę"
                      >
                        <Trash2 size={12} />
                      </button>
                    </span>
                  )}
                </div>
                {n.itemId && <div className="chat-line">dotyczy: {itemName(n.itemId) ?? "?"}</div>}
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
                        onClick={() => {
                          const who = requireName();
                          if (who) edit.mutate({ id: n.id, text: editText.trim(), who });
                        }}
                      >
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
            Brak notatek. Np. „da się zrobić 5 z 10 kartonów” – widzą je biuro i magazyn.
          </p>
        )}
      </div>
      <div className="chat-input">
        <textarea
          rows={2}
          value={text}
          onChange={e => setText(e.target.value)}
          placeholder="Wpisz notatkę – widzą ją biuro i magazyn"
          onKeyDown={e => {
            if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) submit();
          }}
        />
        <div className="chat-input-row">
          <select
            value={itemId}
            onChange={e => setItemId(e.target.value)}
            aria-label="Dotyczy produktu"
          >
            <option value="">dotyczy całej wysyłki</option>
            {s.items.map(i => (
              <option key={i.id} value={i.id}>
                {i.product?.namePl}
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

/** Kto pakował – kilka osób. Imię dopisuje się samo przy pakowaniu; tu można dodać pozostałe albo poprawić. */
function Packers({ it, canEdit }: { it: Item; canEdit: boolean }) {
  const utils = trpc.useUtils();
  const requireName = useRequireName();
  const [edit, setEdit] = useState<string | null>(null);
  const m = trpc.shipments.setPackers.useMutation({
    onSuccess: () => {
      setEdit(null);
      utils.shipments.invalidate();
    },
    onError: e => toast.error(e.message),
  });
  const names = (it.packedBy ?? "")
    .split(",")
    .map(x => x.trim())
    .filter(Boolean);
  const save = () => {
    const who = requireName();
    if (!who || edit === null) return;
    m.mutate({
      itemId: it.id,
      names: edit
        .split(",")
        .map(x => x.trim())
        .filter(Boolean)
        .slice(0, 8),
      who,
    });
  };
  if (edit !== null)
    return (
      <div className="packers-edit">
        <input
          value={edit}
          autoFocus
          placeholder="np. Ania, Kasia"
          aria-label="Kto pakował (imiona po przecinku)"
          onChange={e => setEdit(e.target.value)}
          onKeyDown={e => {
            if (e.key === "Enter") save();
            if (e.key === "Escape") setEdit(null);
          }}
        />
        <button className="button primary small" onClick={save} disabled={m.isPending}>
          Zapisz
        </button>
        <small>imiona po przecinku</small>
      </div>
    );
  if (!names.length && !canEdit) return null;
  return (
    <div className="packers">
      <Users size={12} />
      {names.length ? <span>{names.join(", ")}</span> : <span className="dim">kto pakował?</span>}
      {canEdit && (
        <button
          className="link-btn"
          onClick={() => setEdit(names.length ? `${names.join(", ")}, ` : "")}
          title="Dopisz osoby, które pakowały"
        >
          {names.length ? "+ dopisz" : "wpisz"}
        </button>
      )}
    </div>
  );
}

function ItemRow({
  it,
  sent,
  isBiuro,
  canPack,
  noteCount = 0,
}: {
  it: Item;
  sent: boolean;
  isBiuro: boolean;
  canPack: boolean;
  noteCount?: number;
}) {
  const utils = trpc.useUtils();
  const requireName = useRequireName();
  const [name] = usePanelName();
  const inv = () => utils.shipments.invalidate();
  const onErr = (e: { message: string }) => toast.error(e.message);
  const [packed, setPacked] = useState<string | null>(null);
  const [cartons, setCartons] = useState<string | null>(null);
  const [qpcEdit, setQpcEdit] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const pack = trpc.shipments.setPacked.useMutation({
    onSuccess: () => {
      setPacked(null);
      inv();
    },
    onError: onErr,
  });
  const upd = trpc.shipments.updateItem.useMutation({
    onSuccess: () => {
      setCartons(null);
      setQpcEdit(null);
      inv();
    },
    onError: onErr,
  });
  const mm = trpc.shipments.setMm.useMutation({ onSuccess: inv, onError: onErr });
  const report = trpc.shipments.reportProblem.useMutation({
    onSuccess: () => {
      toast.success("Zgłoszono brak – biuro dostanie powiadomienie");
      setProblem(null);
      inv();
    },
    onError: onErr,
  });
  const clear = trpc.shipments.clearProblem.useMutation({
    onSuccess: () => {
      toast.success("Brak rozwiązany");
      inv();
    },
    onError: onErr,
  });
  const remove = trpc.shipments.removeItem.useMutation({
    onSuccess: () => {
      toast.success("Usunięto produkt z wysyłki");
      inv();
    },
    onError: onErr,
  });
  const savePacked = (n: number) => {
    const who = requireName();
    if (who) pack.mutate({ itemId: it.id, packed: n, who });
  };
  const editable = isBiuro && !sent;
  const urgentM = trpc.shipments.setUrgent.useMutation({
    onSuccess: () => utils.shipments.invalidate(),
    onError: e => toast.error(e.message),
  });
  return (
    <>
      <tr
        className={`no-click ${it.status === "brak" ? "has-problem" : ""} ${it.status === "spakowana" ? "is-done" : ""} ${it.urgent ? "urgent" : ""}`}
      >
        <td>
          {(isBiuro && !sent) || it.urgent ? (
            <button
              className={`urgent-btn ${it.urgent ? "on" : ""}`}
              disabled={!isBiuro || sent}
              onClick={() => {
                const who = requireName();
                if (who) urgentM.mutate({ itemId: it.id, urgent: !it.urgent, who });
              }}
              title={
                it.urgent
                  ? "Pakować w pierwszej kolejności – kliknij, aby zdjąć"
                  : "Oznacz jako pilne – pakować najpierw"
              }
            >
              <Zap size={12} />
              {it.urgent ? "PILNE" : "Oznacz jako pilne"}
            </button>
          ) : null}
          <b className="prod-name">{it.product?.namePl ?? "?"}</b>
          <small className="prod-ean">EAN {it.product?.ean}</small>
          {noteCount > 0 && (
            <a className="item-note-count" href="#notatki">
              <MessageSquare size={12} /> {noteCount} {noteCount === 1 ? "notatka" : "notatki"}
            </a>
          )}
          {it.problemNote && (
            <div className="problem-inline small">
              <AlertOctagon size={12} />
              Brak: {it.problemNote}
              {canPack && !sent && (
                <button
                  className="link-btn"
                  onClick={() => clear.mutate({ itemId: it.id, who: name || null })}
                >
                  rozwiązane
                </button>
              )}
            </div>
          )}
        </td>
        <td className="qty-cell">
          <div className="qty-line">
            {editable ? (
              <input
                className="qty-input"
                inputMode="numeric"
                value={cartons ?? String(it.cartons || "")}
                placeholder="0"
                onChange={e => setCartons(e.target.value.replace(/\D/g, ""))}
                onBlur={() => {
                  if (cartons !== null && Number(cartons || 0) !== it.cartons)
                    upd.mutate({ id: it.id, cartons: Number(cartons || 0), who: name || null });
                  else setCartons(null);
                }}
                onKeyDown={e => {
                  if (e.key === "Enter") (e.target as HTMLInputElement).blur();
                }}
                aria-label="Kartony"
              />
            ) : (
              <b>{it.cartons}</b>
            )}
            <span>kart. ×</span>
            {editable ? (
              <input
                className="qty-input small"
                inputMode="numeric"
                value={qpcEdit ?? String(it.qtyPerCarton ?? "")}
                placeholder="?"
                onChange={e => setQpcEdit(e.target.value.replace(/\D/g, ""))}
                onBlur={() => {
                  if (qpcEdit !== null && Number(qpcEdit || 0) !== (it.qtyPerCarton ?? 0))
                    upd.mutate({
                      id: it.id,
                      qtyPerCarton: qpcEdit ? Number(qpcEdit) : null,
                      who: name || null,
                    });
                  else setQpcEdit(null);
                }}
                onKeyDown={e => {
                  if (e.key === "Enter") (e.target as HTMLInputElement).blur();
                }}
                aria-label="Sztuk w kartonie"
              />
            ) : (
              <b>{it.qtyPerCarton ?? "?"}</b>
            )}
            <span>szt.</span>
          </div>
          {it.qtyPerCarton ? (
            <small className="qty-sum">
              = <b>{fmt(it.totalQty)}</b> szt. na Amazon
              {it.perSmall > 1 && (
                <>
                  {" "}
                  · <b>{fmt(it.units)}</b> szt. produktu (po {it.perSmall} w małym kartonie)
                </>
              )}
            </small>
          ) : (
            <small className="warn-txt">wpisz, ile sztuk mieści karton</small>
          )}
        </td>
        <td className="labels-cell">
          <LabelSlot it={it} kind="fba" editable={editable} canPrint={canPack && !sent} />
          <LabelSlot it={it} kind="dhl" editable={editable} canPrint={canPack && !sent} />
        </td>
        <td className="mm-cell">
          <label
            className={`mm-box ${it.mmDone ? "on" : ""}`}
            title={
              it.mmDone ? `MM zrobione${it.mmBy ? ` – ${it.mmBy}` : ""}` : "Zaznacz po zrobieniu MM"
            }
          >
            <input
              type="checkbox"
              checked={it.mmDone}
              disabled={!canPack}
              onChange={e => {
                const who = requireName();
                if (who) mm.mutate({ itemId: it.id, done: e.target.checked, who });
              }}
            />
            <span>MM</span>
            {it.mmDone && it.mmBy && <small>{it.mmBy}</small>}
          </label>
        </td>
        <td>
          {sent ? (
            <span className="small">
              {it.cartons}/{it.cartons}
            </span>
          ) : canPack ? (
            <div className="ship-pack">
              <input
                inputMode="numeric"
                value={packed ?? String(it.packedCartons)}
                onChange={e => setPacked(e.target.value.replace(/\D/g, ""))}
                onBlur={() => {
                  if (packed !== null && Number(packed || 0) !== it.packedCartons)
                    savePacked(Number(packed || 0));
                  else setPacked(null);
                }}
                onKeyDown={e => {
                  if (e.key === "Enter") (e.target as HTMLInputElement).blur();
                }}
                aria-label="Spakowane kartony"
              />
              <span>/ {it.cartons}</span>
              {it.cartons > 0 && it.packedCartons < it.cartons && (
                <button className="sc-chip tiny" onClick={() => savePacked(it.cartons)}>
                  <Check size={12} />
                  Wszystkie
                </button>
              )}
              {it.packedCartons >= it.cartons && it.cartons > 0 && (
                <span className="decision ok">
                  <Check size={11} />
                </span>
              )}
            </div>
          ) : (
            <span className="small">
              {it.packedCartons}/{it.cartons}
            </span>
          )}
          <Packers it={it} canEdit={canPack && !sent} />
          {!sent && <PackTimer it={it} canPack={canPack} />}
        </td>
        <td className="ship-actions">
          {!sent && (
            <>
              {canPack && !it.problemNote && (
                <button
                  className="link-btn danger"
                  onClick={() => setProblem(problem === null ? "" : null)}
                >
                  brak towaru
                </button>
              )}
              {editable && (
                <button
                  className="sc-icon-btn"
                  title="Usuń z wysyłki"
                  onClick={() => {
                    void ask(
                      `Usunąć ${it.product?.namePl ?? "produkt"} z wysyłki (razem z etykietami)?`,
                      { danger: true, ok: "Usuń" }
                    ).then(ok => {
                      if (ok) remove.mutate({ id: it.id, who: name || null });
                    });
                  }}
                >
                  <Trash2 size={14} />
                </button>
              )}
            </>
          )}
        </td>
      </tr>
      {problem !== null && (
        <tr className="no-click ship-subrow">
          <td colSpan={6}>
            <div className="ship-inline">
              <span>Czego brakuje?</span>
              <input
                value={problem}
                onChange={e => setProblem(e.target.value)}
                placeholder="np. brakuje 3 kartonów, uszkodzone opakowania…"
                autoFocus
              />
              <button
                className="button primary small danger"
                disabled={problem.trim().length < 2 || report.isPending}
                onClick={() => {
                  const who = requireName();
                  if (who) report.mutate({ itemId: it.id, note: problem.trim(), who });
                }}
              >
                <AlertOctagon size={13} />
                Zgłoś brak
              </button>
              <button className="sc-chip" onClick={() => setProblem(null)}>
                Anuluj
              </button>
            </div>
          </td>
        </tr>
      )}
    </>
  );
}

function ItemAdder({ shipmentId, existing }: { shipmentId: number; existing: number[] }) {
  const utils = trpc.useUtils();
  const info = useProductInfo();
  const [name] = usePanelName();
  const pq = trpc.products.list.useQuery();
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [pick, setPick] = useState<{
    id: number;
    namePl: string;
    ean: string;
    cartonQty: number | null;
    cartonsPerPallet: number | null;
    qtyPerSet: number;
  } | null>(null);
  const [cartons, setCartons] = useState("");
  const [qpc, setQpc] = useState("");
  const last = trpc.shipments.lastPacking.useQuery(
    { productId: pick?.id ?? 0 },
    { enabled: !!pick }
  );
  const add = trpc.shipments.addItems.useMutation({
    onSuccess: () => {
      toast.success("Dodano produkt – teraz wgraj pod nim etykiety");
      setPick(null);
      setQ("");
      setCartons("");
      setQpc("");
      utils.shipments.invalidate();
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
  const n = Math.max(0, Math.round(Number(cartons) || 0));
  const suggestedQpc = last.data?.qtyPerCarton ?? pick?.cartonQty ?? null;
  const perCarton = qpc ? Math.max(0, Math.round(Number(qpc) || 0)) : suggestedQpc;
  const submit = () => {
    if (pick)
      add.mutate({
        shipmentId,
        who: name || null,
        items: [{ productId: pick.id, cartons: n, qtyPerCarton: perCarton ?? null }],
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
                  setPick({
                    id: p.id,
                    namePl: p.namePl,
                    ean: p.ean,
                    cartonQty: p.cartonQty,
                    cartonsPerPallet: p.cartonsPerPallet,
                    qtyPerSet: p.qtyPerSet,
                  });
                  setQpc("");
                  setOpen(false);
                }}
              >
                <span className="pp-name">
                  {p.namePl || "(bez nazwy)"}
                  <small>
                    EAN {p.ean}
                    {p.cartonQty ? ` · ${p.cartonQty} szt./karton` : ""}
                    {existing.includes(p.id) ? " · już jest w tej wysyłce" : ""}
                  </small>
                </span>
              </button>
            ))}
          </div>
        )}
      </div>
      <label>
        Kartony
        <input
          className="qty-input"
          inputMode="numeric"
          value={cartons}
          onChange={e => setCartons(e.target.value.replace(/\D/g, ""))}
          placeholder="0"
          onKeyDown={e => {
            if (e.key === "Enter") submit();
          }}
        />
      </label>
      <label>
        Szt. w kartonie
        <input
          className="qty-input"
          inputMode="numeric"
          value={qpc}
          onChange={e => setQpc(e.target.value.replace(/\D/g, ""))}
          placeholder={suggestedQpc ? String(suggestedQpc) : "?"}
          onKeyDown={e => {
            if (e.key === "Enter") submit();
          }}
        />
      </label>
      <span className="adder-total">
        {perCarton
          ? `= ${fmt(n * perCarton)} szt.${pick && pick.qtyPerSet > 1 ? ` (${fmt(n * perCarton * pick.qtyPerSet)} szt. produktu)` : ""}`
          : ""}
      </span>
      <button className="button primary small" disabled={!pick || add.isPending} onClick={submit}>
        <Plus size={13} />
        Dodaj
      </button>
      {pick && (
        <div className="adder-info">
          <div className="pack-hints">
            <div className={pick.qtyPerSet > 1 ? "hl" : ""}>
              <span>Szt. w małym kartonie</span>
              <b>{pick.qtyPerSet > 1 ? `${pick.qtyPerSet} szt.` : "1 szt."}</b>
              {pick.qtyPerSet > 1 && (
                <small>1 szt. na Amazonie = {pick.qtyPerSet} szt. produktu</small>
              )}
            </div>
            <div>
              <span>Karton zbiorczy (z produktu)</span>
              <b>{pick.cartonQty ? `${pick.cartonQty} szt.` : "nie wpisano"}</b>
            </div>
            <div>
              <span>Ostatnio na wysyłkę pakowane po</span>
              <b>{last.data?.qtyPerCarton ? `${last.data.qtyPerCarton} szt./karton` : "—"}</b>
              {last.data?.date && (
                <small>
                  {last.data.title} · {last.data.cartons} kart.
                </small>
              )}
            </div>
            <div>
              <span>Kartonów na palecie</span>
              <b>{pick.cartonsPerPallet ?? "—"}</b>
            </div>
            {(() => {
              const sp = info.sales.get(pick.ean);
              return sp ? (
                <>
                  <div>
                    <span>Sprzedaż FBA (30 dni)</span>
                    <b>{fmt(sp.salesFba30)} szt.</b>
                  </div>
                  <div>
                    <span>Na Amazonie</span>
                    <b>{fmt(sp.availFba)} szt.</b>
                    {sp.inboundFba > 0 && <small>+{fmt(sp.inboundFba)} w drodze</small>}
                  </div>
                  <div>
                    <span>Zapas FBA</span>
                    <b>
                      {sp.coverageFbaWithInbound == null
                        ? "—"
                        : `${fmt(sp.coverageFbaWithInbound)} dni`}
                    </b>
                    {sp.fbaDecision === "Wysłać" && (
                      <small className="warn-txt">wysłać: {fmt(sp.fbaToShip)} szt.</small>
                    )}
                  </div>
                </>
              ) : null;
            })()}
          </div>
        </div>
      )}
    </div>
  );
}

function PoolDialog({
  shipmentId,
  existing,
  onClose,
}: {
  shipmentId: number;
  existing: number[];
  onClose: () => void;
}) {
  const utils = trpc.useUtils();
  const [name] = usePanelName();
  const q = trpc.shipments.fbaPool.useQuery();
  const rows = q.data ?? [];
  const [sel, setSel] = useState<Record<number, string>>({});
  const add = trpc.shipments.addItems.useMutation({
    onSuccess: () => {
      toast.success("Dodano produkty do wysyłki");
      utils.shipments.invalidate();
      onClose();
    },
    onError: e => toast.error(e.message),
  });
  const chosen = useMemo(
    () =>
      Object.entries(sel)
        .filter(([, v]) => v !== undefined)
        .map(([k, v]) => ({
          productId: Number(k),
          cartons: Math.max(0, Math.round(Number(v) || 0)),
        })),
    [sel]
  );
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-card wide ship-add"
        onClick={e => e.stopPropagation()}
        role="dialog"
        aria-label="Dodaj z zamówień"
      >
        <header>
          <h3>
            <PackageCheck size={17} />
            Dodaj z zamówień – część FBA
          </h3>
          <button className="sc-icon-btn" onClick={onClose} aria-label="Zamknij">
            <X size={16} />
          </button>
        </header>
        <p className="sc-muted small">
          Produkty z ilością na FBA w zamówieniach wysłanych na produkcję: ile zamówiono, ile
          zrobiono i ile już jest w wysyłkach. Zaznacz, wpisz kartony i dodaj – etykiety wgrasz
          potem pod każdym produktem.
        </p>
        {q.isLoading ? (
          <Skeleton />
        ) : rows.length ? (
          <div className="table-scroll pool-scroll">
            <table className="sales-table m-cards">
              <thead>
                <tr>
                  <th>
                    <span className="sr-only">Zaznacz</span>
                  </th>
                  <th>Produkt</th>
                  <th className="num">Na FBA</th>
                  <th className="num">Zrobione</th>
                  <th className="num">W wysyłkach</th>
                  <th className="num">Zostało</th>
                  <th>Kartony</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(r => {
                  const on = sel[r.productId] !== undefined;
                  return (
                    <tr key={r.productId} className="no-click">
                      <td className="sel-col">
                        <input
                          type="checkbox"
                          checked={on}
                          onChange={e =>
                            setSel(s => {
                              const n = { ...s };
                              if (e.target.checked)
                                n[r.productId] = String(r.suggestedCartons ?? "");
                              else delete n[r.productId];
                              return n;
                            })
                          }
                        />
                      </td>
                      <td>
                        <b className="prod-name">{r.namePl}</b>
                        <small className="prod-ean">
                          EAN {r.ean}
                          {existing.includes(r.productId) ? " · już jest w tej wysyłce" : ""} ·{" "}
                          {r.orders.join(", ")}
                        </small>
                      </td>
                      <td className="num">{fmt(r.ordered)}</td>
                      <td className="num">{fmt(r.produced)}</td>
                      <td className="num">{fmt(r.inShipments)}</td>
                      <td className="num strong">
                        {r.toShip ? fmt(r.toShip) : <span className="decision ok">wszystko</span>}
                      </td>
                      <td>
                        {on ? (
                          <input
                            className="qty-input"
                            inputMode="numeric"
                            value={sel[r.productId]}
                            onChange={e =>
                              setSel(s => ({
                                ...s,
                                [r.productId]: e.target.value.replace(/\D/g, ""),
                              }))
                            }
                            placeholder="0"
                          />
                        ) : (
                          <span className="muted small">
                            {r.cartonQty ? `${r.cartonQty} szt./kart.` : ""}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="sc-empty">Brak części FBA w otwartych zamówieniach.</div>
        )}
        <div className="pc-actions">
          <span className="pf-optional">{chosen.length ? `Zaznaczone: ${chosen.length}` : ""}</span>
          <button className="sc-chip" onClick={onClose}>
            Anuluj
          </button>
          <button
            className="button primary small"
            disabled={!chosen.length || add.isPending}
            onClick={() => add.mutate({ shipmentId, who: name || null, items: chosen })}
          >
            <Plus size={14} />
            Dodaj do wysyłki
          </button>
        </div>
      </div>
    </div>
  );
}
