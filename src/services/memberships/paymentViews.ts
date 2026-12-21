import type { QueryClient } from "@tanstack/react-query";
import { AWAITING_PAYMENT_KEYS } from "@/services/memberships/awaitingPayment";
import { MEMBER_ATTENTION_KEY } from "@/services/members/attention";
import { WAITING_PAYMENTS_COUNT_KEY } from "@/services/memberships/paymentLedger";

/**
 * Every admin query that shows a payment or an invoice. They are refreshed together - the Payment
 * History queue, its table and its stats, the Invoices page, the Dashboard/Reports "waiting" figure
 * and the Members "Pending" tag - so one view can never contradict another.
 *
 * Keep the Payment History queue in this list: with a cache of its own it would hold an empty list
 * after a Deny while the table below already showed the member's re-upload waiting.
 */
export const PAYMENT_VIEW_KEYS = [
  ["admin", "pending-payment-submissions"],
  ["admin", "payments-manager"],
  ["admin", "invoices"],
  ["admin", "pending-payments"],
  // Package requests and their guardian status (Create Invoice waits for Verify guardian).
  ["admin", "package-requests"],
  // Needs attention lists payments waiting for verification and package requests waiting.
  MEMBER_ATTENTION_KEY,
  ...AWAITING_PAYMENT_KEYS,
  // Ask's Quick answer "payments waiting for verification".
  WAITING_PAYMENTS_COUNT_KEY,
] as const;

export function invalidatePaymentViews(queryClient: QueryClient) {
  for (const queryKey of PAYMENT_VIEW_KEYS) void queryClient.invalidateQueries({ queryKey: [...queryKey] });
}

/**
 * Query options for a payment view: always refetch on mount and on focus, and poll once a
 * minute as the fallback for `useLivePaymentViews()` (realtime is the primary signal).
 */
export const PAYMENT_VIEW_QUERY = {
  staleTime: 0,
  refetchOnWindowFocus: true,
  refetchInterval: 60_000,
} as const;
