import { AlertTriangle, RotateCcw } from "lucide-react";
import { Component, type ErrorInfo, type ReactNode } from "react";
import { reportError } from "@/lib/errorReport";

type Props = { children: ReactNode };
type State = { error: Error | null };

/** Gdy ekran się wysypie: komunikat zamiast białej strony, a błąd trafia do dziennika (Ustawienia → System). */
class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    reportError(
      `Ekran przestał działać: ${error.message}`,
      `${error.stack ?? ""}\n${info.componentStack ?? ""}`
    );
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="crash-screen">
        <div className="crash-card">
          <AlertTriangle size={40} />
          <h2>Coś poszło nie tak na tym ekranie.</h2>
          <p>
            Błąd zapisał się w dzienniku (Ustawienia → System → Dziennik błędów). Odśwież stronę –
            zwykle to wystarczy.
          </p>
          <details>
            <summary>Szczegóły techniczne</summary>
            <pre>{this.state.error.stack ?? this.state.error.message}</pre>
          </details>
          <button className="button primary" onClick={() => window.location.reload()}>
            <RotateCcw size={16} />
            Odśwież stronę
          </button>
        </div>
      </div>
    );
  }
}

export default ErrorBoundary;
