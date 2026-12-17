import { canSeeArea, canSeeHref } from "@/lib/access";
import { usePanelName } from "@/pages/orders/shared";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useSearch } from "wouter";
import {
  Check,
  ChartLine,
  ChevronDown,
  CloudCog,
  LayoutDashboard,
  Menu,
  Moon,
  Package,
  Pencil,
  Pin,
  PinOff,
  Plus,
  Search,
  ShieldAlert,
  Sun,
  X,
  ClipboardList,
  Truck,
  CalendarClock,
  CalendarCheck,
  MessagesSquare,
  Factory,
  Warehouse,
  Headset,
  Wheat,
  Send,
  ShoppingCart,
  Tags,
} from "lucide-react";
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

/**
 * Menu w grupach (jak działy w sklepie): Pulpit, Sprzedaż, Produkcja i zakupy, Magazyn, Obsługa klienta.
 * Ta sama lista zasila górny pasek (rozwijane grupy) i boczne menu.
 */
type NavItem = {
  href: string;
  label: string;
  desc: string;
  icon: typeof LayoutDashboard;
  wip?: boolean;
  add?: boolean;
  roles?: string[];
};
type NavGroup = {
  id: string;
  label: string;
  icon: typeof LayoutDashboard;
  href?: string;
  items: NavItem[];
};
/** Dane klientów (wiadomości, reklamacje) widzi tylko Biuro – jak na serwerze. */
const CUSTOMER = ["biuro"];
const ROLE_LABEL: Record<string, string> = {
  biuro: "Biuro",
  magazyn: "Magazyn",
  produkcja: "Produkcja",
  zakupy: "Zakupy",
};
export const NAV: NavGroup[] = [
  { id: "pulpit", label: "Pulpit", icon: LayoutDashboard, href: "/", items: [] },
  {
    id: "sprzedaz",
    label: "Sprzedaż i plan",
    icon: ChartLine,
    items: [
      {
        href: "/sprzedaz",
        label: "Sprzedaż i zapasy",
        desc: "Wszystkie produkty: sprzedaż z 30 dni, zapas na Amazonie i u nas",
        icon: ChartLine,
      },
      {
        href: "/sprzedaz?decyzja=wyslac",
        label: "Plan: co wysłać na Amazon",
        desc: "Czego brakuje w magazynach Amazona (FBA) i ile sztuk dosłać",
        icon: Send,
      },
      {
        href: "/sprzedaz?decyzja=zamowic",
        label: "Plan: co zamówić z produkcji",
        desc: "Czego zaraz zabraknie u nas w magazynie (FBM)",
        icon: ShoppingCart,
      },
      {
        href: "/produkty",
        label: "Karty produktów",
        desc: "Menedżer produktów: nazwy, EAN, kategorie, przypomnienia",
        icon: Tags,
      },
    ],
  },
  {
    id: "produkcja",
    label: "Produkcja i zakupy",
    icon: Factory,
    items: [
      {
        href: "/zamowienia",
        label: "Zamówienia do produkcji",
        desc: "Co produkcja ma zrobić – etapy, terminy, braki, wykonanie",
        icon: ClipboardList,
      },
      {
        href: "/sprzedaz?tab=surowce",
        label: "Surowce i zakupy",
        desc: "Stany surowca w kg, na ile wystarczy, co dokupić",
        icon: Wheat,
      },
    ],
  },
  {
    id: "magazyn",
    label: "Magazyn",
    icon: Warehouse,
    items: [
      {
        href: "/wysylki",
        label: "Wysyłki na Amazon (FBA)",
        desc: "Przyjęcie towaru, etykiety, pakowanie, MM, wyjazd",
        icon: Truck,
      },
      {
        href: "/terminy",
        label: "Terminy ważności",
        desc: "Partie z datą ważności – przyjęcie, lista, raport",
        icon: CalendarClock,
      },
      {
        href: "/terminy?tab=kontrole",
        label: "Kontrole terminów",
        desc: "Comiesięczne sprawdzenie półek",
        icon: CalendarCheck,
      },
    ],
  },
  {
    id: "klienci",
    label: "Obsługa klienta",
    icon: Headset,
    items: [
      {
        href: "/wiadomosci",
        label: "Wiadomości",
        desc: "Amazon, eBay i inne platformy w jednym miejscu",
        icon: MessagesSquare,
        roles: CUSTOMER,
      },
      {
        href: "/reklamacje",
        label: "Reklamacje",
        desc: "Rejestr zgłoszeń i zwrotów",
        icon: ShieldAlert,
        roles: CUSTOMER,
        wip: true,
      },
      {
        href: "/reklamacje?nowe=1",
        label: "Dodaj reklamację",
        desc: "Nowe zgłoszenie od klienta",
        icon: Plus,
        roles: CUSTOMER,
        add: true,
      },
    ],
  },
];
const pathOf = (href: string) => href.split(/[?#]/)[0];

/** Jedna grupa na górnym pasku: klik (albo najechanie myszką) rozwija listę z opisami. */
function NavGroupButton({
  g,
  active,
  isItemActive,
}: {
  g: NavGroup;
  active: boolean;
  isItemActive: (h: string) => boolean;
}) {
  const [open, setOpen] = useState(false);
  const timer = useRef<number | null>(null);
  const [location] = useLocation();
  useEffect(() => {
    setOpen(false);
  }, [location]);
  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [open]);
  if (g.href)
    return (
      <Link
        href={g.href}
        className={`shortcut nav-group ${active ? "active" : ""}`}
        data-tour={`nav-${g.id}`}
      >
        {g.label}
      </Link>
    );
  const hover = (v: boolean) => {
    if (!window.matchMedia("(hover: hover)").matches) return;
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setOpen(v), v ? 120 : 220);
  };
  const Icon = g.icon;
  return (
    <div
      className="nav-group-wrap"
      data-tour={`nav-${g.id}`}
      onMouseEnter={() => hover(true)}
      onMouseLeave={() => hover(false)}
      onBlur={e => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) setOpen(false);
      }}
    >
      <button
        className={`shortcut nav-group ${active ? "active" : ""} ${open ? "open" : ""}`}
        onClick={() => setOpen(v => !v)}
        aria-expanded={open}
        aria-haspopup="true"
      >
        {g.label}
        {g.items.some(i => i.wip) && <em className="wip-dot" title="Część w budowie" />}
        <ChevronDown size={13} className="nav-chev" />
      </button>
      {open && (
        <div className="nav-drop" role="menu">
          <div className="nav-drop-head">
            <Icon size={15} />
            {g.label}
          </div>
          {g.items.map(it => {
            const I = it.icon;
            return (
              <Link
                key={it.href}
                href={it.href}
                role="menuitem"
                className={`nav-item ${isItemActive(it.href) ? "on" : ""} ${it.add ? "add" : ""}`}
              >
                <span className="nav-item-ic">
                  <I size={16} />
                </span>
                <span className="nav-item-tx">
                  <b>
                    {it.label}
                    {it.wip && <em className="wip-tag">w budowie</em>}
                  </b>
                  <small>{it.desc}</small>
                </span>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}

function GlobalSearch() {
  const [, navigate] = useLocation();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const { role: searchRole } = useRole();
  const ticketsQuery = trpc.tickets.list.useQuery(
    { recordType: "reklamacja" },
    {
      enabled: (open || query.length > 0) && searchRole === "biuro",
      staleTime: 15_000,
      retry: false,
    }
  );
  const productsQuery = trpc.sales.products.useQuery(undefined, {
    enabled: open || query.length > 0,
    staleTime: 60_000,
  });
  const productHits = useMemo(() => {
    const q = query.trim().toLocaleLowerCase("pl-PL");
    if (q.length < 2) return [];
    return (productsQuery.data?.products ?? [])
      .filter(p => `${p.namePl} ${p.ean}`.toLocaleLowerCase("pl-PL").includes(q))
      .slice(0, 5);
  }, [query, productsQuery.data]);
  const results = useMemo(() => {
    const q = query.trim().toLocaleLowerCase("pl-PL");
    if (q.length < 2) return [];
    return (ticketsQuery.data?.items ?? [])
      .filter(t =>
        [t.orderNumber, t.claimNumber, t.product, t.author, t.caseType].some(v =>
          v?.toLocaleLowerCase("pl-PL").includes(q)
        )
      )
      .slice(0, 4);
  }, [query, ticketsQuery.data]);
  const go = (q: string) => {
    setOpen(false);
    navigate(`/reklamacje?q=${encodeURIComponent(q)}`);
  };
  return (
    <div className="topbar-search" onBlur={() => window.setTimeout(() => setOpen(false), 150)}>
      <Search size={16} />
      <input
        value={query}
        onFocus={() => setOpen(true)}
        onChange={e => {
          setQuery(e.target.value);
          setOpen(true);
          setActive(0);
        }}
        onKeyDown={e => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setActive(i => Math.min(i + 1, results.length));
          }
          if (e.key === "ArrowUp") {
            e.preventDefault();
            setActive(i => Math.max(i - 1, 0));
          }
          if (e.key === "Enter" && query.trim() && searchRole === "biuro") {
            const hit = results[active - 1];
            go(hit ? hit.orderNumber || hit.claimNumber || query : query.trim());
          }
          if (e.key === "Escape") setOpen(false);
        }}
        placeholder="Szukaj wszędzie: produkt, EAN, numer zamówienia, reklamacji…"
        aria-label="Szukaj w panelu"
      />
      {open && query.trim().length >= 2 && (
        <div className="topbar-search-menu" role="listbox">
          {searchRole === "biuro" && (
            <button
              type="button"
              className={active === 0 ? "active" : ""}
              onMouseDown={e => e.preventDefault()}
              onClick={() => go(query.trim())}
            >
              <Search size={14} />
              <span>Szukaj „{query.trim()}” w rejestrze zgłoszeń</span>
            </button>
          )}
          {results.length > 0 && <div className="topbar-search-group">Reklamacje</div>}
          {results.map((t, i) => (
            <button
              type="button"
              key={t.id}
              className={active === i + 1 ? "active" : ""}
              onMouseDown={e => e.preventDefault()}
              onClick={() => go(t.orderNumber || t.claimNumber || query.trim())}
            >
              <ShieldAlert size={14} />
              <span>
                <strong>{t.orderNumber || t.claimNumber || `Zgłoszenie #${t.id}`}</strong>
                <small>{[t.product, t.status || "Nowe"].filter(Boolean).join(" · ")}</small>
              </span>
            </button>
          ))}
          {productHits.length > 0 && <div className="topbar-search-group">Produkty</div>}
          {productHits.map(p => (
            <button
              type="button"
              key={p.ean}
              onMouseDown={e => e.preventDefault()}
              onClick={() => {
                setOpen(false);
                navigate(`/sprzedaz?q=${encodeURIComponent(p.ean)}`);
              }}
            >
              <Package size={14} />
              <span>
                <strong>{p.namePl}</strong>
                <small>
                  EAN {p.ean} · 30 dni: {p.salesTotal30.toLocaleString("pl-PL")} szt.
                </small>
              </span>
            </button>
          ))}
          {!results.length && !productHits.length && !ticketsQuery.isLoading && (
            <div className="topbar-search-empty">Brak dopasowań</div>
          )}
        </div>
      )}
    </div>
  );
}

/** „Podgląd jako” – przełącza widok między działami (do czasu kont użytkowników). */
function RoleSwitcher() {
  const { role, setRole, canSwitch, accountRole } = useRole();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const current = ROLES.find(r => r.id === role)!;
  // Konto bez uprawnień administratora: dział z konta, bez przełączania.
  if (!canSwitch)
    return (
      <span className="topbar-account static" title="Twój dział – ustawia administrator">
        <span className="topbar-account-dot" />
        <span className="tb-lbl">Dział: </span>
        <b>{current.label}</b>
      </span>
    );
  const previewing = accountRole && accountRole !== role;
  return (
    <div
      className="role-switch"
      onBlur={e => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) setOpen(false);
      }}
    >
      <button
        className="topbar-account"
        onClick={() => setOpen(v => !v)}
        aria-expanded={open}
        title="Podgląd jako dział"
      >
        <span className="topbar-account-dot" />
        <span className="tb-lbl">
          {previewing ? "Podgląd: " : accountRole ? "Dział: " : "Podgląd: "}
        </span>
        <b>{current.label}</b>
        <ChevronDown size={14} />
      </button>
      {open && (
        <div className="role-menu" role="menu">
          <div className="role-menu-title">
            {accountRole ? "Podgląd jako (administrator)" : "Podgląd jako"}
          </div>
          {ROLES.map(r => (
            <button
              key={r.id}
              role="menuitemradio"
              aria-checked={r.id === role}
              className={r.id === role ? "on" : ""}
              onClick={() => {
                setRole(r.id);
                setOpen(false);
                qc.invalidateQueries();
              }}
            >
              <strong>{r.label}</strong>
              <small>{r.desc}</small>
              {r.id === role && <Check size={14} />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** Chowa górne paski przy przewijaniu w dół, pokazuje przy przewijaniu w górę (gdy włączone). */
function useAutoHideBars(enabled: boolean) {
  const [hidden, setHidden] = useState(false);
  useEffect(() => {
    if (!enabled) {
      setHidden(false);
      return;
    }
    let last = window.scrollY,
      ticking = false;
    const onScroll = () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(() => {
        const y = window.scrollY;
        if (y < 80) setHidden(false);
        else if (y > last + 6) setHidden(true);
        else if (y < last - 6) setHidden(false);
        last = y;
        ticking = false;
      });
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [enabled]);
  return hidden;
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const [autoHide, setAutoHide] = useState(() => {
    try {
      return localStorage.getItem("barsAutoHide") !== "0";
    } catch {
      return true;
    }
  });
  const barsHidden = useAutoHideBars(autoHide);
  const { loading, isAuthenticated, user, mode } = useAuth();
  const [panelName] = usePanelName();
  const { role: navRole } = useRole();
  // Menu bez modułów, do których dział nie ma dostępu (np. Wiadomości i Reklamacje – tylko Biuro).
  const nav = NAV.map(g => ({
    ...g,
    items: g.items.filter(
      it => (!it.roles || it.roles.includes(navRole)) && canSeeHref(navRole, it.href)
    ),
  })).filter(g => g.href || g.items.length);
  const [location] = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const presenceQuery = trpc.team.presence.useQuery(undefined, {
    enabled: isAuthenticated,
    refetchInterval: 30_000,
    refetchOnWindowFocus: true,
  });
  const configQuery = trpc.sheets.getConfig.useQuery(undefined, { enabled: isAuthenticated });
  const heartbeat = trpc.team.heartbeat.useMutation();
  useEffect(() => {
    if (!isAuthenticated) return;
    const send = () => heartbeat.mutate();
    send();
    const timer = window.setInterval(send, 45_000);
    return () => window.clearInterval(timer);
  }, [isAuthenticated]);
  useEffect(() => {
    setMenuOpen(false);
  }, [location]);
  const search = useSearch();
  if (loading || !isAuthenticated) return <>{children}</>;

  const online = (presenceQuery.data ?? []).filter(m => m.active);
  const sheetsReady = !!configQuery.data;
  const isActive = (href: string) =>
    href === "/" ? location === "/" : location.startsWith(pathOf(href));
  // Pozycja z parametrem (np. ?tab=kontrole) jest aktywna tylko przy tym parametrze; bez parametru – gdy nie pasuje inna.
  const isItemActive = (href: string) => {
    const [p, q] = href.split("?");
    if (!(p === "/" ? location === "/" : location === p || location.startsWith(p + "/")))
      return false;
    const cur = new URLSearchParams(search);
    if (q) {
      const want = new URLSearchParams(q);
      return Array.from(want.entries()).every(([k, v]) => cur.get(k) === v);
    }
    const siblings = NAV.flatMap(g => g.items).filter(it => it.href.startsWith(p + "?"));
    return !siblings.some(it => {
      const want = new URLSearchParams(it.href.split("?")[1]);
      return Array.from(want.entries()).every(([k, v]) => cur.get(k) === v);
    });
  };
  const initial = (user?.name || "Z").slice(0, 1).toUpperCase();

  return (
    <div
      className={`app-shell ${barsHidden ? "bars-hidden" : ""} ${!autoHide ? "bars-pinned" : ""}`}
    >
      <Snowfall />
      <header className="topbar">
        <div className="topbar-left">
          <button
            className="topbar-icon"
            onClick={() => setMenuOpen(true)}
            aria-label="Otwórz menu"
            title="Menu"
          >
            <Menu size={20} />
          </button>
          <Link href="/" className="topbar-brand">
            <span className="brand-leaf">●</span>
            <span>
              Zielona <strong>Esencja</strong>
            </span>
          </Link>
          <span className="topbar-divider" />
          <RoleSwitcher />
          <span
            className={`topbar-status ${sheetsReady ? "ok" : "warn"}`}
            title={
              sheetsReady ? "Arkusz Google połączony" : "Arkusz Google nie jest skonfigurowany"
            }
          >
            <CloudCog size={13} />
            Sheets <b>{sheetsReady ? "Połączony" : "Brak"}</b>
          </span>
        </div>
        {canSeeArea(navRole, "sprzedaz") && <GlobalSearch />}
        <div className="topbar-right">
          <SnowToggle />
          <HelpMenu />
          <MusicPlayer />
          <AlertsBell />
          <SettingsButton
            autoHide={autoHide}
            setAutoHide={v => {
              setAutoHide(v);
              try {
                localStorage.setItem("barsAutoHide", v ? "1" : "0");
              } catch {
                /* */
              }
            }}
          />
          {mode === "login" && user ? (
            <UserMenu name={user.name} login={user.login} role={user.role} admin={user.admin} />
          ) : (
            <button
              className="topbar-avatar as-btn"
              title="Podpis przy czynnościach – kliknij, żeby zmienić"
              aria-label="Zmień podpis"
              onClick={() => window.dispatchEvent(new Event("panel-name-edit"))}
            >
              {(panelName || initial).slice(0, 1).toUpperCase()}
            </button>
          )}
        </div>
      </header>

      <nav className="shortcut-bar" aria-label="Menu główne">
        <HolidayLights />
        {nav.map(g => (
          <NavGroupButton
            key={g.id}
            g={g}
            active={g.href ? isActive(g.href) : g.items.some(it => isItemActive(it.href))}
            isItemActive={isItemActive}
          />
        ))}
        <span className="shortcut-spacer" />
        <button
          className={`shortcut-pin ${autoHide ? "" : "on"}`}
          onClick={() => {
            const v = !autoHide;
            setAutoHide(v);
            try {
              localStorage.setItem("barsAutoHide", v ? "1" : "0");
            } catch {
              /* */
            }
          }}
          aria-label={autoHide ? "Przypnij górny pasek" : "Chowaj górny pasek przy przewijaniu"}
          title={
            autoHide
              ? "Pasek chowa się przy przewijaniu w dół – kliknij, aby przypiąć"
              : "Pasek przypięty – kliknij, aby chował się przy przewijaniu"
          }
        >
          {autoHide ? <PinOff size={14} /> : <Pin size={14} />}
          <span>{autoHide ? "Przypnij pasek" : "Pasek przypięty"}</span>
        </button>
      </nav>

      {menuOpen && <div className="menu-overlay" onClick={() => setMenuOpen(false)} />}
      <aside className={`menu-drawer ${menuOpen ? "open" : ""}`} aria-hidden={!menuOpen}>
        <div className="menu-drawer-head">
          <span className="topbar-brand">
            <span className="brand-leaf">●</span>
            <span>
              Zielona <strong>Esencja</strong>
            </span>
          </span>
          <button
            className="topbar-icon"
            onClick={() => setMenuOpen(false)}
            aria-label="Zamknij menu"
          >
            <X size={18} />
          </button>
        </div>
        <nav className="menu-list">
          {nav.map(g => {
            const GI = g.icon;
            if (g.href)
              return (
                <Link
                  key={g.id}
                  href={g.href}
                  className={`menu-item ${isActive(g.href) ? "active" : ""}`}
                >
                  <GI size={18} />
                  <span>{g.label}</span>
                </Link>
              );
            return (
              <div key={g.id} className="menu-group">
                <div className="menu-section">{g.label.toUpperCase()}</div>
                {g.items.map(it => {
                  const I = it.icon;
                  return (
                    <Link
                      key={it.href}
                      href={it.href}
                      className={`menu-item ${isItemActive(it.href) ? "active" : ""}`}
                    >
                      <I size={18} />
                      <span>{it.label}</span>
                      {it.wip && <em className="wip-tag">w budowie</em>}
                    </Link>
                  );
                })}
              </div>
            );
          })}
        </nav>
        <div className="menu-section">ZESPÓŁ ONLINE · {online.length}</div>
        <div className="menu-team">
          {online.length ? (
            online.map(m => (
              <div key={m.id}>
                <span className="presence-dot active" />
                {m.name || "Bez nazwy"}
                {m.panelRole && (
                  <small className="presence-role">{ROLE_LABEL[m.panelRole] ?? m.panelRole}</small>
                )}
              </div>
            ))
          ) : (
            <span>Nikt nie jest teraz zalogowany.</span>
          )}
        </div>
        <div className="menu-foot">© 2026 Zielona Esencja · autor: Oskar Monasterski</div>
      </aside>

      <div className="app-content">{children}</div>
      <footer className="app-footer" data-autor="Oskar Monasterski">
        <span>© {new Date().getFullYear()} Zielona Esencja</span>
        <span className="dot">·</span>
        <span>
          Panel stworzony przez <b>Oskara Monasterskiego</b>
        </span>
        <span className="dot">·</span>
        <span>Wszelkie prawa zastrzeżone – kopiowanie bez zgody zabronione</span>
        <span className="sig" aria-hidden="true">
          {"\u200bZE-panel/OM\u200b"}
        </span>
      </footer>
    </div>
  );
}
