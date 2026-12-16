import { useMemo, useRef, useState } from "react";
import { trpc } from "@/lib/trpc";
import { CatPair, Coverage } from "@/pages/Sales";
import { Ban, FlaskConical } from "lucide-react";

const MON = ["sty", "lut", "mar", "kwi", "maj", "cze", "lip", "sie", "wrz", "paź", "lis", "gru"];
const monthShort = (m?: string) => (m ? (MON[Number(m.split("-")[1]) - 1] ?? m) : "");
const fmt = (n: number | null | undefined, d = 0) =>
  n == null ? "—" : n.toLocaleString("pl-PL", { maximumFractionDigits: d });

/** Dane sprzedaży i stanów po EAN (z arkusza „Braki”) + dane produktu (surowiec, wstrzymanie, trend). */
export function useProductInfo() {
  const salesQ = trpc.sales.products.useQuery(undefined, { staleTime: 60_000 });
  const prodQ = trpc.products.list.useQuery(undefined, { staleTime: 60_000 });
  return useMemo(() => {
    const sales = new Map((salesQ.data?.products ?? []).map(p => [p.ean, p]));
    const prods = new Map((prodQ.data?.products ?? []).map(p => [p.id, p]));
    return { sales, prods, months: prodQ.data?.months ?? [], day: salesQ.data?.latestDay ?? null };
  }, [salesQ.data, prodQ.data]);
}
export type ProductInfoData = ReturnType<typeof useProductInfo>;

/** Krótka linijka do listy wyszukiwania: stan i sprzedaż. */
export function InfoLine({ ean, info }: { ean: string; info: ProductInfoData }) {
  const s = info.sales.get(ean);
  if (!s) return <span className="info-line muted">brak w danych sprzedaży</span>;
  return (
    <span className="info-line">
      <span title="Dostępne na Amazonie (+ w drodze)">
        FBA <b>{fmt(s.availFba)}</b>
        {s.inboundFba ? ` +${fmt(s.inboundFba)}` : ""}
      </span>
      <span title="Stan w naszym magazynie">
        mag. <b>{fmt(s.stockFbm)}</b>
      </span>
      <span title="Sprzedaż z ostatnich 30 dni">
        30 dni: <b>{fmt(s.salesTotal30)}</b>
      </span>
      {s.fbmDecision === "Zamówić" && <span className="il-act">zamówić {fmt(s.fbmToOrder)}</span>}
      {s.fbaDecision === "Wysłać" && <span className="il-act fba">na FBA {fmt(s.fbaToShip)}</span>}
    </span>
  );
}

/** Karta z informacjami o produkcie – jak w module Sprzedaż, w skrócie. */
export function ProductInfoCard({
  productId,
  ean,
  info,
}: {
  productId: number;
  ean: string;
  info: ProductInfoData;
}) {
  const s = info.sales.get(ean);
  const p = info.prods.get(productId);
  const spark = p?.spark ?? null;
  const max = spark ? Math.max(...spark, 1) : 1;
  return (
    <div className="pinfo">
      <div className="pinfo-head">
        <b>{p?.namePl || s?.namePl || ean}</b>
        {s && <CatPair fba={s.catFba} fbm={s.catFbm} />}
      </div>
      {p?.orderBlocked && (
        <div className="block-chip pinfo-block">
          <Ban size={11} />
          Nie zamawiamy{p.orderBlockReason ? `: ${p.orderBlockReason}` : ""}
        </div>
      )}
      {s ? (
        <>
          <div className="pinfo-grid">
            <div>
              <span>Sprzedaż 30 dni</span>
              <b>{fmt(s.salesTotal30)}</b>
              <small>
                FBA {fmt(s.salesFba30)} · FBM {fmt(s.salesFbm30)}
              </small>
            </div>
            <div>
              <span>Średnio dziennie</span>
              <b>{fmt(s.dailyFba + s.dailyFbm, 1)}</b>
              <small>
                {s.delta7 != null
                  ? `zmiana od tyg.: ${s.delta7 > 0 ? "+" : ""}${fmt(s.delta7)}`
                  : "zmiana od tyg.: —"}
              </small>
            </div>
            <div>
              <span>FBA – na Amazonie</span>
              <b>{fmt(s.availFba)}</b>
              <small>
                w drodze {fmt(s.inboundFba)} · zapas{" "}
                <Coverage days={s.coverageFbaWithInbound} warn={s.fbaDecision === "Wysłać"} />
              </small>
            </div>
            <div>
              <span>Nasz magazyn</span>
              <b>{fmt(s.stockFbm)}</b>
              <small>
                zapas <Coverage days={s.coverageFbm} warn={s.fbmDecision === "Zamówić"} />
              </small>
            </div>
          </div>
          <div className="pinfo-todo">
            {s.fbaDecision === "Wysłać" ? (
              <span className="decision act">Wysłać na FBA: {fmt(s.fbaToShip)} szt.</span>
            ) : (
              <span className="decision ok">FBA: nie trzeba wysyłać</span>
            )}
            {s.fbmDecision === "Zamówić" ? (
              <span className="decision act">Zamówić do magazynu: {fmt(s.fbmToOrder)} szt.</span>
            ) : (
              <span className="decision ok">Magazyn: nie trzeba zamawiać</span>
            )}
          </div>
        </>
      ) : (
        <p className="sc-muted small">Brak tego produktu w danych sprzedaży (arkusz „Braki”).</p>
      )}
      {p?.rawMaterial && (
        <div className="pinfo-raw">
          <FlaskConical size={12} />
          Surowiec <b>{p.rawMaterial.name}</b>:{" "}
          {p.rawMaterial.stockKg == null ? (
            <span className="warn-txt">stan niewpisany</span>
          ) : (
            <>
              {fmt(p.rawMaterial.stockKg, 1)} kg · starczy na <b>{fmt(p.unitsFromRaw)} szt.</b>
            </>
          )}
        </div>
      )}
      {spark && (
        <div className="pinfo-spark" title="Sprzedaż miesięczna – ostatnie miesiące">
          {spark.map((v, i) => {
            const prev = i ? spark[i - 1] : null;
            const ch = prev ? Math.round(((v - prev) / prev) * 100) : null;
            return (
              <div
                key={i}
                className="ps-col"
                title={`${monthShort(info.months[i])}: ${fmt(v)} szt.${ch == null ? "" : ` (${ch > 0 ? "+" : ""}${ch}% m/m)`}`}
              >
                <span className="ps-val">
                  {v >= 1000
                    ? `${(v / 1000).toLocaleString("pl-PL", { maximumFractionDigits: 1 })}k`
                    : fmt(v)}
                </span>
                <span className="ps-bar">
                  <i
                    style={{ height: `${Math.max(6, (v / max) * 100)}%` }}
                    className={i === spark.length - 1 ? "last" : ""}
                  />
                </span>
                <span className="ps-mon">{monthShort(info.months[i])}</span>
                <span
                  className={`ps-ch ${ch == null ? "" : ch >= 5 ? "up" : ch <= -5 ? "down" : "flat"}`}
                >
                  {ch == null ? "·" : `${ch > 0 ? "▲" : ch < 0 ? "▼" : ""}${Math.abs(ch)}%`}
                </span>
              </div>
            );
          })}
          <small>
            sprzedaż miesięczna
            <br />
            ▲▼ zmiana m/m
          </small>
        </div>
      )}
      {info.day && (
        <small className="pinfo-foot">
          Dane sprzedaży: {new Date(`${info.day}T00:00:00`).toLocaleDateString("pl-PL")}
        </small>
      )}
    </div>
  );
}

/** Najechanie na nazwę produktu pokazuje kartę z informacjami (pozycjonowaną przy kursorze). */
export function ProductHover({
  productId,
  ean,
  info,
  children,
}: {
  productId: number;
  ean: string;
  info: ProductInfoData;
  children: React.ReactNode;
}) {
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const timer = useRef<number | null>(null);
  const show = (e: React.MouseEvent) => {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      const w = 340,
        h = 330;
      const x = Math.min(window.innerWidth - w - 12, r.right + 12);
      const y = Math.max(12, Math.min(window.innerHeight - h - 12, r.top - 20));
      setPos({ x, y });
    }, 250);
  };
  const hide = () => {
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setPos(null), 120);
  };
  return (
    <span className="phover" onMouseEnter={show} onMouseLeave={hide}>
      {children}
      {pos && (
        <div
          className="phover-card"
          style={{ left: pos.x, top: pos.y }}
          onMouseEnter={() => {
            if (timer.current) window.clearTimeout(timer.current);
          }}
          onMouseLeave={hide}
        >
          <ProductInfoCard productId={productId} ean={ean} info={info} />
        </div>
      )}
    </span>
  );
}
