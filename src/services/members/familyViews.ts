import type { QueryClient } from "@tanstack/react-query";
import { MEMBER_ATTENTION_KEY } from "@/services/members/attention";

/**
 * Every admin view that shows a family: Member Detail of the guardian and of the child (its
 * Family tab, memberships and bookings), Members List and its under-18 banner, Needs attention, and the guardian's own `/user/family`. A family write (add a child,
 * grant a membership, book, edit, convert, a guardian decision) refreshes them all, so the
 * page the admin returns to never shows the state before the write.
 */
export const FAMILY_VIEW_KEYS = [
  ["admin", "member-detail"],
  ["admin", "members"],
  ["admin", "minor-accounts"],
  MEMBER_ATTENTION_KEY,
  ["my-family"],
] as const;

export function invalidateFamilyViews(queryClient: QueryClient) {
  for (const queryKey of FAMILY_VIEW_KEYS) void queryClient.invalidateQueries({ queryKey });
}
