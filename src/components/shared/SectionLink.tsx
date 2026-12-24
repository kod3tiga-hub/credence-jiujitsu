import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Canonical "view all / see more" link shown at the foot of homepage sections.
 *
 * - `variant="text"` (default) - inline accent link with a sliding arrow; for
 *   mid/secondary "more" actions.
 * - `variant="outline"` - bordered pill button; for an end-of-section CTA.
 *
 * When `to` is empty it renders a styled `<span>` (CMS may supply a label with
 * no URL), so callers don't need their own static fallback.
 */

const VARIANT_CLASSES = {
  text: "text-sm font-semibold uppercase tracking-[0.1em] text-accent hover:gap-3",
  outline:
    "rounded-full border border-border px-6 py-3 text-sm font-semibold uppercase tracking-[0.1em] text-foreground hover:border-accent hover:text-accent",
} as const;

type SectionLinkProps = {
  to?: string;
  children: ReactNode;
  variant?: keyof typeof VARIANT_CLASSES;
  className?: string;
};

export default function SectionLink({ to, children, variant = "text", className }: SectionLinkProps) {
  const classes = cn(
    "inline-flex items-center gap-2 transition-all duration-300",
    VARIANT_CLASSES[variant],
    className,
  );
  const content = (
    <>
      {children}
      <ArrowRight className="h-4 w-4" />
    </>
  );

  if (!to) {
    return <span className={classes}>{content}</span>;
  }

  return (
    <Link to={to} className={classes}>
      {content}
    </Link>
  );
}
