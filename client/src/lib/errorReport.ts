import { TRPCClientError } from "@trpc/client";

/**
 * Błędy strony do dziennika (Ustawienia → System → Dziennik błędów).
 * Wysyłane są tylko prawdziwe awarie – nie komunikaty typu „brak uprawnień” czy „wpisz imię”.
 * Ten sam błąd najwyżej raz na minutę, żeby nie zasypać dziennika.
 */
const sent = new Map<string, number>();
let busy = false;

function who() {
  try {
    return localStorage.getItem("panelName") || null;
  } catch {
    return null;
  }
}
function role() {
  try {
    return localStorage.getItem("panelRole") || "biuro";
  } catch {
    return "biuro";
  }
}

export function reportError(message: string, detail?: string | null) {
  const key = message.slice(0, 200);
  if (Date.now() - (sent.get(key) ?? 0) < 60_000 || busy) return;
  sent.set(key, Date.now());
  busy = true;
  const body = JSON.stringify({
    json: {
      message: message.slice(0, 2000),
      detail: detail?.slice(0, 8000) ?? null,
      page: location.pathname + location.search,
      who: who(),
    },
  });
  fetch("/api/trpc/errors.report", {
    method: "POST",
    headers: { "content-type": "application/json", "x-panel-role": role() },
    body,
  })
    .catch(() => {
      /* serwer niedostępny – trudno */
    })
    .finally(() => {
      busy = false;
    });
}

/** Błąd zapytania do serwera: do dziennika tylko awarie serwera i zerwane połączenia. */
export function reportApiError(error: unknown, where: string) {
  console.error(`[Panel] ${where}:`, error);
  if (!(error instanceof TRPCClientError)) return;
  const code = (error.data as { code?: string } | undefined)?.code;
  if (code && code !== "INTERNAL_SERVER_ERROR") return; // komunikaty dla użytkownika – nie do dziennika
  if (code === "INTERNAL_SERVER_ERROR") return; // awarie serwera zapisuje już serwer
  if (/fetch|network|Failed to fetch|Load failed/i.test(error.message)) return; // chwilowy brak połączenia (np. restart po aktualizacji)
  reportError(`${where}: ${error.message}`, error.stack ?? null);
}

export function startErrorReporting() {
  window.addEventListener("error", e => {
    if (!e.message || /ResizeObserver loop/.test(e.message)) return;
    reportError(
      e.message,
      e.error instanceof Error ? (e.error.stack ?? null) : `${e.filename}:${e.lineno}:${e.colno}`
    );
  });
  window.addEventListener("unhandledrejection", e => {
    const r = e.reason;
    if (r instanceof TRPCClientError) return; // obsłużone w reportApiError
    reportError(
      r instanceof Error ? r.message : String(r),
      r instanceof Error ? (r.stack ?? null) : null
    );
  });
}
