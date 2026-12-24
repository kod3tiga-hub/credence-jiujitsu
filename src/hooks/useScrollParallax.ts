import { useEffect, useRef, useState } from "react";

/**
 * Scroll-driven "entrance progress" for a referenced element: returns a `ref` and a `progress`
 * value from `0` (its top at the viewport bottom) to `1` (fully entered, its bottom at the
 * viewport bottom). Same technique as `CtaScrollZoomImage`, but it settles on full entry, so the
 * footer (which can never scroll to the top) still reaches `1`. Reduced motion pins it at `1`.
 */
export function useScrollParallax<T extends HTMLElement = HTMLElement>() {
  const ref = useRef<T>(null);
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    if (typeof window === "undefined") return;

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setProgress(1);
      return;
    }

    let raf = 0;
    const update = () => {
      raf = 0;
      const el = ref.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const vh = window.innerHeight || document.documentElement.clientHeight;
      // Distance the element's top travels from the viewport bottom until the
      // element is fully in view (its bottom reaches the viewport bottom).
      const settle = Math.max(1, Math.min(rect.height, vh));
      setProgress(Math.min(1, Math.max(0, (vh - rect.top) / settle)));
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
  }, []);

  return { ref, progress };
}
