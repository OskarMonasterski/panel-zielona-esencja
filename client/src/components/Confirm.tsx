import { useEffect, useRef, useState } from "react";
import { AlertTriangle, X } from "lucide-react";

/**
 * Okienko potwierdzenia w stylu panelu (zamiast systemowego „OK / Anuluj” przeglądarki).
 * Użycie: `if (await ask("Usunąć…?", { danger: true, ok: "Usuń" })) …`
 */
type Opts = { ok?: string; cancel?: string; danger?: boolean; detail?: string };
type Req = Opts & { text: string; resolve: (v: boolean) => void };
let push: ((r: Req) => void) | null = null;

export function ask(text: string, opts: Opts = {}): Promise<boolean> {
  return new Promise(resolve => {
    if (!push) {
      resolve(window.confirm(text));
      return;
    }
    push({ ...opts, text, resolve });
  });
}

export function ConfirmHost() {
  const [req, setReq] = useState<Req | null>(null);
  const okRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    push = r => setReq(r);
    return () => {
      push = null;
    };
  }, []);
  useEffect(() => {
    if (!req) return;
    okRef.current?.focus();
    const h = (e: KeyboardEvent) => {
      if (e.key === "Escape") done(false);
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [req]);
  const done = (v: boolean) => {
    req?.resolve(v);
    setReq(null);
  };
  if (!req) return null;
  return (
    <div className="modal-backdrop confirm-backdrop" onClick={() => done(false)}>
      <div
        className="modal-card confirm-card"
        onClick={e => e.stopPropagation()}
        role="alertdialog"
        aria-modal="true"
        aria-label="Potwierdź"
      >
        <header>
          <h3>{req.danger && <AlertTriangle size={17} className="confirm-ic" />}Potwierdź</h3>
          <button className="sc-icon-btn" onClick={() => done(false)} aria-label="Anuluj">
            <X size={16} />
          </button>
        </header>
        <p className="confirm-text">{req.text}</p>
        {req.detail && <p className="set-help">{req.detail}</p>}
        <div className="pc-actions">
          <button className="sc-chip" onClick={() => done(false)}>
            {req.cancel ?? "Anuluj"}
          </button>
          <button
            ref={okRef}
            className={`button small ${req.danger ? "danger-solid" : "primary"}`}
            onClick={() => done(true)}
          >
            {req.ok ?? "Tak"}
          </button>
        </div>
      </div>
    </div>
  );
}
