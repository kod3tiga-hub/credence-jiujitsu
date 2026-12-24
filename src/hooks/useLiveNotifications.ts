import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuthContext } from "@/contexts/AuthContext";
import { memberNotificationsKey } from "@/hooks/useMemberNotifications";

/** A bulk send can insert several rows for one account at once; refetch once. */
const REFRESH_DEBOUNCE_MS = 400;

/**
 * Nearly every academy action on a member's package, invoice, payment or booking sends them a
 * notification, so its arrival is the signal to refetch the portal's own views:
 * - `member-dashboard` - Home, the membership card, invoices, payments, belt history (every
 *   `["member-dashboard", …]` query, the selected child's included);
 * - `user-membership` - the older membership hook (booking eligibility);
 * - `member-package-requests` - a request turned into an invoice or declined;
 * - `member-schedule` / `member-book-schedule` - a booking made, cancelled or checked in by staff.
 *   Only queries on screen refetch; the rest are marked stale and load fresh when opened. No new
 *   table is listened to: realtime on `payment_*` / `user_memberships` for members would need a
 *   migration, and the notification already tells the member's own account.
 */
export const MEMBER_VIEWS_REFRESHED_BY_NOTIFICATION = [
  ["member-dashboard"],
  ["user-membership"],
  ["member-package-requests"],
  ["member-schedule"],
  ["member-book-schedule"],
] as const;

let channelSeq = 0;

/**
 * Refreshes every `["member-notifications", user, …]` query - the important-update pop-up,
 * the bell, the unread badge and the Notifications page - the moment a notification is
 * inserted for the signed-in account, instead of waiting for the 60 s poll (which stays as
 * the fallback), and with it the member views a notification announces
 * (`MEMBER_VIEWS_REFRESHED_BY_NOTIFICATION`). Mounted once, in `DashboardLayout`, so the
 * portal holds one channel.
 *
 * Only INSERT: an UPDATE is `send-push` stamping `push_sent_at` or this app marking a row
 * read, neither of which needs a refetch. The `user_id` filter is chosen in the browser,
 * but Realtime still applies the notifications SELECT policy per subscriber, so a filter
 * on someone else's id delivers nothing.
 */
export function useLiveMemberNotifications() {
  const { user } = useAuthContext();
  const queryClient = useQueryClient();
  const userId = user?.id;

  useEffect(() => {
    if (!userId) return;

    let timer: ReturnType<typeof setTimeout> | undefined;
    const refresh = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        void queryClient.invalidateQueries({ queryKey: memberNotificationsKey(userId) });
        for (const queryKey of MEMBER_VIEWS_REFRESHED_BY_NOTIFICATION) {
          void queryClient.invalidateQueries({ queryKey: [...queryKey] });
        }
      }, REFRESH_DEBOUNCE_MS);
    };

    const channel = supabase
      .channel(`member-notifications-live-${++channelSeq}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "notifications", filter: `user_id=eq.${userId}` },
        refresh,
      )
      .subscribe();

    return () => {
      clearTimeout(timer);
      void supabase.removeChannel(channel);
    };
  }, [userId, queryClient]);
}
