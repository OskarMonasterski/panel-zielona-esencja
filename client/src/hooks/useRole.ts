import { useEffect, useState } from "react";
import { trpc } from "@/lib/trpc";

export const ROLES = [
  { id: "biuro", label: "Biuro", desc: "Planuje zamówienia, edytuje produkty" },
  { id: "magazyn", label: "Magazyn", desc: "Pakuje i odhacza wysyłki" },
  { id: "produkcja", label: "Produkcja", desc: "Realizuje zamówienia z surowca" },
  { id: "zakupy", label: "Zakupy", desc: "Zamawia surowiec, wpisuje stany" },
] as const;
export type Role = (typeof ROLES)[number]["id"];

const isRole = (r: unknown): r is Role => ROLES.some(x => x.id === r);
const read = (): Role => {
  try {
    const r = localStorage.getItem("panelRole");
    return isRole(r) ? r : "biuro";
  } catch {
    return "biuro";
  }
};

/**
 * Dział, w którym pracujesz.
 * - Laptop (bez logowania): wybór w przeglądarce („Podgląd jako”).
 * - Konta (serwer): dział z konta; administrator i kierownik mogą przełączać się między działami.
 */
export function useRole() {
  const me = trpc.auth.me.useQuery(undefined, { retry: false, staleTime: 60_000 });
  const [picked, setPicked] = useState<Role>(read);
  useEffect(() => {
    const h = () => setPicked(read());
    window.addEventListener("panel-role", h);
    return () => window.removeEventListener("panel-role", h);
  }, []);
  const account = me.data?.mode === "login" ? me.data.user : null;
  const canSwitch = !account || account.admin || account.manager;
  const role: Role =
    account && !canSwitch ? (isRole(account.role) ? account.role : "biuro") : picked;
  const setRole = (r: Role) => {
    if (!canSwitch) return;
    try {
      localStorage.setItem("panelRole", r);
    } catch {
      /* */
    }
    window.dispatchEvent(new Event("panel-role"));
  };
  return {
    role,
    setRole,
    canSwitch,
    accountRole: account?.role ?? null,
    can: (allowed: Role[]) => allowed.includes(role),
  };
}
