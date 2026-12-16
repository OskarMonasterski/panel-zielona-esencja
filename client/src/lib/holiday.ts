import { useEffect, useState } from "react";

/**
 * Klimat świąteczny – ustawienia każdej przeglądarki osobno (localStorage).
 * „auto” = włączone samo w sezonie: od 1 grudnia do 6 stycznia.
 */
export type SnowLevel = "off" | "light" | "normal" | "storm";
export type HolidayPrefs = {
  mode: "auto" | "on" | "off";
  snow: SnowLevel;
  lights: boolean;
  greeting: boolean;
};
const KEY = "holidayPrefs";
export const DEFAULT_HOLIDAY: HolidayPrefs = {
  mode: "auto",
  snow: "normal",
  lights: true,
  greeting: true,
};

export function inSeason(d = new Date()) {
  const m = d.getMonth(),
    day = d.getDate();
  return m === 11 || (m === 0 && day <= 6);
}
export function readHoliday(): HolidayPrefs {
  try {
    return { ...DEFAULT_HOLIDAY, ...JSON.parse(localStorage.getItem(KEY) || "{}") };
  } catch {
    return DEFAULT_HOLIDAY;
  }
}
export function saveHoliday(p: HolidayPrefs) {
  try {
    localStorage.setItem(KEY, JSON.stringify(p));
  } catch {
    /* */
  }
  window.dispatchEvent(new Event("panel-holiday"));
}
/** Czy dekoracje są teraz aktywne (tryb + sezon). */
export function holidayActive(p: HolidayPrefs, d = new Date()) {
  return p.mode === "on" || (p.mode === "auto" && inSeason(d));
}
export function useHoliday() {
  const [p, setP] = useState(readHoliday);
  useEffect(() => {
    const h = () => setP(readHoliday());
    window.addEventListener("panel-holiday", h);
    window.addEventListener("storage", h);
    return () => {
      window.removeEventListener("panel-holiday", h);
      window.removeEventListener("storage", h);
    };
  }, []);
  const set = (patch: Partial<HolidayPrefs>) => {
    const n = { ...p, ...patch };
    setP(n);
    saveHoliday(n);
  };
  return { prefs: p, active: holidayActive(p), set };
}

/** Życzenia na Pulpit: odliczanie do Wigilii, potem święta, potem Nowy Rok. */
export function holidayGreeting(d = new Date()): { title: string; text: string } {
  const y = d.getFullYear(),
    m = d.getMonth(),
    day = d.getDate();
  if (m === 11 && day < 24) {
    const eve = new Date(y, 11, 24);
    const today = new Date(y, m, day);
    const left = Math.round((eve.getTime() - today.getTime()) / 86400000);
    return {
      title: "Wesołych Świąt!",
      text:
        left === 1
          ? "Jutro Wigilia – spokojnego domykania roku."
          : `Do Wigilii zostało ${left} dni – spokojnego domykania roku.`,
    };
  }
  if (m === 11 && day <= 26)
    return { title: "Wesołych Świąt!", text: "Zdrowych, spokojnych świąt – od zespołu Zielonej Esencji." };
  if (m === 11)
    return {
      title: `Szczęśliwego Nowego Roku ${y + 1}!`,
      text: "Dzięki za ten rok – wszystkiego dobrego w nowym.",
    };
  return { title: `Szczęśliwego Nowego Roku ${y}!`, text: "Dobrego startu w nowym roku." };
}
