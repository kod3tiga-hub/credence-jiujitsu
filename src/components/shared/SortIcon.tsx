import { ArrowUp, ArrowDown, ArrowUpDown } from "lucide-react";
import { cn } from "@/lib/utils";

export type SortDir = "asc" | "desc";

interface SortIconProps<TCol extends string> {
  /** The column this header cell represents. */
  col: TCol;
  /** The column the table is currently sorted by (null = unsorted). */
  sortCol: TCol | null;
  sortDir: SortDir;
  /** Tint the active arrow (used by the memberships table). Defaults to false. */
  accentActive?: boolean;
}

/**
 * Sort indicator for admin/portal table headers: `opacity-40` with no tint; `accentActive` is the
 * one deliberate variant.
 */
export function SortIcon<TCol extends string>({
  col,
  sortCol,
  sortDir,
  accentActive = false,
}: SortIconProps<TCol>) {
  const base = "ml-1 inline h-3 w-3 shrink-0";

  if (sortCol !== col) {
    return <ArrowUpDown className={cn(base, "opacity-40")} />;
  }

  const activeCls = cn(base, accentActive && "text-accent");
  return sortDir === "asc" ? <ArrowUp className={activeCls} /> : <ArrowDown className={activeCls} />;
}

export default SortIcon;
