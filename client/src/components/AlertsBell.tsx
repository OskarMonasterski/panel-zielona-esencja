import { useEffect, useRef, useState } from "react";
import { useLocation } from "wouter";
import {
  AlarmClock,
  AlertTriangle,
  Bell,
  Factory,
  Trash2,
  X,
  BellRing,
  CheckCheck,
  Info,
  PackageX,
  TrendingDown,
  TrendingUp,
  Truck,
} from "lucide-react";
import { trpc } from "@/lib/trpc";

const ICONS = {
  low_stock: PackageX,
  ship: Truck,
  order: AlertTriangle,
  growth: TrendingUp,
  drop: TrendingDown,
  summary: Info,
  reminder: AlarmClock,
  problem: Factory,
} as const;
/** Dokąd prowadzi powiadomienie: przypomnienie → produkt, brak z produkcji → zamówienia, reszta → sprzedaż. */
const roleNow = () => {
  try {
    return localStorage.getItem("panelRole") ?? "biuro";
  } catch {
    return "biuro";
  }
};
/** Brak z produkcji: zakupy → surowiec (tam ustawiają status), reszta → zamówienia. */
const targetOf = (a: { kind: string; ean: string | null }) =>
  a.kind === "reminder"
    ? `/sprzedaz?q=${encodeURIComponent(a.ean ?? "")}`
    : a.kind === "problem"
      ? roleNow() === "zakupy"
        ? `/sprzedaz?tab=surowce&q=${encodeURIComponent(a.ean ?? "")}`
        : "/zamowienia"
      : a.ean
        ? `/sprzedaz?q=${encodeURIComponent(a.ean)}`
        : "/sprzedaz";
const LAST_NOTIFIED = "alertsLastNotifiedId";

function relative(value: Date | string) {
  const minutes = Math.round((Date.now() - new Date(value).getTime()) / 60_000);
  if (minutes < 1) return "przed chwilą";
  if (minutes < 60) return `${minutes} min temu`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} godz. temu`;
  const days = Math.round(hours / 24);
  return days === 1 ? "wczoraj" : `${days} dni temu`;
}

const notificationsSupported = () => typeof window !== "undefined" && "Notification" in window;

/** Dzwonek z listą powiadomień + systemowe dymki Windows dla nowych powiadomień. */
export function AlertsBell() {
  const [, navigate] = useLocation();
  const [open, setOpen] = useState(false);
  const [permission, setPermission] = useState<NotificationPermission | "unsupported">(
    notificationsSupported() ? Notification.permission : "unsupported"
  );
  const ref = useRef<HTMLDivElement>(null);
  const utils = trpc.useUtils();
  const alertsQuery = trpc.alerts.list.useQuery(undefined, {
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
  });
  const markAll = trpc.alerts.markAllRead.useMutation({
    onSuccess: () => utils.alerts.list.invalidate(),
  });
  const markOne = trpc.alerts.markRead.useMutation({
    onSuccess: () => utils.alerts.list.invalidate(),
  });
  const dismiss = trpc.alerts.dismiss.useMutation({
    onSuccess: () => utils.alerts.list.invalidate(),
  });
  const items = alertsQuery.data?.items ?? [];
  const unread = alertsQuery.data?.unread ?? 0;
  const urgent = items.some(a => !a.readAt && a.severity === "high");

  // Dymki Windows: tylko dla powiadomień, które pojawiły się od ostatniego sprawdzenia w tej przeglądarce.
  useEffect(() => {
    if (!alertsQuery.data) return;
    const maxId = items.reduce((m, a) => Math.max(m, a.id), 0);
    let last: number | null = null;
    try {
      const raw = localStorage.getItem(LAST_NOTIFIED);
      last = raw ? Number(raw) : null;
    } catch {
      /* brak pamięci */
    }
    if (last === null) {
      try {
        localStorage.setItem(LAST_NOTIFIED, String(maxId));
      } catch {
        /* */
      }
      return;
    }
    const fresh = items.filter(a => a.id > last! && !a.readAt).sort((a, b) => a.id - b.id);
    if (fresh.length && notificationsSupported() && Notification.permission === "granted") {
      const important = fresh.filter(a => a.severity !== "info");
      const shown = (important.length ? important : fresh).slice(0, 3);
      for (const a of shown) {
        const n = new Notification(a.title, { body: a.body, tag: `alert-${a.id}` });
        n.onclick = () => {
          window.focus();
          navigate(targetOf(a));
          n.close();
        };
      }
      const rest = fresh.length - shown.length;
      if (rest > 0)
        new Notification("Panel Zielona Esencja", {
          body: `I jeszcze ${rest} powiadomień – otwórz dzwonek w panelu.`,
          tag: "alert-rest",
        });
    }
    if (maxId > last) {
      try {
        localStorage.setItem(LAST_NOTIFIED, String(maxId));
      } catch {
        /* */
      }
    }
  }, [alertsQuery.data]);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  const enableDesktop = async () => {
    if (!notificationsSupported()) return;
    const result = await Notification.requestPermission();
    setPermission(result);
    if (result === "granted")
      new Notification("Powiadomienia włączone", {
        body: "Panel pokaże tu informacje o kończącym się towarze, zamówieniach i zmianach sprzedaży.",
      });
  };

  return (
    <div className="alerts-bell" ref={ref}>
      <button
        className="topbar-icon topbar-bell"
        onClick={() => setOpen(v => !v)}
        aria-label={`Powiadomienia: ${unread} nowych`}
        title="Powiadomienia"
        aria-expanded={open}
      >
        {unread > 0 ? <BellRing size={18} /> : <Bell size={18} />}
        {unread > 0 && (
          <span className={`topbar-badge ${urgent ? "late" : ""}`}>
            {unread > 99 ? "99+" : unread}
          </span>
        )}
      </button>
      {open && (
        <div className="alerts-panel" role="dialog" aria-label="Powiadomienia">
          <header>
            <strong>Powiadomienia</strong>
            <span className="alerts-actions">
              {unread > 0 && (
                <button
                  className="text-action"
                  onClick={() => markAll.mutate()}
                  title="Oznacz wszystkie jako przeczytane"
                >
                  <CheckCheck size={14} />
                  Przeczytane
                </button>
              )}
              {items.some(a => a.readAt) && (
                <button
                  className="text-action"
                  onClick={() => dismiss.mutate({ scope: "read" })}
                  title="Usuń z listy wszystkie przeczytane"
                >
                  <Trash2 size={13} />
                  Usuń przeczytane
                </button>
              )}
              {items.length > 0 && (
                <button
                  className="text-action danger"
                  onClick={() => dismiss.mutate({ scope: "all" })}
                  title="Wyczyść całą listę"
                >
                  <X size={13} />
                  Wyczyść
                </button>
              )}
            </span>
          </header>
          {permission !== "granted" && permission !== "unsupported" && (
            <div className="alerts-desktop">
              <span>
                {permission === "denied"
                  ? "Dymki Windows są zablokowane w przeglądarce. Odblokuj je w ustawieniach strony (ikona kłódki przy adresie)."
                  : "Chcesz dostawać dymki Windows, także gdy panel jest w tle?"}
              </span>
              {permission === "default" && (
                <button className="button primary small" onClick={enableDesktop}>
                  Włącz dymki
                </button>
              )}
            </div>
          )}
          {!items.length ? (
            <div className="alerts-empty">
              Brak powiadomień. Pojawią się po najbliższym pobraniu danych sprzedaży.
            </div>
          ) : (
            <ul>
              {items.map(a => {
                const Icon = ICONS[a.kind] ?? Info;
                return (
                  <li key={a.id} className="alert-row">
                    <button
                      className="alert-del"
                      onClick={e => {
                        e.stopPropagation();
                        dismiss.mutate({ id: a.id, scope: "one" });
                      }}
                      aria-label="Usuń powiadomienie"
                      title="Usuń"
                    >
                      <X size={13} />
                    </button>
                    <button
                      className={`alert-item ${a.readAt ? "" : "unread"} sev-${a.severity}`}
                      onClick={() => {
                        if (!a.readAt) markOne.mutate({ id: a.id });
                        setOpen(false);
                        navigate(targetOf(a));
                      }}
                    >
                      <span className="alert-icon">
                        <Icon size={15} />
                      </span>
                      <span className="alert-text">
                        <strong>{a.title}</strong>
                        <span>{a.body}</span>
                        <small>{a.createdAt ? relative(a.createdAt) : ""}</small>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
