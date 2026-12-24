import { SPECIAL_CLASS_TAG_CLS } from "@/lib/specialClasses";
import { Pencil, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatTime } from "./schedule-utils";
import { specialBookingLine, specialDisplayLabel, type SpecialCellItem } from "@/lib/specialClasses";
import { SessionStatusChip } from "@/components/admin/SessionStatusChip";
import { SESSION_TIMING_LABEL, type SessionTiming } from "@/lib/sessionTiming";

interface Props {
  item: SpecialCellItem;
  onEdit: (item: SpecialCellItem) => void;
  onRemove: (item: SpecialCellItem) => void;
  /** Past cells are read-only, like every other card in the grid. */
  readOnly?: boolean;
  /** DELETE is admin-only in this app, so a sub-admin is not offered Remove. */
  canRemove?: boolean;
  /**
   * `cell` = the week-grid card: sized to the cell like a class card, actions on hover.
   * `row` = the phone list: a full row with its actions always visible.
   */
  variant?: "cell" | "row";
  /** This Week: where the session stands against the clock (In progress / Ended chip). */
  timing?: SessionTiming;
}

/** Who books this session: the class it takes over, the class it books as, or anyone. */
const bookingLine = (item: SpecialCellItem): string => specialBookingLine(item.kind, item.className);

/**
 * A special class in a week-grid cell. It stands in for the session's own card, so the
 * cell shows one thing: what is actually happening that date.
 */
export default function SpecialClassCard({ item, onEdit, onRemove, readOnly, canRemove = true, variant = "cell", timing }: Props) {
  const label = specialDisplayLabel(item.row);
  const timingChip = timing && timing !== "upcoming" ? (
    <SessionStatusChip
      size={variant === "row" ? "sm" : "xs"}
      tone={timing === "in_progress" ? "live" : "ended"}
      label={SESSION_TIMING_LABEL[timing]}
      className="ml-auto"
    />
  ) : null;
  const time = `${formatTime(item.startTime)} - ${formatTime(item.endTime)}`;

  if (variant === "row") {
    return (
      <div data-help="schedule-special-card" className={cn("rounded-md border border-orange-500 bg-orange-500/10 p-3", timing === "ended" && "opacity-60")}>
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <div className="h-2 w-2 shrink-0 rounded-full bg-orange-500" />
              <span className="truncate text-sm font-bold">{item.row.title}</span>
              <span className={cn("shrink-0 rounded-full px-1.5 text-[10px] font-semibold", SPECIAL_CLASS_TAG_CLS)}>
                {label}
              </span>
              {timingChip}
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              {[item.coachName, time].filter(Boolean).join(" • ")}
            </p>
            <p className="text-xs text-muted-foreground">{bookingLine(item)}</p>
          </div>
          {!readOnly && (
            <div className="flex shrink-0 gap-0.5">
              <button type="button" onClick={() => onEdit(item)} className="rounded p-1.5 hover:bg-background/50" aria-label="Edit special class">
                <Pencil className="h-3.5 w-3.5" />
              </button>
              {canRemove && (
                <button type="button" onClick={() => onRemove(item)} className="rounded p-1.5 text-destructive hover:bg-destructive/20" aria-label="Remove special class">
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div
      data-help="schedule-special-card"
      className={cn(
        "group relative flex h-full min-h-0 flex-1 flex-col justify-center overflow-hidden rounded border border-orange-500 bg-orange-500/15 px-1.5 py-1 text-[10px] transition-all hover:shadow-md",
        !readOnly && "cursor-pointer",
        timing === "ended" && "opacity-60",
      )}
      onClick={readOnly ? undefined : () => onEdit(item)}
      title={`${label}: ${item.row.title} · ${bookingLine(item)}`}
    >
      <div className="flex min-w-0 items-center gap-1">
        <div className="h-1.5 w-1.5 shrink-0 rounded-full bg-orange-500" />
        <span className="min-w-0 truncate font-bold leading-tight">{item.row.title}</span>
        <span className={cn("shrink-0 rounded-sm px-1 text-[8px] font-bold uppercase leading-[14px] tracking-wide", SPECIAL_CLASS_TAG_CLS)}>
          {label}
        </span>
        {timingChip}
      </div>
      {item.coachName && <p className="mt-0.5 truncate text-[11px] leading-tight">{item.coachName}</p>}
      <p className="whitespace-nowrap text-[11px] leading-tight">{time}</p>

      {/* Quick actions - hover only, like a class card; hidden for past cells */}
      {!readOnly && (
        <div
          className="absolute right-1 top-1 z-20 hidden items-center gap-0.5 rounded-md border border-border/70 bg-popover/95 p-0.5 text-popover-foreground shadow-lg backdrop-blur-sm group-hover:flex"
          onClick={(e) => e.stopPropagation()}
        >
          <button type="button" onClick={() => onEdit(item)} className="rounded p-1 hover:bg-muted" title="Edit">
            <Pencil className="h-3.5 w-3.5" />
          </button>
          {canRemove && (
            <button type="button" onClick={() => onRemove(item)} className="rounded p-1 text-destructive hover:bg-destructive/20" title="Remove">
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      )}
    </div>
  );
}
