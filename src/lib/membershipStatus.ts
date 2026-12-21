/**
 * Display vocabulary for a member's membership lifecycle - the single source for the
 * member list, member detail, and the member portal, the way `paymentStatus.ts` is for
 * `payment_history.status`.
 *
 * The lifecycle is not the raw `user_memberships.status` column: an "active" row whose
 * end date has passed, or whose visit pass is spent, reads as **Expired** to everyone.
 *
 * Every date comparison is Jakarta-anchored (`todayJakartaYmd`), never `toISOString()`:
 * in UTC+7 the UTC date is still "yesterday" until 07:00 local.
 */

import { addDays, formatYmd, parseYmd, todayJakartaYmd } from "@/lib/format";
import type { StatusTone } from "@/lib/statusTone";

export type MembershipLifecycleStatus =
  | "no_membership"
  | "active"
  | "expired_membership"
  | "pending";

export interface MembershipStatusMeta {
  status: MembershipLifecycleStatus;
  label: string;
  /** Colour = who acts next (`src/lib/statusTone.ts`), rendered by `StatusChip`. */
  tone: StatusTone;
}

/** The shape any caller must provide; matches the membership rows the app already loads. */
export interface MembershipLifecycleInput {
  status?: string | null;
  end_date?: string | null;
  bookings_remaining?: number | null;
  plan?: PlanKind | null;
}

/**
 * What kind of package a plan is. A package is counted by visits (`visit_pass`: Daily Pass,
 * Free Trial, Open Mat Pass…, `booking_limit` credits) or by time (`monthly`). `daily_pass` / `trial`
 * are still read as visit passes, because older invoice snapshots carry them.
 */
export interface PlanKind {
  plan_type?: string | null;
  price?: number | string | null;
  /** `public` = sold on Pricing and the portal; `admin_only` = staff grant or record it (the Free Trial). */
  sale_channel?: string | null;
}

/** A package counted in visits. The TypeScript twin of `membership_plans.booking_limit IS NOT NULL`. */
export function isVisitPass(plan: PlanKind | null | undefined): boolean {
  const type = plan?.plan_type;
  return type === "visit_pass" || type === "daily_pass" || type === "trial";
}

/**
 * A free trial is a visit pass with price 0 (the twin of `is_free_trial_plan()`). Pass the plan's `price`:
 * without it only the older `trial` value is recognised.
 */
export function isFreeTrial(plan: PlanKind | null | undefined): boolean {
  if (plan?.plan_type === "trial") return true;
  return plan?.plan_type === "visit_pass" && plan.price != null && Number(plan.price) === 0;
}

/** A package staff grant or record but never invoice or list publicly (`sale_channel = 'admin_only'`; the older `trial` too). */
export function isAdminOnlyPlan(plan: PlanKind | null | undefined): boolean {
  return plan?.sale_channel === "admin_only" || plan?.plan_type === "trial";
}

/**
 * Can staff record a desk payment for this package? Anything staff may sell: every public package, and an
 * admin-only one that costs something. A free pass (the Free Trial) is granted, not paid for - a payment
 * of Rp0 has nothing to prove.
 */
export function isDeskPayable(plan: PlanKind | null | undefined): boolean {
  return !isAdminOnlyPlan(plan) || Number(plan?.price ?? 0) > 0;
}

/** Word for word what `visit_pass_ends_message` raises: "Your Visit Pass ends on 2 Dec. …". */
export function visitPassEndsMessage(endDate: string): string {
  const d = parseYmd(endDate.slice(0, 10));
  const month = d.toLocaleDateString("en-GB", { month: "short" });
  return `Your Visit Pass ends on ${d.getDate()} ${month}. Choose a class on or before that date.`;
}

const META: Record<MembershipLifecycleStatus, MembershipStatusMeta> = {
  no_membership: { status: "no_membership", label: "No Membership", tone: "neutral" },
  active: { status: "active", label: "Active", tone: "success" },
  expired_membership: { status: "expired_membership", label: "Expired", tone: "error" },
  // A payment the academy has not verified yet.
  pending: { status: "pending", label: "Pending", tone: "warning" },
};

/**
 * The lifecycle status of a membership row (null = the member has none).
 */
export function getMembershipLifecycleStatus(
  membership: MembershipLifecycleInput | null | undefined,
  today: string = todayJakartaYmd(),
): MembershipLifecycleStatus {
  if (!membership) return "no_membership";

  const status = (membership.status || "pending").toLowerCase();
  const membershipEnd = membership.end_date?.slice(0, 10) || "";
  const isPastEndDate = Boolean(membershipEnd) && membershipEnd < today;
  // A visit pass is spent once its remaining visits hit zero.
  const isLimitedPassSpent = isVisitPass(membership.plan) && (membership.bookings_remaining ?? 0) <= 0;

  if (status === "active" && (isPastEndDate || isLimitedPassSpent)) return "expired_membership";
  if (status === "expired" || status === "inactive") return "expired_membership";
  if (status === "active") return "active";
  if (status === "pending") return "pending";

  return "expired_membership";
}

export function membershipStatusMeta(
  status: MembershipLifecycleStatus | string | null | undefined,
): MembershipStatusMeta {
  return META[(status ?? "no_membership") as MembershipLifecycleStatus] ?? META.no_membership;
}

export function membershipStatusLabel(
  status: MembershipLifecycleStatus | string | null | undefined,
): string {
  return membershipStatusMeta(status).label;
}

/** Options for the member-list status filter, in lifecycle order. */
export const MEMBERSHIP_STATUS_FILTER_OPTIONS: { value: "all" | MembershipLifecycleStatus; label: string }[] = [
  { value: "all", label: "All Statuses" },
  { value: "active", label: META.active.label },
  { value: "expired_membership", label: META.expired_membership.label },
  { value: "pending", label: "Pending (payment not verified)" },
  { value: "no_membership", label: META.no_membership.label },
];

// Running vs queued packages
// A package paid while another is still running is queued: its own row, starting the day
// after the running one ends (invoice_apply_membership). Both rows are `active`, so "the
// first active row" is not the current package - these helpers are.

export interface MembershipTimelineInput extends MembershipLifecycleInput {
  start_date?: string | null;
}

const ymd = (d?: string | null) => d?.slice(0, 10) || "";
const isLimitedPassRow = (m: MembershipTimelineInput) => isVisitPass(m.plan);

/** A paid package that has not begun yet: it waits for the running one to end. */
export function isUpcomingMembership(
  membership: MembershipTimelineInput | null | undefined,
  today: string = todayJakartaYmd(),
): boolean {
  if (!membership) return false;
  const start = ymd(membership.start_date);
  return Boolean(start) && start > today && getMembershipLifecycleStatus(membership, today) === "active";
}

/**
 * The package running today. With overlapping rows (older data), the one that runs out
 * first - the later ones continue after it. Null when nothing covers today.
 */
export function currentMembership<T extends MembershipTimelineInput>(
  memberships: T[],
  today: string = todayJakartaYmd(),
): T | null {
  const running = memberships.filter(
    (m) => getMembershipLifecycleStatus(m, today) === "active" && !isUpcomingMembership(m, today),
  );
  if (running.length === 0) return null;
  return [...running].sort((a, b) => {
    const ae = ymd(a.end_date) || "9999-12-31";
    const be = ymd(b.end_date) || "9999-12-31";
    return ae < be ? -1 : ae > be ? 1 : 0;
  })[0];
}

/**
 * Every package running today - a person may hold several at once. Packages counted by time come first, then Visit Passes, each
 * group with the one that ends soonest first (no end date last). Admin screens that show "what this
 * member holds" list these; `currentMembership` stays the single row that decides the status.
 */
export function runningMemberships<T extends MembershipTimelineInput>(
  memberships: T[],
  today: string = todayJakartaYmd(),
): T[] {
  const endOf = (m: T) => ymd(m.end_date) || "9999-12-31";
  return memberships
    .filter((m) => getMembershipLifecycleStatus(m, today) === "active" && !isUpcomingMembership(m, today))
    .sort((a, b) => {
      const byKind = Number(isLimitedPassRow(a)) - Number(isLimitedPassRow(b));
      if (byKind !== 0) return byKind;
      return endOf(a) < endOf(b) ? -1 : endOf(a) > endOf(b) ? 1 : 0;
    });
}

/**
 * The package that covers a session on `date` (a later date may fall in a queued renewal,
 * which can be a different package). The one that runs out first when several cover it.
 * Null when none does.
 */
export function membershipOn<T extends MembershipTimelineInput>(
  memberships: T[],
  date: string,
  today: string = todayJakartaYmd(),
): T | null {
  const covering = memberships.filter((m) => {
    if (getMembershipLifecycleStatus(m, today) !== "active") return false;
    const start = ymd(m.start_date);
    const end = ymd(m.end_date);
    return (!start || start <= date) && (!end || end >= date);
  });
  if (covering.length === 0) return null;
  return [...covering].sort((a, b) => {
    const ae = ymd(a.end_date) || "9999-12-31";
    const be = ymd(b.end_date) || "9999-12-31";
    return ae < be ? -1 : ae > be ? 1 : 0;
  })[0];
}

/** Packages already paid that start later, soonest first. */
export function upcomingMemberships<T extends MembershipTimelineInput>(
  memberships: T[],
  today: string = todayJakartaYmd(),
): T[] {
  return memberships
    .filter((m) => isUpcomingMembership(m, today))
    .sort((a, b) => (ymd(a.start_date) < ymd(b.start_date) ? -1 : 1));
}

/**
 * The row that describes a member's status: the running package, else the newest row
 * that is not queued (Expired / Pending), else null (No Membership). `memberships` must be
 * newest first, as every page loads them.
 */
export function displayMembership<T extends MembershipTimelineInput>(
  memberships: T[],
  today: string = todayJakartaYmd(),
): T | null {
  return currentMembership(memberships, today)
    ?? memberships.find((m) => !isUpcomingMembership(m, today))
    ?? null;
}

/**
 * When the next package should start, given every package of the member: the day after
 * the last running or queued dated package ends, else today. Daily passes and trials do
 * not hold a date back.
 */
export function nextMembershipStartDateFor(
  memberships: MembershipTimelineInput[],
  today: string = todayJakartaYmd(),
): string {
  const lastEnd = memberships
    .filter((m) => !isLimitedPassRow(m) && getMembershipLifecycleStatus(m, today) === "active")
    .map((m) => ymd(m.end_date))
    .filter((end) => end && end >= today)
    .sort()
    .pop();
  return lastEnd ? formatYmd(addDays(parseYmd(lastEnd), 1)) : today;
}

export interface OwnedMembershipInput extends MembershipTimelineInput {
  user_id?: string | null;
  member_id?: string | null;
}

/**
 * Who holds a package today, counted per person (`member_id`, else `user_id`), not per row:
 * a queued renewal is not a second active membership. `expiringCount` = people whose running
 * package ends within `expiringWithinDays` with nothing paid to follow it - a member who
 * already renewed is not "expiring".
 */
export function activeMembershipSummary<T extends OwnedMembershipInput>(
  rows: T[],
  today: string = todayJakartaYmd(),
  expiringWithinDays = 7,
): { current: T[]; expiringCount: number } {
  const byOwner = new Map<string, T[]>();
  for (const row of rows) {
    const owner = row.member_id || row.user_id;
    if (!owner) continue;
    byOwner.set(owner, [...(byOwner.get(owner) ?? []), row]);
  }

  const horizon = formatYmd(addDays(parseYmd(today), expiringWithinDays));
  const current: T[] = [];
  let expiringCount = 0;
  for (const owned of byOwner.values()) {
    const running = currentMembership(owned, today);
    if (!running) continue;
    current.push(running);
    const end = ymd(running.end_date);
    if (!end || end > horizon) continue;
    const followed = owned.some(
      (m) =>
        m !== running &&
        !isLimitedPassRow(m) &&
        getMembershipLifecycleStatus(m, today) === "active" &&
        (!ymd(m.end_date) || ymd(m.end_date) > end),
    );
    if (!followed) expiringCount++;
  }
  return { current, expiringCount };
}

/**
 * When a new package should start: today for a member without an active one, the day
 * after the current end date for a member still covered - so no paid day is lost and
 * no two packages overlap. With several packages, use `nextMembershipStartDateFor()`.
 */
export function nextMembershipStartDate(
  membership: MembershipLifecycleInput | null | undefined,
  today: string = todayJakartaYmd(),
): string {
  if (getMembershipLifecycleStatus(membership, today) !== "active") return today;
  const end = membership?.end_date?.slice(0, 10);
  if (!end || end < today) return today;
  return formatYmd(addDays(parseYmd(end), 1));
}
