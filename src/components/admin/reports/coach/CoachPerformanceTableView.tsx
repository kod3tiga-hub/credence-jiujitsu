import { cn } from "@/lib/utils";
import { beltCompactLabel } from "@/lib/beltUtils";
import BeltAvatar from "@/components/shared/BeltAvatar";
import { SortIcon } from "@/components/shared/SortIcon";
import { RecordLink } from "@/components/admin/RecordLink";
import { pct, type CoachStat, type CoachSortCol, type CoachSortDir } from "./coachReportData";

const COLUMNS: { col: CoachSortCol | null; label: string; right: boolean }[] = [
  { col: "coach",    label: "Coach",        right: false },
  { col: null,       label: "Specialty",    right: false },
  { col: "classes",  label: "Classes",      right: true  },
  { col: "booked",   label: "Booked",       right: true  },
  { col: "attended", label: "Att.",         right: true  },
  { col: "noshow",   label: "No-show",      right: true  },
  { col: "avgAtt",   label: "Avg att.",     right: true  },
  { col: "cap",      label: "Cap. usage",   right: true  },
  { col: "nsRate",   label: "No-show %",    right: true  },
  { col: null,       label: "Most handled", right: false },
  { col: null,       label: "Status",       right: false },
];

interface Props {
  rows: CoachStat[];
  sortCol: CoachSortCol;
  sortDir: CoachSortDir;
  onSort: (col: CoachSortCol) => void;
  selectedCoachId: string | null;
  onSelectCoach: (id: string | null) => void;
}

export default function CoachPerformanceTableView({ rows, sortCol, sortDir, onSort, selectedCoachId, onSelectCoach }: Props) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[1040px]">
        <thead className="bg-muted/50 sticky top-0 z-10">
          <tr className="border-b border-accent/20">
            {COLUMNS.map(({ col, label, right }) => (
              <th
                key={label}
                onClick={col ? () => onSort(col) : undefined}
                className={cn(
                  "p-3 font-black text-xs whitespace-nowrap",
                  right ? "text-right" : "text-left",
                  col && "cursor-pointer select-none hover:text-foreground transition-colors",
                )}
              >
                <span className="inline-flex items-center">
                  {label}
                  {col && <SortIcon col={col} sortCol={sortCol} sortDir={sortDir} />}
                </span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const selected = row.id === selectedCoachId;
            return (
              <tr
                key={row.id}
                data-help="report-coach-row"
                data-help-current={selected ? "" : undefined}
                data-state={selected ? "selected" : undefined}
                onClick={() => onSelectCoach(selected ? null : row.id)}
                className={cn(
                  "border-b border-accent/10 cursor-pointer transition-colors",
                  selected ? "bg-accent/10" : "hover:bg-muted/20",
                )}
              >
                <td className="p-3 whitespace-nowrap">
                  <div className="flex items-center gap-2.5">
                    <BeltAvatar size="xs" imageUrl={row.photo ?? undefined} beltRank={row.beltRank} stripes={row.beltDegree} name={row.name} />
                    <div className="min-w-0">
                      {/* The row opens the in-page panel; the name opens Coach Detail. */}
                      <p className="text-sm font-bold leading-tight truncate">
                        <RecordLink to={{ type: "coach", id: row.missing ? null : row.id }}>{row.name}</RecordLink>
                      </p>
                      <p className="text-[10px] text-muted-foreground">{beltCompactLabel(row.beltRank, row.beltDegree)}</p>
                    </div>
                  </div>
                </td>
                <td className="p-3">
                  <span className="inline-block rounded-full bg-accent/10 text-accent text-[10px] font-semibold px-2 py-0.5 whitespace-nowrap">
                    {row.specialization}
                  </span>
                </td>
                <td className="p-3 text-right text-sm font-bold tabular-nums">{row.totalClasses}</td>
                <td className="p-3 text-right text-sm text-muted-foreground tabular-nums">{row.totalBooked}</td>
                <td className="p-3 text-right text-sm text-accent font-bold tabular-nums">{row.totalAttended}</td>
                <td className={cn("p-3 text-right text-sm tabular-nums", row.totalNoShow > 0 ? "text-amber-400" : "text-muted-foreground/40")}>{row.totalNoShow}</td>
                <td className="p-3 text-right text-sm tabular-nums">{row.avgAttendance.toFixed(1)}</td>
                <td className={cn("p-3 text-right text-sm font-bold tabular-nums", row.avgCapacityUsage >= 0.8 ? "text-accent" : row.avgCapacityUsage >= 0.5 ? "text-amber-400" : "text-muted-foreground")}>{pct(row.avgCapacityUsage)}</td>
                <td className={cn("p-3 text-right text-sm tabular-nums", row.noShowRate >= 15 ? "text-red-400" : "text-muted-foreground")}>{row.noShowRate.toFixed(1)}%</td>
                <td className="p-3 text-sm text-muted-foreground whitespace-nowrap">{row.mostHandled}</td>
                <td className="p-3">
                  <span className={cn(
                    "inline-block rounded-full text-[10px] font-semibold px-2 py-0.5",
                    row.isActive ? "bg-accent/15 text-accent" : "bg-muted text-muted-foreground",
                  )}>
                    {row.isActive ? "Active" : "Inactive"}
                  </span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
