import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import NotFound from "@/pages/NotFound";
import { Route, Switch } from "wouter";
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

function Router() {
  // make sure to consider if you need authentication for certain routes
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
      <ThemeProvider
        defaultTheme="light"
        switchable
      >
        <TooltipProvider>
          <Toaster />
          <AppShell><Router /></AppShell>
        </TooltipProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}

export default App;
