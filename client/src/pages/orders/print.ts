/** Kartka dla produkcji: duże litery, pola do wpisania ręcznie, druk przez ukrytą ramkę (bez wyskakujących okien). */
type PrintLine = {
  priority: boolean;
  qtyFba: number;
  qtyFbm: number;
  total: number;
  cartons: number | null;
  plannedDate: string | null;
  notes: string | null;
  producedQty: number;
  stage: string;
  product: {
    ean: string;
    namePl: string;
    nameDe: string | null;
    unitWeightG: number | null;
  } | null;
  raw: { name: string; stockKg: number | null } | null;
  orderTitle?: string;
};

const esc = (s: unknown) =>
  String(s ?? "").replace(
    /[&<>"]/g,
    c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!
  );
const num = (n: number | null | undefined, d = 0) =>
  n == null ? "" : n.toLocaleString("pl-PL", { maximumFractionDigits: d });
const day = (iso: string | null) =>
  iso
    ? new Date(`${iso}T00:00:00`).toLocaleDateString("pl-PL", { day: "2-digit", month: "2-digit" })
    : "";

export function printProductionSheet(opts: {
  title: string;
  subtitle?: string;
  lines: PrintLine[];
  showOrder?: boolean;
  who?: string | null;
}) {
  const { title, subtitle, lines, showOrder, who } = opts;
  const rows = lines
    .map(
      (l, i) => `<tr class="${l.priority ? "urgent" : ""}">
      <td class="c">${i + 1}</td>
      <td class="prod">${l.priority ? '<span class="pilne">PILNE</span> ' : ""}<b>${esc(l.product?.namePl ?? "—")}</b>${showOrder && l.orderTitle ? `<small>${esc(l.orderTitle)}</small>` : ""}</td>
      <td class="ean">${esc(l.product?.ean ?? "")}</td>
      <td class="n big">${num(Math.max(0, l.total - (l.producedQty ?? 0)))}${l.producedQty ? `<small>z ${num(l.total)} (zrobiono już ${num(l.producedQty)})</small>` : ""}</td>
      <td class="box"></td>
      <td class="box"></td>
      <td class="box"></td>
    </tr>`
    )
    .join("");
  const sum = lines.reduce((s, l) => s + Math.max(0, l.total - (l.producedQty ?? 0)), 0);
  const now = new Date().toLocaleString("pl-PL", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
  const html = `<!doctype html><html lang="pl"><head><meta charset="utf-8"><title>${esc(title)}</title><style>
    @page { size: A4 landscape; margin: 10mm; }
    * { box-sizing: border-box; }
    body { margin: 0; font-family: Arial, Helvetica, sans-serif; color: #000; font-size: 14pt; }
    header { display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 2px solid #000; padding-bottom: 6px; margin-bottom: 8px; }
    h1 { margin: 0; font-size: 20pt; }
    .sub { font-size: 11pt; margin-top: 2px; }
    .brand { font-size: 10pt; font-weight: bold; letter-spacing: .08em; text-align: right; }
    .sum { font-size: 12pt; margin: 0 0 8px; }
    .notes { border: 1.5px solid #000; padding: 6px 8px; margin: 0 0 8px; font-size: 12pt; }
    table { width: 100%; border-collapse: collapse; }
    th, td { border: 1px solid #000; padding: 5px 6px; vertical-align: top; }
    th { background: #e6e6e6; font-size: 10.5pt; text-align: left; }
    td.c, th.c { text-align: center; } td.n, th.n { text-align: right; white-space: nowrap; }
    td.big { font-size: 17pt; font-weight: bold; }
    td small { display: block; font-size: 9.5pt; font-weight: normal; color: #333; }
    td.prod b { font-size: 15pt; } td.prod em { display: block; font-size: 10.5pt; margin-top: 2px; }
    td.raw { font-size: 11pt; }
    td.box { width: 15%; height: 44px; } td.ean { font-size: 12.5pt; white-space: nowrap; letter-spacing: .03em; }
    tr.urgent td { border-width: 2px; }
    .pilne { border: 2px solid #000; padding: 0 4px; font-size: 10pt; font-weight: bold; }
    tr { page-break-inside: avoid; }
    thead { display: table-header-group; }
    footer { margin-top: 8px; font-size: 9.5pt; display: flex; justify-content: space-between; }
  </style></head><body>
    <header><div><h1>${esc(title)}</h1>${subtitle ? `<div class="sub">${esc(subtitle)}</div>` : ""}</div><div class="brand">ZIELONA ESENCJA<br>LISTA DLA PRODUKCJI</div></header>
    <p class="sum">Pozycji: <b>${lines.length}</b> · Razem do zrobienia: <b>${num(sum)}</b> szt.</p>
    <table><thead><tr><th class="c">Lp.</th><th>Produkt</th><th>EAN</th><th class="n">Ile zrobić (szt.)</th><th>Ile zrobiono</th><th>Kto zrobił</th><th>Data</th></tr></thead><tbody>${rows}</tbody></table>
    <footer><span>Wydrukowano ${now}${who ? ` · ${esc(who)}` : ""}</span><span>Po zrobieniu wpiszcie ilości w panelu (Zamówienia).</span></footer>
  </body></html>`;
  const frame = document.createElement("iframe");
  frame.style.cssText =
    "position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden";
  document.body.appendChild(frame);
  const doc = frame.contentDocument!;
  doc.open();
  doc.write(html);
  doc.close();
  const go = () => {
    frame.contentWindow!.focus();
    frame.contentWindow!.print();
    setTimeout(() => frame.remove(), 60_000);
  };
  if (doc.readyState === "complete") setTimeout(go, 150);
  else frame.onload = go;
}
