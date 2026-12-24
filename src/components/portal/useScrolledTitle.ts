import { useEffect, useState } from "react";

/** The phone header's height when it cannot be measured (12px + 48px row + 12px). */
const HEADER_PX = 72;

/**
 * The page title to show in the phone header once it has scrolled under it, else `null`.
 * A page opts in by marking its title element `data-portal-title` (long detail pages:
 * a booking, a plan or invoice, a class, a profile). The element can mount after the shell
 * (pages load lazily, then show their data), so it is looked up again as the page changes.
 */
export function useScrolledTitle(pathname: string): string | null {
  const [title, setTitle] = useState<string | null>(null);

  useEffect(() => {
    setTitle(null);
    if (typeof window === "undefined" || !("IntersectionObserver" in window)) return;
    let watched: HTMLElement | null = null;
    // The real header (taller under a notch: it pads by the safe area).
    const header = document.querySelector<HTMLElement>("[data-portal-header]")?.offsetHeight || HEADER_PX;
    const io = new IntersectionObserver(
      ([e]) => {
        const el = e.target as HTMLElement;
        const under = !e.isIntersecting && e.boundingClientRect.top < header;
        setTitle(under ? (el.dataset.portalTitle || el.textContent || "").trim() || null : null);
      },
      { rootMargin: `-${header}px 0px 0px 0px` },
    );
    const attach = () => {
      const el = document.querySelector<HTMLElement>("main [data-portal-title]");
      if (el === watched) return;
      if (watched) io.unobserve(watched);
      watched = el;
      if (el) io.observe(el);
      else setTitle(null);
    };
    attach();
    const mo = new MutationObserver(attach);
    mo.observe(document.body, { childList: true, subtree: true });
    return () => {
      io.disconnect();
      mo.disconnect();
    };
  }, [pathname]);

  return title;
}
