import { useEffect, useRef, useState } from "react";
import { logoImage, showOriginalImage } from "@/lib/imageDelivery";

const MAX_SCALE = 1.2;

/**
 * The closing phrase of the CMS subheading - its last sentence, and of that the part
 * after a dash - capitalised: "…Your first class is free - no experience needed." reads
 * "No experience needed." on mobile. Desktop keeps it all.
 */
export function closingPhrase(text: string) {
  const sentences = text.trim().match(/[^.!?]+[.!?]*/g) || [];
  let last = (sentences[sentences.length - 1] || "").trim();
  const parts = last.split(/\s[—–-]\s/);
  last = parts[parts.length - 1].trim();
  return last ? last[0].toUpperCase() + last.slice(1) : "";
}

/**
 * Mobile closing CTA (below `lg`): heading over a faint grid, with the logo as a watermark
 * that zooms out as the band scrolls through the viewport. The sticky trial bar carries the
 * action here, so the band itself has no button.
 */
export default function CTAMobile({
  heading,
  headingAccent,
  subheading,
  logoUrl,
  logoBox,
}: {
  heading: string;
  headingAccent: string;
  subheading: string;
  logoUrl: string;
  /** The CMS logo's width/height, so the box keeps its shape before the file arrives. */
  logoBox?: { width: number; height: number };
}) {
  const ref = useRef<HTMLElement>(null);
  const [scale, setScale] = useState(MAX_SCALE);

  useEffect(() => {
    if (!logoUrl || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setScale(1);
      return;
    }
    let raf = 0;
    const update = () => {
      raf = 0;
      const el = ref.current;
      if (!el || !el.getClientRects().length) return;
      const rect = el.getBoundingClientRect();
      const vh = window.innerHeight || document.documentElement.clientHeight;
      const progress = Math.min(1, Math.max(0, (vh - rect.top) / (vh + rect.height)));
      setScale(+(MAX_SCALE - 0.2 * progress).toFixed(3));
    };
    const onScroll = () => {
      if (!raf) raf = window.requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      if (raf) window.cancelAnimationFrame(raf);
    };
  }, [logoUrl]);

  if (!heading && !headingAccent) return null;

  return (
    <section
      ref={ref}
      className="relative flex min-h-[320px] items-center overflow-hidden bg-background px-5 py-[72px] text-white lg:hidden"
    >
      <div
        className="absolute inset-0 opacity-50"
        style={{
          backgroundImage:
            "linear-gradient(to right,rgba(255,255,255,.03) 1px,transparent 1px),linear-gradient(to bottom,rgba(255,255,255,.03) 1px,transparent 1px)",
          backgroundSize: "60px 60px",
        }}
        aria-hidden="true"
      />
      {logoUrl ? (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center" aria-hidden="true">
          <img
            // Drawn ~250-300px tall at 7% opacity: 200px per density step is plenty.
            {...logoImage(logoUrl, 200)}
            onError={(e) => showOriginalImage(e.currentTarget, logoUrl)}
            width={logoBox?.width}
            height={logoBox?.height}
            alt=""
            loading="lazy"
            decoding="async"
            className="h-[78%] w-auto max-w-[80%] object-contain opacity-[0.07] will-change-transform"
            style={{ transform: `scale(${scale})` }}
          />
        </div>
      ) : null}
      <div className="relative flex flex-col gap-4">
        <h2 className="font-display text-[44px] font-black uppercase leading-[0.88] tracking-[-0.01em]">
          {heading}
          {heading && headingAccent ? <br /> : null}
          {headingAccent ? <span className="text-accent">{headingAccent}</span> : null}
        </h2>
        {subheading ? <p className="text-base leading-[1.55] text-[#a6a6a6]">{closingPhrase(subheading)}</p> : null}
      </div>
    </section>
  );
}
