import { useEffect, useState } from "react";
import { toast } from "sonner";
import { UserRound, X } from "lucide-react";
import { trpc } from "@/lib/trpc";

/**
 * Podpis „kto to zrobił” – tylko tam, gdzie jest potrzebny (spakował, złożył zamówienie, MM…).
 * Na serwerze z kontami imię jest z konta i to okienko się nie pojawia.
 * Na laptopie (bez logowania) panel pyta o imię przy pierwszej takiej czynności i je zapamiętuje.
 */
export function NamePromptHost() {
  const [open, setOpen] = useState(false);
  const [val, setVal] = useState("");
  const team = trpc.team.presence.useQuery(undefined, { enabled: open, staleTime: 60_000 });
  useEffect(() => {
    const show = () => {
      try {
        setVal(localStorage.getItem("panelName") ?? "");
      } catch {
        /* */
      }
      setOpen(true);
    };
    window.addEventListener("panel-name-needed", show);
    window.addEventListener("panel-name-edit", show);
    return () => {
      window.removeEventListener("panel-name-needed", show);
      window.removeEventListener("panel-name-edit", show);
    };
  }, []);
  if (!open) return null;
  const save = () => {
    const v = val.trim();
    if (!v) return;
    try {
      localStorage.setItem("panelName", v);
    } catch {
      /* */
    }
    window.dispatchEvent(new Event("panel-name"));
    setOpen(false);
    toast.success(`Podpisujesz się jako ${v}`, {
      description: "Kliknij jeszcze raz to, co chciałeś zrobić.",
    });
  };
  const names = Array.from(new Set((team.data ?? []).map(m => m.name).filter(Boolean))) as string[];
  return (
    <div className="modal-backdrop confirm-backdrop" onClick={() => setOpen(false)}>
      <div
        className="modal-card confirm-card"
        onClick={e => e.stopPropagation()}
        role="dialog"
        aria-label="Kto to robi?"
      >
        <header>
          <h3>
            <UserRound size={17} />
            Kto to robi?
          </h3>
          <button className="sc-icon-btn" onClick={() => setOpen(false)} aria-label="Zamknij">
            <X size={16} />
          </button>
        </header>
        <p className="set-help">
          Imię zapisze się przy tej czynności (np. kto spakował, kto złożył zamówienie). Panel
          zapamięta je na tym komputerze.
        </p>
        <form
          onSubmit={e => {
            e.preventDefault();
            save();
          }}
          className="name-form"
        >
          <input
            className="dlg-input"
            autoFocus
            list="name-prompt-list"
            value={val}
            onChange={e => setVal(e.target.value)}
            placeholder="Twoje imię"
            maxLength={60}
          />
          <datalist id="name-prompt-list">
            {names.map(n => (
              <option key={n} value={n} />
            ))}
          </datalist>
          <div className="pc-actions">
            <button type="button" className="sc-chip" onClick={() => setOpen(false)}>
              Anuluj
            </button>
            <button type="submit" className="button primary small" disabled={!val.trim()}>
              Zapisz
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
