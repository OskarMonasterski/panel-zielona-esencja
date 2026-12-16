import { describe, expect, it } from "vitest";
import { buildDashboardSummary, parseAmount } from "./dashboard";

const now = new Date(2026, 10, 24, 10, 0, 0);
const base = {
  claimNumber: null,
  product: null,
  author: null,
  caseType: null,
  createdAt: now,
  updatedAt: now,
};
const ticket = (over: Record<string, unknown>) =>
  ({
    ...base,
    id: 1,
    recordType: "reklamacja",
    ticketDate: "2026-11-20",
    orderNumber: "A",
    status: "Nowe",
    amount: null,
    currency: null,
    ...over,
  }) as any;

describe("buildDashboardSummary", () => {
  it("liczy otwarte reklamacje i sumy miesiąca, pomija zwroty", () => {
    const summary = buildDashboardSummary(
      {
        tickets: [
          ticket({ id: 1, status: "Nowe", amount: "49,90", currency: "PLN" }),
          ticket({
            id: 2,
            status: "W trakcie",
            amount: "10.10",
            currency: "PLN",
            ticketDate: "2026-11-01",
          }),
          ticket({ id: 3, status: "Załatwione", amount: "12.50", currency: "EUR" }),
          ticket({ id: 4, status: null, ticketDate: "2026-10-30" }),
          ticket({ id: 5, recordType: "zwrot", status: "Nowe", amount: "99", currency: "PLN" }),
        ],
      },
      now
    );
    expect(summary.kpis).toEqual({
      openClaims: 3,
      newClaims: 2,
      inProgressClaims: 1,
      lateClaims: 2,
      monthClaims: 3,
      monthResolved: 1,
      monthPln: 60,
      monthEur: 12.5,
    });
    expect(summary.todoTickets.map(t => t.id)).toEqual([4, 2, 1]);
    expect(summary.todoTickets[0]).toMatchObject({ status: "Nowe", daysOpen: 25 });
    expect(summary.activity.every(a => !a.title.includes("zwrot"))).toBe(true);
  });

  it("parsuje kwoty z przecinkiem i ignoruje błędne", () => {
    expect(parseAmount("1 234,50")).toBe(1234.5);
    expect(parseAmount("abc")).toBe(0);
    expect(parseAmount(null)).toBe(0);
  });
});
