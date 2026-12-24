import { AUDIENCE_TAG_CLASS } from "@/lib/tagStyles";
import { cn } from "@/lib/utils";
import BeltAvatar from "@/components/shared/BeltAvatar";
import { SortIcon } from "@/components/shared/SortIcon";
import { RECORD_ROW_CLS, RecordRowLink, useRecordPathResolver } from "@/components/admin/RecordLink";
import { FROM_REPORT_STATE } from "@/lib/recordLinks";
import {
  beltText,
  type MemberAttendanceRow,
  type MemberAttendanceSortCol,
  type MemberAttendanceSortDir,
} from "./memberAttendanceData";

interface Props {
  rows: MemberAttendanceRow[];
  sortCol: MemberAttendanceSortCol;
  sortDir: MemberAttendanceSortDir;
  onSort: (col: MemberAttendanceSortCol) => void;
  formatDate: (value: string | null) => string;
}

const COLUMNS: { col: MemberAttendanceSortCol | null; label: string; numeric?: boolean }[] = [
  { col: "name",     label: "Member" },
  { col: null,       label: "Belt" },
  { col: "attended", label: "Attended", numeric: true },
  { col: "classes",  label: "Classes", numeric: true },
  { col: "last",     label: "Last Attended", numeric: true },
];

export default function MemberAttendanceTableView({ rows, sortCol, sortDir, onSort, formatDate }: Props) {
  const pathOf = useRecordPathResolver();
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[680px]">
        <thead className="bg-muted/50">
          <tr className="border-b border-accent/20">
            {COLUMNS.map((c) => (
              <th
                key={c.label}
                onClick={c.col ? () => onSort(c.col as MemberAttendanceSortCol) : undefined}
                className={cn(
                  "p-3 font-black text-xs",
                  c.numeric ? "text-right" : "text-left",
                  c.col && "cursor-pointer select-none hover:text-foreground",
                )}
              >
                <span className="inline-flex items-center">
                  {c.label}
                  {c.col && <SortIcon col={c.col} sortCol={sortCol} sortDir={sortDir} />}
                </span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr
              key={row.id}
              data-help="report-member-attendance-row"
              className={cn("border-b border-accent/10", pathOf({ type: "member", id: row.id }) && RECORD_ROW_CLS)}
            >
              <td data-help-private className="p-3">
                <div className="flex items-center gap-3 min-w-0">
                  <BeltAvatar
                    imageUrl={row.avatarUrl || undefined}
                    beltRank={row.beltRank || "white"}
                    stripes={row.beltStripes}
                    size="xs"
                    name={row.name}
                    division={row.memberType === "child" ? "kids" : "adult"}
                  />
                  <p className="text-sm font-bold truncate max-w-[220px] flex items-center gap-1.5">
                    <RecordRowLink to={{ type: "member", id: row.id }} state={FROM_REPORT_STATE} className="truncate">{row.name}</RecordRowLink>
                    {row.memberType === "child" && (
                      <span className={cn("shrink-0 rounded border px-1.5 py-0.5 text-[10px] font-semibold", AUDIENCE_TAG_CLASS.kids)}>Kids</span>
                    )}
                  </p>
                </div>
              </td>
              <td className="p-3 text-sm text-muted-foreground whitespace-nowrap">{beltText(row.beltRank, row.beltStripes)}</td>
              <td className="p-3 text-sm text-right text-foreground font-semibold tabular-nums">{row.attended}</td>
              <td className="p-3 text-sm text-right text-muted-foreground tabular-nums">{row.classCount}</td>
              <td className="p-3 text-sm text-right text-muted-foreground tabular-nums whitespace-nowrap">{formatDate(row.lastAttended)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
