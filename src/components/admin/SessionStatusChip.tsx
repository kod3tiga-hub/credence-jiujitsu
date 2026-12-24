import { cn } from "@/lib/utils";

export type SessionStatusTone = "live" | "ended" | "cancelled";

interface Props {
  tone: SessionStatusTone;
  label: string;
  /** `xs` = a week-grid cell, `sm` = a list row or a Bookings card. */
  size?: "xs" | "sm";
  className?: string;
}

/**
 * A session's state on an admin card: *In progress* (green dot), *Ended*, or
 * *Cancelled* / *Inactive* (red). It sits on its own dark background so it reads on
 * every class colour, including the solid white and yellow Gi cards.
 */
export function SessionStatusChip({ tone, label, size = "sm", className }: Props) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1 rounded-full border bg-background/90 font-bold uppercase tracking-wide",
        size === "xs" ? "px-1 text-[8px] leading-[13px]" : "px-1.5 py-0.5 text-[10px] leading-none",
        tone === "live" && "border-emerald-500/50 text-emerald-400",
        tone === "ended" && "border-border text-muted-foreground",
        tone === "cancelled" && "border-destructive/50 text-destructive",
        className,
      )}
    >
      {tone === "live" && (
        <span aria-hidden className={cn("shrink-0 rounded-full bg-emerald-400", size === "xs" ? "h-1 w-1" : "h-1.5 w-1.5")} />
      )}
      {label}
    </span>
  );
}
