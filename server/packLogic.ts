/** Czas pakowania – liczenie średnich (bez bazy). */
export type PackSession = {
  who: string;
  productId: number;
  cartons: number | null;
  seconds: number | null;
};

/** Sesja liczy się do średnich, gdy spakowano coś w rozsądnym czasie (5 s – 8 h). */
export const validSession = (s: PackSession) =>
  !!s.cartons && s.cartons > 0 && !!s.seconds && s.seconds >= 5 && s.seconds <= 8 * 3600;

/** Średni czas na karton (sekundy) – suma czasu / suma kartonów. */
export function secPerCarton(list: PackSession[]) {
  const ok = list.filter(validSession);
  const cartons = ok.reduce((a, s) => a + (s.cartons ?? 0), 0);
  const secs = ok.reduce((a, s) => a + (s.seconds ?? 0), 0);
  return cartons ? Math.round(secs / cartons) : null;
}

/** Ile powinno zająć: średnia dla produktu (gdy są min. 2 sesje), inaczej średnia ogólna. */
export function expectedSeconds(
  remainingCartons: number,
  productAvg: number | null,
  productSessions: number,
  globalAvg: number | null
) {
  if (remainingCartons <= 0) return null;
  const per = productAvg != null && productSessions >= 2 ? productAvg : globalAvg;
  return per == null ? null : Math.round(per * remainingCartons);
}

/** Statystyki na osobę: kartony, czas, średnio na karton, kartony na godzinę. */
export function statsByPerson(list: PackSession[]) {
  const by = new Map<string, PackSession[]>();
  for (const s of list.filter(validSession)) by.set(s.who, [...(by.get(s.who) ?? []), s]);
  return Array.from(by.entries())
    .map(([who, ss]) => {
      const cartons = ss.reduce((a, s) => a + (s.cartons ?? 0), 0);
      const seconds = ss.reduce((a, s) => a + (s.seconds ?? 0), 0);
      return {
        who,
        sessions: ss.length,
        cartons,
        seconds,
        secPerCarton: Math.round(seconds / cartons),
        perHour: Math.round((cartons / seconds) * 3600 * 10) / 10,
      };
    })
    .sort((a, b) => b.cartons - a.cartons);
}
