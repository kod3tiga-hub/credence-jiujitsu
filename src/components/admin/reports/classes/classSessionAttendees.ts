import { supabase } from "@/integrations/supabase/client";
import { fetchAllPages, fetchByIdChunks } from "@/lib/supabasePaging";
import { fetchCoachAccountIds, fetchStaffAccountIds } from "@/lib/staffAccounts";
import { isUnsettledBooking } from "@/lib/bookingStatus";
import type { StatusTone } from "@/lib/statusTone";

/**
 * Who trained in each class session of a period - the attendee list of the Per Session Report.
 *Kept apart from `fetchClassSessions` because the
 * Classes tab shares that query and only needs the counts.
 *
 * "Attended" means status `attended` or `checked_in`, like the report's Att. column. An adult
 * booking carries `user_id`, a child's `member_id`. Staff accounts never appear; a coach who
 * trained does, flagged so the page can mark them with `CoachChip`.
 *
 * The same read also returns who is **not checked in yet**: bookings neither checked in,
 * marked absent nor cancelled. The page lists them only for a session that has ended
 * (`SessionRow.notCheckedIn > 0`); before that a confirmed booking is simply upcoming.
 */

export type AttendeeKind = "adult" | "child" | "coach";

export interface SessionAttendee {
  id: string;
  name: string;
  beltRank: string | null;
  beltStripes: number;
  /** ISO timestamp, or null when the check-in time was not recorded. */
  checkedInAt: string | null;
  kind: AttendeeKind;
}

export type AttendeeBookingRow = {
  schedule_id: string | null;
  status?: string | null;
  booking_date: string;
  user_id: string | null;
  member_id: string | null;
  checked_in_at: string | null;
};

export type AttendeePerson = {
  name: string;
  beltRank: string | null;
  beltStripes: number;
};

/** A session nobody attended - grey: closed, nobody has to act on it (statusTone.ts). */
export const NO_ATTENDANCE: { label: string; tone: StatusTone } = { label: "No one attended", tone: "neutral" };

/** Same key as `SessionRow.key` in `classSessionsData.ts`. */
export const sessionAttendeesKey = (scheduleId: string, date: string) => `${scheduleId}__${date}`;

/**
 * Attended bookings → attendees per session, each list sorted by name. A booking with no slot
 * has no report row and is skipped; so is a staff account, unless it also coaches.
 */
export function groupSessionAttendees(
  bookings: AttendeeBookingRow[],
  people: { adults: Map<string, AttendeePerson>; children: Map<string, AttendeePerson> },
  accounts: { staff: Set<string>; coaches: Set<string> },
): Map<string, SessionAttendee[]> {
  const out = new Map<string, SessionAttendee[]>();
  for (const b of bookings) {
    if (!b.schedule_id) continue;
    let attendee: SessionAttendee | null = null;
    if (b.user_id) {
      const isCoach = accounts.coaches.has(b.user_id);
      if (!isCoach && accounts.staff.has(b.user_id)) continue;
      const p = people.adults.get(b.user_id);
      attendee = {
        id: b.user_id,
        name: p?.name || "Member",
        beltRank: p?.beltRank ?? null,
        beltStripes: p?.beltStripes ?? 0,
        checkedInAt: b.checked_in_at,
        kind: isCoach ? "coach" : "adult",
      };
    } else if (b.member_id) {
      const p = people.children.get(b.member_id);
      attendee = {
        id: b.member_id,
        name: p?.name || "Member",
        beltRank: p?.beltRank ?? null,
        beltStripes: p?.beltStripes ?? 0,
        checkedInAt: b.checked_in_at,
        kind: "child",
      };
    }
    if (!attendee) continue;
    const key = sessionAttendeesKey(b.schedule_id, b.booking_date);
    const list = out.get(key) ?? [];
    list.push(attendee);
    out.set(key, list);
  }
  for (const list of out.values()) list.sort((a, b) => a.name.localeCompare(b.name));
  return out;
}

/** Per session (`SessionRow.key`): who attended, and whose booking is still waiting to be processed. */
export interface SessionRosters {
  attended: Map<string, SessionAttendee[]>;
  notCheckedIn: Map<string, SessionAttendee[]>;
}

export async function fetchClassSessionAttendees(from: string, to: string): Promise<SessionRosters> {
  const [bookings, staff, coaches] = await Promise.all([
    // Page by page - the API stops at `max_rows` per request.
    fetchAllPages<AttendeeBookingRow>((first, last) =>
      supabase
        .from("bookings")
        .select("schedule_id, booking_date, status, user_id, member_id, checked_in_at")
        .gte("booking_date", from)
        .lte("booking_date", to)
        // A null status is an unprocessed booking too (the column defaults to `confirmed`).
        .or("status.is.null,status.not.in.(no_show,cancelled)")
        .order("id")
        .range(first, last),
    ),
    fetchStaffAccountIds(),
    fetchCoachAccountIds(),
  ]);

  const userIds = bookings.map((b) => b.user_id).filter((id): id is string => !!id);
  const memberIds = bookings.filter((b) => !b.user_id).map((b) => b.member_id).filter((id): id is string => !!id);
  type PersonRow = { id: string; full_name: string | null; email?: string | null; belt_rank: string | null; belt_stripes: number | null };
  const [users, members] = await Promise.all([
    fetchByIdChunks<PersonRow>(userIds, (chunk) =>
      supabase.from("users").select("id, full_name, email, belt_rank, belt_stripes").in("id", chunk).order("id")),
    fetchByIdChunks<PersonRow>(memberIds, (chunk) =>
      supabase.from("members").select("id, full_name, belt_rank, belt_stripes").in("id", chunk).order("id")),
  ]);

  const toPeople = (rows: PersonRow[]) =>
    new Map(rows.map((r) => [r.id, { name: r.full_name || r.email || "", beltRank: r.belt_rank, beltStripes: r.belt_stripes ?? 0 }]));
  const people = { adults: toPeople(users), children: toPeople(members) };
  const accounts = { staff, coaches };
  return {
    attended: groupSessionAttendees(bookings.filter((b) => b.status === "attended" || b.status === "checked_in"), people, accounts),
    notCheckedIn: groupSessionAttendees(bookings.filter((b) => isUnsettledBooking(b.status)), people, accounts),
  };
}
