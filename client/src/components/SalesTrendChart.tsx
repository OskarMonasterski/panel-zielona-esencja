import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { useTheme } from "@/contexts/ThemeContext";

/** Kolory serii (zwalidowane pod kątem daltonizmu i kontrastu, osobno dla trybu jasnego i ciemnego). */
export function seriesColors(theme: string | undefined) {
  return theme === "dark"
    ? { fba: "#5cae1f", fbm: "#5b8fd8", grid: "#24382c", axis: "#8fa695", surface: "#12221a" }
    : { fba: "#1A791F", fbm: "#2a5d9f", grid: "#e8eee5", axis: "#6f8675", surface: "#ffffff" };
}

const fmtDay = (day: string) => {
  const [, m, d] = day.split("-");
  return `${d}.${m}`;
};
const fmtNum = (n: number) => n.toLocaleString("pl-PL");

type Point = { day: string; fba: number; fbm: number };

function ChartTooltip({
  active,
  payload,
  label,
}: {
  active?: boolean;
  payload?: Array<{ dataKey: string; value: number; color: string }>;
  label?: string;
}) {
  if (!active || !payload?.length || !label) return null;
  const fba = payload.find(p => p.dataKey === "fba")?.value ?? 0;
  const fbm = payload.find(p => p.dataKey === "fbm")?.value ?? 0;
  return (
    <div className="chart-tooltip">
      <strong>
        {new Date(`${label}T00:00:00`).toLocaleDateString("pl-PL", {
          day: "numeric",
          month: "long",
          year: "numeric",
        })}
      </strong>
      {payload.map(p => (
        <div key={p.dataKey}>
          <span className="chart-key" style={{ background: p.color }} />
          {p.dataKey === "fba" ? "FBA" : "FBM"}
          <b>{fmtNum(p.value)} szt.</b>
        </div>
      ))}
      <div className="chart-tooltip-total">
        Razem<b>{fmtNum(fba + fbm)} szt.</b>
      </div>
    </div>
  );
}

/** Wykres liniowy sprzedaży 30-dniowej (FBA i FBM) w kolejnych dniach. */
export function SalesTrendChart({ data, height = 240 }: { data: Point[]; height?: number }) {
  const { theme } = useTheme();
  const c = seriesColors(theme);
  const last = data.at(-1);
  return (
    <div className="sales-chart">
      <div className="chart-legend" aria-hidden="true">
        <span>
          <i style={{ background: c.fba }} />
          FBA {last ? <b>{fmtNum(last.fba)}</b> : null}
        </span>
        <span>
          <i style={{ background: c.fbm }} />
          FBM {last ? <b>{fmtNum(last.fbm)}</b> : null}
        </span>
      </div>
      <ResponsiveContainer width="100%" height={height}>
        <LineChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
          <CartesianGrid stroke={c.grid} vertical={false} />
          <XAxis
            dataKey="day"
            tickFormatter={fmtDay}
            tick={{ fill: c.axis, fontSize: 11 }}
            axisLine={{ stroke: c.grid }}
            tickLine={false}
            minTickGap={24}
          />
          <YAxis
            tickFormatter={fmtNum}
            tick={{ fill: c.axis, fontSize: 11 }}
            axisLine={false}
            tickLine={false}
            width={52}
          />
          <Tooltip content={<ChartTooltip />} cursor={{ stroke: c.axis, strokeDasharray: "3 3" }} />
          <Line
            type="monotone"
            dataKey="fba"
            stroke={c.fba}
            strokeWidth={2}
            dot={data.length < 3 ? { r: 4, fill: c.fba, stroke: c.surface, strokeWidth: 2 } : false}
            activeDot={{ r: 5, stroke: c.surface, strokeWidth: 2 }}
            isAnimationActive={false}
          />
          <Line
            type="monotone"
            dataKey="fbm"
            stroke={c.fbm}
            strokeWidth={2}
            dot={data.length < 3 ? { r: 4, fill: c.fbm, stroke: c.surface, strokeWidth: 2 } : false}
            activeDot={{ r: 5, stroke: c.surface, strokeWidth: 2 }}
            isAnimationActive={false}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
