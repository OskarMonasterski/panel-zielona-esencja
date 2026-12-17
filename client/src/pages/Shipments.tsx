import { PackStatsButton } from "@/components/PackTimer";
import { useEffect, useState } from "react";
import { Skeleton } from "@/components/Skeleton";
import { Link, useLocation, useSearch } from "wouter";
import { toast } from "sonner";
import type { inferRouterOutputs } from "@trpc/server";
import type { AppRouter } from "../../../server/routers";
import { trpc } from "@/lib/trpc";
import { useRole } from "@/hooks/useRole";
import { usePanelName, useRequireName } from "@/pages/orders/shared";
import {
  AlertOctagon,
  AlertTriangle,
  Archive,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  FileWarning,
  Loader2,
  PackageCheck,
  Plus,
  Search,
  Truck,
} from "lucide-react";

type Out = inferRouterOutputs<AppRouter>["shipments"];
type ShipSum = Out["week"]["shipments"][number];

export const fmt = (n: number | null | undefined, d = 0) =>
  n == null ? "—" : n.toLocaleString("pl-PL", { maximumFractionDigits: d });
export const iso = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const DOW = ["nd", "pon", "wt", "śr", "czw", "pt", "sob"];
const DOW_LONG = ["niedziela", "poniedziałek", "wtorek", "środa", "czwartek", "piątek", "sobota"];
export const dayLabel = (s: string) => {
  const d = new Date(`${s}T00:00:00`);
  return `${DOW[d.getDay()]} ${d.toLocaleDateString("pl-PL", { day: "2-digit", month: "2-digit" })}`;
};
export const longDay = (s: string) => {
  const d = new Date(`${s}T00:00:00`);
  return `${DOW_LONG[d.getDay()]}, ${d.toLocaleDateString("pl-PL", { day: "numeric", month: "long" })}`;
};
const mondayOf = (d: Date) => {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
  return x;
};
export const nextWorkday = (d = new Date()) => {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  while (x.getDay() === 0 || x.getDay() === 6) x.setDate(x.getDate() + 1);
  return iso(x);
};
export const SHIP_STATUS: Record<string, { label: string; cls: string }> = {
  zaplanowana: { label: "Do spakowania", cls: "st-plan" },
  w_trakcie: { label: "W pakowaniu", cls: "st-prog" },
  spakowana: { label: "Spakowana", cls: "st-done" },
  wyslana: { label: "Wyjechała", cls: "st-sent" },
  brak: { label: "Brak towaru", cls: "st-brak" },
};

/**
 * Przyjęcie z produkcji: produkcja oznacza „Wysłane na magazyn”, a magazyn tutaj potwierdza „Przyjęte na magazynie”
 * (bez wchodzenia w Zamówienia). Pokazuje się tylko, gdy coś czeka.
 */
function ReceiveFromProduction() {
  const { can } = useRole();
  const canReceive = can(["biuro", "magazyn"]);
  const requireName = useRequireName();
  const utils = trpc.useUtils();
  const q = trpc.orders.toReceive.useQuery(undefined, { refetchInterval: 60_000 });
  const m = trpc.orders.setStage.useMutation({
    onSuccess: (_r, v) => {
      toast.success(
        v.lineIds.length === 1 ? "Przyjęte na magazynie" : `Przyjęto ${v.lineIds.length} pozycji`
      );
      utils.orders.invalidate();
    },
    onError: e => toast.error(e.message),
  });
  const list = q.data ?? [];
  if (!list.length) return null;
  const byOrder = new Map<number, typeof list>();
  for (const l of list) byOrder.set(l.orderId, [...(byOrder.get(l.orderId) ?? []), l]);
  const receive = (lineIds: number[]) => {
    const who = requireName();
    if (who) m.mutate({ lineIds, stage: "przyjete", who });
  };
  return (
    <section className="sc-widget receive-box">
      <h3>
        <PackageCheck size={16} />
        Do przyjęcia z produkcji <span className="receive-count">{list.length}</span>
      </h3>
      <p className="sc-muted small">
        Produkcja wysłała to na magazyn. Gdy towar dotrze i się zgadza – „Przyjęte”.
      </p>
      {Array.from(byOrder.entries()).map(([orderId, lines]) => (
        <div key={orderId} className="receive-order">
          <div className="receive-order-head">
            <b>{lines[0].orderTitle}</b>
            {canReceive && lines.length > 1 && (
              <button
                className="sc-chip"
                disabled={m.isPending}
                onClick={() => receive(lines.map(l => l.id))}
              >
                <Check size={13} /> Przyjmij wszystko ({lines.length})
              </button>
            )}
          </div>
          <ul>
            {lines.map(l => (
              <li key={l.id}>
                {l.priority && <span className="urgent-btn on small-urgent">PILNE</span>}
                <span className="receive-name">{l.product?.namePl ?? "?"}</span>
                <small>EAN {l.product?.ean}</small>
                <span className="receive-qty">{fmt(l.producedQty || l.qty)} szt.</span>
                {canReceive && (
                  <button
                    className="button primary small"
                    disabled={m.isPending}
                    onClick={() => receive([l.id])}
                  >
                    <Check size={13} /> Przyjęte
                  </button>
                )}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}

export default function Shipments() {
  const search = useSearch();
  const [, navigate] = useLocation();
  const { can } = useRole();
  const isBiuro = can(["biuro"]);
  const [name] = usePanelName();
  const [tab, setTab] = useState<"plan" | "archiwum">("plan");
  const [weekStart, setWeekStart] = useState(() => mondayOf(new Date(`${nextWorkday()}T00:00:00`)));
  const [selected, setSelected] = useState(nextWorkday());
  useEffect(() => {
    const s = new URLSearchParams(search);
    const d = s.get("dzien");
    if (d && /^\d{4}-\d{2}-\d{2}$/.test(d)) {
      setSelected(d);
      setWeekStart(mondayOf(new Date(`${d}T00:00:00`)));
      setTab("plan");
    }
  }, [search]);
  const from = iso(weekStart);
  const toD = new Date(weekStart);
  toD.setDate(toD.getDate() + 4);
  const to = iso(toD);
  const week = trpc.shipments.week.useQuery({ from, to }, { refetchInterval: 30_000 });
  const stats = trpc.shipments.stats.useQuery(undefined, { refetchInterval: 60_000 });
  const overdue = trpc.shipments.overdue.useQuery();
  const create = trpc.shipments.create.useMutation({
    onSuccess: r => navigate(`/wysylki/${r.id}`),
    onError: e => toast.error(e.message),
  });
  const shift = (n: number) => {
    const d = new Date(weekStart);
    d.setDate(d.getDate() + 7 * n);
    setWeekStart(d);
    setSelected(iso(d));
  };
  const thisWeek = () => {
    setWeekStart(mondayOf(new Date(`${nextWorkday()}T00:00:00`)));
    setSelected(nextWorkday());
  };
  const today = iso(new Date());
  const dayInfo = week.data?.days.find(d => d.date === selected);
  const dayShips = (week.data?.shipments ?? []).filter(s => s.departureDate === selected);
  const newShipment = (date: string) => create.mutate({ departureDate: date, who: name || null });

  return (
    <main className="sales-page shipments-page">
      <header className="sales-head">
        <div>
          <h1>Wysyłki na Amazon (FBA)</h1>
        </div>
        <div className="sales-head-actions">
          {isBiuro && (
            <button
              className="button primary small"
              disabled={create.isPending}
              onClick={() => newShipment(selected >= today ? selected : nextWorkday())}
            >
              <Plus size={14} />
              Nowa wysyłka
            </button>
          )}
        </div>
      </header>

      <div className="ship-stats">
        <div>
          <span>Spakowane kartony dziś</span>
          <b>{fmt(stats.data?.today)}</b>
        </div>
        <div>
          <span>W tym tygodniu</span>
          <b>{fmt(stats.data?.week)}</b>
        </div>
        <div>
          <span>W tym miesiącu</span>
          <b>{fmt(stats.data?.month)}</b>
        </div>
        <div className="ship-stats-btn">
          <PackStatsButton />
        </div>
        {(overdue.data?.length ?? 0) > 0 && (
          <Link href={`/wysylki/${overdue.data![0].id}`} className="ship-overdue">
            <AlertTriangle size={15} />
            <span>
              <b>{overdue.data!.length}</b>{" "}
              {overdue.data!.length === 1
                ? "wysyłka z minionego dnia nie wyjechała"
                : "wysyłek z minionych dni nie wyjechało"}
            </span>
            <small>{overdue.data!.map(o => o.title).join(", ")}</small>
          </Link>
        )}
      </div>

      <ReceiveFromProduction />

      <div className="seg pm-tabs" role="group">
        <button className={tab === "plan" ? "on" : ""} onClick={() => setTab("plan")}>
          <CalendarDays size={14} />
          Plan wyjazdów
        </button>
        <button className={tab === "archiwum" ? "on" : ""} onClick={() => setTab("archiwum")}>
          <Archive size={14} />
          Archiwum
        </button>
      </div>

      {tab === "plan" ? (
        <>
          <div className="ship-weeknav">
            <button
              className="sc-icon-btn"
              onClick={() => shift(-1)}
              aria-label="Poprzedni tydzień"
            >
              <ChevronLeft size={16} />
            </button>
            <b>
              {new Date(`${from}T00:00:00`).toLocaleDateString("pl-PL", {
                day: "numeric",
                month: "long",
              })}{" "}
              –{" "}
              {new Date(`${to}T00:00:00`).toLocaleDateString("pl-PL", {
                day: "numeric",
                month: "long",
              })}
            </b>
            <button className="sc-icon-btn" onClick={() => shift(1)} aria-label="Następny tydzień">
              <ChevronRight size={16} />
            </button>
            <button className="link-btn" onClick={thisWeek}>
              bieżący tydzień
            </button>
          </div>
          <div className="ship-days">
            {(week.data?.days ?? []).map(d => (
              <DayCard
                key={d.date}
                d={d}
                on={d.date === selected}
                today={d.date === today}
                past={d.date < today}
                onClick={() => setSelected(d.date)}
              />
            ))}
          </div>
          {dayInfo && (
            <DayPanel
              day={dayInfo}
              ships={dayShips}
              isBiuro={isBiuro}
              onNew={() => newShipment(dayInfo.date)}
              busy={create.isPending}
            />
          )}
          {week.isLoading && <Skeleton />}
        </>
      ) : (
        <ArchiveTab />
      )}
    </main>
  );
}

function DayCard({
  d,
  on,
  today,
  past,
  onClick,
}: {
  d: Out["week"]["days"][number];
  on: boolean;
  today: boolean;
  past: boolean;
  onClick: () => void;
}) {
  const fill = d.limit ? Math.min(100, (d.pallets / d.limit) * 100) : 0;
  const over = d.pallets > d.limit;
  return (
    <button
      className={`ship-day ${on ? "on" : ""} ${past ? "past" : ""} ${over ? "over" : ""}`}
      onClick={onClick}
    >
      <div className="sd-head">
        <b>{dayLabel(d.date)}</b>
        {today && <span className="sd-today">dziś</span>}
        {d.trucks > 1 && (
          <span className="sd-trucks">
            <Truck size={11} />×{d.trucks}
          </span>
        )}
      </div>
      <div className="sd-count">
        {d.count ? (
          <>
            {d.count} {d.count === 1 ? "wysyłka" : d.count < 5 ? "wysyłki" : "wysyłek"}
          </>
        ) : (
          <span className="muted">brak wysyłek</span>
        )}
        {d.problems > 0 && (
          <span className="sd-prob">
            <AlertOctagon size={11} />
            {d.problems}
          </span>
        )}
      </div>
      {d.cartons > 0 && (
        <div className="sd-cartons">
          Kartony: <b>{d.packed}</b> / {d.cartons} spakowane
        </div>
      )}
      <div
        className={`sd-bar ${over ? "over" : ""}`}
        title="Orientacyjne zapełnienie auta (kartony ÷ kartony na paletę)"
      >
        <i style={{ width: `${fill}%` }} />
      </div>
      <div className="sd-pallets">
        ≈ {fmt(d.pallets, 1)} / {d.limit} palet
        {d.shipped === d.count && d.count > 0 ? (
          <span className="sd-gone">
            <Check size={11} />
            wyjechało
          </span>
        ) : null}
      </div>
    </button>
  );
}

function DayPanel({
  day,
  ships,
  isBiuro,
  onNew,
  busy,
}: {
  day: Out["week"]["days"][number];
  ships: ShipSum[];
  isBiuro: boolean;
  onNew: () => void;
  busy: boolean;
}) {
  const utils = trpc.useUtils();
  const transport = trpc.shipments.setTransport.useMutation({
    onSuccess: () => {
      toast.success("Zapisano transport");
      utils.shipments.invalidate();
    },
    onError: e => toast.error(e.message),
  });
  const extra = day.trucks - (new Date(`${day.date}T00:00:00`).getDay() === 1 ? 2 : 1);
  return (
    <section className="sc-widget ship-panel">
      <div className="ship-panel-head">
        <div>
          <h2>{longDay(day.date)}</h2>
          <p className="sc-muted small">
            {day.trucks} {day.trucks === 1 ? "auto" : "auta"} · limit ≈ {day.limit} palet ·
            zaplanowano ≈ {fmt(day.pallets, 1)} palet ({day.cartons} kartonów)
            {day.pallets > day.limit ? " – może się nie zmieścić" : ""}
          </p>
        </div>
        <div className="ship-panel-actions">
          {isBiuro && (
            <span className="ship-extra">
              Dodatkowe auto:{" "}
              <button
                className="sc-icon-btn"
                disabled={extra <= 0}
                onClick={() => transport.mutate({ date: day.date, extra: Math.max(0, extra - 1) })}
                aria-label="Mniej aut"
              >
                −
              </button>
              <b>{extra}</b>
              <button
                className="sc-icon-btn"
                onClick={() => transport.mutate({ date: day.date, extra: extra + 1 })}
                aria-label="Więcej aut"
              >
                +
              </button>
            </span>
          )}
          {isBiuro && (
            <button className="sc-chip" disabled={busy} onClick={onNew}>
              <Plus size={14} />
              Nowa wysyłka na ten dzień
            </button>
          )}
        </div>
      </div>
      {ships.length ? (
        <div className="table-scroll">
          <ShipTable ships={ships} />
        </div>
      ) : (
        <div className="sc-empty">
          <Truck size={22} />
          <span>Na ten dzień nie ma jeszcze wysyłki.</span>
          {isBiuro && (
            <button className="button primary small" disabled={busy} onClick={onNew}>
              <Plus size={14} />
              Nowa wysyłka na ten dzień
            </button>
          )}
        </div>
      )}
    </section>
  );
}

function ShipTable({ ships, showDate }: { ships: ShipSum[]; showDate?: boolean }) {
  const [, navigate] = useLocation();
  return (
    <table className="sales-table ship-list m-cards">
      <thead>
        <tr>
          {showDate && <th>Wyjazd</th>}
          <th>Wysyłka</th>
          <th className="num">Produkty</th>
          <th>Kartony spakowane</th>
          <th className="num">≈ Palety</th>
          <th>MM</th>
          <th>Etykiety</th>
          <th>Status</th>
        </tr>
      </thead>
      <tbody>
        {ships.map(s => {
          const st = SHIP_STATUS[s.status];
          const pct = s.cartons ? Math.round((s.packed / s.cartons) * 100) : 0;
          return (
            <tr
              key={s.id}
              onClick={() => navigate(`/wysylki/${s.id}`)}
              tabIndex={0}
              onKeyDown={e => {
                if (e.key === "Enter") navigate(`/wysylki/${s.id}`);
              }}
            >
              {showDate && <td>{dayLabel(s.departureDate)}</td>}
              <td>
                <b className="ord-link">{s.title}</b>
                {s.createdBy && <small className="prod-ean">założył(a) {s.createdBy}</small>}
              </td>
              <td className="num">{s.itemCount}</td>
              <td>
                <div className="ship-mini">
                  <span className="ship-mini-bar">
                    <i style={{ width: `${pct}%` }} />
                  </span>
                  <b>{s.packed}</b> / {s.cartons}
                </div>
              </td>
              <td className="num">{fmt(s.pallets, 1)}</td>
              <td>
                {s.itemCount ? (
                  s.mmDone === s.itemCount ? (
                    <span className="decision ok">
                      <Check size={11} /> wszystkie
                    </span>
                  ) : (
                    <span className="small">
                      {s.mmDone} / {s.itemCount}
                    </span>
                  )
                ) : (
                  "—"
                )}
              </td>
              <td>
                {s.itemCount ? (
                  s.labelsMissing ? (
                    <span className="warn-txt small">
                      <FileWarning size={12} /> brakuje przy {s.labelsMissing}
                    </span>
                  ) : (
                    <span className="decision ok">
                      <Check size={11} /> komplet
                    </span>
                  )
                ) : (
                  "—"
                )}
              </td>
              <td>
                <span className={`ship-status ${st.cls}`}>{st.label}</span>
                {s.problems > 0 && <small className="warn-txt">braki: {s.problems}</small>}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function ArchiveTab() {
  const [text, setText] = useState("");
  const q = trpc.shipments.archive.useQuery({ q: text });
  return (
    <>
      <div className="sales-filters">
        <div className="sales-search">
          <Search size={15} />
          <input
            value={text}
            onChange={e => setText(e.target.value)}
            placeholder="Szukaj: produkt, EAN, numer FBA, nazwa wysyłki…"
          />
        </div>
        <span className="sc-muted small">
          Wysyłki, które wyjechały – razem z etykietami i historią.
        </span>
      </div>
      <section className="sc-widget sales-table-wrap">
        {q.isLoading ? (
          <Skeleton />
        ) : q.data?.length ? (
          <div className="table-scroll">
            <ShipTable ships={q.data} showDate />
          </div>
        ) : (
          <div className="sc-empty">Brak wysłanych wysyłek.</div>
        )}
      </section>
    </>
  );
}
