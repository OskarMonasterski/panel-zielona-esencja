import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import NotFound from "@/pages/NotFound";
import { Route, Switch, useLocation, useSearch } from "wouter";
import { useRole } from "@/hooks/useRole";
import { AREA_LABEL, areaOfHref, canSeeArea } from "@/lib/access";
import { NoModuleAccess } from "@/components/NoModuleAccess";
import ErrorBoundary from "./components/ErrorBoundary";
import { AppShell } from "./components/GlobalSidebar";
import { ThemeProvider } from "./contexts/ThemeContext";
import Home from "./pages/Home";
import Dashboard from "./pages/Dashboard";
import Sales from "./pages/Sales";
import Products from "./pages/Products";
import Orders from "./pages/orders/Orders";
import OrderDetail from "./pages/orders/OrderDetail";
import Shipments from "./pages/Shipments";
import ShipmentDetail from "./pages/ShipmentDetail";
import Expiry from "./pages/Expiry";
import ExpiryCheckPage from "./pages/ExpiryCheck";
import Messages from "./pages/Messages";
import GuidePage from "./pages/Guide";
import { TourHost } from "./components/Tour";
import { useEffect } from "react";
import { useAuth } from "./_core/hooks/useAuth";
import { ForcedPasswordChange, LoginPage } from "./components/Login";
import { ConfirmHost } from "./components/Confirm";
import { NamePromptHost } from "./components/NamePrompt";

/** Na serwerze z kontami: bez logowania – ekran logowania; po haśle tymczasowym – zmiana hasła. */
function AuthGate({ children }: { children: React.ReactNode }) {
  const { mode, user, loading } = useAuth();
  // Imię z konta podpisuje działania (to samo pole co „Podpisujesz się jako” na laptopie).
  useEffect(() => {
    if (mode !== "login" || !user) return;
    try {
      if (localStorage.getItem("panelName") !== user.name) {
        localStorage.setItem("panelName", user.name);
        window.dispatchEvent(new Event("panel-name"));
      }
      if (
        !user.admin &&
        !user.manager &&
        user.role &&
        localStorage.getItem("panelRole") !== user.role
      ) {
        localStorage.setItem("panelRole", user.role);
        window.dispatchEvent(new Event("panel-role"));
      }
    } catch {
      /* */
    }
  }, [mode, user?.name, user?.role, user?.admin, user?.manager]);
  if (loading)
    return (
      <div className="login-page">
        <div className="login-loading">Ładowanie panelu…</div>
      </div>
    );
  if (mode === "login" && !user) return <LoginPage />;
  if (mode === "login" && user?.mustChangePassword)
    return <ForcedPasswordChange name={user.name} />;
  return <>{children}</>;
}

function Router() {
  // Strona spoza działu (np. stara zakładka, wpisany adres) – zamiast treści krótka informacja.
  const [location] = useLocation();
  const search = useSearch();
  const { role } = useRole();
  const area = areaOfHref(`${location}${search ? `?${search}` : ""}`);
  if (!canSeeArea(role, area))
    return <NoModuleAccess module={AREA_LABEL[area]} customer={area === "klienci"} />;
  return (
    <Switch>
      <Route path={"/"} component={Dashboard} />
      <Route path={"/reklamacje"} component={Home} />
      <Route path={"/sprzedaz"} component={Sales} />
      <Route path={"/produkty"} component={Products} />
      <Route path={"/zamowienia"} component={Orders} />
      <Route path={"/zamowienia/:id"} component={OrderDetail} />
      <Route path={"/wysylki"} component={Shipments} />
      <Route path={"/wysylki/:id"} component={ShipmentDetail} />
      <Route path={"/terminy"} component={Expiry} />
      <Route path={"/wiadomosci"} component={Messages} />
      <Route path={"/wiadomosci/:id"} component={Messages} />
      <Route path={"/terminy/kontrola/:id"} component={ExpiryCheckPage} />
      <Route path={"/instrukcja"} component={GuidePage} />
      <Route path={"/404"} component={NotFound} />
      {/* Final fallback route */}
      <Route component={NotFound} />
    </Switch>
  );
}

// NOTE: About Theme
// - First choose a default theme according to your design style (dark or light bg), than change color palette in index.css
//   to keep consistent foreground/background color across components
// - If you want to make theme switchable, pass `switchable` ThemeProvider and use `useTheme` hook

function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider defaultTheme="light" switchable>
        <TooltipProvider>
          <Toaster />
          <ConfirmHost />
          <NamePromptHost />
          <AuthGate>
            <AppShell>
              <Router />
              <TourHost />
            </AppShell>
          </AuthGate>
        </TooltipProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}

export default App;
