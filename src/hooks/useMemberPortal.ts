import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { fetchAllPages } from "@/lib/supabasePaging";
import { useAuthContext } from "@/contexts/AuthContext";
import { useMemberContext } from "@/contexts/MemberContext";
import { useCoaches } from "@/hooks/useContent";
import { todayJakartaYmd } from "@/lib/format";
import { getMemberAudience, type ProgramAudience } from "@/lib/agePolicy";
import { beltDivisionForAge, beltDivisionForMemberType } from "@/lib/beltUtils";
import {
  currentMembership,
  getMembershipLifecycleStatus,
  isUpcomingMembership,
  runningMemberships,
  upcomingMemberships,
  type MembershipLifecycleStatus,
} from "@/lib/membershipStatus";
import { fetchSpecialLookup } from "@/services/schedule/publicSchedule";
import {
  deriveAchievements, deriveStats, historyBookings, toPortalBooking, upcomingBookings,
  type BeltPromotion, type Division, type PortalBooking,
} from "@/services/portal/memberTraining";
import { firstNameOf } from "@/components/portal/portalTheme";
import { addDaysYmd, nowJakartaMinutes } from "@/lib/portalFormat";
import { isBeltWaiting } from "@/lib/beltVerification";

/**
 * The member portal's data for whoever the switcher has selected. Every key sits under `["member-dashboard", …]`, so a booking or cancel
 * anywhere - which already invalidates that family - refreshes Home and Progress too.
 */

export interface PortalMember {
  /** Which bookings/memberships column scopes this member. */
  scopeCol: "member_id" | "user_id";
  scopeVal: string;
  /** The same member for belt promotions and memberships: a child by member id, self by account. */
  ownerCol: "member_id" | "user_id";
  ownerVal: string;
  isChild: boolean;
  name: string;
  firstName: string;
  photo: string;
  belt: string | null;
  stripes: number;
  /** The belt is the one they declared and the academy has not verified it yet. */
  beltWaiting: boolean;
  dob: string | null;
  /** `male` / `female`, or null when none is recorded. */
  gender: string | null;
  audience: ProgramAudience;
  division: Division;
  /** Set while a guardian is viewing a child: the guardian's own full name. */
  guardianName: string | null;
}

export function usePortalMember(): PortalMember {
  const { user, profile } = useAuthContext();
  const { activeMember } = useMemberContext();
  const isChild = activeMember?.relation === "child";
  const p = profile as any;

  // A child's belt lives on `members`; an adult's real belt is the one an admin set on `users`.
  const belt = isChild ? activeMember?.belt_rank ?? null : p?.belt_rank ?? activeMember?.belt_rank ?? null;
  const stripes = isChild ? activeMember?.belt_stripes ?? 0 : p?.belt_stripes ?? activeMember?.belt_stripes ?? 0;
  const dob = isChild ? activeMember?.date_of_birth ?? null : p?.date_of_birth ?? activeMember?.date_of_birth ?? null;
  const name = (isChild ? activeMember?.full_name : p?.full_name || activeMember?.full_name) || "Member";

  return {
    scopeCol: activeMember?.id ? "member_id" : "user_id",
    scopeVal: activeMember?.id ?? user?.id ?? "",
    ownerCol: isChild ? "member_id" : "user_id",
    ownerVal: (isChild ? activeMember?.id : user?.id) ?? "",
    isChild,
    name,
    firstName: firstNameOf(name),
    photo: (isChild ? activeMember?.profile_photo_url : p?.profile_photo_url || activeMember?.profile_photo_url) || "",
    belt,
    stripes: stripes ?? 0,
    beltWaiting: isBeltWaiting(isChild ? activeMember : p ?? activeMember),
    dob,
    gender: (isChild ? activeMember?.gender : p?.gender ?? activeMember?.gender) ?? null,
    // A selected child is a minor (< 18), not necessarily in the kids program: a
    // 16–17-year-old trains and bills as an adult, so the birth date decides.
    audience: isChild && !dob ? "kids" : getMemberAudience(dob),
    division: isChild ? beltDivisionForMemberType("child", dob) : beltDivisionForAge(dob),
    guardianName: isChild ? p?.full_name ?? null : null,
  };
}

export const BOOKING_SELECT = `
  id, booking_date, status, checked_in_at, class_id, schedule_id, member_id, is_manual,
  cancel_kind, cancel_reason, cancel_note, cancelled_by,
  class_name_snapshot, class_time_snapshot, coach_name_snapshot,
  classes!bookings_class_id_fkey(name, category, class_type, skill_level, description, image_url),
  schedule:class_schedule!bookings_schedule_id_fkey(
    start_time, end_time, training_format, coach_id, extra_coach_ids, room,
    coach:coaches!class_schedule_coach_id_fkey(full_name)
  )
`;

/**
 * Bookings (with that date's override and special class for the ones ahead). `scope` narrows
 * the query: one member, a whole family, or a single booking id.
 */
export async function fetchPortalBookings(scope: (q: any) => any, today: string) {
  // Untyped: the nested embeds make the generated types recurse past TS's depth limit.
  // A fresh query per page - a Supabase query builder keeps every filter added to it.
  const base = () => (supabase as any)
    .from("bookings")
    .select(BOOKING_SELECT)
    // A booking needs a class or a session - an open special class has no class.
    .or("class_id.not.is.null,schedule_id.not.is.null");
  // Every booking, page by page: the API stops at `max_rows` per request, and
  // a family training for years passes a thousand - the totals, streaks and history count them all.
  const rows: any[] = await fetchAllPages((from, to) =>
    scope(base()).order("booking_date", { ascending: false }).order("id").range(from, to),
  );

  // That date's override (moved / cancelled / new coach) and special class, for bookings ahead.
  const ahead = rows.filter((r) => r.booking_date >= today && r.schedule_id);
  let overrides: any[] = [];
  let specials = new Map<string, any>();
  if (ahead.length) {
    const ids = Array.from(new Set(ahead.map((r) => r.schedule_id)));
    const last = ahead.reduce((m, r) => (r.booking_date > m ? r.booking_date : m), today);
    const [ovRes, sp] = await Promise.all([
      supabase
        .from("schedule_overrides")
        .select("schedule_id, override_date, override_type, is_cancelled, start_time, end_time, training_format, extra_coach_ids, room, coaches:coaches!schedule_overrides_coach_id_fkey(full_name)")
        .in("schedule_id", ids)
        .gte("override_date", today)
        .lte("override_date", last),
      fetchSpecialLookup(today, last).catch(() => new Map()),
    ]);
    overrides = (ovRes.data as any[]) || [];
    specials = sp;
  }
  return { rows, overrides, specials };
}

export type RawPortalBookings = Awaited<ReturnType<typeof fetchPortalBookings>>;

/** Raw rows (+ overrides + specials) → PortalBookings. */
export function mapPortalBookings(raw: RawPortalBookings, today: string, coachMap: Map<string, string>): PortalBooking[] {
  return raw.rows.map((row) => {
    const ov = raw.overrides.find((o) => o.schedule_id === row.schedule_id && o.override_date === row.booking_date) ?? null;
    const sp = raw.specials.get(`${row.schedule_id}|${row.booking_date}`);
    return toPortalBooking(row, today, {
      override: ov,
      special: sp ? { label: sp.label, title: sp.title, posterUrl: sp.posterUrl, description: sp.description } : null,
      coachMap,
    });
  });
}

/** The active coaches' names by id (extra coaches on a slot). */
export function useCoachMap(): Map<string, string> {
  const { data: coaches } = useCoaches();
  return useMemo(() => new Map((coaches ?? []).map((c: any) => [c.id, c.full_name])), [coaches]);
}

/** Bookings, belt promotions and the derived record for the selected member. */
export function useMemberTraining() {
  const { user, loading: authLoading } = useAuthContext();
  const member = usePortalMember();
  const today = todayJakartaYmd();
  const coachMap = useCoachMap();

  const bookingsQuery = useQuery({
    queryKey: ["member-dashboard", "training", member.scopeCol, member.scopeVal, today],
    queryFn: () => fetchPortalBookings((q) => q.eq(member.scopeCol, member.scopeVal), today),
    enabled: !authLoading && !!user && !!member.scopeVal,
    staleTime: 0,
  });

  const promotionsQuery = useQuery({
    queryKey: ["member-dashboard", "belt-promotions", member.ownerCol, member.ownerVal],
    queryFn: async (): Promise<BeltPromotion[]> => {
      const { data, error } = await supabase
        .from("belt_promotions")
        .select("to_belt, to_stripes, from_belt, from_stripes, promotion_date")
        .eq(member.ownerCol, member.ownerVal)
        .order("promotion_date", { ascending: true });
      if (error) throw error;
      return (data as BeltPromotion[]) || [];
    },
    enabled: !authLoading && !!user && !!member.ownerVal,
    staleTime: 0,
  });

  const derived = useMemo(() => {
    const raw = bookingsQuery.data;
    if (!raw) return null;
    const bookings = mapPortalBookings(raw, today, coachMap);
    const stats = deriveStats(bookings, today);
    return {
      bookings,
      upcoming: upcomingBookings(bookings, today, nowJakartaMinutes()),
      history: historyBookings(bookings, today),
      stats,
    };
  }, [bookingsQuery.data, today, coachMap]);

  const achievements = useMemo(
    () =>
      derived
        ? deriveAchievements({
            attendedDates: derived.stats.attendedDates,
            total: derived.stats.total,
            promotions: promotionsQuery.data ?? [],
            belt: member.belt,
            division: member.division,
          })
        : [],
    [derived, promotionsQuery.data, member.belt, member.division],
  );

  return {
    member,
    today,
    isPending: bookingsQuery.isPending,
    refetch: bookingsQuery.refetch,
    /** For `loadFailed()` / `PortalLoadFailed` - bookings and belt promotions. */
    queries: [bookingsQuery, promotionsQuery],
    bookings: derived?.bookings ?? [],
    upcoming: derived?.upcoming ?? [],
    history: derived?.history ?? [],
    stats: derived?.stats ?? null,
    promotions: promotionsQuery.data ?? [],
    /** Both bookings and promotions have loaded (milestones compare complete records only). */
    recordsReady: !!derived && promotionsQuery.isSuccess,
    achievements,
  };
}

// Membership

export interface PortalMembership {
  id: string;
  plan_id: string | null;
  status: string | null;
  start_date: string | null;
  end_date: string | null;
  bookings_remaining: number | null;
  created_at: string;
  plan: {
    name: string;
    plan_type: string | null;
    price: number;
    duration_months: number | null;
    booking_limit: number | null;
    description: string | null;
    /** Class IDs the package can book (empty / null = every class). */
    class_access?: string[] | null;
  } | null;
  lifecycle: MembershipLifecycleStatus;
  /** A package already paid that starts the day after this one ends (renewed early). */
  next?: PortalMembership | null;
  /** Every other package running today. */
  held?: PortalMembership[];
}

/**
 * The membership Home shows: the one in force, else one waiting for verification, else the
 * most recent one (which then reads Expired). `null` = the member never had one.
 */
export function usePortalMembership() {
  const { user, loading: authLoading } = useAuthContext();
  const member = usePortalMember();
  return useQuery({
    queryKey: ["member-dashboard", "membership", member.ownerCol, member.ownerVal],
    enabled: !authLoading && !!user && !!member.ownerVal,
    staleTime: 0,
    queryFn: async (): Promise<PortalMembership | null> => {
      const { data, error } = await supabase
        .from("user_memberships")
        .select("id, plan_id, status, start_date, end_date, bookings_remaining, created_at, plan:membership_plans!user_memberships_plan_id_fkey(name, plan_type, price, duration_months, booking_limit, description, class_access)")
        .eq(member.ownerCol, member.ownerVal)
        .order("created_at", { ascending: false })
        .limit(20);
      if (error) throw error;
      const rows = ((data as any[]) || []).map((m) => ({ ...m, lifecycle: getMembershipLifecycleStatus(m) })) as PortalMembership[];
      // A renewal paid early is its own active row that waits for the running one: it is
      // `next`, never the membership in force.
      const next = upcomingMemberships(rows)[0] ?? null;
      const shown = currentMembership(rows)
        ?? rows.find((m) => m.lifecycle === "pending")
        ?? rows.find((m) => !isUpcomingMembership(m))
        ?? null;
      // Several packages may run at once; the card shows `shown`, the rest are listed beside it.
      const held = runningMemberships(rows).filter((m) => m.id !== shown?.id);
      return shown ? { ...shown, next, held } : next;
    },
  });
}

// Sidebar badge

/**
 * Upcoming bookings for the sidebar's My Bookings badge: the whole family while the guardian
 * is selected, only the child while a child is.
 */
export function useUpcomingBookingCount() {
  const { user } = useAuthContext();
  const { members, activeMember } = useMemberContext();
  const today = todayJakartaYmd();
  const ids = activeMember?.relation === "child" ? [activeMember.id] : members.map((m) => m.id);
  return useQuery({
    queryKey: ["member-dashboard", "nav-count", user?.id, ids.join(","), today],
    enabled: !!user,
    staleTime: 0,
    queryFn: async () => {
      let q = supabase
        .from("bookings")
        .select("id", { count: "exact", head: true })
        .eq("status", "confirmed")
        .gte("booking_date", today);
      q = ids.length ? q.in("member_id", ids) : q.eq("user_id", user!.id);
      const { count, error } = await q;
      if (error) throw error;
      return count ?? 0;
    },
  });
}

/** Days from today to a date (negative = past). */
export function daysUntil(ymd: string | null | undefined, today: string = todayJakartaYmd()): number {
  if (!ymd) return 0;
  const a = new Date(`${today}T12:00:00Z`).getTime();
  const b = new Date(`${ymd.slice(0, 10)}T12:00:00Z`).getTime();
  return Math.round((b - a) / 86_400_000);
}

export { addDaysYmd };
