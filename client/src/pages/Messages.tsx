import { NoModuleAccess } from "@/components/NoModuleAccess";
import { ask } from "@/components/Confirm";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useParams, useSearch } from "wouter";
import { toast } from "sonner";
import type { inferRouterOutputs } from "@trpc/server";
import type { AppRouter } from "../../../server/routers";
import { trpc } from "@/lib/trpc";
import { useRole } from "@/hooks/useRole";
import { Skeleton } from "@/components/Skeleton";
import { useRequireName } from "@/pages/orders/shared";
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  Copy,
  FileText,
  Inbox,
  Mail,
  MailOpen,
  MessageSquarePlus,
  MessagesSquare,
  Pencil,
  Plug,
  Plus,
  Search,
  Send,
  StickyNote,
  Settings2,
  Trash2,
  Undo2,
  X,
} from "lucide-react";

type Out = inferRouterOutputs<AppRouter>["messages"];
type Thread = Out["list"]["threads"][number];
type Status = "nowa" | "w_toku" | "odpowiedziana" | "zamknieta";
type Channel = string;
type Market = "DE" | "PL";

/** Platformy: wbudowane (Niemcy: Amazon, eBay; Polska: Allegro, InPost, Temu, Erli) + dodane w panelu. */
type Platform = { id: string; label: string; market: Market; color: string; custom?: boolean };
const MARKET_LABEL: Record<Market, string> = { DE: "Niemcy", PL: "Polska" };
const MARKET_HINT: Record<Market, string> = {
  DE: "Amazon, eBay",
  PL: "Allegro, InPost, Temu, Erli…",
};
const LEGACY: Record<string, string> = { inne: "Inne" };
function usePlatforms() {
  const q = trpc.messages.platforms.useQuery(undefined, { staleTime: 5 * 60_000 });
  return (q.data ?? []) as Platform[];
}
const platformOptions = (list: Platform[]) =>
  (["DE", "PL"] as const).map(m => (
    <optgroup key={m} label={`${MARKET_LABEL[m]} (${m})`}>
      {list
        .filter(p => p.market === m)
        .map(p => (
          <option key={p.id} value={p.id}>
            {p.label}
          </option>
        ))}
    </optgroup>
  ));
const STATUS: Record<Status, string> = {
  nowa: "Nowa",
  w_toku: "W toku",
  odpowiedziana: "Odpowiedziana",
  zamknieta: "Zamknięta",
};
const STATUS_ORDER: Status[] = ["nowa", "w_toku", "odpowiedziana", "zamknieta"];

const when = (d: Date | string | null | undefined) => {
  if (!d) return "";
  const x = new Date(d),
    now = new Date();
  const sameDay = x.toDateString() === now.toDateString();
  return sameDay
    ? x.toLocaleTimeString("pl-PL", { hour: "2-digit", minute: "2-digit" })
    : x.toLocaleDateString("pl-PL", { day: "2-digit", month: "2-digit" }) +
        (x.getFullYear() !== now.getFullYear() ? `.${x.getFullYear()}` : "");
};
const full = (d: Date | string | null | undefined) =>
  d
    ? new Date(d).toLocaleString("pl-PL", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      })
    : "";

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

export function ChannelChip({ channel }: { channel: string }) {
  const list = usePlatforms();
  const p = list.find(x => x.id === channel);
  return (
    <span
      className={`msg-ch ch-${channel}`}
      style={p?.custom ? ({ "--pf": p.color } as React.CSSProperties) : undefined}
    >
      {p?.label ?? LEGACY[channel] ?? channel}
    </span>
  );
}

export default function Messages() {
  const { role: accessRole } = useRole();
  if (accessRole !== "biuro") return <NoModuleAccess module="Wiadomości" />;
  return <MessagesInner />;
}

function MessagesInner() {
  const params = useParams<{ id?: string }>();
  const search = useSearch();
  const [, navigate] = useLocation();
  const { can } = useRole();
  const editor = can(["biuro"]);
  const sp = new URLSearchParams(search);
  const [status, setStatus] = useState<Status | "all">((sp.get("status") as Status) || "all");
  const [channel, setChannel] = useState<Channel | "all">((sp.get("kanal") as Channel) || "all");
  const [market, setMarketState] = useState<Market | "all">(() => {
    try {
      const v = localStorage.getItem("msgMarket");
      return v === "DE" || v === "PL" ? v : "all";
    } catch {
      return "all";
    }
  });
  const setMarket = (m: Market | "all") => {
    setMarketState(m);
    try {
      localStorage.setItem("msgMarket", m);
    } catch {
      /* */
    }
  };
  const [q, setQ] = useState("");
  const [adding, setAdding] = useState(false);
  const [templates, setTemplates] = useState(false);
  const selected = params.id ? Number(params.id) : null;

  const list = trpc.messages.list.useQuery(
    { status, channel, market, q: q.trim() },
    { refetchInterval: 60_000 }
  );
  const platforms = list.data?.platforms;
  const allPlatforms = usePlatforms();
  const shownPlatforms = allPlatforms.filter(p => market === "all" || p.market === market);
  const [addPlatform, setAddPlatform] = useState(false);
  const threads = list.data?.threads ?? [];
  const counts = list.data?.counts;

  return (
    <main className={`sales-page msg-page ${selected ? "has-thread" : ""}`}>
      <header className="sales-head">
        <div>
          <h1>Wiadomości</h1>
          <p>
            Rozmowy z kupującymi ze wszystkich platform w jednym miejscu · odpowiada Biuro,
            pozostali mają podgląd
          </p>
        </div>
        <div className="sales-head-actions">
          <div className="seg msg-market" role="group" aria-label="Rynek">
            {(["all", "DE", "PL"] as const).map(m => (
              <button
                key={m}
                className={market === m ? "on" : ""}
                aria-pressed={market === m}
                onClick={() => setMarket(m)}
              >
                {m === "all" ? (
                  "Oba rynki"
                ) : (
                  <>
                    <span className="mk-code">{m}</span>
                    {MARKET_LABEL[m]}
                    <small className="mk-hint">{MARKET_HINT[m]}</small>
                  </>
                )}
              </button>
            ))}
          </div>
          {editor && (
            <button className="sc-chip" onClick={() => setTemplates(true)}>
              <FileText size={14} />
              Szablony
            </button>
          )}
          {editor && (
            <button className="button primary small" onClick={() => setAdding(true)}>
              <MessageSquarePlus size={14} />
              Dodaj wiadomość
            </button>
          )}
        </div>
      </header>

      <nav className="msg-platforms" aria-label="Platformy">
        <button
          className={`msg-pf pf-all ${channel === "all" ? "on" : ""}`}
          aria-pressed={channel === "all"}
          onClick={() => setChannel("all")}
        >
          <b>Wszystkie</b>
          <small>{counts ? `${counts.nowa + counts.w_toku} otwartych` : "…"}</small>
        </button>
        {shownPlatforms.map((p, idx) => {
          const c = platforms?.[p.id];
          return (
            <div key={p.id} className="msg-pf-wrap">
              <button
                className={`msg-pf pf-${p.id} ${p.custom ? "pf-custom" : ""} ${channel === p.id ? "on" : ""} ${market === "all" && idx > 0 && shownPlatforms[idx - 1].market !== p.market ? "pf-split" : ""}`}
                style={
                  p.custom
                    ? ({ "--pf": p.color, "--pf-bg": `${p.color}1f` } as React.CSSProperties)
                    : undefined
                }
                aria-pressed={channel === p.id}
                onClick={() => setChannel(channel === p.id ? "all" : p.id)}
                title={`${p.label} · rynek: ${MARKET_LABEL[p.market]}`}
              >
                <b>
                  {p.label}
                  {market === "all" && <span className="mk-code small">{p.market}</span>}
                </b>
                <small>
                  {c?.open
                    ? `${c.open} otwartych`
                    : c?.total
                      ? "wszystko obsłużone"
                      : "brak rozmów"}
                </small>
                {c?.unread ? (
                  <em className="msg-pf-badge" aria-label={`${c.unread} nieprzeczytanych`}>
                    {c.unread}
                  </em>
                ) : null}
              </button>
            </div>
          );
        })}
        {editor && (
          <button
            className="msg-pf pf-add"
            onClick={() => setAddPlatform(true)}
            title="Dodaj nową platformę (np. Kaufland) albo usuń nieużywaną"
          >
            <b>
              <Settings2 size={14} /> Platformy
            </b>
            <small>dodaj, usuń</small>
          </button>
        )}
      </nav>

      <div className="msg-connect">
        <Plug size={15} />
        <span>
          <b>Połączenia z platformami – w przygotowaniu</b> (na serwerze podepniemy Amazona, eBaya i
          kolejne). Na razie: wiadomość od kupującego wklejasz przez „Dodaj wiadomość”, odpowiedź
          piszesz tutaj, kopiujesz na platformę i klikasz „Oznacz jako wysłaną”.
        </span>
      </div>

      <div className="msg-layout">
        <aside className="msg-list-col">
          <div className="msg-filters">
            <div className="seg msg-status-seg">
              <button className={status === "all" ? "on" : ""} onClick={() => setStatus("all")}>
                Wszystkie
              </button>
              {STATUS_ORDER.map(s => (
                <button key={s} className={status === s ? "on" : ""} onClick={() => setStatus(s)}>
                  {STATUS[s]}
                  {counts && counts[s] ? <em>{counts[s]}</em> : null}
                </button>
              ))}
            </div>
            <div className="msg-filter-row">
              <div className="sales-search">
                <Search size={14} />
                <input
                  value={q}
                  onChange={e => setQ(e.target.value)}
                  placeholder="Szukaj: kupujący, zamówienie, temat…"
                />
                {q && (
                  <button className="sc-icon-btn" onClick={() => setQ("")} aria-label="Wyczyść">
                    <X size={12} />
                  </button>
                )}
              </div>
            </div>
          </div>
          {list.isLoading ? (
            <Skeleton />
          ) : !threads.length ? (
            <div className="sc-empty msg-empty">
              <Inbox size={22} />
              <span>
                {status === "all" && channel === "all" && !q
                  ? "Nie ma jeszcze wiadomości."
                  : "Brak rozmów dla wybranego filtra."}
              </span>
              {editor && status === "all" && !q && (
                <button className="sc-chip" onClick={() => setAdding(true)}>
                  <Plus size={13} />
                  Dodaj pierwszą
                </button>
              )}
            </div>
          ) : (
            <ul className="msg-threads">
              {threads.map(t => (
                <ThreadRow
                  key={t.id}
                  t={t}
                  active={t.id === selected}
                  onOpen={() => navigate(`/wiadomosci/${t.id}`)}
                />
              ))}
            </ul>
          )}
        </aside>
        <section className="msg-thread-col">
          {selected ? (
            <ThreadView id={selected} editor={editor} onBack={() => navigate("/wiadomosci")} />
          ) : (
            <div className="msg-placeholder">
              <MessagesSquare size={30} />
              <b>Wybierz rozmowę z listy</b>
              <span>Nowe wiadomości są na górze. Kropka oznacza nieprzeczytaną.</span>
            </div>
          )}
        </section>
      </div>

      {adding && (
        <AddDialog
          defaults={{
            channel: channel === "all" ? (market === "PL" ? "allegro" : "amazon") : channel,
            market: market === "all" ? "DE" : market,
          }}
          onClose={() => setAdding(false)}
          onCreated={id => {
            setAdding(false);
            navigate(`/wiadomosci/${id}`);
          }}
        />
      )}
      {templates && <TemplatesDialog onClose={() => setTemplates(false)} />}
      {addPlatform && (
        <AddPlatformDialog
          market={market === "all" ? "PL" : market}
          counts={platforms}
          onClose={() => setAddPlatform(false)}
        />
      )}
    </main>
  );
}

function ThreadRow({ t, active, onOpen }: { t: Thread; active: boolean; onOpen: () => void }) {
  return (
    <li>
      <button
        className={`msg-row ${active ? "active" : ""} ${t.unread ? "unread" : ""}`}
        onClick={onOpen}
      >
        <div className="msg-row-top">
          <ChannelChip channel={t.channel} />
          {t.marketplace && <span className="mk-code small">{t.marketplace}</span>}
          <b>{t.buyerName || "Kupujący"}</b>
          {t.unread && <i className="msg-dot" title="Nieprzeczytana" />}
          <time>{when(t.lastMessageAt)}</time>
        </div>
        <div className="msg-row-sub">
          {t.subject || (t.orderNumber ? `Zamówienie ${t.orderNumber}` : "Bez tematu")}
        </div>
        <div className="msg-row-snip">
          {t.lastDirection === "out" && <span className="msg-you">Ty: </span>}
          {t.snippet}
        </div>
        <div className="msg-row-tags">
          <span className={`msg-st st-${t.status}`}>{STATUS[t.status as Status]}</span>
          {t.pending > 0 && (
            <span className="msg-pending">
              <Send size={10} />
              do wysłania
            </span>
          )}
          {t.assignedTo && <small>{t.assignedTo}</small>}
        </div>
      </button>
    </li>
  );
}

function ThreadView({ id, editor, onBack }: { id: number; editor: boolean; onBack: () => void }) {
  const utils = trpc.useUtils();
  const requireName = useRequireName();
  const q = trpc.messages.get.useQuery({ id });
  const inv = () => {
    utils.messages.invalidate();
    utils.dashboardExtra.invalidate();
  };
  const markRead = trpc.messages.markRead.useMutation({
    onSuccess: () => utils.messages.list.invalidate(),
  });
  const update = trpc.messages.update.useMutation({
    onSuccess: inv,
    onError: e => toast.error(e.message),
  });
  const markSent = trpc.messages.markSent.useMutation({
    onSuccess: (_, v) => {
      toast.success(
        v.sent ? "Oznaczono jako wysłaną" : "Cofnięto – odpowiedź znów czeka na wysłanie"
      );
      inv();
    },
    onError: e => toast.error(e.message),
  });
  const removeMsg = trpc.messages.removeMessage.useMutation({
    onSuccess: () => {
      toast.success("Usunięto");
      inv();
    },
    onError: e => toast.error(e.message),
  });
  const removeThread = trpc.messages.remove.useMutation({
    onSuccess: () => {
      toast.success("Usunięto rozmowę");
      inv();
      onBack();
    },
    onError: e => toast.error(e.message),
  });
  const [incoming, setIncoming] = useState(false);
  const [editInfo, setEditInfo] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);
  const t = q.data?.thread;
  const msgs = q.data?.messages ?? [];

  useEffect(() => {
    if (t?.unread) markRead.mutate({ id: t.id });
  }, [t?.id, t?.unread]);
  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "nearest" });
  }, [msgs.length, id]);

  if (q.isLoading) return <Skeleton />;
  if (!t)
    return (
      <div className="msg-placeholder">
        <b>Nie znaleziono rozmowy</b>
        <button className="sc-chip" onClick={onBack}>
          Wróć do listy
        </button>
      </div>
    );
  const copy = (text: string) => {
    navigator.clipboard.writeText(text).then(
      () => toast.success("Skopiowano – wklej w Seller Central albo na eBayu"),
      () => toast.error("Nie udało się skopiować – zaznacz tekst ręcznie")
    );
  };

  return (
    <div className="msg-thread">
      <header className="msg-thread-head">
        <button className="sc-icon-btn msg-back" onClick={onBack} aria-label="Wróć do listy">
          <ArrowLeft size={16} />
        </button>
        <div className="msg-thread-title">
          <h2>
            <ChannelChip channel={t.channel} />
            {t.buyerName || "Kupujący"}
          </h2>
          <p>
            {t.subject || "Bez tematu"}
            {t.orderNumber && (
              <>
                {" "}
                · zamówienie <b>{t.orderNumber}</b>
              </>
            )}
            {t.product && <> · {t.product}</>}
            {t.marketplace && <> · {t.marketplace}</>}
          </p>
        </div>
        <div className="msg-thread-tools">
          {editor ? (
            <select
              className={`msg-st-select st-${t.status}`}
              value={t.status}
              onChange={e => update.mutate({ id: t.id, status: e.target.value as Status })}
              aria-label="Status rozmowy"
            >
              {STATUS_ORDER.map(s => (
                <option key={s} value={s}>
                  {STATUS[s]}
                </option>
              ))}
            </select>
          ) : (
            <span className={`msg-st st-${t.status}`}>{STATUS[t.status as Status]}</span>
          )}
          <button
            className="sc-icon-btn"
            title="Oznacz jako nieprzeczytaną"
            aria-label="Oznacz jako nieprzeczytaną"
            onClick={() => {
              markRead.mutate({ id: t.id, unread: true });
              onBack();
            }}
          >
            <Mail size={15} />
          </button>
          {editor && (
            <button
              className="sc-icon-btn"
              title="Zmień dane rozmowy"
              aria-label="Zmień dane rozmowy"
              onClick={() => setEditInfo(true)}
            >
              <Pencil size={15} />
            </button>
          )}
          {editor && (
            <button
              className="sc-icon-btn danger"
              title="Usuń rozmowę"
              aria-label="Usuń rozmowę"
              onClick={() => {
                void ask("Usunąć całą rozmowę z panelu? W Amazonie/eBayu nic się nie zmieni.", {
                  danger: true,
                  ok: "Usuń",
                }).then(ok => {
                  if (ok) removeThread.mutate({ id: t.id });
                });
              }}
            >
              <Trash2 size={15} />
            </button>
          )}
        </div>
      </header>
      {t.orderNumber && (
        <div className="msg-order-link">
          <Link
            href={`/reklamacje?q=${encodeURIComponent(t.orderNumber)}`}
            className="sc-table-link plain"
          >
            Sprawdź zamówienie {t.orderNumber} w Reklamacjach
          </Link>
        </div>
      )}

      <div className="msg-bubbles">
        {msgs.map(m => (
          <div key={m.id} className={`msg-b ${m.direction} ${m.sendStatus ?? ""}`}>
            <div className="msg-b-meta">
              {m.direction === "in" ? (
                <>
                  <MailOpen size={12} />
                  {m.author || t.buyerName || "Kupujący"}
                </>
              ) : m.direction === "note" ? (
                <>
                  <StickyNote size={12} />
                  Notatka · {m.author}
                </>
              ) : (
                <>
                  <Send size={12} />
                  {m.author || "Biuro"}
                </>
              )}
              <time title={full(m.at)}>{full(m.at)}</time>
            </div>
            <div className="msg-b-body">{m.body}</div>
            {m.direction === "out" && (
              <div className="msg-b-foot">
                {m.sendStatus === "wyslana" ? (
                  <span className="msg-sent">
                    <Check size={12} />
                    wysłana{m.sentBy ? ` · ${m.sentBy}` : ""}
                    {m.sentAt ? ` · ${full(m.sentAt)}` : ""}
                  </span>
                ) : (
                  <span className="msg-pending">
                    <Send size={11} />
                    do wysłania
                  </span>
                )}
                <span className="msg-b-actions">
                  <button className="sc-chip tiny" onClick={() => copy(m.body)}>
                    <Copy size={12} />
                    Kopiuj
                  </button>
                  {editor && m.sendStatus !== "wyslana" && (
                    <button
                      className="sc-chip tiny on"
                      onClick={() => {
                        const who = requireName();
                        if (who) markSent.mutate({ id: m.id, sent: true, who });
                      }}
                    >
                      <Check size={12} />
                      Oznacz jako wysłaną
                    </button>
                  )}
                  {editor && m.sendStatus === "wyslana" && (
                    <button
                      className="link-btn"
                      onClick={() => {
                        const who = requireName();
                        if (who) markSent.mutate({ id: m.id, sent: false, who });
                      }}
                    >
                      <Undo2 size={11} />
                      cofnij
                    </button>
                  )}
                  {editor && m.sendStatus !== "wyslana" && (
                    <button
                      className="link-btn danger"
                      onClick={() => {
                        void ask("Usunąć tę odpowiedź?", { danger: true, ok: "Usuń" }).then(ok => {
                          if (ok) removeMsg.mutate({ id: m.id });
                        });
                      }}
                    >
                      usuń
                    </button>
                  )}
                </span>
              </div>
            )}
            {m.direction !== "out" && editor && m.direction === "note" && (
              <div className="msg-b-foot">
                <span />
                <button
                  className="link-btn danger"
                  onClick={() => {
                    void ask("Usunąć notatkę?", { danger: true, ok: "Usuń" }).then(ok => {
                      if (ok) removeMsg.mutate({ id: m.id });
                    });
                  }}
                >
                  usuń
                </button>
              </div>
            )}
          </div>
        ))}
        <div ref={endRef} />
      </div>

      {editor ? (
        <Composer thread={t} onIncoming={() => setIncoming(true)} />
      ) : (
        <p className="sc-muted small msg-readonly">Odpowiada Biuro – w tej roli masz podgląd.</p>
      )}
      {incoming && <IncomingDialog threadId={t.id} onClose={() => setIncoming(false)} />}
      {editInfo && <EditInfoDialog t={t} onClose={() => setEditInfo(false)} />}
    </div>
  );
}

function Composer({
  thread,
  onIncoming,
}: {
  thread: { id: number; channel: string };
  onIncoming: () => void;
}) {
  const utils = trpc.useUtils();
  const requireName = useRequireName();
  const [text, setText] = useState("");
  const [mode, setMode] = useState<"reply" | "note">("reply");
  const [tplId, setTplId] = useState<number | null>(null);
  const tpls = trpc.messages.templates.useQuery();
  const filled = trpc.messages.fill.useQuery(
    { templateId: tplId ?? 0, threadId: thread.id },
    { enabled: !!tplId }
  );
  useEffect(() => {
    if (filled.data && tplId) {
      setText(filled.data);
      setTplId(null);
    }
  }, [filled.data, tplId]);
  useEffect(() => {
    setText("");
    setMode("reply");
  }, [thread.id]);
  const warnings = trpc.messages.warnings.useQuery(
    { body: text, channel: thread.channel as Channel },
    { enabled: mode === "reply" && text.trim().length > 0 }
  );
  const inv = () => {
    utils.messages.invalidate();
    utils.dashboardExtra.invalidate();
  };
  const reply = trpc.messages.reply.useMutation({
    onSuccess: () => {
      toast.success("Odpowiedź zapisana – skopiuj ją i wyślij, potem „Oznacz jako wysłaną”");
      setText("");
      inv();
    },
    onError: e => toast.error(e.message),
  });
  const note = trpc.messages.addNote.useMutation({
    onSuccess: () => {
      toast.success("Dodano notatkę");
      setText("");
      inv();
    },
    onError: e => toast.error(e.message),
  });
  const submit = () => {
    const who = requireName();
    if (!who || !text.trim()) return;
    if (mode === "reply") reply.mutate({ threadId: thread.id, body: text.trim(), who });
    else note.mutate({ threadId: thread.id, body: text.trim(), who });
  };
  const w = mode === "reply" && text.trim() ? (warnings.data ?? []) : [];
  return (
    <div className={`msg-composer ${mode}`}>
      <div className="msg-comp-top">
        <div className="seg">
          <button className={mode === "reply" ? "on" : ""} onClick={() => setMode("reply")}>
            <Send size={13} />
            Odpowiedź
          </button>
          <button className={mode === "note" ? "on" : ""} onClick={() => setMode("note")}>
            <StickyNote size={13} />
            Notatka dla zespołu
          </button>
        </div>
        {mode === "reply" && (
          <select
            value=""
            onChange={e => setTplId(Number(e.target.value) || null)}
            aria-label="Wstaw szablon"
          >
            <option value="">Wstaw szablon…</option>
            {(tpls.data ?? []).map(t => (
              <option key={t.id} value={t.id}>
                {t.title}
              </option>
            ))}
          </select>
        )}
        <button className="link-btn" onClick={onIncoming}>
          <Plus size={12} />
          dopisz wiadomość od kupującego
        </button>
      </div>
      <textarea
        rows={5}
        value={text}
        onChange={e => setText(e.target.value)}
        placeholder={
          mode === "reply"
            ? "Napisz odpowiedź do kupującego (po niemiecku albo w jego języku)…"
            : "Notatka widoczna tylko dla zespołu – nie trafia do kupującego"
        }
        onKeyDown={e => {
          if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) submit();
        }}
      />
      {w.length > 0 && (
        <ul className="msg-warn">
          {w.map(x => (
            <li key={x}>
              <AlertTriangle size={12} />
              {x}
            </li>
          ))}
        </ul>
      )}
      <div className="msg-comp-foot">
        <span className="sc-muted small">
          {mode === "reply"
            ? "Ctrl+Enter – zapisz. Odpowiedź czeka „do wysłania”, dopóki nie oznaczysz jej jako wysłanej."
            : "Notatka zostaje w panelu."}
        </span>
        <button
          className="button primary small"
          disabled={!text.trim() || reply.isPending || note.isPending}
          onClick={submit}
        >
          {mode === "reply" ? (
            <>
              <Send size={13} />
              Zapisz odpowiedź
            </>
          ) : (
            <>
              <StickyNote size={13} />
              Dodaj notatkę
            </>
          )}
        </button>
      </div>
    </div>
  );
}

function AddDialog({
  defaults,
  onClose,
  onCreated,
}: {
  defaults: { channel: Channel; market: Market };
  onClose: () => void;
  onCreated: (id: number) => void;
}) {
  const requireName = useRequireName();
  const platformList = usePlatforms();
  const utils = trpc.useUtils();
  const [f, setF] = useState({
    channel: defaults.channel,
    buyerName: "",
    orderNumber: "",
    subject: "",
    product: "",
    body: "",
  });
  const set =
    (k: keyof typeof f) =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
      setF(v => ({ ...v, [k]: e.target.value }));
  const create = trpc.messages.create.useMutation({
    onSuccess: r => {
      toast.success("Dodano rozmowę");
      utils.messages.invalidate();
      utils.dashboardExtra.invalidate();
      onCreated(r.id);
    },
    onError: e => toast.error(e.message),
  });
  const submit = () => {
    const who = requireName();
    if (!who) return;
    create.mutate({ ...f, who });
  };
  return (
    <Modal
      title="Dodaj wiadomość od kupującego"
      icon={<MessageSquarePlus size={17} />}
      onClose={onClose}
      wide
    >
      <p className="sc-muted small">
        Wklej wiadomość z platformy (Seller Central, eBay, Allegro…). Wystarczy treść – resztę
        możesz uzupełnić później.
      </p>
      <div className="dlg-grid">
        <label>
          Platforma
          <select value={f.channel} onChange={set("channel")}>
            {platformOptions(platformList)}
          </select>
        </label>
        <label>
          Kupujący
          <input value={f.buyerName} onChange={set("buyerName")} placeholder="np. Anna Müller" />
        </label>
        <label>
          Numer zamówienia
          <input
            value={f.orderNumber}
            onChange={set("orderNumber")}
            placeholder="np. 302-1234567-1234567"
          />
        </label>
        <label>
          Temat
          <input
            value={f.subject}
            onChange={set("subject")}
            placeholder="np. Lieferung, Rücksendung…"
          />
        </label>
        <label className="span2">
          Produkt (opcjonalnie)
          <input
            value={f.product}
            onChange={set("product")}
            placeholder="np. Mąka migdałowa 1 kg"
          />
        </label>
        <label className="span2">
          Treść wiadomości
          <textarea
            rows={6}
            value={f.body}
            onChange={set("body")}
            placeholder="Wklej treść wiadomości od kupującego"
            autoFocus
          />
        </label>
      </div>
      <div className="pc-actions">
        <button className="sc-chip" onClick={onClose}>
          Anuluj
        </button>
        <button
          className="button primary small"
          disabled={!f.body.trim() || create.isPending}
          onClick={submit}
        >
          <Check size={13} />
          Dodaj
        </button>
      </div>
    </Modal>
  );
}

function IncomingDialog({ threadId, onClose }: { threadId: number; onClose: () => void }) {
  const requireName = useRequireName();
  const utils = trpc.useUtils();
  const [body, setBody] = useState("");
  const add = trpc.messages.addIncoming.useMutation({
    onSuccess: () => {
      toast.success("Dopisano wiadomość od kupującego");
      utils.messages.invalidate();
      utils.dashboardExtra.invalidate();
      onClose();
    },
    onError: e => toast.error(e.message),
  });
  return (
    <Modal title="Nowa wiadomość od kupującego" icon={<MailOpen size={17} />} onClose={onClose}>
      <textarea
        className="ord-notes"
        rows={6}
        value={body}
        onChange={e => setBody(e.target.value)}
        placeholder="Wklej kolejną wiadomość kupującego w tej rozmowie"
        autoFocus
      />
      <div className="pc-actions">
        <button className="sc-chip" onClick={onClose}>
          Anuluj
        </button>
        <button
          className="button primary small"
          disabled={!body.trim() || add.isPending}
          onClick={() => {
            const who = requireName();
            if (who) add.mutate({ threadId, body: body.trim(), who });
          }}
        >
          <Check size={13} />
          Dopisz
        </button>
      </div>
    </Modal>
  );
}

function EditInfoDialog({
  t,
  onClose,
}: {
  t: {
    id: number;
    channel: string;
    marketplace: string | null;
    buyerName: string | null;
    orderNumber: string | null;
    subject: string | null;
    product: string | null;
    assignedTo: string | null;
  };
  onClose: () => void;
}) {
  const platformList = usePlatforms();
  const utils = trpc.useUtils();
  const [f, setF] = useState({
    channel: t.channel as Channel,
    buyerName: t.buyerName ?? "",
    orderNumber: t.orderNumber ?? "",
    subject: t.subject ?? "",
    product: t.product ?? "",
    assignedTo: t.assignedTo ?? "",
  });
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setF(v => ({ ...v, [k]: e.target.value }));
  const update = trpc.messages.update.useMutation({
    onSuccess: () => {
      toast.success("Zapisano");
      utils.messages.invalidate();
      onClose();
    },
    onError: e => toast.error(e.message),
  });
  return (
    <Modal title="Dane rozmowy" icon={<Pencil size={17} />} onClose={onClose}>
      <div className="dlg-grid">
        <label>
          Platforma
          <select value={f.channel} onChange={set("channel")}>
            {platformOptions(platformList)}
          </select>
        </label>
        <label>
          Kupujący
          <input value={f.buyerName} onChange={set("buyerName")} />
        </label>
        <label>
          Numer zamówienia
          <input value={f.orderNumber} onChange={set("orderNumber")} />
        </label>
        <label>
          Temat
          <input value={f.subject} onChange={set("subject")} />
        </label>
        <label>
          Produkt
          <input value={f.product} onChange={set("product")} />
        </label>
        <label>
          Kto prowadzi
          <input
            list="panel-names"
            value={f.assignedTo}
            onChange={set("assignedTo")}
            placeholder="imię"
          />
        </label>
      </div>
      <div className="pc-actions">
        <button className="sc-chip" onClick={onClose}>
          Anuluj
        </button>
        <button
          className="button primary small"
          disabled={update.isPending}
          onClick={() => update.mutate({ id: t.id, ...f })}
        >
          <Check size={13} />
          Zapisz
        </button>
      </div>
    </Modal>
  );
}

function TemplatesDialog({ onClose }: { onClose: () => void }) {
  const utils = trpc.useUtils();
  const q = trpc.messages.templates.useQuery();
  const [edit, setEdit] = useState<{ id?: number; title: string; body: string } | null>(null);
  const save = trpc.messages.saveTemplate.useMutation({
    onSuccess: () => {
      toast.success("Zapisano szablon");
      setEdit(null);
      utils.messages.templates.invalidate();
    },
    onError: e => toast.error(e.message),
  });
  const remove = trpc.messages.removeTemplate.useMutation({
    onSuccess: () => utils.messages.templates.invalidate(),
  });
  const list = useMemo(() => q.data ?? [], [q.data]);
  return (
    <Modal title="Szablony odpowiedzi" icon={<FileText size={17} />} onClose={onClose} wide>
      <p className="sc-muted small">
        W treści możesz użyć pól: <code>{"{imie}"}</code> (imię kupującego),{" "}
        <code>{"{zamowienie}"}</code>, <code>{"{produkt}"}</code> – uzupełnią się same z danych
        rozmowy.
      </p>
      {edit ? (
        <div className="msg-tpl-edit">
          <label className="dlg-label">
            Nazwa
            <input
              className="dlg-input"
              value={edit.title}
              onChange={e => setEdit({ ...edit, title: e.target.value })}
              placeholder="np. Paczka w drodze"
              autoFocus
            />
          </label>
          <label className="dlg-label">
            Treść
            <textarea
              className="ord-notes"
              rows={8}
              value={edit.body}
              onChange={e => setEdit({ ...edit, body: e.target.value })}
            />
          </label>
          <div className="pc-actions">
            <button className="sc-chip" onClick={() => setEdit(null)}>
              Anuluj
            </button>
            <button
              className="button primary small"
              disabled={!edit.title.trim() || !edit.body.trim() || save.isPending}
              onClick={() =>
                save.mutate({
                  id: edit.id,
                  title: edit.title.trim(),
                  body: edit.body.trim(),
                  lang: "de",
                })
              }
            >
              <Check size={13} />
              Zapisz szablon
            </button>
          </div>
        </div>
      ) : (
        <>
          <ul className="msg-tpls">
            {list.map(t => (
              <li key={t.id}>
                <div>
                  <b>{t.title}</b>
                  <p>{t.body}</p>
                </div>
                <span>
                  <button
                    className="sc-icon-btn"
                    onClick={() => setEdit({ id: t.id, title: t.title, body: t.body })}
                    aria-label="Edytuj szablon"
                  >
                    <Pencil size={14} />
                  </button>
                  <button
                    className="sc-icon-btn danger"
                    onClick={() => {
                      void ask(`Usunąć szablon „${t.title}”?`, { danger: true, ok: "Usuń" }).then(
                        ok => {
                          if (ok) remove.mutate({ id: t.id });
                        }
                      );
                    }}
                    aria-label="Usuń szablon"
                  >
                    <Trash2 size={14} />
                  </button>
                </span>
              </li>
            ))}
          </ul>
          <div className="pc-actions">
            <button
              className="sc-chip"
              onClick={() =>
                setEdit({
                  title: "",
                  body: "Hallo {imie},\n\n\n\nMit freundlichen Grüßen\nIhr Kundenservice",
                })
              }
            >
              <Plus size={13} />
              Nowy szablon
            </button>
            <button className="button primary small" onClick={onClose}>
              Gotowe
            </button>
          </div>
        </>
      )}
    </Modal>
  );
}

/** Nowa platforma (np. Kaufland, Empik) – nazwa, rynek i kolor kafelka. */
const SWATCHES = [
  "#e53935",
  "#d81b60",
  "#8e24aa",
  "#3949ab",
  "#1e88e5",
  "#00897b",
  "#43a047",
  "#f4511e",
  "#6d4c41",
  "#546e7a",
];
function AddPlatformDialog({
  market,
  counts,
  onClose,
}: {
  market: Market;
  counts?: Record<string, { total?: number } | undefined>;
  onClose: () => void;
}) {
  const all = usePlatforms();
  const [confirmRm, setConfirmRm] = useState<string | null>(null);
  const utils = trpc.useUtils();
  const [f, setF] = useState({ label: "", market, color: SWATCHES[4] });
  const hidden = trpc.messages.hiddenPlatforms.useQuery();
  const removePf = trpc.messages.removePlatform.useMutation({
    onSuccess: () => {
      toast.success("Usunięto platformę z paska");
      setConfirmRm(null);
      utils.messages.invalidate();
    },
    onError: e => toast.error(e.message),
  });
  const restore = trpc.messages.restorePlatform.useMutation({
    onSuccess: () => {
      toast.success("Przywrócono platformę");
      utils.messages.invalidate();
    },
    onError: e => toast.error(e.message),
  });
  const add = trpc.messages.addPlatform.useMutation({
    onSuccess: () => {
      toast.success(`Dodano platformę „${f.label.trim()}”`);
      utils.messages.invalidate();
      onClose();
    },
    onError: e => toast.error(e.message),
  });
  return (
    <Modal title="Platformy" icon={<Settings2 size={17} />} onClose={onClose}>
      <h4 className="pf-h">Na pasku</h4>
      <ul className="pf-manage">
        {all.map(p => {
          const n = counts?.[p.id]?.total ?? 0;
          return (
            <li key={p.id}>
              <i style={{ background: p.color }} />
              <b>{p.label}</b>
              <span className="mk-code small">{p.market}</span>
              <small>{n ? `${n} rozmów` : "brak rozmów"}</small>
              {confirmRm === p.id ? (
                <span className="pf-confirm">
                  Usunąć?
                  <button className="sc-chip" onClick={() => setConfirmRm(null)}>
                    Nie
                  </button>
                  <button
                    className="button danger small"
                    disabled={removePf.isPending}
                    onClick={() => removePf.mutate({ id: p.id })}
                  >
                    Tak, usuń
                  </button>
                </span>
              ) : (
                <button
                  className="sc-chip pf-rm-btn"
                  disabled={n > 0}
                  title={
                    n
                      ? "Najpierw usuń albo przenieś rozmowy z tej platformy"
                      : `Usuń ${p.label} z paska`
                  }
                  onClick={() => setConfirmRm(p.id)}
                >
                  <Trash2 size={13} />
                  Usuń
                </button>
              )}
            </li>
          );
        })}
      </ul>
      <p className="sc-muted small">
        Platformę z rozmowami usuniesz dopiero po przeniesieniu albo usunięciu jej rozmów. Wbudowaną
        (np. Temu) da się przywrócić.
      </p>
      <h4 className="pf-h">Dodaj platformę</h4>
      <p className="sc-muted small">
        Platforma pojawi się na pasku w Wiadomościach – na wybranym rynku. Połączenie z jej API
        dopniemy później.
      </p>
      {(hidden.data ?? []).length > 0 && (
        <div className="pf-restore">
          <span>Przywróć usuniętą:</span>
          {(hidden.data ?? []).map(h => (
            <button
              key={h.id}
              className="sc-chip"
              onClick={() => restore.mutate({ id: h.id })}
              disabled={restore.isPending}
            >
              <Undo2 size={13} />
              {h.label} <small>{h.market}</small>
            </button>
          ))}
        </div>
      )}
      <div className="dlg-grid">
        <label className="span2">
          Nazwa
          <input
            value={f.label}
            onChange={e => setF({ ...f, label: e.target.value })}
            placeholder="np. Kaufland, Empik, Ceneo"
            autoFocus
            maxLength={30}
          />
        </label>
        <label>
          Rynek
          <select value={f.market} onChange={e => setF({ ...f, market: e.target.value as Market })}>
            <option value="PL">Polska (PL)</option>
            <option value="DE">Niemcy (DE)</option>
          </select>
        </label>
        <div className="pf-swatches" role="group" aria-label="Kolor">
          <span>Kolor</span>
          <div>
            {SWATCHES.map(c => (
              <button
                key={c}
                type="button"
                className={f.color === c ? "on" : ""}
                style={{ background: c }}
                onClick={() => setF({ ...f, color: c })}
                aria-label={`Kolor ${c}`}
                aria-pressed={f.color === c}
              />
            ))}
          </div>
        </div>
      </div>
      <div className="pc-actions">
        <button className="sc-chip" onClick={onClose}>
          Anuluj
        </button>
        <button
          className="button primary small"
          disabled={f.label.trim().length < 2 || add.isPending}
          onClick={() => add.mutate({ label: f.label.trim(), market: f.market, color: f.color })}
        >
          <Check size={13} />
          Dodaj
        </button>
      </div>
    </Modal>
  );
}
