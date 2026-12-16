import { describe, expect, it } from "vitest";
import { ticketFields } from "./routers";
import { filterTicketsForWorkspace } from "./db";

describe("ticketFields", () => {
  it("akceptuje kompletny rekord docelowego formularza", () => {
    const result = ticketFields.safeParse({
      ticketDate: "2026-08-15",
      orderNumber: "028-5459335-7477954",
      claimNumber: "RMA-2026-014",
      amount: "123,45",
      currency: "PLN",
      caseType: "Ponowna wysyłka",
      reason: "Paczka zaginęła",
      channel: "Amazon",
      rw: "TAK",
      status: "Nowe",
      product: "Produkt testowy",
      notes: "Kontakt z klientem",
      author: "Oskar",
    });
    expect(result.success).toBe(true);
  });

  it("akceptuje pusty formularz bez gwiazdek i wymaganych pól", () => {
    expect(ticketFields.safeParse({}).success).toBe(true);
    expect(ticketFields.safeParse({ orderNumber: "", status: "" }).success).toBe(true);
  });

  it("akceptuje rozszerzalne wartości list wyboru bez blokowania pracy zespołu", () => {
    expect(
      ticketFields.safeParse({ channel: "Nowy marketplace", status: "Do weryfikacji" }).success
    ).toBe(true);
  });

  it("przepuszcza rekordy wszystkich użytkowników i filtruje tylko po module", () => {
    const rows = [
      { ticketDate: "2026-08-01", recordType: "reklamacja", owner: 1 },
      { ticketDate: "2026-08-02", recordType: "zwrot", owner: 2 },
      { ticketDate: "2026-08-03", recordType: "reklamacja", owner: 3, syncStatus: "usunięte" },
    ];
    expect(filterTicketsForWorkspace(rows, { recordType: "zwrot" })).toEqual([rows[1]]);
    expect(filterTicketsForWorkspace(rows)).toHaveLength(2);
  });
});
