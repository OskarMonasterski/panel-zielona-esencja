import { useMemo, useState } from "react";
import { Link } from "wouter";
import { useAuth } from "@/_core/hooks/useAuth";
import { startLogin } from "@/const";
import { trpc } from "@/lib/trpc";
import { toast } from "sonner";
import { SalesTrendChart } from "@/components/SalesTrendChart";
import { CatBadge, Coverage, Delta, pct } from "@/pages/Sales";
import { ArrowRight, ChevronLeft, ChevronRight, Hourglass, Loader2, PackageSearch, Plus, RefreshCw, ShieldAlert, TrendingUp } from "lucide-react";

const fmt = (n: number | null | undefined) => n == null ? "—" : n.toLocaleString("pl-PL");
const daysTxt = (d: number | null) => d == null ? "—" : d === 1 ? "1 dzień" : `${d} dni`;
const fmtDay = (day?: string | null) => day ? new Date(`${day}T00:00:00`).toLocaleDateString("pl-PL", { day: "numeric", month: "long" }) : "—";

function DeltaInline({ value }: { value: number | null | undefined }) {
  if (value == null) return <em className="kpi-delta none">brak porównania</em>;
  return <em className={`kpi-delta ${value > 0 ? "up" : value < 0 ? "down" : ""}`}>{value > 0 ? "▲" : value < 0 ? "▼" : "•"} {fmt(Math.abs(value))} / 7 dni</em>;
}

export default function Dashboard() {
  const { loading, isAuthenticated } = useAuth();
  const [actionsOpen, setActionsOpen] = useState(true);
  const [range, setRange] = useState<7 | 30 | 90>(30);
  const salesQuery = trpc.sales.summary.useQuery(undefined, { enabled: isAuthenticated, refetchInterval: 5 * 60_000, refetchOnWindowFocus: true });
  const claimsQuery = trpc.dashboard.summary.useQuery(undefined, { enabled: isAuthenticated, refetchInterval: 30_000, refetchOnWindowFocus: true });
  const statusQuery = trpc.sales.status.useQuery(undefined, { enabled: isAuthenticated });
  const utils = trpc.useUtils();
  const sync = trpc.sales.sync.useMutation({
    onSuccess: r => { toast.success(`Pobrano dane z arkusza (stan na ${fmtDay(r.latestDay)})${r.newAlerts ? ` · nowe powiadomienia: ${r.newAlerts}` : ""}`); utils.sales.invalidate(); utils.alerts.invalidate(); },
    onError: e => toast.error(e.message),
  });

  const s = salesQuery.data;
  const k = s?.kpis;
  const c = claimsQuery.data;
  const trend = useMemo(() => (s?.trend ?? []).slice(-range), [s?.trend, range]);

  if (loading) return <div className="loading-screen"><Loader2 className="spin" size={28} />Ładowanie pulpitu…</div>;
  if (!isAuthenticated) return <div className="login-screen"><section className="login-card"><div className="eyebrow">ZIELONA ESENCJA / PANEL</div><h1>Wszystkie sprawy,<br /><em>w jednym miejscu.</em></h1><button className="button primary" onClick={() => startLogin()}>Zaloguj się</button></section></div>;

  const hasSales = !!s?.latestDay;
  const actionGroups = [
    { title: "Sprzedaż", items: k ? [
      { title: "Wysłać na FBA", count: k.toShipFba, note: `produktów · w tym ${k.toShipFbaCatA} z kat. A`, level: k.toShipFbaCatA ? "high" : k.toShipFba ? "medium" : "", href: "/sprzedaz?decyzja=wyslac" },
      { title: "Zamówić do magazynu (FBM)", count: k.toOrderFbm, note: `produktów · w tym ${k.toOrderFbmCatA} z kat. A`, level: k.toOrderFbmCatA ? "high" : k.toOrderFbm ? "medium" : "", href: "/sprzedaz?decyzja=zamowic" },
    ] : [] },
    { title: "Reklamacje", items: c ? [
      { title: "Nowe reklamacje", count: c.kpis.newClaims, note: "do obsłużenia", level: c.kpis.newClaims ? "medium" : "", href: "/reklamacje" },
      { title: "Reklamacje po terminie", count: c.kpis.lateClaims, note: "otwarte dłużej niż 7 dni", level: c.kpis.lateClaims ? "high" : "", href: "/reklamacje" },
    ] : [] },
  ];
  const actionCount = actionGroups.flatMap(g => g.items).filter(i => i.count > 0).length;

  return <div className={`sc-home ${actionsOpen ? "" : "actions-collapsed"}`}>
    <aside className="sc-actions" aria-label="Do zrobienia">
      {actionsOpen ? <>
        <div className="sc-actions-head"><h2>Do zrobienia {actionCount > 0 && <span className="sc-pill-count">{actionCount}</span>}</h2><button className="sc-icon-btn" onClick={() => setActionsOpen(false)} aria-label="Zwiń panel"><ChevronLeft size={16} /></button></div>
        {actionGroups.map(g => <div key={g.title} className="sc-action-group">
          <div className="sc-action-group-title">{g.title}</div>
          {!g.items.length ? <div className="sc-muted small">{g.title === "Sprzedaż" && salesQuery.isFetched ? "Brak danych sprzedaży" : "Wczytywanie…"}</div>
            : <ul className="sc-action-list">{g.items.map(a => <li key={a.title}><Link href={a.href} className={`sc-action ${a.count ? "" : "done"}`}>
              <span className="sc-action-title">{a.title}{a.level === "high" && <em className="sc-level high">PILNE</em>}{a.level === "medium" && <em className="sc-level medium">ŚREDNIE</em>}</span>
              <span className="sc-action-note"><b>{a.count}</b> {a.note}</span>
            </Link></li>)}</ul>}
        </div>)}
      </> : <button className="sc-actions-rail" onClick={() => setActionsOpen(true)} aria-label="Rozwiń panel Do zrobienia"><ChevronRight size={16} /><span>Do zrobienia</span>{actionCount > 0 && <span className="sc-pill-count">{actionCount}</span>}</button>}
    </aside>

    <main className="sc-main">
      <section className="sc-kpi-strip" aria-label="Najważniejsze liczby">
        <Link href="/sprzedaz" className="sc-kpi"><span>Sprzedaż</span><small>30 dni · szt.</small><strong>{k ? fmt(k.salesTotal30) : "—"}</strong><DeltaInline value={k?.delta7Total} /></Link>
        <Link href="/sprzedaz" className="sc-kpi"><span>FBA</span><small>30 dni · szt.</small><strong>{k ? fmt(k.salesFba30) : "—"}</strong><DeltaInline value={k?.delta7Fba} /></Link>
        <Link href="/sprzedaz" className="sc-kpi"><span>FBM</span><small>30 dni · szt.</small><strong>{k ? fmt(k.salesFbm30) : "—"}</strong><DeltaInline value={k?.delta7Fbm} /></Link>
        <Link href="/sprzedaz?kat=A" className="sc-kpi"><span>Kategoria A</span><small>udział w sprzedaży</small><strong>{k ? pct(k.shareCatA) : "—"}</strong><em className="kpi-delta none">{k ? `${k.productsCatAFba} FBA · ${k.productsCatAFbm} FBM` : ""}</em></Link>
        <Link href="/sprzedaz?decyzja=wyslac" className={`sc-kpi ${k?.toShipFbaCatA ? "alert" : ""}`}><span>Wysłać na FBA</span><small>produkty</small><strong>{k ? k.toShipFba : "—"}</strong><em className="kpi-delta none">{k ? `kat. A: ${k.toShipFbaCatA}` : ""}</em></Link>
        <Link href="/reklamacje" className={`sc-kpi ${c?.kpis.lateClaims ? "alert" : ""}`}><span>Reklamacje</span><small>otwarte</small><strong>{c ? c.kpis.openClaims : "—"}</strong><em className="kpi-delta none">{c ? `po terminie: ${c.kpis.lateClaims}` : ""}</em></Link>
      </section>

      <div className="sc-toolbar">
        <div className="sc-quick">
          <Link href="/sprzedaz" className="sc-chip"><PackageSearch size={14} />Wszystkie produkty</Link>
          <Link href="/sprzedaz?kat=A" className="sc-chip"><TrendingUp size={14} />Kategoria A</Link>
          <Link href="/reklamacje?nowe=1" className="sc-chip"><Plus size={14} />Dodaj reklamację</Link>
        </div>
        <span className="sc-data-note">{hasSales ? <>Dane sprzedaży: stan na <b>{fmtDay(s?.latestDay)}</b>{statusQuery.data?.lastSync ? ` · pobrano ${new Date(statusQuery.data.lastSync.at).toLocaleTimeString("pl-PL", { hour: "2-digit", minute: "2-digit" })}` : ""}</> : "Brak danych sprzedaży"}<button className="sc-link-btn" onClick={() => { sync.mutate(); claimsQuery.refetch(); }} disabled={sync.isPending} title="Pobierz najnowsze dane z arkusza „Braki”"><RefreshCw size={14} className={sync.isPending ? "spin" : ""} />{sync.isPending ? "Pobieranie…" : "Pobierz teraz"}</button></span>
      </div>

      <div className="sc-widgets">
        <section className="sc-widget sc-widget-wide">
          <header><h3>Trend sprzedaży – kategoria A</h3><div className="seg small" role="group" aria-label="Zakres">{([7, 30, 90] as const).map(r => <button key={r} className={range === r ? "on" : ""} onClick={() => setRange(r)}>{r} dni</button>)}</div></header>
          <p className="sc-muted small widget-sub">Sprzedaż z ostatnich 30 dni (szt.) liczona każdego dnia · FBA: produkty z kat. FBA „A”, FBM: z kat. FBM „A”.</p>
          {salesQuery.isLoading ? <div className="sc-muted"><Loader2 className="spin" size={16} /> Wczytywanie…</div>
            : !hasSales ? <div className="sc-empty">Brak danych – pobierz je w module <Link href="/sprzedaz" className="sc-widget-link">Sprzedaż</Link></div>
            : <>
              <SalesTrendChart data={trend} height={230} />
              {(s?.daysCount ?? 0) < 2 && <p className="trend-note">Historia zaczyna się {fmtDay(s?.firstDay)}. Linia trendu wypełni się z każdym kolejnym dniem (dane pobierane codziennie po 7:30).</p>}
            </>}
        </section>

        <section className="sc-widget">
          <header><h3>Ryzyko braków – kat. A</h3><Link href="/sprzedaz?kat=A" className="sc-widget-link">Wszystkie <ArrowRight size={13} /></Link></header>
          {!s?.riskA.length ? <div className="sc-empty">{hasSales ? "Brak zagrożonych produktów" : "Brak danych"}</div>
            : <ul className="risk-list">{s.riskA.map(p => <li key={p.ean}><Link href={`/sprzedaz?q=${encodeURIComponent(p.ean)}`}>
              <span className="risk-name">{p.namePl}</span>
              <span className="risk-tags">
                {p.fbaDecision === "Wysłać" && <span className="decision act">FBA: wysłać {fmt(p.fbaToShip)} · {daysTxt(p.coverageFbaWithInbound)}</span>}
                {p.fbmDecision === "Zamówić" && <span className="decision act fbm">FBM: zamówić {fmt(p.fbmToOrder)} · {daysTxt(p.coverageFbm)}</span>}
              </span>
            </Link></li>)}</ul>}
          {!!s && s.riskACount > s.riskA.length && <div className="dash-more"><Link href="/sprzedaz?kat=A">i jeszcze {s.riskACount - s.riskA.length} produktów kat. A wymagających działania <ArrowRight size={13} /></Link></div>}
        </section>

        <section className="sc-widget sc-widget-wide">
          <header><h3>Top produkty – kategoria A</h3><Link href="/sprzedaz?kat=A" className="sc-widget-link">Pełna lista <ArrowRight size={13} /></Link></header>
          {!s?.topA.length ? <div className="sc-empty">{hasSales ? "Brak produktów kat. A" : "Brak danych"}</div>
            : <div className="table-scroll"><table className="sc-table">
              <thead><tr><th>Kat.</th><th>Produkt</th><th className="num">FBA</th><th className="num">FBM</th><th className="num">Razem</th><th className="num">7 dni</th><th className="num">Udział</th><th className="num">Pokrycie FBA</th><th className="num">Pokrycie FBM</th></tr></thead>
              <tbody>{s.topA.map(p => <tr key={p.ean}>
                <td className="cats"><CatBadge cat={p.catFba} /><CatBadge cat={p.catFbm} /></td>
                <td><Link href={`/sprzedaz?q=${encodeURIComponent(p.ean)}`} className="sc-table-link plain">{p.namePl}</Link></td>
                <td className="num">{fmt(p.salesFba30)}</td><td className="num">{fmt(p.salesFbm30)}</td><td className="num strong">{fmt(p.salesTotal30)}</td>
                <td className="num"><Delta value={p.delta7} /></td><td className="num muted">{pct(p.share)}</td>
                <td className="num"><Coverage days={p.coverageFbaWithInbound} warn={p.fbaDecision === "Wysłać"} /></td>
                <td className="num"><Coverage days={p.coverageFbm} warn={p.fbmDecision === "Zamówić"} /></td>
              </tr>)}</tbody>
            </table></div>}
        </section>

        <section className="sc-widget">
          <header><h3>Reklamacje</h3><Link href="/reklamacje" className="sc-widget-link">Rejestr <ArrowRight size={13} /></Link></header>
          <div className="sc-status-grid">
            {(c?.statusCounts ?? []).map(x => <div key={x.status} className="sc-status-cell"><span>{x.status}</span><b>{x.total}</b></div>)}
          </div>
          <div className="sc-deadline"><Hourglass size={18} /><div><b>{c?.kpis.lateClaims ?? 0}</b> czeka ponad 7 dni<small>Najstarsza: {c?.todoTickets[0] ? `${c.todoTickets[0].daysOpen} dni` : "—"}</small></div></div>
          {!!c?.todoTickets.length && <ul className="sc-feed compact">{c.todoTickets.slice(0, 3).map(t => <li key={t.id}><ShieldAlert size={14} /><div><Link href={`/reklamacje?q=${encodeURIComponent(t.orderNumber || t.claimNumber || "")}`}>{t.orderNumber || t.claimNumber || "Bez numeru"}</Link> <span>{t.status}</span><small>{t.product || "—"}</small></div></li>)}</ul>}
        </section>
      </div>
    </main>
  </div>;
}
