import { supabase } from "@/integrations/supabase/client";
import { fetchNonMemberAccountIds } from "@/lib/staffAccounts";
import { fetchIncompleteRegistrations } from "@/services/registration/incompleteRegistrations";
import { ymdInJakarta } from "@/lib/format";
import { fetchAllPages } from "@/lib/supabasePaging";
import type { MembershipRow, MemberRow, LastPayment } from "./membersReportSelectors";
import type { MemberPaid } from "./memberBreakdown";
import { isFreeTrial } from "@/lib/membershipStatus";

export type MembersData = {
  members: MemberRow[];
  memberships: MembershipRow[];
  planById: Map<string, string>;
  /** `membership_plans.plan_type` - "monthly" | "visit_pass"; a free Visit Pass reads "trial" (isFreeTrial). */
  planTypeById: Map<string, string>;
  lastPaymentByUser: Map<string, LastPayment>;
  /**
   * Every accepted payment summed per beneficiary - a child's invoice counts for the child,
   * not the guardian who paid it. Drives "How members found us".
   */
  paidByMember: Map<string, MemberPaid>;
};

/**
 * The Members report's query: its cache key and freshness, shared by every page and tab that reads
 * the report. Ask's "packages ending" Quick answer counts from the same cache, so its number is the
 * Expiring Soon page's.
 */
export const MEMBERS_REPORT_QUERY = { queryKey: ["admin", "members-report"], staleTime: 60_000 } as const;


/**
 * Shared loader for the Members report. Used by the Members tab and the member
 * full-list pages (Recent New / Expiring Soon / Recently Inactive) under the
 * SAME React Query key (`["admin", "members-report"]`) so the cache is shared.
 *
 * Adults are sourced from `users` (keyed by user id, which the member detail
 * page opens by). Child members (no login) are APPENDED from the
 * `members` table, keyed by member id, with their memberships keyed by member_id
 * and payments by beneficiary_member_id. Staff and coach accounts are excluded. Selector
 * joins use `member.id === membership.user_id`, which holds for both groups
 * because user ids and member ids never collide.
 */
export async function fetchMembersReportData(): Promise<MembersData> {
  // Every list is read page by page: the API returns at most `max_rows` rows per
  // request, and memberships and payments pass a thousand within the first year. A list that
  // cannot be read rejects the whole report.
  const [allUsersRaw, nonMemberIds, allMembershipsRaw, plansRes, paymentsRaw, childMembersRaw, guardiansRaw, incomplete] = await Promise.all([
    fetchAllPages((from, to) =>
      supabase.from("users")
        .select("id, full_name, email, phone, created_at, joined_at, belt_rank, belt_stripes, profile_photo_url, date_of_birth, referral_source, program_interest, residence_area, height_cm, weight_kg")
        .order("id").range(from, to)),
    fetchNonMemberAccountIds(),
    fetchAllPages((from, to) =>
      supabase.from("user_memberships")
        .select("user_id, member_id, status, start_date, end_date, created_at, plan_id, bookings_remaining")
        .order("id").range(from, to)),
    supabase.from("membership_plans").select("id, name, plan_type, price"),
    fetchAllPages((from, to) =>
      supabase
        .from("payment_history")
        .select("user_id, beneficiary_member_id, amount, paid_at")
        // Only money that was actually accepted counts as a member's last payment.
        .in("status", ["completed", "verified"])
        .not("paid_at", "is", null)
        .order("paid_at", { ascending: false, nullsFirst: false })
        .order("id")
        .range(from, to)),
    fetchAllPages((from, to) =>
      supabase.from("members")
        .select("id, full_name, created_at, joined_at, belt_rank, belt_stripes, profile_photo_url, date_of_birth, referral_source, program_interest, residence_area, height_cm, weight_kg")
        .eq("member_type", "child")
        .order("id").range(from, to)),
    // A child has no phone of its own - staff reach the verified guardian (primary first).
    fetchAllPages((from, to) =>
      supabase
        .from("guardian_relationships")
        .select("member_id, guardian_account_id, is_primary")
        .eq("verification_status", "verified")
        .order("id").range(from, to)),
    // A sign-up not finished yet is not a member (new-member counts, "signed up, not booked").
    fetchIncompleteRegistrations(),
  ]);

  const allUsers = allUsersRaw as MemberRow[];
  const allMemberships = allMembershipsRaw as (MembershipRow & { member_id?: string | null })[];
  if (plansRes.error) throw plansRes.error;
  const plans = (plansRes.data || []) as { id: string; name: string; plan_type: string | null; price: number | null }[];
  // guardian_account_id points at auth.users, so the guardian's name and phone come from the
  // `users` rows already loaded above (staff included - a coach can be a parent too).
  const guardians = guardiansRaw as {
    member_id: string; guardian_account_id: string; is_primary: boolean | null;
  }[];
  const userById = new Map(allUsers.map((u) => [u.id, u]));
  const guardianByChild = new Map<string, { name: string | null; phone: string | null }>();
  for (const g of [...guardians].sort((a, b) => Number(!!b.is_primary) - Number(!!a.is_primary))) {
    const account = userById.get(g.guardian_account_id);
    if (!account || guardianByChild.has(g.member_id)) continue;
    guardianByChild.set(g.member_id, { name: account.full_name, phone: account.phone });
  }
  const payments = paymentsRaw as { user_id: string | null; beneficiary_member_id: string | null; amount: number | null; paid_at: string | null }[];
  const childMembers = childMembersRaw as MemberRow[];

  // Adults (account holders, keyed by user id) - staff, coaches and unfinished sign-ups never count
  const adultMembers: MemberRow[] = allUsers
    .filter((u) => !nonMemberIds.has(u.id) && !incomplete.has(u.id))
    .map((u) => ({ ...u, member_type: "adult" }));
  const adultIds = new Set(adultMembers.map((m) => m.id));
  const adultMemberships = allMemberships
    .filter((m) => m.user_id && adultIds.has(m.user_id))
    .map((m) => ({ user_id: m.user_id, status: m.status, start_date: m.start_date, end_date: m.end_date, created_at: m.created_at, plan_id: m.plan_id, bookings_remaining: m.bookings_remaining }));

  // Children (member-only, keyed by member id)
  const childRows: MemberRow[] = childMembers.map((c) => ({
    ...c,
    email: null,
    phone: null,
    member_type: "child",
    guardian_name: guardianByChild.get(c.id)?.name ?? null,
    guardian_phone: guardianByChild.get(c.id)?.phone ?? null,
  }));
  const childIds = new Set(childRows.map((c) => c.id));
  const childMemberships = allMemberships
    .filter((m) => m.member_id && childIds.has(m.member_id))
    .map((m) => ({ user_id: m.member_id as string, status: m.status, start_date: m.start_date, end_date: m.end_date, created_at: m.created_at, plan_id: m.plan_id, bookings_remaining: m.bookings_remaining }));

  const members: MemberRow[] = [...adultMembers, ...childRows];
  const memberships: MembershipRow[] = [...adultMemberships, ...childMemberships];

  const planById = new Map<string, string>();
  const planTypeById = new Map<string, string>();
  for (const plan of plans) {
    planById.set(plan.id, plan.name);
    // "trial" = a free Visit Pass (isFreeTrial); the other kinds keep their plan_type.
    if (plan.plan_type) planTypeById.set(plan.id, isFreeTrial(plan) ? "trial" : plan.plan_type);
  }

  // Payments arrive newest-first → the first row seen per member is their latest.
  // Adults key on user_id; children on beneficiary_member_id.
  const lastPaymentByUser = new Map<string, LastPayment>();
  for (const pay of payments) {
    let key: string | null = null;
    if (pay.user_id && adultIds.has(pay.user_id)) key = pay.user_id;
    else if (pay.beneficiary_member_id && childIds.has(pay.beneficiary_member_id)) key = pay.beneficiary_member_id;
    if (!key || lastPaymentByUser.has(key)) continue;
    lastPaymentByUser.set(key, { amount: pay.amount, paidAt: ymdInJakarta(pay.paid_at) || null });
  }

  const paidByMember = new Map<string, MemberPaid>();
  for (const pay of payments) {
    const key = pay.beneficiary_member_id && childIds.has(pay.beneficiary_member_id)
      ? pay.beneficiary_member_id
      : pay.user_id && adultIds.has(pay.user_id) ? pay.user_id : null;
    if (!key) continue;
    const acc = paidByMember.get(key) ?? { payments: 0, total: 0 };
    acc.payments += 1;
    acc.total += Number(pay.amount) || 0;
    paidByMember.set(key, acc);
  }

  return { members, memberships, planById, planTypeById, lastPaymentByUser, paidByMember };
}

/**
 * Each member's most recent check-in (attended / checked-in booking) since `sinceYmd`, keyed the
 * same way as the report: adults by user id, children by member id.
 */
export async function fetchLastCheckIns(sinceYmd: string): Promise<Map<string, string>> {
  const last = new Map<string, string>();
  // Newest first, so the first row seen per member is their latest check-in.
  const rows = await fetchAllPages<{ user_id: string | null; member_id: string | null; booking_date: string }>((from, to) =>
    supabase
      .from("bookings")
      .select("user_id, member_id, booking_date")
      .gte("booking_date", sinceYmd)
      .in("status", ["attended", "checked_in"])
      .order("booking_date", { ascending: false })
      .order("id")
      .range(from, to),
  );
  for (const b of rows) {
    const key = b.user_id || b.member_id;
    if (key && !last.has(key)) last.set(key, b.booking_date);
  }
  return last;
}

/**
 * Everyone with a booking (any status but cancelled) on or after `sinceYmd`, future bookings
 * included - keyed like the report. Drives "Not booked yet" on Reports → Overview.
 */
export async function fetchBookedMemberIds(sinceYmd: string): Promise<Set<string>> {
  const ids = new Set<string>();
  const rows = await fetchAllPages<{ user_id: string | null; member_id: string | null }>((from, to) =>
    supabase
      .from("bookings")
      .select("user_id, member_id")
      .gte("booking_date", sinceYmd)
      .neq("status", "cancelled")
      .order("id", { ascending: true })
      .range(from, to),
  );
  for (const b of rows) {
    const key = b.user_id || b.member_id;
    if (key) ids.add(key);
  }
  return ids;
}

/** Every member's bookings (any status but cancelled), all time: which class and how often. */
export interface ClassBookings {
  /** Members with at least one booking - an open special session (no class) counts too. */
  booked: Set<string>;
  /** member key → class id → bookings. */
  byClass: Map<string, Map<string, number>>;
}

/**
 * All non-cancelled bookings, keyed like the report (adults by user id, children by member id),
 * read page by page so a large history is not cut at the API's row limit. Drives
 * "Signed up for vs trains in" on the Members tab.
 */
export async function fetchClassBookings(): Promise<ClassBookings> {
  const rows = await fetchAllPages<{ user_id: string | null; member_id: string | null; class_id: string | null }>((from, to) =>
    supabase
      .from("bookings")
      .select("user_id, member_id, class_id")
      .neq("status", "cancelled")
      .order("id", { ascending: true })
      .range(from, to),
  );
  const booked = new Set<string>();
  const byClass = new Map<string, Map<string, number>>();
  for (const b of rows) {
    const key = b.user_id || b.member_id;
    if (!key) continue;
    booked.add(key);
    if (!b.class_id) continue;
    const counts = byClass.get(key) ?? new Map<string, number>();
    counts.set(b.class_id, (counts.get(b.class_id) ?? 0) + 1);
    byClass.set(key, counts);
  }
  return { booked, byClass };
}

/** Check-ins (attended / checked-in bookings) per member between two dates, keyed like the report. */
export async function fetchAttendanceCounts(from: string, to: string): Promise<Map<string, number>> {
  const counts = new Map<string, number>();
  const bookings = await fetchAllPages<{ user_id: string | null; member_id: string | null }>((first, last) =>
    supabase
      .from("bookings")
      .select("user_id, member_id")
      .gte("booking_date", from)
      .lte("booking_date", to)
      .in("status", ["attended", "checked_in"])
      .order("id")
      .range(first, last),
  );
  for (const booking of bookings) {
    // Adults are keyed by user_id (= their member row id); children (no login)
    // are keyed by member_id. Both equal MemberRow.id in the report.
    const key = booking.user_id || booking.member_id;
    if (!key) continue;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return counts;
}
