import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, MoveHorizontal } from "lucide-react";

/**
 * Szeroka tabela, która mieści się w oknie: wysokość dopasowana do ekranu (pasek przewijania w bok
 * zawsze widoczny na dole okna), przyklejony nagłówek, a gdy tabela jest szersza niż ekran –
 * podpowiedź i strzałki „w lewo / w prawo”.
 */
export function WideTable({
  children,
  className = "",
  label = "Tabela",
}: {
  children: React.ReactNode;
  className?: string;
  label?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [x, setX] = useState({ over: false, left: false, right: false });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fit = () => {
      const top = el.getBoundingClientRect().top + window.scrollY;
      // Tabela kończy się nad dolną krawędzią okna – pasek przewijania w bok widać bez przewijania strony (min. 280 px).
      el.style.maxHeight = `${Math.max(280, window.innerHeight - top - 12)}px`;
      const over = el.scrollWidth > el.clientWidth + 2;
      setX({
        over,
        left: el.scrollLeft > 4,
        right: el.scrollLeft + el.clientWidth < el.scrollWidth - 4,
      });
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    if (el.firstElementChild) ro.observe(el.firstElementChild);
    el.addEventListener("scroll", fit, { passive: true });
    window.addEventListener("resize", fit);
    return () => {
      ro.disconnect();
      el.removeEventListener("scroll", fit);
      window.removeEventListener("resize", fit);
    };
  }, []);
  const by = (d: number) =>
    ref.current?.scrollBy({
      left: d * Math.max(240, (ref.current?.clientWidth ?? 600) * 0.6),
      behavior: "smooth",
    });
  return (
    <div
      className={`wide-table ${x.over ? "over" : ""} ${x.left ? "at-left" : ""} ${x.right ? "at-right" : ""}`}
    >
      {x.over && (
        <div className="wide-hint">
          <MoveHorizontal size={14} />
          <span>
            Tabela jest szersza niż ekran – przewiń w bok strzałkami, paskiem na dole tabeli albo{" "}
            <kbd>Shift</kbd> + kółko myszy.
          </span>
          <span className="wide-arrows">
            <button
              className="sc-icon-btn"
              onClick={() => by(-1)}
              disabled={!x.left}
              aria-label="Przewiń tabelę w lewo"
            >
              <ChevronLeft size={16} />
            </button>
            <button
              className="sc-icon-btn"
              onClick={() => by(1)}
              disabled={!x.right}
              aria-label="Przewiń tabelę w prawo"
            >
              <ChevronRight size={16} />
            </button>
          </span>
        </div>
      )}
      <div
        ref={ref}
        className={`table-scroll sticky-head fit ${className}`}
        tabIndex={0}
        role="region"
        aria-label={label}
      >
        {children}
      </div>
    </div>
  );
}
