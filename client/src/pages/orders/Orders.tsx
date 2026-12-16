import { useMemo, useState } from "react";
import { Skeleton } from "@/components/Skeleton";
import { Link, useLocation, useSearch } from "wouter";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { useRole } from "@/hooks/useRole";
import { SupplyBadge } from "@/pages/purchasing";
import {
  AlertOctagon,
  AlertTriangle,
  ClipboardList,
  Download,
  Factory,
  FlaskConical,
  Loader2,
  Lock,
  Plus,
  Printer,
  Search,
  Sparkles,
  Truck,
  X,
  Zap,
} from "lucide-react";
import { ProductName } from "@/components/ProductName";
import { FromShortagesDialog } from "./FromShortages";
import {
  downloadCsv,
  fmt,
  fmtDate,
  NamesDatalist,
  ProgressBar,
  ProgressLegend,
  RawInfo,
  SignedAs,
  StageChip,
  STAGE_LABEL,
  usePanelName,
} from "./shared";
import { ProblemDialog, ProducedButton } from "./OrderDetail";
import { ProductHover, useProductInfo } from "./ProductInfo";
import { printProductionSheet } from "./print";

type Tab = "zamowienia" | "produkcja" | "surowiec";

export default function Orders() {
  const search = useSearch();
  const initialTab = (new URLSearchParams(search).get("widok") as Tab) || "zamowienia";
  const [tab, setTab] = useState<Tab>(
    ["zamowienia", "produkcja", "surowiec"].includes(initialTab) ? initialTab : "zamowienia"
  );
  return (
    <main className="sales-page orders-page">
      <header className="sales-head">
        <div>
          <h1>Zamówienia</h1>
          <p>
            Zamówienia towaru dla produkcji – całe zapotrzebowanie na Amazon, rozdzielone na FBA i
            FBM.
          </p>
        </div>
        <div className="sales-head-actions">
          <SignedAs />
        </div>
      </header>
      <NamesDatalist />
      <div className="seg pm-tabs" role="group">
        <button className={tab === "zamowienia" ? "on" : ""} onClick={() => setTab("zamowienia")}>
          <ClipboardList size={14} />
          Lista zamówień
        </button>
        <button className={tab === "produkcja" ? "on" : ""} onClick={() => setTab("produkcja")}>
          <Factory size={14} />
          Do produkcji – wszystkie pozycje
        </button>
        <button className={tab === "surowiec" ? "on" : ""} onClick={() => setTab("surowiec")}>
          <FlaskConical size={14} />
          Surowiec potrzebny na zamówienia
        </button>
      </div>
      {tab === "zamowienia" ? (
        <OrdersList />
      ) : tab === "produkcja" ? (
        <ProductionLines />
      ) : (
        <RawNeeds />
      )}
    </main>
  );
}

function OrdersList() {
  const { can, role } = useRole();
  const [, navigate] = useLocation();
  const [name] = usePanelName();
  const q = trpc.orders.list.useQuery();
  const [filter, setFilter] = useState<"open" | "done" | "archive" | "all">("open");
  const [text, setText] = useState("");
  const [fromShortages, setFromShortages] = useState(false);
  const create = trpc.orders.create.useMutation({
    onSuccess: r => {
      navigate(`/zamowienia/${r.id}`);
    },
    onError: e => toast.error(e.message),
  });
  const all = q.data ?? [];
  const wbText = (o: (typeof all)[number]) =>
    [
      o.waybills.fba?.number,
      o.waybills.fba?.fileName,
      o.waybills.dhl?.number,
      o.waybills.dhl?.fileName,
    ]
      .filter(Boolean)
      .join(" ");
  const list = useMemo(
    () =>
      all.filter(
        o =>
          (filter === "archive"
            ? !!o.archivedAt
            : !o.archivedAt &&
              (filter === "all" ||
                (filter === "open" ? o.stage !== "wyslane" : o.stage === "wyslane"))) &&
          (!text.trim() ||
            `${o.title} ${o.createdBy ?? ""} ${wbText(o)}`
              .toLocaleLowerCase("pl-PL")
              .includes(text.trim().toLocaleLowerCase("pl-PL")))
      ),
    [all, filter, text]
  );
  const live = all.filter(o => !o.archivedAt);
  const counts = {
    open: live.filter(o => o.stage !== "wyslane").length,
    done: live.filter(o => o.stage === "wyslane").length,
    archive: all.length - live.length,
    problems: live.reduce((s, o) => s + o.problemCount, 0),
  };
  const exportList = () =>
    downloadCsv(`zamowienia-${new Date().toISOString().slice(0, 10)}.csv`, [
      [
        "Zamówienie",
        "Etap",
        "Założył(a)",
        "Utworzono",
        "Wysłano do produkcji",
        "Pozycji",
        "Szt. FBA",
        "Szt. FBM",
        "Razem szt.",
        "Wyprodukowano szt.",
        "Gotowe %",
        "Da się zrobić z surowca %",
        "Brak surowca %",
        "Zgłoszone braki",
      ],
      ...list.map(o => [
        o.title,
        STAGE_LABEL[o.stage],
        o.createdBy,
        fmtDate(o.createdAt),
        fmtDate(o.sentAt),
        o.lineCount,
        o.qtyFba,
        o.qtyFbm,
        o.qtyFba + o.qtyFbm,
        o.progress.produced,
        String(o.progress.producedPct).replace(".", ","),
        String(o.progress.possiblePct).replace(".", ","),
        String(o.progress.missingPct).replace(".", ","),
        o.problemCount,
      ]),
    ]);

  return (
    <>
      <div className="sales-filters">
        <div className="sales-search">
          <Search size={15} />
          <input
            value={text}
            onChange={e => setText(e.target.value)}
            placeholder="Szukaj: nazwa zamówienia, osoba…"
          />
          {text && (
            <button onClick={() => setText("")} aria-label="Wyczyść">
              <X size={13} />
            </button>
          )}
        </div>
        <div className="seg" role="group" aria-label="Filtr">
          <button className={filter === "open" ? "on" : ""} onClick={() => setFilter("open")}>
            W toku ({counts.open})
          </button>
          <button className={filter === "done" ? "on" : ""} onClick={() => setFilter("done")}>
            Zakończone ({counts.done})
          </button>
          <button className={filter === "archive" ? "on" : ""} onClick={() => setFilter("archive")}>
            Archiwum ({counts.archive})
          </button>
          <button className={filter === "all" ? "on" : ""} onClick={() => setFilter("all")}>
            Wszystkie bez archiwum
          </button>
        </div>
        <button className="sc-chip" onClick={exportList} disabled={!list.length}>
          <Download size={14} />
          Eksport CSV
        </button>
        <span className="filters-spacer" />
        {can(["biuro"]) ? (
          <>
            <button className="sc-chip" onClick={() => setFromShortages(true)}>
              <Sparkles size={14} />
              Nowe z braków
            </button>
            <button
              className="button primary small"
              disabled={create.isPending}
              onClick={() => create.mutate({ createdBy: name || null })}
            >
              <Plus size={14} />
              Nowe zamówienie
            </button>
          </>
        ) : (
          <span className="role-note">
            <Lock size={13} />
            Podgląd: {role} – zamówienia zakłada biuro
          </span>
        )}
      </div>
      <ProgressLegend />
      <section className="sc-widget sales-table-wrap">
        {q.isLoading ? (
          <Skeleton />
        ) : (
          <div className="table-scroll sticky-head">
            <table className="sales-table ord-table m-cards">
              <thead>
                <tr>
                  <th>Zamówienie</th>
                  <th>Etap</th>
                  <th className="num">Pozycji</th>
                  <th className="num">
                    Na FBA<small className="th-sub">szt.</small>
                  </th>
                  <th className="num">
                    Na FBM<small className="th-sub">szt.</small>
                  </th>
                  <th className="num">
                    Razem<small className="th-sub">szt.</small>
                  </th>
                  <th>
                    Postęp<small className="th-sub">gotowe · możliwe z surowca · brak</small>
                  </th>
                  <th>Uwagi</th>
                </tr>
              </thead>
              <tbody>
                {list.map(o => (
                  <tr
                    key={o.id}
                    onClick={() => navigate(`/zamowienia/${o.id}`)}
                    tabIndex={0}
                    onKeyDown={e => {
                      if (e.key === "Enter") navigate(`/zamowienia/${o.id}`);
                    }}
                  >
                    <td>
                      <Link
                        href={`/zamowienia/${o.id}`}
                        className="prod-name ord-link"
                        onClick={e => e.stopPropagation()}
                      >
                        {o.title}
                      </Link>
                      <small className="prod-ean">
                        {o.createdBy ? `${o.createdBy} · ` : ""}utworzono {fmtDate(o.createdAt)}
                        {o.sentAt ? ` · do produkcji ${fmtDate(o.sentAt)}` : ""}
                      </small>
                    </td>
                    <td>
                      <StageChip stage={o.stage} />
                    </td>
                    <td className="num">{o.lineCount}</td>
                    <td className="num">{fmt(o.qtyFba)}</td>
                    <td className="num">{fmt(o.qtyFbm)}</td>
                    <td className="num strong">{fmt(o.qtyFba + o.qtyFbm)}</td>
                    <td className="prog-cell">
                      {o.lineCount ? (
                        <ProgressBar p={o.progress} />
                      ) : (
                        <span className="muted">brak pozycji</span>
                      )}
                    </td>
                    <td>
                      <div className="ord-flags">
                        {o.problemCount > 0 && (
                          <span
                            className="flag bad"
                            title="Produkcja zgłosiła brak – trzeba zdecydować (korekta, czekamy, usunięcie)"
                          >
                            <AlertOctagon size={11} />
                            Braki z produkcji: {o.problemCount}
                          </span>
                        )}
                        {o.warningCount - o.problemCount > 0 && (
                          <span
                            className="flag warn"
                            title="Pozycje z „Nie zamawiamy” albo z uwagami zakupów do surowca"
                          >
                            <AlertTriangle size={11} />
                            {o.warningCount - o.problemCount} z uwagami
                          </span>
                        )}
                        {o.mmPending > 0 && (
                          <span
                            className="flag mm"
                            title="Pozycje na FBA bez zaznaczonego MM (przesunięcia magazynowego)"
                          >
                            MM do zrobienia: {o.mmPending}
                          </span>
                        )}
                        {!o.warningCount && !o.mmPending && !o.problemCount && (
                          <span className="muted">—</span>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!list.length && (
              <div className="sc-empty">
                {all.length
                  ? "Brak zamówień dla wybranego filtra."
                  : "Nie ma jeszcze zamówień. Kliknij „Nowe zamówienie” albo „Nowe z braków”."}
              </div>
            )}
          </div>
        )}
      </section>
      {fromShortages && (
        <FromShortagesDialog
          existingProductIds={[]}
          busy={create.isPending}
          onClose={() => setFromShortages(false)}
          onAdd={lines => create.mutate({ createdBy: name || null, lines })}
        />
      )}
    </>
  );
}

function ProductionLines() {
  const { can } = useRole();
  const info = useProductInfo();
  const q = trpc.orders.productionLines.useQuery();
  const [onlyOpen, setOnlyOpen] = useState(true);
  const [text, setText] = useState("");
  const [problemFor, setProblemFor] = useState<NonNullable<typeof q.data>["lines"][number] | null>(
    null
  );
  const rows = (q.data?.lines ?? [])
    .filter(
      l =>
        (!onlyOpen || ["do_produkcji", "w_produkcji"].includes(l.stage)) &&
        (!text.trim() ||
          `${l.product?.namePl ?? ""} ${l.product?.ean ?? ""} ${l.order.title}`
            .toLocaleLowerCase("pl-PL")
            .includes(text.trim().toLocaleLowerCase("pl-PL")))
    )
    .sort(
      (a, b) =>
        Number(b.priority) - Number(a.priority) ||
        Number(!!b.problemReason) - Number(!!a.problemReason) ||
        new Date(a.order.sentAt ?? 0).getTime() - new Date(b.order.sentAt ?? 0).getTime() ||
        a.position - b.position
    );
  return (
    <>
      <div className="sales-filters">
        <div className="sales-search">
          <Search size={15} />
          <input
            value={text}
            onChange={e => setText(e.target.value)}
            placeholder="Szukaj produktu lub zamówienia…"
          />
        </div>
        <label className="sales-check">
          <input type="checkbox" checked={onlyOpen} onChange={e => setOnlyOpen(e.target.checked)} />
          Tylko jeszcze niewyprodukowane
        </label>
        <span className="sc-muted small">
          Kolejność: priorytety, potem najstarsze zamówienia. Wykonanie wpisujesz partiami – pozycja
          nie musi być zrobiona w jeden dzień.
        </span>
        <button
          className="sc-chip print-btn"
          disabled={!rows.length}
          onClick={() =>
            printProductionSheet({
              title: "Do produkcji – wszystkie pozycje",
              subtitle: `${rows.length} pozycji z ${new Set(rows.map(r => r.orderId)).size} zamówień${onlyOpen ? " · tylko niewyprodukowane" : ""}`,
              lines: rows.map(r => ({ ...r, orderTitle: r.order.title })),
              showOrder: true,
              who: (() => {
                try {
                  return localStorage.getItem("panelName");
                } catch {
                  return null;
                }
              })(),
            })
          }
        >
          <Printer size={14} />
          Drukuj listę
        </button>
      </div>
      <section className="sc-widget sales-table-wrap">
        {q.isLoading ? (
          <Skeleton />
        ) : (
          <div className="table-scroll sticky-head">
            <table className="sales-table ord-lines m-cards">
              <thead>
                <tr>
                  <th>Produkt</th>
                  <th>Zamówienie</th>
                  <th className="num">
                    Do zrobienia<small className="th-sub">FBA + FBM</small>
                  </th>
                  <th>Surowiec</th>
                  <th>Etap</th>
                  <th>Termin</th>
                  <th>Wykonano</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(l => (
                  <tr
                    key={l.id}
                    className={`no-click ${l.priority ? "urgent" : ""} ${l.problemReason ? "has-problem" : ""}`}
                  >
                    <td>
                      {l.priority && (
                        <span className="urgent-chip">
                          <Zap size={10} />
                          PILNE
                        </span>
                      )}
                      {l.product ? (
                        <ProductHover productId={l.product.id} ean={l.product.ean} info={info}>
                          <ProductName
                            pl={l.product.namePl}
                            de={l.product.nameDe}
                            ean={l.product.ean}
                          />
                        </ProductHover>
                      ) : null}
                      {l.problemReason && (
                        <div className="problem-inline small">
                          <AlertOctagon size={12} />
                          Brak: {l.problemReason}
                        </div>
                      )}
                    </td>
                    <td>
                      <Link href={`/zamowienia/${l.orderId}`} className="ord-link">
                        {l.order.title}
                      </Link>
                    </td>
                    <td className="num strong">
                      {fmt(l.total)}
                      <small className="prod-ean">
                        {fmt(l.qtyFba)} + {fmt(l.qtyFbm)}
                      </small>
                    </td>
                    <td>
                      <RawInfo line={l} />
                    </td>
                    <td>
                      <StageChip stage={l.stage} />
                    </td>
                    <td>
                      {l.plannedDate ? fmtDate(l.plannedDate) : <span className="muted">—</span>}
                    </td>
                    <td>
                      <div className="produced-cell">
                        <span>
                          <b>{fmt(l.producedQty)}</b> / {fmt(l.total)}
                        </span>
                        {can(["biuro", "produkcja"]) && (
                          <>
                            <ProducedButton line={l} />
                            {!l.problemReason && (
                              <button
                                className="sc-chip tiny warn"
                                onClick={() => setProblemFor(l)}
                              >
                                <AlertOctagon size={11} />
                                Zgłoś brak
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!rows.length && <div className="sc-empty">Brak pozycji u produkcji.</div>}
          </div>
        )}
      </section>
      {problemFor && (
        <ProblemDialog
          line={problemFor}
          reasons={q.data?.problemReasons ?? []}
          onClose={() => setProblemFor(null)}
        />
      )}
    </>
  );
}

function RawNeeds() {
  const q = trpc.orders.rawNeeds.useQuery();
  const statusesQ = trpc.products.list.useQuery();
  const statuses = statusesQ.data?.supplyStatuses ?? [];
  const rows = q.data?.rows ?? [];
  const missing = rows.filter(r => (r.missingKg ?? 0) > 0);
  const salesByRaw = useMemo(() => {
    const m = new Map<number, { szt: number; kg: number }>();
    for (const p of statusesQ.data?.products ?? []) {
      if (!p.rawMaterialId || p.salesFba30 == null || p.status !== "active") continue;
      const e = m.get(p.rawMaterialId) ?? { szt: 0, kg: 0 };
      const n = p.salesFba30 + (p.salesFbm30 ?? 0);
      e.szt += n;
      e.kg += (n * (p.unitWeightG ?? 0)) / 1000;
      m.set(p.rawMaterialId, e);
    }
    return m;
  }, [statusesQ.data]);
  return (
    <>
      <div className="raw-kpis">
        <div className="raw-kpi static warn">
          <b>
            {missing.length +
              rows.filter(r => r.problems.length && !((r.missingKg ?? 0) > 0)).length}
          </b>
          <span>
            surowców, których brakuje na otwarte zamówienia (w tym zgłoszone przez produkcję)
          </span>
        </div>
        <div className="raw-kpi static">
          <b>
            {fmt(
              missing.reduce((s, r) => s + (r.missingKg ?? 0), 0),
              1
            )}{" "}
            kg
          </b>
          <span>łącznie brakuje</span>
        </div>
        <div className="raw-kpi static">
          <b>{rows.filter(r => r.stockKg == null).length}</b>
          <span>bez wpisanego stanu – nie wiadomo, czy wystarczy</span>
        </div>
      </div>
      <section className="sc-widget sales-table-wrap">
        {q.isLoading ? (
          <Skeleton />
        ) : (
          <div className="table-scroll sticky-head">
            <table className="sales-table raw-needs m-cards">
              <thead>
                <tr>
                  <th>Surowiec</th>
                  <th className="num">
                    Sprzedaż 30 dni<small className="th-sub">produkty z surowca</small>
                  </th>
                  <th className="num">
                    Potrzeba<small className="th-sub">na wszystkie otwarte zamówienia</small>
                  </th>
                  <th className="num">
                    w tym u produkcji<small className="th-sub">bez szkiców</small>
                  </th>
                  <th className="num">Na stanie</th>
                  <th className="num">Brakuje</th>
                  <th>Dostępność (zakupy)</th>
                  <th>Na co potrzebne</th>
                  <th>
                    <span className="sr-only">Zaznacz</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map(r => (
                  <tr key={r.rawId} className="no-click">
                    <td>
                      <span className="raw-name">{r.name}</span>
                      {r.problems.length > 0 && (
                        <div className="prod-problem-box">
                          {r.problems.map((pp, i) => (
                            <div key={i}>
                              <AlertOctagon size={12} />
                              <span>
                                <b>Brak zgłoszony przez produkcję:</b> {pp.reason}
                                {pp.qty ? ` – ${fmt(pp.qty)} szt.` : ""}
                                <small>
                                  {pp.productName} · {pp.orderTitle}
                                  {pp.by ? ` · ${pp.by}` : ""}
                                </small>
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </td>
                    <td className="num">
                      {(() => {
                        const so = salesByRaw.get(r.rawId);
                        return so ? (
                          <>
                            <b>{fmt(so.szt)} szt.</b>
                            <small className="prod-ean">≈ {fmt(so.kg, 0)} kg</small>
                          </>
                        ) : (
                          <span className="muted">—</span>
                        );
                      })()}
                    </td>
                    <td className="num strong">{fmt(r.needKg, 1)} kg</td>
                    <td className="num">{fmt(r.needSentKg, 1)} kg</td>
                    <td className="num">
                      {r.stockKg == null ? (
                        <span className="warn-txt">nie wpisano</span>
                      ) : (
                        `${fmt(r.stockKg, 1)} kg`
                      )}
                    </td>
                    <td
                      className={`num ${(r.missingKg ?? 0) > 0 || r.problems.length ? "cov-bad" : "cov-ok"}`}
                    >
                      {r.missingKg == null
                        ? "?"
                        : r.missingKg > 0
                          ? `${fmt(r.missingKg, 1)} kg`
                          : r.problems.length
                            ? "brak wg produkcji"
                            : "wystarczy"}
                    </td>
                    <td>
                      {r.supplyStatus ? (
                        <SupplyBadge raw={r} statuses={statuses} />
                      ) : (
                        <span className="muted">bez uwag</span>
                      )}
                    </td>
                    <td>
                      <ul className="need-items">
                        {r.items.map((i, k) => (
                          <li key={k}>
                            <b>{i.productName}</b> – {fmt(i.remaining)} szt. = {fmt(i.needKg, 1)} kg
                            <small>
                              {i.orderTitle}
                              {i.draft ? " (szkic)" : ""}
                            </small>
                          </li>
                        ))}
                      </ul>
                    </td>
                    <td>
                      <Link
                        href={`/sprzedaz?tab=surowce&q=${encodeURIComponent(r.name)}`}
                        className="sc-chip tiny open-raw"
                      >
                        Otwórz surowiec →
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!rows.length && (
              <div className="sc-empty">Brak otwartych zamówień z surowcem do policzenia.</div>
            )}
          </div>
        )}
      </section>
      {!!q.data?.noData.length && (
        <p className="raw-foot">
          Nie policzono ({q.data.noData.length}):{" "}
          {q.data.noData.map(n => `${n.productName} (${n.reason})`).join(", ")}. Uzupełnij wagę lub
          surowiec w Menedżerze produktów.
        </p>
      )}
    </>
  );
}
