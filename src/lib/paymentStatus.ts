/**
 * Display vocabulary for `payment_history.status` - the single source for every
 * payment table, badge, filter and log line (admin Payments page, member
 * Membership page, Activity Log).
 *
 * The database keeps its raw values (`pending`, `completed`, `verified`,
 * `rejected`, `failed`); people only ever see these labels. The colour is the `tone`
 * (`src/lib/statusTone.ts`), rendered by `StatusChip`.
 */

import type { StatusTone } from "@/lib/statusTone";

export type PaymentStatusKind = "waiting" | "completed" | "denied" | "failed";

export interface PaymentStatusMeta {
  kind: PaymentStatusKind;
  label: string;
  tone: StatusTone;
}

const META: Record<PaymentStatusKind, PaymentStatusMeta> = {
  // The academy verifies a proof; a verified payment is done; a denied one has stopped.
  waiting: { kind: "waiting", label: "Waiting for Verification", tone: "warning" },
  completed: { kind: "completed", label: "Completed", tone: "success" },
  denied: { kind: "denied", label: "Declined", tone: "error" },
  failed: { kind: "failed", label: "Failed", tone: "error" },
};

/** Every raw status that is no longer waiting; any other value (`pending`, none) still waits. */
const SETTLED_KINDS = new Map<string, Exclude<PaymentStatusKind, "waiting">>([
  ["completed", "completed"],
  ["verified", "completed"],
  ["rejected", "denied"],
  ["failed", "failed"],
]);

export function paymentStatusKind(status: string | null | undefined): PaymentStatusKind {
  return SETTLED_KINDS.get(status ?? "") ?? "waiting";
}

/** The payment still waits for the academy to verify it: the Payments page's Waiting view. */
export const isWaitingPayment = (status: string | null | undefined) => paymentStatusKind(status) === "waiting";

/**
 * `isWaitingPayment` as a PostgREST `.or` filter, for counting on the server (Ask's Quick
 * answer). Built from the same list, so the two never drift.
 */
export const WAITING_PAYMENT_FILTER = `status.is.null,status.not.in.(${[...SETTLED_KINDS.keys()].join(",")})`;

export function paymentStatusMeta(status: string | null | undefined): PaymentStatusMeta {
  return META[paymentStatusKind(status)];
}

/** Raw statuses that record an admin decision - the only payments the Activity Log shows. */
export const DECIDED_PAYMENT_STATUSES = ["completed", "verified", "rejected"] as const;

export const PAYMENT_STATUS_FILTER_OPTIONS: { value: "all" | PaymentStatusKind; label: string }[] = [
  { value: "all", label: "All Statuses" },
  { value: "waiting", label: META.waiting.label },
  { value: "completed", label: META.completed.label },
  { value: "denied", label: META.denied.label },
];

export const PAYMENT_METHOD_LABELS: Record<string, string> = {
  bank_transfer: "Bank Transfer",
  cash: "Cash",
  other: "Other",
};

export function paymentMethodLabel(method: string | null | undefined): string {
  if (!method) return "—";
  return PAYMENT_METHOD_LABELS[method] ?? method.replace(/_/g, " ");
}
