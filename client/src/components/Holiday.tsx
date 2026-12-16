import { useEffect, useRef, useState } from "react";
import { Snowflake, X } from "lucide-react";
import { holidayGreeting, useHoliday, type SnowLevel } from "@/lib/holiday";

const COUNT: Record<Exclude<SnowLevel, "off">, number> = { light: 45, normal: 90, storm: 220 };

/**
 * Padający śnieg – jedna warstwa <canvas> nad stroną, nie przechwytuje kliknięć.
 * Oszczędnie: ok. 30 klatek/s, stoi, gdy karta jest w tle, wyłączony przy „ogranicz ruch” w systemie.
 */
export function Snowfall() {
  const { prefs, active } = useHoliday();
  const ref = useRef<HTMLCanvasElement>(null);
  const level = active ? prefs.snow : "off";
  const reduced =
    typeof window !== "undefined" &&
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  useEffect(() => {
    if (level === "off" || reduced) return;
    const c = ref.current;
    if (!c) return;
    const ctx = c.getContext("2d");
    if (!ctx) return;
    let w = 0,
      h = 0,
      raf = 0,
      last = 0,
      t = 0;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const resize = () => {
      w = window.innerWidth;
      h = window.innerHeight;
      c.width = w * dpr;
      c.height = h * dpr;
      c.style.width = `${w}px`;
      c.style.height = `${h}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    const n = Math.round(COUNT[level] * Math.min(1.4, Math.max(0.5, w / 1400)));
    const flakes = Array.from({ length: n }, () => ({
      x: Math.random() * w,
      y: Math.random() * h,
      r: 0.8 + Math.random() * 2.6,
      s: 0.25 + Math.random() * 0.75,
      p: Math.random() * Math.PI * 2,
      a: 0.45 + Math.random() * 0.5,
    }));
    const dark = () => document.documentElement.classList.contains("dark");
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      if (now - last < 33) return;
      const dt = Math.min(3, (now - last) / 16.7);
      last = now;
      t += 0.01 * dt;
      const wind = Math.sin(t * 0.7) * 0.35 + (level === "storm" ? 0.9 : 0.15);
      ctx.clearRect(0, 0, w, h);
      const isDark = dark();
      // Jasny tryb: płatki chłodno-niebieskie (białe na kremowym tle byłyby niewidoczne).
      ctx.fillStyle = isDark ? "#ffffff" : "#a9c4d8";
      ctx.shadowColor = isDark ? "rgba(255,255,255,.6)" : "rgba(255,255,255,.9)";
      ctx.shadowBlur = isDark ? 4 : 2;
      for (const f of flakes) {
        f.y += f.s * (0.9 + f.r * 0.35) * dt * (level === "storm" ? 1.8 : 1);
        f.x += (wind * f.s + Math.sin(f.p + t * 3) * 0.3) * dt;
        if (f.y > h + 5) {
          f.y = -5;
          f.x = Math.random() * w;
        }
        if (f.x > w + 5) f.x = -5;
        else if (f.x < -5) f.x = w + 5;
        ctx.globalAlpha = isDark ? f.a : Math.min(1, f.a + 0.3);
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    };
    const vis = () => {
      cancelAnimationFrame(raf);
      if (!document.hidden) {
        last = performance.now();
        raf = requestAnimationFrame(frame);
      }
    };
    raf = requestAnimationFrame(frame);
    window.addEventListener("resize", resize);
    document.addEventListener("visibilitychange", vis);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
      document.removeEventListener("visibilitychange", vis);
    };
  }, [level, reduced]);
  if (level === "off" || reduced) return null;
  return <canvas ref={ref} className="snowfall" aria-hidden="true" />;
}

/** Lampki choinkowe zwisające spod paska skrótów. */
export function HolidayLights() {
  const { prefs, active } = useHoliday();
  if (!active || !prefs.lights) return null;
  return (
    <div className="xmas-lights" aria-hidden="true">
      {Array.from({ length: 48 }, (_, i) => (
        <i key={i} style={{ animationDelay: `${(i * 0.37) % 2.4}s` }} />
      ))}
    </div>
  );
}

/** Szybki przełącznik śniegu na górnym pasku (tylko w sezonie albo gdy klimat włączony). */
export function SnowToggle() {
  const { prefs, active, set } = useHoliday();
  if (!active) return null;
  const on = prefs.snow !== "off";
  return (
    <button
      className={`topbar-icon snow-toggle ${on ? "on" : ""}`}
      onClick={() => set({ snow: on ? "off" : "normal" })}
      aria-pressed={on}
      aria-label={on ? "Wyłącz padający śnieg" : "Włącz padający śnieg"}
      title={on ? "Wyłącz śnieg" : "Włącz śnieg"}
    >
      <Snowflake size={18} />
    </button>
  );
}

/** Życzenia na Pulpicie – można zamknąć (wraca następnego dnia). */
export function HolidayGreeting() {
  const { prefs, active } = useHoliday();
  const today = new Date().toISOString().slice(0, 10);
  const [hidden, setHidden] = useState(() => {
    try {
      return localStorage.getItem("holidayGreetingHidden") === today;
    } catch {
      return false;
    }
  });
  if (!active || !prefs.greeting || hidden) return null;
  const g = holidayGreeting();
  return (
    <div className="xmas-greeting" role="note">
      <span className="xmas-tree" aria-hidden="true">
        <svg viewBox="0 0 40 48" width="34" height="40">
          <path d="M20 3 L29 17 H24 L33 30 H26 L36 42 H4 L14 30 H7 L16 17 H11 Z" fill="#1A791F" />
          <rect x="17" y="42" width="6" height="5" rx="1" fill="#7a4a1d" />
          <circle cx="20" cy="4" r="3" fill="#f5c542" />
          <circle cx="16" cy="22" r="1.8" fill="#e5483b" />
          <circle cx="25" cy="27" r="1.8" fill="#f5c542" />
          <circle cx="13" cy="36" r="1.8" fill="#4ea3f2" />
          <circle cx="27" cy="38" r="1.8" fill="#e5483b" />
          <circle cx="21" cy="33" r="1.6" fill="#ffffff" />
        </svg>
      </span>
      <div>
        <b>{g.title}</b>
        <span>{g.text}</span>
      </div>
      <button
        className="sc-icon-btn"
        onClick={() => {
          setHidden(true);
          try {
            localStorage.setItem("holidayGreetingHidden", today);
          } catch {
            /* */
          }
        }}
        aria-label="Ukryj życzenia na dziś"
        title="Ukryj na dziś"
      >
        <X size={14} />
      </button>
    </div>
  );
}
