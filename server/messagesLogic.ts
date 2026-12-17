/** Centrum wiadomości – logika bez bazy (szablony, kontrola treści przed wysłaniem). */

export type TemplateVars = {
  imie?: string | null;
  zamowienie?: string | null;
  produkt?: string | null;
};

/** Wstawia {imie}, {zamowienie}, {produkt}; brakujące pola znikają razem z nadmiarowymi spacjami. */
export function fillTemplate(body: string, v: TemplateVars) {
  const map: Record<string, string> = {
    imie: v.imie?.trim() ?? "",
    zamowienie: v.zamowienie?.trim() ?? "",
    produkt: v.produkt?.trim() ?? "",
  };
  return body
    .replace(/\{(imie|zamowienie|produkt)\}/g, (_, k: string) => map[k])
    .replace(/[ \t]+([,.!?])/g, "$1")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}

/**
 * Ostrzeżenia przed wysłaniem (zasady Amazona dla wiadomości do kupujących): bez linków, adresów e-mail i telefonów,
 * bez próśb o opinię w zamian za coś. Nie blokują – pokazują, co poprawić.
 */
export function replyWarnings(body: string, channel: string): string[] {
  const w: string[] = [];
  const t = body.trim();
  if (!t) return ["Odpowiedź jest pusta."];
  if (/\{(imie|zamowienie|produkt)\}/.test(t))
    w.push("Zostało pole z szablonu w nawiasach { } – uzupełnij je.");
  if (channel === "amazon") {
    if (/https?:\/\/|www\.|\b[a-z0-9-]+\.(de|pl|com|eu|net|org)\b/i.test(t))
      w.push("Amazon nie pozwala wysyłać linków.");
    if (/[\w.+-]+@[\w-]+\.[\w.]+/.test(t)) w.push("Amazon nie pozwala podawać adresów e-mail.");
    if (/(\+?\d[\d\s/-]{8,}\d)/.test(t))
      w.push("Wygląda na numer telefonu – Amazon tego nie pozwala.");
    if (/(bewertung|rezension|feedback|review|opini)/i.test(t))
      w.push(
        "Prośba o opinię lub recenzję – Amazon pozwala tylko na neutralną prośbę, bez nagrody i bez sugerowania oceny."
      );
  }
  if (t.length > 4000) w.push("Odpowiedź jest bardzo długa (ponad 4000 znaków).");
  return w;
}

export const DEFAULT_TEMPLATES: Array<{ title: string; body: string; lang: string }> = [
  {
    title: "Paczka w drodze",
    lang: "de",
    body: "Hallo {imie},\n\nvielen Dank für Ihre Nachricht. Ihre Bestellung {zamowienie} ist bereits unterwegs und sollte in den nächsten Tagen bei Ihnen ankommen.\n\nMit freundlichen Grüßen\nIhr Kundenservice",
  },
  {
    title: "Zwrot / odesłanie",
    lang: "de",
    body: "Hallo {imie},\n\nes tut uns leid, dass Sie mit {produkt} nicht zufrieden sind. Sie können den Artikel über Ihr Kundenkonto zurücksenden – nach Eingang erstatten wir den Betrag.\n\nMit freundlichen Grüßen\nIhr Kundenservice",
  },
  {
    title: "Wymiana / zwrot pieniędzy",
    lang: "de",
    body: "Hallo {imie},\n\nvielen Dank für Ihre Nachricht und entschuldigen Sie die Unannehmlichkeiten. Wir senden Ihnen gerne Ersatz für {produkt} oder erstatten den Kaufpreis – bitte teilen Sie uns mit, was Ihnen lieber ist.\n\nMit freundlichen Grüßen\nIhr Kundenservice",
  },
  {
    title: "Termin ważności (MHD)",
    lang: "de",
    body: "Hallo {imie},\n\nvielen Dank für Ihre Frage. Das Mindesthaltbarkeitsdatum von {produkt} liegt bei aktuell versendeter Ware bei mindestens … Monaten.\n\nMit freundlichen Grüßen\nIhr Kundenservice",
  },
  {
    title: "Podziękowanie",
    lang: "de",
    body: "Hallo {imie},\n\nvielen Dank für Ihre Rückmeldung! Wenn Sie noch Fragen haben, melden Sie sich gerne.\n\nMit freundlichen Grüßen\nIhr Kundenservice",
  },
];

/** Platformy wiadomości i ich rynek. Niemcy: Amazon, eBay; Polska: Allegro, InPost, Temu, Erli. */
export type Platform = {
  id: string;
  label: string;
  market: "DE" | "PL";
  color: string;
  custom?: boolean;
};
export const BUILTIN_PLATFORMS: Platform[] = [
  { id: "amazon", label: "Amazon", market: "DE", color: "#232f3e" },
  { id: "ebay", label: "eBay", market: "DE", color: "#0064d2" },
  { id: "allegro", label: "Allegro", market: "PL", color: "#ff5a00" },
  { id: "inpost", label: "InPost", market: "PL", color: "#ffcd00" },
  { id: "temu", label: "Temu", market: "PL", color: "#fb7701" },
  { id: "erli", label: "Erli", market: "PL", color: "#7b3fe4" },
];
/** Identyfikator platformy z nazwy: małe litery, bez polskich znaków (np. „Kaufland DE” → kaufland-de). */
export function platformId(label: string) {
  return label
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/ł/g, "l")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 30);
}
