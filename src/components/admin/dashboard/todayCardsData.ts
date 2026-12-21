import { supabase } from "@/integrations/supabase/client";
import { fetchNonMemberAccountIds } from "@/lib/staffAccounts";
import { fetchIncompleteRegistrations } from "@/services/registration/incompleteRegistrations";
import { activeMembershipSummary } from "@/lib/membershipStatus";
import { fetchAllPagesResult } from "@/lib/supabasePaging";
import { FailureWithCause } from "@/lib/failureMessage";
import { todayJakartaYmd, addDays, formatYmd, parseYmd } from "@/lib/format";
import { CHILD_NAME_FALLBACK, childBookingMemberIds, fetchChildBookers, type ChildBooker } from "@/services/bookings/childBookers";

/**
 * The data of today's six cards: each card reads only what it draws, so a card that was changed or
 * hidden costs the page no read. Every key starts with `["admin", "dashboard"]`, so the page's
 * Refresh reloads them with the rest of the dashboard.
 */

export interface TodayBooking {
  id: string;
  scheduleId: string;
  /** With `scheduleId`, the session's address: a class added for one date has only this. */
  classId: string | null;
  /** The person's page: an account id, or a child's `members.id` (a child has no account). */
  personId: string | null;
  memberName: string;
  memberAvatar: string;
  memberBeltRank: string | null;
  memberBeltStripes: number | null;
  className: string;
  timeSlot: string;
  status: "confirmed" | "attended" | "pending";
  /** A child member's booking: shown with `ChildChip` and the guardian. */
  isChild?: boolean;
  guardianName?: string | null;
}

const childFields = (b: { user_id: string | null; member_id: string | null }, children: ReadonlyMap<string, ChildBooker>) =>
  !b.user_id && b.member_id
    ? { isChild: true, guardianName: children.get(b.member_id)?.guardianName ?? null }
    : { isChild: false, guardianName: null };

export interface WeeklyPoint {
  date: string;
  label: string;
  total: number;
  attended: number;
}

export interface MembersCount {
  memberCount: number;
  newMembersThisMonth: number;
}

export interface MembershipsNow {
  activeMembershipCount: number;
  expiringCount: number;
  membershipSplit: { label: string; count: number }[];
}

const DAY_LABELS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** The first and last day of this month in Jakarta, and the first of the last 7 days. */
function monthAndWeek(today: string) {
  const monthStart = `${today.slice(0, 7)}-01`;
  // Last day of the current month (local calendar, not UTC) - "Monthly Bookings"
  // must not leak into the next month.
  const monthStartDate = parseYmd(monthStart);
  const nextMonthStart = new Date(monthStartDate.getFullYear(), monthStartDate.getMonth() + 1, 1, 12, 0, 0, 0);
  const monthEnd = formatYmd(addDays(nextMonthStart, -1));
  const weekStart = formatYmd(addDays(parseYmd(today), -6));
  return { monthStart, monthEnd, weekStart };
}

/** The raw text stays off screen: it reaches the developer through Copy details. */
const loadFailure = (err: unknown) => new FailureWithCause("Couldn't load this card. Try again in a moment.", err);

async function guarded<T>(read: () => Promise<T>): Promise<T> {
  try {
    return await read();
  } catch (err) {
    throw loadFailure(err);
  }
}

/** A Supabase answer, thrown when it carried a failure (Supabase returns its errors rather than throwing them). */
function throwIfError<T extends { error: unknown }>(res: T): T {
  if (res.error) throw res.error;
  return res;
}

// Total Members
async function fetchMembersCount(): Promise<MembersCount> {
  const today = todayJakartaYmd();
  const { monthStart } = monthAndWeek(today);
  // "New this month" / "Member Since" read `joined_at` (fallback `created_at`) -
  // never `created_at` directly.
  const monthStartRange = `${monthStart}T00:00:00`;
  const [usersRes, nonMemberIds, newMonthRes, incomplete] = await Promise.all([
    supabase.from("users").select("id", { count: "exact", head: true }),
    fetchNonMemberAccountIds(),
    fetchAllPagesResult((from, to) =>
      supabase
        .from("users")
        .select("id")
        .or(`joined_at.gte.${monthStart},and(joined_at.is.null,created_at.gte.${monthStartRange})`)
        .order("id")
        .range(from, to),
    ),
    fetchIncompleteRegistrations(),
  ]);
  throwIfError(usersRes);
  throwIfError(newMonthRes);
  // Not members: staff (admins + moderators), coach accounts and unfinished sign-ups - excluded from member stats.
  const memberCount = Math.max(0, (usersRes.count ?? 0) - nonMemberIds.size - [...incomplete.keys()].filter((id) => !nonMemberIds.has(id)).length);
  const newMembersThisMonth = (newMonthRes.data || []).filter((u: any) => !nonMemberIds.has(u.id) && !incomplete.has(u.id)).length;
  return { memberCount, newMembersThisMonth };
}

export const membersCountQuery = {
  queryKey: ["admin", "dashboard", "members"] as const,
  queryFn: () => guarded(fetchMembersCount),
  staleTime: 60_000,
};

// Today's bookings (the number card and the list card)
async function fetchTodayBookings(): Promise<TodayBooking[]> {
  const today = todayJakartaYmd();
  const todayRes = throwIfError(
    await supabase
      .from("bookings")
      .select("id, schedule_id, class_id, status, class_name_snapshot, user_id, member_id, users!bookings_user_id_fkey(full_name, belt_rank, belt_stripes), classes!bookings_class_id_fkey(name, time_slot)")
      .eq("booking_date", today)
      .in("status", ["confirmed", "attended"])
      .order("created_at", { ascending: false }),
  );
  // A child's booking has no account (member_id only): named from members, never "Unknown".
  const children = await fetchChildBookers(childBookingMemberIds((todayRes.data || []) as { user_id: string | null; member_id: string | null }[]));
  return (todayRes.data || []).map((b: any) => ({
    id: b.id,
    scheduleId: b.schedule_id ?? "",
    classId: b.class_id ?? null,
    personId: b.user_id ?? b.member_id ?? null,
    ...childFields(b, children),
    memberName: !b.user_id && b.member_id ? (children.get(b.member_id)?.fullName ?? CHILD_NAME_FALLBACK) : (b.users as any)?.full_name || "Unknown",
    memberAvatar: "",
    memberBeltRank: (b.users as any)?.belt_rank ?? null,
    memberBeltStripes: (b.users as any)?.belt_stripes ?? null,
    // An open special-class session has no `class_id`, so the join above is
    // null - fall back to the booking's own snapshot of the special's title.
    className: (b.classes as any)?.name || b.class_name_snapshot || "Class",
    timeSlot: (b.classes as any)?.time_slot || "",
    status: b.status,
  }));
}

/** Shared by the Today's Bookings number and the Today's bookings list (a fixed card). */
export const todayBookingsQuery = {
  queryKey: ["admin", "dashboard", "today-bookings"] as const,
  queryFn: () => guarded(fetchTodayBookings),
  staleTime: 60_000,
};

/** The class with the most bookings today: the Today's Bookings card opens it. */
export function busiestScheduleId(bookings: TodayBooking[]): string | null {
  const counts = new Map<string, number>();
  for (const b of bookings) if (b.scheduleId) counts.set(b.scheduleId, (counts.get(b.scheduleId) ?? 0) + 1);
  let best: string | null = null;
  let max = 0;
  for (const [id, n] of counts) if (n > max) { best = id; max = n; }
  return best;
}

// Monthly Bookings
async function fetchMonthlyBookingCount(): Promise<number> {
  const { monthStart, monthEnd } = monthAndWeek(todayJakartaYmd());
  const res = throwIfError(
    await supabase
      .from("bookings")
      .select("*", { count: "exact", head: true })
      .gte("booking_date", monthStart)
      .lte("booking_date", monthEnd)
      .in("status", ["confirmed", "attended"]),
  );
  return res.count ?? 0;
}

export const monthlyBookingsQuery = {
  queryKey: ["admin", "dashboard", "monthly-bookings"] as const,
  queryFn: () => guarded(fetchMonthlyBookingCount),
  staleTime: 60_000,
};

// Booking trend (and Monthly Bookings' "this week")
async function fetchWeeklyBookings(): Promise<WeeklyPoint[]> {
  const today = todayJakartaYmd();
  const { weekStart } = monthAndWeek(today);
  const weeklyRes = await fetchAllPagesResult((from, to) =>
    supabase
      .from("bookings")
      .select("booking_date, status")
      .gte("booking_date", weekStart)
      .lte("booking_date", today)
      .in("status", ["confirmed", "attended"])
      .order("id")
      .range(from, to),
  );
  throwIfError(weeklyRes);
  const weekDates = Array.from({ length: 7 }, (_, i) => formatYmd(addDays(parseYmd(today), -6 + i)));
  const weekMap: Record<string, { total: number; attended: number }> = {};
  weekDates.forEach((d) => { weekMap[d] = { total: 0, attended: 0 }; });
  (weeklyRes.data || []).forEach((b: any) => {
    if (weekMap[b.booking_date]) {
      weekMap[b.booking_date].total++;
      if (b.status === "attended") weekMap[b.booking_date].attended++;
    }
  });
  return weekDates.map((date) => ({
    date,
    label: DAY_LABELS[new Date(`${date}T12:00:00`).getDay()],
    total: weekMap[date].total,
    attended: weekMap[date].attended,
  }));
}

export const bookingTrendQuery = {
  queryKey: ["admin", "dashboard", "booking-trend"] as const,
  queryFn: () => guarded(fetchWeeklyBookings),
  staleTime: 60_000,
};

// Active Memberships and the memberships donut
async function fetchMembershipsNow(): Promise<MembershipsNow> {
  const today = todayJakartaYmd();
  const [membershipRowsRes, nonMemberIds] = await Promise.all([
    // Fetched once, status='active' only - the lifecycle rule (end date / spent
    // limited pass) decides who actually counts as Active from this same set.
    fetchAllPagesResult((from, to) =>
      supabase
        .from("user_memberships")
        .select("id, user_id, member_id, status, start_date, end_date, bookings_remaining, plan:membership_plans(name, plan_type)")
        .eq("status", "active")
        .order("id")
        .range(from, to),
    ),
    fetchNonMemberAccountIds(),
  ]);
  throwIfError(membershipRowsRes);
  // One per person holding a package today (the lifecycle rule, so a free trial or an
  // un-spent daily pass counts) - a queued renewal is not a second membership, and a
  // member who already renewed is not "expiring". Staff and coach accounts are not members.
  const { current: lifecycleActiveRows, expiringCount } = activeMembershipSummary(
    ((membershipRowsRes.data || []) as any[]).filter((m) => !m.user_id || !nonMemberIds.has(m.user_id)),
    today,
  );
  const splitMap: Record<string, number> = {};
  lifecycleActiveRows.forEach((m) => {
    const name = m.plan?.name || "Other";
    splitMap[name] = (splitMap[name] ?? 0) + 1;
  });
  const membershipSplit = Object.entries(splitMap)
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => b.count - a.count);
  return { activeMembershipCount: lifecycleActiveRows.length, expiringCount, membershipSplit };
}

/** Shared by Active Memberships and Memberships & revenue. */
export const membershipsNowQuery = {
  queryKey: ["admin", "dashboard", "memberships"] as const,
  queryFn: () => guarded(fetchMembershipsNow),
  staleTime: 60_000,
};

// Revenue by plan this month
async function fetchRevenueByPlan(): Promise<{ plan: string; total: number }[]> {
  const { monthStart } = monthAndWeek(todayJakartaYmd());
  // Group by when the payment actually landed - `paid_at` for a member submission
  // (fallback `created_at` for an admin-recorded payment, which has no `paid_at`).
  // See src/lib/paymentTimeline.ts for the same convention.
  const rangeStart = `${monthStart}T00:00:00`;
  const paymentsRes = await fetchAllPagesResult((from, to) => supabase
    .from("payment_history")
    .select("amount, membership_id")
    .eq("status", "completed")
    .or(`paid_at.gte.${rangeStart},and(paid_at.is.null,created_at.gte.${rangeStart})`)
    .order("id").range(from, to));
  const payments = throwIfError(paymentsRes).data;

  if (!payments?.length) return [];

  const mIds = [
    ...new Set(
      (payments as any[]).filter((p) => p.membership_id).map((p) => p.membership_id)
    ),
  ];
  if (!mIds.length) return [];

  const { data: memberships } = throwIfError(
    await supabase
      .from("user_memberships")
      .select("id, plan:membership_plans(name)")
      .in("id", mIds),
  );

  const planMap: Record<string, string> = {};
  ((memberships || []) as any[]).forEach((m) => { planMap[m.id] = m.plan?.name || "Other"; });

  const sums: Record<string, number> = {};
  (payments as any[]).forEach((p) => {
    const name = p.membership_id ? (planMap[p.membership_id] ?? "Other") : "Other";
    sums[name] = (sums[name] ?? 0) + (p.amount ?? 0);
  });

  return Object.entries(sums)
    .map(([plan, total]) => ({ plan, total }))
    .sort((a, b) => b.total - a.total);
}

export const revenueByPlanQuery = {
  queryKey: ["admin", "dashboard", "revenue-by-plan"] as const,
  queryFn: () => guarded(fetchRevenueByPlan),
  staleTime: 60_000,
};
