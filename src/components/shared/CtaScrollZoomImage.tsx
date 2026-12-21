import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { IMAGE_WIDTHS, responsiveImage, showOriginalImage } from "@/lib/imageDelivery";

const MAX_SCALE = 1.2;
const MIN_SCALE = 1;

interface CtaScrollZoomImageProps {
  /** Background image URL. When empty, only the overlay renders. */
  image: string;
  /** Overlay tint rendered above the image. Pass `null` to omit it. */
  overlayClassName?: string | null;
  /** Extra classes for the image layer. */
  className?: string;
  /** Focal point for the image + zoom origin (CSS `object-position`). Defaults to "center". */
  objectPosition?: string;
  /** Persistent zoom multiplier applied on top of the scroll zoom (1 = no extra zoom). */
  baseScale?: number;
}

/**
 * CTA band background image with a scroll-driven zoom.
 *
 * The image sits as an absolutely-positioned layer and scales from 1.2x → 1x as
 * the band scrolls up the viewport (zoom out on scroll down), reversing back to
 * 1.2x on scroll up. Drop it as the first child of a `relative overflow-hidden`
 * section in place of a CSS `background-image` so the transform stays clipped.
 * A Supabase photo is served at the screen's width and loaded lazily.
 *
 * Respects `prefers-reduced-motion` by pinning the image at 1x.
 */
export function CtaScrollZoomImage({
  image,
  overlayClassName = "bg-black/60",
  className,
  objectPosition = "center",
  baseScale = 1,
}: CtaScrollZoomImageProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(MAX_SCALE);

  useEffect(() => {
    if (!image || typeof window === "undefined") return;

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setScale(MIN_SCALE);
      return;
    }

    let raf = 0;
    const update = () => {
      raf = 0;
      const el = ref.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const vh = window.innerHeight || document.documentElement.clientHeight;
      // 0 when the band's top sits at the viewport bottom (just appearing),
      // 1 when it reaches the viewport top - zoom out on the way down, in on the way up.
      const progress = Math.min(1, Math.max(0, (vh - rect.top) / vh));
      setScale(MAX_SCALE - (MAX_SCALE - MIN_SCALE) * progress);
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };

    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [image]);

  if (!image) {
    return overlayClassName ? <div className={cn("absolute inset-0", overlayClassName)} /> : null;
  }

  return (
    <>
      <div
        ref={ref}
        aria-hidden="true"
        className={cn("absolute inset-0 will-change-transform", className)}
        style={{
          transformOrigin: objectPosition,
          transform: `scale(${baseScale * scale})`,
        }}
      >
        {/* An <img>, not a CSS background: it is resized by the image CDN and waits until the
            band nears the screen. `object-fit: cover` matches `background-size: cover`. */}
        <img
          {...responsiveImage(image, { widths: IMAGE_WIDTHS.full, sizes: "100vw", quality: 75 })}
          onError={(e) => showOriginalImage(e.currentTarget, image)}
          alt=""
          loading="lazy"
          decoding="async"
          className="h-full w-full object-cover"
          style={{ objectPosition }}
        />
      </div>
      {overlayClassName && <div className={cn("absolute inset-0", overlayClassName)} />}
    </>
  );
}
