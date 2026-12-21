import { classLevelLabel } from "@/lib/classLevel";
import { addDays, formatYmd, parseYmd } from "@/lib/format";
import { jakartaTime } from "@/lib/portalFormat";
import type { ReportColumn, ReportDocument, ReportKpi, ReportPeriod, ReportTable } from "@/lib/reportExport";
import { beltText } from "@/components/admin/reports/members/memberAttendanceData";
import { sessionPhotoKey } from "@/lib/sessionPhotoRules";
import { formatSessionTime, isEmptySession, listedSessions, SESSION_STATUS_OPTIONS, type SessionRow, type SessionStatusFilter } from "./classSessionsData";
import type { SessionAttendee } from "./classSessionAttendees";

// Figures

export type ClassKpis = {
  sessions: number;
  bookings: number;
  attended: number;
  noShow: number;
  cancelled: number;
  /** attended ÷ booked, 0–100 */
  attendanceRate: number;
  /** no-shows ÷ booked, 0–100 */
  noShowRate: number;
  avgBookings: number;
  /** mean capacity use of sessions that have a capacity, 0–100 */
  avgCapPct: number;
  /** sessions that have a capacity - 0 means "capacity used" has nothing to measure */
  cappedSessions: number;
  /** sessions with nobody booked */
  emptySessions: number;
};

export function classKpis(sessions: SessionRow[]): ClassKpis {
  const n = sessions.length;
  const bookings = sessions.reduce((s, r) => s + r.booked, 0);
  const attended = sessions.reduce((s, r) => s + r.attended, 0);
  const noShow = sessions.reduce((s, r) => s + r.noShow, 0);
  const cancelled = sessions.reduce((s, r) => s + r.cancelled, 0);
  const capped = sessions.filter((r) => r.capacity > 0);
  return {
    sessions: n,
    bookings,
    attended,
    noShow,
    cancelled,
    attendanceRate: bookings > 0 ? (attended / bookings) * 100 : 0,
    noShowRate: bookings > 0 ? (noShow / bookings) * 100 : 0,
    avgBookings: n > 0 ? bookings / n : 0,
    avgCapPct: capped.length > 0 ? capped.reduce((s, r) => s + r.capPct, 0) / capped.length : 0,
    cappedSessions: capped.length,
    emptySessions: sessions.filter((r) => r.booked === 0).length,
  };
}

export type ClassSummary = {
  name: string;
  sessions: number;
  booked: number;
  attended: number;
  noShow: number;
  avgBookings: number;
  attendanceRate: number;
  noShowRate: number;
  avgCapPct: number;
};

/** One row per class, busiest first. */
export function summarizeByClass(sessions: SessionRow[]): ClassSummary[] {
  const groups = new Map<string, SessionRow[]>();
  for (const s of sessions) {
    const list = groups.get(s.className) ?? [];
    list.push(s);
    groups.set(s.className, list);
  }
  return [...groups.entries()]
    .map(([name, rows]) => {
      const k = classKpis(rows);
      return {
        name,
        sessions: k.sessions,
        booked: k.bookings,
        attended: k.attended,
        noShow: k.noShow,
        avgBookings: k.avgBookings,
        attendanceRate: k.attendanceRate,
        noShowRate: k.noShowRate,
        avgCapPct: k.avgCapPct,
      };
    })
    .sort((a, b) => b.booked - a.booked || a.name.localeCompare(b.name));
}

export type WeekSummary = {
  from: string;
  to: string;
  sessions: number;
  booked: number;
  attended: number;
  noShow: number;
  attendanceRate: number;
};

/**
 * One row per ISO week (Monday → Sunday) of the period, oldest first - the By Week table of the
 * recap file, since a monthly recap reads naturally week by week. Every week of the period gets a
 * row, a week with no session included; the first and last week are cut to the period, so the rows
 * add up to the period's totals.
 */
export function summarizeByWeek(sessions: SessionRow[], period: ReportPeriod): WeekSummary[] {
  if (!period.from || !period.to || period.from > period.to) return [];
  const out: WeekSummary[] = [];
  let start = parseYmd(period.from);
  while (formatYmd(start) <= period.to) {
    const daysToSunday = (7 - start.getDay()) % 7; // getDay(): Sunday = 0
    const sunday = formatYmd(addDays(start, daysToSunday));
    const from = formatYmd(start);
    const to = sunday < period.to ? sunday : period.to;
    const k = classKpis(sessions.filter((s) => s.bookingDate >= from && s.bookingDate <= to));
    out.push({ from, to, sessions: k.sessions, booked: k.bookings, attended: k.attended, noShow: k.noShow, attendanceRate: k.attendanceRate });
    start = addDays(parseYmd(sunday), 1);
  }
  return out;
}

/**
 * Photo counts per report row (`SessionRow.key`). The photo read is keyed `sessionPhotoKey()`
 * (date first); sessions without photos are left out.
 */
export function photoCountsBySession(sessions: SessionRow[], counts: Map<string, number> | undefined): Map<string, number> {
  const out = new Map<string, number>();
  for (const s of sessions) {
    const n = counts?.get(sessionPhotoKey({ session_date: s.bookingDate, schedule_id: s.scheduleId })) ?? 0;
    if (n > 0) out.set(s.key, n);
  }
  return out;
}

// Tables

export const CLASS_SESSION_COLUMNS: ReportColumn[] = [
  { key: "date", label: "Date", type: "date" },
  { key: "time", label: "Time" },
  { key: "class", label: "Class" },
  { key: "level", label: "Level" },
  { key: "coach", label: "Coach" },
  { key: "capacity", label: "Capacity", type: "int" },
  { key: "booked", label: "Booked", type: "int", total: "sum" },
  { key: "attended", label: "Attended", type: "int", total: "sum" },
  { key: "noShow", label: "No-shows", type: "int", total: "sum" },
  { key: "cancelled", label: "Cancelled", type: "int", total: "sum" },
  { key: "attPct", label: "Attendance %", type: "pct", total: "avg" },
  { key: "capPct", label: "Capacity used %", type: "pct", total: "avg" },
];

export const classSessionRows = (sessions: SessionRow[]) =>
  sessions.map((s) => ({
    date: s.bookingDate,
    time: formatSessionTime(s.startTime),
    class: s.className,
    level: s.skillLevel ? classLevelLabel(s.skillLevel) : "",
    coach: s.coachNames.join(" · "),
    capacity: s.capacity > 0 ? s.capacity : null,
    booked: s.booked,
    attended: s.attended,
    noShow: s.noShow,
    cancelled: s.cancelled,
    attPct: s.attPct,
    capPct: s.capacity > 0 ? s.capPct : null,
  }));

/**
 * With `photoCounts` (the Per Session page) the table gains a
 * Photos count per session. Only the count: the photos sit in a private bucket whose links die
 * after 5 minutes, so a link in a file would not open.
 */
export const classSessionsTable = (sessions: SessionRow[], photoCounts?: Map<string, number> | null): ReportTable => ({
  title: "Sessions",
  note: "capacity left empty = unlimited",
  columns: photoCounts ? [...CLASS_SESSION_COLUMNS, { key: "photos", label: "Photos", type: "int", total: "sum" }] : CLASS_SESSION_COLUMNS,
  rows: photoCounts
    ? classSessionRows(sessions).map((r, i) => ({ ...r, photos: photoCounts.get(sessions[i].key) ?? 0 }))
    : classSessionRows(sessions),
});

const ATTENDEE_TYPE: Record<SessionAttendee["kind"], string> = { adult: "Adult", child: "Child", coach: "Coach" };

/** One row per member per session - who trained in each class, for the owner's recap. */
export const classAttendanceTable = (sessions: SessionRow[], attendees: Map<string, SessionAttendee[]>): ReportTable => ({
  title: "Attendance",
  note: "one row per person who attended a session",
  columns: [
    { key: "date", label: "Date", type: "date" },
    { key: "time", label: "Time" },
    { key: "class", label: "Class" },
    { key: "coach", label: "Coach" },
    { key: "member", label: "Member" },
    { key: "belt", label: "Belt" },
    { key: "checkIn", label: "Check-in" },
    { key: "type", label: "Type" },
  ],
  rows: sessions.flatMap((s) =>
    (attendees.get(s.key) ?? []).map((a) => ({
      date: s.bookingDate,
      time: formatSessionTime(s.startTime),
      class: s.className,
      coach: s.coachNames.join(" · "),
      member: a.name,
      belt: beltText(a.beltRank, a.beltStripes),
      checkIn: a.checkedInAt ? jakartaTime(a.checkedInAt) : "",
      type: ATTENDEE_TYPE[a.kind],
    })),
  ),
});

export const classSummaryTable = (sessions: SessionRow[]): ReportTable => ({
  title: "By Class",
  columns: [
    { key: "name", label: "Class" },
    { key: "sessions", label: "Sessions", type: "int", total: "sum" },
    { key: "booked", label: "Bookings", type: "int", total: "sum" },
    { key: "attended", label: "Attended", type: "int", total: "sum" },
    { key: "noShow", label: "No-shows", type: "int", total: "sum" },
    { key: "avgBookings", label: "Avg bookings / session", type: "decimal" },
    { key: "attendanceRate", label: "Attendance %", type: "pct" },
    { key: "noShowRate", label: "No-show %", type: "pct" },
    { key: "avgCapPct", label: "Capacity used %", type: "pct" },
  ],
  rows: summarizeByClass(sessions),
});

export const classWeekTable = (sessions: SessionRow[], period: ReportPeriod): ReportTable => ({
  title: "By Week",
  note: "Monday to Sunday; the first and last week are cut to the period",
  columns: [
    { key: "from", label: "From", type: "date" },
    { key: "to", label: "To", type: "date" },
    { key: "sessions", label: "Sessions", type: "int", total: "sum" },
    { key: "booked", label: "Bookings", type: "int", total: "sum" },
    { key: "attended", label: "Attended", type: "int", total: "sum" },
    { key: "noShow", label: "No-shows", type: "int", total: "sum" },
    { key: "attendanceRate", label: "Attendance %", type: "pct" },
  ],
  rows: summarizeByWeek(sessions, period),
});

export function classKpiList(current: ClassKpis, previous: ClassKpis | null): ReportKpi[] {
  return [
    { label: "Sessions", value: current.sessions, type: "int", previous: previous?.sessions },
    { label: "Bookings", value: current.bookings, type: "int", previous: previous?.bookings },
    { label: "Attended", value: current.attended, type: "int", previous: previous?.attended },
    { label: "Attendance rate", value: current.attendanceRate, type: "pct", previous: previous?.attendanceRate },
    { label: "No-shows", value: current.noShow, type: "int", previous: previous?.noShow },
    { label: "Avg bookings / session", value: current.avgBookings, type: "decimal", previous: previous?.avgBookings },
    { label: "Capacity used", value: current.avgCapPct, type: "pct", previous: previous?.avgCapPct },
  ];
}

export function buildClassReportDocument(input: {
  sessions: SessionRow[];
  previousSessions: SessionRow[] | null;
  period: ReportPeriod;
  comparedWith: ReportPeriod | null;
  filters: { label: string; value: string }[];
  insights?: string[];
}): ReportDocument {
  const current = classKpis(input.sessions);
  const previous = input.previousSessions ? classKpis(input.previousSessions) : null;
  return {
    title: "Class Report",
    period: input.period,
    comparedWith: input.comparedWith,
    filters: input.filters,
    kpis: classKpiList(current, previous),
    insights: input.insights,
    tables: [classSummaryTable(input.sessions), classSessionsTable(input.sessions)],
  };
}

/**
 * The Per Session Report file - the class recap.
 * One builder for the page's Download and the Dashboard's *Download last month's recap*, so both
 * hand the owner the same document.
 *
 * `sessions` are every session the Class / Coach / Level filters keep: the KPIs and the By Class
 * and By Week tables count all of them. The Sessions and Attendance tables follow the Status filter and
 * *Show empty sessions* (`listedSessions`), like the screen.
 * `previousSessions` (the comparison period, same filters) adds the ▲▼ base to each KPI.
 */
export function buildPerSessionReportDocument(input: {
  sessions: SessionRow[];
  previousSessions: SessionRow[] | null;
  period: ReportPeriod;
  comparedWith: ReportPeriod | null;
  filters: { label: string; value: string }[];
  showEmpty: boolean;
  /** The Status filter; the Sessions / Attendance tables list what it keeps. Default: all. */
  status?: SessionStatusFilter;
  attendees: Map<string, SessionAttendee[]>;
  photoCounts: Map<string, number> | null;
}): ReportDocument {
  const { sessions, previousSessions } = input;
  const listed = listedSessions(sessions, input.status ?? "all", input.showEmpty);
  return {
    title: "Per Session Report",
    period: input.period,
    comparedWith: previousSessions ? input.comparedWith : null,
    filters: input.filters,
    kpis: [
      ...classKpiList(classKpis(sessions), previousSessions ? classKpis(previousSessions) : null),
      {
        label: "Sessions with no attendance",
        value: sessions.filter(isEmptySession).length,
        type: "int",
        previous: previousSessions?.filter(isEmptySession).length,
      },
      { label: "Bookings not checked in", value: sessions.reduce((n, s) => n + s.notCheckedIn, 0), type: "int" },
    ],
    tables: [
      classSummaryTable(sessions),
      classWeekTable(sessions, input.period),
      classSessionsTable(listed, input.photoCounts),
      classAttendanceTable(listed, input.attendees),
    ],
  };
}

/** The Class / Coach / Level filters a page has narrowed to, for the file header. */
export function classFilterList(f: { filterClass: string; filterCoach: string; filterLevel: string; status?: SessionStatusFilter }) {
  const out: { label: string; value: string }[] = [];
  if (f.filterClass !== "all") out.push({ label: "Class", value: f.filterClass });
  if (f.filterCoach !== "all") out.push({ label: "Coach", value: f.filterCoach });
  if (f.filterLevel !== "all") out.push({ label: "Level", value: classLevelLabel(f.filterLevel) });
  if (f.status && f.status !== "all") {
    out.push({ label: "Status", value: SESSION_STATUS_OPTIONS.find((o) => o.value === f.status)?.label ?? f.status });
  }
  return out;
}
