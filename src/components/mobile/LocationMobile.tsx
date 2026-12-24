import { useState } from "react";
import { ArrowUpRight, Check, Copy } from "lucide-react";
import { mobileSectionId } from "@/lib/scrollToSection";
import { cn } from "@/lib/utils";
import MapEmbed from "@/components/shared/MapEmbed";
import { MobileHeading } from "./mobileUi";

/**
 * Mobile "Visit the Academy" band (below `lg`): map, live status, copyable address,
 * directions. The Locations page reuses it as its first block (`variant="page"`: no
 * heading, no band colour, no section id).
 */
export default function LocationMobile({
  variant = "section",
  heading = "",
  headingAccent = "",
  mapEmbedSrc,
  fullAddress,
  mapsLink,
  directionsLabel,
  hasHours,
  isOpen,
  todayHours,
  openText = "Open Now",
  closedText = "Closed",
}: {
  variant?: "section" | "page";
  heading?: string;
  headingAccent?: string;
  mapEmbedSrc: string;
  fullAddress: string;
  mapsLink: string;
  directionsLabel: string;
  hasHours: boolean;
  isOpen: boolean;
  todayHours: string;
  openText?: string;
  closedText?: string;
}) {
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    try {
      if (navigator.clipboard && fullAddress) navigator.clipboard.writeText(fullAddress);
    } catch {
      /* clipboard unavailable - ignore */
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  return (
    <section
      id={variant === "section" ? mobileSectionId("location") : undefined}
      className={cn("scroll-mt-20 px-5 text-white lg:hidden", variant === "section" ? "py-16" : "bg-background pb-9 pt-2")}
      style={variant === "section" ? { backgroundColor: "hsl(var(--dark-band))" } : undefined}
    >
      <MobileHeading text={heading} accent={headingAccent} className="mb-6" />

      <div className={cn("relative overflow-hidden rounded-[14px] bg-card", variant === "section" ? "h-[190px]" : "h-[200px]")}>
        {mapEmbedSrc ? (
          <MapEmbed layout="mobile" src={mapEmbedSrc} className="absolute inset-0 h-full w-full border-0" />
        ) : null}
        {hasHours ? (
          <span
            className={cn(
              "absolute left-3 top-3 inline-flex items-center gap-2 rounded-full bg-[rgba(10,10,10,0.8)] px-3 py-1.5 text-[11px] font-bold uppercase tracking-[0.04em]",
              isOpen ? "text-accent" : "text-neutral-300",
            )}
          >
            <span className={cn("h-[7px] w-[7px] rounded-full", isOpen ? "bg-accent" : "bg-neutral-500")} />
            {isOpen ? openText : closedText}
            {todayHours ? ` · ${todayHours}` : ""}
          </span>
        ) : null}
      </div>

      {fullAddress ? (
        <div className="my-4 flex items-start gap-3">
          <p className="flex-1 text-base leading-[1.55] text-[#f5f5f5]">{fullAddress}</p>
          <button
            type="button"
            onClick={handleCopy}
            aria-label={copied ? "Address copied" : "Copy address"}
            className={cn(
              "flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border transition-[background-color,border-color,color,transform] duration-200 active:scale-[0.92]",
              copied ? "border-accent bg-accent text-background" : "border-white/[0.14] bg-transparent text-neutral-300",
            )}
          >
            {copied ? <Check className="h-[18px] w-[18px]" strokeWidth={2.4} /> : <Copy className="h-[18px] w-[18px]" />}
          </button>
        </div>
      ) : (
        <div className="h-4" />
      )}

      {mapsLink ? (
        <a
          href={mapsLink}
          target="_blank"
          rel="noopener noreferrer"
          className="flex h-[52px] items-center justify-center gap-2.5 rounded-xl bg-accent text-[13px] font-bold uppercase tracking-[0.12em] text-background transition-[transform,gap] duration-200 active:scale-[0.97] active:gap-3.5"
        >
          {directionsLabel}
          <ArrowUpRight className="h-4 w-4" />
        </a>
      ) : null}
    </section>
  );
}
