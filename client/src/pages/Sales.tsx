import { canSeeArea } from "@/lib/access";
import { useEffect, useMemo, useState } from "react";
import { Skeleton } from "@/components/Skeleton";
import { useLocation, useSearch } from "wouter";
import { WideTable } from "@/components/WideTable";
import { PlanParamsButton } from "@/components/PlanParams";
import { toast } from "sonner";
import type { inferRouterOutputs } from "@trpc/server";
import type { AppRouter } from "../../../server/routers";
import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";
import { SalesTrendChart } from "@/components/SalesTrendChart";
import { MonthlySalesChart } from "@/components/MonthlySalesChart";
import { ProductName } from "@/components/ProductName";
import { useRole } from "@/hooks/useRole";
import {
  OrderBlock,
  NoteBox,
  StockEdit,
  SupplyBadge,
  SupplyEditor,
  RawMaterialsTab,
  todayIso,
  type Product as PanelProduct,
  type Raw,
  type SupplyStatus,
} from "@/pages/purchasing";
import {
  AlarmClock,
  ArrowDown,
  ArrowUp,
  Ban,
  ChevronDown,
  FlaskConical,
  Package,
  StickyNote,
  ChevronUp,
  Download,
  ExternalLink,
  Loader2,
  RefreshCw,
  Search,
  Settings2,
  X,
} from "lucide-react";

type Product = inferRouterOutputs<AppRouter>["sales"]["products"]["products"][number];
type SortKey =
  | "namePl"
  | "availFba"
  | "stockFbm"
  | "salesTotal30"
  | "salesFba30"
  | "salesFbm30"
  | "delta7"
  | "share"
  | "coverageFbaWithInbound"
  | "coverageFbm"
  | "fbaToShip"
  | "fbmToOrder";

const fmt = (n: number | null | undefined) => (n == null ? "—" : n.toLocaleString("pl-PL"));
export const pct = (n: number) => `${n.toLocaleString("pl-PL", { maximumFractionDigits: 1 })}%`;
const fmtDay = (day?: string | null) =>
  day
    ? new Date(`${day}T00:00:00`).toLocaleDateString("pl-PL", {
        day: "numeric",
        month: "long",
        year: "numeric",
      })
    : "—";

export function CatBadge({ cat }: { cat: string | null }) {
  return cat ? (
    <span className={`cat-badge cat-${cat.toLowerCase()}`}>{cat}</span>
  ) : (
    <span className="cat-badge cat-none">–</span>
  );
}

/** Kategoria FBA i FBM obok siebie, z małym podpisem kanału pod każdą literą. */
export function CatPair({
  fba,
  fbm,
  only,
}: {
  fba: string | null;
  fbm: string | null;
  only?: "fba" | "fbm";
}) {
  // Filtr „tylko FBA / tylko FBM” – pokazujemy samą kategorię tego kanału (czytelniej).
  if (only)
    return (
      <span
        className="cat-pair single"
        title={`Kategoria ${only.toUpperCase()}: ${(only === "fba" ? fba : fbm) ?? "brak"}`}
      >
        <span className="cat-cell">
          <CatBadge cat={only === "fba" ? fba : fbm} />
          <small>{only.toUpperCase()}</small>
        </span>
      </span>
    );
  return (
    <span
      className="cat-pair"
      title={`Kategoria FBA: ${fba ?? "brak"} · kategoria FBM: ${fbm ?? "brak"}`}
    >
      <span className="cat-cell">
        <CatBadge cat={fba} />
        <small>FBA</small>
      </span>
      <span className="cat-cell">
        <CatBadge cat={fbm} />
        <small>FBM</small>
      </span>
    </span>
  );
}

export function Delta({ value, pct }: { value: number | null; pct?: number | null }) {
  if (value == null)
    return (
      <span className="delta none" title="Brak danych sprzed tygodnia">
        —
      </span>
    );
  if (value === 0) return <span className="delta flat">0</span>;
  const up = value > 0;
  return (
    <span className={`delta ${up ? "up" : "down"}`}>
      {up ? <ArrowUp size={12} /> : <ArrowDown size={12} />}
      {fmt(Math.abs(value))}
      {pct != null ? (
        <small>
          {" "}
          ({up ? "+" : "−"}
          {Math.abs(pct).toLocaleString("pl-PL")}%)
        </small>
      ) : null}
    </span>
  );
}

export function Coverage({ days, warn }: { days: number | null; warn: boolean }) {
  if (days == null) return <span className="cov none">—</span>;
  return (
    <span className={`cov ${warn ? "warn" : days > 60 ? "high" : "ok"}`}>
      {days === 1 ? "1 dzień" : `${days} dni`}
    </span>
  );
}

/** Blok zakupowy w szufladzie: „Nie zamawiamy” z przypomnieniem, notatka, surowiec (stan, na ile starczy, dostępność). */
function PurchasingBlock({
  pp,
  raw,
  statuses,
  reasons,
}: {
  pp: PanelProduct;
  raw: Raw | null;
  statuses: SupplyStatus[];
  reasons: string[];
}) {
  const { can } = useRole();
  const [supplyOpen, setSupplyOpen] = useState(false);
  return (
    <section className="drawer-buy">
      <OrderBlock p={pp} editable={can(["biuro"])} reasons={reasons} />
      <NoteBox p={pp} editable={can(["biuro"])} />
      <div className="pc-raw">
        <div className="pc-raw-head">
          <FlaskConical size={15} />
          <strong>Surowiec</strong>
          {raw && <span className="pc-raw-name-inline">{raw.name}</span>}
        </div>
        {raw ? (
          <>
            <div className="pc-raw-stats">
              <label>
                Na stanie:{" "}
                {can(["biuro", "zakupy", "produkcja"]) ? (
                  <>
                    <StockEdit raw={raw} /> kg
                  </>
                ) : (
                  <b>
                    {raw.stockKg == null
                      ? "nie wpisano"
                      : `${raw.stockKg.toLocaleString("pl-PL", { maximumFractionDigits: 1 })} kg`}
                  </b>
                )}
              </label>
              <span>
                Wystarczy na:{" "}
                <b>{pp.unitsFromRaw == null ? "—" : `${fmt(pp.unitsFromRaw)} szt.`}</b>
              </span>
            </div>
            <div className="pc-supply">
              {raw.supplyStatus ? (
                <SupplyBadge raw={raw} statuses={statuses} />
              ) : (
                <span className="sc-muted small">Zakupy: bez uwag</span>
              )}
              {can(["biuro", "zakupy"]) && !supplyOpen && (
                <button className="note-edit" onClick={() => setSupplyOpen(true)}>
                  Zmień dostępność
                </button>
              )}
            </div>
            {supplyOpen && (
              <SupplyEditor raw={raw} statuses={statuses} onDone={() => setSupplyOpen(false)} />
            )}
            {pp.rawMaterial?.sharedWith ? (
              <div className="pc-raw-siblings">
                Wspólny surowiec z {pp.rawMaterial.sharedWith} innymi produktami – stan liczy się
                raz.
              </div>
            ) : null}
            {raw.stockKg != null && raw.stockUpdatedAt && (
              <small className="sc-muted">
                Stan wpisany {new Date(raw.stockUpdatedAt).toLocaleDateString("pl-PL")}
                {raw.stockUpdatedBy ? ` · ${raw.stockUpdatedBy}` : ""}
              </small>
            )}
          </>
        ) : (
          <div className="sc-muted small">
            Nie przypisano surowca (ustawia biuro w Menedżerze produktów).
          </div>
        )}
      </div>
    </section>
  );
}

function ProductDrawer({
  product,
  onClose,
  pp,
  raw,
  statuses,
  reasons,
}: {
  product: Product;
  onClose: () => void;
  pp: PanelProduct | null;
  raw: Raw | null;
  statuses: SupplyStatus[];
  reasons: string[];
}) {
  const historyQuery = trpc.sales.productHistory.useQuery({ ean: product.ean });
  const monthlyQuery = trpc.sales.productMonthly.useQuery({ ean: product.ean });
  const [view, setView] = useState<"monthly" | "daily">("monthly");
  const data = (historyQuery.data ?? []).map(r => ({
    day: r.day,
    fba: r.salesFba30,
    fbm: r.salesFbm30,
  }));
  return (
    <>
      <div className="menu-overlay" onClick={onClose} />
      <aside className="sales-drawer" role="dialog" aria-label={product.namePl}>
        <header>
          <div>
            <div className="eyebrow">EAN {product.ean}</div>
            <h2>{product.namePl}</h2>
            <div className="pc-sub">{product.nameDe || <em>brak nazwy DE</em>}</div>
            <div className="sales-drawer-cats">
              Kategoria sprzedaży: FBA <CatBadge cat={product.catFba} /> FBM{" "}
              <CatBadge cat={product.catFbm} />
            </div>
          </div>
          <button className="sc-icon-btn" onClick={onClose} aria-label="Zamknij">
            <X size={16} />
          </button>
        </header>
        {pp ? (
          <PurchasingBlock pp={pp} raw={raw} statuses={statuses} reasons={reasons} />
        ) : (
          <p className="sc-muted small">
            Tego produktu nie ma w Menedżerze produktów – nie można ustawić „Nie zamawiamy” ani
            surowca.
          </p>
        )}
        <section className="drawer-stats">
          <div>
            <span>Sprzedaż z 30 dni</span>
            <b>{fmt(product.salesTotal30)}</b>
            <small>
              FBA {fmt(product.salesFba30)} · FBM {fmt(product.salesFbm30)}
            </small>
          </div>
          <div>
            <span>Zmiana od tygodnia</span>
            <b>
              <Delta value={product.delta7} pct={product.delta7Pct} />
            </b>
            <small>to {pct(product.share)} całej naszej sprzedaży</small>
          </div>
          <div>
            <span>Średnio dziennie</span>
            <b>{fmt(product.dailyFba + product.dailyFbm)}</b>
            <small>
              FBA {product.dailyFba} · FBM {product.dailyFbm} szt./dzień
            </small>
          </div>
        </section>
        <div className="drawer-chart-head">
          <h3>Historia sprzedaży</h3>
          <div className="seg small" role="group" aria-label="Widok wykresu">
            <button className={view === "monthly" ? "on" : ""} onClick={() => setView("monthly")}>
              Miesiące
            </button>
            <button className={view === "daily" ? "on" : ""} onClick={() => setView("daily")}>
              Ostatnie 30 dni
            </button>
          </div>
        </div>
        {view === "monthly" ? (
          monthlyQuery.isLoading ? (
            <Skeleton />
          ) : (
            <MonthlySalesChart rows={monthlyQuery.data ?? []} />
          )
        ) : (
          <>
            <p className="sc-muted small widget-sub">
              Każdy punkt to sprzedaż z 30 dni wstecz liczona na dany dzień (z arkusza „Braki”).
            </p>
            {historyQuery.isLoading ? <Skeleton /> : <SalesTrendChart data={data} height={200} />}
            {data.length < 2 && (
              <p className="sc-muted small">
                Historia od {fmtDay(data[0]?.day)}. Linia pojawi się po kolejnych dniach pobrań.
              </p>
            )}
          </>
        )}
        <div className="drawer-grid">
          <section>
            <h3>FBA – magazyn Amazona</h3>
            <dl>
              <dt>Dostępne na Amazonie</dt>
              <dd>{fmt(product.availFba)}</dd>
              <dt>W drodze do Amazona</dt>
              <dd>{fmt(product.inboundFba)}</dd>
              <dt>Zarezerwowane przez Amazon</dt>
              <dd>{fmt(product.reservedFba)}</dd>
              <dt>Zapas wystarczy na (dostępne + w drodze)</dt>
              <dd>
                <Coverage
                  days={product.coverageFbaWithInbound}
                  warn={product.fbaDecision === "Wysłać"}
                />
              </dd>
              <dt>Co zrobić</dt>
              <dd>
                <span className={`decision ${product.fbaDecision === "Wysłać" ? "act" : "ok"}`}>
                  {product.fbaDecision === "Wysłać"
                    ? `Wysłać ${fmt(product.fbaToShip)} szt. na FBA`
                    : "Nie trzeba wysyłać"}
                </span>
              </dd>
            </dl>
          </section>
          <section>
            <h3>FBM – nasz magazyn</h3>
            <dl>
              <dt>Stan w naszym magazynie</dt>
              <dd>{fmt(product.stockFbm)}</dd>
              <dt>Zapas wystarczy na</dt>
              <dd>
                <Coverage
                  days={product.coverageFbm}
                  warn={product.fbmDecision === "Zamówić" && !product.fbmForFba}
                />
              </dd>
              <dt>Co zrobić</dt>
              <dd>
                <span className={`decision ${product.fbmDecision === "Zamówić" ? "act" : "ok"}`}>
                  {product.fbmDecision === "Zamówić"
                    ? `Zamówić ${fmt(product.fbmToOrder)} szt.`
                    : "Nie trzeba zamawiać"}
                </span>
                {product.fbmForFba && (
                  <small className="for-fba">
                    W magazynie brakuje towaru na wysyłkę na Amazon ({fmt(product.fbaToShip)} szt.)
                  </small>
                )}
              </dd>
            </dl>
          </section>
        </div>
      </aside>
    </>
  );
}

/** Karta produktu (ta sama co w Sprzedaży) otwierana z innych miejsc, np. z Pulpitu – po EAN. */
export function SalesDrawerByEan({ ean, onClose }: { ean: string; onClose: () => void }) {
  const { isAuthenticated } = useAuth();
  const productsQuery = trpc.sales.products.useQuery(undefined, { enabled: isAuthenticated });
  const panelQuery = trpc.products.list.useQuery(undefined, { enabled: isAuthenticated });
  const product = productsQuery.data?.products.find(p => p.ean === ean);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  if (!product) return null;
  const pp =
    (panelQuery.data?.products ?? []).find(p => p.status === "active" && p.ean === ean) ?? null;
  const raw = pp?.rawMaterialId
    ? ((panelQuery.data?.rawMaterials ?? []).find(r => r.id === pp.rawMaterialId) ?? null)
    : null;
  return (
    <ProductDrawer
      product={product}
      onClose={onClose}
      pp={pp}
      raw={raw}
      statuses={panelQuery.data?.supplyStatuses ?? []}
      reasons={panelQuery.data?.blockReasons ?? []}
    />
  );
}

export default function Sales() {
  const { isAuthenticated } = useAuth();
  const search = useSearch();
  const [, navigateTo] = useLocation();
  const utils = trpc.useUtils();
  const productsQuery = trpc.sales.products.useQuery(undefined, {
    enabled: isAuthenticated,
    refetchOnWindowFocus: true,
  });
  const statusQuery = trpc.sales.status.useQuery(undefined, { enabled: isAuthenticated });
  const [query, setQuery] = useState("");
  const [cat, setCat] = useState<"all" | "A" | "B" | "C" | "D">("all");
  const [catBasis, setCatBasis] = useState<"any" | "fba" | "fbm">("any");
  const [decision, setDecision] = useState<"all" | "ship" | "order">("all");
  const [onlySelling, setOnlySelling] = useState(true);
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: "salesTotal30", dir: -1 });
  const [selected, setSelected] = useState<Product | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const { role: salesRole } = useRole();
  // Produkcja widzi tu tylko Surowce (wpisuje stany kg) – bez sprzedaży produktów.
  const rawOnly = !canSeeArea(salesRole, "sprzedaz");
  const [tabPicked, setTab] = useState<"produkty" | "surowce">("produkty");
  const tab = rawOnly ? "surowce" : tabPicked;
  const [compact, setCompact] = useState(() => {
    try {
      return localStorage.getItem("salesView") !== "full";
    } catch {
      return true;
    }
  });
  const setView = (c: boolean) => {
    setCompact(c);
    try {
      localStorage.setItem("salesView", c ? "compact" : "full");
    } catch {
      /* */
    }
  };
  const [rawInit, setRawInit] = useState<{ q: string; filter: string; key: number }>({
    q: "",
    filter: "",
    key: 0,
  });
  const [openEan, setOpenEan] = useState<string | null>(null);
  const panelQuery = trpc.products.list.useQuery(undefined, { enabled: isAuthenticated });
  const panelByEan = useMemo(
    () =>
      new Map(
        (panelQuery.data?.products ?? [])
          .filter(p => p.status === "active" && p.ean)
          .map(p => [p.ean, p])
      ),
    [panelQuery.data]
  );
  const rawById = useMemo(
    () => new Map((panelQuery.data?.rawMaterials ?? []).map(r => [r.id, r])),
    [panelQuery.data]
  );
  const statuses = panelQuery.data?.supplyStatuses ?? [];
  const reasons = panelQuery.data?.blockReasons ?? [];
  const [sheetId, setSheetId] = useState("");

  useEffect(() => {
    const params = new URLSearchParams(search);
    if (params.get("tab") === "surowce") {
      setTab("surowce");
      setRawInit(r => ({
        q: params.get("q") ?? "",
        filter: params.get("filtr") ?? "",
        key: r.key + 1,
      }));
      return;
    }
    if (params.get("tab") === "produkty") setTab("produkty");
    if (params.get("q") !== null) {
      setTab("produkty");
      setQuery(params.get("q") ?? "");
      if (/^\d{8,14}$/.test(params.get("q") ?? "")) setOpenEan(params.get("q"));
    }
    // Zakładka widoku zawsze z adresu – bez parametru to „Wszystkie produkty”.
    const d = params.get("decyzja");
    setDecision(d === "wyslac" ? "ship" : d === "zamowic" ? "order" : "all");
    const k = params.get("kat")?.toUpperCase();
    if (k === "A" || k === "B" || k === "C" || k === "D") setCat(k);
  }, [search]);
  useEffect(() => {
    if (statusQuery.data) setSheetId(statusQuery.data.spreadsheetId);
  }, [statusQuery.data]);
  useEffect(() => {
    if (!openEan || !productsQuery.data) return;
    const f = productsQuery.data.products.find(p => p.ean === openEan);
    if (f) setSelected(f);
    setOpenEan(null);
  }, [openEan, productsQuery.data]);

  const sync = trpc.sales.sync.useMutation({
    onSuccess: r => {
      toast.success(
        `Pobrano ${fmt(r.rows)} wierszy z arkusza (ostatni dzień: ${fmtDay(r.latestDay)})${r.newAlerts ? ` · nowe powiadomienia: ${r.newAlerts}` : ""}`
      );
      utils.sales.invalidate();
      utils.alerts.invalidate();
    },
    onError: e => {
      toast.error(e.message);
      utils.sales.status.invalidate();
    },
  });
  const alertParamsQuery = trpc.alerts.getParams.useQuery(undefined, { enabled: isAuthenticated });
  const [ap, setAp] = useState({ lowStockDays: 7, changePct: 20, minSales: 100 });
  useEffect(() => {
    if (alertParamsQuery.data) setAp(alertParamsQuery.data);
  }, [alertParamsQuery.data]);
  const saveAp = trpc.alerts.saveParams.useMutation({
    onSuccess: () => {
      toast.success("Zapisano progi powiadomień");
      utils.alerts.invalidate();
    },
  });
  const saveSheet = trpc.sales.saveSpreadsheet.useMutation({
    onSuccess: () => {
      toast.success("Zapisano ID arkusza");
      utils.sales.status.invalidate();
    },
  });

  const products = productsQuery.data?.products ?? [];
  // Wspólne filtry (szukaj, kategoria). Zakładki „Do wysłania” / „Do zamówienia” pokazują pełną listę –
  // także produkty bez sprzedaży – żeby plan zgadzał się z liczbą na Pulpicie.
  const matchesOther = (p: Product, withSelling: boolean) => {
    const q = query.trim().toLocaleLowerCase("pl-PL");
    if (withSelling && onlySelling && !q && p.salesTotal30 <= 0) return false;
    if (q && !`${p.namePl} ${p.nameDe ?? ""} ${p.ean}`.toLocaleLowerCase("pl-PL").includes(q))
      return false;
    if (cat !== "all") {
      const match =
        catBasis === "fba"
          ? p.catFba === cat
          : catBasis === "fbm"
            ? p.catFbm === cat
            : p.catFba === cat || p.catFbm === cat;
      if (!match) return false;
    } else if (catBasis === "fba" && !p.catFba) return false;
    else if (catBasis === "fbm" && !p.catFbm) return false;
    return true;
  };
  const viewCounts = useMemo(
    () => ({
      all: products.filter(p => matchesOther(p, true)).length,
      ship: products.filter(p => p.fbaDecision === "Wysłać" && matchesOther(p, false)).length,
      order: products.filter(p => p.fbmDecision === "Zamówić" && matchesOther(p, false)).length,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [products, query, cat, catBasis, onlySelling]
  );
  const filtered = useMemo(() => {
    const list = products.filter(p => {
      if (decision === "ship" && p.fbaDecision !== "Wysłać") return false;
      if (decision === "order" && p.fbmDecision !== "Zamówić") return false;
      return matchesOther(p, decision === "all");
    });
    const val = (p: Product) => p[sort.key] ?? (sort.dir === 1 ? Infinity : -Infinity);
    return list.sort((a, b) =>
      sort.key === "namePl"
        ? a.namePl.localeCompare(b.namePl, "pl") * sort.dir
        : ((val(a) as number) - (val(b) as number)) * sort.dir
    );
  }, [products, query, cat, catBasis, decision, onlySelling, sort]);

  const totals = useMemo(
    () => ({
      fba: filtered.reduce((s, p) => s + p.salesFba30, 0),
      fbm: filtered.reduce((s, p) => s + p.salesFbm30, 0),
      ship: filtered.filter(p => p.fbaDecision === "Wysłać").length,
      order: filtered.filter(p => p.fbmDecision === "Zamówić").length,
    }),
    [filtered]
  );

  const th = (key: SortKey, label: string, cls = "", sub?: string) => (
    <th
      className={`sortable ${cls}`}
      onClick={() =>
        setSort(s => ({
          key,
          dir: s.key === key ? (s.dir === 1 ? -1 : 1) : key === "namePl" ? 1 : -1,
        }))
      }
      aria-sort={sort.key === key ? (sort.dir === 1 ? "ascending" : "descending") : "none"}
    >
      <span>
        {label}
        {sort.key === key && (sort.dir === 1 ? <ChevronUp size={12} /> : <ChevronDown size={12} />)}
      </span>
      {sub && <small className="th-sub">{sub}</small>}
    </th>
  );

  const exportCsv = () => {
    const head = [
      "EAN",
      "Produkt",
      "Nazwa DE",
      "Kategoria FBA",
      "Kategoria FBM",
      "Sprzedaż FBA 30 dni",
      "Sprzedaż FBM 30 dni",
      "Sprzedaż razem 30 dni",
      "Zmiana sprzedaży od tygodnia",
      "Udział w sprzedaży %",
      "FBA dostępne",
      "FBA w drodze",
      "Zapas FBA (dni)",
      "Stan w magazynie (FBM)",
      "Zapas w magazynie (dni)",
      "FBA – co zrobić",
      "Ile wysłać na FBA",
      "Magazyn – co zrobić",
      "Ile zamówić do magazynu",
    ];
    const rows = filtered.map(p => [
      p.ean,
      p.namePl,
      p.nameDe ?? "",
      p.catFba ?? "",
      p.catFbm ?? "",
      p.salesFba30,
      p.salesFbm30,
      p.salesTotal30,
      p.delta7 ?? "",
      String(p.share).replace(".", ","),
      p.availFba,
      p.inboundFba,
      p.coverageFbaWithInbound ?? "",
      p.stockFbm,
      p.coverageFbm ?? "",
      p.fbaDecision,
      p.fbaToShip,
      p.fbmDecision,
      p.fbmToOrder,
    ]);
    const csv = [head, ...rows]
      .map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(";"))
      .join("\n");
    const url = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `sprzedaz-${productsQuery.data?.latestDay ?? "dane"}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const st = statusQuery.data;
  const empty = !productsQuery.isLoading && products.length === 0;

  return (
    <main className="sales-page">
      {rawOnly ? (
        <header className="sales-head">
          <div>
            <h1>Surowce i zakupy</h1>
            <p>Stany surowca w kg – wpisz po sprawdzeniu; braki zgłaszaj przy surowcu.</p>
          </div>
        </header>
      ) : (
        <header className="sales-head">
          <div>
            <h1>Sprzedaż i zapasy</h1>
            <p>
              Dane z arkusza „Braki” · stan na <b>{fmtDay(productsQuery.data?.latestDay)}</b>
              {st?.lastSync
                ? ` · pobrano ${new Date(st.lastSync.at).toLocaleString("pl-PL", { day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit" })}`
                : ""}{" "}
              · historia:{" "}
              {(productsQuery.data?.daysCount ?? 0) === 1
                ? "1 dzień"
                : `${productsQuery.data?.daysCount ?? 0} dni`}
            </p>
          </div>
          <div className="sales-head-actions">
            <PlanParamsButton />
            <button className="sc-chip" onClick={exportCsv} disabled={!filtered.length}>
              <Download size={14} />
              Eksport CSV
            </button>
            <button className="sc-chip" onClick={() => sync.mutate()} disabled={sync.isPending}>
              <RefreshCw size={14} className={sync.isPending ? "spin" : ""} />
              {sync.isPending ? "Pobieranie…" : "Pobierz z arkusza"}
            </button>
            <div className="sales-settings-wrap">
              <button
                className="sc-icon-btn"
                onClick={() => setShowSettings(v => !v)}
                aria-label="Ustawienia źródła danych"
                title="Źródło danych"
              >
                <Settings2 size={15} />
              </button>
              {showSettings && st && (
                <div className="sales-settings">
                  <strong>Źródło danych</strong>
                  <label>
                    ID arkusza Google
                    <input value={sheetId} onChange={e => setSheetId(e.target.value)} />
                  </label>
                  <div className="sales-settings-row">
                    <button
                      className="text-action"
                      onClick={() => saveSheet.mutate({ spreadsheetId: sheetId })}
                    >
                      Zapisz
                    </button>
                    <a
                      className="text-action"
                      href={`https://docs.google.com/spreadsheets/d/${st.spreadsheetId}/edit`}
                      target="_blank"
                      rel="noreferrer"
                    >
                      Otwórz arkusz <ExternalLink size={12} />
                    </a>
                  </div>
                  <p>
                    Zakładki: <b>Historia</b> (A:M) i <b>Ustawienia</b>. Automatyczne pobieranie
                    codziennie po 7:45, gdy panel jest włączony.
                  </p>
                  <p className={st.hasCredentials ? "ok" : "warn"}>
                    {st.hasCredentials
                      ? "Klucz konta serwisowego: zapisany (z ustawień Arkusza Google)."
                      : "Brak klucza konta serwisowego – wpisz go w Rejestrze zgłoszeń → ustawienia Arkusza Google."}
                  </p>
                  {st.serviceAccountEmail && (
                    <p>
                      Udostępnij arkusz (Wyświetlający) adresowi:
                      <br />
                      <b className="mono">{st.serviceAccountEmail}</b>
                    </p>
                  )}
                  {st.ticketsSheetIsSalesSheet && (
                    <p className="warn">
                      Uwaga: w ustawieniach Rejestru zgłoszeń wpisany jest arkusz „Braki”.
                      Reklamacje powinny wskazywać swój arkusz „Reklamacje”.
                    </p>
                  )}
                  {st.lastError && <p className="warn">Ostatni błąd: {st.lastError}</p>}
                  <p className="settings-moved">
                    Progi powiadomień są teraz w <b>Ustawieniach</b> (koło zębate na górnym pasku).
                  </p>
                </div>
              )}
            </div>
          </div>
        </header>
      )}

      {!rawOnly && (
        <div className="seg pm-tabs" role="group">
          <button className={tab === "produkty" ? "on" : ""} onClick={() => setTab("produkty")}>
            <Package size={14} />
            Produkty
          </button>
          <button className={tab === "surowce" ? "on" : ""} onClick={() => setTab("surowce")}>
            <FlaskConical size={14} />
            Surowce i zakupy
          </button>
        </div>
      )}

      {tab === "surowce" ? (
        <RawMaterialsTab
          key={rawInit.key}
          raws={panelQuery.data?.rawMaterials ?? []}
          products={panelQuery.data?.products ?? []}
          statuses={statuses}
          initialQ={rawInit.q}
          initialFilter={rawInit.filter}
        />
      ) : (
        <>
          <nav className="view-tabs" aria-label="Widok">
            {(
              [
                ["all", "Wszystkie produkty", viewCounts.all, ""],
                ["ship", "Do wysłania na Amazon (FBA)", viewCounts.ship, "?decyzja=wyslac"],
                ["order", "Do zamówienia do magazynu (FBM)", viewCounts.order, "?decyzja=zamowic"],
              ] as const
            ).map(([k, label, n, q]) => (
              <button
                key={k}
                className={`view-tab vt-${k} ${decision === k ? "on" : ""}`}
                aria-pressed={decision === k}
                onClick={() => navigateTo(`/sprzedaz${q}`)}
              >
                <span>{label}</span>
                <b>{n}</b>
              </button>
            ))}
          </nav>
          {decision !== "all" && (
            <p className="view-hint">
              {decision === "ship"
                ? "Na Amazonie kończy się zapas – ile sztuk dosłać z naszego magazynu."
                : "Brakuje u nas w magazynie – ilość obejmuje zapas na sprzedaż od nas (FBM) i na wysyłki na Amazon. Zamówienie do produkcji zrobisz w Zamówieniach („Nowe z braków”)."}
            </p>
          )}
          <div className="sales-filters">
            <div className="sales-search">
              <Search size={15} />
              <input
                value={query}
                onChange={e => setQuery(e.target.value)}
                placeholder="Szukaj: nazwa PL/DE lub EAN…"
              />
              {query && (
                <button onClick={() => setQuery("")} aria-label="Wyczyść">
                  <X size={13} />
                </button>
              )}
            </div>
            <div className="seg" role="group" aria-label="Kategoria">
              {(["all", "A", "B", "C", "D"] as const).map(k => (
                <button key={k} className={cat === k ? "on" : ""} onClick={() => setCat(k)}>
                  {k === "all" ? "Wszystkie" : `Kat. ${k}`}
                </button>
              ))}
            </div>
            <select
              value={catBasis}
              onChange={e => setCatBasis(e.target.value as typeof catBasis)}
              aria-label="Kategoria według kanału"
            >
              <option value="any">FBA i FBM</option>
              <option value="fba">tylko FBA (wg kategorii FBA)</option>
              <option value="fbm">tylko FBM (wg kategorii FBM)</option>
            </select>
            <label className="sales-check">
              <input
                type="checkbox"
                checked={onlySelling}
                onChange={e => setOnlySelling(e.target.checked)}
              />
              Tylko ze sprzedażą
            </label>
            {(query || cat !== "all" || catBasis !== "any" || !onlySelling) && (
              <button
                className="sc-chip"
                onClick={() => {
                  setQuery("");
                  setCat("all");
                  setCatBasis("any");
                  setOnlySelling(true);
                }}
              >
                <X size={13} />
                Wyczyść filtry
              </button>
            )}
            <div
              className="seg small view-toggle"
              role="group"
              aria-label="Widok tabeli"
              title="Kompaktowy ukrywa kolumny: sprzedaż FBA i FBM osobno, zmianę i udział"
            >
              <button className={compact ? "on" : ""} onClick={() => setView(true)}>
                Kompaktowy
              </button>
              <button className={!compact ? "on" : ""} onClick={() => setView(false)}>
                Pełny
              </button>
            </div>
          </div>

          <div className="sales-summary-line">
            <b>{fmt(filtered.length)}</b> produktów · sprzedaż z 30 dni: FBA{" "}
            <b>{fmt(totals.fba)}</b> szt., FBM <b>{fmt(totals.fbm)}</b> szt. · produktów do wysłania
            na FBA: <b>{totals.ship}</b> · do zamówienia do magazynu: <b>{totals.order}</b>
          </div>

          <section className="sc-widget sales-table-wrap">
            {productsQuery.isLoading ? (
              <Skeleton />
            ) : empty ? (
              <div className="sales-empty">
                <strong>Brak danych sprzedaży</strong>
                <p>
                  Kliknij „Pobierz z arkusza”. Potrzebny jest klucz konta serwisowego Google z
                  dostępem do arkusza „Braki”.
                </p>
                {st?.lastError && <p className="sales-error">Ostatni błąd: {st.lastError}</p>}
                <button
                  className="button primary"
                  onClick={() => sync.mutate()}
                  disabled={sync.isPending}
                >
                  <RefreshCw size={15} className={sync.isPending ? "spin" : ""} />
                  {sync.isPending ? "Pobieranie…" : "Pobierz z arkusza"}
                </button>
              </div>
            ) : (
              <WideTable label="Produkty – sprzedaż i stany">
                <table className={`sales-table m-cards ${compact ? "compact" : "full-view"}`}>
                  <thead>
                    <tr>
                      <th title="Kategoria sprzedaży: A – najważniejsze … D – najmniejsza sprzedaż">
                        Kategoria
                      </th>
                      {th("namePl", "Produkt", "", "nazwa DE · EAN")}
                      {th("salesFba30", "Sprzedaż FBA", "num", "30 dni, szt.")}
                      {th("salesFbm30", "Sprzedaż FBM", "num", "30 dni, szt.")}
                      {th("salesTotal30", "Sprzedaż razem", "num", "30 dni, szt.")}
                      {th("delta7", "Zmiana sprzedaży", "num", "od tygodnia")}
                      {th("share", "Udział w sprzedaży", "num", "całej firmy")}
                      {th("availFba", "Stan FBA", "num", "dostępne · w drodze")}
                      {th("stockFbm", "Stan magazyn", "num", "nasz magazyn")}
                      {th("coverageFbaWithInbound", "Zapas na FBA", "num", "na ile dni")}
                      {th("coverageFbm", "Zapas w magazynie", "num", "na ile dni")}
                      {th("fbaToShip", "Wysłać na FBA", "num", "szt.")}
                      {th("fbmToOrder", "Zamówić do magazynu", "num", "szt.")}
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.map(p => (
                      <tr
                        key={p.ean}
                        onClick={() => setSelected(p)}
                        tabIndex={0}
                        onKeyDown={e => {
                          if (e.key === "Enter") setSelected(p);
                        }}
                      >
                        <td className="cats">
                          <CatPair
                            fba={p.catFba}
                            fbm={p.catFbm}
                            only={catBasis === "any" ? undefined : catBasis}
                          />
                        </td>
                        <td>
                          <ProductName pl={p.namePl} de={p.nameDe} ean={p.ean} />
                          {(() => {
                            const pp = panelByEan.get(p.ean);
                            if (!pp) return null;
                            const raw = pp.rawMaterialId
                              ? rawById.get(pp.rawMaterialId)
                              : undefined;
                            if (
                              !pp.orderBlocked &&
                              !pp.nextReminder &&
                              !pp.notes &&
                              !raw?.supplyStatus
                            )
                              return null;
                            return (
                              <span className="prod-flags">
                                {pp.nextReminder && (
                                  <span
                                    className={`rem-chip ${pp.nextReminder.dueDate <= todayIso() ? "due" : ""}`}
                                    title={`Przypomnienie ${pp.nextReminder.dueDate}${pp.nextReminder.note ? `: ${pp.nextReminder.note}` : ""}`}
                                  >
                                    <AlarmClock size={11} />
                                    {new Date(
                                      `${pp.nextReminder.dueDate}T00:00:00`
                                    ).toLocaleDateString("pl-PL", {
                                      day: "2-digit",
                                      month: "2-digit",
                                    })}
                                  </span>
                                )}
                                {pp.orderBlocked && (
                                  <span className="block-chip" title={pp.orderBlockReason ?? ""}>
                                    <Ban size={11} />
                                    Nie zamawiamy
                                    {pp.orderBlockReason ? `: ${pp.orderBlockReason}` : ""}
                                  </span>
                                )}
                                {raw?.supplyStatus && (
                                  <SupplyBadge raw={raw} statuses={statuses} compact />
                                )}
                                {pp.notes && (
                                  <span className="note-chip" title={pp.notes}>
                                    <StickyNote size={11} />
                                    {pp.notes.length > 42 ? `${pp.notes.slice(0, 42)}…` : pp.notes}
                                  </span>
                                )}
                              </span>
                            );
                          })()}
                        </td>
                        <td className="num">{fmt(p.salesFba30)}</td>
                        <td className="num">{fmt(p.salesFbm30)}</td>
                        <td className="num strong">{fmt(p.salesTotal30)}</td>
                        <td className="num">
                          <Delta value={p.delta7} />
                        </td>
                        <td className="num muted">{pct(p.share)}</td>
                        <td className="num stock-cell">
                          <b>{fmt(p.availFba)}</b>
                          {p.inboundFba > 0 && <small>+{fmt(p.inboundFba)} w drodze</small>}
                        </td>
                        <td className="num stock-cell">
                          <b>{fmt(p.stockFbm)}</b>
                        </td>
                        <td className="num">
                          <Coverage
                            days={p.coverageFbaWithInbound}
                            warn={p.fbaDecision === "Wysłać"}
                          />
                        </td>
                        <td className="num">
                          <Coverage
                            days={p.coverageFbm}
                            warn={p.fbmDecision === "Zamówić" && !p.fbmForFba}
                          />
                        </td>
                        <td className="num">
                          {p.fbaDecision === "Wysłać" ? (
                            <span className="decision act">{fmt(p.fbaToShip)}</span>
                          ) : (
                            <span className="decision ok">Nie trzeba</span>
                          )}
                        </td>
                        <td className="num">
                          {p.fbmDecision === "Zamówić" ? (
                            <>
                              <span className="decision act">{fmt(p.fbmToOrder)}</span>
                              {p.fbmForFba && (
                                <small
                                  className="for-fba"
                                  title="W magazynie brakuje towaru na wysyłkę na Amazon"
                                >
                                  na wysyłkę FBA
                                </small>
                              )}
                            </>
                          ) : (
                            <span className="decision ok">Nie trzeba</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </WideTable>
            )}
          </section>
        </>
      )}
      {selected && (
        <ProductDrawer
          product={selected}
          onClose={() => setSelected(null)}
          pp={panelByEan.get(selected.ean) ?? null}
          raw={(() => {
            const pp = panelByEan.get(selected.ean);
            return pp?.rawMaterialId ? (rawById.get(pp.rawMaterialId) ?? null) : null;
          })()}
          statuses={statuses}
          reasons={reasons}
        />
      )}
    </main>
  );
}
