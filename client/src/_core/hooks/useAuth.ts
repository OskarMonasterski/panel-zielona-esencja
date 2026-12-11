import { trpc } from "@/lib/trpc";
import { useMemo } from "react";

/**
 * Zalogowany użytkownik. Lokalnie (laptop) – wspólne konto zespołu;
 * po przeprowadzce za stronę narzędzi – osoba zalogowana tam (serwer przekazuje login).
 */
export function useAuth() {
  const meQuery = trpc.auth.me.useQuery(undefined, { retry: false, refetchOnWindowFocus: false });
  return useMemo(() => ({
    user: meQuery.data ?? null,
    loading: meQuery.isLoading,
    error: meQuery.error ?? null,
    isAuthenticated: Boolean(meQuery.data),
    refresh: () => meQuery.refetch(),
  }), [meQuery.data, meQuery.error, meQuery.isLoading]);
}
