import { useEffect, useState } from "react";
import { mobileSectionId } from "@/lib/scrollToSection";
import { cn } from "@/lib/utils";
import { MobileArrowLink } from "./mobileUi";
import { IMAGE_WIDTHS, responsiveImage, showOriginalImage } from "@/lib/imageDelivery";

const SLIDE_INTERVAL_MS = 5000;

/** The text up to and including its first sentence end ("." "!" "?"), or all of it. */
function firstSentence(text: string) {
  const match = text.trim().match(/^.*?[.!?](?=\s|$)/s);
  return match ? match[0] : text.trim();
}

/**
 * Mobile Community band (below `lg`): crossfading photos with progress dots, heading over the fade.
 * The photos stay in full colour, as on desktop.
 */
export default function CommunityMobile({
  slides,
  headingLine1,
  headingAccent,
  bodyText,
  tags,
  storyUrl,
  storyText,
}: {
  slides: string[];
  headingLine1: string;
  headingAccent: string;
  bodyText: string;
  bodyText2?: string;
  tags: string[];
  storyUrl: string;
  storyText: string;
}) {
  const [idx, setIdx] = useState(0);

  useEffect(() => setIdx(0), [slides.length]);
  useEffect(() => {
    if (slides.length <= 1) return;
    const t = window.setInterval(() => setIdx((i) => (i + 1) % slides.length), SLIDE_INTERVAL_MS);
    return () => window.clearInterval(t);
  }, [slides.length]);

  return (
    <section
      id={mobileSectionId("community")}
      className="scroll-mt-20 text-white lg:hidden"
      style={{ backgroundColor: "hsl(var(--dark-band))" }}
    >
      <div className="relative aspect-[4/3.4] overflow-hidden">
        {slides.map((src, i) => (
          <img
            key={`${src}-${i}`}
            {...responsiveImage(src, { widths: IMAGE_WIDTHS.half, sizes: "100vw" })}
            onError={(e) => showOriginalImage(e.currentTarget, src)}
            alt="Credence Jiu Jitsu community"
            loading="lazy"
            decoding="async"
            className={cn(
              "absolute inset-0 h-full w-full object-cover [transition:opacity_1s_ease-in-out,transform_6s_ease-out]",
              i === idx ? "scale-[1.06] opacity-100" : "scale-100 opacity-0",
            )}
          />
        ))}
        {slides.length > 1 ? (
          <div className="absolute right-5 top-4 z-[2] flex gap-1.5" aria-hidden="true">
            {slides.map((_, i) => (
              <span
                key={i}
                className={cn(
                  "h-[3px] rounded-full [transition:width_.4s_ease,background-color_.4s_ease]",
                  i === idx ? "w-[18px] bg-accent" : "w-1.5 bg-white/40",
                )}
              />
            ))}
          </div>
        ) : null}
        <div
          className="absolute inset-0"
          style={{ background: "linear-gradient(180deg,hsl(var(--dark-band) / 0) 35%,hsl(var(--dark-band)) 100%)" }}
          aria-hidden="true"
        />
        <div className="absolute bottom-1 left-5 right-5">
          <h2 className="font-display text-[32px] font-black uppercase leading-[0.9] tracking-[-0.01em]">
            {headingLine1 ? <span className="block">{headingLine1}</span> : null}
            {headingAccent ? <span className="block text-accent">{headingAccent}</span> : null}
          </h2>
        </div>
      </div>

      <div className="px-5 pb-16 pt-4">
        {/* Mobile shows only the opening sentence; desktop keeps the full copy. */}
        {bodyText ? <p className="mb-[18px] text-base leading-[1.65] text-white/[0.72]">{firstSentence(bodyText)}</p> : null}
        {tags.length > 0 ? (
          <div className="mb-5 flex flex-wrap gap-1.5">
            {tags.map((tag, i) => (
              <span
                key={`${tag}-${i}`}
                className="rounded-full border border-white/[0.14] px-3 py-[7px] text-[11px] uppercase tracking-[0.07em] text-white/70"
              >
                {tag}
              </span>
            ))}
          </div>
        ) : null}
        <MobileArrowLink to={storyUrl} className="text-accent">
          {storyText}
        </MobileArrowLink>
      </div>
    </section>
  );
}
