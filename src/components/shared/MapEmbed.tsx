import { useEffect, useRef, useState } from "react";
import { useIsCmsPreview } from "@/contexts/CmsPreviewContext";

/** The same line as Tailwind's `lg`, where the guest pages swap their phone copy for the desktop one. */
const DESKTOP_QUERY = "(min-width: 1024px)";

/** How close the map must come before the frame is added. Chrome's own lazy distance for an iframe
 *  is 1,250 px or more, which on the phone homepage started Maps during page load. */
const NEAR_VIEWPORT = "300px";

function layoutMatches(layout: "mobile" | "desktop"): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
  const desktop = window.matchMedia(DESKTOP_QUERY).matches;
  return layout === "desktop" ? desktop : !desktop;
}

/**
 * The academy's Google Maps iframe, mounted only in the layout that is on screen.
 *
 * The hidden copy of a guest section sits in `display: none`, where Chrome ignores
 * `loading="lazy"` and loads the frame anyway (~460 KiB of Maps on a phone). Here the hidden copy
 * renders nothing, and the visible one renders a same-size empty box until it is within 300 px of
 * the screen. The CMS preview always shows the desktop copy. The prerender removes the frame from
 * the saved HTML (`data-map-embed`, scripts/prerender.mjs), as that page serves every screen.
 */
export default function MapEmbed({
  layout,
  src,
  title = "Academy location map",
  className,
  allowFullScreen = false,
}: {
  layout: "mobile" | "desktop";
  src: string;
  title?: string;
  className?: string;
  allowFullScreen?: boolean;
}) {
  const isCmsPreview = useIsCmsPreview();
  const [onScreen, setOnScreen] = useState(() => layoutMatches(layout));
  const [near, setNear] = useState(() => typeof IntersectionObserver === "undefined");
  const placeholderRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const mql = window.matchMedia(DESKTOP_QUERY);
    const onChange = () => setOnScreen(layoutMatches(layout));
    onChange();
    mql.addEventListener("change", onChange);
    return () => mql.removeEventListener("change", onChange);
  }, [layout]);

  const shown = onScreen || (isCmsPreview && layout === "desktop");

  useEffect(() => {
    const box = placeholderRef.current;
    if (!shown || near || !box) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) setNear(true);
      },
      { rootMargin: NEAR_VIEWPORT },
    );
    observer.observe(box);
    return () => observer.disconnect();
  }, [shown, near]);

  if (!shown) return null;
  if (!near && !isCmsPreview) return <div ref={placeholderRef} className={className} aria-hidden="true" />;

  return (
    <iframe
      src={src}
      title={title}
      loading="lazy"
      referrerPolicy="no-referrer-when-downgrade"
      allowFullScreen={allowFullScreen}
      data-map-embed=""
      className={className}
    />
  );
}
