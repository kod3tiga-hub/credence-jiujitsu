import { Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";

interface RowSelectCheckboxProps {
  checked: boolean;
  onToggle: () => void;
  className?: string;
}

/**
 * Square select checkbox matching the Gallery manager's icon-grid checkbox
 * (`w-6 h-6 rounded border-2`, accent when checked). Used in the managers'
 * list rows. Not draggable so it never starts a row drag.
 */
export function RowSelectCheckbox({ checked, onToggle, className }: RowSelectCheckboxProps) {
  return (
    <button
      type="button"
      draggable={false}
      onClick={(e) => {
        e.stopPropagation();
        onToggle();
      }}
      onMouseDown={(e) => e.stopPropagation()}
      className={cn(
        "w-6 h-6 shrink-0 rounded border-2 flex items-center justify-center text-xs font-black transition-colors",
        checked
          ? "bg-accent border-accent text-accent-foreground"
          : "bg-card border-border text-transparent hover:border-accent/60",
        className
      )}
      aria-label={checked ? "Deselect row" : "Select row"}
      aria-pressed={checked}
    >
      {checked ? "✓" : ""}
    </button>
  );
}

interface BulkActionBarProps {
  /** Number of currently selected rows. */
  selectedCount: number;
  /** Text shown on the left when nothing is selected (e.g. "12 items"). */
  totalLabel: string;
  /** Word used in the selected count, e.g. "image" → "2 image(s) selected". */
  noun?: string;
  onSelectAll: () => void;
  onClear: () => void;
  onDelete: () => void;
  /** Disable the Select All button (e.g. nothing to select). */
  disableSelectAll?: boolean;
}

/**
 * Flat bulk-actions row shared by the content managers (Gallery / FAQ /
 * Testimonials). Left = count text, right = Select All Filtered / Clear
 * Selection / Delete Selected. Keep this the single source of truth so the
 * three managers stay visually identical.
 */
export function BulkActionBar({
  selectedCount,
  totalLabel,
  noun = "item",
  onSelectAll,
  onClear,
  onDelete,
  disableSelectAll,
}: BulkActionBarProps) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <p className="text-sm text-muted-foreground">
        {selectedCount > 0 ? `${selectedCount} ${noun}(s) selected` : totalLabel}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={onSelectAll}
          disabled={disableSelectAll}
          className="rounded-xl bg-card border border-border px-4 py-2 text-sm font-semibold text-foreground hover:bg-white hover:text-black hover:border-white transition-colors disabled:opacity-50 disabled:pointer-events-none"
        >
          Select All Filtered
        </button>
        <button
          type="button"
          onClick={onClear}
          disabled={selectedCount === 0}
          className="rounded-xl bg-card border border-border px-4 py-2 text-sm font-semibold text-foreground hover:bg-white hover:text-black hover:border-white transition-colors disabled:opacity-50 disabled:pointer-events-none"
        >
          Clear Selection
        </button>
        <button
          type="button"
          onClick={onDelete}
          disabled={selectedCount === 0}
          className="rounded-xl bg-card border border-destructive/50 px-4 py-2 text-sm font-semibold text-destructive hover:bg-destructive hover:text-destructive-foreground hover:border-destructive transition-colors flex items-center gap-2 disabled:opacity-50 disabled:pointer-events-none"
        >
          <Trash2 className="w-4 h-4" />
          Delete Selected
        </button>
      </div>
    </div>
  );
}
