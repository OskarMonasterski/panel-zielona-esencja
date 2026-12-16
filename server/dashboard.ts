import { canSeeCustomerData } from "./access";
import { roleFrom } from "./products";
import { protectedProcedure, router } from "./_core/trpc";
import { listTickets } from "./db";

/** Statusy zgłoszeń, które uznajemy za „otwarte” (wymagające działania). Brak statusu = nowe. */
export const OPEN_TICKET_STATUSES = ["Nowe", "W trakcie"];

type TicketLike = {
  id: number;
  recordType: string;
  ticketDate: string | null;
  orderNumber: string | null;
  claimNumber: string | null;
  product: string | null;
  status: string | null;
  author: string | null;
  amount: string | null;
  currency: string | null;
  caseType: string | null;
  createdAt: Date;
  updatedAt: Date;
};

const DAY_MS = 86_400_000;

/** Data zgłoszenia: pole ticketDate (RRRR-MM-DD), a gdy go brak – data utworzenia rekordu. */
export function ticketDay(ticket: Pick<TicketLike, "ticketDate" | "createdAt">) {
  if (ticket.ticketDate && /^\d{4}-\d{2}-\d{2}$/.test(ticket.ticketDate)) {
    const [y, m, d] = ticket.ticketDate.split("-").map(Number);
    return new Date(y, m - 1, d);
  }
  return new Date(ticket.createdAt);
}

export const isOpenTicket = (ticket: Pick<TicketLike, "status">) =>
  !ticket.status || OPEN_TICKET_STATUSES.includes(ticket.status);

export function parseAmount(value: string | null) {
  if (!value) return 0;
  const parsed = Number(String(value).replace(/\s/g, "").replace(",", "."));
  return Number.isFinite(parsed) ? parsed : 0;
}

/** Podsumowanie pulpitu. Na razie tylko reklamacje – nowe moduły (FBA/FBM) dojdą osobno. */
export function buildDashboardSummary(input: { tickets: TicketLike[] }, now = new Date()) {
  const claims = input.tickets.filter(t => t.recordType !== "zwrot");
  const month = now.getMonth();
  const year = now.getFullYear();
  const inMonth = (ticket: TicketLike) => {
    const day = ticketDay(ticket);
    return day.getMonth() === month && day.getFullYear() === year;
  };
  const monthClaims = claims.filter(inMonth);
  const sum = (currency: string) =>
    Math.round(
      monthClaims
        .filter(t => t.currency === currency)
        .reduce((total, t) => total + parseAmount(t.amount), 0) * 100
    ) / 100;
  const startOfToday = new Date(year, month, now.getDate()).getTime();

  const open = claims
    .filter(isOpenTicket)
    .map(t => ({
      id: t.id,
      orderNumber: t.orderNumber,
      claimNumber: t.claimNumber,
      product: t.product,
      caseType: t.caseType,
      status: t.status || "Nowe",
      author: t.author,
      daysOpen: Math.max(0, Math.floor((startOfToday - ticketDay(t).getTime()) / DAY_MS)),
    }))
    .sort((a, b) => b.daysOpen - a.daysOpen || a.id - b.id);

  const statusCounts = ["Nowe", "W trakcie", "Załatwione", "Odrzucone"].map(status => ({
    status,
    total: claims.filter(t => (t.status || "Nowe") === status).length,
    month: monthClaims.filter(t => (t.status || "Nowe") === status).length,
  }));

  const kpis = {
    openClaims: open.length,
    newClaims: open.filter(t => t.status === "Nowe").length,
    inProgressClaims: open.filter(t => t.status === "W trakcie").length,
    lateClaims: open.filter(t => t.daysOpen >= 7).length,
    monthClaims: monthClaims.length,
    monthResolved: monthClaims.filter(t => t.status === "Załatwione").length,
    monthPln: sum("PLN"),
    monthEur: sum("EUR"),
  };

  // Ostatnia aktywność: ostatni stan zgłoszeń (pełna historia zmian dojdzie z kontami użytkowników).
  const activity = claims
    .map(t => ({
      key: `t-${t.id}`,
      action:
        Math.abs(new Date(t.updatedAt).getTime() - new Date(t.createdAt).getTime()) < 5_000
          ? ("dodano" as const)
          : ("zmieniono" as const),
      title: t.orderNumber || t.claimNumber || t.product || `Zgłoszenie #${t.id}`,
      detail: t.status || "Nowe",
      who: t.author,
      at: new Date(t.updatedAt),
    }))
    .sort((a, b) => b.at.getTime() - a.at.getTime())
    .slice(0, 10);

  return {
    kpis,
    statusCounts,
    todoTickets: open.slice(0, 8),
    todoTotal: open.length,
    activity,
    generatedAt: now,
  };
}

export const dashboardRouter = router({
  summary: protectedProcedure.query(async ({ ctx }) => {
    // Reklamacje (dane klientów) tylko dla Biura – inne działy widzą Pulpit bez nich.
    const tickets = canSeeCustomerData(roleFrom(ctx.req)) ? await listTickets(ctx.user.id) : [];
    return buildDashboardSummary({ tickets: tickets as TicketLike[] });
  }),
});
