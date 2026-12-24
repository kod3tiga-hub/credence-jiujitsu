/**
 * Which timestamps a payment's detail view shows, decided by where the payment came from.
 *
 * - A **member submission** (proof uploaded from the portal) has two moments: when the member
 *   submitted it, and when an admin verified or denied it.
 * - An **admin record** (payment entered by an admin) has one moment: when it was recorded.
 *   It was never "submitted", and its `processed_at` is written in the same insert, so Submitted
 *   At and Verified At would print the same time twice.
 */

import { parseYmd } from "@/lib/format";
import { paymentStatusKind } from "@/lib/paymentStatus";

/**
 * `paid_at` is the transfer date the member typed on the form - a plain date with no time.
 * Parse it as a local calendar day so no time or timezone shift is invented (shown as a
 * timestamp it reads "7:00:00 AM", midnight UTC in Jakarta).
 */
export const formatTransferDate = (value: string | null) =>
  value
    ? parseYmd(value.slice(0, 10)).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })
    : "—";

/** A moment the app recorded itself (submitted, verified, denied), in Jakarta time. */
export const formatPaymentMoment = (value: string | null) =>
  value
    ? `${new Date(value).toLocaleString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
        timeZone: "Asia/Jakarta",
      })} WIB`
    : "—";

/** What a payment's Membership ID field says - a denied payment never creates one. */
export function paymentMembershipLabel(payment: { membership_id: string | null; status: string | null }): string {
  if (payment.membership_id) return payment.membership_id;
  const kind = paymentStatusKind(payment.status);
  if (kind === "waiting") return "Assigned after verification";
  if (kind === "denied") return "Not created — payment declined";
  return "—";
}

export type PaymentSource = "member_submission" | "admin_record";

export interface PaymentTimelineInput {
  status: string | null;
  uploaded_by: string | null;
  uploaded_at: string | null;
  created_at: string | null;
  processed_at: string | null;
}

export interface PaymentTimelineEntry {
  label: string;
  at: string | null;
}

export interface PaymentTimeline {
  source: PaymentSource;
  entries: PaymentTimelineEntry[];
  /** Label for the admin who decided or recorded the payment; null while nobody has. */
  actorLabel: string | null;
}

export function paymentSource(payment: PaymentTimelineInput): PaymentSource {
  // Only a member submission is ever pending; admin records are written as completed.
  if (payment.uploaded_by || payment.uploaded_at || paymentStatusKind(payment.status) === "waiting") {
    return "member_submission";
  }
  return "admin_record";
}

export function paymentTimeline(payment: PaymentTimelineInput): PaymentTimeline {
  const source = paymentSource(payment);

  if (source === "admin_record") {
    return {
      source,
      entries: [{ label: "Recorded At", at: payment.processed_at ?? payment.created_at }],
      actorLabel: "Recorded By",
    };
  }

  const entries: PaymentTimelineEntry[] = [
    { label: "Submitted At", at: payment.uploaded_at ?? payment.created_at },
  ];
  const tone = paymentStatusKind(payment.status);
  if (!payment.processed_at || tone === "waiting") {
    return { source, entries, actorLabel: null };
  }

  const denied = tone === "denied";
  entries.push({ label: denied ? "Declined At" : "Verified At", at: payment.processed_at });
  return { source, entries, actorLabel: denied ? "Declined By" : "Verified By" };
}
