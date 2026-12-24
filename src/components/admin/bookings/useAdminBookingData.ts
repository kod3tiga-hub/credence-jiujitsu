import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useClassCapacityLimits } from "@/hooks/useClassCapacityLimits";
import type { PackageRow } from "@/lib/classAccess";
import { effectiveCapacity } from "@/lib/classCapacity";
import { classJoinRuleOf, specialAgeRule } from "@/lib/classEligibility";
import { parseYmd } from "@/lib/format";
import { displayMembership, runningMemberships } from "@/lib/membershipStatus";
import { getScheduleClassColor, resolveScheduleClassType, classTypeForCategory, type TrainingFormat } from "@/lib/scheduleClassColors";
import { fetchCoachAccountIds, fetchStaffAccountIds } from "@/lib/staffAccounts";
import { fetchAllPages, fetchByIdChunks } from "@/lib/supabasePaging";
import { specialDisplayLabel, SPECIAL_CLASS_LABEL } from "@/lib/specialClasses";
import { bookedKey, type BookingPerson, type BookingSlot } from "@/components/admin/bookings/adminBookingModel";

/**
 * The Book Members dialog's server data. Refetched on every open (`staleTime: 0`): who is already
 * booked and how full a class is must be current before the admin picks.
 */

/** A slot as the dialog lists it: the model's slot plus what only the row draws. */
export interface DialogSlot extends BookingSlot {
  /** The schedule's colour for this slot (Tailwind `bg-*`), as the timetable draws it. */
  colorClass: string;
}

type PackageWithName = PackageRow & { plan: (PackageRow["plan"] & { name?: string | null }) | null };

/** "Adults Monthly + Open Mat Pass" - every package running today (a person may hold several), else the one that decides the status. */
const packageLabel = (packages: PackageWithName[], today: string): string | null => {
  const running = runningMemberships(packages as never[], today) as PackageWithName[];
  if (running.length > 0) return running.map((p) => p.plan?.name).filter(Boolean).join(" + ") || null;
  const shown = displayMembership(packages as never[], today) as PackageWithName | null;
  return shown?.plan?.name ?? null;
};

export interface PersonView extends BookingPerson {
  /** The grey line under the name: the package, or "Child · Guardian: <name>". */
  line: string;
}

/**
 * Everyone the dialog can book: member accounts and child members (no own login). Staff are
 * left out (`fetchStaffAccountIds`), and so are coaches who are no longer active; an active coach
 * is bookable without a package and marked with `CoachChip`. An account that is not a
 * member is never listed as one.
 */
export async function fetchBookingPeople(today: string): Promise<PersonView[]> {
  const [users, children, packages, links, staffIds, coachIds, activeCoachesRes] = await Promise.all([
    fetchAllPages<{ id: string; full_name: string | null; email: string | null; phone: string | null; date_of_birth: string | null; gender: string | null }>(
      (from, to) => supabase.from("users").select("id, full_name, email, phone, date_of_birth, gender").order("full_name").order("id").range(from, to),
    ),
    fetchAllPages<{ id: string; full_name: string | null; date_of_birth: string | null; gender: string | null }>(
      // A child member has no login: the database's own test (`members.account_id IS NULL`).
      // An inactive child is never offered, not even when searched.
      (from, to) => supabase.from("members").select("id, full_name, date_of_birth, gender").is("account_id", null).eq("is_active", true).order("full_name").order("id").range(from, to),
    ),
    fetchAllPages<PackageWithName & { user_id: string | null; member_id: string | null }>(
      (from, to) => supabase
        .from("user_memberships")
        .select("user_id, member_id, status, start_date, end_date, bookings_remaining, plan:membership_plans(name, plan_type, target_audience, class_access)")
        .eq("status", "active")
        .order("id").range(from, to) as never,
    ),
    fetchAllPages<{ member_id: string; guardian_account_id: string; verification_status: string | null }>(
      (from, to) => supabase.from("guardian_relationships").select("member_id, guardian_account_id, verification_status").order("id").range(from, to),
    ),
    fetchStaffAccountIds(),
    fetchCoachAccountIds(),
    supabase.from("coaches").select("user_id").eq("is_active", true).not("user_id", "is", null),
  ]);
  if (activeCoachesRes.error) throw activeCoachesRes.error;
  // Not fetchNonMemberAccountIds: that drops every coach account, and an active coach is
  // bookable here - only staff and deactivated coaches are left out.
  const activeCoachIds = new Set((activeCoachesRes.data ?? []).map((c) => c.user_id as string));

  const byUser = new Map<string, PackageWithName[]>();
  const byMember = new Map<string, PackageWithName[]>();
  packages.forEach((p) => {
    if (p.user_id) byUser.set(p.user_id, [...(byUser.get(p.user_id) ?? []), p]);
    else if (p.member_id) byMember.set(p.member_id, [...(byMember.get(p.member_id) ?? []), p]);
  });
  const nameById = new Map(users.map((u) => [u.id, u.full_name || u.email || "Unknown"]));
  const linksByChild = new Map<string, typeof links>();
  links.forEach((l) => linksByChild.set(l.member_id, [...(linksByChild.get(l.member_id) ?? []), l]));

  const accounts: PersonView[] = users
    .filter((u) => !staffIds.has(u.id) && (!coachIds.has(u.id) || activeCoachIds.has(u.id)))
    .map((u) => {
      const own = byUser.get(u.id) ?? [];
      const isActiveCoach = activeCoachIds.has(u.id);
      return {
        key: `u:${u.id}`, kind: "account", id: u.id,
        name: u.full_name || u.email || "Unnamed",
        dateOfBirth: u.date_of_birth, gender: u.gender, isActiveCoach,
        packages: own, links: [], guardianName: null,
        search: `${u.email ?? ""} ${u.phone ?? ""}`.toLowerCase(),
        line: isActiveCoach ? "Coach · trains without a package" : packageLabel(own, today) ?? "No package",
      };
    });

  const kids: PersonView[] = children.map((c) => {
    const childLinks = linksByChild.get(c.id) ?? [];
    // Name the verified guardian first, as Members List does.
    const shown = childLinks.find((l) => l.verification_status === "verified") ?? childLinks.find((l) => l.verification_status !== "rejected") ?? childLinks[0];
    const guardianName = shown ? nameById.get(shown.guardian_account_id) ?? "Unknown" : null;
    return {
      key: `m:${c.id}`, kind: "child", id: c.id,
      name: c.full_name || "Unnamed",
      dateOfBirth: c.date_of_birth, gender: c.gender, isActiveCoach: false,
      packages: byMember.get(c.id) ?? [], links: childLinks, guardianName, search: "",
      line: guardianName ? `Child · Guardian: ${guardianName}` : "Child · no guardian linked",
    };
  });

  return [...accounts, ...kids].sort((a, b) => a.name.localeCompare(b.name));
}

interface ScheduleRow {
  id: string;
  class_id: string | null;
  start_time: string | null;
  end_time: string | null;
  specific_date: string | null;
  training_format: string | null;
  classes: { name: string | null; category: string | null; max_capacity: number | null; capacity: number | null; min_age: number | null; max_age: number | null; gender_rule: string | null } | null;
  coach: { full_name: string | null } | null;
}

/**
 * Every class running on `date`: weekly slots for that weekday (Sunday = 0) and one-time slots
 * for that date only - never a one-time slot every week - minus a session cancelled for the
 * date. A date's modified override changes the time and coach shown; a special class shows its
 * own title and guest coach. Also: who already holds a booking in each slot on that date.
 */
export async function fetchBookingClasses(date: string, limitsOn: boolean): Promise<{ slots: DialogSlot[]; bookedKeys: Set<string> }> {
  const dow = parseYmd(date).getDay();
  const select = `
    id, class_id, start_time, end_time, specific_date, training_format,
    classes!class_schedule_class_id_fkey(name, category, max_capacity, capacity, min_age, max_age, gender_rule),
    coach:coaches!class_schedule_coach_id_fkey(full_name)
  `;
  const { data: scheduleData, error: scheduleError } = await supabase
    .from("class_schedule")
    .select(select)
    .or(`and(day_of_week.eq.${dow},specific_date.is.null),specific_date.eq.${date}`)
    .eq("is_cancelled", false)
    .order("start_time");
  if (scheduleError) throw scheduleError;
  const rows = (scheduleData ?? []) as unknown as ScheduleRow[];
  const ids = rows.map((r) => r.id);
  if (ids.length === 0) return { slots: [], bookedKeys: new Set() };

  const [overridesRes, specialsRes, bookings] = await Promise.all([
    supabase
      .from("schedule_overrides")
      .select("schedule_id, is_cancelled, override_type, start_time, end_time, coach:coaches!schedule_overrides_coach_id_fkey(full_name)")
      .in("schedule_id", ids)
      .eq("override_date", date),
    supabase.from("special_classes").select("schedule_id, label, title, coach_display, age_group").in("schedule_id", ids).eq("session_date", date),
    fetchByIdChunks<{ schedule_id: string; user_id: string | null; member_id: string | null }>(ids, (chunk) =>
      supabase.from("bookings").select("schedule_id, user_id, member_id").in("schedule_id", chunk).eq("booking_date", date).neq("status", "cancelled").order("id"),
    ),
  ]);
  if (overridesRes.error) throw overridesRes.error;
  if (specialsRes.error) throw specialsRes.error;

  const cancelled = new Set<string>();
  const modified = new Map<string, { start_time: string | null; end_time: string | null; coach: { full_name: string | null } | null }>();
  (overridesRes.data ?? []).forEach((o) => {
    if (!o.schedule_id) return;
    if (o.is_cancelled || o.override_type === "cancelled") cancelled.add(o.schedule_id);
    else if (o.override_type === "modified") modified.set(o.schedule_id, o as never);
  });
  const specials = new Map((specialsRes.data ?? []).map((s) => [s.schedule_id as string, s]));

  const counts = new Map<string, number>();
  const bookedKeys = new Set<string>();
  bookings.forEach((b) => {
    counts.set(b.schedule_id, (counts.get(b.schedule_id) ?? 0) + 1);
    // An account's booking carries its member row too; the account key is what the list uses.
    const personKey = b.user_id ? `u:${b.user_id}` : b.member_id ? `m:${b.member_id}` : null;
    if (personKey) bookedKeys.add(bookedKey(b.schedule_id, date, personKey));
  });

  const slots = rows
    .filter((r) => !cancelled.has(r.id))
    .map((r): DialogSlot => {
      const mod = modified.get(r.id);
      const special = specials.get(r.id);
      const category = r.classes?.category ?? null;
      const colorKey = special || !r.class_id
        ? "special"
        : resolveScheduleClassType({ class_type: classTypeForCategory(category), category, training_format: r.training_format as TrainingFormat });
      const cap = effectiveCapacity(r.classes?.max_capacity ?? r.classes?.capacity ?? null, limitsOn);
      return {
        scheduleId: r.id,
        classId: r.class_id,
        className: special ? special.title?.trim() || specialDisplayLabel(special) : r.classes?.name || SPECIAL_CLASS_LABEL,
        classCategory: category,
        classRule: r.class_id ? classJoinRuleOf(r.classes) : null,
        specialRule: special ? specialAgeRule(special.title, special.age_group) : null,
        startTime: (mod?.start_time ?? r.start_time ?? "").slice(0, 5),
        endTime: (mod?.end_time ?? r.end_time ?? "").slice(0, 5),
        coachName: special?.coach_display?.trim() || mod?.coach?.full_name || r.coach?.full_name || "Coach TBA",
        capacity: cap > 0 ? cap : null,
        bookedCount: counts.get(r.id) ?? 0,
        oneTime: !!r.specific_date,
        colorClass: getScheduleClassColor(colorKey).dotClass,
      };
    })
    .sort((a, b) => a.startTime.localeCompare(b.startTime));

  return { slots, bookedKeys };
}

const NO_PEOPLE: PersonView[] = [];
const NO_SLOTS: DialogSlot[] = [];
const NO_KEYS = new Set<string>();

export function useAdminBookingData({ open, date, today }: { open: boolean; date: string; today: string }) {
  const limitsOn = useClassCapacityLimits();
  const people = useQuery({
    queryKey: ["admin", "book-members", "people", today],
    queryFn: () => fetchBookingPeople(today),
    enabled: open,
    staleTime: 0,
  });
  const classes = useQuery({
    queryKey: ["admin", "book-members", "classes", date, limitsOn],
    queryFn: () => fetchBookingClasses(date, limitsOn),
    enabled: open,
    staleTime: 0,
  });
  return {
    people: people.data ?? NO_PEOPLE,
    slots: classes.data?.slots ?? NO_SLOTS,
    bookedKeys: classes.data?.bookedKeys ?? NO_KEYS,
    peopleQuery: people,
    classesQuery: classes,
  };
}
