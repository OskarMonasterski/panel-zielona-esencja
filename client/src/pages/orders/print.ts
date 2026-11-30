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
  product: { ean: string; namePl: string; nameDe: string | null; unitWeightG: number | null } | null;
  raw: { name: string; stockKg: number | null } | null;
  orderTitle?: string;
};

const esc = (s: unknown) => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));
const num = (n: number | null | undefined, d = 0) => n == null ? "" : n.toLocaleString("pl-PL", { maximumFractionDigits: d });
const day = (iso: string | null) => iso ? new Date(`${iso}T00:00:00`).toLocaleDateString("pl-PL", { day: "2-digit", month: "2-digit" }) : "";

export function printProductionSheet(opts: { title: string; subtitle?: string; notes?: string | null; lines: PrintLine[]; showOrder?: boolean; who?: string | null }) {
  const { title, subtitle, notes, lines, showOrder, who } = opts;
  const rows = lines.map((l, i) => {
    const kg = l.product?.unitWeightG ? (l.total * l.product.unitWeightG) / 1000 : null;
    const left = Math.max(0, l.total - (l.producedQty ?? 0));
    return `<tr class="${l.priority ? "urgent" : ""}">
      <td class="c">${i + 1}</td>
      <td class="prod">${l.priority ? '<span class="pilne">PILNE</span> ' : ""}<b>${esc(l.product?.namePl ?? "—")}</b><small>EAN ${esc(l.product?.ean ?? "")}${showOrder && l.orderTitle ? ` · ${esc(l.orderTitle)}` : ""}</small>${l.notes ? `<em>Uwaga: ${esc(l.notes)}</em>` : ""}</td>
      <td class="n">${l.qtyFba ? num(l.qtyFba) : "—"}</td>
      <td class="n">${l.qtyFbm ? num(l.qtyFbm) : "—"}</td>
      <td class="n big">${num(l.total)}${l.producedQty ? `<small>zostało ${num(left)}</small>` : ""}</td>
      <td class="n">${num(l.cartons) || "—"}</td>
      <td class="raw">${l.raw ? `${esc(l.raw.name)}${kg != null ? `<small>potrzeba ${num(kg, 1)} kg</small>` : ""}` : "—"}</td>
      <td class="c">${day(l.plannedDate) || ""}</td>
      <td class="box"></td>
      <td class="box"></td>
      <td class="box wide"></td>
    </tr>`;
  }).join("");
  const sumFba = lines.reduce((s, l) => s + l.qtyFba, 0), sumFbm = lines.reduce((s, l) => s + l.qtyFbm, 0);
  const now = new Date().toLocaleString("pl-PL", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
  const html = `<!doctype html><html lang="pl"><head><meta charset="utf-8"><title>${esc(title)}</title><style>
    @page { size: A4 landscape; margin: 10mm; }
    * { box-sizing: border-box; }
    body { margin: 0; font-family: Arial, Helvetica, sans-serif; color: #000; font-size: 13pt; }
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
    td.big { font-size: 15pt; font-weight: bold; }
    td small { display: block; font-size: 9.5pt; font-weight: normal; color: #333; }
    td.prod b { font-size: 13.5pt; } td.prod em { display: block; font-size: 10.5pt; margin-top: 2px; }
    td.raw { font-size: 11pt; }
    td.box { min-width: 70px; height: 38px; } td.box.wide { min-width: 120px; }
    tr.urgent td { border-width: 2px; }
    .pilne { border: 2px solid #000; padding: 0 4px; font-size: 10pt; font-weight: bold; }
    tr { page-break-inside: avoid; }
    thead { display: table-header-group; }
    footer { margin-top: 8px; font-size: 9.5pt; display: flex; justify-content: space-between; }
  </style></head><body>
    <header><div><h1>${esc(title)}</h1>${subtitle ? `<div class="sub">${esc(subtitle)}</div>` : ""}</div><div class="brand">ZIELONA ESENCJA<br>LISTA DLA PRODUKCJI</div></header>
    <p class="sum">Pozycji: <b>${lines.length}</b> · Na FBA: <b>${num(sumFba)}</b> szt. · Na FBM: <b>${num(sumFbm)}</b> szt. · Razem: <b>${num(sumFba + sumFbm)}</b> szt.</p>
    ${notes ? `<div class="notes"><b>Uwagi biura:</b> ${esc(notes)}</div>` : ""}
    <table><thead><tr><th class="c">Lp.</th><th>Produkt</th><th class="n">Na FBA</th><th class="n">Na FBM</th><th class="n">Razem szt.</th><th class="n">Kartony</th><th>Surowiec</th><th class="c">Termin</th><th>Zrobiono szt.</th><th>Data</th><th>Podpis</th></tr></thead><tbody>${rows}</tbody></table>
    <footer><span>Wydrukowano ${now}${who ? ` · ${esc(who)}` : ""}</span><span>Po zrobieniu wpiszcie ilości w panelu (Zamówienia).</span></footer>
  </body></html>`;
  const frame = document.createElement("iframe");
  frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden";
  document.body.appendChild(frame);
  const doc = frame.contentDocument!;
  doc.open(); doc.write(html); doc.close();
  const go = () => { frame.contentWindow!.focus(); frame.contentWindow!.print(); setTimeout(() => frame.remove(), 60_000); };
  if (doc.readyState === "complete") setTimeout(go, 150); else frame.onload = go;
}
