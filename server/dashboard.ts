import { protectedProcedure, router } from "./_core/trpc";
import { getFbaWorkspaceUserId, listFbaCatalogProducts, listFbaOrders, listTickets } from "./db";

/** Statusy zgłoszeń, które uznajemy za „otwarte” (wymagające działania). Brak statusu = nowe. */
export const OPEN_TICKET_STATUSES = ["Nowe", "W trakcie"];
/** Statusy zamówień DE wymagające uwagi. */
export const ATTENTION_ORDER_STATUSES = ["Trzeba zamówić", "Niedostępne u dostawcy"];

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

type OrderLike = {
  id: number;
  productSku: string;
  productName: string | null;
  quantity: number;
  status: string;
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

export const isOpenTicket = (ticket: Pick<TicketLike, "status">) => !ticket.status || OPEN_TICKET_STATUSES.includes(ticket.status);

export function parseAmount(value: string | null) {
  if (!value) return 0;
  const parsed = Number(String(value).replace(/\s/g, "").replace(",", "."));
  return Number.isFinite(parsed) ? parsed : 0;
}

export function buildDashboardSummary(input: { tickets: TicketLike[]; orders: OrderLike[]; catalog: Array<{ category: string; status: string }> }, now = new Date()) {
  const { tickets, orders, catalog } = input;
  const month = now.getMonth();
  const year = now.getFullYear();
  const inMonth = (ticket: TicketLike) => { const day = ticketDay(ticket); return day.getMonth() === month && day.getFullYear() === year; };
  const claims = tickets.filter(t => t.recordType !== "zwrot");
  const returns = tickets.filter(t => t.recordType === "zwrot");
  const monthTickets = tickets.filter(inMonth);
  const sum = (currency: string) => monthTickets.filter(t => t.currency === currency).reduce((total, t) => total + parseAmount(t.amount), 0);
  const startOfToday = new Date(year, month, now.getDate()).getTime();

  const kpis = {
    openClaims: claims.filter(isOpenTicket).length,
    newClaims: claims.filter(t => !t.status || t.status === "Nowe").length,
    openReturns: returns.filter(isOpenTicket).length,
    newReturns: returns.filter(t => !t.status || t.status === "Nowe").length,
    monthClaims: claims.filter(inMonth).length,
    monthReturns: returns.filter(inMonth).length,
    monthPln: Math.round(sum("PLN") * 100) / 100,
    monthEur: Math.round(sum("EUR") * 100) / 100,
    activeOrders: orders.length,
    ordersNeedingAttention: orders.filter(o => ATTENTION_ORDER_STATUSES.includes(o.status)).length,
    catalogSingles: catalog.filter(c => c.category === "single" && c.status === "active").length,
    catalogBundles: catalog.filter(c => c.category === "bundle" && c.status === "active").length,
  };

  // Do zrobienia: najstarsze otwarte sprawy na górze.
  const todoTickets = tickets
    .filter(isOpenTicket)
    .map(t => ({
      id: t.id,
      recordType: t.recordType === "zwrot" ? "zwrot" as const : "reklamacja" as const,
      orderNumber: t.orderNumber,
      claimNumber: t.claimNumber,
      product: t.product,
      caseType: t.caseType,
      status: t.status || "Nowe",
      author: t.author,
      daysOpen: Math.max(0, Math.floor((startOfToday - ticketDay(t).getTime()) / DAY_MS)),
    }))
    .sort((a, b) => b.daysOpen - a.daysOpen || a.id - b.id);

  const attentionOrders = orders
    .filter(o => ATTENTION_ORDER_STATUSES.includes(o.status))
    .sort((a, b) => new Date(a.updatedAt).getTime() - new Date(b.updatedAt).getTime())
    .slice(0, 6)
    .map(o => ({ id: o.id, productSku: o.productSku, productName: o.productName, quantity: o.quantity, status: o.status }));

  // Ostatnia aktywność: zmiany w zgłoszeniach i zamówieniach DE (historia zmian per użytkownik dojdzie z kontami).
  const activity = [
    ...tickets.map(t => ({
      key: `t-${t.id}`,
      kind: t.recordType === "zwrot" ? "zwrot" as const : "reklamacja" as const,
      action: Math.abs(new Date(t.updatedAt).getTime() - new Date(t.createdAt).getTime()) < 5_000 ? "dodano" as const : "zmieniono" as const,
      title: t.orderNumber || t.claimNumber || t.product || `Zgłoszenie #${t.id}`,
      detail: t.status || "Nowe",
      who: t.author,
      at: new Date(t.updatedAt),
    })),
    ...orders.map(o => ({
      key: `o-${o.id}`,
      kind: "zamowienie" as const,
      action: Math.abs(new Date(o.updatedAt).getTime() - new Date(o.createdAt).getTime()) < 5_000 ? "dodano" as const : "zmieniono" as const,
      title: o.productName || o.productSku,
      detail: `${o.quantity} szt. · ${o.status}`,
      who: null as string | null,
      at: new Date(o.updatedAt),
    })),
  ].sort((a, b) => b.at.getTime() - a.at.getTime()).slice(0, 10);

  return { kpis, todoTickets: todoTickets.slice(0, 8), todoTotal: todoTickets.length, attentionOrders, activity, generatedAt: now };
}

export const dashboardRouter = router({
  summary: protectedProcedure.query(async ({ ctx }) => {
    const workspaceUserId = await getFbaWorkspaceUserId(ctx.user.id);
    const [tickets, orders, catalog] = await Promise.all([
      listTickets(ctx.user.id),
      listFbaOrders(workspaceUserId),
      listFbaCatalogProducts(workspaceUserId, { includeArchived: false }),
    ]);
    return buildDashboardSummary({ tickets: tickets as TicketLike[], orders: orders as OrderLike[], catalog: catalog as Array<{ category: string; status: string }> });
  }),
});
