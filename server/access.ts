import { TRPCError } from "@trpc/server";
import { protectedProcedure } from "./_core/trpc";
import { roleFrom, type Role } from "./products";

/**
 * Kto co widzi – dane klientów (imiona, adresy, treść wiadomości, reklamacje) tylko dla działu, który je obsługuje.
 * Kierownik i administrator mają do nich dostęp, gdy pracują jako Biuro („Podgląd jako”).
 *
 *   Moduł              Biuro  Magazyn  Produkcja  Zakupy
 *   Wiadomości          ✔       –         –         –
 *   Reklamacje/zwroty   ✔       –         –         –
 *   (reszta modułów – wg uprawnień w samych modułach)
 */
export const CUSTOMER_DATA_ROLES: Role[] = ["biuro"];

export function canSeeCustomerData(role: Role) {
  return CUSTOMER_DATA_ROLES.includes(role);
}

/** Procedura z danymi klientów – inne działy dostają odmowę już na serwerze. */
export const customerProcedure = protectedProcedure.use(({ ctx, next }) => {
  const role = roleFrom(ctx.req);
  if (!canSeeCustomerData(role))
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "Dane klientów (wiadomości, reklamacje) widzi tylko Biuro.",
    });
  return next();
});
