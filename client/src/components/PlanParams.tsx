import { useEffect, useState } from "react";
import { toast } from "sonner";
import { CalendarRange, RotateCcw, X } from "lucide-react";
import { trpc } from "@/lib/trpc";
import { useRole } from "@/hooks/useRole";

type Key = "fbaThresholdDays" | "fbaTargetDays" | "fbmReorderDays" | "fbmTargetDays";
const FIELDS: Array<{ k: Key; label: string; help: string; group: "FBA" | "FBM" }> = [
  {
    k: "fbaThresholdDays",
    group: "FBA",
    label: "Wysyłamy, gdy zapas na Amazonie spadnie poniżej",
    help: "Liczone z dostępnych + w drodze na FBA.",
  },
  {
    k: "fbaTargetDays",
    group: "FBA",
    label: "Wysyłamy tyle, żeby starczyło na",
    help: "Panel podpowie, ile sztuk dosłać.",
  },
  {
    k: "fbmReorderDays",
    group: "FBM",
    label: "Zamawiamy, gdy zapas w magazynie spadnie poniżej",
    help: "Stan naszego magazynu (FBM).",
  },
  {
    k: "fbmTargetDays",
    group: "FBM",
    label: "Zamawiamy tyle, żeby starczyło na",
    help: "Do tego doliczana jest wysyłka na FBA.",
  },
];

/** Przycisk + okno „Zasady zamawiania”: ile dni zapasu – zmiana od razu przelicza Sprzedaż. */
export function PlanParamsButton() {
  const q = trpc.sales.planParams.useQuery();
  const [open, setOpen] = useState(false);
  const e = q.data?.effective;
  return (
    <>
      <button
        className="sc-chip"
        onClick={() => setOpen(true)}
        title="Ile dni zapasu – kiedy wysyłać na FBA i zamawiać do magazynu"
      >
        <CalendarRange size={14} />
        Zasady zamawiania
        {e ? (
          <small className="plan-sum">
            FBA {e.fbaThresholdDays}/{e.fbaTargetDays} · mag. {e.fbmReorderDays}/{e.fbmTargetDays}{" "}
            dni
          </small>
        ) : null}
      </button>
      {open && q.data && <PlanParamsDialog data={q.data} onClose={() => setOpen(false)} />}
    </>
  );
}

function PlanParamsDialog({
  data,
  onClose,
}: {
  data: {
    sheet: Record<Key, number>;
    panel: Partial<Record<Key, number>>;
    effective: Record<Key, number>;
  };
  onClose: () => void;
}) {
  const utils = trpc.useUtils();
  const { can } = useRole();
  const editable = can(["biuro"]);
  const [v, setV] = useState<Record<Key, string>>(
    () =>
      Object.fromEntries(
        FIELDS.map(f => [f.k, data.panel[f.k] ? String(data.panel[f.k]) : ""])
      ) as Record<Key, string>
  );
  useEffect(() => {
    const h = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") onClose();
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [onClose]);
  const save = trpc.sales.savePlanParams.useMutation({
    onSuccess: () => {
      toast.success("Zapisano – Sprzedaż przeliczona według nowych zasad");
      utils.sales.invalidate();
      utils.dashboard.invalidate();
      utils.dashboardExtra.invalidate();
      onClose();
    },
    onError: e => toast.error(e.message),
  });
  const num = (k: Key) => (v[k].trim() ? Number(v[k]) : null);
  const shown = (k: Key) => num(k) ?? data.sheet[k];
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-card plan-card"
        onClick={e => e.stopPropagation()}
        role="dialog"
        aria-label="Zasady zamawiania"
      >
        <header>
          <h3>
            <CalendarRange size={17} />
            Zasady zamawiania
          </h3>
          <button className="sc-icon-btn" onClick={onClose} aria-label="Zamknij okno">
            <X size={16} />
          </button>
        </header>
        <p className="set-help">
          Ile dni zapasu trzymamy. Zmiana od razu przelicza „Wysłać na FBA” i „Zamówić do magazynu”
          w Sprzedaży i na Pulpicie. Puste pole = wartość z arkusza „Braki”.
        </p>
        {(["FBA", "FBM"] as const).map(g => (
          <section key={g} className="plan-group">
            <h4>{g === "FBA" ? "Amazon FBA" : "Nasz magazyn (FBM)"}</h4>
            {FIELDS.filter(f => f.group === g).map(f => (
              <label key={f.k} className="plan-row">
                <span>
                  <b>{f.label}</b>
                  <small>
                    {f.help} Z arkusza: {data.sheet[f.k]} dni.
                  </small>
                </span>
                <span className="plan-input">
                  <input
                    type="number"
                    min={1}
                    max={365}
                    inputMode="numeric"
                    disabled={!editable}
                    value={v[f.k]}
                    placeholder={String(data.sheet[f.k])}
                    onChange={e => setV(x => ({ ...x, [f.k]: e.target.value.replace(/\D/g, "") }))}
                  />
                  <em>dni</em>
                </span>
              </label>
            ))}
            <p className="plan-preview">
              {g === "FBA"
                ? `Przykład: produkt sprzedaje 10 szt./dzień na FBA → wysyłamy, gdy na Amazonie jest mniej niż ${10 * shown("fbaThresholdDays")} szt., i dosyłamy do ${10 * shown("fbaTargetDays")} szt.`
                : `Przykład: 10 szt./dzień z magazynu → zamawiamy, gdy w magazynie jest mniej niż ${10 * shown("fbmReorderDays")} szt., do ${10 * shown("fbmTargetDays")} szt. (+ wysyłka na FBA).`}
            </p>
          </section>
        ))}
        <div className="pc-actions">
          {editable && (
            <button
              className="sc-chip"
              onClick={() =>
                setV({
                  fbaThresholdDays: "",
                  fbaTargetDays: "",
                  fbmReorderDays: "",
                  fbmTargetDays: "",
                })
              }
            >
              <RotateCcw size={13} />
              Wszystko z arkusza
            </button>
          )}
          <button className="sc-chip" onClick={onClose}>
            Anuluj
          </button>
          {editable ? (
            <button
              className="button primary small"
              disabled={save.isPending}
              onClick={() =>
                save.mutate({
                  fbaThresholdDays: num("fbaThresholdDays"),
                  fbaTargetDays: num("fbaTargetDays"),
                  fbmReorderDays: num("fbmReorderDays"),
                  fbmTargetDays: num("fbmTargetDays"),
                })
              }
            >
              Zapisz i przelicz
            </button>
          ) : (
            <span className="sc-muted small">Zmienia Biuro.</span>
          )}
        </div>
      </div>
    </div>
  );
}
