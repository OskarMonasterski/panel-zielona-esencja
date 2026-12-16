import { trpc } from "@/lib/trpc";
import { useMemo } from "react";

/**
 * Kto pracuje w panelu.
 * - mode „local” (laptop): wspólne konto zespołu, bez logowania;
 * - mode „login” (serwer): konto z loginem i hasłem, dział (rola) przypisany do konta.
 */
export function useAuth() {
  const meQuery = trpc.auth.me.useQuery(undefined, {
    retry: false,
    refetchOnWindowFocus: true,
    staleTime: 60_000,
  });
  return useMemo(() => {
    const user = meQuery.data?.user ?? null;
    return {
      mode: meQuery.data?.mode ?? "local",
      user,
      loading: meQuery.isLoading,
      error: meQuery.error ?? null,
      isAuthenticated: Boolean(user) && !user?.mustChangePassword,
      refresh: () => meQuery.refetch(),
    };
  }, [meQuery.data, meQuery.error, meQuery.isLoading]);
}
