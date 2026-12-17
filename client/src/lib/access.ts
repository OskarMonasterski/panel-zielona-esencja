import type { Role } from "@/hooks/useRole";

/**
 * Co widzi który dział (menu, strony, widżety i zadania na Pulpicie).
 * - Biuro: wszystko.
 * - Zakupy: wszystko oprócz Obsługi klienta.
 * - Magazyn: tylko Wysyłki na Amazon (FBA).
 * - Produkcja: tylko Produkcja (zamówienia) + Surowce, bo tam wpisuje stany kg.
 */
export type Area =
  | "sprzedaz"
  | "produkcja"
  | "surowce"
  | "magazyn"
  | "terminy"
  | "produkty"
  | "klienci"
  | "wspolne";

export const AREAS_BY_ROLE: Record<Role, Area[]> = {
  biuro: ["sprzedaz", "produkcja", "surowce", "magazyn", "terminy", "produkty", "klienci"],
  zakupy: ["sprzedaz", "produkcja", "surowce", "magazyn", "terminy", "produkty"],
  magazyn: ["magazyn"],
  produkcja: ["produkcja", "surowce"],
};

export const AREA_LABEL: Record<Area, string> = {
  sprzedaz: "Sprzedaż",
  produkcja: "Produkcja",
  surowce: "Surowce i zakupy",
  magazyn: "Wysyłki na Amazon",
  terminy: "Terminy ważności",
  produkty: "Karty produktów",
  klienci: "Obsługa klienta",
  wspolne: "Pulpit",
};

export const canSeeArea = (role: Role | string | null | undefined, area: Area) =>
  area === "wspolne" ||
  !role ||
  (AREAS_BY_ROLE[role as Role] ?? AREAS_BY_ROLE.biuro).includes(area);

/** Do którego działu należy adres strony (z parametrami, np. /sprzedaz?tab=surowce). */
export function areaOfHref(href: string): Area {
  const [path, q = ""] = href.split("?");
  if (path === "/" || path === "") return "wspolne";
  if (path.startsWith("/sprzedaz")) return /(^|&)tab=surowce/.test(q) ? "surowce" : "sprzedaz";
  if (path.startsWith("/zamowienia")) return "produkcja";
  if (path.startsWith("/produkty")) return "produkty";
  if (path.startsWith("/terminy")) return "terminy";
  if (path.startsWith("/wysylki")) return "magazyn";
  if (path.startsWith("/wiadomosci") || path.startsWith("/reklamacje")) return "klienci";
  return "wspolne";
}

export const canSeeHref = (role: Role | string | null | undefined, href: string) =>
  canSeeArea(role, areaOfHref(href));
