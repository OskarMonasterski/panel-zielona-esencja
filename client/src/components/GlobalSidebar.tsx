import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation } from "wouter";
import { Check, ChartLine, ChevronDown, CloudCog, LayoutDashboard, Menu, Moon, Package, Pencil, Pin, PinOff, Plus, Search, ShieldAlert, Sun, X, ClipboardList, Truck, CalendarClock, MessagesSquare } from "lucide-react";
import { useTheme } from "@/contexts/ThemeContext";
import { AlertsBell } from "@/components/AlertsBell";
import { HelpMenu } from "@/components/TopbarExtras";
import { UserMenu } from "@/components/Login";
import { HolidayLights, Snowfall, SnowToggle } from "@/components/Holiday";
import { MusicPlayer } from "@/components/MusicPlayer";
import { SettingsButton } from "@/components/SettingsPanel";
import { ROLES, useRole } from "@/hooks/useRole";
import { useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";

/** Moduły panelu. `soon` = moduł w przygotowaniu (pokazywany w menu jako „wkrótce”). */
export const MODULES = [
  { href: "/", label: "Pulpit", icon: LayoutDashboard },
  { href: "/sprzedaz", label: "Sprzedaż FBA / FBM", icon: ChartLine },
  { href: "/zamowienia", label: "Zamówienia", icon: ClipboardList },
  { href: "/wysylki", label: "Wysyłki FBA", icon: Truck },
  { href: "/terminy", label: "Terminy ważności", icon: CalendarClock },
  { href: "/produkty", label: "Menedżer produktów", icon: Package },
  { href: "/wiadomosci", label: "Wiadomości", icon: MessagesSquare },
  { href: "/reklamacje", label: "Rejestr zgłoszeń", icon: ShieldAlert },
] as const;

const SHORTCUTS = [
  { id: "pulpit", href: "/", label: "Pulpit" },
  { id: "sprzedaz", href: "/sprzedaz", label: "Sprzedaż FBA / FBM" },
  { id: "zamowienia", href: "/zamowienia", label: "Zamówienia" },
  { id: "wysylki", href: "/wysylki", label: "Wysyłki FBA" },
  { id: "terminy", href: "/terminy", label: "Terminy ważności" },
  { id: "produkty", href: "/produkty", label: "Menedżer produktów" },
  { id: "wiadomosci", href: "/wiadomosci", label: "Wiadomości" },
  { id: "reklamacje", href: "/reklamacje", label: "Rejestr zgłoszeń" },
  { id: "nowa", href: "/reklamacje?nowe=1", label: "Dodaj reklamację" },
] as const;
const DEFAULT_SHORTCUTS = SHORTCUTS.map(s => s.id) as string[];

/** Zapamiętane skróty; nowe skróty (dodane w aktualizacjach) pojawiają się automatycznie. */
function loadShortcuts(): string[] {
  try {
    const raw = localStorage.getItem("shortcuts");
    const known: string[] = JSON.parse(localStorage.getItem("shortcutsKnown") ?? "null") ?? ["pulpit", "reklamacje", "nowa"];
    const parsed = raw ? JSON.parse(raw) : null;
    const selected: string[] = Array.isArray(parsed) ? parsed : DEFAULT_SHORTCUTS;
    const added = DEFAULT_SHORTCUTS.filter(id => !known.includes(id));
    return DEFAULT_SHORTCUTS.filter(id => selected.includes(id) || added.includes(id));
  } catch {
    return DEFAULT_SHORTCUTS;
  }
}

function GlobalSearch() {
  const [, navigate] = useLocation();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const ticketsQuery = trpc.tickets.list.useQuery({ recordType: "reklamacja" }, { enabled: open || query.length > 0, staleTime: 15_000 });
  const productsQuery = trpc.sales.products.useQuery(undefined, { enabled: open || query.length > 0, staleTime: 60_000 });
  const productHits = useMemo(() => {
    const q = query.trim().toLocaleLowerCase("pl-PL");
    if (q.length < 2) return [];
    return (productsQuery.data?.products ?? []).filter(p => `${p.namePl} ${p.ean}`.toLocaleLowerCase("pl-PL").includes(q)).slice(0, 5);
  }, [query, productsQuery.data]);
  const results = useMemo(() => {
    const q = query.trim().toLocaleLowerCase("pl-PL");
    if (q.length < 2) return [];
    return (ticketsQuery.data?.items ?? [])
      .filter(t => [t.orderNumber, t.claimNumber, t.product, t.author, t.caseType].some(v => v?.toLocaleLowerCase("pl-PL").includes(q)))
      .slice(0, 4);
  }, [query, ticketsQuery.data]);
  const go = (q: string) => { setOpen(false); navigate(`/reklamacje?q=${encodeURIComponent(q)}`); };
  return <div className="topbar-search" onBlur={() => window.setTimeout(() => setOpen(false), 150)}>
    <Search size={16} />
    <input value={query} onFocus={() => setOpen(true)} onChange={e => { setQuery(e.target.value); setOpen(true); setActive(0); }}
      onKeyDown={e => {
        if (e.key === "ArrowDown") { e.preventDefault(); setActive(i => Math.min(i + 1, results.length)); }
        if (e.key === "ArrowUp") { e.preventDefault(); setActive(i => Math.max(i - 1, 0)); }
        if (e.key === "Enter" && query.trim()) { const hit = results[active - 1]; go(hit ? (hit.orderNumber || hit.claimNumber || query) : query.trim()); }
        if (e.key === "Escape") setOpen(false);
      }}
      placeholder="Szukaj wszędzie: produkt, EAN, numer zamówienia, reklamacji…" aria-label="Szukaj w panelu" />
    {open && query.trim().length >= 2 && <div className="topbar-search-menu" role="listbox">
      <button type="button" className={active === 0 ? "active" : ""} onMouseDown={e => e.preventDefault()} onClick={() => go(query.trim())}><Search size={14} /><span>Szukaj „{query.trim()}” w rejestrze zgłoszeń</span></button>
      {results.length > 0 && <div className="topbar-search-group">Reklamacje</div>}
      {results.map((t, i) => <button type="button" key={t.id} className={active === i + 1 ? "active" : ""} onMouseDown={e => e.preventDefault()} onClick={() => go(t.orderNumber || t.claimNumber || query.trim())}>
        <ShieldAlert size={14} /><span><strong>{t.orderNumber || t.claimNumber || `Zgłoszenie #${t.id}`}</strong><small>{[t.product, t.status || "Nowe"].filter(Boolean).join(" · ")}</small></span>
      </button>)}
      {productHits.length > 0 && <div className="topbar-search-group">Produkty</div>}
      {productHits.map(p => <button type="button" key={p.ean} onMouseDown={e => e.preventDefault()} onClick={() => { setOpen(false); navigate(`/sprzedaz?q=${encodeURIComponent(p.ean)}`); }}>
        <Package size={14} /><span><strong>{p.namePl}</strong><small>EAN {p.ean} · 30 dni: {p.salesTotal30.toLocaleString("pl-PL")} szt.</small></span>
      </button>)}
      {!results.length && !productHits.length && !ticketsQuery.isLoading && <div className="topbar-search-empty">Brak dopasowań</div>}
    </div>}
  </div>;
}

/** „Podgląd jako” – przełącza widok między działami (do czasu kont użytkowników). */
function RoleSwitcher() {
  const { role, setRole, canSwitch, accountRole } = useRole();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const current = ROLES.find(r => r.id === role)!;
  // Konto bez uprawnień administratora: dział z konta, bez przełączania.
  if (!canSwitch) return <span className="topbar-account static" title="Twój dział – ustawia administrator"><span className="topbar-account-dot" /><span className="tb-lbl">Dział: </span><b>{current.label}</b></span>;
  const previewing = accountRole && accountRole !== role;
  return <div className="role-switch" onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOpen(false); }}>
    <button className="topbar-account" onClick={() => setOpen(v => !v)} aria-expanded={open} title="Podgląd jako dział"><span className="topbar-account-dot" /><span className="tb-lbl">{previewing ? "Podgląd: " : accountRole ? "Dział: " : "Podgląd: "}</span><b>{current.label}</b><ChevronDown size={14} /></button>
    {open && <div className="role-menu" role="menu">
      <div className="role-menu-title">{accountRole ? "Podgląd jako (administrator)" : "Podgląd jako"}</div>
      {ROLES.map(r => <button key={r.id} role="menuitemradio" aria-checked={r.id === role} className={r.id === role ? "on" : ""} onClick={() => { setRole(r.id); setOpen(false); qc.invalidateQueries(); }}><strong>{r.label}</strong><small>{r.desc}</small>{r.id === role && <Check size={14} />}</button>)}
    </div>}
  </div>;
}

/** Chowa górne paski przy przewijaniu w dół, pokazuje przy przewijaniu w górę (gdy włączone). */
function useAutoHideBars(enabled: boolean) {
  const [hidden, setHidden] = useState(false);
  useEffect(() => {
    if (!enabled) { setHidden(false); return; }
    let last = window.scrollY, ticking = false;
    const onScroll = () => {
      if (ticking) return; ticking = true;
      requestAnimationFrame(() => { const y = window.scrollY; if (y < 80) setHidden(false); else if (y > last + 6) setHidden(true); else if (y < last - 6) setHidden(false); last = y; ticking = false; });
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [enabled]);
  return hidden;
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const [autoHide, setAutoHide] = useState(() => { try { return localStorage.getItem("barsAutoHide") !== "0"; } catch { return true; } });
  const barsHidden = useAutoHideBars(autoHide);
  const { loading, isAuthenticated, user, mode } = useAuth();
  const [location] = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const [editShortcuts, setEditShortcuts] = useState(false);
  const [shortcuts, setShortcuts] = useState<string[]>(loadShortcuts);
  const editRef = useRef<HTMLDivElement>(null);
  const presenceQuery = trpc.team.presence.useQuery(undefined, { enabled: isAuthenticated, refetchInterval: 30_000, refetchOnWindowFocus: true });
  const configQuery = trpc.sheets.getConfig.useQuery(undefined, { enabled: isAuthenticated });
  const heartbeat = trpc.team.heartbeat.useMutation();
  useEffect(() => {
    if (!isAuthenticated) return;
    const send = () => heartbeat.mutate();
    send();
    const timer = window.setInterval(send, 45_000);
    return () => window.clearInterval(timer);
  }, [isAuthenticated]);
  useEffect(() => { setMenuOpen(false); }, [location]);
  useEffect(() => { try { localStorage.setItem("shortcuts", JSON.stringify(shortcuts)); localStorage.setItem("shortcutsKnown", JSON.stringify(DEFAULT_SHORTCUTS)); } catch { /* brak dostępu do pamięci */ } }, [shortcuts]);
  if (loading || !isAuthenticated) return <>{children}</>;

  const online = (presenceQuery.data ?? []).filter(m => m.active);
  const sheetsReady = !!configQuery.data;
  const isActive = (href: string) => href === "/" ? location === "/" : location.startsWith(href.split(/[?#]/)[0]);
  const initial = (user?.name || "Z").slice(0, 1).toUpperCase();

  return <div className={`app-shell ${barsHidden ? "bars-hidden" : ""} ${!autoHide ? "bars-pinned" : ""}`}>
    <Snowfall />
    <header className="topbar">
      <div className="topbar-left">
        <button className="topbar-icon" onClick={() => setMenuOpen(true)} aria-label="Otwórz menu" title="Menu"><Menu size={20} /></button>
        <Link href="/" className="topbar-brand"><span className="brand-leaf">●</span><span>Zielona <strong>Esencja</strong></span></Link>
        <span className="topbar-divider" />
        <RoleSwitcher />
        <span className={`topbar-status ${sheetsReady ? "ok" : "warn"}`} title={sheetsReady ? "Arkusz Google połączony" : "Arkusz Google nie jest skonfigurowany"}><CloudCog size={13} />Sheets <b>{sheetsReady ? "Połączony" : "Brak"}</b></span>
      </div>
      <GlobalSearch />
      <div className="topbar-right">
        <SnowToggle />
        <HelpMenu />
        <MusicPlayer />
        <AlertsBell />
        <SettingsButton autoHide={autoHide} setAutoHide={v => { setAutoHide(v); try { localStorage.setItem("barsAutoHide", v ? "1" : "0"); } catch { /* */ } }} />
        {mode === "login" && user ? <UserMenu name={user.name} login={user.login} role={user.role} admin={user.admin} /> : <span className="topbar-avatar" title={user?.name || ""}>{initial}</span>}
      </div>
    </header>

    <nav className="shortcut-bar" aria-label="Skróty">
      <HolidayLights />
      {SHORTCUTS.filter(s => shortcuts.includes(s.id)).map(s => <Link key={s.id} href={s.href} className={`shortcut ${isActive(s.href) && !s.href.includes("?") ? "active" : ""}`}>{s.id === "nowa" && <Plus size={13} />}{s.label}{s.href.startsWith("/reklamacje") && s.id === "reklamacje" && <em className="wip-tag">w budowie</em>}</Link>)}
      <span className="shortcut-spacer" />
      <button className={`shortcut-pin ${autoHide ? "" : "on"}`} onClick={() => { const v = !autoHide; setAutoHide(v); try { localStorage.setItem("barsAutoHide", v ? "1" : "0"); } catch { /* */ } }} aria-label={autoHide ? "Przypnij górny pasek" : "Chowaj górny pasek przy przewijaniu"} title={autoHide ? "Pasek chowa się przy przewijaniu w dół – kliknij, aby przypiąć" : "Pasek przypięty – kliknij, aby chował się przy przewijaniu"}>{autoHide ? <PinOff size={14} /> : <Pin size={14} />}<span>{autoHide ? "Przypnij pasek" : "Pasek przypięty"}</span></button>
      <div className="shortcut-edit" ref={editRef}>
        <button className="shortcut-edit-btn" onClick={() => setEditShortcuts(v => !v)} aria-label="Edytuj skróty" title="Edytuj skróty"><Pencil size={13} /></button>
        {editShortcuts && <div className="shortcut-edit-menu">
          <strong>Skróty na pasku</strong>
          {SHORTCUTS.map(s => <label key={s.id}><input type="checkbox" checked={shortcuts.includes(s.id)} onChange={e => setShortcuts(cur => e.target.checked ? [...cur, s.id] : cur.filter(id => id !== s.id))} /><span>{s.label}</span>{shortcuts.includes(s.id) && <Check size={13} />}</label>)}
          <button className="text-action" onClick={() => setEditShortcuts(false)}>Gotowe</button>
        </div>}
      </div>
    </nav>

    {menuOpen && <div className="menu-overlay" onClick={() => setMenuOpen(false)} />}
    <aside className={`menu-drawer ${menuOpen ? "open" : ""}`} aria-hidden={!menuOpen}>
      <div className="menu-drawer-head"><span className="topbar-brand"><span className="brand-leaf">●</span><span>Zielona <strong>Esencja</strong></span></span><button className="topbar-icon" onClick={() => setMenuOpen(false)} aria-label="Zamknij menu"><X size={18} /></button></div>
      <div className="menu-section">MODUŁY</div>
      <nav className="menu-list">{MODULES.map(m => {
        const Icon = m.icon;
        return "soon" in m && m.soon
          ? <span key={m.href} className="menu-item soon"><Icon size={18} /><span>{m.label}</span><em>wkrótce</em></span>
          : <Link key={m.href} href={m.href} className={`menu-item ${isActive(m.href) ? "active" : ""}`}><Icon size={18} /><span>{m.label}</span>{m.href === "/reklamacje" && <em className="wip-tag">w budowie</em>}</Link>;
      })}</nav>
      <div className="menu-section">ZESPÓŁ ONLINE · {online.length}</div>
      <div className="menu-team">{online.length ? online.map(m => <div key={m.id}><span className="presence-dot active" />{m.name || "Bez nazwy"}</div>) : <span>Nikt nie jest teraz zalogowany.</span>}</div>
      <div className="menu-foot">© 2026 Zielona Esencja · autor: Oskar Monasterski</div>
    </aside>

    <div className="app-content">{children}</div>
    <footer className="app-footer" data-autor="Oskar Monasterski">
      <span>© {new Date().getFullYear()} Zielona Esencja</span><span className="dot">·</span><span>Panel stworzony przez <b>Oskara Monasterskiego</b></span><span className="dot">·</span><span>Wszelkie prawa zastrzeżone – kopiowanie bez zgody zabronione</span>
      <span className="sig" aria-hidden="true">{"\u200bZE-panel/OM\u200b"}</span>
    </footer>
    <div className="app-watermark" aria-hidden="true">Zielona Esencja</div>
  </div>;
}
