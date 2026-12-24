import { Link } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Angled CTA button matching the homepage CTASection style: a clip-path
 * "cut corner" pill with a sage/white shimmer layer that pops up-left on hover.
 *
 * Renders the right element automatically:
 * - `onClick` provided          → <button>
 * - `url` is http(s) or a #hash → <a> (external opens in a new tab)
 * - otherwise                   → <Link> (SPA navigation)
 */

const CLIP =
  "[clip-path:polygon(0_0,calc(100%-15px)_0,100%_15px,100%_100%,15px_100%,0_calc(100%-15px))]";

type CtaAngleButtonProps = {
  text: string;
  /** Link target. When omitted, falls back to `fallbackUrl`. */
  url?: string;
  /** Used when `url` is empty (e.g. a WhatsApp deep link). */
  fallbackUrl?: string;
  /** Click handler - renders a <button> instead of a link. */
  onClick?: () => void;
  variant?: "primary" | "secondary";
  /** CMS inline-edit anchors for the visible label. */
  cmsSection?: string;
  cmsField?: string;
};

export default function CtaAngleButton({
  text,
  url,
  fallbackUrl,
  onClick,
  variant = "primary",
  cmsSection,
  cmsField,
}: CtaAngleButtonProps) {
  const href = (url ?? "").trim() || (fallbackUrl ?? "").trim();
  const isHttp = /^https?:\/\//i.test(href);
  const useAnchor = isHttp || href.includes("#") || !href;

  const cmsAttrs =
    cmsSection && cmsField
      ? { "data-cms-section": cmsSection, "data-cms-field": cmsField }
      : {};

  const baseFill = variant === "primary" ? "bg-white" : "bg-white/15 backdrop-blur-[2px]";
  const baseText = variant === "primary" ? "text-black" : "text-white";
  const hoverFill = variant === "primary" ? "bg-[#8CAF97]" : "bg-white";

  const inner = (
    <span className="group relative inline-flex h-12 items-center justify-center overflow-visible px-7 font-barlow text-sm font-bold uppercase tracking-[0.16em]">
      {/* base layer */}
      <span className={cn("absolute inset-0 z-0", CLIP, baseFill)} />
      <span
        className={cn(
          "relative z-10 inline-flex items-center gap-2 transition-opacity duration-150 group-hover:opacity-0",
          baseText,
        )}
      >
        <span {...cmsAttrs}>{text}</span>
        <ArrowRight className="h-4 w-4" />
      </span>
      {/* shimmer / hover layer */}
      <span
        className={cn(
          "hero-cta-shimmer absolute inset-0 z-20 inline-flex items-center justify-center gap-2 overflow-hidden text-black opacity-0 transition-[transform,opacity] duration-200 ease-overshoot group-hover:-translate-x-[5px] group-hover:-translate-y-[5px] group-hover:opacity-100",
          hoverFill,
          CLIP,
        )}
      >
        {text}
        <ArrowRight className="h-4 w-4" />
      </span>
    </span>
  );

  if (onClick) {
    return (
      <button type="button" onClick={onClick} className="inline-block">
        {inner}
      </button>
    );
  }

  if (useAnchor) {
    return (
      <a
        href={href || "#"}
        {...(isHttp ? { target: "_blank", rel: "noopener noreferrer" } : {})}
        className="inline-block"
      >
        {inner}
      </a>
    );
  }

  return (
    <Link to={href} className="inline-block">
      {inner}
    </Link>
  );
}
