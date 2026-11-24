import { useEffect, useState } from "react";
import { Link, useLocation } from "wouter";
import { ArrowLeftToLine, ArrowRightToLine, Boxes, ClipboardList, LayoutDashboard, Menu, RotateCw, Undo2 } from "lucide-react";
import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";

export function AppShell({ children }: { children: React.ReactNode }) {
  const { loading, isAuthenticated } = useAuth();
  const [location] = useLocation();
  const [hidden, setHidden] = useState(false);
  const presenceQuery = trpc.team.presence.useQuery(undefined, { enabled: isAuthenticated, refetchInterval: 30_000, refetchOnWindowFocus: true });
  const heartbeat = trpc.team.heartbeat.useMutation();
  useEffect(() => {
    if (!isAuthenticated) return;
    const send = () => heartbeat.mutate();
    send();
    const timer = window.setInterval(send, 45_000);
    return () => window.clearInterval(timer);
  }, [isAuthenticated]);
  if (loading || !isAuthenticated) return <>{children}</>;
  const presence = (presenceQuery.data ?? []).slice(0, 4);
  return <div className={`global-shell ${hidden ? "sidebar-hidden" : ""}`}>
    {!hidden && <aside className="global-sidebar"><div className="sidebar-brand"><span className="brand-leaf">●</span><span className="brand-copy"><strong>Zielona</strong><br />Esencja</span></div><div className="sidebar-rule" /><div className="sidebar-section-label">PANEL OPERACYJNY</div><nav className="sidebar-nav"><Link href="/" className={`sidebar-link ${location === "/" ? "active" : ""}`}><span className="nav-icon"><LayoutDashboard size={18} /></span><span>Pulpit</span></Link><Link href="/reklamacje" className={`sidebar-link ${location === "/reklamacje" ? "active" : ""}`}><span className="nav-icon"><Menu size={18} /></span><span>Rejestr zgłoszeń</span></Link><Link href="/niemcy-fba" className={`sidebar-link ${location === "/niemcy-fba" ? "active" : ""}`}><span className="nav-icon"><Boxes size={18} /></span><span>Magazyn DE</span></Link><Link href="/zamowienia-de" className={`sidebar-link ${location === "/zamowienia-de" ? "active" : ""}`}><span className="nav-icon"><ClipboardList size={18} /></span><span>Zamówienia DE</span></Link><Link href="/zwroty" className={`sidebar-link ${location === "/zwroty" ? "active" : ""}`}><span className="nav-icon"><Undo2 size={18} /></span><span>Zwroty</span></Link></nav><div className="sidebar-presence"><div className="sidebar-presence-title"><span>ZESPÓŁ ONLINE</span><button onClick={() => presenceQuery.refetch()} aria-label="Odśwież obecność"><RotateCw size={12} className={presenceQuery.isFetching ? "spin" : ""} /></button></div>{presence.length ? presence.map(member => <div className="presence-member" key={member.id}><span className={`presence-dot ${member.active ? "active" : ""}`} /><span>{member.name || "Bez nazwy"}</span></div>) : <span className="presence-empty">Brak aktywnych profili</span>}</div><div className="sidebar-bottom"><div className="live-state"><span className="live-dot" /><span>System aktywny</span></div><p>2026 · Zielona Esencja</p></div><button className="sidebar-toggle" onClick={() => setHidden(true)} aria-label="Ukryj panel boczny"><ArrowLeftToLine size={17} /></button></aside>}
    {hidden && <button className="global-sidebar-reveal" onClick={() => setHidden(false)} aria-label="Pokaż panel boczny"><ArrowRightToLine size={17} /></button>}
    <div className="global-shell-content">{children}</div>
  </div>;
}
