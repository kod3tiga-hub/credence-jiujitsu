import { useEffect, useRef } from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { ChevronLeft, ChevronRight, X } from "lucide-react";

/**
 * Full-screen photo viewer you step through: ‹ › buttons, arrow keys, a horizontal swipe, Escape
 * or a click outside the photo closes. One look everywhere a set of photos is browsed - the public
 * Gallery (`GalleryLightbox`), session photos in Bookings and the coach portal, and the Per Session
 * Report. A Radix dialog underneath, so it stacks above a drawer or dialog that opens it and
 * Escape closes only the viewer.
 */

export interface LightboxPhoto {
  key: string;
  /** The address to show, already sized / signed by the caller. */
  src: string;
  /** Tried once when `src` fails to load. */
  fallbackSrc?: string;
  alt?: string;
  title?: string | null;
  description?: string | null;
  /** A small pill under the text (the Gallery shows the category). */
  badge?: string | null;
}

export function PhotoLightbox({
  photos,
  index,
  onChange,
}: {
  photos: LightboxPhoto[];
  index: number | null;
  onChange: (index: number | null) => void;
}) {
  const current = index !== null ? photos[index] : null;

  useEffect(() => {
    if (index === null) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowLeft" && index > 0) onChange(index - 1);
      if (e.key === "ArrowRight" && index < photos.length - 1) onChange(index + 1);
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [index, photos.length, onChange]);

  const touchStart = useRef<{ x: number; y: number } | null>(null);
  const handleTouchStart = (e: React.TouchEvent) => {
    touchStart.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
  };
  const handleTouchEnd = (e: React.TouchEvent) => {
    if (!touchStart.current || index === null) return;
    const dx = e.changedTouches[0].clientX - touchStart.current.x;
    const dy = Math.abs(e.changedTouches[0].clientY - touchStart.current.y);
    if (Math.abs(dx) > 50 && dy < 100) {
      if (dx < 0 && index < photos.length - 1) onChange(index + 1);
      if (dx > 0 && index > 0) onChange(index - 1);
    }
    touchStart.current = null;
  };

  const navBtn =
    "absolute top-1/2 -translate-y-1/2 z-10 w-12 h-12 rounded-full bg-black/60 backdrop-blur-sm flex items-center justify-center text-white hover:text-accent hover:bg-black/80 transition-colors";

  return (
    <DialogPrimitive.Root open={index !== null && !!current} onOpenChange={(open) => !open && onChange(null)}>
      <DialogPrimitive.Portal>
        {current && index !== null && (
          <DialogPrimitive.Content
            aria-describedby={undefined}
            // Focus the viewer itself, not the Close button, so nothing is ringed on open.
            onOpenAutoFocus={(e) => { e.preventDefault(); (e.currentTarget as HTMLElement | null)?.focus(); }}
            className="fixed inset-0 bg-black/95 z-50 flex flex-col items-center justify-center focus:outline-none"
            style={{ animation: "fadeIn 0.25s ease" }}
            onClick={() => onChange(null)}
            onTouchStart={handleTouchStart}
            onTouchEnd={handleTouchEnd}
          >
            <style>{`
              @keyframes fadeIn { from { opacity: 0; } to { opacity: 1; } }
            `}</style>
            <DialogPrimitive.Title className="sr-only">{current.title || current.alt || "Photo"}</DialogPrimitive.Title>

            <button
              type="button"
              aria-label="Close"
              className="absolute top-4 right-4 z-10 w-12 h-12 rounded-full bg-black/60 backdrop-blur-sm flex items-center justify-center text-white hover:text-accent hover:bg-black/80 transition-colors"
              onClick={(e) => {
                e.stopPropagation();
                onChange(null);
              }}
            >
              <X className="w-6 h-6" />
            </button>

            {index > 0 && (
              <button
                type="button"
                aria-label="Previous photo"
                className={`${navBtn} left-3 md:left-6`}
                onClick={(e) => {
                  e.stopPropagation();
                  onChange(index - 1);
                }}
              >
                <ChevronLeft className="w-6 h-6" />
              </button>
            )}

            {index < photos.length - 1 && (
              <button
                type="button"
                aria-label="Next photo"
                className={`${navBtn} right-3 md:right-6`}
                onClick={(e) => {
                  e.stopPropagation();
                  onChange(index + 1);
                }}
              >
                <ChevronRight className="w-6 h-6" />
              </button>
            )}

            <div className="flex flex-col items-center max-w-[90vw] max-h-[85vh]" onClick={(e) => e.stopPropagation()}>
              <img
                src={current.src}
                alt={current.alt ?? current.title ?? ""}
                className="max-w-[90vw] max-h-[70vh] object-contain rounded"
                style={{ animation: "fadeIn 0.3s ease" }}
                onError={(event) => {
                  const target = event.currentTarget;
                  if (!current.fallbackSrc || target.dataset.fallbackApplied === "true") return;
                  target.dataset.fallbackApplied = "true";
                  target.src = current.fallbackSrc;
                }}
              />

              <div className="text-center mt-4 px-4">
                {current.title && <p className="text-white font-bold text-lg">{current.title}</p>}
                {current.description && <p className="text-white/60 text-sm mt-1 max-w-xl">{current.description}</p>}
                {current.badge && (
                  <span className="inline-block mt-2 px-3 py-1 bg-accent/80 text-white text-xs font-semibold rounded-full capitalize">
                    {current.badge}
                  </span>
                )}
                <p className="text-white/40 text-xs mt-3">
                  {index + 1} / {photos.length}
                </p>
              </div>
            </div>
          </DialogPrimitive.Content>
        )}
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
