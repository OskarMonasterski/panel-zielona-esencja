import { useState } from "react";
import { Link } from "wouter";
import { useAuth } from "@/_core/hooks/useAuth";
import { startLogin } from "@/const";
import { trpc } from "@/lib/trpc";
import { ArrowRight, Boxes, ChevronLeft, ChevronRight, CircleCheck, Clock3, Download, Hourglass, ListChecks, Loader2, Plus, RefreshCw, ShieldAlert, Truck } from "lucide-react";

const money = (value: number, currency: "PLN" | "EUR") => value.toLocaleString("pl-PL", { style: "currency", currency });

function relativeTime(value: Date | string) {
  const minutes = Math.round((Date.now() - new Date(value).getTime()) / 60_000);
  if (minutes < 1) return "przed chwilą";
  if (minutes < 60) return `${minutes} min temu`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} godz. temu`;
  const days = Math.round(hours / 24);
  return days === 1 ? "wczoraj" : days < 7 ? `${days} dni temu` : new Date(value).toLocaleDateString("pl-PL");
}
const daysLabel = (d: number) => d === 0 ? "dziś" : d === 1 ? "1 dzień" : `${d} dni`;

export default function Dashboard() {
  const { loading, isAuthenticated } = useAuth();
  const [actionsOpen, setActionsOpen] = useState(true);
  const summaryQuery = trpc.dashboard.summary.useQuery(undefined, { enabled: isAuthenticated, refetchInterval: 30_000, refetchOnWindowFocus: true });

  if (loading) return <div className="loading-screen"><Loader2 className="spin" size={28} />Ładowanie pulpitu…</div>;
  if (!isAuthenticated) return <div className="login-screen"><section className="login-card"><div className="eyebrow">ZIELONA ESENCJA / PANEL</div><h1>Wszystkie sprawy,<br /><em>w jednym miejscu.</em></h1><button className="button primary" onClick={() => startLogin()}>Zaloguj się</button></section></div>;

  const data = summaryQuery.data;
  const k = data?.kpis;
  const monthLabel = new Date().toLocaleDateString("pl-PL", { month: "long" });

  const actions = k ? [
    { title: "Nowe reklamacje do obsłużenia", count: k.newClaims, note: "status „Nowe”", level: k.newClaims ? "medium" : "", href: "/reklamacje" },
    { title: "Reklamacje po terminie", count: k.lateClaims, note: "otwarte dłużej niż 7 dni", level: k.lateClaims ? "high" : "", href: "/reklamacje" },
    { title: "Reklamacje w trakcie", count: k.inProgressClaims, note: "czekają na dalsze kroki", level: "", href: "/reklamacje" },
  ] : [];
  const actionCount = actions.filter(a => a.count > 0).length;

  return <div className={`sc-home ${actionsOpen ? "" : "actions-collapsed"}`}>
    <aside className="sc-actions" aria-label="Do zrobienia">
      {actionsOpen ? <>
        <div className="sc-actions-head"><h2>Do zrobienia {actionCount > 0 && <span className="sc-pill-count">{actionCount}</span>}</h2><button className="sc-icon-btn" onClick={() => setActionsOpen(false)} aria-label="Zwiń panel"><ChevronLeft size={16} /></button></div>
        {!k ? <div className="sc-muted"><Loader2 className="spin" size={16} /> Wczytywanie…</div>
          : <ul className="sc-action-list">{actions.map(a => <li key={a.title}><Link href={a.href} className={`sc-action ${a.count ? "" : "done"}`}>
            <span className="sc-action-title">{a.title}{a.level === "high" && <em className="sc-level high">PILNE</em>}{a.level === "medium" && <em className="sc-level medium">ŚREDNIE</em>}</span>
            <span className="sc-action-note"><b>{a.count}</b> {a.note}</span>
          </Link></li>)}</ul>}
        <div className="sc-actions-sub"><ListChecks size={14} /> Wkrótce: zadania FBA i FBM</div>
      </> : <button className="sc-actions-rail" onClick={() => setActionsOpen(true)} aria-label="Rozwiń panel Do zrobienia"><ChevronRight size={16} /><span>Do zrobienia</span>{actionCount > 0 && <span className="sc-pill-count">{actionCount}</span>}</button>}
    </aside>

    <main className="sc-main">
      <section className="sc-kpi-strip" aria-label="Najważniejsze liczby">
        <Link href="/reklamacje" className="sc-kpi"><span>Reklamacje</span><small>Otwarte</small><strong>{k ? k.openClaims : "—"}</strong></Link>
        <Link href="/reklamacje" className={`sc-kpi ${k?.lateClaims ? "alert" : ""}`}><span>Po terminie</span><small>Ponad 7 dni</small><strong>{k ? k.lateClaims : "—"}</strong></Link>
        <Link href="/reklamacje" className="sc-kpi"><span>Wartość · {monthLabel}</span><small>PLN / EUR</small><strong>{k ? money(k.monthPln, "PLN") : "—"}<em>{k ? ` / ${money(k.monthEur, "EUR")}` : ""}</em></strong></Link>
        <Link href="/reklamacje" className="sc-kpi"><span>Zgłoszenia · {monthLabel}</span><small>Załatwione</small><strong>{k ? `${k.monthResolved}/${k.monthClaims}` : "—"}</strong></Link>
        <div className="sc-kpi soon"><span>FBA</span><small>Wysyłki</small><strong>wkrótce</strong></div>
        <div className="sc-kpi soon"><span>FBM</span><small>Do wysłania</small><strong>wkrótce</strong></div>
      </section>

      <div className="sc-toolbar">
        <div className="sc-quick">
          <Link href="/reklamacje?nowe=1" className="sc-chip"><Plus size={14} />Dodaj reklamację</Link>
          <Link href="/reklamacje" className="sc-chip"><Download size={14} />Eksport CSV</Link>
        </div>
        <button className="sc-link-btn" onClick={() => summaryQuery.refetch()}><RefreshCw size={14} className={summaryQuery.isFetching ? "spin" : ""} />Odśwież</button>
      </div>

      <div className="sc-widgets">
        <section className="sc-widget">
          <header><h3>Reklamacje</h3><Link href="/reklamacje" className="sc-widget-link">Zarządzaj reklamacjami <ArrowRight size={13} /></Link></header>
          <div className="sc-status-grid">
            <div className="sc-status-row-title">Wszystkie</div>
            {(data?.statusCounts ?? []).map(s => <div key={s.status} className="sc-status-cell"><span>{s.status}</span><b>{s.total}</b></div>)}
            <div className="sc-status-row-title">W tym miesiącu</div>
            {(data?.statusCounts ?? []).map(s => <div key={s.status} className="sc-status-cell"><span>{s.status}</span><b>{s.month}</b></div>)}
          </div>
        </section>

        <section className="sc-widget">
          <header><h3>Zamówienia</h3><span className="sc-soon-tag">wkrótce</span></header>
          <div className="sc-status-grid placeholder">
            <div className="sc-status-row-title"><Truck size={14} /> Wysyłka własna (FBM)</div>
            {["Oczekujące", "Niewysłane", "Anulowane", "Wysłane"].map(s => <div key={s} className="sc-status-cell"><span>{s}</span><b>–</b></div>)}
            <div className="sc-status-row-title"><Boxes size={14} /> Realizowane przez Amazon (FBA)</div>
            {["Oczekujące", "Razem", "Anulowane", ""].map((s, i) => <div key={i} className="sc-status-cell">{s && <><span>{s}</span><b>–</b></>}</div>)}
          </div>
          <p className="sc-muted small">Dane pojawią się po podłączeniu bazy FBA i FBM.</p>
        </section>

        <section className="sc-widget">
          <header><h3>Terminy</h3></header>
          <div className="sc-deadline"><Hourglass size={18} /><div><b>{k?.lateClaims ?? 0}</b> reklamacji czeka ponad 7 dni<small>Najstarsza: {data?.todoTickets[0] ? daysLabel(data.todoTickets[0].daysOpen) : "—"}</small></div></div>
          <Link href="/reklamacje" className="sc-widget-link">Przejdź do rejestru <ArrowRight size={13} /></Link>
        </section>

        <section className="sc-widget sc-widget-wide">
          <header><h3>Otwarte sprawy {data && <span className="sc-pill-count neutral">{data.todoTotal}</span>}</h3><Link href="/reklamacje" className="sc-widget-link">Pokaż wszystkie <ArrowRight size={13} /></Link></header>
          {summaryQuery.isLoading ? <div className="sc-muted"><Loader2 className="spin" size={16} /> Wczytywanie…</div>
            : !data?.todoTickets.length ? <div className="sc-empty"><CircleCheck size={22} />Brak otwartych reklamacji</div>
            : <table className="sc-table"><thead><tr><th>Numer zamówienia</th><th>Produkt / typ</th><th>Status</th><th>Autor</th><th className="num">Czeka</th></tr></thead><tbody>
              {data.todoTickets.map(t => <tr key={t.id}><td><Link href={`/reklamacje?q=${encodeURIComponent(t.orderNumber || t.claimNumber || "")}`} className="sc-table-link">{t.orderNumber || t.claimNumber || "Bez numeru"}</Link></td><td><span className="sc-ellipsis">{[t.product, t.caseType].filter(Boolean).join(" · ") || "—"}</span></td><td><span className={`dash-status ${t.status === "W trakcie" ? "progress" : "new"}`}>{t.status}</span></td><td>{t.author || "—"}</td><td className={`num ${t.daysOpen >= 7 ? "late" : ""}`}><Clock3 size={12} /> {daysLabel(t.daysOpen)}</td></tr>)}
            </tbody></table>}
        </section>

        <section className="sc-widget">
          <header><h3>Ostatnie zmiany</h3></header>
          {!data?.activity.length ? <div className="sc-empty">Jeszcze nic się nie wydarzyło.</div>
            : <ul className="sc-feed">{data.activity.slice(0, 6).map(e => <li key={e.key}><ShieldAlert size={14} /><div><Link href={`/reklamacje?q=${encodeURIComponent(e.title)}`}>{e.title}</Link> <span>{e.action}</span><small>{e.detail}{e.who ? ` · ${e.who}` : ""} · {relativeTime(e.at)}</small></div></li>)}</ul>}
        </section>

      </div>
    </main>
  </div>;
}
