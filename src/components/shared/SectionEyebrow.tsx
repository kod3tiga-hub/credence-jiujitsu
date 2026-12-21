import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { RevealLine, RevealText } from "@/components/shared/WelcomeTitle";

/**
 * Canonical homepage section eyebrow - the "- LABEL" kicker above every section heading, so the
 * tick, letter-spacing and label size match across all sections.
 *
 * - `align="center"` draws a matching tick on both sides (centered headers).
 * - `animated` uses the scroll-in draw/fade reveal (matches the welcoming intros);
 *   omit it for static headers.
 * - `cmsField` forwards a `data-cms-field` anchor onto the label for inline editing.
 */

const EYEBROW_LINE = "h-px w-6 bg-accent";
const EYEBROW_LABEL = "text-[10px] font-semibold uppercase tracking-[0.18em] text-accent";

type SectionEyebrowProps = {
  children: ReactNode;
  align?: "left" | "center";
  animated?: boolean;
  /** Reveal delay for the label (animated only). */
  delay?: number;
  /** CMS inline-edit anchor, forwarded to the label element. */
  cmsField?: string;
  /** Spacing / layout overrides for the wrapper. */
  className?: string;
};

export default function SectionEyebrow({
  children,
  align = "left",
  animated = false,
  delay = 0.12,
  cmsField,
  className,
}: SectionEyebrowProps) {
  const centered = align === "center";
  const wrapper = cn("inline-flex items-center gap-2.5", className);
  const fieldAttr = cmsField ? { "data-cms-field": cmsField } : {};

  if (animated) {
    return (
      <div className={wrapper}>
        <RevealLine className={EYEBROW_LINE} origin="left" />
        <RevealText as="span" y={0} duration={0.55} delay={delay} className={EYEBROW_LABEL} {...fieldAttr}>
          {children}
        </RevealText>
        {centered ? <RevealLine className={EYEBROW_LINE} origin="right" /> : null}
      </div>
    );
  }

  return (
    <div className={wrapper}>
      <span className={EYEBROW_LINE} aria-hidden="true" />
      <span className={EYEBROW_LABEL} {...fieldAttr}>
        {children}
      </span>
      {centered ? <span className={EYEBROW_LINE} aria-hidden="true" /> : null}
    </div>
  );
}
