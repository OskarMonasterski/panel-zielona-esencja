import { useMemo } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useTheme } from "@/contexts/ThemeContext";
import { seriesColors } from "@/components/SalesTrendChart";

const MONTHS = ["sty", "lut", "mar", "kwi", "maj", "cze", "lip", "sie", "wrz", "paź", "lis", "gru"];
export const monthLabel = (m: string) => {
  const [y, mm] = m.split("-");
  return `${MONTHS[Number(mm) - 1]} ${y.slice(2)}`;
};
export const monthChanges = (vals: number[]) =>
  vals.map((v, i) =>
    i === 0 || !vals[i - 1] ? null : Math.round(((v - vals[i - 1]) / vals[i - 1]) * 1000) / 10
  );
export const pctTxt = (v: number | null) =>
  v == null
    ? "—"
    : `${v > 0 ? "+" : ""}${v.toLocaleString("pl-PL", { maximumFractionDigits: 0 })}%`;
export const pctCls = (v: number | null) =>
  v == null ? "flat" : v >= 5 ? "up" : v <= -5 ? "down" : "flat";
const fmt = (n: number) => n.toLocaleString("pl-PL");

/** Sprzedaż miesięczna FBA/FBM (słupki) + wiersz sumy i zmiany miesiąc do miesiąca. */
export function MonthlySalesChart({
  rows,
  height = 200,
}: {
  rows: Array<{ month: string; fba: number; fbm: number }>;
  height?: number;
}) {
  const { theme } = useTheme();
  const c = seriesColors(theme);
  const data = useMemo(() => {
    const totals = rows.map(m => m.fba + m.fbm);
    const ch = monthChanges(totals);
    return rows.map((m, i) => ({
      month: monthLabel(m.month),
      FBA: m.fba,
      FBM: m.fbm,
      total: totals[i],
      change: ch[i],
    }));
  }, [rows]);
  if (!data.length)
    return <div className="sc-empty">Brak sprzedaży miesięcznej dla tego produktu.</div>;
  return (
    <div className="pc-monthly">
      <ResponsiveContainer width="100%" height={height}>
        <BarChart data={data} margin={{ top: 6, right: 6, bottom: 0, left: 0 }}>
          <CartesianGrid stroke={c.grid} vertical={false} />
          <XAxis
            dataKey="month"
            tick={{ fill: c.axis, fontSize: 11 }}
            axisLine={{ stroke: c.grid }}
            tickLine={false}
          />
          <YAxis
            tick={{ fill: c.axis, fontSize: 11 }}
            axisLine={false}
            tickLine={false}
            width={44}
          />
          <Tooltip
            cursor={{ fill: "rgba(120,140,125,.12)" }}
            contentStyle={{
              borderRadius: 10,
              border: `1px solid ${c.grid}`,
              background: c.surface,
              fontSize: 12,
            }}
            formatter={(v: number) => `${fmt(v)} szt.`}
          />
          <Bar dataKey="FBA" stackId="s" fill={c.fba} stroke={c.surface} strokeWidth={1} />
          <Bar
            dataKey="FBM"
            stackId="s"
            fill={c.fbm}
            stroke={c.surface}
            strokeWidth={1}
            radius={[4, 4, 0, 0]}
          />
        </BarChart>
      </ResponsiveContainer>
      <table className="mom-table">
        <tbody>
          <tr>
            <th>Razem</th>
            {data.map(m => (
              <td key={m.month}>{fmt(m.total)}</td>
            ))}
          </tr>
          <tr>
            <th title="Zmiana do poprzedniego miesiąca">Zmiana</th>
            {data.map(m => (
              <td key={m.month} className={pctCls(m.change)}>
                {m.change == null ? (
                  "—"
                ) : (
                  <>
                    {m.change > 0 ? "▲" : m.change < 0 ? "▼" : ""} {pctTxt(m.change)}
                  </>
                )}
              </td>
            ))}
          </tr>
        </tbody>
      </table>
      <div className="chart-legend small">
        <span>
          <i style={{ background: c.fba }} />
          FBA
        </span>
        <span>
          <i style={{ background: c.fbm }} />
          FBM
        </span>
        <span className="sc-muted">
          Zmiana – w porównaniu z poprzednim miesiącem w danych (brak czerwca, więc lipiec porównany
          z majem). Źródło: raporty Sellasist.
        </span>
      </div>
    </div>
  );
}
