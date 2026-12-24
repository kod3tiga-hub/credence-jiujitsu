import { beltCompactLabel } from "@/lib/beltUtils";
import type { ReportColumn, ReportKpi, ReportTable } from "@/lib/reportExport";
import { attendanceRate, type CoachAttendanceRow } from "./coachAttendanceData";
import type { ClassRecord, CoachStat } from "./coachReportData";

// Figures

export type CoachTotals = {
  classes: number;
  booked: number;
  attended: number;
  noShow: number;
};

export const coachClassTotals = (classes: ClassRecord[]): CoachTotals => ({
  classes: classes.length,
  booked: classes.reduce((s, c) => s + c.booked, 0),
  attended: classes.reduce((s, c) => s + c.attended, 0),
  noShow: classes.reduce((s, c) => s + c.noShow, 0),
});

export type CoachAttendanceTotals = {
  assigned: number;
  attended: number;
  onTime: number;
  late: number;
  missed: number;
  hours: number;
  /** attended ÷ assigned, 0–100 */
  rate: number;
};

export function coachAttendanceTotals(rows: CoachAttendanceRow[]): CoachAttendanceTotals {
  const assigned = rows.reduce((s, r) => s + r.assigned_sessions, 0);
  const attended = rows.reduce((s, r) => s + r.attended, 0);
  return {
    assigned,
    attended,
    onTime: rows.reduce((s, r) => s + r.on_time, 0),
    late: rows.reduce((s, r) => s + r.late, 0),
    missed: rows.reduce((s, r) => s + r.missed, 0),
    hours: rows.reduce((s, r) => s + Number(r.hours_taught || 0), 0),
    rate: assigned > 0 ? (attended / assigned) * 100 : 0,
  };
}

// Tables

const PERFORMANCE_COLUMNS: ReportColumn[] = [
  { key: "coach", label: "Coach" },
  { key: "belt", label: "Belt" },
  { key: "specialization", label: "Specialty" },
  { key: "classes", label: "Classes", type: "int", total: "sum" },
  { key: "booked", label: "Booked", type: "int", total: "sum" },
  { key: "attended", label: "Attended", type: "int", total: "sum" },
  { key: "noShow", label: "No-shows", type: "int", total: "sum" },
  { key: "avgAttendance", label: "Avg attended / class", type: "decimal" },
  { key: "capacityUsage", label: "Capacity used %", type: "pct" },
  { key: "noShowRate", label: "No-show %", type: "pct" },
  { key: "mostHandled", label: "Most taught class" },
  { key: "status", label: "Status" },
];

export const coachPerformanceTable = (stats: CoachStat[]): ReportTable => ({
  title: "Coach Performance",
  note: "coaches with booked sessions in the period",
  columns: PERFORMANCE_COLUMNS,
  rows: stats.map((s) => ({
    coach: s.name,
    belt: beltCompactLabel(s.beltRank, s.beltDegree),
    specialization: s.specialization,
    classes: s.totalClasses,
    booked: s.totalBooked,
    attended: s.totalAttended,
    noShow: s.totalNoShow,
    avgAttendance: s.avgAttendance,
    capacityUsage: s.avgCapacityUsage * 100,
    noShowRate: s.noShowRate,
    mostHandled: s.mostHandled,
    status: s.isActive ? "Active" : "Inactive",
  })),
});

const ATTENDANCE_COLUMNS: ReportColumn[] = [
  { key: "coach", label: "Coach" },
  { key: "account", label: "Login" },
  { key: "assigned", label: "Assigned sessions", type: "int", total: "sum" },
  { key: "attended", label: "Checked in", type: "int", total: "sum" },
  { key: "onTime", label: "On time", type: "int", total: "sum" },
  { key: "late", label: "Late", type: "int", total: "sum" },
  { key: "missed", label: "Missed", type: "int", total: "sum" },
  { key: "rate", label: "Attendance %", type: "pct" },
  { key: "hours", label: "Hours taught", type: "decimal", total: "sum" },
];

export const coachAttendanceTable = (rows: CoachAttendanceRow[]): ReportTable => ({
  title: "Coach Attendance",
  note: "photo check-in per taught session; missed = no check-in once the session ended",
  columns: ATTENDANCE_COLUMNS,
  rows: rows.map((r) => ({
    coach: r.coach_name,
    account: r.is_linked ? "Linked" : "No coach account",
    assigned: r.assigned_sessions,
    attended: r.attended,
    onTime: r.on_time,
    late: r.late,
    missed: r.missed,
    rate: attendanceRate(r),
    hours: Number(r.hours_taught || 0),
  })),
});

export function coachKpiList(
  cur: { classes: CoachTotals; attendance: CoachAttendanceTotals; activeCoaches: number },
  prev: { classes: CoachTotals; attendance: CoachAttendanceTotals } | null,
): ReportKpi[] {
  return [
    { label: "Active coaches", value: cur.activeCoaches, type: "int" },
    { label: "Classes taught", value: cur.classes.classes, type: "int", previous: prev?.classes.classes },
    { label: "Students attended", value: cur.classes.attended, type: "int", previous: prev?.classes.attended },
    { label: "Coach check-in rate", value: cur.attendance.rate, type: "pct", previous: prev?.attendance.rate },
    { label: "Missed sessions", value: cur.attendance.missed, type: "int", previous: prev?.attendance.missed },
    { label: "Late check-ins", value: cur.attendance.late, type: "int", previous: prev?.attendance.late },
    { label: "Hours taught", value: cur.attendance.hours, type: "decimal", previous: prev?.attendance.hours },
  ];
}
