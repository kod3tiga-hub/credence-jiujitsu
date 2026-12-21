import { useQueryClient } from "@tanstack/react-query";
import { RecoveryBox } from "@/components/shared/RecoveryBox";
import { PortalLoading } from "@/components/portal/PortalUI";
import { loadError, restartLoading, retryLoad, type LoadSource } from "@/lib/recoveryHelp";

/**
 * The safety sentence of each kind of page. A page that fails to load has only read, so each one
 * says what that leaves untouched - never a promise the page cannot know.
 */
export const LOAD_SAFETY = {
  home: "Your bookings and package are safe — nothing was changed.",
  training: "Your training record is safe — nothing was changed.",
  bookings: "Your bookings are safe — nothing was booked or cancelled.",
  membership: "Your package and payments are safe — nothing was changed.",
  family: "Your family's details are safe — nothing was changed.",
  notifications: "Your notifications are safe — nothing was marked as read.",
  friends: "Your friends list is safe — nothing was changed.",
  profile: "Your details are safe — nothing was changed.",
  settings: "Your settings are safe — nothing was changed.",
  cart: "Your cart is kept on this device — nothing was ordered.",
  shop: "Your orders are safe — nothing was ordered or changed.",
  coach: "Your classes and check-ins are safe — nothing was changed.",
  roster: "Their bookings are safe — nothing was changed.",
  photos: "The photos already added are safe — nothing was changed.",
  news: "Nothing was changed — this only shows the academy's news.",
  competitions: "Your competition entries are safe — nothing was changed.",
} as const;

/**
 * A portal page's loader with the slow-connection line. Try again
 * restarts every first load still running - whatever is on screen and has not arrived yet.
 */
export function PortalPageLoading() {
  const queryClient = useQueryClient();
  return <PortalLoading onRetry={() => restartLoading(queryClient, [[]])} />;
}

/**
 * A portal page whose data failed to load (`loadFailed`): the recovery box in place of the
 * page, never its empty list. `safety` must be true for the page - a failed read
 * changed nothing, so say what is safe, never more. The WhatsApp message names the page.
 */
export function PortalLoadFailed({ title, safety, page, queries }: {
  /** "Couldn't load your bookings". */
  title: string;
  /** "Your bookings are safe - nothing was changed." */
  safety: string;
  /** The page's name as the member sees it ("My Bookings"). */
  page: string;
  /** What `loadFailed()` was asked - Try again re-runs the ones that failed. */
  queries: LoadSource[];
}) {
  return (
    <RecoveryBox
      surface="portal"
      title={title}
      safety={safety}
      help={{ problem: "a page in the app won't load for me", page }}
      error={loadError(...queries)}
      onRetry={() => retryLoad(...queries)}
    />
  );
}
