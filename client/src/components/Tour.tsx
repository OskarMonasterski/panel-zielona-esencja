import { useCallback, useEffect, useLayoutEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useLocation } from "wouter";
import { X } from "lucide-react";
import { useRole, type Role } from "@/hooks/useRole";
import { useAuth } from "@/_core/hooks/useAuth";

/**
 * Przewodnik po panelu: przyciemnia ekran i po kolei podświetla konkretne przyciski z opisem, co robią.
 * Włącza się sam przy pierwszym uruchomieniu w danym dziale (albo na danym koncie); ponownie – Pomoc → Przewodnik.
 */
type Step = { sel?: string; path?: string; title: string; text: string };

const LABEL: Record<Role, string> = {
  biuro: "Biuro",
  magazyn: "Magazyn",
  produkcja: "Produkcja",
  zakupy: "Zakupy",
};

const START: Step[] = [
  {
    path: "/",
    title: "Witaj w panelu Zielonej Esencji",
    text: "Pokażę Ci w minutę, gdzie co jest. Strzałkami ← → albo przyciskami na dole. Możesz w każdej chwili przerwać – przewodnik wróci w menu Pomoc.",
  },
  {
    sel: ".role-switch, .topbar-account",
    title: "Twój dział",
    text: "Panel pokazuje tylko to, czym zajmuje się Twój dział – menu, widżety i zadania.",
  },
  {
    sel: ".today-strip",
    title: "Na dziś",
    text: "Najważniejsze miejsce: sprawy, które czekają na Ciebie. Czerwony pasek = pilne. Kliknij sprawę, a panel otworzy właściwe miejsce.",
  },
];

const MIDDLE: Step[] = [
  {
    sel: ".sc-widgets",
    path: "/",
    title: "Widżety",
    text: "Podgląd najważniejszych rzeczy Twojego działu. Nagłówek widżetu często prowadzi do pełnej listy.",
  },
  {
    sel: "[data-tour='dash-customize']",
    title: "Dostosuj pulpit",
    text: "Tu ustawiasz widżety po swojemu: dodaj, ukryj, przeciągnij w inne miejsce, zmień szerokość. Każdy dział ma swój układ.",
  },
  {
    sel: ".sc-actions",
    title: "Do zrobienia",
    text: "Lista zadań z boku – można ją zwinąć i rozwinąć. Tu są też Twoje własne przypomnienia.",
  },
];

const END: Step[] = [
  {
    sel: ".topbar-bell",
    path: "/",
    title: "Powiadomienia",
    text: "Dzwonek pokazuje nowe sprawy, np. zgłoszony brak towaru albo duże zmiany sprzedaży.",
  },
  {
    sel: "button[aria-label='Pomoc']",
    title: "Pomoc",
    text: "Instrukcja Twojego działu (do wydruku), ten przewodnik, „Co nowego” i „Zgłoś błąd lub pomysł” – gdy coś nie działa, pisz śmiało.",
  },
  {
    sel: "button[aria-label='Ustawienia panelu']",
    title: "Ustawienia",
    text: "Wygląd (jasny/ciemny, styl), chowanie paska, klimat świąteczny. Każdy ustawia dla siebie.",
  },
  {
    sel: ".topbar-avatar, button[aria-label^='Konto:']",
    title: "Ty",
    text: "Twoje imię zapisuje się przy tym, co robisz w panelu (np. spakowane kartony, MM). Tu je zmienisz albo się wylogujesz.",
  },
  {
    path: "/",
    title: "Gotowe!",
    text: "To wszystko na start. Szczegóły krok po kroku: Pomoc → Instrukcja. Przewodnik włączysz ponownie w tym samym menu.",
  },
];

const BY_ROLE: Record<Role, Step[]> = {
  biuro: [
    {
      sel: "[data-tour='nav-sprzedaz']",
      title: "Sprzedaż i plan",
      text: "Sprzedaż i zapasy z arkusza „Braki” (z zakładkami: do wysłania na Amazon (FBA), do zamówienia do magazynu (FBM)) oraz karty produktów.",
    },
    {
      sel: "[data-tour='nav-produkcja']",
      title: "Produkcja i zakupy",
      text: "Zamówienia do produkcji (szkic → wysłane na produkcję → wykonane) oraz surowce.",
    },
    {
      sel: "[data-tour='nav-magazyn']",
      title: "Magazyn",
      text: "Wysyłki na Amazon (etykiety, pakowanie, wyjazd) oraz terminy ważności i ich kontrole.",
    },
    {
      sel: "[data-tour='nav-klienci']",
      title: "Obsługa klienta",
      text: "Wiadomości od kupujących (Amazon, eBay, polskie platformy) i reklamacje. Widzi to tylko Biuro.",
    },
    {
      sel: ".view-tabs, main header",
      path: "/sprzedaz?decyzja=wyslac",
      title: "Sprzedaż i zapasy – zakładki",
      text: "Jedna strona, trzy widoki: wszystkie produkty, do wysłania na Amazon (FBA) i do zamówienia do magazynu (FBM) – liczby mówią, ile jest do zrobienia. Klik w produkt otwiera kartę.",
    },
  ],
  magazyn: [
    {
      sel: "[data-tour='nav-magazyn']",
      title: "Twoje menu: Magazyn",
      text: "Wysyłki na Amazon (FBA) – tu jest cała Twoja praca: etykiety, pakowanie, MM, notatki i wyjazd.",
    },
    {
      sel: "main header, main h1",
      path: "/wysylki",
      title: "Wysyłki na Amazon",
      text: "Otwórz wysyłkę na dziś: drukujesz etykiety FBA i DHL i zaznaczasz „wydrukowane” → Start i pakowanie (PILNE najpierw) → MM → „Wysyłka spakowana” → „Wysyłka wyjechała”. Uwagi wpisuj w „Notatki do wysyłki” na dole, a gdy czegoś brakuje – „brak towaru”. Na górze listy wysyłek potwierdzasz „Przyjęte” towar z produkcji.",
    },
  ],
  produkcja: [
    {
      sel: "[data-tour='nav-produkcja']",
      title: "Twoje menu: Produkcja",
      text: "Zamówienia do produkcji od biura i Surowce (tam wpisujesz stany w kg).",
    },
    {
      sel: "main header, main h1",
      path: "/zamowienia",
      title: "Zamówienia do produkcji",
      text: "Zamówienia wysłane przez biuro. Otwórz zamówienie → przy produkcie „Wpisz wykonanie”, a gdy towar jedzie do magazynu – etap „Wysłane na magazyn”. Brakuje surowca – „Zgłoś brak”. „Drukuj dla produkcji” daje listę na kartce.",
    },
    {
      sel: "main header, main h1",
      path: "/sprzedaz?tab=surowce",
      title: "Surowce",
      text: "Po sprawdzeniu wpisz stan surowca w kg – zakupy wiedzą wtedy, co zamówić.",
    },
  ],
  zakupy: [
    {
      sel: "[data-tour='nav-produkcja']",
      title: "Produkcja i zakupy",
      text: "Surowce i zakupy – Twoje główne miejsce. Zamówienia do produkcji podejrzysz w tym samym menu.",
    },
    {
      sel: "main header, main h1",
      path: "/sprzedaz?tab=surowce",
      title: "Surowce i zakupy",
      text: "Stan w kg, na ile wystarczy, dostępność (brak, w dostawie, problem) i notatki. Braki zgłoszone przez produkcję widać też na Pulpicie.",
    },
    {
      sel: "[data-tour='nav-sprzedaz']",
      path: "/",
      title: "Sprzedaż i magazyn",
      text: "Widzisz też sprzedaż, wysyłki i terminy – żeby zamówić surowiec na czas. Bez Obsługi klienta.",
    },
  ],
};

export const startTour = () => window.dispatchEvent(new Event("panel-tour"));

const seenKey = (who: string) => `tourSeen.${who}`;

export function TourHost() {
  const { role } = useRole();
  const { mode, user } = useAuth();
  const [location, navigate] = useLocation();
  const [i, setI] = useState<number | null>(null);
  const [rect, setRect] = useState<DOMRect | null>(null);
  const who = mode === "login" && user ? `u${user.id}` : role;
  const steps = [...START, ...(BY_ROLE[role] ?? []), ...MIDDLE, ...END];
  const step = i === null ? null : steps[i];

  const close = useCallback(() => {
    setI(null);
    try {
      localStorage.setItem(seenKey(who), "1");
    } catch {
      /* */
    }
  }, [who]);

  // Pierwsze uruchomienie: na Pulpicie, po załadowaniu.
  useEffect(() => {
    let seen = true;
    try {
      seen = localStorage.getItem(seenKey(who)) === "1" || sessionStorage.getItem("noTour") === "1";
    } catch {
      /* */
    }
    if (seen || location !== "/") return;
    const t = window.setTimeout(() => setI(0), 1500);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [who]);
  useEffect(() => {
    const h = () => setI(0);
    window.addEventListener("panel-tour", h);
    return () => window.removeEventListener("panel-tour", h);
  }, []);

  // Przejście na stronę kroku i odszukanie podświetlanego elementu.
  useEffect(() => {
    if (!step) return;
    const cur = `${location}${window.location.search}`;
    if (step.path && cur !== step.path) navigate(step.path);
    if (!step.sel) {
      setRect(null);
      return;
    }
    let n = 0;
    let el: Element | null = null;
    const find = () => {
      el = document.querySelector(step.sel!);
      if (el) {
        el.scrollIntoView({ block: "center", behavior: "instant" as ScrollBehavior });
        window.setTimeout(() => el && setRect(el.getBoundingClientRect()), 60);
      } else if (n++ < 25) t = window.setTimeout(find, 120);
      else setRect(null);
    };
    let t = window.setTimeout(find, step.path ? 350 : 30);
    const re = () => el && setRect(el.getBoundingClientRect());
    window.addEventListener("resize", re);
    window.addEventListener("scroll", re, true);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener("resize", re);
      window.removeEventListener("scroll", re, true);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [i]);

  useEffect(() => {
    if (i === null) return;
    const h = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
      if (e.key === "ArrowRight") setI(v => (v === null ? v : Math.min(v + 1, steps.length - 1)));
      if (e.key === "ArrowLeft") setI(v => (v === null ? v : Math.max(v - 1, 0)));
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [i, close, steps.length]);

  useLayoutEffect(() => {
    document.documentElement.classList.toggle("touring", i !== null);
  }, [i]);

  if (!step || i === null) return null;
  const last = i === steps.length - 1;
  const pad = 6;
  const hole = rect && rect.width > 0 ? rect : null;
  // Dymek pod elementem, a gdy brak miejsca – nad nim; bez elementu – na środku.
  const W = 360;
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  let style: React.CSSProperties = { left: (vw - W) / 2, top: vh / 2 - 110, width: W };
  if (hole) {
    const left = Math.min(Math.max(12, hole.left + hole.width / 2 - W / 2), vw - W - 12);
    const below = hole.bottom + 14;
    style =
      below + 200 < vh || hole.top < 220
        ? { left, top: Math.min(below, vh - 210), width: W }
        : { left, top: Math.max(12, hole.top - 14 - 190), width: W };
  }
  return createPortal(
    <div className="tour" role="dialog" aria-label="Przewodnik po panelu">
      {hole ? (
        <div
          className="tour-hole"
          style={{
            left: hole.left - pad,
            top: hole.top - pad,
            width: hole.width + pad * 2,
            height: Math.min(hole.height + pad * 2, vh - hole.top + pad),
          }}
        />
      ) : (
        <div className="tour-dim" />
      )}
      <div className="tour-card" style={style}>
        <button className="tour-x" onClick={close} aria-label="Zamknij przewodnik">
          <X size={15} />
        </button>
        <small className="tour-count">
          {i === 0 ? `Przewodnik · ${LABEL[role]}` : `${i + 1} / ${steps.length}`}
        </small>
        <h3>{step.title}</h3>
        <p>{step.text}</p>
        <div className="tour-dots" aria-hidden>
          {steps.map((_, k) => (
            <i key={k} className={k === i ? "on" : k < i ? "done" : ""} />
          ))}
        </div>
        <div className="tour-actions">
          {i > 0 ? (
            <button className="sc-chip" onClick={() => setI(i - 1)}>
              Wstecz
            </button>
          ) : (
            <button className="sc-chip" onClick={close}>
              Pomiń
            </button>
          )}
          <button
            className="button primary small"
            onClick={() => (last ? close() : setI(i + 1))}
            autoFocus
          >
            {last ? "Zaczynamy" : i === 0 ? "Pokaż" : "Dalej"}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
