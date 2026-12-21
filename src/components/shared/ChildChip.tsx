import { cn } from "@/lib/utils";

/**
 * Marks a child member (no login, managed by a guardian) beside their name where staff see
 * them among the people who booked: the Bookings tables, the member drawer, the dashboard's
 * Today's bookings and the Booking Activity feed. A fact about
 * the person, not a status, so grey and never a `StatusChip` tone. Same shape
 * as `CoachChip`, its sibling.
 *
 * Whether a row is a child comes from the booking itself (`member_id` set, `user_id` NULL),
 * resolved by `fetchChildBookers` - never from the class name or an age guess.
 */
export function ChildChip({ size = "sm", className }: { size?: "sm" | "md"; className?: string }) {
  return (
    <span
      className={cn(
        "shrink-0 rounded-full border border-border bg-muted/40 font-semibold uppercase tracking-wide text-foreground",
        size === "sm" ? "px-1.5 py-0.5 text-[10px]" : "px-2 py-0.5 text-xs",
        className,
      )}
    >
      Child
    </span>
  );
}
