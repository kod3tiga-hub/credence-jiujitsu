import { cn } from "@/lib/utils";

/**
 * Marks a person who coaches here, shown beside their name wherever they appear as a
 * participant: the Bookings tables, the Admin booking pickers, COACH TRAINING,
 * and the member-facing training-partner list. A coach is not a member, so the member
 * roster and Member Detail never show one.
 *
 * A coach books classes without a package, so without this chip their row reads as an
 * unpaid member to chase. The source is always the single marker `coaches.user_id` +
 * `is_active` - resolved by an admin query or, for member-facing views, by the
 * `is_coach` column of `get_class_bookers` (never a client-side `coaches` read).
 */
export function CoachChip({ size = "sm", className }: { size?: "sm" | "md"; className?: string }) {
  return (
    <span
      className={cn(
        "shrink-0 rounded-full border border-accent/30 bg-accent/10 font-semibold uppercase tracking-wide text-accent",
        size === "sm" ? "px-1.5 py-0.5 text-[10px]" : "px-2 py-0.5 text-xs",
        className,
      )}
    >
      Coach
    </span>
  );
}
