/** Styl wyglądu: „klasyczny” albo „szkło” (nowoczesny, półprzezroczysty – jak w nowych telefonach). Dla tej przeglądarki. */
export type UiStyle = "classic" | "glass";
export function readUiStyle(): UiStyle {
  try { return localStorage.getItem("uiStyle") === "glass" ? "glass" : "classic"; } catch { return "classic"; }
}
export function applyUiStyle(s: UiStyle = readUiStyle()) {
  document.documentElement.classList.toggle("glass", s === "glass");
}
export function saveUiStyle(s: UiStyle) {
  try { localStorage.setItem("uiStyle", s); } catch { /* */ }
  applyUiStyle(s);
  window.dispatchEvent(new Event("panel-ui-style"));
}
