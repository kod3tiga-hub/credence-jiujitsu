import { cn } from "@/lib/utils";
import type { TrainingFormat } from "@/lib/scheduleClassColors";

interface Props {
  format: TrainingFormat;
  className?: string;
}

const PILL =
  "shrink-0 inline-flex items-center justify-center rounded px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide leading-none border";

/**
 * Gi / No-Gi / Mixed chip shown next to a class name on schedule + booking cards.
 *  - Gi      → solid white box, black text
 *  - No-Gi   → transparent (outline) box, white text
 *  - Mixed   → labeled neutral pill
 *  - null    → nothing
 */
export default function TrainingFormatBadge({ format, className }: Props) {
  if (format === "gi") {
    return <span className={cn(PILL, "bg-white text-black border-black/20", className)}>Gi</span>;
  }

  if (format === "nogi") {
    return <span className={cn(PILL, "bg-transparent text-white border-white/60", className)}>No-Gi</span>;
  }

  if (format === "mixed") {
    return (
      <span
        title="Mixed"
        aria-label="Mixed"
        className={cn(
          PILL,
          "border-white/50 bg-black/55 text-white",
          className,
        )}
      >
        Mixed
      </span>
    );
  }

  return null;
}
