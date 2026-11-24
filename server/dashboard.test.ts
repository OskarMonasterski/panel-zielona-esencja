import { describe, expect, it } from "vitest";
import { buildDashboardSummary, parseAmount } from "./dashboard";

const now = new Date(2026, 10, 24, 10, 0, 0);
const base = { claimNumber: null, product: null, author: null, caseType: null, createdAt: now, updatedAt: now };
const ticket = (over: Record<string, unknown>) => ({ ...base, id: 1, recordType: "reklamacja", ticketDate: "2026-11-20", orderNumber: "A", status: "Nowe", amount: null, currency: null, ...over }) as any;

describe("buildDashboardSummary", () => {
  it("liczy otwarte sprawy, sumy miesiąca i zamówienia wymagające uwagi", () => {
    const summary = buildDashboardSummary({
      tickets: [
        ticket({ id: 1, status: "Nowe", amount: "49,90", currency: "PLN" }),
        ticket({ id: 2, status: "W trakcie", amount: "10.10", currency: "PLN", ticketDate: "2026-11-01" }),
        ticket({ id: 3, status: "Załatwione", amount: "12.50", currency: "EUR" }),
        ticket({ id: 4, recordType: "zwrot", status: null, ticketDate: "2026-10-30" }),
      ],
      orders: [
        { id: 1, productSku: "X", productName: "X", quantity: 2, status: "Dostępny", createdAt: now, updatedAt: now },
        { id: 2, productSku: "Y", productName: "Y", quantity: 5, status: "Trzeba zamówić", createdAt: now, updatedAt: now },
      ],
      catalog: [{ category: "single", status: "active" }, { category: "bundle", status: "active" }, { category: "single", status: "archived" }],
    }, now);
    expect(summary.kpis).toMatchObject({ openClaims: 2, newClaims: 1, openReturns: 1, monthClaims: 3, monthReturns: 0, monthPln: 60, monthEur: 12.5, activeOrders: 2, ordersNeedingAttention: 1, catalogSingles: 1, catalogBundles: 1 });
    expect(summary.todoTickets.map(t => t.id)).toEqual([4, 2, 1]);
    expect(summary.todoTickets[0]).toMatchObject({ status: "Nowe", daysOpen: 25 });
    expect(summary.attentionOrders.map(o => o.id)).toEqual([2]);
  });

  it("parsuje kwoty z przecinkiem i ignoruje błędne", () => {
    expect(parseAmount("1 234,50")).toBe(1234.5);
    expect(parseAmount("abc")).toBe(0);
    expect(parseAmount(null)).toBe(0);
  });
});
