/**
 * Styl wyglądu (dla tej przeglądarki):
 * - „classic” – dotychczasowy,
 * - „glass” – półprzezroczyste karty na kolorowym tle,
 * - „esencja” – styl Zielonej Esencji: czytelność przede wszystkim (spokojne tło, karty z cieniem, równe cyfry, wyraźne wiersze).
 */
export type UiStyle = "classic" | "glass" | "esencja";
const STYLES: UiStyle[] = ["classic", "glass", "esencja"];
export function readUiStyle(): UiStyle {
  try {
    const v = localStorage.getItem("uiStyle") as UiStyle | null;
    return v && STYLES.includes(v) ? v : "classic";
  } catch {
    return "classic";
  }
}
export function applyUiStyle(s: UiStyle = readUiStyle()) {
  const root = document.documentElement;
  root.classList.toggle("glass", s === "glass");
  root.classList.toggle("esencja", s === "esencja");
}
export function saveUiStyle(s: UiStyle) {
  try {
    localStorage.setItem("uiStyle", s);
  } catch {
    /* */
  }
  applyUiStyle(s);
  window.dispatchEvent(new Event("panel-ui-style"));
}
