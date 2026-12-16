/**
 * Wyjazd wysyłki → pozycje zamówień „Wysłane”.
 * Bierzemy pozycje tego samego produktu, które czekają na magazynie (Przyjęte / Spakowane) i mają ilość na FBA,
 * od najstarszego zamówienia, dopóki starcza sztuk z wysyłki. Nic nie dzieli się samo.
 */
export type WaitingLine = {
  id: number;
  orderId: number;
  productId: number;
  qtyFba: number;
  stage: string;
};
export const WAITING_STAGES = ["przyjete", "spakowane"];

export function linesToShip(shipped: Map<number, number>, lines: WaitingLine[]): WaitingLine[] {
  const left = new Map(shipped);
  const out: WaitingLine[] = [];
  for (const l of [...lines].sort((a, b) => a.orderId - b.orderId || a.id - b.id)) {
    if (!WAITING_STAGES.includes(l.stage) || l.qtyFba <= 0) continue;
    const have = left.get(l.productId) ?? 0;
    if (have <= 0) continue;
    out.push(l);
    left.set(l.productId, have - l.qtyFba);
  }
  return out;
}
