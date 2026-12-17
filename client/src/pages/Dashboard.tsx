import { useRole } from "@/hooks/useRole";
import { usePanelName } from "@/pages/orders/shared";
import { useEffect, useMemo, useRef, useState } from "react";
import { Skeleton } from "@/components/Skeleton";
import { Link } from "wouter";
import { toast } from "sonner";
import { useAuth } from "@/_core/hooks/useAuth";
import { NoAccess } from "@/components/NoAccess";
import { trpc } from "@/lib/trpc";
import { HolidayGreeting } from "@/components/Holiday";
import { SalesTrendChart } from "@/components/SalesTrendChart";
import { CatBadge, Coverage, Delta, pct, CatPair, SalesDrawerByEan } from "@/pages/Sales";
import { ExtraWidget, TodoList } from "./DashboardWidgets";
import { canSeeArea, canSeeHref, type Area } from "@/lib/access";
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Check,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  GripVertical,
  Hourglass,
  LayoutGrid,
  Loader2,
  Minimize2,
  PackageSearch,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  TrendingUp,
  X,
} from "lucide-react";

const fmt = (n: number | null | undefined) => (n == null ? "—" : n.toLocaleString("pl-PL"));
const fmtDay = (day?: string | null) =>
  day
    ? new Date(`${day}T00:00:00`).toLocaleDateString("pl-PL", { day: "numeric", month: "long" })
    : "—";
const daysTxt = (d: number | null) => (d == null ? "—" : d === 1 ? "1 dzień" : `${d} dni`);

/* ---------- Katalog widżetów i kafelków (nowe elementy dopisujemy tutaj) ---------- */
type WidgetId =
  | "trend"
  | "risk"
  | "topA"
  | "toShip"
  | "toOrder"
  | "movers"
  | "claims"
  | "orders"
  | "deadlines"
  | "rawShortage"
  | "supply"
  | "warehouse"
  | "problems"
  | "blockedRem"
  | "myTodos"
  | "recent"
  | "zeroFba"
  | "months"
  | "expiry"
  | "expiryChecks"
  | "expiryNotes"
  | "messages"
  | "catA"
  | "catB"
  | "catC"
  | "catD";
const EXTRA_WIDGETS = [
  "orders",
  "deadlines",
  "rawShortage",
  "supply",
  "warehouse",
  "problems",
  "blockedRem",
  "recent",
  "zeroFba",
  "months",
  "expiry",
  "expiryChecks",
  "expiryNotes",
  "messages",
];
const WIDGETS: Record<WidgetId, { title: string; desc: string; wide: boolean }> = {
  trend: { title: "Trend sprzedaży", desc: "Kategoria A łącznie albo wybrany produkt", wide: true },
  risk: {
    title: "Ryzyko braków – kat. A",
    desc: "Produkty A z kończącym się zapasem",
    wide: false,
  },
  topA: {
    title: "Najlepiej sprzedające się – kategoria A",
    desc: "Sprzedaż, zmiana, udział w sprzedaży i zapas",
    wide: true,
  },
  toShip: {
    title: "Do wysłania na Amazon (FBA)",
    desc: "Co i ile dosłać do Amazona (FBA)",
    wide: false,
  },
  toOrder: {
    title: "Do zamówienia do magazynu (FBM)",
    desc: "Co i ile domówić do magazynu",
    wide: false,
  },
  movers: {
    title: "Największe zmiany sprzedaży",
    desc: "Wzrosty i spadki vs wczoraj / tydzień",
    wide: false,
  },
  claims: { title: "Reklamacje", desc: "Statusy i sprawy po terminie", wide: false },
  orders: {
    title: "Zamówienia w toku",
    desc: "Postęp: gotowe, możliwe z surowca, brak",
    wide: true,
  },
  deadlines: { title: "Terminy produkcji", desc: "Po terminie, na dziś i na jutro", wide: false },
  rawShortage: {
    title: "Brakujący surowiec",
    desc: "Ile kg brakuje na otwarte zamówienia (dla zakupów)",
    wide: false,
  },
  supply: { title: "Uwagi zakupów", desc: "Brak towaru, w dostawie, problem", wide: false },
  warehouse: {
    title: "Magazyn: MM i listy",
    desc: "MM do zrobienia i zamówienia bez listów przewozowych",
    wide: false,
  },
  problems: {
    title: "Braki zgłoszone przez produkcję",
    desc: "Pozycje, przy których biuro musi zdecydować",
    wide: false,
  },
  blockedRem: {
    title: "Wstrzymane i przypomnienia",
    desc: "„Nie zamawiamy” i przypomnienia na 7 dni",
    wide: false,
  },
  myTodos: {
    title: "Moje zadania",
    desc: "Prywatna lista – przypisana do Twojego imienia",
    wide: false,
  },
  recent: {
    title: "Ostatnie zmiany",
    desc: "Kto co zmienił w produktach i zamówieniach",
    wide: false,
  },
  zeroFba: {
    title: "Zero na FBA",
    desc: "Sprzedające się produkty bez stanu na Amazonie",
    wide: false,
  },
  months: {
    title: "Porównanie miesięcy",
    desc: "Sprzedaż miesięczna FBA/FBM i zmiana m/m",
    wide: true,
  },
  expiry: { title: "Terminy ważności", desc: "Po terminie i kończące się w 30 dni", wide: false },
  expiryChecks: {
    title: "Kontrola terminów",
    desc: "Kontrola w toku albo ostatnia zakończona",
    wide: false,
  },
  expiryNotes: {
    title: "Terminy z uwagami",
    desc: "Partie z uwagą (promocja, RW…) od najkrótszego terminu",
    wide: false,
  },
  catA: {
    title: "Kategoria A – przegląd",
    desc: "Produkty kat. A: sprzedaż, zapas, co wysłać/zamówić",
    wide: true,
  },
  catB: {
    title: "Kategoria B – przegląd",
    desc: "Produkty kat. B: sprzedaż, zapas, co wysłać/zamówić",
    wide: true,
  },
  catC: {
    title: "Kategoria C – przegląd",
    desc: "Produkty kat. C: sprzedaż, zapas, co wysłać/zamówić",
    wide: true,
  },
  catD: {
    title: "Kategoria D – przegląd",
    desc: "Produkty kat. D: sprzedaż, zapas, co wysłać/zamówić",
    wide: true,
  },
  messages: {
    title: "Wiadomości od kupujących",
    desc: "Nowe rozmowy z Amazona i eBaya, odpowiedzi do wysłania",
    wide: false,
  },
};
type KpiId = "total" | "fba" | "fbm" | "catA" | "toShip" | "toOrder" | "claims";
const KPIS: Record<KpiId, string> = {
  total: "Sprzedaż 30 dni",
  fba: "Sprzedaż FBA",
  fbm: "Sprzedaż FBM",
  catA: "Kategoria A",
  toShip: "Wysłać na FBA",
  toOrder: "Zamówić do magazynu",
  claims: "Reklamacje",
};

type WidgetCfg = {
  id: string;
  visible: boolean;
  wide: boolean;
  cols?: number;
  h?: number | null;
  config?: Record<string, string>;
};
type Layout = {
  widgets: WidgetCfg[];
  kpis: string[];
  actions: { open: boolean; sales: boolean; claims: boolean; todos: boolean };
  scale?: number;
};
/** Szerokość widżetu w kolumnach siatki 12 (3 = ¼, 4 = ⅓, 6 = ½, 8 = ⅔, 12 = cała szerokość). */
const colsOf = (w: WidgetCfg) => w.cols ?? (w.wide ? 8 : 4);
const WIDTHS: Array<[number, string]> = [
  [3, "¼"],
  [4, "⅓"],
  [6, "½"],
  [8, "⅔"],
  [12, "1"],
];
const SCALES = [85, 100, 115, 130];
const GAP = 14;
const DEFAULT_LAYOUT: Layout = {
  widgets: [
    { id: "trend", visible: true, wide: true },
    { id: "risk", visible: true, wide: false },
    { id: "topA", visible: true, wide: true },
    { id: "toShip", visible: true, wide: false },
    { id: "orders", visible: true, wide: true },
    { id: "toOrder", visible: true, wide: false },
    { id: "problems", visible: true, wide: false },
    { id: "warehouse", visible: true, wide: false },
    { id: "movers", visible: false, wide: false },
    { id: "claims", visible: false, wide: false },
    ...[
      "deadlines",
      "rawShortage",
      "supply",
      "blockedRem",
      "myTodos",
      "recent",
      "zeroFba",
      "months",
      "expiry",
      "expiryChecks",
      "expiryNotes",
      "messages",
      "catA",
      "catB",
      "catC",
      "catD",
    ].map(id => ({ id, visible: false, wide: id === "months" || id.startsWith("cat") })),
  ],
  kpis: ["total", "fba", "fbm", "catA", "toShip", "toOrder"],
  actions: { open: true, sales: true, claims: false, todos: true },
};
/** Nowe widżety, które mają się pokazać od razu także w zapisanych układach. */
const SHOW_WHEN_NEW: string[] = [];
/** Uzupełnia zapisany układ o widżety dodane w nowszych wersjach (pojawiają się ukryte, do włączenia). */
function normalizeLayout(saved: Layout | null | undefined): Layout {
  if (!saved) return DEFAULT_LAYOUT;
  const known = new Set(saved.widgets.map(w => w.id));
  const widgets = [
    ...saved.widgets.filter(w => w.id in WIDGETS),
    ...DEFAULT_LAYOUT.widgets
      .filter(w => !known.has(w.id))
      .map(w => ({ ...w, visible: SHOW_WHEN_NEW.includes(w.id) })),
  ];
  return {
    widgets,
    kpis: saved.kpis.filter(k => k in KPIS),
    actions: { ...DEFAULT_LAYOUT.actions, ...saved.actions },
    scale: saved.scale,
  };
}

const DELTA_HELP =
  "Zmiana = sprzedaż z ostatnich 30 dni (dziś) minus sprzedaż z 30 dni liczona tydzień temu. ▲ rośnie, ▼ spada.";
function DeltaInline({
  value,
  label = "vs tydzień temu",
}: {
  value: number | null | undefined;
  label?: string;
}) {
  if (value == null) return <em className="kpi-delta none">brak porównania</em>;
  return (
    <em title={DELTA_HELP} className={`kpi-delta ${value > 0 ? "up" : value < 0 ? "down" : ""}`}>
      {value > 0 ? "▲" : value < 0 ? "▼" : "•"} {fmt(Math.abs(value))} {label}
    </em>
  );
}

/* ---------- Wybór produktu do trendu ---------- */
function ProductPicker({
  value,
  onChange,
}: {
  value: string | undefined;
  onChange: (ean: string) => void;
}) {
  const productsQuery = trpc.sales.products.useQuery(undefined, { staleTime: 60_000 });
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const products = productsQuery.data?.products ?? [];
  const current = products.find(p => p.ean === value);
  const hits = useMemo(() => {
    const t = q.trim().toLocaleLowerCase("pl-PL");
    return (
      t
        ? products.filter(p => `${p.namePl} ${p.ean}`.toLocaleLowerCase("pl-PL").includes(t))
        : products
    ).slice(0, 8);
  }, [q, products]);
  return (
    <div className="product-picker" onBlur={() => window.setTimeout(() => setOpen(false), 150)}>
      <Search size={14} />
      <input
        value={open ? q : (current?.namePl ?? "")}
        onFocus={() => {
          setQ("");
          setOpen(true);
        }}
        onChange={e => {
          setQ(e.target.value);
          setOpen(true);
        }}
        placeholder="Wybierz produkt (nazwa lub EAN)…"
        aria-label="Produkt"
      />
      {open && (
        <div className="product-picker-menu">
          {hits.map(p => (
            <button
              key={p.ean}
              type="button"
              onMouseDown={e => e.preventDefault()}
              onClick={() => {
                onChange(p.ean);
                setOpen(false);
              }}
            >
              <span>
                <CatBadge cat={p.catFba} />
                <CatBadge cat={p.catFbm} />
              </span>
              <span className="pp-name">
                {p.namePl}
                <small>{p.ean}</small>
              </span>
              <b>{fmt(p.salesTotal30)}</b>
            </button>
          ))}
          {!hits.length && <div className="pp-empty">Brak produktów</div>}
        </div>
      )}
    </div>
  );
}

function TrendWidget({
  config,
  onConfig,
  catATrend,
  daysCount,
  firstDay,
}: {
  config?: Record<string, string>;
  onConfig: (c: Record<string, string>) => void;
  catATrend: Array<{ day: string; fba: number; fbm: number }>;
  daysCount: number;
  firstDay: string | null;
}) {
  const mode = config?.mode === "product" ? "product" : "catA";
  const ean = config?.ean;
  const [range, setRange] = useState<7 | 30 | 90>(
    Number(config?.range) === 7 ? 7 : Number(config?.range) === 90 ? 90 : 30
  );
  const historyQuery = trpc.sales.productHistory.useQuery(
    { ean: ean ?? "" },
    { enabled: mode === "product" && !!ean }
  );
  const productsQuery = trpc.sales.products.useQuery(undefined, {
    enabled: mode === "product",
    staleTime: 60_000,
  });
  const product = productsQuery.data?.products.find(p => p.ean === ean);
  const data = (
    mode === "product"
      ? (historyQuery.data ?? []).map(r => ({ day: r.day, fba: r.salesFba30, fbm: r.salesFbm30 }))
      : catATrend
  ).slice(-range);
  return (
    <>
      <div className="trend-controls">
        <div className="seg small" role="group" aria-label="Zakres danych">
          <button
            className={mode === "catA" ? "on" : ""}
            onClick={() => onConfig({ ...config, mode: "catA" })}
          >
            Kategoria A
          </button>
          <button
            className={mode === "product" ? "on" : ""}
            onClick={() => onConfig({ ...config, mode: "product" })}
          >
            Produkt
          </button>
        </div>
        {mode === "product" && (
          <ProductPicker
            value={ean}
            onChange={e => onConfig({ ...config, mode: "product", ean: e })}
          />
        )}
        <div className="seg small" role="group" aria-label="Okres">
          {([7, 30, 90] as const).map(r => (
            <button
              key={r}
              className={range === r ? "on" : ""}
              onClick={() => {
                setRange(r);
                onConfig({ ...config, range: String(r) });
              }}
            >
              {r} dni
            </button>
          ))}
        </div>
      </div>
      {mode === "product" && product && (
        <div className="trend-product-stats">
          <span>
            30 dni: <b>{fmt(product.salesTotal30)}</b> szt.
          </span>
          <span>
            FBA <b>{fmt(product.salesFba30)}</b> · FBM <b>{fmt(product.salesFbm30)}</b>
          </span>
          <span>
            dziennie{" "}
            <b>
              {(product.dailyFba + product.dailyFbm).toLocaleString("pl-PL", {
                maximumFractionDigits: 1,
              })}
            </b>
          </span>
          <span>
            zmiana od tygodnia <Delta value={product.delta7} pct={product.delta7Pct} />
          </span>
          <Link href={`/sprzedaz?q=${encodeURIComponent(product.ean)}`} className="sc-widget-link">
            Karta produktu <ArrowRight size={12} />
          </Link>
        </div>
      )}
      <p className="sc-muted small widget-sub">
        {mode === "catA"
          ? "Suma sprzedaży z ostatnich 30 dni (szt.), liczona każdego dnia · FBA: produkty z kat. FBA „A”, FBM: z kat. FBM „A”."
          : "Sprzedaż produktu z ostatnich 30 dni (szt.), liczona każdego dnia."}
      </p>
      {mode === "product" && !ean ? (
        <div className="sc-empty">Wybierz produkt powyżej, żeby zobaczyć jego trend.</div>
      ) : mode === "product" && historyQuery.isLoading ? (
        <Skeleton />
      ) : (
        <SalesTrendChart data={data} height={230} />
      )}
      {daysCount < 14 && (
        <p className="trend-note">
          Historia dzienna zaczyna się {fmtDay(firstDay)} (
          {daysCount === 1 ? "1 dzień" : `${daysCount} dni`}). Trend wydłuża się z każdym dniem; do
          oceny sezonowości potrzebne będą dane miesięczne z dłuższego okresu.
        </p>
      )}
    </>
  );
}

/* ---------- Kafelek widżetu: sam liczy swoją wysokość (bez dziur między widżetami), w trybie „Dostosuj” – uchwyt do zmiany rozmiaru ---------- */
function WidgetTile({
  cfg,
  span,
  editing,
  scale,
  gridRef,
  onResize,
  onDragStart,
  onDrop,
  header,
  children,
}: {
  cfg: WidgetCfg;
  span: number;
  editing: boolean;
  scale: number;
  gridRef: React.RefObject<HTMLDivElement | null>;
  onResize: (cols: number, h: number | null) => void;
  onDragStart: () => void;
  onDrop: () => void;
  header: React.ReactNode;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLElement>(null);
  const [rows, setRows] = useState(20);
  const [live, setLive] = useState<{ cols: number; h: number } | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => setRows(Math.ceil((el.getBoundingClientRect().height + GAP) / 2));
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const cols = live?.cols ?? span;
  const h = live ? live.h : (cfg.h ?? null);
  const startResize = (e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const grid = gridRef.current,
      el = ref.current;
    if (!grid || !el) return;
    const colW = (grid.clientWidth - 11 * GAP) / 12;
    const r = el.getBoundingClientRect();
    const sx = e.clientX,
      sy = e.clientY;
    let cur = { cols: span, h: Math.round(r.height / (scale / 100)) };
    const move = (ev: PointerEvent) => {
      const w = r.width + ev.clientX - sx;
      cur = {
        cols: Math.max(3, Math.min(12, Math.round((w + GAP) / (colW + GAP)))),
        h: Math.max(140, Math.round((r.height + ev.clientY - sy) / (scale / 100) / 10) * 10),
      };
      setLive(cur);
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      setLive(null);
      onResize(cur.cols, cur.h);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };
  return (
    <section
      ref={ref}
      className={`sc-widget ${editing ? "editable" : ""} ${h ? "fixed-h" : ""} ${live ? "resizing" : ""}`}
      style={
        {
          gridColumn: `span ${cols}`,
          gridRowEnd: `span ${rows}`,
          height: h ? (h * scale) / 100 : undefined,
          zoom: scale !== 100 ? scale / 100 : undefined,
        } as React.CSSProperties
      }
      draggable={editing && !live}
      onDragStart={onDragStart}
      onDragOver={e => {
        if (editing) e.preventDefault();
      }}
      onDrop={onDrop}
    >
      {header}
      <div className="sc-widget-body">{children}</div>
      {editing && (
        <button
          className="widget-resize"
          onPointerDown={startResize}
          onDoubleClick={() => onResize(span, null)}
          title="Przeciągnij, żeby zmienić szerokość i wysokość. Dwuklik – wysokość automatyczna."
          aria-label="Zmień rozmiar widżetu"
        />
      )}
      {live && (
        <span className="widget-size-hint">
          {WIDTHS.find(x => x[0] === live.cols)?.[1] ?? `${live.cols}/12`} szerokości · {live.h} px
        </span>
      )}
    </section>
  );
}

type ActionItem = { title: string; count: number; note: string; level: string; href: string };

/* ---------- Widżet „Kategoria X – przegląd” ---------- */
function CategoryWidget({
  cat,
  basis,
  onBasis,
  onOpen,
}: {
  cat: string;
  basis: "any" | "fba" | "fbm";
  onBasis: (b: "any" | "fba" | "fbm") => void;
  onOpen: (ean: string) => void;
}) {
  const q = trpc.sales.products.useQuery(undefined, { staleTime: 60_000 });
  const all = q.data?.products ?? [];
  const list = all.filter(p =>
    basis === "fba"
      ? p.catFba === cat
      : basis === "fbm"
        ? p.catFbm === cat
        : p.catFba === cat || p.catFbm === cat
  );
  if (q.isLoading) return <Skeleton />;
  const sum = (f: (p: (typeof list)[number]) => number) => list.reduce((s, p) => s + f(p), 0);
  const toShip = list.filter(p => p.fbaDecision === "Wysłać").length;
  const toOrder = list.filter(p => p.fbmDecision === "Zamówić").length;
  const sales = sum(p =>
    basis === "fba" ? p.salesFba30 : basis === "fbm" ? p.salesFbm30 : p.salesTotal30
  );
  const top = [...list].sort((a, b) => b.salesTotal30 - a.salesTotal30).slice(0, 8);
  return (
    <>
      <div className="catw-head">
        <div className="seg small" role="group" aria-label="Kategoria według">
          {(["any", "fba", "fbm"] as const).map(b => (
            <button
              key={b}
              className={basis === b ? "on" : ""}
              aria-pressed={basis === b}
              onClick={() => onBasis(b)}
            >
              {b === "any" ? "FBA i FBM" : b.toUpperCase()}
            </button>
          ))}
        </div>
        <div className="catw-stats">
          <span>
            <b>{list.length}</b> produktów
          </span>
          <span>
            <b>{fmt(sales)}</b> szt. / 30 dni
          </span>
          <Link href={`/sprzedaz?kat=${cat}&decyzja=wyslac`} className={toShip ? "warn" : ""}>
            <b>{toShip}</b> wysłać na FBA
          </Link>
          <Link href={`/sprzedaz?kat=${cat}&decyzja=zamowic`} className={toOrder ? "warn" : ""}>
            <b>{toOrder}</b> zamówić
          </Link>
        </div>
      </div>
      {!top.length ? (
        <div className="sc-empty">Brak produktów w kategorii {cat}</div>
      ) : (
        <div className="table-scroll">
          <table className="sc-table">
            <thead>
              <tr>
                <th>Produkt</th>
                <th className="num">
                  Sprzedaż<small className="th-sub">30 dni</small>
                </th>
                <th className="num">
                  Zmiana<small className="th-sub">od tygodnia</small>
                </th>
                <th className="num">
                  Zapas FBA<small className="th-sub">na ile dni</small>
                </th>
                <th className="num">
                  Magazyn<small className="th-sub">na ile dni</small>
                </th>
              </tr>
            </thead>
            <tbody>
              {top.map(p => (
                <tr
                  key={p.ean}
                  className="clickable"
                  onClick={() => onOpen(p.ean)}
                  title="Kliknij, aby otworzyć kartę produktu"
                >
                  <td>
                    <b className="prod-name">{p.namePl}</b>
                  </td>
                  <td className="num strong">
                    {fmt(
                      basis === "fba"
                        ? p.salesFba30
                        : basis === "fbm"
                          ? p.salesFbm30
                          : p.salesTotal30
                    )}
                  </td>
                  <td className="num">
                    <Delta value={p.delta7} />
                  </td>
                  <td className="num">
                    <Coverage days={p.coverageFbaWithInbound} warn={p.fbaDecision === "Wysłać"} />
                  </td>
                  <td className="num">
                    <Coverage days={p.coverageFbm} warn={p.fbmDecision === "Zamówić"} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {list.length > top.length && (
            <Link href={`/sprzedaz?kat=${cat}`} className="sc-widget-link catw-more">
              Wszystkie produkty kat. {cat} ({list.length}) →
            </Link>
          )}
        </div>
      )}
    </>
  );
}

/** Do którego działu należy widżet (kto go widzi – patrz lib/access.ts). */
const WIDGET_AREA: Partial<Record<WidgetId, Area>> = {
  trend: "sprzedaz",
  risk: "sprzedaz",
  topA: "sprzedaz",
  toShip: "sprzedaz",
  toOrder: "sprzedaz",
  movers: "sprzedaz",
  zeroFba: "sprzedaz",
  months: "sprzedaz",
  blockedRem: "sprzedaz",
  catA: "sprzedaz",
  catB: "sprzedaz",
  catC: "sprzedaz",
  catD: "sprzedaz",
  claims: "klienci",
  messages: "klienci",
  orders: "produkcja",
  deadlines: "produkcja",
  problems: "produkcja",
  rawShortage: "surowce",
  supply: "surowce",
  warehouse: "magazyn",
  expiry: "terminy",
  expiryChecks: "terminy",
  expiryNotes: "terminy",
  recent: "sprzedaz",
};

/* ---------- Pulpit ---------- */
export default function Dashboard() {
  const { loading, isAuthenticated } = useAuth();
  const [panelName] = usePanelName();
  const { role: dashRole } = useRole();
  // Widżety z danymi klientów (reklamacje, wiadomości) – tylko Biuro.
  // Każdy dział widzi tylko widżety, kafelki i zadania ze swojej części panelu (lib/access.ts).
  const widgetOk = (id: string) => canSeeArea(dashRole, WIDGET_AREA[id as WidgetId] ?? "wspolne");
  const kpiOk = (id: KpiId) => canSeeArea(dashRole, id === "claims" ? "klienci" : "sprzedaz");
  const salesOk = canSeeArea(dashRole, "sprzedaz");
  // Magazyn i Produkcja: na start pokazujemy wszystkie widżety ich działu (potem każdy ustawia po swojemu).
  const limited = !salesOk;
  const utils = trpc.useUtils();
  const salesQuery = trpc.sales.summary.useQuery(undefined, {
    enabled: isAuthenticated,
    refetchInterval: 5 * 60_000,
    refetchOnWindowFocus: true,
  });
  const claimsQuery = trpc.dashboard.summary.useQuery(undefined, {
    enabled: isAuthenticated,
    refetchInterval: 60_000,
  });
  const statusQuery = trpc.sales.status.useQuery(undefined, { enabled: isAuthenticated });
  const extraQuery = trpc.dashboardExtra.get.useQuery(undefined, {
    enabled: isAuthenticated,
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
  });
  const layoutQuery = trpc.layout.get.useQuery({ role: dashRole }, { enabled: isAuthenticated });
  const saveLayout = trpc.layout.save.useMutation();
  const resetLayout = trpc.layout.reset.useMutation({
    onSuccess: () => utils.layout.get.invalidate(),
  });
  const sync = trpc.sales.sync.useMutation({
    onSuccess: r => {
      toast.success(
        `Pobrano dane z arkusza (stan na ${fmtDay(r.latestDay)})${r.newAlerts ? ` · nowe powiadomienia: ${r.newAlerts}` : ""}`
      );
      utils.sales.invalidate();
      utils.alerts.invalidate();
    },
    onError: e => toast.error(e.message),
  });
  const [layout, setLayout] = useState<Layout>(DEFAULT_LAYOUT);
  const [editing, setEditing] = useState(false);
  const [drawerEan, setDrawerEan] = useState<string | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const dragId = useRef<string | null>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const [gridW, setGridW] = useState(1200);
  useEffect(() => {
    const el = gridRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setGridW(el.clientWidth));
    ro.observe(el);
    setGridW(el.clientWidth);
    return () => ro.disconnect();
  });
  useEffect(() => {
    if (!layoutQuery.isFetched) return;
    let l = normalizeLayout(layoutQuery.data as Layout | null);
    // Pierwszy raz w dziale z węższym widokiem (Magazyn, Produkcja): na start wszystkie widżety tego działu.
    if (!layoutQuery.data && limited)
      l = { ...l, widgets: l.widgets.map(w => ({ ...w, visible: widgetOk(w.id) })) };
    // Jednorazowo (02.12): krótszy pulpit – 8 najważniejszych widżetów; resztę można włączyć w „Dostosuj pulpit”.
    try {
      if (!limited && localStorage.getItem("dashLayoutV2") !== "1") {
        const vis = new Set(DEFAULT_LAYOUT.widgets.filter(w => w.visible).map(w => w.id));
        l = {
          ...l,
          widgets: DEFAULT_LAYOUT.widgets.map(d => ({
            ...d,
            config: l.widgets.find(w => w.id === d.id)?.config,
          })),
        };
        if (layoutQuery.data) saveLayout.mutate(l);
        localStorage.setItem("dashLayoutV2", "1");
        void vis;
      }
    } catch {
      /* */
    }
    setLayout(l);
  }, [layoutQuery.data, layoutQuery.isFetched, dashRole]);
  const update = (next: Layout) => {
    setLayout(next);
    saveLayout.mutate(next);
  };

  const s = salesQuery.data;
  const scale = layout.scale ?? 100;
  const k = s?.kpis;
  const c = claimsQuery.data;

  if (loading)
    return (
      <div className="loading-screen">
        <Loader2 className="spin" size={28} />
        Ładowanie pulpitu…
      </div>
    );
  if (!isAuthenticated) return <NoAccess />;

  const hasSales = !!s?.latestDay;
  const move = (id: string, dir: -1 | 1) => {
    const w = [...layout.widgets];
    const i = w.findIndex(x => x.id === id);
    const j = i + dir;
    if (j < 0 || j >= w.length) return;
    [w[i], w[j]] = [w[j], w[i]];
    update({ ...layout, widgets: w });
  };
  const patch = (id: string, p: Partial<Layout["widgets"][number]>) =>
    update({ ...layout, widgets: layout.widgets.map(w => (w.id === id ? { ...w, ...p } : w)) });
  const drop = (targetId: string) => {
    const from = dragId.current;
    dragId.current = null;
    if (!from || from === targetId) return;
    const w = layout.widgets.filter(x => x.id !== from);
    const moved = layout.widgets.find(x => x.id === from)!;
    w.splice(
      w.findIndex(x => x.id === targetId),
      0,
      moved
    );
    update({ ...layout, widgets: w });
  };
  const toggleKpi = (id: KpiId) =>
    update({
      ...layout,
      kpis: layout.kpis.includes(id)
        ? layout.kpis.filter(x => x !== id)
        : (Object.keys(KPIS) as KpiId[]).filter(x => layout.kpis.includes(x) || x === id),
    });

  const actionGroups = [
    layout.actions.sales && {
      title: "Sprzedaż",
      items: k
        ? [
            {
              title: "Wysłać na FBA",
              count: k.toShipFba,
              note: `produktów · w tym ${k.toShipFbaCatA} z kat. A`,
              level: k.toShipFbaCatA ? "high" : k.toShipFba ? "medium" : "",
              href: "/sprzedaz?decyzja=wyslac",
            },
            {
              title: "Zamówić do magazynu (FBM)",
              count: k.toOrderFbm,
              note: `produktów · w tym ${k.toOrderFbmCatA} z kat. A`,
              level: k.toOrderFbmCatA ? "high" : k.toOrderFbm ? "medium" : "",
              href: "/sprzedaz?decyzja=zamowic",
            },
          ]
        : [],
    },
    layout.actions.claims && {
      title: "Reklamacje",
      items: c
        ? [
            {
              title: "Nowe reklamacje",
              count: c.kpis.newClaims,
              note: "do obsłużenia",
              level: c.kpis.newClaims ? "medium" : "",
              href: "/reklamacje",
            },
            {
              title: "Reklamacje po terminie",
              count: c.kpis.lateClaims,
              note: "otwarte dłużej niż 7 dni",
              level: c.kpis.lateClaims ? "high" : "",
              href: "/reklamacje",
            },
          ]
        : [],
    },
  ]
    .filter(Boolean)
    .map(g => ({
      ...(g as { title: string; items: ActionItem[] }),
      items: (g as { items: ActionItem[] }).items.filter(a => canSeeHref(dashRole, a.href)),
    }))
    .filter(g => g.items.length) as Array<{ title: string; items: ActionItem[] }>;
  const actionCount = actionGroups.flatMap(g => g.items).filter(i => i.count > 0).length;
  const x = extraQuery.data;
  const auto: ActionItem[] = x
    ? [
        (() => {
          const zak = (() => {
            try {
              return localStorage.getItem("panelRole") === "zakupy";
            } catch {
              return false;
            }
          })();
          return zak
            ? {
                title: "Brak surowca zgłoszony przez produkcję",
                count: x.problems.length,
                note: "surowców – sprawdź i ustaw dostępność",
                level: x.problems.length ? "high" : "",
                href: "/sprzedaz?tab=surowce&filtr=produkcja",
              }
            : {
                title: "Braki zgłoszone przez produkcję",
                count: x.problems.length,
                note: "pozycji – zdecyduj, co dalej",
                level: x.problems.length ? "high" : "",
                href: "/zamowienia",
              };
        })(),
        {
          title: "Przypomnienia o produktach",
          count: x.reminders.filter(r => r.overdue).length,
          note: "na dziś lub zaległe",
          level: x.reminders.some(r => r.overdue) ? "medium" : "",
          href: "/produkty",
        },
        {
          title: "Nowe wiadomości od kupujących",
          count: x.messages.counts.nowa,
          note: "rozmów – odpowiedz",
          level: "medium",
          href: "/wiadomosci",
        },
        {
          title: "Odpowiedzi do wysłania",
          count: x.messages.counts.doWyslania,
          note: "gotowych – wyślij i oznacz",
          level: "medium",
          href: "/wiadomosci?status=w_toku",
        },
        {
          title: "Zero na FBA – a się sprzedaje",
          count: x.zeroFba.length,
          note: "produktów bez stanu na Amazonie",
          level: "high",
          href: "/sprzedaz?decyzja=wyslac",
        },
        {
          title: "Produkcja – termin dziś lub minął",
          count: x.deadlines.filter(d => d.when !== "jutro").length,
          note: "pozycji zamówień",
          level: "high",
          href: "/zamowienia",
        },
        {
          title: "Produkcja – termin jutro",
          count: x.deadlines.filter(d => d.when === "jutro").length,
          note: "pozycji zamówień",
          level: "medium",
          href: "/zamowienia",
        },
        {
          title: "Wysyłki – produkty do spakowania / MM",
          count: x.mmPending.length,
          note: "pozycji w otwartych wysyłkach",
          level: "medium",
          href: "/wysylki",
        },
        {
          title: "Zamówienia bez listów przewozowych",
          count: x.noWaybills.length,
          note: "wysłanych zamówień",
          level: "low",
          href: "/zamowienia",
        },
        {
          title: "Problemy z dostawą surowca",
          count: x.supplyIssues.length,
          note: "surowców",
          level: "medium",
          href: "/sprzedaz?tab=surowce",
        },
        {
          title: "Towar po terminie ważności",
          count: x.expiry.summary.exp.batches,
          note: "partii – do decyzji",
          level: "high",
          href: "/terminy?status=exp",
        },
        {
          title: "Termin ważności w 7 dni",
          count: x.expiry.summary.d7.batches,
          note: "partii",
          level: "medium",
          href: "/terminy?status=d7",
        },
        {
          title: x.expiry.checks.open
            ? "Kontrola terminów w toku"
            : `Kontrola terminów za ${new Date(`${x.expiry.checks.month}-01T00:00:00`).toLocaleDateString("pl-PL", { month: "long" })}`,
          count: x.expiry.checks.open
            ? x.expiry.checks.open.total - x.expiry.checks.open.checked
            : x.expiry.checks.reminder
              ? 1
              : 0,
          note: x.expiry.checks.open
            ? `do sprawdzenia z ${x.expiry.checks.open.total}`
            : "kontrola do zrobienia",
          level: x.expiry.checks.reminder ? "medium" : "",
          href: x.expiry.checks.open
            ? `/terminy/kontrola/${x.expiry.checks.open.id}`
            : "/terminy?tab=kontrole",
        },
      ].filter(a => a.count > 0 && canSeeHref(dashRole, a.href))
    : [];
  // „Na dziś” – wszystko, co czeka na działanie, w jednym pasku na górze (najpierw pilne).
  const today = [...actionGroups.flatMap(g => g.items), ...auto]
    .filter(a => a.count > 0)
    .sort(
      (a, b) =>
        (b.level === "high" ? 2 : b.level === "medium" ? 1 : 0) -
        (a.level === "high" ? 2 : a.level === "medium" ? 1 : 0)
    );
  const hello = (() => {
    const h = new Date().getHours();
    return h < 5 ? "Dobry wieczór" : h < 18 ? "Dzień dobry" : "Dobry wieczór";
  })();
  const firstName = (panelName || "").split(/\s+/)[0];

  const kpiTile = (id: KpiId) => {
    switch (id) {
      case "total":
        return (
          <Link key={id} href="/sprzedaz" className="sc-kpi">
            <span>Sprzedaż razem</span>
            <small>ostatnie 30 dni, szt.</small>
            <strong>{k ? fmt(k.salesTotal30) : "—"}</strong>
            <DeltaInline value={k?.delta7Total} />
          </Link>
        );
      case "fba":
        return (
          <Link key={id} href="/sprzedaz" className="sc-kpi">
            <span>Sprzedaż FBA</span>
            <small>ostatnie 30 dni, szt.</small>
            <strong>{k ? fmt(k.salesFba30) : "—"}</strong>
            <DeltaInline value={k?.delta7Fba} />
          </Link>
        );
      case "fbm":
        return (
          <Link key={id} href="/sprzedaz" className="sc-kpi">
            <span>Sprzedaż FBM</span>
            <small>ostatnie 30 dni, szt.</small>
            <strong>{k ? fmt(k.salesFbm30) : "—"}</strong>
            <DeltaInline value={k?.delta7Fbm} />
          </Link>
        );
      case "catA":
        return (
          <Link key={id} href="/sprzedaz?kat=A" className="sc-kpi">
            <span>Kategoria A</span>
            <small>jaką część sprzedaży robią</small>
            <strong>{k ? pct(k.shareCatA) : "—"}</strong>
            <em className="kpi-delta none">
              {k ? `produktów: ${k.productsCatAFba} na FBA · ${k.productsCatAFbm} na FBM` : ""}
            </em>
          </Link>
        );
      case "toShip":
        return (
          <Link
            key={id}
            href="/sprzedaz?decyzja=wyslac"
            className={`sc-kpi ${k?.toShipFbaCatA ? "alert" : ""}`}
          >
            <span>Wysłać na FBA</span>
            <small>ile produktów</small>
            <strong>{k ? k.toShipFba : "—"}</strong>
            <em className="kpi-delta none">{k ? `w tym kategoria A: ${k.toShipFbaCatA}` : ""}</em>
          </Link>
        );
      case "toOrder":
        return (
          <Link
            key={id}
            href="/sprzedaz?decyzja=zamowic"
            className={`sc-kpi ${k?.toOrderFbmCatA ? "alert" : ""}`}
          >
            <span>Zamówić do magazynu</span>
            <small>ile produktów (FBM)</small>
            <strong>{k ? k.toOrderFbm : "—"}</strong>
            <em className="kpi-delta none">{k ? `w tym kategoria A: ${k.toOrderFbmCatA}` : ""}</em>
          </Link>
        );
      case "claims":
        return (
          <Link
            key={id}
            href="/reklamacje"
            className={`sc-kpi ${c?.kpis.lateClaims ? "alert" : ""}`}
          >
            <span>Reklamacje</span>
            <small>otwarte</small>
            <strong>{c ? c.kpis.openClaims : "—"}</strong>
            <em className="kpi-delta none">{c ? `po terminie: ${c.kpis.lateClaims}` : ""}</em>
          </Link>
        );
    }
  };

  const productList = (list: NonNullable<typeof s>["toShipList"], kind: "ship" | "order") =>
    !list?.length ? (
      <div className="sc-empty">{hasSales ? "Nic do zrobienia" : "Brak danych"}</div>
    ) : (
      <table className="sc-table compact">
        <thead>
          <tr>
            <th>Kategoria</th>
            <th>Produkt</th>
            <th className="num">Zapas na ile dni</th>
            <th className="num">{kind === "ship" ? "Wysłać szt." : "Zamówić szt."}</th>
          </tr>
        </thead>
        <tbody>
          {list.map(p => (
            <tr key={p.ean}>
              <td className="cats">
                <span className="cat-cell">
                  <CatBadge cat={kind === "ship" ? p.catFba : p.catFbm} />
                  <small>{kind === "ship" ? "FBA" : "FBM"}</small>
                </span>
              </td>
              <td>
                <Link
                  href={`/sprzedaz?q=${encodeURIComponent(p.ean)}`}
                  className="sc-table-link plain"
                >
                  {p.namePl}
                </Link>
              </td>
              <td className="num">
                <Coverage days={kind === "ship" ? p.coverageFbaWithInbound : p.coverageFbm} warn />
              </td>
              <td className="num strong">{fmt(kind === "ship" ? p.fbaToShip : p.fbmToOrder)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    );

  const widgetBody = (id: WidgetId, config?: Record<string, string>) => {
    if (salesQuery.isLoading && id !== "claims") return <Skeleton />;
    if (EXTRA_WIDGETS.includes(id)) return <ExtraWidget id={id} x={extraQuery.data} />;
    if (id === "myTodos") return <TodoList />;
    if (id === "catA" || id === "catB" || id === "catC" || id === "catD")
      return (
        <CategoryWidget
          cat={id.slice(3)}
          basis={(config?.basis as "any" | "fba" | "fbm") ?? "any"}
          onBasis={b => patch(id, { config: { basis: b } })}
          onOpen={setDrawerEan}
        />
      );
    switch (id) {
      case "trend":
        return !hasSales ? (
          <div className="sc-empty">
            Brak danych – pobierz je w module{" "}
            <Link href="/sprzedaz" className="sc-widget-link">
              Sprzedaż
            </Link>
          </div>
        ) : (
          <TrendWidget
            config={config}
            onConfig={cfg => patch("trend", { config: cfg })}
            catATrend={s!.trend}
            daysCount={s!.daysCount}
            firstDay={s!.firstDay}
          />
        );
      case "risk":
        return !s?.riskA.length ? (
          <div className="sc-empty">{hasSales ? "Brak zagrożonych produktów" : "Brak danych"}</div>
        ) : (
          <>
            <ul className="risk-list">
              {s.riskA.map(p => (
                <li key={p.ean}>
                  <Link href={`/sprzedaz?q=${encodeURIComponent(p.ean)}`}>
                    <span className="risk-name">{p.namePl}</span>
                    <span className="risk-tags">
                      {p.fbaDecision === "Wysłać" && (
                        <span className="decision act">
                          FBA: wysłać {fmt(p.fbaToShip)} · {daysTxt(p.coverageFbaWithInbound)}
                        </span>
                      )}
                      {p.fbmDecision === "Zamówić" && (
                        <span className="decision act fbm">
                          Magazyn: zamówić {fmt(p.fbmToOrder)} · {daysTxt(p.coverageFbm)}
                        </span>
                      )}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
            {s.riskACount > s.riskA.length && (
              <div className="dash-more">
                <Link href="/sprzedaz?kat=A">
                  i jeszcze {s.riskACount - s.riskA.length} produktów kat. A{" "}
                  <ArrowRight size={13} />
                </Link>
              </div>
            )}
          </>
        );
      case "topA":
        return !s?.topA.length ? (
          <div className="sc-empty">{hasSales ? "Brak produktów kat. A" : "Brak danych"}</div>
        ) : (
          <>
            <p className="sc-muted small widget-sub">
              Kliknij produkt, aby otworzyć jego kartę (sprzedaż, stany, wykres). „na wykres”
              pokazuje go w Trendzie sprzedaży.
            </p>
            <div className="table-scroll">
              <table className="sc-table">
                <thead>
                  <tr>
                    <th>Kategoria</th>
                    <th>Produkt</th>
                    <th className="num">
                      Sprzedaż FBA<small className="th-sub">30 dni</small>
                    </th>
                    <th className="num">
                      Sprzedaż FBM<small className="th-sub">30 dni</small>
                    </th>
                    <th className="num">
                      Razem<small className="th-sub">30 dni</small>
                    </th>
                    <th className="num">
                      Zmiana<small className="th-sub">od tygodnia</small>
                    </th>
                    <th className="num">Udział w sprzedaży</th>
                    <th className="num">
                      Zapas FBA<small className="th-sub">na ile dni</small>
                    </th>
                    <th className="num">
                      Zapas w magazynie<small className="th-sub">na ile dni</small>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {s.topA.map(p => (
                    <tr
                      key={p.ean}
                      className="clickable"
                      onClick={() => setDrawerEan(p.ean)}
                      title="Kliknij, aby otworzyć kartę produktu"
                    >
                      <td className="cats">
                        <CatPair fba={p.catFba} fbm={p.catFbm} />
                      </td>
                      <td>
                        <span className="top-name">
                          <b className="prod-name">{p.namePl}</b>
                          <button
                            className="trend-btn"
                            onClick={e => {
                              e.stopPropagation();
                              patch("trend", {
                                config: {
                                  mode: "product",
                                  ean: p.ean,
                                  range:
                                    layout.widgets.find(w => w.id === "trend")?.config?.range ??
                                    "30",
                                },
                              });
                              document
                                .querySelector(".sc-widgets")
                                ?.scrollIntoView({ behavior: "smooth" });
                            }}
                            title="Pokaż ten produkt na wykresie „Trend sprzedaży”"
                          >
                            <TrendingUp size={12} />
                            na wykres
                          </button>
                        </span>
                      </td>
                      <td className="num">{fmt(p.salesFba30)}</td>
                      <td className="num">{fmt(p.salesFbm30)}</td>
                      <td className="num strong">{fmt(p.salesTotal30)}</td>
                      <td className="num">
                        <Delta value={p.delta7} />
                      </td>
                      <td className="num muted">{pct(p.share)}</td>
                      <td className="num">
                        <Coverage
                          days={p.coverageFbaWithInbound}
                          warn={p.fbaDecision === "Wysłać"}
                        />
                      </td>
                      <td className="num">
                        <Coverage days={p.coverageFbm} warn={p.fbmDecision === "Zamówić"} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        );
      case "toShip":
        return productList(s?.toShipList ?? [], "ship");
      case "toOrder":
        return productList(s?.toOrderList ?? [], "order");
      case "movers": {
        const weekly = !!s?.movers7.length;
        const list = weekly ? s!.movers7 : (s?.moversPrev ?? []);
        return (
          <>
            <p className="sc-muted small widget-sub">
              {weekly
                ? "Zmiana sprzedaży 30 dni w ciągu tygodnia"
                : "Zmiana sprzedaży 30 dni względem wczoraj (porównanie tygodniowe pojawi się po 7 dniach historii)"}
            </p>
            {!list.length ? (
              <div className="sc-empty">
                {hasSales ? "Brak zmian do porównania" : "Brak danych"}
              </div>
            ) : (
              <ul className="movers">
                {list.map(p => {
                  const d = weekly ? p.delta7! : p.deltaPrev!;
                  return (
                    <li key={p.ean}>
                      <button
                        className="link-btn"
                        onClick={() => setDrawerEan(p.ean)}
                        title="Otwórz kartę produktu"
                      >
                        {p.namePl}
                      </button>
                      <span className={`delta ${d > 0 ? "up" : "down"}`}>
                        {d > 0 ? <ArrowUp size={12} /> : <ArrowDown size={12} />}
                        {fmt(Math.abs(d))}
                        {weekly && p.delta7Pct != null ? (
                          <small> ({Math.abs(p.delta7Pct).toLocaleString("pl-PL")}%)</small>
                        ) : null}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </>
        );
      }
      case "claims":
        return (
          <>
            <div className="sc-status-grid">
              {(c?.statusCounts ?? []).map(x => (
                <div key={x.status} className="sc-status-cell">
                  <span>{x.status}</span>
                  <b>{x.total}</b>
                </div>
              ))}
            </div>
            <div className="sc-deadline">
              <Hourglass size={18} />
              <div>
                <b>{c?.kpis.lateClaims ?? 0}</b> czeka ponad 7 dni
                <small>
                  Najstarsza: {c?.todoTickets[0] ? `${c.todoTickets[0].daysOpen} dni` : "—"}
                </small>
              </div>
            </div>
            {!!c?.todoTickets.length && (
              <ul className="sc-feed compact">
                {c.todoTickets.slice(0, 3).map(t => (
                  <li key={t.id}>
                    <ShieldAlert size={14} />
                    <div>
                      <Link
                        href={`/reklamacje?q=${encodeURIComponent(t.orderNumber || t.claimNumber || "")}`}
                      >
                        {t.orderNumber || t.claimNumber || "Bez numeru"}
                      </Link>{" "}
                      <span>{t.status}</span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </>
        );
    }
  };
  const widgetLink: Partial<Record<WidgetId, [string, string]>> = {
    risk: ["/sprzedaz?kat=A", "Wszystkie"],
    topA: ["/sprzedaz?kat=A", "Pełna lista"],
    toShip: ["/sprzedaz?decyzja=wyslac", "Wszystkie"],
    toOrder: ["/sprzedaz?decyzja=zamowic", "Wszystkie"],
    claims: ["/reklamacje", "Rejestr"],
    messages: ["/wiadomosci", "Wszystkie"],
  };
  const shownKpis = (layout.kpis as KpiId[]).filter(kpiOk);
  const hidden = layout.widgets.filter(w => !w.visible && widgetOk(w.id));

  return (
    <div
      className={`sc-home ${layout.actions.open ? "" : "actions-collapsed"} ${editing ? "is-editing" : ""}`}
    >
      <aside className="sc-actions" aria-label="Do zrobienia">
        {layout.actions.open ? (
          <>
            <div className="sc-actions-head">
              <h2>
                Do zrobienia{" "}
                {actionCount > 0 && <span className="sc-pill-count">{actionCount}</span>}
              </h2>
              <button
                className="sc-icon-btn"
                onClick={() => update({ ...layout, actions: { ...layout.actions, open: false } })}
                aria-label="Zwiń panel"
              >
                <ChevronLeft size={16} />
              </button>
            </div>
            {editing && (
              <div className="edit-box">
                <strong>Sekcje panelu</strong>
                <label>
                  <input
                    type="checkbox"
                    checked={layout.actions.sales}
                    onChange={e =>
                      update({ ...layout, actions: { ...layout.actions, sales: e.target.checked } })
                    }
                  />
                  Sprzedaż
                </label>
                <label>
                  <input
                    type="checkbox"
                    checked={layout.actions.claims}
                    onChange={e =>
                      update({
                        ...layout,
                        actions: { ...layout.actions, claims: e.target.checked },
                      })
                    }
                  />
                  Reklamacje
                </label>
                <label>
                  <input
                    type="checkbox"
                    checked={layout.actions.todos}
                    onChange={e =>
                      update({ ...layout, actions: { ...layout.actions, todos: e.target.checked } })
                    }
                  />
                  Moje zadania
                </label>
              </div>
            )}
            {actionGroups.map(g => (
              <div key={g.title} className="sc-action-group">
                <div className="sc-action-group-title">{g.title}</div>
                {!g.items.length ? (
                  <div className="sc-muted small">Wczytywanie…</div>
                ) : (
                  <ul className="sc-action-list">
                    {g.items.map(a => (
                      <li key={a.title}>
                        <Link href={a.href} className={`sc-action ${a.count ? "" : "done"}`}>
                          <span className="sc-action-title">
                            {a.title}
                            {a.level === "high" && <em className="sc-level high">PILNE</em>}
                            {a.level === "medium" && <em className="sc-level medium">ŚREDNIE</em>}
                          </span>
                          <span className="sc-action-note">
                            <b>{a.count}</b> {a.note}
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
            {layout.actions.todos && (
              <div className="sc-action-group">
                <div className="sc-action-group-title">Moje zadania</div>
                <TodoList compact />
              </div>
            )}
            {(() => {
              return auto.length ? (
                <div className="sc-action-group">
                  <div className="sc-action-group-title">Zamówienia i produkty</div>
                  <ul className="sc-action-list">
                    {auto.map(a => (
                      <li key={a.title}>
                        <Link href={a.href} className="sc-action">
                          <span className="sc-action-title">
                            {a.title}
                            {a.level === "high" && <em className="sc-level high">PILNE</em>}
                            {a.level === "medium" && <em className="sc-level medium">ŚREDNIE</em>}
                          </span>
                          <span className="sc-action-note">
                            <b>{a.count}</b> {a.note}
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null;
            })()}
            {!actionGroups.length && !layout.actions.todos && (
              <div className="sc-muted small">
                Wszystkie sekcje są wyłączone – włącz je w trybie „Dostosuj”.
              </div>
            )}
          </>
        ) : (
          <button
            className="sc-actions-rail"
            onClick={() => update({ ...layout, actions: { ...layout.actions, open: true } })}
            aria-label="Rozwiń panel Do zrobienia"
          >
            <ChevronRight size={16} />
            <span>Do zrobienia</span>
            {actionCount > 0 && <span className="sc-pill-count">{actionCount}</span>}
          </button>
        )}
      </aside>

      <main className="sc-main">
        {editing && (
          <div className="edit-banner">
            <LayoutGrid size={16} />
            <span>
              <b>Tryb dostosowywania.</b> Przeciągnij widżet, żeby zmienić kolejność. Szerokość: ¼ ⅓
              ½ ⅔ 1 albo uchwyt w prawym dolnym rogu (także wysokość). Zmiany zapisują się od razu –
              tylko dla Ciebie.
            </span>
            <div className="edit-banner-actions">
              <div className="add-widget-wrap">
                <button
                  className="sc-chip"
                  onClick={() => setAddOpen(v => !v)}
                  disabled={!hidden.length}
                >
                  <Plus size={14} />
                  Dodaj widżet{hidden.length ? ` (${hidden.length})` : ""}
                </button>
                {addOpen && (
                  <div className="add-widget-menu">
                    {hidden.map(w => (
                      <button
                        key={w.id}
                        onClick={() => {
                          patch(w.id, { visible: true });
                          setAddOpen(false);
                        }}
                      >
                        <strong>{WIDGETS[w.id as WidgetId].title}</strong>
                        <small>{WIDGETS[w.id as WidgetId].desc}</small>
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <span className="scale-pick" role="group" aria-label="Wielkość widżetów">
                <small>Wielkość:</small>
                {SCALES.map(n => (
                  <button
                    key={n}
                    className={scale === n ? "on" : ""}
                    onClick={() => update({ ...layout, scale: n })}
                  >
                    {n}%
                  </button>
                ))}
              </span>
              <button
                className="sc-chip"
                onClick={() => {
                  resetLayout.mutate();
                  setLayout(DEFAULT_LAYOUT);
                }}
              >
                <RotateCcw size={14} />
                Przywróć domyślny
              </button>
              <button
                className="button primary small"
                onClick={() => {
                  setEditing(false);
                  setAddOpen(false);
                }}
              >
                <Check size={14} />
                Gotowe
              </button>
            </div>
          </div>
        )}

        {editing && (
          <div className="kpi-picker">
            <span>Kafelki:</span>
            {(Object.keys(KPIS) as KpiId[]).filter(kpiOk).map(id => (
              <button
                key={id}
                className={`kpi-chip ${layout.kpis.includes(id) ? "on" : ""}`}
                onClick={() => toggleKpi(id)}
              >
                {layout.kpis.includes(id) ? <Check size={12} /> : <Plus size={12} />}
                {KPIS[id]}
              </button>
            ))}
          </div>
        )}
        <HolidayGreeting />
        <header className="dash-head">
          <div>
            <h1>
              {hello}
              {firstName ? `, ${firstName}` : ""}
            </h1>
            <p>
              {new Date().toLocaleDateString("pl-PL", {
                weekday: "long",
                day: "numeric",
                month: "long",
              })}{" "}
              · Pulpit
            </p>
          </div>
          {!editing && (
            <button className="sc-chip" data-tour="dash-customize" onClick={() => setEditing(true)}>
              <LayoutGrid size={14} />
              Dostosuj pulpit
            </button>
          )}
        </header>
        <section className={`today-strip ${today.length ? "" : "clear"}`} aria-label="Na dziś">
          <div className="today-title">
            <b>Na dziś</b>
            <small>
              {today.length
                ? `${today.length} ${today.length === 1 ? "sprawa czeka" : today.length < 5 ? "sprawy czekają" : "spraw czeka"}`
                : "wszystko zrobione"}
            </small>
          </div>
          {today.length ? (
            <div className="today-list">
              {today.map(a => (
                <Link key={a.title} href={a.href} className={`today-item lv-${a.level || "low"}`}>
                  <b>{a.count}</b>
                  <span>
                    {a.title}
                    <small>{a.note}</small>
                  </span>
                </Link>
              ))}
            </div>
          ) : (
            <span className="today-ok">Nic pilnego – dobra robota.</span>
          )}
        </section>
        {shownKpis.length > 0 && (
          <p className="kpi-help" title={DELTA_HELP}>
            ⓘ Strzałki pod liczbami: sprzedaż z 30 dni dziś vs tydzień temu (▲ więcej, ▼ mniej).
          </p>
        )}
        {shownKpis.length > 0 && (
          <section
            className="sc-kpi-strip"
            style={{
              gridTemplateColumns: `repeat(${Math.min(shownKpis.length, 7)}, minmax(0, 1fr))`,
            }}
            aria-label="Najważniejsze liczby"
          >
            {shownKpis.map(kpiTile)}
          </section>
        )}

        {salesOk && (
          <div className="sc-toolbar">
            <div className="sc-quick"></div>
            <span className="sc-data-note">
              {hasSales ? (
                <>
                  Dane sprzedaży: stan na <b>{fmtDay(s?.latestDay)}</b>
                  {statusQuery.data?.lastSync
                    ? ` · pobrano ${new Date(statusQuery.data.lastSync.at).toLocaleString("pl-PL", { day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit" })}`
                    : ""}
                </>
              ) : (
                "Brak danych sprzedaży"
              )}
              <button
                className="sc-link-btn"
                onClick={() => {
                  sync.mutate();
                  claimsQuery.refetch();
                }}
                disabled={sync.isPending}
                title="Pobierz najnowsze dane z arkusza „Braki”"
              >
                <RefreshCw size={14} className={sync.isPending ? "spin" : ""} />
                {sync.isPending ? "Pobieranie…" : "Pobierz teraz"}
              </button>
            </span>
          </div>
        )}

        <div className="sc-widgets" ref={gridRef}>
          {layout.widgets
            .filter(w => w.visible && widgetOk(w.id))
            .map(w => {
              const meta = WIDGETS[w.id as WidgetId];
              const link = widgetLink[w.id as WidgetId];
              const want = colsOf(w);
              // Węższy ekran: małe widżety rosną do połowy, większe do całej szerokości; telefon – zawsze cała szerokość.
              const span = gridW < 640 ? 12 : gridW < 1000 ? (want <= 6 ? 6 : 12) : want;
              return (
                <WidgetTile
                  key={w.id}
                  cfg={w}
                  span={span}
                  editing={editing}
                  scale={scale}
                  gridRef={gridRef}
                  onResize={(cols, h) => patch(w.id, { cols, wide: cols >= 8, h })}
                  onDragStart={() => {
                    dragId.current = w.id;
                  }}
                  onDrop={() => drop(w.id)}
                  header={
                    <header>
                      <h3>
                        {editing && <GripVertical size={15} className="grip" />}
                        {meta.title}
                      </h3>
                      {editing ? (
                        <div className="widget-tools">
                          <button
                            onClick={() => move(w.id, -1)}
                            title="W górę / w lewo"
                            aria-label="Przesuń wcześniej"
                          >
                            <ArrowUp size={14} />
                          </button>
                          <button
                            onClick={() => move(w.id, 1)}
                            title="W dół / w prawo"
                            aria-label="Przesuń dalej"
                          >
                            <ArrowDown size={14} />
                          </button>
                          <span className="w-width" role="group" aria-label="Szerokość">
                            {WIDTHS.map(([n, l]) => (
                              <button
                                key={n}
                                className={want === n ? "on" : ""}
                                onClick={() => patch(w.id, { cols: n, wide: n >= 8 })}
                                title={`Szerokość: ${l === "1" ? "cała" : l}`}
                              >
                                {l}
                              </button>
                            ))}
                          </span>
                          {w.h ? (
                            <button
                              onClick={() => patch(w.id, { h: null })}
                              title="Wysokość automatyczna (dopasuj do treści)"
                              aria-label="Wysokość automatyczna"
                            >
                              <Minimize2 size={14} />
                            </button>
                          ) : null}
                          <button
                            onClick={() => patch(w.id, { visible: false })}
                            title="Ukryj"
                            aria-label="Ukryj widżet"
                          >
                            <EyeOff size={14} />
                          </button>
                        </div>
                      ) : (
                        link && (
                          <Link href={link[0]} className="sc-widget-link">
                            {link[1]} <ArrowRight size={13} />
                          </Link>
                        )
                      )}
                    </header>
                  }
                >
                  {widgetBody(w.id as WidgetId, w.config)}
                </WidgetTile>
              );
            })}
          {editing && hidden.length > 0 && (
            <button
              className="sc-widget add-tile"
              style={{ gridColumn: "span 4", gridRowEnd: "span 50" }}
              onClick={() => setAddOpen(true)}
            >
              <Eye size={18} />
              <span>
                Ukryte widżety: {hidden.map(w => WIDGETS[w.id as WidgetId].title).join(", ")}
              </span>
              <small>Kliknij „Dodaj widżet”, żeby przywrócić</small>
            </button>
          )}
        </div>
        {drawerEan && <SalesDrawerByEan ean={drawerEan} onClose={() => setDrawerEan(null)} />}
      </main>
    </div>
  );
}
