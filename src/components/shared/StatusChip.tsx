import type { HTMLAttributes, MouseEventHandler, ReactNode } from "react";
import { Link } from "react-router-dom";
import { cn } from "@/lib/utils";
import {
  STATUS_TONE_CLASS,
  STATUS_TONE_HOVER_CLASS,
  STATUS_TONE_OVERLAY_CLASS,
  type StatusTone,
} from "@/lib/statusTone";

/**
 * - `table` - an admin table cell or card.
 * - `row` - a portal list row.
 * - `overlay` - on a photo: dark glass instead of the tinted fill, so it reads on any picture.
 */
export type StatusChipSize = "table" | "row" | "overlay";

const SIZE_CLASS: Record<StatusChipSize, string> = {
  table: "px-2.5 py-0.5 text-xs font-semibold",
  row: "px-2 py-0.5 text-[12px] font-medium",
  overlay: "px-2 py-0.5 text-[12px] font-medium",
};

interface StatusChipProps extends Omit<HTMLAttributes<HTMLElement>, "onClick"> {
  /** From the status module (`paymentStatusMeta()`, `invoiceStatusMeta()`, …) - never chosen here. */
  tone: StatusTone;
  children: ReactNode;
  size?: StatusChipSize;
  /** Makes the chip a button (it opens what the status is about); the fill deepens on hover. */
  onClick?: MouseEventHandler<HTMLButtonElement>;
  /** Makes the chip a real link to the record the status is about; the fill deepens on hover. */
  to?: string;
}

/**
 * The one status pill for admin, portal and public pages. Colour = who has to act next
 * (`src/lib/statusTone.ts`); the words come from the status module.
 */
export function StatusChip({ tone, size = "table", className, children, onClick, to, ...rest }: StatusChipProps) {
  const classes = cn(
    "inline-flex shrink-0 items-center whitespace-nowrap rounded-full border",
    SIZE_CLASS[size],
    size === "overlay" ? cn("bg-black/55 backdrop-blur-sm", STATUS_TONE_OVERLAY_CLASS[tone]) : STATUS_TONE_CLASS[tone],
    (onClick || to) && cn("transition-colors", STATUS_TONE_HOVER_CLASS[tone]),
    className,
  );
  if (to) {
    return (
      <Link to={to} {...rest} className={classes}>
        {children}
      </Link>
    );
  }
  if (onClick) {
    return (
      <button type="button" {...rest} onClick={onClick} className={classes}>
        {children}
      </button>
    );
  }
  return (
    <span {...rest} className={classes}>
      {children}
    </span>
  );
}
