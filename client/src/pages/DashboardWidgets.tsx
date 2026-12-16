import { useState } from "react";
import { Link } from "wouter";
import { toast } from "sonner";
import type { inferRouterOutputs } from "@trpc/server";
import type { AppRouter } from "../../../server/routers";
import { trpc } from "@/lib/trpc";
import { CatBadge } from "@/pages/Sales";
import { ProgressBar, StageChip } from "@/pages/orders/shared";
import { MonthlySalesChart } from "@/components/MonthlySalesChart";
import { AlarmClock, AlertOctagon, Ban, Check, Plus, Trash2, Truck, X } from "lucide-react";
import { ExpiryPill } from "@/pages/Expiry";
import { plDate } from "@shared/expiry";

export type Extra = inferRouterOutputs<AppRouter>["dashboardExtra"]["get"];
const fmt = (n: number | null | undefined, d = 0) =>
  n == null ? "—" : n.toLocaleString("pl-PL", { maximumFractionDigits: d });
const dShort = (iso: string) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString("pl-PL", { day: "2-digit", month: "2-digit" });
const readName = () => {
  try {
    return localStorage.getItem("panelName") ?? "";
  } catch {
    return "";
  }
};
const Empty = ({ children }: { children: React.ReactNode }) => (
  <div className="sc-empty">{children}</div>
);

/** Widżety oparte na zamówieniach, produktach i surowcach. */
export function ExtraWidget({ id, x }: { id: string; x: Extra | undefined }) {
  if (!x) return <div className="sc-muted small">Wczytywanie…</div>;
  switch (id) {
    case "orders":
      return !x.ordersInProgress.length ? (
        <Empty>Brak zamówień w toku</Empty>
      ) : (
        <ul className="w-orders">
          {x.ordersInProgress.map(o => (
            <li key={o.id}>
              <div className="w-orders-head">
                <Link href={`/zamowienia/${o.id}`} className="ord-link">
                  {o.title}
                </Link>
                <StageChip stage={o.stage} />
                {o.problemCount > 0 && (
                  <span className="flag bad">
                    <AlertOctagon size={11} />
                    braki: {o.problemCount}
                  </span>
                )}
              </div>
              {o.lineCount ? (
                <ProgressBar p={o.progress} />
              ) : (
                <span className="muted small">brak pozycji</span>
              )}
            </li>
          ))}
        </ul>
      );
    case "deadlines":
      return !x.deadlines.length ? (
        <Empty>Brak terminów na dziś i jutro</Empty>
      ) : (
        <table className="sc-table compact">
          <thead>
            <tr>
              <th>Kiedy</th>
              <th>Produkt</th>
              <th className="num">Wykonano</th>
            </tr>
          </thead>
          <tbody>
            {x.deadlines.map(d => (
              <tr key={d.lineId}>
                <td>
                  <span
                    className={`when when-${d.when === "po terminie" ? "late" : d.when === "dziś" ? "today" : "tmr"}`}
                  >
                    {d.when}
                  </span>
                  <small className="prod-ean">{dShort(d.plannedDate)}</small>
                </td>
                <td>
                  <Link href={`/zamowienia/${d.orderId}`} className="sc-table-link plain">
                    {d.name}
                  </Link>
                  <small className="prod-ean">{d.orderTitle}</small>
                </td>
                <td className="num">
                  {fmt(d.produced)} / {fmt(d.total)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      );
    case "rawShortage":
      return !x.rawShortage.length ? (
        <Empty>Surowca wystarczy na otwarte zamówienia</Empty>
      ) : (
        <table className="sc-table compact">
          <thead>
            <tr>
              <th>Surowiec</th>
              <th className="num">Potrzeba</th>
              <th className="num">Na stanie</th>
              <th className="num">Brakuje</th>
            </tr>
          </thead>
          <tbody>
            {x.rawShortage.map(r => (
              <tr key={r.name}>
                <td>
                  {r.name}
                  {r.reported && <span className="flag bad prod-flag">zgłosiła produkcja</span>}
                </td>
                <td className="num">{fmt(r.needKg, 1)} kg</td>
                <td className="num">
                  {r.stockKg == null ? (
                    <span className="warn-txt">nie wpisano</span>
                  ) : (
                    `${fmt(r.stockKg, 1)} kg`
                  )}
                </td>
                <td className="num strong cov-bad">
                  {r.missingKg == null
                    ? "?"
                    : r.missingKg > 0
                      ? `${fmt(r.missingKg, 1)} kg`
                      : r.reported
                        ? "zgłoszony"
                        : "—"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      );
    case "supply":
      return !x.supplyIssues.length ? (
        <Empty>Zakupy nie zgłosiły uwag</Empty>
      ) : (
        <ul className="w-list">
          {x.supplyIssues.map(r => (
            <li key={r.id}>
              <Link href="/sprzedaz?tab=surowce" className="sc-table-link plain">
                {r.name}
              </Link>
              <span className="supply-badge tone-blue">
                <Truck size={11} />
                {r.supplyStatus}
                {r.supplyEta ? ` · ${dShort(r.supplyEta)}` : ""}
              </span>
              {r.supplyNote && <small>{r.supplyNote}</small>}
            </li>
          ))}
        </ul>
      );
    case "warehouse":
      return !x.mmPending.length ? (
        <Empty>MM – wszystko odhaczone</Empty>
      ) : (
        <>
          {x.mmPending.length > 0 && (
            <>
              <div className="w-sub">MM do zrobienia ({x.mmPending.length})</div>
              <ul className="w-list">
                {x.mmPending.slice(0, 6).map((m, i) => (
                  <li key={i}>
                    <Link href={`/wysylki/${m.shipmentId}`} className="sc-table-link plain">
                      {m.name}
                    </Link>
                    <small>
                      {m.title} · {fmt(m.cartons)} kart.
                    </small>
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
      );
    case "problems": {
      const zak = (() => {
        try {
          return localStorage.getItem("panelRole") === "zakupy";
        } catch {
          return false;
        }
      })();
      return !x.problems.length ? (
        <Empty>Produkcja nie zgłosiła braków</Empty>
      ) : (
        <ul className="w-list">
          {x.problems.map((p, i) => (
            <li key={i} className="bad">
              <AlertOctagon size={13} />
              <Link
                href={
                  zak
                    ? `/sprzedaz?tab=surowce&q=${encodeURIComponent(p.ean)}`
                    : `/zamowienia/${p.orderId}`
                }
                className="sc-table-link plain"
              >
                {zak && p.rawName ? `Surowiec: ${p.rawName}` : p.name}
              </Link>
              <small>
                {p.reason}
                {p.qty ? ` · ${fmt(p.qty)} szt.` : ""} · {zak ? p.name : p.orderTitle}
                {p.by ? ` · ${p.by}` : ""}
              </small>
            </li>
          ))}
        </ul>
      );
    }
    case "blockedRem":
      return !x.blocked.length && !x.reminders.length ? (
        <Empty>Brak wstrzymanych produktów i przypomnień</Empty>
      ) : (
        <>
          {x.reminders.length > 0 && (
            <>
              <div className="w-sub">Przypomnienia (do 7 dni)</div>
              <ul className="w-list">
                {x.reminders.map(r => (
                  <li key={r.id} className={r.overdue ? "due" : ""}>
                    <AlarmClock size={13} />
                    <Link
                      href={`/sprzedaz?q=${encodeURIComponent(r.name)}`}
                      className="sc-table-link plain"
                    >
                      {r.name}
                    </Link>
                    <small>
                      {dShort(r.dueDate)}
                      {r.note ? ` · ${r.note}` : ""}
                    </small>
                  </li>
                ))}
              </ul>
            </>
          )}
          {x.blocked.length > 0 && (
            <>
              <div className="w-sub">Nie zamawiamy ({x.blocked.length})</div>
              <ul className="w-list">
                {x.blocked.slice(0, 8).map(b => (
                  <li key={b.id}>
                    <Ban size={13} />
                    <Link
                      href={`/sprzedaz?q=${encodeURIComponent(b.name)}`}
                      className="sc-table-link plain"
                    >
                      {b.name}
                    </Link>
                    {b.reason && <small>{b.reason}</small>}
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
      );
    case "recent":
      return !x.recent.length ? (
        <Empty>Brak zmian</Empty>
      ) : (
        <ul className="w-recent">
          {x.recent.map((r, i) => (
            <li key={i}>
              <Link href={r.link} className="sc-table-link plain">
                {r.what}
              </Link>
              <small>
                {r.who ?? "—"} ·{" "}
                {r.at
                  ? new Date(r.at).toLocaleString("pl-PL", {
                      day: "2-digit",
                      month: "2-digit",
                      hour: "2-digit",
                      minute: "2-digit",
                    })
                  : ""}
              </small>
            </li>
          ))}
        </ul>
      );
    case "zeroFba":
      return !x.zeroFba.length ? (
        <Empty>Żaden sprzedający się produkt nie ma zera na FBA</Empty>
      ) : (
        <table className="sc-table compact">
          <thead>
            <tr>
              <th>Kat.</th>
              <th>Produkt</th>
              <th className="num">Sprzedaż FBA 30 dni</th>
              <th className="num">W drodze</th>
            </tr>
          </thead>
          <tbody>
            {x.zeroFba.map(z => (
              <tr key={z.ean}>
                <td>
                  <span className="cat-cell">
                    <CatBadge cat={z.catFba} />
                    <small>FBA</small>
                  </span>
                </td>
                <td>
                  <Link
                    href={`/sprzedaz?q=${encodeURIComponent(z.ean)}`}
                    className="sc-table-link plain"
                  >
                    {z.name}
                  </Link>
                </td>
                <td className="num">{fmt(z.salesFba30)}</td>
                <td className="num">
                  {z.inboundFba ? fmt(z.inboundFba) : <span className="cov-bad">0</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      );
    case "months":
      return !x.months.length ? (
        <Empty>Brak danych miesięcznych</Empty>
      ) : (
        <>
          <MonthlySalesChart
            rows={x.months.map(m => ({ month: m.month, fba: m.fba, fbm: m.fbm }))}
            height={170}
          />
          {x.months.every(m => m.lastYear == null) && (
            <p className="sc-muted small">
              Porównanie z tym samym miesiącem rok temu pojawi się po imporcie danych z Sellasist.
            </p>
          )}
        </>
      );
    case "messages": {
      const m = x.messages;
      return (
        <>
          <div className="w-msg-sum">
            <Link href="/wiadomosci?status=nowa" className={m.counts.nowa ? "hot" : ""}>
              <b>{m.counts.nowa}</b>
              <span>nowe</span>
            </Link>
            <Link href="/wiadomosci?status=w_toku">
              <b>{m.counts.w_toku}</b>
              <span>w toku</span>
            </Link>
            <Link href="/wiadomosci?status=w_toku" className={m.counts.doWyslania ? "warn" : ""}>
              <b>{m.counts.doWyslania}</b>
              <span>do wysłania</span>
            </Link>
          </div>
          {!m.latest.length ? (
            <Empty>Brak otwartych rozmów</Empty>
          ) : (
            <ul className="w-list">
              {m.latest.map(t => (
                <li key={t.id}>
                  <span className={`msg-ch ch-${t.channel}`}>
                    {(
                      {
                        amazon: "Amazon",
                        ebay: "eBay",
                        allegro: "Allegro",
                        inpost: "InPost",
                        temu: "Temu",
                        erli: "Erli",
                      } as Record<string, string>
                    )[t.channel] ?? "Inne"}
                  </span>
                  <Link href={`/wiadomosci/${t.id}`} className="sc-table-link plain">
                    {t.buyerName || "Kupujący"}
                    {t.unread && <i className="msg-dot" />}
                  </Link>
                  <small>{t.subject || t.orderNumber || ""}</small>
                </li>
              ))}
            </ul>
          )}
        </>
      );
    }
    case "expiry": {
      const e = x.expiry;
      return !e.control.total ? (
        <Empty>
          <Link href="/terminy" className="sc-table-link plain">
            Nie ma jeszcze partii – dodaj w „Terminy ważności”
          </Link>
        </Empty>
      ) : (
        <>
          <div className="w-exp-sum">
            {(["exp", "d7", "d30"] as const).map(k => (
              <Link key={k} href={`/terminy?status=${k}`} className={`w-exp-box s-${k}`}>
                <b>{e.summary[k].batches}</b>
                <span>{k === "exp" ? "po terminie" : k === "d7" ? "do 7 dni" : "8–30 dni"}</span>
              </Link>
            ))}
          </div>
          {e.soon.length > 0 ? (
            <table className="sc-table compact w-exp-table">
              <thead>
                <tr>
                  <th>Produkt</th>
                  <th>Termin</th>
                  <th className="num">Szt.</th>
                </tr>
              </thead>
              <tbody>
                {e.soon.map(b => (
                  <tr key={b.id}>
                    <td>
                      <Link href={`/terminy?status=${b.status}`} className="sc-table-link plain">
                        {b.name}
                      </Link>
                    </td>
                    <td className="nowrap">
                      <ExpiryPill status={b.status} days={b.days} />{" "}
                      <small className="prod-ean">{plDate(b.expDate)}</small>
                    </td>
                    <td className="num">{b.qty == null ? "—" : fmt(b.qty)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <Empty>Nic nie kończy się w 30 dni</Empty>
          )}
        </>
      );
    }
    case "expiryChecks": {
      const c = x.expiry.checks;
      return c.open ? (
        <div className="w-chk">
          <div className="w-chk-title">
            <span className="ship-status st-prog">W toku</span>
            <Link href={`/terminy/kontrola/${c.open.id}`} className="sc-table-link plain">
              <b>{c.open.title}</b>
            </Link>
          </div>
          <div className="chk-progress">
            <span className="exp-bar">
              <i
                style={{
                  width: `${c.open.total ? Math.round((c.open.checked / c.open.total) * 100) : 0}%`,
                }}
              />
            </span>
            <b>
              {c.open.checked} / {c.open.total}
            </b>
          </div>
          <small className="prod-ean">założył(a) {c.open.createdBy ?? "—"}</small>
        </div>
      ) : (
        <div className="w-chk">
          {c.lastDone ? (
            <>
              <div className="w-chk-title">
                <span className="ship-status st-done">Zakończona</span>
                <Link href={`/terminy/kontrola/${c.lastDone.id}`} className="sc-table-link plain">
                  <b>{c.lastDone.title}</b>
                </Link>
              </div>
              <small className="prod-ean">
                {c.lastDone.finishedBy ?? "—"} ·{" "}
                {c.lastDone.finishedAt
                  ? new Date(c.lastDone.finishedAt).toLocaleDateString("pl-PL")
                  : ""}{" "}
                · sprawdzone {c.lastDone.summary.checked}/{c.lastDone.summary.total}
                {c.lastDone.summary.zeszlo ? ` · zeszło ${c.lastDone.summary.zeszlo}` : ""}
              </small>
            </>
          ) : (
            <Empty>Jeszcze nie było kontroli</Empty>
          )}
          {c.reminder && (
            <Link href="/terminy?tab=kontrole" className="w-chk-remind">
              <AlarmClock size={13} />
              Kontrola za ten miesiąc jeszcze niezrobiona
            </Link>
          )}
        </div>
      );
    }
    case "expiryNotes": {
      const n = x.expiry.withNotes;
      return !n.length ? (
        <Empty>Żadna partia nie ma uwag</Empty>
      ) : (
        <ul className="w-list w-exp-notes">
          {n.map(b => (
            <li key={b.id}>
              <ExpiryPill status={b.status} days={b.days} />
              <div>
                <Link href={`/terminy?status=${b.status}`} className="sc-table-link plain">
                  {b.name}
                </Link>
                <small>
                  {plDate(b.expDate)} · {b.note}
                </small>
              </div>
            </li>
          ))}
        </ul>
      );
    }
    default:
      return null;
  }
}

/** Prywatna lista zadań (przypisana do imienia z „Podpisujesz się jako”). */
export function TodoList({ compact }: { compact?: boolean }) {
  const [owner, setOwner] = useState(readName);
  const [text, setText] = useState("");
  const [due, setDue] = useState("");
  const utils = trpc.useUtils();
  const q = trpc.todos.list.useQuery({ owner }, { enabled: !!owner.trim() });
  const inv = () => utils.todos.invalidate();
  const add = trpc.todos.add.useMutation({
    onSuccess: () => {
      setText("");
      setDue("");
      inv();
    },
    onError: e => toast.error(e.message),
  });
  const toggle = trpc.todos.toggle.useMutation({ onSuccess: inv });
  const remove = trpc.todos.remove.useMutation({ onSuccess: inv });
  const clear = trpc.todos.clearDone.useMutation({
    onSuccess: r => {
      if (r.removed) toast.success(`Usunięto zrobione: ${r.removed}`);
      inv();
    },
  });
  const today = new Date().toISOString().slice(0, 10);
  if (!owner.trim())
    return (
      <div className="todo-setup">
        <p className="sc-muted small">Zadania są prywatne – przypisane do Twojego imienia.</p>
        <input
          list="panel-names"
          placeholder="Wpisz swoje imię"
          onKeyDown={e => {
            if (e.key === "Enter") {
              const v = (e.target as HTMLInputElement).value.trim();
              if (v) {
                try {
                  localStorage.setItem("panelName", v);
                } catch {
                  /* */
                }
                window.dispatchEvent(new Event("panel-name"));
                setOwner(v);
              }
            }
          }}
        />
      </div>
    );
  const list = q.data ?? [];
  const submit = () => {
    if (text.trim()) add.mutate({ owner, text: text.trim(), dueDate: due || null });
  };
  return (
    <div className={`todo ${compact ? "compact" : ""}`}>
      <ul className="todo-list">
        {list.map(t => (
          <li
            key={t.id}
            className={t.doneAt ? "done" : t.dueDate && t.dueDate < today ? "late" : ""}
          >
            <button
              className={`todo-check ${t.doneAt ? "on" : ""}`}
              onClick={() => toggle.mutate({ id: t.id, owner, done: !t.doneAt })}
              aria-label={t.doneAt ? "Oznacz jako niezrobione" : "Oznacz jako zrobione"}
            >
              {t.doneAt && <Check size={11} />}
            </button>
            <span className="todo-text">
              {t.text}
              {t.dueDate && (
                <small>
                  {t.dueDate < today && !t.doneAt ? "po terminie · " : ""}
                  {dShort(t.dueDate)}
                </small>
              )}
            </span>
            <button
              className="todo-del"
              onClick={() => remove.mutate({ id: t.id, owner })}
              aria-label="Usuń zadanie"
            >
              <X size={12} />
            </button>
          </li>
        ))}
        {!list.length && <li className="todo-empty">Brak zadań – dopisz, o czym masz pamiętać.</li>}
      </ul>
      <div className="todo-add">
        <input
          value={text}
          onChange={e => setText(e.target.value)}
          placeholder="+ Dodaj zadanie"
          onKeyDown={e => {
            if (e.key === "Enter") submit();
          }}
        />
        <input
          type="date"
          value={due}
          onChange={e => setDue(e.target.value)}
          aria-label="Termin (opcjonalnie)"
          title="Termin (opcjonalnie)"
        />
        <button
          className="sc-icon-btn"
          disabled={!text.trim()}
          onClick={submit}
          aria-label="Dodaj zadanie"
        >
          <Plus size={14} />
        </button>
      </div>
      <div className="todo-foot">
        <small>Zadania: {owner}</small>
        {list.some(t => t.doneAt) && (
          <button className="link-btn" onClick={() => clear.mutate({ owner })}>
            <Trash2 size={11} />
            usuń zrobione
          </button>
        )}
      </div>
    </div>
  );
}
