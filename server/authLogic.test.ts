import { describe, expect, it } from "vitest";
import {
  hashPassword,
  lockMinutes,
  parseCookies,
  passwordProblem,
  sessionId,
  tempPassword,
  verifyPassword,
} from "./authLogic";

describe("hasła", () => {
  it("hash i weryfikacja", () => {
    const h = hashPassword("Zielona2026!");
    expect(verifyPassword("Zielona2026!", h)).toBe(true);
    expect(verifyPassword("zielona2026!", h)).toBe(false);
    expect(verifyPassword("x", null)).toBe(false);
  });
  it("zasady hasła", () => {
    expect(passwordProblem("krotkie1")).toMatch(/10 znaków/);
    expect(passwordProblem("bezcyfrbezcyfr")).toMatch(/cyfrę/);
    expect(passwordProblem("oskar12345678", "oskar")).toMatch(/loginu/);
    expect(passwordProblem("ZielonaEsencja7")).toBeNull();
  });
  it("hasło tymczasowe spełnia zasady", () => {
    for (let i = 0; i < 20; i++) expect(passwordProblem(tempPassword())).toBeNull();
  });
});
describe("sesje i blokada", () => {
  it("skrót sesji stały dla tego samego klucza", () =>
    expect(sessionId("abc")).toBe(sessionId("abc")));
  it("ciasteczka", () =>
    expect(parseCookies("a=1; panel_sess=x%2By; b")).toEqual({ a: "1", panel_sess: "x+y" }));
  it("blokada rośnie od 5 prób", () => {
    expect(lockMinutes(4)).toBe(0);
    expect(lockMinutes(5)).toBe(1);
    expect(lockMinutes(7)).toBe(4);
    expect(lockMinutes(30)).toBe(60);
  });
});
