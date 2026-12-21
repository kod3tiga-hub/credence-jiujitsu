import { AlertTriangle } from "lucide-react";
import { specialDisplayLabel, type SpecialClassRow } from "@/lib/specialClasses";
import { formatDate } from "@/lib/format";

interface Props {
  rows: SpecialClassRow[];
  onEdit: (row: SpecialClassRow) => void;
  onRemove: (row: SpecialClassRow) => void;
  /** DELETE is admin-only in this app, so a sub-admin is not offered Remove. */
  canRemove?: boolean;
}

/**
 * A special class whose session no longer runs that date - the class was switched off,
 * or that date was cancelled - has no cell to sit in. It is listed here instead of
 * disappearing, so it can still be edited or removed.
 */
export default function HiddenSpecialClassesNotice({ rows, onEdit, onRemove, canRemove = true }: Props) {
  if (rows.length === 0) return null;

  return (
    <div data-help="schedule-hidden-specials" className="rounded-xl border border-amber-500/40 bg-amber-500/5 px-4 py-3 space-y-2">
      <div className="flex items-center gap-2 text-xs font-semibold text-amber-600">
        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
        {rows.length === 1
          ? "1 special class is not showing this week"
          : `${rows.length} special classes are not showing this week`}
      </div>
      <p className="text-xs text-muted-foreground">
        Their session does not run on that date — the class is switched off, cancelled for the day, or was moved.
      </p>
      <ul className="space-y-1.5">
        {rows.map((row) => (
          <li key={row.id} className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-semibold">{row.title}</span>
            <span className="text-muted-foreground">
              {specialDisplayLabel(row)} · {formatDate(row.session_date)}
            </span>
            <button
              type="button"
              className="text-[11px] font-semibold text-amber-600 hover:text-amber-500 transition-colors"
              onClick={() => onEdit(row)}
            >
              Edit
            </button>
            {canRemove && (
              <button
                type="button"
                className="text-[11px] font-semibold text-muted-foreground hover:text-destructive transition-colors"
                onClick={() => onRemove(row)}
              >
                Remove
              </button>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
