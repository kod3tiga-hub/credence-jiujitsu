import { format } from "date-fns";
import { DAYS_CONFIG, formatTime, isCancelledOnDate } from "./schedule-utils";
import { cancelledSlotBadge } from "./scheduleDeleteCopy";
import { trainingFormatLabel } from "@/lib/scheduleClassColors";
import { parseYmd } from "@/lib/format";
import type { ReportDocument, ReportFileFormat, ReportRow, ReportTable } from "@/lib/reportExport";
import type { SpecialCellItem } from "@/lib/specialClasses";
import type { ScheduleSlot, WeekDate } from "./scheduleTypes";

type ExportRow = ReportRow;

/** One session as the downloaded schedule lists it. */
interface ExportEntry {
  dow: number;
  dateStr: string | null;
  start: string;
  end: string;
  className: string;
  coaches: string;
  format: string;
  room: string;
  status: string;
  /** The special class's own label ("Seminar"), shown as a tag in the timetable. */
  badge: string;
  note: string;
}

export interface ScheduleExportInput {
  /** Slots exactly as the grid shows them (filters applied, special-class sessions removed). */
  slots: ScheduleSlot[];
  /** Special-class cards of the visible week (empty in the template). */
  specials: SpecialCellItem[];
  /** The visible week in This Week mode; null for the recurring template. */
  weekDates: WeekDate[] | null;
}

const dayOrder = (dow: number) => DAYS_CONFIG.findIndex((d) => d.dow === dow);
const dayName = (dow: number) => DAYS_CONFIG.find((d) => d.dow === dow)?.full ?? "";

function slotNote(slot: ScheduleSlot): string {
  if (slot.override_type === "added") return "Added this week";
  if (slot.override_type === "modified") return "Changed this week";
  return "";
}

function toEntries({ slots, specials, weekDates }: ScheduleExportInput): ExportEntry[] {
  const dateFor = (dow: number) => weekDates?.find((d) => d.dow === dow)?.dateStr ?? null;

  const fromSlots = slots.map<ExportEntry>((slot) => ({
    dow: slot.day_of_week,
    dateStr: slot.specific_date ?? dateFor(slot.day_of_week),
    start: formatTime(slot.start_time),
    end: formatTime(slot.end_time),
    className: slot.class_name || "Class",
    coaches: slot.coach_names?.filter(Boolean).join(" · ") || slot.coach_name || "",
    // Gi/No-Gi is a slot property; a slot without one has no label.
    format: trainingFormatLabel(slot.training_format ?? null) ?? "",
    room: slot.room || "",
    status: slot.is_cancelled ? cancelledSlotBadge(isCancelledOnDate(slot)) : "Active",
    badge: "",
    note: slotNote(slot),
  }));

  const fromSpecials = specials.map<ExportEntry>((item) => ({
    dow: item.dow,
    dateStr: item.dateStr,
    start: item.startTime,
    end: item.endTime,
    className: item.row.title || item.className,
    coaches: item.coachName,
    format: "",
    room: item.slot.room || "",
    status: "Active",
    badge: item.row.label || "Special Class",
    note: [item.row.label || "Special Class", item.row.title ? `as ${item.className}` : ""].filter(Boolean).join(" · "),
  }));

  return [...fromSlots, ...fromSpecials].sort(
    (a, b) => dayOrder(a.dow) - dayOrder(b.dow) || a.start.localeCompare(b.start) || a.className.localeCompare(b.className),
  );
}

/** Excel: one row per session, inactive ones included and marked. */
export function buildScheduleSessionsTable(input: ScheduleExportInput): ReportTable {
  const isWeek = input.weekDates !== null;
  return {
    title: "Sessions",
    emptyText: "No classes match the current view.",
    columns: [
      { key: "day", label: "Day" },
      ...(isWeek ? [{ key: "date", label: "Date", type: "date" as const }] : []),
      { key: "start", label: "Start" },
      { key: "end", label: "End" },
      { key: "className", label: "Class" },
      { key: "coach", label: "Coach" },
      { key: "format", label: "Format" },
      { key: "room", label: "Room" },
      { key: "status", label: "Status" },
      { key: "note", label: "Note" },
    ],
    rows: toEntries(input).map((entry) => ({
      day: dayName(entry.dow),
      date: entry.dateStr,
      start: entry.start,
      end: entry.end,
      className: entry.className,
      coach: entry.coaches,
      format: entry.format,
      room: entry.room,
      status: entry.status,
      note: entry.note,
    })),
  };
}

const dayKey = (dow: number) => `day${dow}`;

/**
 * PDF: a timetable - one row per start time, one column per day (Monday first),
 * so it reads like the grid on screen. Inactive slots are left out: it is the
 * schedule that actually runs.
 */
export function buildScheduleTimetableTable(input: ScheduleExportInput): ReportTable {
  const entries = toEntries(input).filter((entry) => entry.status === "Active");
  const times = Array.from(new Set(entries.map((entry) => entry.start))).sort();
  const header = (dow: number) => {
    const name = dayName(dow);
    const dateStr = input.weekDates?.find((d) => d.dow === dow)?.dateStr;
    return dateStr ? `${name} ${format(parseYmd(dateStr), "dd/MM")}` : name;
  };

  return {
    title: "Timetable",
    emptyText: "No classes match the current view.",
    columns: [
      { key: "time", label: "Time" },
      ...DAYS_CONFIG.map(({ dow }) => ({ key: dayKey(dow), label: header(dow) })),
    ],
    rows: times.map((time) => {
      const row: ExportRow = { time };
      DAYS_CONFIG.forEach(({ dow }) => {
        row[dayKey(dow)] = entries
          .filter((entry) => entry.start === time && entry.dow === dow)
          .map((entry) => [
            entry.badge ? `[${entry.badge}]` : "",
            entry.className + (entry.format ? ` (${entry.format})` : ""),
            `${entry.start} - ${entry.end}`,
            entry.coaches,
          ].filter(Boolean).join("\n"))
          .join("\n\n");
      });
      return row;
    }),
  };
}

/**
 * The document for a download: the session list for Excel (to sort and filter), the timetable for
 * PDF (to print). A week has real dates; the recurring template has no calendar period.
 */
export function buildScheduleReport(input: ScheduleExportInput, fileFormat: ReportFileFormat): ReportDocument {
  const { weekDates } = input;
  const table = fileFormat === "pdf" ? buildScheduleTimetableTable(input) : buildScheduleSessionsTable(input);
  return {
    title: "Class Schedule",
    period: weekDates?.length
      ? { from: weekDates[0].dateStr, to: weekDates[weekDates.length - 1].dateStr }
      : { from: null, to: null },
    ...(weekDates?.length ? {} : { periodLabel: "Recurring weekly template" }),
    tables: [table],
  };
}

export function scheduleExportFileName(weekDates: WeekDate[] | null): string {
  return weekDates?.length ? `schedule-week-${weekDates[0].dateStr}` : "schedule-template";
}

/** "credence-schedule-week-2026-09-28.xlsx", like every other report download. */
export function scheduleReportFileName(weekDates: WeekDate[] | null, fileFormat: ReportFileFormat): string {
  return `credence-${scheduleExportFileName(weekDates)}.${fileFormat}`;
}
