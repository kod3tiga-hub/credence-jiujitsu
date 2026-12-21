import type { CSSProperties, ReactNode } from "react";
import { cn } from "@/lib/utils";
import type { Spot } from "./helpTarget";

const GLOW = "0 0 18px 2px rgba(239,68,68,.55)";
const DIM = "0 0 0 9999px rgba(0,0,0,.6)";

/**
 * The red box around a part of the page. One drawing for the walkthrough (`AdminGuide`, which
 * dims the rest of the page) and for the flash that opens a Guide at its part (`HelpPartFlash`,
 * which does not), so both look the same.
 */
export function HelpRedBox({
  spot,
  dim = false,
  className,
  style,
  children,
}: {
  spot: Spot;
  /** Darken everything outside the box (the walkthrough). */
  dim?: boolean;
  className?: string;
  style?: CSSProperties;
  children?: ReactNode;
}) {
  return (
    <div
      aria-hidden
      data-help-box=""
      className={cn("fixed rounded-xl border-[3px] border-red-500", className)}
      style={{ left: spot.x, top: spot.y, width: spot.w, height: spot.h, boxShadow: dim ? `${DIM}, ${GLOW}` : GLOW, ...style }}
    >
      {children}
    </div>
  );
}
