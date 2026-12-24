/**
 * The marker a page shows while it is opened on one session, beside `OneMemberChip`:
 * which session, and a button that shows every class of that day again. A session that is no longer
 * there says so (`missing`) instead of silently showing another class.
 */
export default function SessionChip({
  label,
  missing,
  onClear,
}: {
  /** "Adults Gi · Wed 4 Nov · 19:00" - what the session is; ignored while `missing`. */
  label: string | null;
  missing?: boolean;
  onClear: () => void;
}) {
  return (
    <span
      data-help="session-chip"
      className="inline-flex flex-wrap items-center gap-x-1.5 rounded-full border border-accent/40 bg-accent/10 py-1 pl-3 pr-1 text-xs font-semibold text-accent"
    >
      {missing ? "This session no longer exists" : `Session: ${label ?? "…"}`}
      <button
        type="button"
        onClick={onClear}
        className="rounded-full px-2 py-0.5 font-semibold underline-offset-2 hover:bg-accent/20 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
      >
        Show all classes this day
      </button>
    </span>
  );
}
