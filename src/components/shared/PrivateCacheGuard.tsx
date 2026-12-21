import { useEffect, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useAuthContext } from "@/contexts/AuthContext";
import { isPersistedPublicQuery } from "@/lib/persistedQueries";

/**
 * Drops every non-public query from memory when the signed-in account signs out or changes,
 * so the next person on a shared studio tablet never sees (or rehydrates) the last one's
 * bookings, rosters or health notes. Public content stays cached. Renders nothing.
 */
export function PrivateCacheGuard() {
  const { user, authResolved } = useAuthContext();
  const queryClient = useQueryClient();
  const userId = user?.id ?? null;
  const lastUserId = useRef<string | null>(null);

  useEffect(() => {
    if (!authResolved) return;
    if (lastUserId.current && lastUserId.current !== userId) {
      queryClient.removeQueries({ predicate: (query) => !isPersistedPublicQuery(query.queryKey) });
    }
    lastUserId.current = userId;
  }, [authResolved, userId, queryClient]);

  return null;
}
