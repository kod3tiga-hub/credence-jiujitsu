import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuthContext } from "@/contexts/AuthContext";
import { useTimetable, type TimetableSession } from "@/hooks/usePortalWeekSessions";
import { todayJakartaYmd } from "@/lib/format";
import { addDaysYmd, nowJakartaMinutes } from "@/lib/portalFormat";
import type { CoachAttendance, TeachingSession } from "@/services/portal/coachTeaching";
import { coachCheckIn, coachCheckOut, type CoachCheckInResult, type CoachCheckOutResult } from "@/services/coaches/coachCheckIn";

/**
 * Data for the coach portal. The timetable is the same `useTimetable()` the member Book page reads
 * (overrides folded in, cancelled sessions kept), filtered to the sessions this coach teaches;
 * attendance is the coach's own `coach_session_attendance` rows (RLS); check-in and check-out go
 * through the two RPCs only (`src/services/coaches/coachCheckIn.ts`).
 */

/** Re-render every 30 s - every check-in state is read off the clock. */
export function useClock() {
  const [now, setNow] = useState(() => nowJakartaMinutes());
  useEffect(() => {
    const id = window.setInterval(() => setNow(nowJakartaMinutes()), 30_000);
    return () => window.clearInterval(id);
  }, []);
  return now;
}

// Private keys live under "coach-portal", never the public "coach" root: the cache filter reads
// the first element only, and "coach" is persisted to localStorage (src/lib/persistedQueries.ts).
export const coachAttendanceKey = (coachId: string | null | undefined) => ["coach-portal", "attendance", coachId] as const;

export function useCoachAttendance(from: string) {
  const { coachId } = useAuthContext();
  return useQuery({
    queryKey: [...coachAttendanceKey(coachId), from],
    enabled: !!coachId,
    staleTime: 30_000,
    queryFn: async (): Promise<CoachAttendance[]> => {
      const { data, error } = await supabase
        .from("coach_session_attendance")
        .select("id, schedule_id, class_name_snapshot, session_date, checked_in_at, check_in_status, checked_out_at, scheduled_start_at, scheduled_end_at")
        .gte("session_date", from)
        .order("session_date", { ascending: false });
      if (error) throw error;
      return (data as CoachAttendance[]) || [];
    },
  });
}

export interface CoachSelf {
  id: string;
  full_name: string | null;
  title: string | null;
  belt_rank: string | null;
  belt_degree: number | null;
  since_year: number | null;
  bio: string | null;
  specializations: string[] | null;
  hero_image_url: string | null;
  profile_image: string | null;
  photo_url: string | null;
  is_active: boolean | null;
  created_at: string | null;
  /** Instructors from the root to this coach's own (Admin → Coach Detail → Lineage Chain). */
  lineage_chain: { name: string; belt?: string }[] | null;
}

/** The coach's public profile - owned by the academy, shown read-only. */
export function useCoachSelf() {
  const { coachId } = useAuthContext();
  return useQuery({
    queryKey: ["coach-profile", "coach", coachId],
    enabled: !!coachId,
    queryFn: async (): Promise<CoachSelf> => {
      const { data, error } = await supabase
        .from("coaches")
        .select("id, full_name, title, belt_rank, belt_degree, since_year, bio, specializations, hero_image_url, profile_image, photo_url, is_active, created_at, lineage_chain")
        .eq("id", coachId!)
        .single();
      if (error) throw error;
      return data as CoachSelf;
    },
  });
}

export const teachingOf = (s: TimetableSession): TeachingSession => ({
  scheduleId: s.scheduleId, date: s.date, name: s.name, start: s.start, end: s.end, cancelled: s.cancelled,
});

/** The studio timetable for `days` days from `from`, with each session flagged when this coach teaches it. */
export function useCoachTimetable(from: string, days: number) {
  const { coachId } = useAuthContext();
  const { byDate, isPending, queries } = useTimetable(from, days);
  const mine = useMemo(() => {
    const out = new Map<string, TimetableSession[]>();
    byDate.forEach((list, date) => out.set(date, list.filter((s) => !!coachId && s.coachIds.includes(coachId))));
    return out;
  }, [byDate, coachId]);
  return { byDate, mine, isPending, coachId, queries };
}

export interface RosterPerson {
  name: string;
  /** The person's members row (for the Belt not set mark); null when the booking carries none. */
  memberId: string | null;
  belt: string | null;
  stripes: number;
  isChild: boolean;
  pass: "Visit Pass" | "Free Trial" | null;
  /** Medical conditions / allergies - only for an admin or a coach teaching this session. */
  medical: string | null;
  /** A child's confidential comfort note - same visibility as `medical`. */
  support: string | null;
  /** Opted out of photos and video (Membership T&C media consent). */
  noPhotos: boolean;
}

/**
 * Who is booked on a session (`coach_session_participants` - active coaches and admins only;
 * children included). Health notes come back only for a coach who teaches that session.
 */
export function useCoachRoster(scheduleId: string | null, date: string | null) {
  return useQuery({
    queryKey: ["coach-portal", "roster", scheduleId, date],
    enabled: !!scheduleId && !!date,
    staleTime: 30_000,
    queryFn: async (): Promise<RosterPerson[]> => {
      const { data, error } = await (supabase as any).rpc("coach_session_participants", { p_schedule_id: scheduleId, p_date: date });
      if (error) throw error;
      return ((data as any[]) || []).map((r) => ({
        name: r.member_name,
        memberId: r.member_id ?? null,
        belt: r.belt_rank,
        stripes: r.belt_stripes ?? 0,
        isChild: !!r.is_child,
        pass: r.pass_type === "trial" ? "Free Trial" : r.pass_type ? "Visit Pass" : null,
        medical: r.medical_notes ?? null,
        support: r.support_notes ?? null,
        noPhotos: !!r.media_opt_out,
      }));
    },
  });
}

/**
 * Sessions an admin booked this coach into as a participant. The coach
 * does not book from the portal; these show on the schedule.
 */
export function useCoachParticipantBookings(from: string) {
  const { user } = useAuthContext();
  return useQuery({
    queryKey: ["member-schedule", user?.id, "coach-participant", from],
    enabled: !!user?.id,
    staleTime: 60_000,
    queryFn: async (): Promise<Map<string, string>> => {
      const { data, error } = await supabase
        .from("bookings")
        .select("id, schedule_id, booking_date, status")
        .eq("user_id", user!.id)
        .gte("booking_date", from)
        .neq("status", "cancelled");
      if (error) throw error;
      const map = new Map<string, string>();
      ((data as any[]) || []).forEach((b) => b.schedule_id && map.set(`${b.schedule_id}|${b.booking_date}`, b.id));
      return map;
    },
  });
}

/**
 * Check in - one tap, no photo. Session documentation photos are a separate feature
 * (`session_photos`, see `src/services/sessionPhotos/`). The result says only what is true
 * (`coachCheckIn`); the dialog keeps a failure on screen.
 */
export function useCoachCheckIn() {
  const { user, coachId } = useAuthContext();
  const queryClient = useQueryClient();
  return async (session: TeachingSession): Promise<CoachCheckInResult> => {
    if (!user?.id || !coachId) return { success: false, error: "Your session has expired. Please sign in again." };
    const result = await coachCheckIn(coachId, session);
    // A failure re-reads too: an unclear one may have landed, a refused one may be stale.
    void queryClient.invalidateQueries({ queryKey: coachAttendanceKey(coachId) });
    return result;
  };
}

export function useCoachCheckOut() {
  const { coachId } = useAuthContext();
  const queryClient = useQueryClient();
  return async (attendanceId: string): Promise<CoachCheckOutResult> => {
    const result = await coachCheckOut(attendanceId);
    void queryClient.invalidateQueries({ queryKey: coachAttendanceKey(coachId) });
    return result;
  };
}

/** Today in Jakarta and the start of the coach's 14-day window. */
export function useCoachDates() {
  const today = todayJakartaYmd();
  return { today, from14: addDaysYmd(today, -13) };
}
