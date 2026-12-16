import { useEffect, useState } from "react";
import { toast } from "sonner";
import { BarChart3, Pause, Play, Printer, Timer, X } from "lucide-react";
import { trpc } from "@/lib/trpc";
import { useRequireName } from "@/pages/orders/shared";

export const dur = (sec: number | null | undefined) => {
  if (sec == null) return "–";
  const s = Math.max(0, Math.round(sec));
  const h = Math.floor(s / 3600),
    m = Math.floor((s % 3600) / 60),
    r = s % 60;
  return h ? `${h} h ${m} min` : m ? `${m} min${m < 10 && r ? ` ${r} s` : ""}` : `${r} s`;
};
const clock = (sec: number) => {
  const m = Math.floor(sec / 60),
    s = sec % 60,
    h = Math.floor(m / 60);
  return h
    ? `${h}:${String(m % 60).padStart(2, "0")}:${String(s).padStart(2, "0")}`
    : `${m}:${String(s).padStart(2, "0")}`;
};

type ItemPack = {
  id: number;
  cartons: number;
  packedCartons: number;
  packing: { who: string; startedAt: Date | string } | null;
  expected: { seconds: number | null; perCarton: number | null; basis: string };
};

/**
 * Licznik pakowania przy pozycji wysyłki: „Start” → czas leci → „Stop” (albo samo, gdy spakowane wszystkie kartony).
 * Obok: ile powinno zająć – średnia z ostatnich 90 dni dla tego produktu (albo ogólna).
 */
export function PackTimer({ it, canPack }: { it: ItemPack; canPack: boolean }) {
  const utils = trpc.useUtils();
  const requireName = useRequireName();
  const [now, setNow] = useState(Date.now());
  const running = !!it.packing;
  useEffect(() => {
    if (!running) return;
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [running]);
  const start = trpc.shipments.startPacking.useMutation({
    onSuccess: () => utils.shipments.invalidate(),
    onError: e => toast.error(e.message),
  });
  const stop = trpc.shipments.stopPacking.useMutation({
    onSuccess: r => {
      utils.shipments.invalidate();
      toast.success(
        r.cartons
          ? `Zapisano: ${r.cartons} kart. w ${dur(r.seconds)}`
          : "Zatrzymano – nic nie spakowano, czas nie liczy się do statystyk"
      );
    },
    onError: e => toast.error(e.message),
  });
  const remaining = Math.max(0, it.cartons - it.packedCartons);
  if (!remaining && !running) return null;
  const elapsed = running
    ? Math.round((now - new Date(it.packing!.startedAt).getTime()) / 1000)
    : 0;
  const exp = it.expected.seconds;
  const over = running && exp != null && elapsed > exp * 1.25;
  return (
    <div className={`pack-timer ${running ? "on" : ""} ${over ? "over" : ""}`}>
      {running ? (
        <>
          <Timer size={13} />
          <b className="mono">{clock(elapsed)}</b>
          <small>{it.packing!.who}</small>
          {canPack && (
            <button
              className="sc-chip tiny"
              onClick={() => {
                const who = requireName();
                if (who) stop.mutate({ itemId: it.id, who });
              }}
              title="Zatrzymaj licznik – czas i spakowane kartony trafią do statystyk"
            >
              <Pause size={12} />
              Stop
            </button>
          )}
        </>
      ) : (
        canPack && (
          <button
            className="sc-chip tiny"
            onClick={() => {
              const who = requireName();
              if (who) start.mutate({ itemId: it.id, who });
            }}
            title="Włącz licznik czasu pakowania"
          >
            <Play size={12} />
            Start
          </button>
        )
      )}
      {exp != null && (
        <small
          className="pack-exp"
          title={`Średnio ${dur(it.expected.perCarton)} na karton (${it.expected.basis === "produkt" ? "ten produkt" : "wszystkie produkty"}, ostatnie 90 dni)`}
        >
          powinno zająć ok. {dur(exp)}
        </small>
      )}
    </div>
  );
}

/** Znacznik „etykiety wydrukowane” z datą i osobą. */
export function PrintedMark({
  it,
  kind = "dhl",
  canPack,
}: {
  it: {
    id: number;
    labelsPrintedAt: Date | string | null;
    labelsPrintedBy: string | null;
    fbaPrintedAt?: Date | string | null;
    fbaPrintedBy?: string | null;
  };
  kind?: "fba" | "dhl";
  canPack: boolean;
}) {
  const utils = trpc.useUtils();
  const requireName = useRequireName();
  const m = trpc.shipments.setPrinted.useMutation({
    onSuccess: () => utils.shipments.invalidate(),
    onError: e => toast.error(e.message),
  });
  const raw = kind === "fba" ? it.fbaPrintedAt : it.labelsPrintedAt;
  const by = kind === "fba" ? it.fbaPrintedBy : it.labelsPrintedBy;
  const at = raw ? new Date(raw) : null;
  const K = kind.toUpperCase();
  return (
    <label
      className={`printed-mark ${at ? "on" : ""}`}
      title={
        at
          ? `Etykiety ${K} wydrukowane ${at.toLocaleString("pl-PL")}${by ? ` – ${by}` : ""}`
          : `Zaznacz po wydrukowaniu etykiet ${K}`
      }
    >
      <input
        type="checkbox"
        checked={!!at}
        disabled={!canPack}
        aria-label={`Etykiety ${K} wydrukowane`}
        onChange={e => {
          const who = requireName();
          if (who) m.mutate({ itemId: it.id, kind, printed: e.target.checked, who });
        }}
      />
      <Printer size={12} />
      {at ? (
        <span>
          {at.toLocaleDateString("pl-PL", { day: "2-digit", month: "2-digit" })}{" "}
          {at.toLocaleTimeString("pl-PL", { hour: "2-digit", minute: "2-digit" })}
          {by ? ` · ${by}` : ""}
        </span>
      ) : (
        <span>wydrukowane?</span>
      )}
    </label>
  );
}

/** Statystyki pakowania (Wysyłki): kto ile, jak szybko. */
export function PackStatsButton() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className="sc-chip" onClick={() => setOpen(true)}>
        <BarChart3 size={14} />
        Statystyki pakowania
      </button>
      {open && <PackStatsDialog onClose={() => setOpen(false)} />}
    </>
  );
}
function PackStatsDialog({ onClose }: { onClose: () => void }) {
  const [days, setDays] = useState(30);
  const q = trpc.shipments.packStats.useQuery({ days });
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [onClose]);
  const d = q.data;
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-card wide pack-stats"
        onClick={e => e.stopPropagation()}
        role="dialog"
        aria-label="Statystyki pakowania"
      >
        <header>
          <h3>
            <BarChart3 size={17} />
            Statystyki pakowania
          </h3>
          <button className="sc-icon-btn" onClick={onClose} aria-label="Zamknij okno">
            <X size={16} />
          </button>
        </header>
        <div className="seg small" role="group" aria-label="Okres">
          {[7, 30, 90].map(n => (
            <button
              key={n}
              className={days === n ? "on" : ""}
              aria-pressed={days === n}
              onClick={() => setDays(n)}
            >
              {n} dni
            </button>
          ))}
        </div>
        {!d ? (
          <p className="sc-muted">Ładowanie…</p>
        ) : !d.people.length ? (
          <p className="sc-empty">
            Brak pomiarów w tym okresie. Przy pozycji wysyłki kliknij „Start”, a po spakowaniu
            „Stop” (albo „Wszystkie” – licznik zatrzyma się sam).
          </p>
        ) : (
          <>
            <p className="set-help">
              Średnio na karton (wszyscy): <b>{dur(d.overall)}</b> · pomiarów: {d.sessions}. Liczą
              się tylko pomiary, w których coś spakowano.
            </p>
            <table className="sc-table">
              <thead>
                <tr>
                  <th>Osoba</th>
                  <th className="num">Kartony</th>
                  <th className="num">Czas łącznie</th>
                  <th className="num">Średnio na karton</th>
                  <th className="num">Kartonów na godzinę</th>
                </tr>
              </thead>
              <tbody>
                {d.people.map(p => (
                  <tr key={p.who}>
                    <td>
                      <b>{p.who}</b>
                    </td>
                    <td className="num">{p.cartons}</td>
                    <td className="num">{dur(p.seconds)}</td>
                    <td className="num strong">{dur(p.secPerCarton)}</td>
                    <td className="num">{p.perHour}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {d.products.length > 0 && (
              <>
                <h4 className="pack-sub">Produkty – średni czas na karton</h4>
                <table className="sc-table">
                  <thead>
                    <tr>
                      <th>Produkt</th>
                      <th className="num">Kartony</th>
                      <th className="num">Średnio na karton</th>
                    </tr>
                  </thead>
                  <tbody>
                    {d.products.map(p => (
                      <tr key={p.productId}>
                        <td>{p.name}</td>
                        <td className="num">{p.cartons}</td>
                        <td className="num">{dur(p.secPerCarton)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}
