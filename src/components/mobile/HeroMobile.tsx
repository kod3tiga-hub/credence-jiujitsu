import { ArrowRight } from "lucide-react";
import { BLANK_PIXEL, getImageFallbackUrl } from "@/lib/imageDelivery";
import { cn } from "@/lib/utils";
import HeroBackgroundVideo from "@/components/HeroBackgroundVideo";
import { ANGLE_CLIP } from "./mobileUi";

/** A headline line, keyed by its place in the CMS (line1 / line2 / line3). */
export type HeroLine = { key: string; text: string };

/**
 * Each line keeps its own look, as on desktop: line 1 large and white, line 2 the small
 * grey handwritten line (`hero-title-2`, shared with desktop), line 3 large and green.
 */
const LINE_CLASS: Record<string, string> = {
  line1: "mb-[0.12em] block -translate-y-[0.08em] italic tracking-[-0.04em]",
  line2: "block hero-title-2",
  line3: "block text-[0.8em] font-black italic tracking-[-0.02em] text-accent",
};

type HeroMobileProps = {
  lines: HeroLine[];
  subtitle: string;
  imageSrc?: string;
  imageSrcSet?: string;
  imageRaw: string;
  primaryText: string;
  secondaryText: string;
  onPrimary: () => void;
  onSecondary: () => void;
  /** Admin → Homepage → Hero → Play background video. Off (or unset here) = the photo only. */
  showVideo?: boolean;
};

/**
 * Mobile hero (below `lg`). Uses the same CMS image and srcset as the desktop hero, so
 * the browser downloads it once even though both copies are in the DOM.
 */
export default function HeroMobile({
  lines,
  subtitle,
  imageSrc,
  imageSrcSet,
  imageRaw,
  primaryText,
  secondaryText,
  onPrimary,
  onSecondary,
  showVideo = false,
}: HeroMobileProps) {
  return (
    <section className="relative flex min-h-screen items-end overflow-hidden text-white supports-[height:100svh]:min-h-[100svh] lg:hidden">
      <div className="absolute inset-0 bg-black">
        {imageRaw ? (
          <picture>
            {/* This hero is hidden from lg up; a blank pixel there keeps a desktop from
                downloading the mobile photo it never shows. */}
            <source media="(min-width: 1024px)" srcSet={BLANK_PIXEL} />
          <img
            src={imageSrc}
            srcSet={imageSrcSet}
            sizes="100vw"
            alt="Brazilian Jiu-Jitsu training at Credence"
            loading="eager"
            decoding="async"
            className="h-full w-full object-cover"
            onError={(event) => {
              const image = event.currentTarget;
              if (image.dataset.fallbackApplied === "true") return;
              image.dataset.fallbackApplied = "true";
              image.src = getImageFallbackUrl(imageRaw);
            }}
          />
          </picture>
        ) : null}
        {/* The phone film (never the desktop one) over the photo; the gradient stays on top. */}
        <HeroBackgroundVideo screen="phone" enabled={showVideo} />
        <div
          className="absolute inset-0"
          style={{ background: "linear-gradient(180deg,rgba(0,0,0,.45) 0%,rgba(0,0,0,.55) 45%,rgba(0,0,0,.88) 100%)" }}
          aria-hidden="true"
        />
      </div>

      <div className="relative z-[1] w-full px-5 pb-[120px] pt-10">
        <div className="flex flex-col gap-6">
          <h1 className="font-display text-[54.4px] font-extrabold uppercase leading-[0.88] tracking-[-0.025em]">
            {lines.map((line) => (
              <span key={line.key} className={LINE_CLASS[line.key] || LINE_CLASS.line3}>
                {line.text}
              </span>
            ))}
          </h1>
          {subtitle ? <p className="text-base leading-[1.625] text-white [text-wrap:pretty]">{subtitle}</p> : null}
        </div>

        <div className="mt-8 flex flex-col items-stretch gap-1.5">
          {primaryText ? (
          <button
            type="button"
            onClick={onPrimary}
            className={cn(
              "flex h-[52px] items-center justify-center gap-2 bg-accent text-[13px] font-bold uppercase tracking-[0.12em] text-background transition-transform duration-100 ease-out active:scale-[0.97]",
              ANGLE_CLIP,
            )}
          >
            {primaryText}
            <ArrowRight className="h-4 w-4" />
          </button>
          ) : null}
          {secondaryText ? (
            <button
              type="button"
              onClick={onSecondary}
              className="flex h-12 items-center justify-center gap-2 text-[13px] font-semibold uppercase tracking-[0.12em] text-white/85"
            >
              {secondaryText}
              <ArrowRight className="h-3.5 w-3.5 text-accent" />
            </button>
          ) : null}
        </div>
      </div>
    </section>
  );
}
