import { useEffect, useState } from "react";

export const ROLES = [
  { id: "biuro", label: "Biuro", desc: "Planuje zamówienia, edytuje produkty" },
  { id: "magazyn", label: "Magazyn", desc: "Pakuje i odhacza wysyłki" },
  { id: "produkcja", label: "Produkcja", desc: "Realizuje zamówienia z surowca" },
  { id: "zakupy", label: "Zakupy", desc: "Zamawia surowiec, wpisuje stany" },
] as const;
export type Role = typeof ROLES[number]["id"];

const read = (): Role => { try { const r = localStorage.getItem("panelRole"); return (ROLES.some(x => x.id === r) ? r : "biuro") as Role; } catch { return "biuro"; } };

/** Aktualna rola podglądu (do czasu kont użytkowników). */
export function useRole() {
  const [role, setRoleState] = useState<Role>(read);
  useEffect(() => { const h = () => setRoleState(read()); window.addEventListener("panel-role", h); return () => window.removeEventListener("panel-role", h); }, []);
  const setRole = (r: Role) => { try { localStorage.setItem("panelRole", r); } catch { /* */ } window.dispatchEvent(new Event("panel-role")); };
  return { role, setRole, can: (allowed: Role[]) => allowed.includes(role) };
}
