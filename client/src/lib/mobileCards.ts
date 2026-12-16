/**
 * Telefon: tabele z klasą „m-cards” wyświetlają się jako karty. Każda komórka dostaje podpis z nagłówka kolumny
 * (data-l), a kolumna z produktem/nazwą – całą szerokość karty (data-full). Działa dla tabel dodawanych w każdej chwili.
 */
const FULL = /^(produkt|wysyłka|zamówienie|kontrola|surowiec|nazwa)/i;

function labelOf(th: HTMLTableCellElement | undefined) {
  if (!th) return "";
  const first = th.querySelector("span") ?? th.firstChild;
  return (first?.textContent ?? th.textContent ?? "").trim();
}

function label(table: HTMLTableElement) {
  const head = table.tHead?.rows[0];
  if (!head) return;
  const cells = Array.from(head.cells);
  for (const body of Array.from(table.tBodies))
    for (const row of Array.from(body.rows)) {
      let col = 0;
      for (const td of Array.from(row.cells)) {
        if (!td.hasAttribute("data-l")) {
          const th = cells.find(
            (_, i) => cells.slice(0, i).reduce((a, c) => a + c.colSpan, 0) === col
          );
          const text = labelOf(th);
          td.setAttribute("data-l", td.colSpan > 1 ? "" : text);
          if (FULL.test(text) || td.colSpan > 1) td.setAttribute("data-full", "1");
        }
        col += td.colSpan;
      }
    }
}

export function startMobileCards() {
  let queued = false;
  const run = () => {
    queued = false;
    document.querySelectorAll<HTMLTableElement>("table.m-cards").forEach(label);
  };
  new MutationObserver(() => {
    if (!queued) {
      queued = true;
      requestAnimationFrame(run);
    }
  }).observe(document.body, { childList: true, subtree: true });
  run();
}
