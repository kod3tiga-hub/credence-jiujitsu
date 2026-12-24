import { supabase } from "@/integrations/supabase/client";
import { fetchAllPages } from "@/lib/supabasePaging";
import type { MemberRow } from "./membersReportSelectors";

/**
 * Member attendance report - the classes each member attended in a
 * period, filterable by class. Backs the `reports/members/attendance` page.
 *
 * "Attended" means status `attended` or `checked_in`, keyed exactly like the Members tab:
 * `user_id` for an adult, `member_id` for a child (both equal `MemberRow.id`). Only rows
 * whose key is a member of the report count, so staff and coach accounts - which
 * `fetchMembersReportData` already leaves out - never appear.
 */

export const ALL_CLASSES = "all";

export interface AttendedVisit {
  memberKey: string;
  classKey: string;
  className: string;
  /** YYYY-MM-DD */
  date: string;
}

export interface ClassOption {
  key: string;
  label: string;
}

export interface MemberAttendanceRow {
  id: string;
  name: string;
  memberType: "adult" | "child";
  beltRank: string | null;
  beltStripes: number;
  avatarUrl: string | null;
  attended: number;
  /** Distinct classes attended. */
  classCount: number;
  lastAttended: string | null;
}

export type MemberAttendanceSortCol = "name" | "attended" | "classes" | "last";
export type MemberAttendanceSortDir = "asc" | "desc";

export type AttendedBookingRow = {
  user_id: string | null;
  member_id: string | null;
  class_id: string | null;
  class_name_snapshot: string | null;
  booking_date: string;
};

/**
 * One visit per attended booking. A class that no longer exists (its `class_id` is set to
 * NULL when the class is deleted) and an open special session have no class row, so they
 * are grouped by the class name frozen on the booking instead.
 */
export function toVisits(bookings: AttendedBookingRow[], classNameById: Map<string, string>): AttendedVisit[] {
  const visits: AttendedVisit[] = [];
  for (const b of bookings) {
    const memberKey = b.user_id || b.member_id;
    if (!memberKey) continue;
    const liveName = b.class_id ? classNameById.get(b.class_id) : undefined;
    const className = liveName ?? b.class_name_snapshot ?? "Special Class";
    visits.push({
      memberKey,
      classKey: liveName ? (b.class_id as string) : `name:${className}`,
      className,
      date: b.booking_date,
    });
  }
  return visits;
}

export async function fetchAttendedVisits(from: string, to: string): Promise<AttendedVisit[]> {
  const [bookings, classesRes] = await Promise.all([
    // Page by page - the API stops at `max_rows` per request.
    fetchAllPages<AttendedBookingRow>((first, last) =>
      supabase
        .from("bookings")
        .select("user_id, member_id, class_id, class_name_snapshot, booking_date")
        .gte("booking_date", from)
        .lte("booking_date", to)
        .in("status", ["attended", "checked_in"])
        .order("id")
        .range(first, last),
    ),
    supabase.from("classes").select("id, name"),
  ]);
  if (classesRes.error) throw classesRes.error;

  const classNameById = new Map<string, string>();
  for (const c of (classesRes.data || []) as { id: string; name: string }[]) classNameById.set(c.id, c.name);
  return toVisits(bookings, classNameById);
}

/** The classes that were actually attended in the period, for the filter. */
export function classOptionsFrom(visits: AttendedVisit[]): ClassOption[] {
  const byKey = new Map<string, string>();
  for (const v of visits) if (!byKey.has(v.classKey)) byKey.set(v.classKey, v.className);
  return [...byKey.entries()]
    .map(([key, label]) => ({ key, label }))
    .sort((a, b) => a.label.localeCompare(b.label));
}

/** One row per member who attended at least once - in the chosen class, or in any class. */
export function buildMemberAttendanceRows(
  members: MemberRow[],
  visits: AttendedVisit[],
  classKey: string = ALL_CLASSES,
): MemberAttendanceRow[] {
  const memberById = new Map(members.map((m) => [m.id, m]));
  const agg = new Map<string, { attended: number; classes: Set<string>; last: string | null }>();

  for (const v of visits) {
    if (classKey !== ALL_CLASSES && v.classKey !== classKey) continue;
    if (!memberById.has(v.memberKey)) continue;
    const a = agg.get(v.memberKey) ?? { attended: 0, classes: new Set<string>(), last: null };
    a.attended += 1;
    a.classes.add(v.classKey);
    if (!a.last || v.date > a.last) a.last = v.date;
    agg.set(v.memberKey, a);
  }

  return [...agg.entries()].map(([id, a]) => {
    const m = memberById.get(id) as MemberRow;
    return {
      id,
      name: m.full_name || m.email || "Member",
      memberType: m.member_type === "child" ? "child" : "adult",
      beltRank: m.belt_rank,
      beltStripes: m.belt_stripes ?? 0,
      avatarUrl: m.profile_photo_url ?? null,
      attended: a.attended,
      classCount: a.classes.size,
      lastAttended: a.last,
    };
  });
}

export function sortMemberAttendance(
  rows: MemberAttendanceRow[],
  col: MemberAttendanceSortCol,
  dir: MemberAttendanceSortDir,
): MemberAttendanceRow[] {
  const sorted = [...rows].sort((a, b) => {
    switch (col) {
      case "name":     return a.name.localeCompare(b.name);
      case "attended": return a.attended - b.attended || a.name.localeCompare(b.name);
      case "classes":  return a.classCount - b.classCount || a.name.localeCompare(b.name);
      case "last":     return (a.lastAttended ?? "").localeCompare(b.lastAttended ?? "");
      default:         return 0;
    }
  });
  return dir === "asc" ? sorted : sorted.reverse();
}

export const beltText = (belt: string | null, stripes: number): string => {
  if (!belt) return "No Belt";
  const name = belt.charAt(0).toUpperCase() + belt.slice(1);
  return stripes > 0 ? `${name} · ${stripes} ${stripes === 1 ? "stripe" : "stripes"}` : name;
};
