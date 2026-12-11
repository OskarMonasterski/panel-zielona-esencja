import { trpc } from "@/lib/trpc";
import { COOKIE_NAME, UNAUTHED_ERR_MSG } from '@shared/const';
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { httpBatchLink, TRPCClientError } from "@trpc/client";
import { createRoot } from "react-dom/client";
import { startMobileCards } from "./lib/mobileCards";
import superjson from "superjson";
import App from "./App";
import { startLogin } from "./const";
import "./index.css";
import "./dark.css";
import "./dark-extra.css";

const queryClient = new QueryClient();

// Automatyczne odświeżenie strony po aktualizacji panelu (zmiana wersji na serwerze).
(function watchForUpdates() {
  let known: string | null = null;
  const check = async () => {
    try {
      const response = await fetch("/api/version", { cache: "no-store" });
      if (!response.ok) return;
      const { version } = await response.json();
      if (known && version !== known) window.location.reload();
      known = version;
    } catch {
      // serwer chwilowo niedostępny (np. restart po aktualizacji) – spróbujemy ponownie
    }
  };
  check();
  window.setInterval(check, 10_000);
})();

const redirectToLoginIfUnauthorized = (error: unknown) => {
  if (!(error instanceof TRPCClientError)) return;
  if (typeof window === "undefined") return;

  const isUnauthorized = error.message === UNAUTHED_ERR_MSG;

  if (!isUnauthorized) return;

  startLogin();
};

queryClient.getQueryCache().subscribe(event => {
  if (event.type === "updated" && event.action.type === "error") {
    const error = event.query.state.error;
    redirectToLoginIfUnauthorized(error);
    console.error("[API Query Error]", error);
  }
});

queryClient.getMutationCache().subscribe(event => {
  if (event.type === "updated" && event.action.type === "error") {
    const error = event.mutation.state.error;
    redirectToLoginIfUnauthorized(error);
    console.error("[API Mutation Error]", error);
  }
});

const trpcClient = trpc.createClient({
  links: [
    httpBatchLink({
      url: "/api/trpc",
      transformer: superjson,
      headers() {
        // Podgląd ról (biuro / magazyn / produkcja / zakupy) – do czasu kont użytkowników.
        try { return { "x-panel-role": localStorage.getItem("panelRole") || "biuro" }; } catch { return {}; }
      },
      fetch(input, init) {
        return globalThis.fetch(input, {
          ...(init ?? {}),
          credentials: "include",
        });
      },
    }),
  ],
});

/** Podpis autorów (widoczny w konsoli przeglądarki). */
console.info("%cZielona Esencja – panel operacyjny%c\n© 2026 Zielona Esencja · autor: Oskar Monasterski · ZE-panel/OM\nKopiowanie bez zgody zabronione.", "color:#1A791F;font-weight:800;font-size:14px", "color:#5d7564");
(window as unknown as Record<string, unknown>).__ZE_PANEL__ = Object.freeze({ autorzy: ["Oskar Monasterski"], firma: "Zielona Esencja", rok: 2026 });

/** Ekran startowy: pokazywany raz na sesję, co najmniej ~1,6 s (żeby animacja się dokończyła), potem płynnie znika. */
(() => {
  const el = document.getElementById("splash");
  if (!el || document.documentElement.classList.contains("no-splash")) { el?.remove(); return; }
  const minMs = 1600;
  const elapsed = performance.now();
  const hide = () => { el.classList.add("hide"); try { sessionStorage.setItem("splashShown", "1"); } catch { /* */ } setTimeout(() => el.remove(), 700); };
  el.addEventListener("click", hide);
  setTimeout(hide, Math.max(300, minMs - elapsed));
})();

startMobileCards();
createRoot(document.getElementById("root")!).render(
  <trpc.Provider client={trpcClient} queryClient={queryClient}>
    <QueryClientProvider client={queryClient}>
      <App />
    </QueryClientProvider>
  </trpc.Provider>
);
