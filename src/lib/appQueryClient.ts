import { MutationCache, QueryClient } from "@tanstack/react-query";
import { refuseWhileOffline } from "@/lib/offline";

/**
 * The app's one QueryClient (mounted in `App.tsx`).
 *
 * Mutations refuse while offline: React Query's default pauses an
 * offline mutation and sends it on reconnect - a queue, which could land a booking on a full
 * class or past the cutoff. The cache-level `onMutate` runs before the request and throws
 * `OfflineError`, so the caller's `onError` shows "You're offline - this change wasn't sent…"
 * and the form keeps what was typed. Actions outside `useMutation` call `refuseWhileOffline`.
 */
export function createAppQueryClient(): QueryClient {
  return new QueryClient({
    mutationCache: new MutationCache({ onMutate: () => refuseWhileOffline("change") }),
    defaultOptions: {
      queries: {
        staleTime: 3 * 60 * 1000,
        gcTime: 30 * 60 * 1000,
        refetchOnWindowFocus: false,
        // `OfflineBanner` refreshes what failed or is out of date when the connection returns.
        refetchOnReconnect: false,
        retry: 1,
      },
    },
  });
}
