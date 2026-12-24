import { supabase } from "@/integrations/supabase/client";
import { addDays, formatYmd, parseYmd, todayJakartaYmd } from "@/lib/format";
import { fetchAllPages } from "@/lib/supabasePaging";
import { fetchCoachAccountIds, fetchStaffAccountIds } from "@/lib/staffAccounts";
import { fetchIncompleteRegistrations } from "@/services/registration/incompleteRegistrations";
import { membersListRows, type AskScheduleRows, type WhyCheckTarget, type WhyRuleRow } from "@/components/admin/ask/askWhyCheck";

/** The timetable a Why check picks its session from: loaded when the box opens for a viewer who may open Members. */
export const askScheduleKey = ["admin", "ask-schedule"] as const;

/** Overrides read around today: "kamis lalu" looks back, a booking rarely more than two months ahead. */
const OVERRIDES_BACK = 14;
const OVERRIDES_AHEAD = 62;

/** The live weekly and one-time slots, and the overrides of the dates around today (askWhyCheck.ts). */
export async function fetchAskSchedule(): Promise<AskScheduleRows> {
  const today = parseYmd(todayJakartaYmd());
  const [slots, overrides] = await Promise.all([
    fetchAllPages((from, to) =>
      supabase
        .from("class_schedule")
        .select("id, class_id, day_of_week, specific_date, start_time, end_time, class:classes!class_schedule_class_id_fkey(name)")
        .eq("is_active", true)
        .eq("is_cancelled", false)
        .order("id")
        .range(from, to),
    ),
    fetchAllPages((from, to) =>
      supabase
        .from("schedule_overrides")
        .select("schedule_id, override_date, override_type, is_cancelled, start_time, end_time")
        .gte("override_date", formatYmd(addDays(today, -OVERRIDES_BACK)))
        .lte("override_date", formatYmd(addDays(today, OVERRIDES_AHEAD)))
        .order("id")
        .range(from, to),
    ),
  ]);
  return { slots, overrides } as AskScheduleRows;
}

export const whyCheckKey = (t: WhyCheckTarget) => ["admin", "ask-why-check", t.kind, t.memberId, t.scheduleId ?? null, t.date ?? null] as const;

/**
 * Runs the rules for one member (and one session); throws when it cannot. Booking: a member account's
 * `admin_why_cant_book`, a child member's (booked by a guardian) `admin_why_cant_book_child`. Check-in:
 * `admin_why_cant_check_in`; notifications: `admin_why_no_notifications`; both given the account or the
 * child member. Members List: the page's own reads (`membersListRows()`).
 */
export async function runWhyCheck(t: WhyCheckTarget): Promise<WhyRuleRow[]> {
  const who = { p_user_id: t.child ? null : t.memberId, p_member_id: t.child ? t.memberId : null };
  if (t.kind === "members_list") {
    // As MembersList.tsx reads them: an unreadable sign-up list hides nobody there, and fails nobody here.
    const [staff, coaches, incomplete] = await Promise.all([fetchStaffAccountIds(), fetchCoachAccountIds(), fetchIncompleteRegistrations()]);
    return membersListRows(t, { staff, coaches, incomplete: new Set(incomplete.keys()) });
  }
  const where = { p_schedule_id: t.scheduleId, p_booking_date: t.date };
  const { data, error } =
    t.kind === "notifications"
      ? await supabase.rpc("admin_why_no_notifications", who)
      : t.kind === "check_in"
        ? await supabase.rpc("admin_why_cant_check_in", { ...who, ...where })
        : t.child
          ? await supabase.rpc("admin_why_cant_book_child", { p_member_id: t.memberId, ...where })
          : await supabase.rpc("admin_why_cant_book", { p_user_id: t.memberId, ...where });
  if (error) throw error;
  return (data ?? []) as WhyRuleRow[];
}
