import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { invalidatePaymentViews } from "@/services/memberships/paymentViews";

/** Tables in the `supabase_realtime` publication (migration 20261009101901_payment_realtime) that a payment view shows. */
export const LIVE_PAYMENT_TABLES = ["payment_history", "payment_invoices"] as const;

/** One proof upload writes a payment and its invoice; refetch once. */
const REFRESH_DEBOUNCE_MS = 400;

let channelSeq = 0;

/**
 * Refreshes every payment view (`PAYMENT_VIEW_KEYS`) the moment a member uploads a proof or an
 * admin decides one - mounted by Payment History and Invoices. Realtime applies RLS per
 * subscriber, so an admin (or a moderator with the Payments / Invoices grant) hears every row;
 * the 60 s poll in `PAYMENT_VIEW_QUERY` stays as the fallback.
 */
export function useLivePaymentViews() {
  const queryClient = useQueryClient();

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const refresh = () => {
      clearTimeout(timer);
      timer = setTimeout(() => invalidatePaymentViews(queryClient), REFRESH_DEBOUNCE_MS);
    };

    // A unique topic per mount: two payment pages must not share a channel.
    const channel = supabase.channel(`admin-payments-live-${++channelSeq}`);
    for (const table of LIVE_PAYMENT_TABLES) {
      channel.on("postgres_changes", { event: "*", schema: "public", table }, refresh);
    }
    channel.subscribe();

    return () => {
      clearTimeout(timer);
      void supabase.removeChannel(channel);
    };
  }, [queryClient]);
}
