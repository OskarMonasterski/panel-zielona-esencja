import { useEffect, useState } from "react";
import { useLocation } from "wouter";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { Bug, CheckCircle2, Gift, Send, X } from "lucide-react";
import { CHANGELOG, CHANGELOG_VERSION } from "@/changelog";

const readName = () => { try { return localStorage.getItem("panelName") ?? ""; } catch { return ""; } };

/** „Co nowego” – lista ostatnich zmian; kropka, dopóki nie przeczytasz. */
export function WhatsNew() {
  const [open, setOpen] = useState(false);
  const [seen, setSeen] = useState(() => { try { return localStorage.getItem("changelogSeen") === CHANGELOG_VERSION; } catch { return true; } });
  const openIt = () => { setOpen(true); setSeen(true); try { localStorage.setItem("changelogSeen", CHANGELOG_VERSION); } catch { /* */ } };
  return <>
    <button className="topbar-icon has-dot" onClick={openIt} aria-label="Co nowego w panelu" title="Co nowego">{!seen && <span className="topbar-dot" />}<Gift size={18} /></button>
    {open && <div className="modal-backdrop" onClick={() => setOpen(false)}><div className="modal-card wide" onClick={e => e.stopPropagation()} role="dialog" aria-label="Co nowego">
      <header><h3><Gift size={17} />Co nowego w panelu</h3><button className="sc-icon-btn" onClick={() => setOpen(false)} aria-label="Zamknij okno"><X size={16} /></button></header>
      <ChangelogList />
    </div></div>}
  </>;
}

/** Lista zmian pogrupowana po modułach (prefiks „Sprzedaż: …” → kategoria). Najnowsze rozwinięte, starsze zwinięte. */
const MODULES: Array<[RegExp, string, string]> = [
  [/Termin(y|ów) ważności|^Terminy/i, "Terminy ważności", "m-exp"],
  [/Wysyłk|MM |etykiet|kartonów/i, "Wysyłki", "m-ship"],
  [/Sprzedaż|Sprzedaży|sezon/i, "Sprzedaż", "m-sales"],
  [/Zamówieni|Z braków|produkcj|Kartka/i, "Zamówienia i produkcja", "m-orders"],
  [/Menedżer|Subiekt|surowc|Surowc|produkt/i, "Produkty i surowce", "m-prod"],
];
function moduleOf(item: string): { mod: string; cls: string; text: string } {
  const m = item.match(/^([^:]{2,40}):\s+(.*)$/);
  const head = m?.[1] ?? "";
  const hit = MODULES.find(([re]) => head && re.test(head)) ?? MODULES.find(([re]) => re.test(item));
  if (!hit) return { mod: "Panel", cls: "m-panel", text: item };
  return { mod: hit[1], cls: hit[2], text: m && hit[0].test(head) ? m[2].charAt(0).toUpperCase() + m[2].slice(1) : item };
}
function ChangelogList() {
  const [open, setOpen] = useState<number[]>([0, 1]);
  return <div className="changelog cl2">{CHANGELOG.map((c, i) => {
    const groups = new Map<string, { cls: string; items: string[] }>();
    for (const it of c.items) { const { mod, cls, text } = moduleOf(it); const g = groups.get(mod) ?? { cls, items: [] }; g.items.push(text); groups.set(mod, g); }
    const isOpen = open.includes(i);
    return <section key={i} className={`cl-entry ${isOpen ? "open" : ""}`}>
      <button className="cl-head" onClick={() => setOpen(o => o.includes(i) ? o.filter(x => x !== i) : [...o, i])}>
        <span className="cl-date">{new Date(`${c.date}T00:00:00`).toLocaleDateString("pl-PL", { day: "numeric", month: "short" })}</span>
        <b>{c.title}</b>
        <span className="cl-mods">{Array.from(groups.entries()).map(([m, g]) => <span key={m} className={`cl-chip ${g.cls}`}>{m}</span>)}</span>
        <span className="cl-toggle">{isOpen ? "zwiń" : `${c.items.length} zmian`}</span>
      </button>
      {isOpen && <div className="cl-body">{Array.from(groups.entries()).map(([m, g]) => <div key={m} className="cl-group"><span className={`cl-chip ${g.cls}`}>{m}</span><ul>{g.items.map((t, k) => <li key={k}>{t}</li>)}</ul></div>)}</div>}
    </section>;
  })}</div>;
}

/** Zgłoś błąd – zapis w panelu (Slack #strona_poprawki dojdzie po dodaniu webhooka). */
export function BugReport() {
  const [location] = useLocation();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [who, setWho] = useState(readName);
  const [tab, setTab] = useState<"new" | "list">("new");
  const utils = trpc.useUtils();
  const list = trpc.bugs.list.useQuery(undefined, { enabled: open });
  const create = trpc.bugs.create.useMutation({ onSuccess: () => { toast.success("Dziękujemy – zgłoszenie zapisane", { icon: <CheckCircle2 size={16} /> }); setText(""); setTab("list"); utils.bugs.invalidate(); }, onError: e => toast.error(e.message) });
  const status = trpc.bugs.setStatus.useMutation({ onSuccess: () => utils.bugs.invalidate() });
  useEffect(() => { if (open) setWho(readName()); }, [open]);
  const pending = (list.data ?? []).filter(b => b.status === "nowe").length;
  return <>
    <button className="topbar-icon" onClick={() => setOpen(true)} aria-label="Zgłoś błąd na stronie" title="Zgłoś błąd"><Bug size={18} /></button>
    {open && <div className="modal-backdrop" onClick={() => setOpen(false)}><div className="modal-card wide" onClick={e => e.stopPropagation()} role="dialog" aria-label="Zgłoś błąd">
      <header><h3><Bug size={17} />Zgłoś błąd lub pomysł</h3><button className="sc-icon-btn" onClick={() => setOpen(false)} aria-label="Zamknij okno"><X size={16} /></button></header>
      <div className="seg pc-tabs"><button className={tab === "new" ? "on" : ""} onClick={() => setTab("new")}>Nowe zgłoszenie</button><button className={tab === "list" ? "on" : ""} onClick={() => setTab("list")}>Zgłoszenia{pending ? ` (${pending} otwarte)` : ""}</button></div>
      {tab === "new" ? <>
        <p className="sc-muted small">Opisz, co nie działa albo co poprawić. Panel sam dopisze stronę ({location}), datę i godzinę.</p>
        <textarea className="ord-notes" rows={5} value={text} onChange={e => setText(e.target.value)} placeholder="np. W zamówieniu po kliknięciu „Wpisz wykonanie” nic się nie dzieje…" autoFocus />
        <div className="dlg-grid"><label>Twoje imię<input list="panel-names" value={who} onChange={e => setWho(e.target.value)} placeholder="imię" /></label></div>
        <div className="pc-actions"><span className="pf-optional">Zgłoszenie trafi też na Slacka (#strona_poprawki) przy najbliższym sprawdzeniu – co godzinę w dni robocze.</span><button className="sc-chip" onClick={() => setOpen(false)}>Anuluj</button><button className="button primary small" disabled={text.trim().length < 5 || create.isPending} onClick={() => create.mutate({ text: text.trim(), page: location, who: who.trim() || null })}><Send size={13} />Wyślij zgłoszenie</button></div>
      </> : <ul className="bug-list">{(list.data ?? []).map(b => <li key={b.id} className={b.status}>
        <div><p>{b.text}</p><small>{b.who ?? "—"}{b.role ? ` (${b.role})` : ""} · {b.page} · {b.createdAt ? new Date(b.createdAt).toLocaleString("pl-PL") : ""}</small></div>
        <button className={`sc-chip tiny ${b.status === "zrobione" ? "on" : ""}`} onClick={() => status.mutate({ id: b.id, status: b.status === "nowe" ? "zrobione" : "nowe" })}>{b.status === "zrobione" ? "✓ zrobione" : "oznacz jako zrobione"}</button>
      </li>)}{!list.data?.length && <p className="sc-muted small">Brak zgłoszeń.</p>}</ul>}
    </div></div>}
  </>;
}
