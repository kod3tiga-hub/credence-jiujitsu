import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useViewSpecialClass } from "@/hooks/useViewSpecialClass";

/**
 * A News & Events item shown in the bar: any kind can be, inside its
 * bar window; an announcement is always. Read through `get_public_announcements`, which returns
 * live Public items only, highest `bar_order` first.
 */
type Announcement = {
  id: string;
  title: string;
  /** The item's page, `/news/<slug>`; an announcement has none (the bar is all of it). */
  slug?: string | null;
  bar_label?: string | null;
  is_important?: boolean | null;
  /** Set when a special class keeps this announcement up to date (it gets a View Class button). */
  special_class_id?: string | null;
};

/** CtaAngleButton's cut corners, at 7px for the 24px button in the 40px bar. */
const SMALL_CLIP =
  "[clip-path:polygon(0_0,calc(100%-7px)_0,100%_7px,100%_100%,7px_100%,0_calc(100%-7px))]";

// Exported so the app-boot prefetch (App.tsx) can warm the ["public-announcements"] cache in
// parallel with the homepage content, and so React Query persistence can restore the bar instantly
// on repeat visits (it sits above the fold).
export async function fetchPublicAnnouncements(): Promise<Announcement[]> {
  const { data, error } = await supabase.rpc("get_public_announcements");
  if (error) throw error;
  return (data ?? []).slice(0, 5);
}

export default function PublicAnnouncements() {
  const { go: viewSpecialClass } = useViewSpecialClass();
  const [dismissedIds, setDismissedIds] = useState<Set<string>>(new Set());
  const [isDismissing, setIsDismissing] = useState(false);

  const { data: items = [], isLoading: loading } = useQuery({
    queryKey: ["public-announcements"],
    queryFn: fetchPublicAnnouncements,
    staleTime: 5 * 60 * 1000,
  });

  useEffect(() => {
    try {
      const raw = localStorage.getItem("publicAnnouncementDismissedIds");
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) setDismissedIds(new Set(parsed.map(String)));
    } catch {
      // Corrupt or blocked storage: show every announcement.
    }
  }, []);

  const item = useMemo(
    () => items.find((e) => !dismissedIds.has(e.id)) ?? null,
    [items, dismissedIds],
  );

  const handleDismiss = () => {
    if (!item || isDismissing) return;
    setIsDismissing(true);
    setTimeout(() => {
      const next = new Set(dismissedIds);
      next.add(item.id);
      setDismissedIds(next);
      localStorage.setItem(
        "publicAnnouncementDismissedIds",
        JSON.stringify(Array.from(next)),
      );
      setIsDismissing(false);
    }, 200);
  };

  if (loading || !item) return null;

  // Red for an Important item, and for the old "Urgent" label (the Announcements page's).
  const isUrgent = !!item.is_important || item.bar_label?.trim().toLowerCase() === "urgent";
  const bg = isUrgent ? "#c94f4f" : "#a3c1ad";
  const fg = isUrgent ? "#ffffff" : "#0d1a10";

  return (
    <>
      <style>{`
        @keyframes bar-enter {
          from { max-height: 0; opacity: 0; }
          to   { max-height: 2.5rem; opacity: 1; }
        }
        @keyframes bar-exit {
          from { max-height: 2.5rem; opacity: 1; }
          to   { max-height: 0; opacity: 0; }
        }
      `}</style>
      <div
        role="banner"
        aria-live="polite"
        style={{
          backgroundColor: bg,
          overflow: "hidden",
          animation: isDismissing
            ? "bar-exit 200ms ease-in forwards"
            : "bar-enter 180ms ease-out forwards",
        }}
        className="relative z-[1] w-full"
      >
        <div
          className="relative flex h-10 items-center justify-center px-16"
          style={{ color: fg }}
        >
          <span
            className="mr-2 inline-block h-1.5 w-1.5 shrink-0 rounded-full"
            style={{ backgroundColor: fg }}
            aria-hidden="true"
          />
          {item.slug && !item.special_class_id ? (
            // A click opens the item's page.
            <Link
              to={`/news/${item.slug}`}
              className="min-w-0 truncate text-[12px] font-medium tracking-[0.04em] uppercase"
            >
              {item.title}
            </Link>
          ) : (
            <span className="min-w-0 truncate text-[12px] font-medium tracking-[0.04em] uppercase">
              {item.title}
            </span>
          )}
          {item.special_class_id && (
            // A small version of the angled statement CTA: black with the bar's own colour as its text.
            // On hover the letters open up and the arrow slides right a beat later; the hidden copy
            // reserves the wider spacing, so the button never grows and the announcement never shifts.
            <button
              type="button"
              onClick={viewSpecialClass}
              className={`group ml-4 inline-flex h-6 shrink-0 items-center gap-1.5 bg-[#0d0d0d] pl-3.5 pr-4 text-[11px] font-medium uppercase ${SMALL_CLIP}`}
              style={{ color: isUrgent ? "#ffffff" : bg }}
            >
              <span className="grid">
                <span aria-hidden="true" className="invisible col-start-1 row-start-1 tracking-[0.18em]">
                  View class
                </span>
                <span className="col-start-1 row-start-1 tracking-[0.14em] transition-[letter-spacing] duration-450 ease-sway group-hover:tracking-[0.18em]">
                  View class
                </span>
              </span>
              <ArrowRight
                className="h-3 w-3 transition-transform duration-450 ease-sway group-hover:translate-x-[5px] group-hover:delay-40"
                aria-hidden="true"
              />
            </button>
          )}
          <button
            type="button"
            onClick={handleDismiss}
            aria-label="Dismiss announcement"
            // right-8, not right-3: the page's ScrollProgressIndicator is a 24 px strip on
            // the right edge above this bar (z-60 over z-50), and it swallowed the click.
            className="absolute right-8 top-1/2 -translate-y-1/2 rounded-full p-1.5 opacity-60 transition-opacity hover:opacity-100"
            style={{ color: fg }}
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </>
  );
}
