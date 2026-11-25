import { Link } from "wouter";
import { useAuth } from "@/_core/hooks/useAuth";
import { startLogin } from "@/const";
import { trpc } from "@/lib/trpc";
import { ArrowRight, CalendarCheck, CircleCheck, Clock3, Hourglass, Loader2, RefreshCw, ShieldAlert, Wallet } from "lucide-react";

const pad = (value: number) => String(value).padStart(2, "0");
const money = (value: number, currency: "PLN" | "EUR") => value.toLocaleString("pl-PL", { style: "currency", currency });

function greeting(date: Date) {
  const hour = date.getHours();
  if (hour < 11) return "Dzień dobry";
  if (hour < 18) return "Miłej pracy";
  return "Dobry wieczór";
}

function relativeTime(value: Date | string) {
  const diff = Date.now() - new Date(value).getTime();
  const minutes = Math.round(diff / 60_000);
  if (minutes < 1) return "przed chwilą";
  if (minutes < 60) return `${minutes} min temu`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} godz. temu`;
  const days = Math.round(hours / 24);
  if (days === 1) return "wczoraj";
  if (days < 7) return `${days} dni temu`;
  return new Date(value).toLocaleDateString("pl-PL");
}

function daysLabel(days: number) {
  if (days === 0) return "dziś";
  if (days === 1) return "1 dzień";
  return `${days} dni`;
}


export default function Dashboard() {
  const { loading, isAuthenticated } = useAuth();
  const summaryQuery = trpc.dashboard.summary.useQuery(undefined, { enabled: isAuthenticated, refetchInterval: 30_000, refetchOnWindowFocus: true });
  const presenceQuery = trpc.team.presence.useQuery(undefined, { enabled: isAuthenticated, refetchInterval: 30_000 });

  if (loading) return <div className="loading-screen"><Loader2 className="spin" size={28} />Ładowanie pulpitu…</div>;
  if (!isAuthenticated) return <div className="login-screen"><section className="login-card"><div className="eyebrow">ZIELONA ESENCJA / PANEL</div><h1>Wszystkie sprawy,<br /><em>w jednym miejscu.</em></h1><p>Zaloguj się, aby zobaczyć pulpit zespołu.</p><button className="button primary" onClick={() => startLogin()}>Zaloguj się</button></section></div>;

  const data = summaryQuery.data;
  const k = data?.kpis;
  const now = new Date();
  const dateLabel = now.toLocaleDateString("pl-PL", { weekday: "long", day: "numeric", month: "long" });
  const monthLabel = now.toLocaleDateString("pl-PL", { month: "long" });
  const online = (presenceQuery.data ?? []).filter(member => member.active);

  return <main className="bok-main dash-main">
    <header className="dash-topbar">
      <div><div className="eyebrow">PANEL OPERACYJNY / PULPIT</div><h1>{greeting(now)}<span>.</span></h1><p className="dash-date">{dateLabel.charAt(0).toUpperCase() + dateLabel.slice(1)} · podsumowanie pracy zespołu</p></div>
      <button className="icon-action only-icon" onClick={() => { summaryQuery.refetch(); presenceQuery.refetch(); }} title="Odśwież pulpit" aria-label="Odśwież pulpit"><RefreshCw size={18} className={summaryQuery.isFetching ? "spin" : ""} /></button>
    </header>

    <section className="dash-kpis" aria-label="Najważniejsze liczby">
      <Link href="/reklamacje" className="dash-kpi dash-kpi-main">
        <span className="dash-kpi-label"><ShieldAlert size={15} />Otwarte reklamacje</span>
        <strong>{k ? pad(k.openClaims) : "—"}</strong>
        <span className="dash-kpi-foot">{k ? `${k.newClaims} nowe · ${k.inProgressClaims} w trakcie` : "Wczytywanie…"}</span>
        <ArrowRight className="dash-kpi-arrow" size={18} />
      </Link>
      <Link href="/reklamacje" className={`dash-kpi ${k?.lateClaims ? "dash-kpi-alert" : ""}`}>
        <span className="dash-kpi-label"><Hourglass size={15} />Czekają ponad 7 dni</span>
        <strong>{k ? pad(k.lateClaims) : "—"}</strong>
        <span className="dash-kpi-foot">{k ? (k.lateClaims ? "wymagają pilnej reakcji" : "brak zaległości") : "Wczytywanie…"}</span>
        <ArrowRight className="dash-kpi-arrow" size={18} />
      </Link>
      <Link href="/reklamacje" className="dash-kpi">
        <span className="dash-kpi-label"><Wallet size={15} />Wartość zgłoszeń · {monthLabel}</span>
        <strong className="dash-kpi-money">{k ? money(k.monthPln, "PLN") : "—"}</strong>
        <span className="dash-kpi-foot dash-kpi-eur">{k ? `+ ${money(k.monthEur, "EUR")}` : "Wczytywanie…"}</span>
        <ArrowRight className="dash-kpi-arrow" size={18} />
      </Link>
      <Link href="/reklamacje" className="dash-kpi">
        <span className="dash-kpi-label"><CalendarCheck size={15} />Zgłoszenia · {monthLabel}</span>
        <strong>{k ? pad(k.monthClaims) : "—"}</strong>
        <span className="dash-kpi-foot">{k ? `${k.monthResolved} załatwionych` : "Wczytywanie…"}</span>
        <ArrowRight className="dash-kpi-arrow" size={18} />
      </Link>
    </section>

    <div className="dash-grid">
      <section className="dash-card dash-todo">
        <div className="dash-card-head"><div><div className="eyebrow">DO ZROBIENIA</div><h2>Otwarte sprawy</h2></div><span className="dash-count">{data ? data.todoTotal : "…"}</span></div>
        <p className="dash-hint">Reklamacje ze statusem „Nowe” lub „W trakcie”. Najdłużej czekające na górze.</p>
        {summaryQuery.isLoading ? <div className="dash-empty"><Loader2 className="spin" size={20} />Wczytywanie…</div>
          : !data?.todoTickets.length ? <div className="dash-empty"><CircleCheck size={26} /><strong>Wszystko załatwione</strong><span>Brak otwartych reklamacji.</span></div>
          : <ul className="dash-todo-list">{data.todoTickets.map(item => <li key={item.id}>
            <Link href="/reklamacje" className="dash-todo-item">
              <span className="dash-type reklamacja"><ShieldAlert size={13} />Reklamacja</span>
              <span className="dash-todo-main"><strong>{item.orderNumber || item.claimNumber || "Bez numeru"}</strong><small>{[item.product, item.caseType].filter(Boolean).join(" · ") || "Brak opisu"}</small></span>
              <span className={`dash-status ${item.status === "W trakcie" ? "progress" : "new"}`}>{item.status}</span>
              <span className={`dash-age ${item.daysOpen >= 7 ? "late" : ""}`}><Clock3 size={13} />{daysLabel(item.daysOpen)}</span>
            </Link>
          </li>)}</ul>}
        {data && data.todoTotal > data.todoTickets.length && <div className="dash-more"><Link href="/reklamacje">Pokaż wszystkie ({data.todoTotal}) <ArrowRight size={14} /></Link></div>}

      </section>

      <aside className="dash-side">
        <section className="dash-card">
          <div className="dash-card-head"><div><div className="eyebrow">AKTYWNOŚĆ</div><h2>Ostatnie zmiany</h2></div></div>
          {summaryQuery.isLoading ? <div className="dash-empty"><Loader2 className="spin" size={20} /></div>
            : !data?.activity.length ? <div className="dash-empty"><span>Jeszcze nic się nie wydarzyło.</span></div>
            : <ol className="dash-activity">{data.activity.map(entry => <li key={entry.key}>
              <span className="dash-dot reklamacja" />
              <div><p><Link href="/reklamacje"><strong>{entry.title}</strong></Link> <span>{entry.action} · Reklamacja</span></p><small>{entry.detail}{entry.who ? ` · ${entry.who}` : ""} · {relativeTime(entry.at)}</small></div>
            </li>)}</ol>}
        </section>

        <section className="dash-card dash-team">
          <div className="dash-card-head"><div><div className="eyebrow">ZESPÓŁ</div><h2>Teraz online</h2></div><span className="dash-count">{online.length}</span></div>
          {online.length ? <ul className="dash-team-list">{online.map(member => <li key={member.id}><span className="dash-avatar">{(member.name || "?").slice(0, 1).toUpperCase()}</span><span>{member.name || "Bez nazwy"}</span><span className="presence-dot active" /></li>)}</ul> : <p className="dash-hint">Nikt nie jest teraz zalogowany.</p>}
        </section>

      </aside>
    </div>
  </main>;
}
