/**
 * How visitors and members read a Visit Pass. The admin side
 * counts **credits** (`visitPass.ts`); everyone else counts **visits** - "2 visits left · valid until
 * 2 Dec". One place for the wording, so Pricing, the portal cards and the book / cancel dialogs never
 * say the same pass two ways.
 */

import { classesText, type VisitPassTerms } from "@/lib/visitPass";
import {
  getMembershipLifecycleStatus, isFreeTrial, isVisitPass, membershipStatusMeta, type MembershipLifecycleInput, type PlanKind,
} from "@/lib/membershipStatus";
import { dayMonth } from "@/lib/portalFormat";
import { todayJakartaYmd } from "@/lib/format";
import type { StatusTone } from "@/lib/statusTone";

export const visitsText = (n: number): string => `${n} ${n === 1 ? "visit" : "visits"}`;

/** "valid 30 days", "valid 1 month" or "no end date" - validity is days OR months; none = unlimited. */
export function validForText(plan: VisitPassTerms): string {
  if (plan.duration_days) return `valid ${plan.duration_days} ${plan.duration_days === 1 ? "day" : "days"}`;
  if (plan.duration_months) return `valid ${plan.duration_months} ${plan.duration_months === 1 ? "month" : "months"}`;
  return "no end date";
}

/** A public pass as Pricing and the plan list name it: "2 visits · valid 30 days · Open Mat". */
export function visitPassOfferLine(
  plan: VisitPassTerms & { class_access?: unknown },
  classes: ReadonlyArray<{ id: string; name: string }>,
): string {
  return [visitsText(plan.booking_limit ?? 1), validForText(plan), classesText(plan.class_access, classes)].join(" · ");
}

/** Where "Get pass" leads: a signed-in person buys in the portal, a visitor signs up with the pass chosen. */
export function getPassPath(planId: string, signedIn: boolean): string {
  return signedIn ? `/user/membership/plans/${encodeURIComponent(planId)}` : `/register/who?pass=${encodeURIComponent(planId)}`;
}

/** The part of a held package the member cards read. */
export interface HeldPass extends PlanKind {
  name?: string | null;
  bookings_remaining?: number | null;
  end_date?: string | null;
}

/** A `user_memberships` row with its plan, flattened into what the wording helpers read. */
export function heldOf(m: {
  bookings_remaining?: number | null;
  end_date?: string | null;
  plan?: { name?: string | null; plan_type?: string | null; price?: number | string | null; sale_channel?: string | null } | null;
}): HeldPass {
  return {
    name: m.plan?.name,
    plan_type: m.plan?.plan_type,
    price: m.plan?.price,
    sale_channel: m.plan?.sale_channel,
    bookings_remaining: m.bookings_remaining,
    end_date: m.end_date,
  };
}

export type HeldPassState = "active" | "spent" | "expired";

/** A pass is expired once its end date has passed, spent when no visits are left. Expiry wins: nothing is usable. */
export function heldPassState(held: { bookings_remaining?: number | null; end_date?: string | null }, today: string = todayJakartaYmd()): HeldPassState {
  const end = held.end_date?.slice(0, 10);
  if (end && end < today) return "expired";
  return (held.bookings_remaining ?? 0) > 0 ? "active" : "spent";
}

/**
 * Visits used up while the date still runs is **All visits used** - the member acts next (buys a
 * new pass), so it is the member's tone, not red. Colour = who acts next (`statusTone.ts`).
 */
export function heldPassChip(state: HeldPassState): { label: string; tone: StatusTone } {
  if (state === "active") return { label: "Active", tone: "success" };
  if (state === "spent") return { label: "All visits used", tone: "info" };
  return { label: "Expired", tone: "error" };
}

/**
 * The chip for one membership row anywhere a single package is shown (portal card, Member Detail): a
 * Visit Pass still open (`status = active`) reads by `heldPassChip`, anything else by its lifecycle.
 */
export function membershipRowChip(
  row: MembershipLifecycleInput | null | undefined,
  today: string = todayJakartaYmd(),
): { label: string; tone: StatusTone } {
  if (row && isVisitPass(row.plan) && (row.status ?? "").toLowerCase() === "active") return heldPassChip(heldPassState(row, today));
  return membershipStatusMeta(getMembershipLifecycleStatus(row, today));
}

/**
 * The line a member card shows for a pass: "Visit Pass · 2 visits left · valid until 2 Dec", or
 * "Visit Pass · all visits used" / "Visit Pass · expired on 2 Dec". A free trial says "Free trial".
 */
export function heldPassLine(held: HeldPass, today: string = todayJakartaYmd()): string {
  const label = isFreeTrial(held) ? "Free trial" : "Visit Pass";
  const end = held.end_date?.slice(0, 10) ?? null;
  switch (heldPassState(held, today)) {
    case "expired":
      return `${label} · expired on ${dayMonth(end!)}`;
    case "spent":
      return `${label} · all visits used`;
    default:
      return `${label} · ${visitsText(held.bookings_remaining ?? 0)} left${end ? ` · valid until ${dayMonth(end)}` : ""}`;
  }
}

/** The line for any held package: a pass as above, a monthly package as "Valid until 5 Dec". */
export function heldPackageLine(held: HeldPass, today: string = todayJakartaYmd()): string {
  if (isVisitPass(held)) return heldPassLine(held, today);
  const end = held.end_date?.slice(0, 10);
  return end ? `Valid until ${dayMonth(end)}` : "No end date";
}

/** Which package a booking will use, said to the member before they confirm. */
export function bookingUsesLine(pays: HeldPass | null | undefined): string | null {
  if (!pays) return null;
  if (isVisitPass(pays)) return `Uses 1 visit from ${pays.name || "your Visit Pass"}`;
  return "Included in your monthly package";
}

/**
 * What cancelling does to the visit, said in the cancel dialog. `null` = a monthly package, nothing
 * to say. `cutoffHours` is the portal's cancellation cutoff (`CANCEL_CUTOFF_HOURS`).
 */
export function cancelVisitLine(pays: HeldPass | null | undefined, isLate: boolean, cutoffHours: number): string | null {
  if (!pays || !isVisitPass(pays)) return null;
  return isLate
    ? `Cancelling now keeps your visit used, because it is less than ${cutoffHours} hours before class.`
    : `Your visit comes back to ${pays.name || "your Visit Pass"} when you cancel more than ${cutoffHours} hours before class.`;
}
