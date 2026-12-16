import { createPortal } from "react-dom";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Eye, EyeOff, KeyRound, LogIn, LogOut, ShieldCheck, UserRound, X } from "lucide-react";
import { trpc } from "@/lib/trpc";
import { ROLES } from "@/hooks/useRole";

/** Ekran logowania (panel na serwerze). */
export function LoginPage() {
  const utils = trpc.useUtils();
  const [login, setLogin] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const m = trpc.auth.login.useMutation({
    onSuccess: async () => {
      setErr(null);
      await utils.auth.me.invalidate();
      utils.invalidate();
    },
    onError: e => setErr(e.message),
  });
  return (
    <main className="login-page">
      <form
        className="login-card"
        onSubmit={e => {
          e.preventDefault();
          if (login.trim() && password) m.mutate({ login: login.trim(), password });
        }}
      >
        <div className="login-brand">
          <span className="login-logo" aria-hidden="true">
            Z
          </span>
          <div>
            <b>Zielona Esencja</b>
            <small>Panel operacyjny</small>
          </div>
        </div>
        <h1>Zaloguj się</h1>
        <label>
          Login
          <input
            autoFocus
            autoComplete="username"
            value={login}
            onChange={e => setLogin(e.target.value)}
            placeholder="np. oskar"
          />
        </label>
        <label>
          Hasło
          <span className="login-pass">
            <input
              type={show ? "text" : "password"}
              autoComplete="current-password"
              value={password}
              onChange={e => setPassword(e.target.value)}
            />
            <button
              type="button"
              className="sc-icon-btn"
              onClick={() => setShow(v => !v)}
              aria-label={show ? "Ukryj hasło" : "Pokaż hasło"}
            >
              {show ? <EyeOff size={15} /> : <Eye size={15} />}
            </button>
          </span>
        </label>
        {err && (
          <p className="login-err" role="alert">
            {err}
          </p>
        )}
        <button
          className="button primary"
          type="submit"
          disabled={!login.trim() || !password || m.isPending}
        >
          <LogIn size={15} />
          {m.isPending ? "Logowanie…" : "Zaloguj"}
        </button>
        <p className="login-help">
          Nie pamiętasz hasła? Poproś administratora o nowe hasło tymczasowe.
        </p>
      </form>
      <footer className="login-foot">
        © {new Date().getFullYear()} Zielona Esencja · Panel stworzony przez Oskara Monasterskiego
      </footer>
    </main>
  );
}

function PasswordFields({ onDone, forced }: { onDone: () => void; forced?: boolean }) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [again, setAgain] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const m = trpc.auth.changePassword.useMutation({
    onSuccess: () => {
      toast.success("Hasło zmienione");
      onDone();
    },
    onError: e => setErr(e.message),
  });
  const local =
    next.length > 0 && next.length < 10
      ? "Co najmniej 10 znaków, litery i cyfra."
      : again && next !== again
        ? "Hasła się różnią."
        : null;
  return (
    <form
      className="pw-form"
      onSubmit={e => {
        e.preventDefault();
        setErr(null);
        if (!local && next === again) m.mutate({ current, next });
      }}
    >
      <label>
        {forced ? "Hasło tymczasowe (od administratora)" : "Obecne hasło"}
        <input
          type="password"
          autoComplete="current-password"
          value={current}
          onChange={e => setCurrent(e.target.value)}
          autoFocus
        />
      </label>
      <label>
        Nowe hasło
        <input
          type="password"
          autoComplete="new-password"
          value={next}
          onChange={e => setNext(e.target.value)}
        />
      </label>
      <label>
        Powtórz nowe hasło
        <input
          type="password"
          autoComplete="new-password"
          value={again}
          onChange={e => setAgain(e.target.value)}
        />
      </label>
      <p className="login-help">
        Co najmniej 10 znaków, litery i cyfra. Najlepiej kilka słów, np. „zielona-herbata-2027”.
      </p>
      {(err || local) && (
        <p className="login-err" role="alert">
          {err || local}
        </p>
      )}
      <button
        className="button primary"
        type="submit"
        disabled={!current || !next || next !== again || !!local || m.isPending}
      >
        <KeyRound size={15} />
        Ustaw hasło
      </button>
    </form>
  );
}

/** Po haśle tymczasowym – obowiązkowa zmiana, zanim panel się otworzy. */
export function ForcedPasswordChange({ name }: { name: string }) {
  const utils = trpc.useUtils();
  const logout = trpc.auth.logout.useMutation({ onSuccess: () => utils.invalidate() });
  return (
    <main className="login-page">
      <div className="login-card">
        <div className="login-brand">
          <span className="login-logo" aria-hidden="true">
            Z
          </span>
          <div>
            <b>Cześć, {name}!</b>
            <small>Pierwsze logowanie</small>
          </div>
        </div>
        <h1>Ustaw własne hasło</h1>
        <p className="login-help">
          Dostałeś hasło tymczasowe. Ustaw własne – tylko Ty będziesz je znać.
        </p>
        <PasswordFields forced onDone={() => utils.invalidate()} />
        <button className="link-btn" onClick={() => logout.mutate()}>
          <LogOut size={12} />
          Wyloguj
        </button>
      </div>
    </main>
  );
}

/** Menu pod inicjałem na górnym pasku: kim jesteś, zmiana hasła, wylogowanie. */
export function UserMenu({
  name,
  login,
  role,
  admin,
}: {
  name: string;
  login: string | null;
  role: string | null;
  admin: boolean;
}) {
  const utils = trpc.useUtils();
  const [open, setOpen] = useState(false);
  const [pw, setPw] = useState(false);
  const logout = trpc.auth.logout.useMutation({
    onSuccess: () => {
      try {
        localStorage.removeItem("panelRole");
      } catch {
        /* */
      }
      utils.invalidate();
    },
  });
  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [open]);
  const roleLabel = ROLES.find(r => r.id === role)?.label ?? "—";
  return (
    <div
      className="user-menu"
      onBlur={e => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) setOpen(false);
      }}
    >
      <button
        className="topbar-avatar as-btn"
        onClick={() => setOpen(v => !v)}
        aria-expanded={open}
        aria-label={`Konto: ${name}`}
        title={name}
      >
        {(name || "?").slice(0, 1).toUpperCase()}
      </button>
      {open && (
        <div className="help-dropdown user-dropdown" role="menu">
          <div className="user-head">
            <UserRound size={16} />
            <span>
              <b>{name}</b>
              <small>
                {login} · {roleLabel}
                {admin ? " · administrator" : ""}
              </small>
            </span>
          </div>
          <button
            role="menuitem"
            onClick={() => {
              setOpen(false);
              setPw(true);
            }}
          >
            <KeyRound size={15} />
            <span>
              <b>Zmień hasło</b>
              <small>wyloguje Cię na innych urządzeniach</small>
            </span>
          </button>
          {admin && (
            <button
              role="menuitem"
              onClick={() => {
                setOpen(false);
                window.dispatchEvent(new CustomEvent("panel-open-settings", { detail: "konta" }));
              }}
            >
              <ShieldCheck size={15} />
              <span>
                <b>Konta</b>
                <small>dodaj osobę, nowe hasło, działy</small>
              </span>
            </button>
          )}
          <button role="menuitem" onClick={() => logout.mutate()}>
            <LogOut size={15} />
            <span>
              <b>Wyloguj</b>
              <small>na tym komputerze</small>
            </span>
          </button>
        </div>
      )}
      {pw &&
        createPortal(
          <div className="modal-backdrop" onClick={() => setPw(false)}>
            <div
              className="modal-card"
              onClick={e => e.stopPropagation()}
              role="dialog"
              aria-label="Zmień hasło"
            >
              <header>
                <h3>
                  <KeyRound size={17} />
                  Zmień hasło
                </h3>
                <button
                  className="sc-icon-btn"
                  onClick={() => setPw(false)}
                  aria-label="Zamknij okno"
                >
                  <X size={16} />
                </button>
              </header>
              <PasswordFields onDone={() => setPw(false)} />
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
