import { supabase } from "@/integrations/supabase/client";
import { fetchAllPages, fetchByIdChunks } from "@/lib/supabasePaging";
import { todayJakartaYmd } from "@/lib/format";

export const LEVEL_OPTIONS = ["Beginner", "All Level", "Advanced", "Kids"] as const;
export const STATUS_OPTIONS = ["Scheduled", "Completed", "Cancelled"] as const;

export type ClassStatus = (typeof STATUS_OPTIONS)[number];

export interface ClassRecord {
  key:        string;
  scheduleId: string;
  date:       string;
  startTime:  string;
  className:  string;
  skillLevel: string;
  capacity:   number;
  coachIds:   string[];
  booked:     number;
  attended:   number;
  noShow:     number;
  cancelled:  number;
  status:     ClassStatus;
}

export interface CoachMeta {
  id:             string;
  name:           string;
  beltRank:       string;
  beltDegree:     number;
  specialization: string;
  phone:          string;
  isActive:       boolean;
  photo:          string | null;
  /** The slot names a coach with no `coaches` row any more: shown as Unknown, never linked. */
  missing?:       boolean;
}

export interface CoachStat extends CoachMeta {
  firstName:        string;
  totalClasses:     number;
  totalBooked:      number;
  totalAttended:    number;
  totalNoShow:      number;
  avgAttendance:    number; // attended / classes
  avgCapacityUsage: number; // 0–1 fraction
  noShowRate:       number; // 0–100 %
  mostHandled:      string; // class with most sessions
  mostPopular:      string; // class with most attended
  classList:        ClassRecord[];
}

export type CoachSortDir = "asc" | "desc";
export type CoachSortCol =
  | "coach" | "classes" | "booked" | "attended"
  | "noshow" | "avgAtt" | "cap" | "nsRate";

export type CoachReportFilters = {
  filterCoach:  string;
  filterType:   string;
  filterLevel:  string;
  filterStatus: string;
};

export const pct = (frac: number) => `${(frac * 100).toFixed(1)}%`;
export const firstName = (name: string) => (name || "").trim().split(/\s+/)[0] || name;

export function formatCoachTime(t: string): string {
  if (!t) return "—";
  const p = t.split(":");
  return `${p[0]}:${p[1] ?? "00"}`;
}

export function levelMatches(filter: string, skillLevel: string): boolean {
  if (filter === "all") return true;
  const s = (skillLevel || "").toLowerCase();
  switch (filter) {
    case "Beginner":  return s.includes("beginner");
    case "Advanced":  return s.includes("advanced");
    case "Kids":      return s.includes("kid");
    case "All Level": return s.includes("all");
    default:          return true;
  }
}

export async function fetchCoachReport(
  fromDate: string,
  toDate: string,
): Promise<{ classes: ClassRecord[]; coaches: Record<string, CoachMeta> }> {
  const today = todayJakartaYmd();

  // Every read rejects on failure, so the Coach tab shows the recovery box instead of a period of zeros.
  // Coaches directory
  const { data: coachRows, error: coachError } = await supabase
    .from("coaches")
    .select("id, full_name, name, belt_rank, belt_degree, specializations, phone, is_active, photo_url, profile_image");
  if (coachError) throw coachError;

  const coachMap: Record<string, CoachMeta> = {};
  for (const c of coachRows ?? []) {
    coachMap[c.id as string] = {
      id:             c.id as string,
      name:           (c.full_name as string) || (c.name as string) || "Unknown",
      beltRank:       (c.belt_rank as string) || "white",
      beltDegree:     (c.belt_degree as number) ?? 0,
      specialization: ((c.specializations as string[] | null) ?? [])[0] || "—",
      phone:          (c.phone as string) || "—",
      isActive:       (c.is_active as boolean) ?? false,
      photo:          (c.photo_url as string) || (c.profile_image as string) || null,
    };
  }

  // Bookings in range
  // Page by page - the API stops at `max_rows` per request.
  const bookings = await fetchAllPages<{ schedule_id: string | null; booking_date: string; status: string | null }>((from, to) =>
    supabase
      .from("bookings")
      .select("schedule_id, booking_date, status")
      .gte("booking_date", fromDate)
      .lte("booking_date", toDate)
      .order("id")
      .range(from, to),
  );
  if (!bookings.length) return { classes: [], coaches: coachMap };

  const schedIds = bookings.map((b) => b.schedule_id).filter((id): id is string => !!id);
  // In batches: a long id list in `.in()` makes a URL the server refuses.
  const schedules = await fetchByIdChunks(schedIds, (chunk) =>
    supabase
      .from("class_schedule")
      .select("id, start_time, coach_id, extra_coach_ids, classes(name, max_capacity, skill_level)")
      .in("id", chunk)
      .order("id"),
  );

  type SchedInfo = { startTime: string; className: string; capacity: number; skillLevel: string; coachIds: string[] };
  const schedMap: Record<string, SchedInfo> = {};
  for (const s of schedules ?? []) {
    // `max_capacity` is what the Class Manager edits (0 = unlimited); `classes.capacity` is an unused legacy column.
    const cls = s.classes as { name: string; max_capacity: number | null; skill_level: string | null } | null;
    const extra = (s.extra_coach_ids as string[] | null) ?? [];
    const coachIds = [s.coach_id as string, ...extra].filter(Boolean);
    schedMap[s.id as string] = {
      startTime:  s.start_time as string,
      className:  cls?.name ?? "Unknown",
      capacity:   cls?.max_capacity ?? 0,
      skillLevel: cls?.skill_level ?? "",
      coachIds,
    };
  }

  // Aggregate bookings into sessions
  type Agg = { booked: number; attended: number; noShow: number; cancelled: number };
  const sessMap: Record<string, Agg & { scheduleId: string; date: string }> = {};
  for (const b of bookings) {
    if (!b.schedule_id) continue;
    const k = `${b.schedule_id}__${b.booking_date}`;
    if (!sessMap[k]) sessMap[k] = { scheduleId: b.schedule_id as string, date: b.booking_date, booked: 0, attended: 0, noShow: 0, cancelled: 0 };
    if (b.status === "cancelled") sessMap[k].cancelled++;
    else {
      sessMap[k].booked++;
      if (b.status === "attended" || b.status === "checked_in") sessMap[k].attended++;
      if (b.status === "no_show") sessMap[k].noShow++;
    }
  }

  const classes: ClassRecord[] = [];
  for (const [k, s] of Object.entries(sessMap)) {
    const info = schedMap[s.scheduleId];
    if (!info) continue;
    const status: ClassStatus =
      s.booked === 0 && s.cancelled > 0 ? "Cancelled"
      : s.date < today ? "Completed"
      : "Scheduled";
    classes.push({
      key: k, scheduleId: s.scheduleId, date: s.date, startTime: info.startTime,
      className: info.className, skillLevel: info.skillLevel, capacity: info.capacity,
      coachIds: info.coachIds, booked: s.booked, attended: s.attended,
      noShow: s.noShow, cancelled: s.cancelled, status,
    });
  }
  classes.sort((a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime));
  return { classes, coaches: coachMap };
}

// Pure builders

export function filterClassRecords(allClasses: ClassRecord[], { filterCoach, filterType, filterLevel, filterStatus }: CoachReportFilters): ClassRecord[] {
  return allClasses.filter((c) =>
    (filterCoach  === "all" || c.coachIds.includes(filterCoach)) &&
    (filterType   === "all" || c.className === filterType) &&
    (filterStatus === "all" || c.status === filterStatus) &&
    levelMatches(filterLevel, c.skillLevel),
  );
}

export function buildCoachStats(
  filteredClasses: ClassRecord[],
  filterCoach: string,
  coachMeta: Record<string, CoachMeta>,
): CoachStat[] {
  interface M {
    coachId: string; totalClasses: number; totalBooked: number; totalAttended: number;
    totalNoShow: number; capSum: number;
    byNameCount: Record<string, number>; byNameAtt: Record<string, number>;
    classList: ClassRecord[];
  }
  const m: Record<string, M> = {};
  for (const rec of filteredClasses) {
    for (const cid of rec.coachIds) {
      if (!cid) continue;
      // When a specific coach is selected, focus stats on them only
      if (filterCoach !== "all" && cid !== filterCoach) continue;
      let st = m[cid];
      if (!st) st = m[cid] = { coachId: cid, totalClasses: 0, totalBooked: 0, totalAttended: 0, totalNoShow: 0, capSum: 0, byNameCount: {}, byNameAtt: {}, classList: [] };
      st.totalClasses++;
      st.totalBooked   += rec.booked;
      st.totalAttended += rec.attended;
      st.totalNoShow   += rec.noShow;
      st.capSum        += rec.capacity > 0 ? rec.booked / rec.capacity : 0;
      st.byNameCount[rec.className] = (st.byNameCount[rec.className] ?? 0) + 1;
      st.byNameAtt[rec.className]   = (st.byNameAtt[rec.className]   ?? 0) + rec.attended;
      st.classList.push(rec);
    }
  }
  const topKey = (rec: Record<string, number>) =>
    Object.entries(rec).sort((a, b) => b[1] - a[1])[0]?.[0] ?? "—";

  return Object.values(m).map((st) => {
    const meta = coachMeta[st.coachId] ?? {
      id: st.coachId, name: "Unknown", beltRank: "white", beltDegree: 0,
      specialization: "—", phone: "—", isActive: false, photo: null, missing: true,
    };
    return {
      ...meta,
      firstName:        firstName(meta.name),
      totalClasses:     st.totalClasses,
      totalBooked:      st.totalBooked,
      totalAttended:    st.totalAttended,
      totalNoShow:      st.totalNoShow,
      avgAttendance:    st.totalClasses > 0 ? st.totalAttended / st.totalClasses : 0,
      avgCapacityUsage: st.totalClasses > 0 ? st.capSum / st.totalClasses : 0,
      noShowRate:       st.totalBooked > 0 ? (st.totalNoShow / st.totalBooked) * 100 : 0,
      mostHandled:      topKey(st.byNameCount),
      mostPopular:      topKey(st.byNameAtt),
      classList:        [...st.classList].sort((a, b) => b.date.localeCompare(a.date)),
    };
  });
}

export function sortCoachStats(stats: CoachStat[], sortCol: CoachSortCol, sortDir: CoachSortDir): CoachStat[] {
  return [...stats].sort((a, b) => {
    let cmp = 0;
    switch (sortCol) {
      case "coach":    cmp = a.name.localeCompare(b.name); break;
      case "classes":  cmp = a.totalClasses - b.totalClasses; break;
      case "booked":   cmp = a.totalBooked - b.totalBooked; break;
      case "attended": cmp = a.totalAttended - b.totalAttended; break;
      case "noshow":   cmp = a.totalNoShow - b.totalNoShow; break;
      case "avgAtt":   cmp = a.avgAttendance - b.avgAttendance; break;
      case "cap":      cmp = a.avgCapacityUsage - b.avgCapacityUsage; break;
      case "nsRate":   cmp = a.noShowRate - b.noShowRate; break;
    }
    return sortDir === "asc" ? cmp : -cmp;
  });
}
