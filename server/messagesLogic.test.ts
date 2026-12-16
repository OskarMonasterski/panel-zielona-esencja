import { describe, expect, it } from "vitest";
import { fillTemplate, replyWarnings } from "./messagesLogic";

describe("fillTemplate", () => {
  it("wstawia pola", () =>
    expect(
      fillTemplate("Hallo {imie}, Bestellung {zamowienie}.", { imie: "Anna", zamowienie: "302-1" })
    ).toBe("Hallo Anna, Bestellung 302-1."));
  it("brakujące pole znika bez podwójnych spacji", () =>
    expect(fillTemplate("Hallo {imie}, danke", {})).toBe("Hallo, danke"));
});
describe("replyWarnings", () => {
  it("link i e-mail na Amazonie", () => {
    const w = replyWarnings("Siehe www.example.de oder info@firma.de", "amazon");
    expect(w.some(x => x.includes("linków"))).toBe(true);
    expect(w.some(x => x.includes("e-mail"))).toBe(true);
  });
  it("eBay bez ograniczeń Amazona", () =>
    expect(replyWarnings("Siehe www.example.de", "ebay")).toEqual([]));
  it("pusta odpowiedź", () =>
    expect(replyWarnings("  ", "amazon")).toEqual(["Odpowiedź jest pusta."]));
  it("pole z szablonu", () => expect(replyWarnings("Hallo {imie}", "ebay").length).toBe(1));
});
