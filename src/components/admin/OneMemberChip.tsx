import { X } from "lucide-react";

/**
 * The chip a page shows while it is opened on one person (`?member=`): who,
 * and an ✕ that shows everyone again. The person comes from a dashboard card filtered to them.
 */
export default function OneMemberChip({ name, onClear }: { name: string | null; onClear: () => void }) {
  return (
    <span data-help="one-member-chip" className="inline-flex items-center gap-1.5 rounded-full border border-accent/40 bg-accent/10 py-1 pl-3 pr-1 text-xs font-semibold text-accent">
      Only {name || "one member"}
      <button
        type="button"
        onClick={onClear}
        aria-label="Show everyone again"
        title="Show everyone again"
        className="inline-flex h-5 w-5 items-center justify-center rounded-full hover:bg-accent/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
      >
        <X className="h-3 w-3" />
      </button>
    </span>
  );
}
