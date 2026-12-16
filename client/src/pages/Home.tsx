import { useRole } from "@/hooks/useRole";
import { NoModuleAccess } from "@/components/NoModuleAccess";
import { ask } from "@/components/Confirm";
import { useEffect, useMemo, useRef, useState } from "react";
import { useSearch } from "wouter";
import { useAuth } from "@/_core/hooks/useAuth";
import { NoAccess } from "@/components/NoAccess";
import { trpc } from "@/lib/trpc";
import { toast } from "sonner";
import {
  CalendarDays,
  Check,
  ChevronDown,
  CloudDownload,
  Copy,
  Download,
  ExternalLink,
  FileSpreadsheet,
  Filter,
  Loader2,
  MoreHorizontal,
  Plus,
  Printer,
  RefreshCw,
  Search,
  Settings2,
  Trash2,
  UserPlus,
  Users,
  X,
} from "lucide-react";

const CASE_TYPES = [
  "Zwrot środków",
  "Reklamacja produktu",
  "Ponowna wysyłka",
  "Paczka nieodebrana/niedostarczona",
  "Błąd systemu",
];
const REASONS = [
  "Uszkodzone opakowanie",
  "Zastrzeżenia co do wartości odżywczych",
  "Paczka zaginęła",
  "Pobiera się zły list",
  "Paczka nieodebrana",
  "Zła jakość",
  "Niedostarczona",
  "Krótka data",
  "Zepsuty paczkomat",
];
const CHANNELS = ["Amazon", "eBay", "WWW", "Allegro", "Inne"];
const RWS = ["TAK", "NIE"];
const STATUSES = ["Nowe", "W trakcie", "Załatwione", "Odrzucone"];
const MONTHS = [
  "Styczeń",
  "Luty",
  "Marzec",
  "Kwiecień",
  "Maj",
  "Czerwiec",
  "Lipiec",
  "Sierpień",
  "Wrzesień",
  "Październik",
  "Listopad",
  "Grudzień",
];

type TicketDraft = {
  ticketDate: string;
  orderNumber: string;
  claimNumber: string;
  amount: string;
  currency: string;
  caseType: string;
  reason: string;
  channel: string;
  rw: string;
  status: string;
  product: string;
  notes: string;
  author: string;
};

type TicketRow = TicketDraft & {
  id: number;
  syncStatus: string;
  syncError: string | null;
  createdAt: Date;
  updatedAt: Date;
};

const today = () => new Date().toISOString().slice(0, 10);
const emptyDraft = (author = ""): TicketDraft => ({
  ticketDate: today(),
  orderNumber: "",
  claimNumber: "",
  amount: "",
  currency: "PLN",
  caseType: "",
  reason: "",
  channel: "",
  rw: "",
  status: "Nowe",
  product: "",
  notes: "",
  author,
});

function asDraft(ticket: TicketRow): TicketDraft {
  return {
    ticketDate: ticket.ticketDate ?? "",
    orderNumber: ticket.orderNumber ?? "",
    claimNumber: ticket.claimNumber ?? "",
    amount: ticket.amount ?? "",
    currency: ticket.currency ?? "",
    caseType: ticket.caseType ?? "",
    reason: ticket.reason ?? "",
    channel: ticket.channel ?? "",
    rw: ticket.rw ?? "",
    status: ticket.status ?? "",
    product: ticket.product ?? "",
    notes: ticket.notes ?? "",
    author: ticket.author ?? "",
  };
}

function FieldSelect({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: string[];
  onChange: (value: string) => void;
}) {
  return (
    <label className="field-control">
      <span>{label}</span>
      <div className="select-shell">
        <select value={value} onChange={event => onChange(event.target.value)}>
          <option value="">— wybierz —</option>
          {options.map(option => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </select>
        <ChevronDown size={16} />
      </div>
    </label>
  );
}

function valueForCsv(value: unknown) {
  const text = value == null ? "" : String(value);
  return `"${text.replaceAll('"', '""')}"`;
}

function printable(value?: string | null) {
  return value?.trim() || "—";
}

function escapeHtml(value?: string | null) {
  return (value ?? "").replace(
    /[&<>"']/g,
    character =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" })[character] ??
      character
  );
}

export function TicketModule({
  recordType = "reklamacja",
}: {
  recordType?: "reklamacja" | "zwrot";
}) {
  const { user, loading: authLoading, isAuthenticated } = useAuth();
  const utils = trpc.useUtils();
  const formRef = useRef<HTMLElement>(null);
  // Skrót „Dodaj reklamację” (?nowe=1) przewija do formularza; ?q= z wyszukiwarki ustawia filtr.
  const search = useSearch();
  useEffect(() => {
    const params = new URLSearchParams(search);
    const q = params.get("q");
    if (q !== null) setQuery(q);
    if (params.has("nowe"))
      window.setTimeout(
        () => formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }),
        80
      );
  }, [search]);
  const [monthFilter, setMonthFilter] = useState("");
  const [yearFilter, setYearFilter] = useState(String(new Date().getFullYear()));
  const [query, setQuery] = useState(() =>
    typeof window === "undefined"
      ? ""
      : (new URLSearchParams(window.location.search).get("q") ?? "")
  );
  const [needsSheetRefresh, setNeedsSheetRefresh] = useState(true);
  const [selectedAuthor, setSelectedAuthor] = useState("");
  const [draft, setDraft] = useState<TicketDraft>(() => emptyDraft());
  const [editingId, setEditingId] = useState<number | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const [showAddMember, setShowAddMember] = useState(false);
  const [newMemberName, setNewMemberName] = useState("");
  const [sheetsForm, setSheetsForm] = useState({
    spreadsheetId: "",
    credentialType: "serviceAccount" as "serviceAccount" | "apiKey",
    credentialJson: "",
  });

  const listInput = useMemo(
    () => ({
      month: monthFilter ? Number(monthFilter) : undefined,
      year: yearFilter ? Number(yearFilter) : undefined,
      recordType,
      refresh: needsSheetRefresh,
    }),
    [monthFilter, yearFilter, recordType, needsSheetRefresh]
  );
  const ticketsQuery = trpc.tickets.list.useQuery(listInput, {
    enabled: isAuthenticated,
    refetchOnWindowFocus: false,
  });
  const teamQuery = trpc.team.list.useQuery(undefined, { enabled: isAuthenticated });
  const configQuery = trpc.sheets.getConfig.useQuery(undefined, { enabled: isAuthenticated });

  const createMutation = trpc.tickets.create.useMutation({
    onSuccess: () => {
      toast.success("Zgłoszenie zapisane");
      setDraft(emptyDraft(selectedAuthor));
      utils.tickets.list.invalidate();
    },
    onError: error => toast.error(error.message),
  });
  const updateMutation = trpc.tickets.update.useMutation({
    onSuccess: () => {
      toast.success("Zmiany zapisane");
      setEditingId(null);
      setDraft(emptyDraft(selectedAuthor));
      utils.tickets.list.invalidate();
    },
    onError: error => toast.error(error.message),
  });
  const removeMutation = trpc.tickets.remove.useMutation({
    onSuccess: () => {
      toast.success("Zgłoszenie usunięte");
      utils.tickets.list.invalidate();
    },
    onError: error => toast.error(error.message),
  });
  const refreshMutation = trpc.tickets.refresh.useMutation({
    onSuccess: result => {
      if (result.error) toast.error(result.error);
      else
        toast.success(
          result.imported
            ? `Odświeżono ${result.imported} zgłoszeń z Arkusza Google`
            : "Panel jest aktualny"
        );
      utils.tickets.list.invalidate();
    },
    onError: error => toast.error(error.message),
  });
  const addMemberMutation = trpc.team.create.useMutation({
    onSuccess: member => {
      toast.success(`Dodano profil: ${member.name}`);
      setSelectedAuthor(member.name);
      setDraft(current => ({ ...current, author: member.name }));
      setNewMemberName("");
      setShowAddMember(false);
      teamQuery.refetch();
    },
    onError: error => toast.error(error.message),
  });
  const saveConfigMutation = trpc.sheets.saveConfig.useMutation({
    onSuccess: () => {
      toast.success("Konfiguracja Google Sheets została zapisana");
      setShowSettings(false);
      configQuery.refetch();
      setNeedsSheetRefresh(true);
    },
    onError: error => toast.error(error.message),
  });
  const testConfigMutation = trpc.sheets.testConfig.useMutation({
    onSuccess: result => toast.success(`Połączono z arkuszem: ${result.title}`),
    onError: error => toast.error(error.message),
  });

  const profileOptions = useMemo(
    () =>
      Array.from(
        new Set(
          [user?.name, ...(teamQuery.data ?? []).map(member => member.name)].filter(
            (name): name is string => Boolean(name)
          )
        )
      ),
    [user?.name, teamQuery.data]
  );

  useEffect(() => {
    if (!selectedAuthor && profileOptions[0]) {
      setSelectedAuthor(profileOptions[0]);
      setDraft(current => ({ ...current, author: profileOptions[0] }));
    }
  }, [profileOptions, selectedAuthor]);

  useEffect(() => {
    if (!needsSheetRefresh || !ticketsQuery.data) return;
    // Ten sam błąd arkusza pokazujemy raz na sesję – nie przy każdym wejściu w Rejestr.
    const err = ticketsQuery.data.refreshError;
    if (err) {
      let shown = false;
      try {
        shown = sessionStorage.getItem("sheetErrShown") === err;
        sessionStorage.setItem("sheetErrShown", err);
      } catch {
        /* */
      }
      if (!shown) toast.error(`Nie udało się odświeżyć z Google Sheets: ${err}`);
    }
    setNeedsSheetRefresh(false);
  }, [ticketsQuery.data, needsSheetRefresh]);

  const tickets = (ticketsQuery.data?.items ?? []) as TicketRow[];
  const filteredTickets = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase("pl-PL");
    if (!needle) return tickets;
    return tickets.filter(ticket =>
      [
        ticket.orderNumber,
        ticket.claimNumber,
        ticket.product,
        ticket.notes,
        ticket.author,
        ticket.channel,
      ].some(value => value?.toLocaleLowerCase("pl-PL").includes(needle))
    );
  }, [tickets, query]);
  const totals = useMemo(
    () =>
      filteredTickets.reduce(
        (result, ticket) => {
          const amount = Number(String(ticket.amount ?? "").replace(",", "."));
          if (Number.isFinite(amount) && ticket.currency === "PLN") result.pln += amount;
          if (Number.isFinite(amount) && ticket.currency === "EUR") result.eur += amount;
          return result;
        },
        { pln: 0, eur: 0 }
      ),
    [filteredTickets]
  );
  const spreadsheetUrl = configQuery.data?.spreadsheetId
    ? `https://docs.google.com/spreadsheets/d/${configQuery.data.spreadsheetId}/edit`
    : undefined;
  const isReturns = recordType === "zwrot";
  const moduleTitle = isReturns ? "Zwroty" : "Reklamacje";

  const setDraftValue = (key: keyof TicketDraft, value: string) =>
    setDraft(current => ({ ...current, [key]: value }));
  const saveTicket = () => {
    const payload = { ...draft, author: draft.author || selectedAuthor, recordType };
    if (editingId) updateMutation.mutate({ id: editingId, ...payload });
    else createMutation.mutate(payload);
  };
  const beginEditing = (ticket: TicketRow, mode: "edit" | "duplicate") => {
    setEditingId(mode === "edit" ? ticket.id : null);
    setDraft({ ...asDraft(ticket), author: ticket.author || selectedAuthor });
    formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    toast.message(
      mode === "edit" ? "Edytujesz zgłoszenie" : "Duplikat został przygotowany w formularzu"
    );
  };
  const resetForm = () => {
    setEditingId(null);
    setDraft(emptyDraft(selectedAuthor));
  };
  const printTicket = (ticket: TicketRow) => {
    const popup = window.open("", "_blank", "noopener,noreferrer,width=860,height=720");
    if (!popup) {
      toast.error("Przeglądarka zablokowała okno wydruku.");
      return;
    }
    const rows = [
      ["Data zgłoszenia", printable(ticket.ticketDate)],
      ["Numer zamówienia", printable(ticket.orderNumber)],
      ["Numer reklamacji", printable(ticket.claimNumber)],
      ["Kwota", [ticket.amount, ticket.currency].filter(Boolean).join(" ") || "—"],
      ["Typ sprawy", printable(ticket.caseType)],
      ["Przyczyna", printable(ticket.reason)],
      ["Kanał sprzedaży", printable(ticket.channel)],
      ["RW", printable(ticket.rw)],
      ["Status", printable(ticket.status)],
      ["Produkt", printable(ticket.product)],
      ["Notes", printable(ticket.notes)],
      ["Autor zgłoszenia", printable(ticket.author)],
    ];
    popup.document.write(
      `<!doctype html><html lang="pl"><head><title>Zgłoszenie #${ticket.id}</title><style>body{font-family:Arial,sans-serif;color:#102120;padding:46px;line-height:1.45}.brand{color:#1A791F;font-weight:800;letter-spacing:.08em;font-size:12px}.title{font-size:32px;margin:8px 0 4px}.meta{color:#52605a;margin:0 0 30px}.card{border:1px solid #d9e2d9;border-radius:16px;overflow:hidden}.row{display:grid;grid-template-columns:220px 1fr;padding:13px 18px;border-bottom:1px solid #e7ece7}.row:last-child{border-bottom:0}.label{font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:.06em;color:#53625a}.value{white-space:pre-wrap}@media print{body{padding:20px}}</style></head><body><div class="brand">ZIELONA ESENCJA</div><h1 class="title">Karta zgłoszenia</h1><p class="meta">ID: #${ticket.id}</p><section class="card">${rows.map(([label, value]) => `<div class="row"><span class="label">${escapeHtml(label)}</span><span class="value">${escapeHtml(value)}</span></div>`).join("")}</section><script>window.onload=()=>window.print();</script></body></html>`
    );
    popup.document.close();
  };
  const downloadCsv = () => {
    const headers = [
      "ID",
      "Data zgłoszenia",
      "Numer zamówienia",
      "Numer reklamacji",
      "Kwota",
      "Waluta",
      "Typ sprawy",
      "Przyczyna",
      "Kanał",
      "RW",
      "Status",
      "Produkt",
      "Notes",
      "Autor",
      "Status synchronizacji",
    ];
    const lines = [
      headers,
      ...filteredTickets.map(ticket => [
        ticket.id,
        ticket.ticketDate,
        ticket.orderNumber,
        ticket.claimNumber,
        ticket.amount,
        ticket.currency,
        ticket.caseType,
        ticket.reason,
        ticket.channel,
        ticket.rw,
        ticket.status,
        ticket.product,
        ticket.notes,
        ticket.author,
        ticket.syncStatus,
      ]),
    ].map(row => row.map(valueForCsv).join(";"));
    const blob = new Blob([`\uFEFF${lines.join("\n")}`], { type: "text/csv;charset=utf-8" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `bok-backup-${yearFilter || "wszystkie"}-${monthFilter || "wszystkie"}.csv`;
    link.click();
    URL.revokeObjectURL(link.href);
    toast.success("Plik backupu CSV został pobrany");
  };

  if (authLoading)
    return (
      <div className="loading-screen">
        <Loader2 className="spin" size={28} />
        Ładowanie panelu…
      </div>
    );
  if (!isAuthenticated) return <NoAccess />;

  return (
    <div className="bok-app">
      <main className="bok-main">
        <header className="bok-topbar">
          <div>
            <div className="eyebrow">PANEL OPERACYJNY / REKLAMACJE</div>
            <h1 className="bok-title">
              {moduleTitle} <em className="wip-tag big">w budowie</em>
            </h1>
            <p className="wip-note">
              Moduł reklamacji jest jeszcze w budowie – można z niego korzystać, ale część rzeczy
              (np. połączenie z arkuszem) nie jest skończona.
            </p>
          </div>
          <div className="topbar-actions">
            <div className="profile-select-wrap">
              <Users size={16} />
              <select
                aria-label="Wybierz autora zgłoszenia"
                value={selectedAuthor}
                onChange={event => {
                  if (event.target.value === "__add") setShowAddMember(true);
                  else {
                    setSelectedAuthor(event.target.value);
                    setDraft(current => ({ ...current, author: event.target.value }));
                  }
                }}
              >
                <option value="">Wybierz pracownika</option>
                {profileOptions.map(name => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
                <option value="__add">+ Dodaj nowego użytkownika</option>
              </select>
            </div>
            {spreadsheetUrl ? (
              <a
                className="icon-action sheet-link"
                href={spreadsheetUrl}
                target="_blank"
                rel="noreferrer"
                title="Otwórz Arkusz Google"
              >
                <FileSpreadsheet size={18} />
                <span>Arkusz Google</span>
                <ExternalLink size={14} />
              </a>
            ) : (
              <button
                className="icon-action disabled"
                onClick={() => setShowSettings(true)}
                title="Skonfiguruj Arkusz Google"
              >
                <FileSpreadsheet size={18} />
                <span>Arkusz Google</span>
              </button>
            )}
            <button
              className="icon-action only-icon"
              onClick={() => setShowSettings(true)}
              title="Konfiguracja integracji"
            >
              <Settings2 size={19} />
            </button>
          </div>
        </header>

        <section className="overview-grid">
          <article className="overview-card overview-main">
            <div>
              <span className="overview-label">Zgłoszenia w widoku</span>
              <strong>{String(filteredTickets.length).padStart(2, "0")}</strong>
              <p>
                {monthFilter
                  ? `${MONTHS[Number(monthFilter) - 1]} ${yearFilter}`
                  : `Wszystkie miesiące ${yearFilter}`}
              </p>
            </div>
            <div className="leaf-orbit" aria-hidden="true">
              ●
            </div>
          </article>
          <article className="overview-card currency-card pln">
            <span className="overview-label">Suma PLN</span>
            <strong>
              {totals.pln.toLocaleString("pl-PL", { style: "currency", currency: "PLN" })}
            </strong>
            <span>wartość zgłoszeń</span>
          </article>
          <article className="overview-card currency-card eur">
            <span className="overview-label">Suma EUR</span>
            <strong>
              {totals.eur.toLocaleString("pl-PL", { style: "currency", currency: "EUR" })}
            </strong>
            <span>wartość zgłoszeń</span>
          </article>
        </section>

        <section className="ticket-workspace" id="nowe" ref={formRef}>
          <div className="section-title-row">
            <div>
              <div className="eyebrow">{editingId ? "EDYCJA ZGŁOSZENIA" : "NOWE ZGŁOSZENIE"}</div>
              <h3>{editingId ? "Zaktualizuj sprawę" : "Dodaj sprawę"}</h3>
            </div>
            {editingId && (
              <button className="text-action" onClick={resetForm}>
                <X size={16} /> Anuluj edycję
              </button>
            )}
          </div>
          <div className="ticket-form">
            <label className="field-control">
              <span>Data zgłoszenia</span>
              <div className="input-with-icon">
                <CalendarDays size={16} />
                <input
                  type="date"
                  value={draft.ticketDate}
                  onChange={event => setDraftValue("ticketDate", event.target.value)}
                />
              </div>
            </label>
            <label className="field-control">
              <span>Numer zamówienia</span>
              <input
                value={draft.orderNumber}
                onChange={event => setDraftValue("orderNumber", event.target.value)}
                placeholder="np. 028-5459335"
              />
            </label>
            <label className="field-control">
              <span>{isReturns ? "Numer zwrotu" : "Numer reklamacji"}</span>
              <input
                value={draft.claimNumber}
                onChange={event => setDraftValue("claimNumber", event.target.value)}
                placeholder={isReturns ? "np. RET-2026-014" : "np. RMA-2026-014"}
              />
            </label>
            <label className="field-control">
              <span>Kwota</span>
              <input
                inputMode="decimal"
                value={draft.amount}
                onChange={event => setDraftValue("amount", event.target.value)}
                placeholder="0,00"
              />
            </label>
            <FieldSelect
              label="Waluta"
              value={draft.currency}
              options={["PLN", "EUR"]}
              onChange={value => setDraftValue("currency", value)}
            />
            <FieldSelect
              label="Typ sprawy"
              value={draft.caseType}
              options={CASE_TYPES}
              onChange={value => setDraftValue("caseType", value)}
            />
            <FieldSelect
              label="Przyczyna"
              value={draft.reason}
              options={REASONS}
              onChange={value => setDraftValue("reason", value)}
            />
            <FieldSelect
              label="Kanał sprzedaży"
              value={draft.channel}
              options={CHANNELS}
              onChange={value => setDraftValue("channel", value)}
            />
            <FieldSelect
              label="RW"
              value={draft.rw}
              options={RWS}
              onChange={value => setDraftValue("rw", value)}
            />
            <FieldSelect
              label="Status"
              value={draft.status}
              options={STATUSES}
              onChange={value => setDraftValue("status", value)}
            />
            <label className="field-control">
              <span>Produkt</span>
              <input
                value={draft.product}
                onChange={event => setDraftValue("product", event.target.value)}
                placeholder="Nazwa produktu"
              />
            </label>
            <label className="field-control author-field">
              <span>Autor zgłoszenia</span>
              <input
                value={draft.author}
                onChange={event => setDraftValue("author", event.target.value)}
                placeholder="Wybrany profil zespołu"
              />
            </label>
            <label className="field-control notes-field">
              <span>Notes</span>
              <textarea
                rows={2}
                value={draft.notes}
                onChange={event => setDraftValue("notes", event.target.value)}
                placeholder="Dodatkowe informacje do zgłoszenia…"
              />
            </label>
            <button
              className="button primary save-ticket"
              onClick={saveTicket}
              disabled={createMutation.isPending || updateMutation.isPending}
            >
              {editingId ? <Check size={17} /> : <Plus size={17} />}
              {createMutation.isPending || updateMutation.isPending
                ? "Zapisywanie…"
                : editingId
                  ? "Zapisz zmiany"
                  : "Dodaj zgłoszenie"}
            </button>
          </div>
        </section>

        <section className="records-panel">
          <div className="records-header">
            <div>
              <div className="eyebrow">BAZA ZGŁOSZEŃ</div>
              <h3>Lista spraw</h3>
            </div>
            <div className="records-actions">
              <button
                className="button ghost"
                onClick={() => refreshMutation.mutate()}
                disabled={refreshMutation.isPending || !configQuery.data}
              >
                <RefreshCw className={refreshMutation.isPending ? "spin" : ""} size={16} />
                Odśwież z Sheets
              </button>
              <button className="button secondary" onClick={downloadCsv}>
                <Download size={16} />
                Pobierz backup (CSV)
              </button>
            </div>
          </div>
          <div className="filter-bar">
            <div className="search-control">
              <Search size={17} />
              <input
                value={query}
                onChange={event => setQuery(event.target.value)}
                placeholder="Szukaj numeru, produktu, autora…"
              />
            </div>
            <div className="filter-controls">
              <Filter size={16} />
              <label>
                <span>Miesiąc</span>
                <select value={monthFilter} onChange={event => setMonthFilter(event.target.value)}>
                  <option value="">Wszystkie</option>
                  {MONTHS.map((month, index) => (
                    <option key={month} value={index + 1}>
                      {month}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                <span>Rok</span>
                <select value={yearFilter} onChange={event => setYearFilter(event.target.value)}>
                  {[2025, 2026, 2027, 2028].map(year => (
                    <option key={year} value={year}>
                      {year}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </div>
          <div className="sync-strip">
            <span className={configQuery.data ? "sync-indicator ready" : "sync-indicator"}>
              {configQuery.data ? <CloudDownload size={15} /> : <MoreHorizontal size={15} />}
              {configQuery.data
                ? "Google Sheets połączony — dane można odświeżać"
                : "Google Sheets nie jest jeszcze skonfigurowany"}
            </span>
            {ticketsQuery.data?.refreshError && (
              <span className="sync-error-text">{ticketsQuery.data.refreshError}</span>
            )}
          </div>
          <div className="table-scroll">
            <table className="tickets-table m-cards">
              <thead>
                <tr>
                  <th>Data</th>
                  <th>Numer zamówienia</th>
                  <th>{isReturns ? "Zwrot" : "Reklamacja"}</th>
                  <th>Kwota</th>
                  <th>Typ / przyczyna</th>
                  <th>Kanał</th>
                  <th>Status</th>
                  <th>Autor</th>
                  <th>Produkt / notes</th>
                  <th>
                    <span className="sr-only">Akcje</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {ticketsQuery.isLoading ? (
                  <tr>
                    <td colSpan={10} className="empty-row">
                      <Loader2 className="spin" size={20} />
                      Wczytywanie zgłoszeń…
                    </td>
                  </tr>
                ) : filteredTickets.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="empty-row">
                      <div className="empty-icon">⌁</div>
                      <strong>Brak zgłoszeń w tym widoku</strong>
                      <span>Dodaj pierwszą sprawę albo zmień filtry miesiąca i roku.</span>
                    </td>
                  </tr>
                ) : (
                  filteredTickets.map(ticket => (
                    <tr key={ticket.id}>
                      <td>
                        <span className="date-cell">
                          {ticket.ticketDate
                            ? new Intl.DateTimeFormat("pl-PL").format(
                                new Date(`${ticket.ticketDate}T12:00:00`)
                              )
                            : "—"}
                        </span>
                      </td>
                      <td>
                        <strong className="order-cell">{printable(ticket.orderNumber)}</strong>
                      </td>
                      <td>{printable(ticket.claimNumber)}</td>
                      <td>
                        {ticket.amount ? (
                          <span
                            className={`currency-badge ${ticket.currency === "EUR" ? "eur" : "pln"}`}
                          >
                            {ticket.amount} {ticket.currency}
                          </span>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td>
                        <div className="case-stack">
                          <strong>{printable(ticket.caseType)}</strong>
                          <span>{printable(ticket.reason)}</span>
                        </div>
                      </td>
                      <td>
                        {ticket.channel ? (
                          <span
                            className={`channel-badge ${ticket.channel.toLowerCase().replaceAll(" ", "-")}`}
                          >
                            {ticket.channel}
                          </span>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td>
                        <span
                          className={`status-badge ${(ticket.status || "brak").toLocaleLowerCase("pl-PL").replaceAll(" ", "-")}`}
                        >
                          {ticket.status || "Brak statusu"}
                        </span>
                      </td>
                      <td>
                        <span className="author-cell">{printable(ticket.author)}</span>
                      </td>
                      <td>
                        <div className="product-stack">
                          <strong>{printable(ticket.product)}</strong>
                          {ticket.notes && <span title={ticket.notes}>{ticket.notes}</span>}
                        </div>
                      </td>
                      <td>
                        <div className="row-actions">
                          <button
                            onClick={() => beginEditing(ticket, "edit")}
                            title="Edytuj zgłoszenie"
                          >
                            ✎
                          </button>
                          <button
                            onClick={() => beginEditing(ticket, "duplicate")}
                            title="Kopiuj / duplikuj zgłoszenie"
                          >
                            <Copy size={15} />
                          </button>
                          <button onClick={() => printTicket(ticket)} title="Drukuj / zapisz PDF">
                            <Printer size={15} />
                          </button>
                          <button
                            className="danger"
                            onClick={() => {
                              void ask("Czy na pewno usunąć to zgłoszenie?", {
                                danger: true,
                                ok: "Usuń",
                              }).then(ok => {
                                if (ok) removeMutation.mutate({ id: ticket.id });
                              });
                            }}
                            title="Usuń zgłoszenie"
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                        {ticket.syncStatus === "błąd" && ticket.syncError && (
                          <div className="row-sync-error" title={ticket.syncError}>
                            Błąd synchronizacji
                          </div>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      </main>

      {showSettings && (
        <div className="modal-backdrop" onClick={() => setShowSettings(false)}>
          <section className="settings-modal" onClick={event => event.stopPropagation()}>
            <div className="modal-head">
              <div>
                <div className="eyebrow">INTEGRACJA DANYCH</div>
                <h3>Google Sheets</h3>
              </div>
              <button className="modal-close" onClick={() => setShowSettings(false)}>
                <X size={19} />
              </button>
            </div>
            <div className="integration-note">
              <FileSpreadsheet size={23} />
              <p>
                Każda zakładka jest tworzona automatycznie według miesiąca i roku zgłoszenia, np.{" "}
                <strong>Sierpień 2026</strong>. Lokalny autor pozostaje wyłącznie w panelu BOK.
              </p>
            </div>
            <label className="field-control">
              <span>Spreadsheet ID</span>
              <input
                value={sheetsForm.spreadsheetId}
                onChange={event =>
                  setSheetsForm(current => ({ ...current, spreadsheetId: event.target.value }))
                }
                placeholder="ID z adresu Arkusza Google"
              />
            </label>
            <FieldSelect
              label="Typ danych dostępowych"
              value={sheetsForm.credentialType}
              options={["serviceAccount", "apiKey"]}
              onChange={value =>
                setSheetsForm(current => ({
                  ...current,
                  credentialType: value as "serviceAccount" | "apiKey",
                }))
              }
            />
            <label className="field-control">
              <span>
                {sheetsForm.credentialType === "serviceAccount"
                  ? "JSON konta serwisowego"
                  : "Klucz API"}
              </span>
              <textarea
                rows={7}
                value={sheetsForm.credentialJson}
                onChange={event =>
                  setSheetsForm(current => ({ ...current, credentialJson: event.target.value }))
                }
                placeholder={
                  sheetsForm.credentialType === "serviceAccount"
                    ? '{"type":"service_account",…}'
                    : "AIza…"
                }
              />
            </label>
            {sheetsForm.credentialType === "apiKey" && (
              <div className="warning-box">
                Klucz API umożliwia odczyt. Dwukierunkowa synchronizacja, tworzenie zakładek i zapis
                wymagają konta serwisowego JSON.
              </div>
            )}
            <div className="modal-actions">
              <button
                className="button ghost"
                onClick={() => testConfigMutation.mutate(sheetsForm)}
                disabled={testConfigMutation.isPending}
              >
                <RefreshCw size={16} />
                Testuj połączenie
              </button>
              <button
                className="button primary"
                onClick={() => saveConfigMutation.mutate(sheetsForm)}
                disabled={saveConfigMutation.isPending}
              >
                <Check size={16} />
                Zapisz konfigurację
              </button>
            </div>
            <p className="security-copy">
              Dane dostępowe są szyfrowane po stronie serwera i nie są ponownie wyświetlane w
              interfejsie.
            </p>
          </section>
        </div>
      )}
      {showAddMember && (
        <div className="modal-backdrop" onClick={() => setShowAddMember(false)}>
          <section className="member-modal" onClick={event => event.stopPropagation()}>
            <button className="modal-close member-close" onClick={() => setShowAddMember(false)}>
              <X size={18} />
            </button>
            <div className="member-icon">
              <UserPlus size={22} />
            </div>
            <div className="eyebrow">ZESPÓŁ BOK</div>
            <h3>Dodaj nowego użytkownika</h3>
            <p>
              Profil autora jest lokalny — widnieje w panelu, ale nie jest wysyłany do Arkusza
              Google.
            </p>
            <label className="field-control">
              <span>Imię i nazwisko</span>
              <input
                autoFocus
                value={newMemberName}
                onChange={event => setNewMemberName(event.target.value)}
                onKeyDown={event => {
                  if (event.key === "Enter") addMemberMutation.mutate({ name: newMemberName });
                }}
                placeholder="np. Anna Kowalska"
              />
            </label>
            <button
              className="button primary member-submit"
              onClick={() => addMemberMutation.mutate({ name: newMemberName })}
              disabled={addMemberMutation.isPending}
            >
              <UserPlus size={16} />
              Dodaj do zespołu
            </button>
            <span className="member-limit">Maksymalnie 4 profile zespołu.</span>
          </section>
        </div>
      )}
    </div>
  );
}

export default function Home() {
  const { role } = useRole();
  if (role !== "biuro") return <NoModuleAccess module="Reklamacje" />;
  return <TicketModule />;
}
