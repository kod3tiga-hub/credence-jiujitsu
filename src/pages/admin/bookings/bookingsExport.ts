// What the Bookings download contains (pure, no page state).
// The page hands these documents to `downloadReport()` (Excel or PDF).
import { beltCompactLabel, beltName, type BeltColor } from "@/lib/beltUtils";
import type { ReportDocument, ReportPeriod } from "@/lib/reportExport";
import {
  WEEKDAY_OPTIONS,
  classGroupHeading,
  inferTypeGroup,
  startHourLabel,
  statusLabel,
  typeLabel,
  type BeltFilter,
  type BookingRow,
  type BookingSourceFilter,
  type ClassGroup,
  type StatusFilter,
} from "./bookingsListHelpers";

/** `getPresetRange("all_time")` starts here; it is not a real start date, so the file says "All time". */
const ALL_TIME_FROM = "2000-01-01";

export interface BookingFilterState {
  /** Only the Full List has one that narrows the rows - pass "" for By Class. */
  search: string;
  belt: BeltFilter;
  coach: string;
  /** The class-name filter ("All Classes" when "all"). */
  type: string;
  source: BookingSourceFilter;
  status: StatusFilter;
  /** The Full List's Day and Start time filters; left out by By Class. */
  day?: string;
  hour?: string;
}

const STATUS_FILTER_LABEL: Record<Exclude<StatusFilter, "all">, string> = {
  active_only: "Active only",
  not_checked_in: "Not Yet Check In",
  checked_in: "Checked In",
  cancelled: "Cancelled",
};

const SOURCE_FILTER_LABEL: Record<Exclude<BookingSourceFilter, "all">, string> = {
  self: "By User",
  manual: "Manual (By Admin)",
};

/** The filters that narrow the data, worded as the filter bar words them. */
export function bookingExportFilters(state: BookingFilterState): { label: string; value: string }[] {
  const out: { label: string; value: string }[] = [];
  const search = state.search.trim();
  if (search) out.push({ label: "Search", value: search });
  if (state.belt !== "all") out.push({ label: "Belt", value: beltName(state.belt as BeltColor) });
  if (state.coach !== "all") out.push({ label: "Coach", value: state.coach });
  if (state.type !== "all") out.push({ label: "Class", value: state.type });
  if (state.source !== "all") out.push({ label: "Source", value: SOURCE_FILTER_LABEL[state.source] });
  if (state.status !== "all") out.push({ label: "Status", value: STATUS_FILTER_LABEL[state.status] });
  const day = WEEKDAY_OPTIONS.find((o) => o.value === state.day);
  if (day) out.push({ label: "Day", value: day.label });
  if (state.hour && state.hour !== "all") out.push({ label: "Start time", value: startHourLabel(state.hour) });
  return out;
}

/** By Class lists one day's sessions, so the period is that day. */
export function buildByClassReport(
  groups: ClassGroup[],
  day: string,
  filters: { label: string; value: string }[],
): ReportDocument {
  return {
    title: "Bookings by Class",
    period: { from: day, to: day },
    filters,
    tables: [{
      title: "Classes",
      emptyText: "No classes match the current filters.",
      columns: [
        { key: "date", label: "Date", type: "date" },
        { key: "className", label: "Class" },
        { key: "coach", label: "Coach" },
        { key: "type", label: "Type" },
        { key: "booked", label: "Booked", type: "int", total: "sum" },
        { key: "capacity", label: "Capacity", type: "int" },
        { key: "fillRate", label: "Fill rate", type: "pct" },
        { key: "pending", label: "Pending", type: "int", total: "sum" },
      ],
      rows: groups.map((group) => ({
        date: group.occurrence_date,
        // A special class reads as on screen: its title, with its label ("Class Takeover").
        className: group.special ? `${classGroupHeading(group)} (${group.special.label})` : group.class_name,
        coach: group.coach_name,
        type: typeLabel(group.type_group),
        booked: group.booked,
        // 0 = unlimited: no capacity and no fill rate to report.
        capacity: group.capacity > 0 ? group.capacity : null,
        fillRate: group.capacity > 0 ? group.fillRate : null,
        pending: group.pendingCount,
      })),
    }],
  };
}

/** The Full List: one row per booking in the chosen range, in the order the table shows them. */
export function buildFullListReport(
  rows: BookingRow[],
  range: { from: string; to: string },
  filters: { label: string; value: string }[],
): ReportDocument {
  const period: ReportPeriod = range.from === ALL_TIME_FROM ? { from: null, to: null } : range;
  return {
    title: "Bookings · Full List",
    period,
    filters,
    tables: [{
      title: "Bookings",
      emptyText: "No bookings match the current filters.",
      columns: [
        { key: "date", label: "Date", type: "date" },
        { key: "member", label: "Member" },
        { key: "email", label: "Email" },
        { key: "belt", label: "Belt" },
        { key: "className", label: "Class" },
        { key: "type", label: "Type" },
        { key: "coach", label: "Coach" },
        { key: "status", label: "Status" },
      ],
      rows: rows.map((row) => ({
        date: row.booking_date,
        // A child member has no email: the file names the child as one and the guardian.
        member: row.is_child ? `${row.user_name} (Child${row.guardian_name ? ` · Guardian: ${row.guardian_name}` : ""})` : row.user_name,
        email: row.user_email,
        belt: beltCompactLabel(row.user_belt_rank, row.user_belt_stripes),
        className: row.class_name,
        type: typeLabel(inferTypeGroup(row.class_type, row.class_name)),
        coach: row.coach_name,
        status: statusLabel(row.status),
      })),
    }],
  };
}
