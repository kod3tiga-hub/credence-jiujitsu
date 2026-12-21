import { cn } from "@/lib/utils";
import { SortIcon } from "@/components/shared/SortIcon";
import { RecordLink } from "@/components/admin/RecordLink";
import {
  attendanceRate,
  type CoachAttendanceRow,
  type CoachAttendanceSortCol,
  type CoachAttendanceSortDir,
} from "./coachAttendanceData";

interface Props {
  rows: CoachAttendanceRow[];
  sortCol: CoachAttendanceSortCol;
  sortDir: CoachAttendanceSortDir;
  onSort: (col: CoachAttendanceSortCol) => void;
}

const COLUMNS: { col: CoachAttendanceSortCol; label: string; numeric?: boolean }[] = [
  { col: "coach",    label: "Coach" },
  { col: "assigned", label: "Assigned", numeric: true },
  { col: "attended", label: "Attended", numeric: true },
  { col: "on_time",  label: "On Time",  numeric: true },
  { col: "late",     label: "Late",     numeric: true },
  { col: "missed",   label: "Missed",   numeric: true },
  { col: "hours",    label: "Hours Taught", numeric: true },
];

export default function CoachAttendanceTableView({ rows, sortCol, sortDir, onSort }: Props) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[820px]">
        <thead className="bg-muted/50">
          <tr className="border-b border-accent/20">
            {COLUMNS.map((c) => (
              <th
                key={c.col}
                onClick={() => onSort(c.col)}
                className={cn(
                  "p-3 font-black text-xs cursor-pointer select-none hover:text-foreground",
                  c.numeric ? "text-right" : "text-left",
                )}
              >
                <span className="inline-flex items-center">
                  {c.label}
                  <SortIcon col={c.col} sortCol={sortCol} sortDir={sortDir} />
                </span>
              </th>
            ))}
            <th className="text-right p-3 font-black text-xs">Attendance</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.coach_id} className="border-b border-accent/10 hover:bg-muted/20">
              <td className="p-3 text-sm">
                <RecordLink to={{ type: "coach", id: row.coach_id }} className="font-semibold text-foreground">{row.coach_name}</RecordLink>
                {!row.is_linked && (
                  <span className="ml-2 rounded-full border border-border bg-muted px-2 py-0.5 text-[10px] font-semibold text-muted-foreground">
                    No coach account
                  </span>
                )}
              </td>
              <td className="p-3 text-sm text-right text-muted-foreground tabular-nums">{row.assigned_sessions}</td>
              <td className="p-3 text-sm text-right text-muted-foreground tabular-nums">{row.attended}</td>
              <td className="p-3 text-sm text-right tabular-nums text-green-500">{row.on_time}</td>
              <td className="p-3 text-sm text-right tabular-nums text-amber-500">{row.late}</td>
              <td className="p-3 text-sm text-right tabular-nums text-destructive">{row.missed}</td>
              <td className="p-3 text-sm text-right text-muted-foreground tabular-nums">{row.hours_taught.toFixed(1)}</td>
              <td className="p-3 text-sm text-right text-foreground tabular-nums">
                {attendanceRate(row).toFixed(0)}%
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
