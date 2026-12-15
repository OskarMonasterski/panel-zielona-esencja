import { useEffect, useState } from "react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { useTheme } from "@/contexts/ThemeContext";
import { Bell, Database, Download, HardDriveDownload, Info, Moon, Palette, Pin, Power, Save, ScrollText, Settings, Snowflake, Sun, Trash2, UserRound, X } from "lucide-react";
import { useRole } from "@/hooks/useRole";
import { inSeason, useHoliday, type SnowLevel } from "@/lib/holiday";

const pref = (k: string, d: string) => { try { return localStorage.getItem(k) ?? d; } catch { return d; } };
const fmtSize = (b: number) => b > 1024 * 1024 ? `${(b / 1024 / 1024).toLocaleString("pl-PL", { maximumFractionDigits: 1 })} MB` : `${Math.round(b / 1024)} KB`;

/** Ustawienia panelu w jednym miejscu (koło zębate na górnym pasku). Źródło danych zostaje w module Sprzedaż. */
export function SettingsButton({ autoHide, setAutoHide }: { autoHide: boolean; setAutoHide: (v: boolean) => void }) {
  const [open, setOpen] = useState<Tab | null>(null);
  // Inne miejsca panelu (np. menu Pomoc) mogą otworzyć Ustawienia od razu na wybranej zakładce.
  useEffect(() => { const h = (e: Event) => setOpen(((e as CustomEvent<Tab>).detail) || "wyglad"); window.addEventListener("panel-open-settings", h); return () => window.removeEventListener("panel-open-settings", h); }, []);
  return <>
    <button className="topbar-icon" onClick={() => setOpen("wyglad")} aria-label="Ustawienia panelu" title="Ustawienia"><Settings size={18} /></button>
    {open && <SettingsPanel initial={open} onClose={() => setOpen(null)} autoHide={autoHide} setAutoHide={setAutoHide} />}
  </>;
}
export const openSettings = (tab: Tab) => window.dispatchEvent(new CustomEvent("panel-open-settings", { detail: tab }));

export type Tab = "wyglad" | "pasek" | "imie" | "progi" | "dymki" | "kopie" | "autostart" | "bledy" | "info";
const NAV: Array<{ group: string; items: Array<[Tab, string, typeof Palette]> }> = [
  { group: "Ogólne", items: [["wyglad", "Wygląd", Palette], ["pasek", "Górny pasek", Pin], ["imie", "Twoje imię", UserRound]] },
  { group: "Powiadomienia", items: [["progi", "Progi sprzedaży", Bell], ["dymki", "Dymki i Slack", Bell]] },
  { group: "System", items: [["kopie", "Kopie zapasowe", Database], ["autostart", "Autostart", Power], ["bledy", "Dziennik błędów", ScrollText], ["info", "O panelu", Info]] },
];
function SettingsPanel({ initial, onClose, autoHide, setAutoHide }: { initial: Tab; onClose: () => void; autoHide: boolean; setAutoHide: (v: boolean) => void }) {
  const [tab, setTab] = useState<Tab>(initial);
  useEffect(() => { const h = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); }; window.addEventListener("keydown", h); return () => window.removeEventListener("keydown", h); }, [onClose]);
  return <div className="modal-backdrop" onClick={onClose}><div className="modal-card settings-card" onClick={e => e.stopPropagation()} role="dialog" aria-label="Ustawienia">
    <header><h3><Settings size={17} />Ustawienia</h3><button className="sc-icon-btn" onClick={onClose} aria-label="Zamknij okno"><X size={16} /></button></header>
    <div className="settings-layout">
      <nav className="settings-nav">
        {NAV.map(g => <div key={g.group} className="set-nav-group"><div className="set-nav-label">{g.group}</div>{g.items.map(([k, l, I]) => <button key={k} className={tab === k ? "on" : ""} onClick={() => setTab(k)}><I size={15} />{l}</button>)}</div>)}
      </nav>
      <div className="settings-body">
        {(tab === "wyglad" || tab === "pasek" || tab === "imie") && <Appearance part={tab} autoHide={autoHide} setAutoHide={setAutoHide} />}
        {(tab === "progi" || tab === "dymki") && <Notifications part={tab} />}
        {(tab === "kopie" || tab === "autostart") && <Backups part={tab} />}
        {tab === "bledy" && <ErrorLog />}
        {tab === "info" && <About />}
      </div>
    </div>
  </div></div>;
}

function Appearance({ part, autoHide, setAutoHide }: { part: "wyglad" | "pasek" | "imie"; autoHide: boolean; setAutoHide: (v: boolean) => void }) {
  const { theme, toggleTheme } = useTheme();
  const [name, setName] = useState(() => pref("panelName", ""));
  const saveName = () => { try { localStorage.setItem("panelName", name.trim()); } catch { /* */ } window.dispatchEvent(new Event("panel-name")); toast.success(name.trim() ? `Zapisano – podpisujesz się jako ${name.trim()}` : "Usunięto imię"); };
  return <>
    {part === "wyglad" && <section className="set-sec"><h4>Tryb jasny / ciemny</h4><p className="set-help">Ciemny tryb jest wygodniejszy wieczorem i na słabszym monitorze.</p>
      <div className="seg"><button className={theme !== "dark" ? "on" : ""} onClick={() => theme === "dark" && toggleTheme?.()}><Sun size={13} />Jasny</button><button className={theme === "dark" ? "on" : ""} onClick={() => theme !== "dark" && toggleTheme?.()}><Moon size={13} />Ciemny</button></div>
    </section>}
    {part === "wyglad" && <HolidaySettings />}
    {part === "pasek" && <section className="set-sec"><h4>Górny pasek</h4>
      <label className="set-row"><input type="radio" checked={autoHide} onChange={() => setAutoHide(true)} /><span><b>Chowaj przy przewijaniu w dół</b><small>Więcej miejsca na tabele; pasek wraca, gdy przewiniesz w górę.</small></span></label>
      <label className="set-row"><input type="radio" checked={!autoHide} onChange={() => setAutoHide(false)} /><span><b>Zawsze widoczny</b><small>To samo ustawisz pinezką po prawej na pasku skrótów.</small></span></label>
    </section>}
    {part === "imie" && <section className="set-sec"><h4><UserRound size={14} />Podpisujesz się jako</h4>
      <div className="set-inline"><input list="panel-names" value={name} onChange={e => setName(e.target.value)} placeholder="Twoje imię" onKeyDown={e => { if (e.key === "Enter") saveName(); }} /><button className="button primary small" onClick={saveName}><Save size={13} />Zapisz</button></div>
      <p className="set-help">Imię zapisuje się przy wykonaniu, MM, spakowanych kartonach i notatkach. Pamiętane w tej przeglądarce.</p>
    </section>}
  </>;
}

function HolidaySettings() {
  const { prefs, active, set } = useHoliday();
  const snow: Array<[SnowLevel, string]> = [["off", "Wyłączony"], ["light", "Delikatny"], ["normal", "Normalny"], ["storm", "Zamieć"]];
  return <section className="set-sec"><h4><Snowflake size={14} />Klimat świąteczny</h4>
    <p className="set-help">Padający śnieg, lampki pod paskiem i życzenia na Pulpicie. Ustawienie tylko dla tej przeglądarki – każdy wybiera dla siebie.</p>
    <div className="seg"><button className={prefs.mode === "auto" ? "on" : ""} onClick={() => set({ mode: "auto" })}>Sam w sezonie</button><button className={prefs.mode === "on" ? "on" : ""} onClick={() => set({ mode: "on" })}>Zawsze</button><button className={prefs.mode === "off" ? "on" : ""} onClick={() => set({ mode: "off" })}>Wyłączony</button></div>
    <p className="set-help">{prefs.mode === "auto" ? `Włącza się sam od 1 grudnia do 6 stycznia${inSeason() ? " – teraz jest włączony." : "."}` : prefs.mode === "on" ? "Włączony przez cały rok." : "Wyłączony – bez śniegu i dekoracji."}</p>
    {active && <>
      <div className="set-sub">Śnieg</div>
      <div className="seg">{snow.map(([k, l]) => <button key={k} className={prefs.snow === k ? "on" : ""} onClick={() => set({ snow: k })}>{l}</button>)}</div>
      <label className="set-row"><input type="checkbox" checked={prefs.lights} onChange={e => set({ lights: e.target.checked })} /><span><b>Lampki choinkowe pod paskiem</b><small>Delikatnie mrugają, niczego nie zasłaniają.</small></span></label>
      <label className="set-row"><input type="checkbox" checked={prefs.greeting} onChange={e => set({ greeting: e.target.checked })} /><span><b>Życzenia na Pulpicie</b><small>Z odliczaniem do Wigilii; można ukryć krzyżykiem na dany dzień.</small></span></label>
    </>}
  </section>;
}

function Notifications({ part }: { part: "progi" | "dymki" }) {
  const utils = trpc.useUtils();
  const q = trpc.alerts.getParams.useQuery();
  const [ap, setAp] = useState({ lowStockDays: 7, changePct: 20, minSales: 100 });
  useEffect(() => { if (q.data) setAp(q.data); }, [q.data]);
  const save = trpc.alerts.saveParams.useMutation({ onSuccess: () => { toast.success("Zapisano progi powiadomień"); utils.alerts.invalidate(); }, onError: e => toast.error(e.message) });
  const supported = typeof window !== "undefined" && "Notification" in window;
  const [perm, setPerm] = useState<string>(supported ? Notification.permission : "unsupported");
  const enable = async () => { if (!supported) return; const r = await Notification.requestPermission(); setPerm(r); if (r === "granted") new Notification("Dymki włączone", { body: "Tak będą wyglądać powiadomienia z panelu." }); };
  const test = () => { if (perm === "granted") new Notification("Test powiadomienia", { body: "Dymki Windows działają w tej przeglądarce." }); };
  return <>
    {part === "progi" && <section className="set-sec"><h4>Progi powiadomień o sprzedaży</h4><p className="set-help">Kiedy dzwonek ma pokazać powiadomienie o produkcie.</p>
      <div className="set-grid">
        <label>Kończy się (kategoria A) – zapas poniżej (dni)<input type="number" min={1} max={90} value={ap.lowStockDays} onChange={e => setAp({ ...ap, lowStockDays: Number(e.target.value) })} /></label>
        <label>Duża zmiana sprzedaży w tydzień – od (%)<input type="number" min={5} max={200} value={ap.changePct} onChange={e => setAp({ ...ap, changePct: Number(e.target.value) })} /></label>
        <label>Tylko produkty sprzedające od (szt./30 dni)<input type="number" min={0} value={ap.minSales} onChange={e => setAp({ ...ap, minSales: Number(e.target.value) })} /></label>
      </div>
      <div className="pc-actions"><button className="button primary small" onClick={() => save.mutate(ap)} disabled={save.isPending}><Save size={13} />Zapisz progi</button></div>
    </section>}
    {part === "dymki" && <><section className="set-sec"><h4>Dymki Windows w tej przeglądarce</h4>
      <p className="set-help">{perm === "granted" ? "Włączone – nowe powiadomienia pokażą się jako dymek, także gdy panel jest w tle." : perm === "denied" ? "Zablokowane. Kliknij kłódkę obok adresu (localhost:3000) → Powiadomienia → Zezwalaj, i odśwież stronę." : perm === "unsupported" ? "Ta przeglądarka nie obsługuje dymków." : "Jeszcze nie włączone."}</p>
      <div className="set-inline">{perm === "default" && <button className="button primary small" onClick={enable}><Bell size={13} />Włącz dymki</button>}{perm === "granted" && <button className="sc-chip" onClick={test}>Pokaż testowy dymek</button>}</div>
    </section>
    <section className="set-sec"><h4>Slack</h4><p className="set-help">Poranny raport (dni robocze 7:45) i przypomnienia o produktach (co godzinę 8–17) idą na kanał „Powiadomienia sprzedażowe”, gdy laptop i aplikacja Claude są włączone. Zgłoszenia błędów – na #strona_poprawki.</p></section></>}
  </>;
}

function Backups({ part }: { part: "kopie" | "autostart" }) {
  const utils = trpc.useUtils();
  const q = trpc.backups.list.useQuery();
  const make = trpc.backups.create.useMutation({ onSuccess: r => { toast.success(`Zrobiono kopię: ${r.name}`); utils.backups.invalidate(); }, onError: e => toast.error(e.message) });
  const items = q.data?.items ?? [];
  return <>
    {part === "kopie" && <section className="set-sec"><h4>Kopie zapasowe bazy</h4>
      <p className="set-help">Panel sam robi kopię raz dziennie (zachowuje 14 ostatnich dni) w folderze <code>{q.data?.dir ?? "data\\kopie"}</code>. Możesz też zrobić kopię ręcznie, np. przed dużymi zmianami, i pobrać ją na pendrive lub Dysk Google.</p>
      <div className="set-inline"><button className="button primary small" disabled={make.isPending} onClick={() => make.mutate()}><HardDriveDownload size={13} />Zrób kopię teraz</button></div>
      <ul className="backup-list">{items.map(b => <li key={b.name}><Database size={13} /><span>{b.name}<small>{new Date(b.at).toLocaleString("pl-PL")} · {fmtSize(b.size)}</small></span><a className="sc-chip tiny" href={`/api/kopie/${encodeURIComponent(b.name)}`} download><Download size={12} />Pobierz</a></li>)}
        {!items.length && <li className="muted">Pierwsza automatyczna kopia powstanie w ciągu minuty od uruchomienia panelu.</li>}</ul>
      <p className="set-help">Przywracanie: daj znać – podmienię bazę na wybraną kopię (żeby nic nie nadpisać przypadkiem, robimy to razem).</p>
    </section>}
    {part === "autostart" && <section className="set-sec"><h4><Power size={14} />Uruchamianie razem z Windows</h4>
      <ol className="set-steps">
        <li>Naciśnij <b>Win + R</b>, wpisz <code>shell:startup</code> i Enter – otworzy się folder Autostart.</li>
        <li>Złap plik <b>„Uruchom panel BOK.bat”</b> z folderu Panel BOK <b>prawym</b> przyciskiem myszy i przeciągnij do folderu Autostart.</li>
        <li>Puść przycisk i wybierz <b>„Utwórz skróty tutaj”</b>.</li>
      </ol>
      <p className="set-help">Od teraz panel włączy się sam po zalogowaniu do Windows – dane sprzedaży, kopie i przypomnienia będą działać bez pamiętania o uruchomieniu. Nie wymaga uprawnień administratora.</p>
    </section>}
  </>;
}

function About() {
  return <section className="set-sec"><h4>Panel operacyjny Zielona Esencja</h4>
    <p className="set-help">Autor: <b>Oskar Monasterski</b>. © {new Date().getFullYear()} Zielona Esencja – wszelkie prawa zastrzeżone.</p>
    <p className="set-help">Lista zmian: ikona prezentu na górnym pasku. Błędy i pomysły: ikona robaczka. <Pin size={12} /> Pinezka po prawej na pasku skrótów przypina górny pasek.</p>
  </section>;
}

const SOURCE: Record<string, string> = { serwer: "Serwer", strona: "Strona", zadanie: "Zadanie w tle" };
/** Dziennik błędów: co się wysypało, gdzie i ile razy. Czyści Biuro. */
function ErrorLog() {
  const utils = trpc.useUtils();
  const { can } = useRole();
  const q = trpc.errors.list.useQuery(undefined, { refetchInterval: 30_000 });
  const clear = trpc.errors.clear.useMutation({ onSuccess: () => { toast.success("Wyczyszczono dziennik"); utils.errors.invalidate(); }, onError: e => toast.error(e.message) });
  const items = q.data ?? [];
  return <section className="set-sec"><h4><ScrollText size={14} />Dziennik błędów</h4>
    <p className="set-help">Tu zapisują się awarie: błędy serwera, ekrany, które przestały działać, i problemy automatów (np. pobierania sprzedaży). Ten sam błąd tego samego dnia liczy się jako jeden wpis z licznikiem. Wpisy starsze niż 60 dni znikają same.</p>
    {can(["biuro"]) && items.length > 0 && <div className="set-inline"><button className="sc-chip" disabled={clear.isPending} onClick={() => clear.mutate()}><Trash2 size={13} />Wyczyść dziennik</button></div>}
    {q.isLoading ? <p className="set-help">Wczytywanie…</p> : !items.length ? <p className="set-help ok-line">Brak błędów – wszystko działa.</p> : <ul className="errlog">{items.map(e => <li key={e.id}>
      <div className="errlog-head"><span className={`errlog-src s-${e.source}`}>{SOURCE[e.source] ?? e.source}</span><b>{e.message}</b>{e.count > 1 && <span className="errlog-count">×{e.count}</span>}</div>
      <small>{e.lastAt ? new Date(e.lastAt).toLocaleString("pl-PL") : ""}{e.page ? ` · ${e.page}` : ""}{e.who ? ` · ${e.who}` : ""}{e.role ? ` (${e.role})` : ""}</small>
      {e.detail && <details><summary>Szczegóły</summary><pre>{e.detail}</pre></details>}
    </li>)}</ul>}
  </section>;
}
