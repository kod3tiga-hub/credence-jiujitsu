import { supabase } from "@/integrations/supabase/client";
import { parseYmd } from "@/lib/format";
import { lastCancelWasLate } from "@/lib/bookingStatus";
import { resolveScheduleClassType } from "@/lib/scheduleClassColors";
import { OPEN_SESSION_CLASS, specialDisplayLabel } from "@/lib/specialClasses";
import { fetchAllPagesResult, fetchByIdChunks } from "@/lib/supabasePaging";
import { effectiveCapacity } from "@/lib/classCapacity";
import { BookingRow, ScheduledOccurrence, BookingData, ClassGroup, jakartaClock, toStatus, inferTypeGroup, resolveColor, inferDefaultClassColors, classGroupTiming, bookingMatchesStatus, type StatusFilter, attendanceWindow, buildAttendance30d, buildCoachName, enumerateDates, buildSnapshotMaps, bookingRowClassTime, bookingRowClassName, type SnapshotSource, type SessionSpecial, withChildBooker } from "./bookingsListHelpers";
import { childBookingMemberIds, fetchChildBookers } from "@/services/bookings/childBookers";
import { isVisitPass } from "@/lib/membershipStatus";

/** The Bookings page's cache key for one date range; Ask counts today from the same entry. */
export const bookingsQueryKey = (range: { from: string; to: string }) => ["admin", "bookings", range.from, range.to] as const;

/**
 * Admin → Bookings: every booking in `range` with its member, class and snapshots, and every
 * session scheduled in it (weekly slots, one-time slots, overrides, special classes, and sessions
  * rebuilt from coach check-ins whose slot was deleted). Kept here so Ask's Quick answers count
  * from the page's own records.
 */
export async function fetchBookingsData(range: { from: string; to: string }): Promise<BookingData> {
  const isUnbounded = range.from === "2000-01-01";
  const datesInRange = isUnbounded ? [] : enumerateDates(range.from, range.to);
  const daySet = isUnbounded ? [0, 1, 2, 3, 4, 5, 6] : Array.from(new Set(datesInRange.map((date) => parseYmd(date).getDay())));

  const [bookingsRes, recurringRes, specificRes, specialsRes, overridesRes, orphanAttendanceRes] = await Promise.all([
    // Paged: a long period (a dashboard card's This Year) holds more than the API's 1 000 rows a request.
    fetchAllPagesResult((from, to) => supabase
      .from("bookings")
      .select(`
        id,
        user_id,
        member_id,
        class_id,
        schedule_id,
        booking_date,
        status,
        is_manual,
        booked_by,
        created_at,
        checked_in_at,
        coach_name_snapshot,
        class_name_snapshot,
        class_time_snapshot,
        training_format_snapshot,
        late_cancel,
        notes,
        users!bookings_user_id_fkey(full_name, email, phone, belt_rank, belt_stripes),
        classes!bookings_class_id_fkey(name, day, time_slot, class_type, category, max_capacity, card_dot_color, card_border_color, instructor_name),
        schedule:class_schedule!bookings_schedule_id_fkey(start_time, end_time, training_format, extra_coach_ids, coach:coaches!class_schedule_coach_id_fkey(full_name))
      `)
      // Bookings of a deleted class are history too (class_id is SET NULL; the
      // snapshots describe them), so they are shown on a fallback card.
      .gte("booking_date", range.from)
      .lte("booking_date", range.to)
      .order("created_at", { ascending: false })
      .order("id")
      .range(from, to)),
    supabase
      .from("class_schedule")
      .select(`
        id,
        class_id,
        day_of_week,
        start_time,
        end_time,
        specific_date,
        is_cancelled,
        training_format,
        classes!class_schedule_class_id_fkey(name, day, time_slot, class_type, category, max_capacity, card_dot_color, card_border_color, instructor_name),
        extra_coach_ids,
        coach:coaches!class_schedule_coach_id_fkey(full_name)
      `)
      .eq("is_cancelled", false)
      .is("specific_date", null)
      .in("day_of_week", daySet),
    supabase
      .from("class_schedule")
      .select(`
        id,
        class_id,
        day_of_week,
        start_time,
        end_time,
        specific_date,
        is_cancelled,
        training_format,
        classes!class_schedule_class_id_fkey(name, day, time_slot, class_type, category, max_capacity, card_dot_color, card_border_color, instructor_name),
        extra_coach_ids,
        coach:coaches!class_schedule_coach_id_fkey(full_name)
      `)
      .eq("is_cancelled", false)
      .gte("specific_date", range.from)
      .lte("specific_date", range.to),
    supabase
      .from("special_classes")
      .select("schedule_id, session_date, label, title, coach_display")
      .gte("session_date", range.from)
      .lte("session_date", range.to),
    supabase
      .from("schedule_overrides")
      .select("id, schedule_id, class_id, coach_id, extra_coach_ids, override_date, override_type, is_cancelled, start_time, end_time, training_format, coach:coaches!schedule_overrides_coach_id_fkey(full_name), class:classes!schedule_overrides_class_id_fkey(name, class_type, category, max_capacity, card_dot_color, card_border_color)")
      .gte("override_date", range.from)
      .lte("override_date", range.to),
    // Coach check-ins whose slot (or class) was deleted - the session is rebuilt from them.
    supabase
      .from("coach_session_attendance")
      .select("id, class_id, class_name_snapshot, session_date, scheduled_start_at, scheduled_end_at, coach:coaches!coach_session_attendance_coach_id_fkey(full_name), class:classes!coach_session_attendance_class_id_fkey(class_type, category, max_capacity, card_dot_color, card_border_color)")
      .is("schedule_id", null)
      .gte("session_date", range.from)
      .lte("session_date", range.to),
  ]);

  if (bookingsRes.error) throw bookingsRes.error;
  if (recurringRes.error) throw recurringRes.error;
  if (specificRes.error) throw specificRes.error;

  // A special class with a guest coach is who actually taught that session:
  // "${session_date}__${schedule_id}" → the guest coach's name.
  const specialCoaches: Record<string, string> = {};
  // An open special class has no class, so its title names the card.
  const specialTitles: Record<string, string> = {};
  // The label tag and title the card shows ("Class Takeover", "Seminar"); the kind follows the slot.
  const specialRows: Record<string, Omit<SessionSpecial, "kind">> = {};
  ((specialsRes.data as any[]) || []).forEach((row: any) => {
    const key = `${row.session_date}__${row.schedule_id}`;
    if (row.coach_display) specialCoaches[key] = row.coach_display;
    if (row.title) specialTitles[key] = row.title;
    specialRows[key] = {
      label: specialDisplayLabel(row),
      title: (row.title || "").trim(),
      guest_coach: row.coach_display?.trim() || null,
    };
  });
  const specialOf = (key: string, kind: SessionSpecial["kind"]): SessionSpecial | null =>
    specialRows[key] ? { ...specialRows[key], kind } : null;

  // Collect all extra_coach_ids across all fetched schedules for batch resolution
  const allExtraIds = new Set<string>();
  ((bookingsRes.data || []) as any[]).forEach(r => (r.schedule?.extra_coach_ids || []).forEach((id: string) => allExtraIds.add(id)));
  ((recurringRes.data || []) as any[]).forEach(r => (r.extra_coach_ids || []).forEach((id: string) => allExtraIds.add(id)));
  ((specificRes.data || []) as any[]).forEach(r => (r.extra_coach_ids || []).forEach((id: string) => allExtraIds.add(id)));
  ((overridesRes.data || []) as any[]).forEach(r => (r.extra_coach_ids || []).forEach((id: string) => allExtraIds.add(id)));

  const coachNameMap: Record<string, string> = {};
  if (allExtraIds.size > 0) {
    const { data: extraCoaches } = await supabase
      .from("coaches")
      .select("id, full_name")
      .in("id", Array.from(allExtraIds));
    ((extraCoaches || []) as any[]).forEach(c => { coachNameMap[c.id] = c.full_name; });
  }

  // Batch-resolve booked_by UUIDs → staff names via public.users
  const bookedByIds = [
    ...new Set(
      ((bookingsRes.data || []) as any[])
        .map((r) => r.booked_by as string | null)
        .filter((id): id is string => !!id)
    ),
  ];
  const staffNameMap: Record<string, string> = {};
  if (bookedByIds.length > 0) {
    const { data: staffUsers } = await supabase
      .from("users")
      .select("id, full_name")
      .in("id", bookedByIds);
    ((staffUsers || []) as any[]).forEach((u) => { staffNameMap[u.id] = u.full_name ?? "Admin"; });
  }

  const _now = new Date();
  const today = `${_now.getFullYear()}-${String(_now.getMonth() + 1).padStart(2, "0")}-${String(_now.getDate()).padStart(2, "0")}`;

  // "${booking_date}__${schedule_id}" → first coach / time snapshot, which freezes the
  // coach and time on past By Class card headers.
  const { coach: snapshotCoachMap, time: snapshotTimeMap } = buildSnapshotMaps(
    (bookingsRes.data || []) as SnapshotSource[],
  );

  // override map: "${override_date}__${schedule_id}" → override row
  const overrideMap: Record<string, any> = {};
  ((overridesRes.data || []) as any[]).forEach((ov) => {
    if (!ov.schedule_id || !ov.override_date) return;
    overrideMap[`${ov.override_date}__${ov.schedule_id}`] = ov;
  });

  // A child's booking has no login behind it (member_id only): its name and guardian come from
  // members + guardian_relationships, never "Unknown".
  const childBookers = await fetchChildBookers(
    childBookingMemberIds((bookingsRes.data || []) as { user_id: string | null; member_id: string | null }[]),
  );

  const bookingRows: BookingRow[] = ((bookingsRes.data || []) as any[]).map((row) => {
    const isPast = row.booking_date < today;
    // For future rows, check if a specific-week override applies to this date + schedule.
    const rowOverride = !isPast ? overrideMap[`${row.booking_date}__${row.schedule_id}`] : null;
    const overrideActive = rowOverride && !rowOverride.is_cancelled && rowOverride.override_type !== "cancelled";

    const classTime = bookingRowClassTime({
      isPast,
      class_time_snapshot: row.class_time_snapshot,
      time_slot: row.classes?.time_slot,
      schedule_start: row.schedule?.start_time,
      schedule_end: row.schedule?.end_time,
      activeOverride: overrideActive ? rowOverride : null,
    });

    const coachName = isPast
      ? (row.coach_name_snapshot ?? buildCoachName(row.schedule?.coach?.full_name, row.schedule?.extra_coach_ids || [], coachNameMap, row.classes?.instructor_name))
      : overrideActive
        ? (buildCoachName(rowOverride.coach?.full_name || null, rowOverride.extra_coach_ids || [], coachNameMap, null) || "")
        : (buildCoachName(row.schedule?.coach?.full_name, row.schedule?.extra_coach_ids || [], coachNameMap, row.classes?.instructor_name) ?? row.coach_name_snapshot ?? "");

    return withChildBooker({
      id: row.id,
      user_id: row.user_id,
      member_id: row.member_id ?? null,
      class_id: row.class_id,
      schedule_id: row.schedule_id,
      booking_date: row.booking_date,
      status: row.status || "confirmed",
      is_manual: row.is_manual ?? false,
      created_at: row.created_at,
      checked_in_at: row.checked_in_at,
      user_name: row.users?.full_name || "Unknown",
      user_email: row.users?.email || "",
      user_phone: row.users?.phone || "",
      user_belt_rank: row.users?.belt_rank || null,
      user_belt_stripes: row.users?.belt_stripes ?? null,
      // Past → frozen snapshot; future → live JOIN (override wins over template).
      class_name: bookingRowClassName({
        isPast,
        class_name_snapshot: row.class_name_snapshot,
        live_name: row.classes?.name,
      }),
      class_day: row.classes?.day || "",
      class_time: classTime,
      class_type: resolveScheduleClassType({
        class_type: row.classes?.class_type || "",
        category: row.classes?.category,
        // Past → frozen snapshot; future → live template (override wins at insert time via snapshot).
        training_format: isPast
          ? (row.training_format_snapshot ?? row.schedule?.training_format ?? null)
          : (row.schedule?.training_format ?? row.training_format_snapshot ?? null),
      }),
      class_capacity: row.classes?.max_capacity ?? null,
      class_dot_color: row.classes?.card_dot_color || null,
      class_border_color: row.classes?.card_border_color || null,
      coach_name: coachName,
      booked_by_name: row.booked_by ? (staffNameMap[row.booked_by] ?? null) : null,
      is_coach: false,
      expiry_warning: false,
      sessions_remaining: null,
      late_cancel: lastCancelWasLate(row),
      notes: row.notes ?? null,
    }, childBookers);
  });

  const occurrences = new Map<string, ScheduledOccurrence>();

  const recurringRows = (recurringRes.data || []) as any[];
  recurringRows.forEach((row) => {
    const day = Number(row.day_of_week);
    const matchingDates = datesInRange.filter((date) => parseYmd(date).getDay() === day);
    matchingDates.forEach((date) => {
      const key = `${date}__${row.id}`;
      if (occurrences.has(key)) return;

      // schedule_overrides: cancelled override removes the occurrence; modified override replaces coach/time.
      const override = overrideMap[key];
      if (override && (override.is_cancelled || override.override_type === "cancelled")) return;

      // Same precedence as the booking rows and resolveSpecialSession():
      // past → booking snapshot, then that date's override, then the template;
      // future → a special class's guest coach, then the override, then the template.
      const isPastOccurrence = date < today;
      const pastCoach = (isPastOccurrence && snapshotCoachMap[key]) || undefined;
      const overrideCoach = override
        ? buildCoachName(override.coach?.full_name || null, override.extra_coach_ids || [], coachNameMap, null) || ""
        : undefined;
      const coachName =
        pastCoach
        ?? (isPastOccurrence ? undefined : specialCoaches[key])
        ?? overrideCoach
        ?? buildCoachName(row.coach?.full_name, row.extra_coach_ids || [], coachNameMap, row.classes?.instructor_name);

      const liveTime = row.start_time && row.end_time ? `${row.start_time.slice(0, 5)} - ${row.end_time.slice(0, 5)}` : "";
      const overrideTime = override?.start_time && override?.end_time
        ? `${override.start_time.slice(0, 5)} - ${override.end_time.slice(0, 5)}`
        : null;
      const classTime = (isPastOccurrence ? snapshotTimeMap[key] : null)
        || overrideTime
        || liveTime
        || row.classes?.time_slot || "";

      occurrences.set(key, {
        key,
        schedule_id: row.id,
        class_id: override?.class_id ?? row.class_id,
        occurrence_date: date,
        class_name: row.classes?.name || "Unknown",
        class_day: row.classes?.day || "",
        class_time: classTime,
        class_type: resolveScheduleClassType({
          class_type: row.classes?.class_type || "",
          category: row.classes?.category,
          training_format: override?.training_format ?? row.training_format ?? null,
        }),
        class_capacity: row.classes?.max_capacity ?? null,
        class_dot_color: row.classes?.card_dot_color || null,
        class_border_color: row.classes?.card_border_color || null,
        coach_name: coachName,
        // A Class Takeover of this weekly slot on this date.
        special: specialOf(key, "takeover"),
      });
    });
  });

  const specificRows = (specificRes.data || []) as any[];
  specificRows.forEach((row) => {
    if (!row.specific_date) return;
    const key = `${row.specific_date}__${row.id}`;
    if (occurrences.has(key)) return;
    // A cancelling override switches a one-time class off for its date, as for a weekly one.
    const oneTimeOverride = overrideMap[key];
    if (oneTimeOverride && (oneTimeOverride.is_cancelled || oneTimeOverride.override_type === "cancelled")) return;
    const liveTime = row.start_time && row.end_time ? `${row.start_time.slice(0, 5)} - ${row.end_time.slice(0, 5)}` : "";
    const isPastOccurrence = row.specific_date < today;
    const classTime = (isPastOccurrence ? snapshotTimeMap[key] : null) || liveTime || row.classes?.time_slot || "";
    const coachName = isPastOccurrence && snapshotCoachMap[key]
      ? snapshotCoachMap[key]
      : (specialCoaches[key] ?? buildCoachName(row.coach?.full_name, row.extra_coach_ids || [], coachNameMap, row.classes?.instructor_name));
    occurrences.set(key, {
      key,
      schedule_id: row.id,
      class_id: row.class_id,
      occurrence_date: row.specific_date,
      class_name: row.classes?.name || specialTitles[key] || (row.class_id ? "Unknown" : OPEN_SESSION_CLASS.name),
      class_day: row.classes?.day || "",
      class_time: classTime,
      class_type: resolveScheduleClassType({
        class_type: row.classes?.class_type || "",
        category: row.classes?.category,
        training_format: row.training_format ?? null,
      }),
      class_capacity: row.classes?.max_capacity ?? null,
      class_dot_color: row.classes?.card_dot_color || null,
      class_border_color: row.classes?.card_border_color || null,
      coach_name: coachName,
      one_time: true,
      // A special class on a session of its own (seminar, open session).
      special: specialOf(key, "session"),
    });
  });

  // "Added" overrides - one-off classes with no recurring template backing.
  // Keyed as `${date}__class__${class_id}` to match the booking fallback key
  // (schedule_id = null bookings) so any future bookings for this class+date join the same card.
  ((overridesRes.data || []) as any[])
    .filter((ov) => (ov.override_type === "added" || !ov.schedule_id) && !ov.is_cancelled)
    .forEach((ov) => {
      if (!ov.override_date) return;
      const key = `${ov.override_date}__class__${ov.class_id}`;
      if (occurrences.has(key)) return;

      const coachName = buildCoachName(
        ov.coach?.full_name || null,
        ov.extra_coach_ids || [],
        coachNameMap,
        null,
      ) || "";
      const liveTime = ov.start_time && ov.end_time
        ? `${ov.start_time.slice(0, 5)} - ${ov.end_time.slice(0, 5)}`
        : "";

      occurrences.set(key, {
        key,
        schedule_id: null,
        class_id: ov.class_id,
        occurrence_date: ov.override_date,
        class_name: ov.class?.name || "Added Class",
        class_day: "",
        class_time: liveTime,
        class_type: resolveScheduleClassType({
          class_type: ov.class?.class_type || "",
          category: ov.class?.category,
          training_format: ov.training_format ?? null,
        }),
        class_capacity: ov.class?.max_capacity ?? null,
        class_dot_color: ov.class?.card_dot_color || null,
        class_border_color: ov.class?.card_border_color || null,
        coach_name: coachName,
        override_id: ov.id,
      });
    });

  // A slot (or class) deleted after a coach checked in keeps its session card, keyed like
  // the booking fallback card (`${date}__class__${class_id || class_name}`) so that
  // session's orphaned bookings land on the same card.
  const orphanCheckInKeys = new Set<string>();
  const orphanCoaches = new Map<string, Set<string>>();
  type OrphanCheckIn = {
    class_id: string | null;
    class_name_snapshot: string | null;
    session_date: string;
    scheduled_start_at: string;
    scheduled_end_at: string;
    coach: { full_name: string | null } | null;
    class: {
      class_type: string | null;
      category: string | null;
      max_capacity: number | null;
      card_dot_color: string | null;
      card_border_color: string | null;
    } | null;
  };
  ((orphanAttendanceRes.data || []) as unknown as OrphanCheckIn[]).forEach((att) => {
    const classKey = att.class_id || att.class_name_snapshot;
    if (!att.session_date || !classKey) return;
    const key = `${att.session_date}__class__${classKey}`;
    orphanCheckInKeys.add(key);
    if (att.coach?.full_name) {
      if (!orphanCoaches.has(key)) orphanCoaches.set(key, new Set());
      orphanCoaches.get(key)!.add(att.coach.full_name);
    }
    if (occurrences.has(key)) return;
    occurrences.set(key, {
      key,
      schedule_id: null,
      class_id: att.class_id ?? null,
      occurrence_date: att.session_date,
      class_name: att.class_name_snapshot || "Class",
      class_day: "",
      class_time: `${jakartaClock(att.scheduled_start_at)} - ${jakartaClock(att.scheduled_end_at)}`,
      class_type: resolveScheduleClassType({
        class_type: att.class?.class_type || "",
        category: att.class?.category,
        training_format: null,
      }),
      class_capacity: att.class?.max_capacity ?? null,
      class_dot_color: att.class?.card_dot_color || null,
      class_border_color: att.class?.card_border_color || null,
      coach_name: "",
    });
  });
  orphanCoaches.forEach((names, key) => {
    const occ = occurrences.get(key);
    if (occ && occ.schedule_id === null && !occ.coach_name) occ.coach_name = Array.from(names).join(" · ");
  });

  const occurrencesArray = Array.from(occurrences.values());

  const userIds = Array.from(new Set(bookingRows.map((row) => row.user_id).filter(Boolean)));
  if (userIds.length === 0) {
    return {
      bookings: bookingRows,
      scheduledOccurrences: occurrencesArray,
      attendance30d: {},
      orphanCheckInKeys: Array.from(orphanCheckInKeys),
    };
  } else {
    const attWindow = attendanceWindow();
    const [attendanceRows, membershipsRes, coachesRes] = await Promise.all([
      fetchByIdChunks<{ user_id: string; booking_date: string; status: string | null; class_time_snapshot: string | null }>(
        userIds,
        (chunk) =>
          supabase
            .from("bookings")
            .select("id, user_id, booking_date, status, class_time_snapshot")
            .in("user_id", chunk)
            .gte("booking_date", attWindow.from)
            .lte("booking_date", attWindow.to)
            .order("id"),
      ),
      supabase
        .from("user_memberships")
        .select("user_id, status, end_date, bookings_remaining, membership_plans!user_memberships_plan_id_fkey(plan_type)")
        .in("user_id", userIds)
        .order("created_at", { ascending: false }),
      // A coach books classes as a participant too - mark those rows so an admin
      // does not read them as a member training without a package.
      supabase.from("coaches").select("user_id").eq("is_active", true).in("user_id", userIds),
    ]);

    const coachAccountIds = new Set(
      ((coachesRes.data || []) as { user_id: string | null }[])
        .map((c) => c.user_id)
        .filter((uid): uid is string => !!uid),
    );

    const attendanceMap = buildAttendance30d(attendanceRows);
    const expiryWarningMap: Record<string, boolean> = {};
    const sessionsRemainingMap: Record<string, number | null> = {};
    const warningCutoff = new Date();
    warningCutoff.setDate(warningCutoff.getDate() + 7);
    const membershipsByUser: Record<string, any[]> = {};
    ((membershipsRes.data || []) as any[]).forEach((m: any) => {
      if (!membershipsByUser[m.user_id]) membershipsByUser[m.user_id] = [];
      membershipsByUser[m.user_id].push(m);
    });
    for (const uid of userIds) {
      const mems = membershipsByUser[uid] || [];
      const mem = mems.find((m: any) => m.status === "active") ?? mems[0] ?? null;
      if (mem?.status === "active" && mem.end_date) {
        const plan = mem.membership_plans as { plan_type: string | null } | null;
        if (!isVisitPass(plan)) {
          expiryWarningMap[uid] = new Date(mem.end_date) <= warningCutoff;
        }
      }
      sessionsRemainingMap[uid] = mem?.bookings_remaining ?? null;
    }

    return {
      bookings: bookingRows.map((r) => ({
        ...r,
        is_coach: coachAccountIds.has(r.user_id),
        expiry_warning: expiryWarningMap[r.user_id] ?? false,
        sessions_remaining: sessionsRemainingMap[r.user_id] ?? null,
      })),
      scheduledOccurrences: occurrencesArray,
      attendance30d: attendanceMap,
      orphanCheckInKeys: Array.from(orphanCheckInKeys),
    };
  }
}

/**
 * The By Class cards: one per scheduled session in the range, plus a fallback card for bookings
 * whose session is no longer scheduled (a deleted class, a cancelled date), each with its bookings
  * and fill rate.
  */
export function buildClassGroups(
  { bookings, scheduledOccurrences, orphanCheckInKeys }: Pick<BookingData, "bookings" | "scheduledOccurrences" | "orphanCheckInKeys">,
  capacityLimitsOn: boolean,
): ClassGroup[] {
  const groupMap = new Map<string, ClassGroup>();

  scheduledOccurrences.forEach((occ) => {
    const inferred = inferDefaultClassColors(occ.class_type, occ.class_name);
    groupMap.set(occ.key, {
      key: occ.key,
      occurrence_date: occ.occurrence_date,
      schedule_id: occ.schedule_id,
      class_id: occ.class_id,
      class_name: occ.class_name,
      class_day: occ.class_day,
      class_time: occ.class_time,
      class_type: occ.class_type,
      type_group: inferTypeGroup(occ.class_type, occ.class_name),
      coach_name: occ.coach_name,
      capacity: effectiveCapacity(occ.class_capacity, capacityLimitsOn),
      booked: 0,
      fillRate: 0,
      pendingCount: 0,
      bookings: [],
      borderColor: resolveColor(occ.class_border_color, inferred.border),
      dotColor: resolveColor(occ.class_dot_color, inferred.dot),
      override_id: occ.override_id ?? null,
      one_time: occ.one_time ?? false,
      special: occ.special ?? null,
    });
  });

  bookings.forEach((booking) => {
    const scheduleKey = booking.schedule_id ? `${booking.booking_date}__${booking.schedule_id}` : null;
    const fallbackKey = `${booking.booking_date}__class__${booking.class_id || booking.class_name}`;
    const key = scheduleKey && groupMap.has(scheduleKey) ? scheduleKey : fallbackKey;

    if (!groupMap.has(key)) {
      const inferred = inferDefaultClassColors(booking.class_type, booking.class_name);
      groupMap.set(key, {
        key,
        occurrence_date: booking.booking_date,
        schedule_id: booking.schedule_id,
        class_id: booking.class_id,
        class_name: booking.class_name,
        class_day: booking.class_day,
        class_time: booking.class_time,
        class_type: booking.class_type,
        type_group: inferTypeGroup(booking.class_type, booking.class_name),
        coach_name: booking.coach_name,
        capacity: effectiveCapacity(booking.class_capacity, capacityLimitsOn),
        booked: 0,
        fillRate: 0,
        pendingCount: 0,
        bookings: [],
        borderColor: resolveColor(booking.class_border_color, inferred.border),
        dotColor: resolveColor(booking.class_dot_color, inferred.dot),
      });
    }

    groupMap.get(key)!.bookings.push(booking);
  });

  const recordedCheckInKeys = new Set(orphanCheckInKeys ?? []);

  return Array.from(groupMap.values())
    .map((group) => {
      const nonCancelled = group.bookings.filter((row) => toStatus(row.status) !== "cancelled");
      const pendingCount = group.bookings.filter((row) => { const s = toStatus(row.status); return s === "waiting" || s === "pending"; }).length;
      const booked = nonCancelled.length;
      const fillRate = group.capacity > 0 ? Math.round((booked / group.capacity) * 100) : 0;
      return {
        ...group,
        booked,
        fillRate,
        pendingCount,
        has_recorded_check_ins: !group.schedule_id && recordedCheckInKeys.has(group.key),
      };
    })
    .sort((a, b) => {
      if (a.occurrence_date !== b.occurrence_date) return a.occurrence_date.localeCompare(b.occurrence_date);
      const timeCompare = (a.class_time || "").localeCompare(b.class_time || "");
      if (timeCompare !== 0) return timeCompare;
      return a.class_name.localeCompare(b.class_name);
    });
}

/**
 * Ask's Bookings Quick answers: the bookings of one day the page's
 * status filter keeps - `active_only` = the TOTAL stat and **Bookings today**, `checked_in` = the
 * CHECKED IN stat and **Checked in today**.
 */
export const countBookingsWithStatus = (data: Pick<BookingData, "bookings">, filter: StatusFilter) =>
  data.bookings.filter((row) => bookingMatchesStatus(row.status, filter)).length;

/**
 * **Sessions running now**: today's By Class cards whose *In progress* chip
 * is on (`classGroupTiming`, the chip's own rule). A fallback card with no scheduled session and no
 * booking left (a date cancelled after members booked) is not a session running.
 */
export function runningSessions(data: BookingData, today: string, nowMinutes: number): ClassGroup[] {
  const scheduled = new Set(data.scheduledOccurrences.map((occ) => occ.key));
  // Capacity does not decide whether a session runs.
  return buildClassGroups(data, /* capacityLimitsOn */ true).filter(
    (group) =>
      group.occurrence_date === today &&
      classGroupTiming(group.occurrence_date, group.class_time, today, nowMinutes) === "in_progress" &&
      (scheduled.has(group.key) || group.booked > 0),
  );
}
