import { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { getImageFallbackUrl, getOptimizedImageUrl } from "@/lib/imageDelivery";
import {
  buildGalleryCategories,
  filterGalleryByCategory,
  formatCategoryLabel,
  type GalleryItem,
} from "@/lib/galleryCategories";
import { mobileSectionId } from "@/lib/scrollToSection";
import { MobileArrowLink, MobileChip, MobileHeading, MobilePlainHero } from "../mobileUi";
import { INERT } from "@/lib/inert";

// Tile shapes cycle so the two columns interleave instead of lining up row by row.
const TILE_RATIOS = ["3/4", "1/1", "4/5", "1/1", "3/4", "4/3"];

const onImgError = (e: React.SyntheticEvent<HTMLImageElement>) => {
  const img = e.currentTarget;
  const fb = getImageFallbackUrl(img.src);
  if (fb !== img.src) img.src = fb;
};

/** Category chips + a two-column masonry of rounded tiles + the full-screen viewer. */
function GalleryBoard({ items, limit, priority = false }: { items: GalleryItem[]; limit?: number; priority?: boolean }) {
  const [category, setCategory] = useState("all");
  const [open, setOpen] = useState<number | null>(null);
  const categories = useMemo(() => buildGalleryCategories(items), [items]);
  const filtered = useMemo(() => filterGalleryByCategory(items, category), [items, category]);
  const shown = limit ? filtered.slice(0, limit) : filtered;

  return (
    <>
      {categories.length > 2 ? (
        <div className="scrollbar-hide flex gap-2 overflow-x-auto px-5 pb-4">
          {categories.map((c) => (
            <MobileChip
              key={c.value}
              on={category === c.value}
              onClick={() => {
                setCategory(c.value);
                setOpen(null);
              }}
            >
              {c.value === "all" ? "All" : c.label}
            </MobileChip>
          ))}
        </div>
      ) : null}

      {shown.length > 0 ? (
        <div className="columns-2 gap-2 px-4">
          {shown.map((item, i) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setOpen(i)}
              aria-label={item.title || "Open photo"}
              className="mb-2 block w-full overflow-hidden rounded-xl bg-[#121212] transition-transform [break-inside:avoid] active:scale-[0.97]"
            >
              <img
                src={getOptimizedImageUrl(item.image_url, { width: 480, quality: 75, format: "webp" })}
                alt={item.title || ""}
                // On /gallery the first row is the largest first paint on a phone.
                loading={priority && i < 2 ? "eager" : "lazy"}
                {...(priority && i < 2 ? ({ fetchpriority: "high" } as Record<string, string>) : {})}
                decoding="async"
                onError={onImgError}
                className="block w-full object-cover"
                style={{ aspectRatio: TILE_RATIOS[i % TILE_RATIOS.length] }}
              />
            </button>
          ))}
        </div>
      ) : (
        <p className="mx-5 rounded-[14px] border border-dashed border-[#333] px-4 py-8 text-center text-[13px] text-[#8a8a8a]">
          No photos yet in this category.
        </p>
      )}

      <GalleryViewer items={shown} index={open} onChange={setOpen} />
    </>
  );
}

/** Full-screen photo viewer: counter + close on top, previous / category / next below. */
function GalleryViewer({ items, index, onChange }: { items: GalleryItem[]; index: number | null; onChange: (i: number | null) => void }) {
  const open = index !== null && !!items[index];
  const [last, setLast] = useState<number>(0);
  useEffect(() => {
    if (index !== null) setLast(index);
  }, [index]);

  useEffect(() => {
    if (!open) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onChange(null);
      if (e.key === "ArrowRight") onChange(((index as number) + 1) % items.length);
      if (e.key === "ArrowLeft") onChange(((index as number) - 1 + items.length) % items.length);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = previous;
      window.removeEventListener("keydown", onKey);
    };
  }, [open, index, items.length, onChange]);

  const current = items[open ? (index as number) : last];
  if (!current) return null;
  const go = (step: number) => onChange(((open ? (index as number) : last) + step + items.length) % items.length);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-hidden={!open}
      aria-label="Photo viewer"
      // Closed, its buttons must not take focus either (axe `aria-hidden-focus`).
      {...(open ? {} : INERT)}
      className={`fixed inset-0 z-[80] flex flex-col bg-black/[0.96] transition-opacity duration-300 ${open ? "opacity-100" : "pointer-events-none opacity-0"}`}
    >
      <div className="flex items-center justify-between px-4 pb-3 pt-14">
        <span className="text-[13px] font-medium tabular-nums text-white/70">
          {(open ? (index as number) : last) + 1} / {items.length}
        </span>
        <button
          type="button"
          onClick={() => onChange(null)}
          aria-label="Close"
          className="flex h-11 w-11 items-center justify-center rounded-full border border-white/20 text-white transition-transform active:scale-90"
        >
          <X className="h-[18px] w-[18px]" />
        </button>
      </div>
      <div className="flex min-h-0 flex-1 items-center justify-center px-3">
        <img
          key={current.id}
          src={getOptimizedImageUrl(current.image_url, { width: 1200, quality: 82, format: "webp" })}
          alt={current.title || ""}
          onError={onImgError}
          className="max-h-full max-w-full rounded-lg object-contain"
        />
      </div>
      <div className="flex items-center justify-between gap-3 px-4 pb-[max(36px,env(safe-area-inset-bottom))] pt-4">
        <button
          type="button"
          onClick={() => go(-1)}
          aria-label="Previous"
          className="flex h-[52px] w-[52px] items-center justify-center rounded-full border border-white/20 text-white transition-transform active:scale-90"
        >
          <ChevronLeft className="h-5 w-5" />
        </button>
        <span className="text-[11px] font-semibold uppercase tracking-[0.16em] text-accent">
          {current.category ? formatCategoryLabel(current.category) : ""}
        </span>
        <button
          type="button"
          onClick={() => go(1)}
          aria-label="Next"
          className="flex h-[52px] w-[52px] items-center justify-center rounded-full bg-white text-background transition-transform active:scale-90"
        >
          <ChevronRight className="h-5 w-5" />
        </button>
      </div>
    </div>
  );
}

/** `/gallery` below `lg`. */
export default function GalleryMobile({
  hero,
  items,
  loading,
}: {
  hero: { heading_1?: string; heading_2?: string; subtitle?: string };
  items: GalleryItem[];
  loading: boolean;
}) {
  return (
    <div className="theme-dark bg-background text-white lg:hidden">
      <MobilePlainHero heading={hero.heading_1} accent={hero.heading_2} subtitle={hero.subtitle} />
      <section className="bg-background pb-8 pt-1">
        {loading ? (
          <div className="columns-2 gap-2 px-4" aria-hidden="true">
            {TILE_RATIOS.map((ratio, i) => (
              <div key={i} className="mb-2 animate-pulse rounded-xl bg-[#121212]" style={{ aspectRatio: ratio }} />
            ))}
          </div>
        ) : (
          <GalleryBoard items={items} priority />
        )}
      </section>
    </div>
  );
}

/** The homepage Gallery section below `lg`: the same board, capped, with a link through. */
export function GallerySectionMobile({
  heading,
  headingAccent,
  items,
  limit,
  ctaText,
  ctaUrl,
}: {
  heading: string;
  headingAccent: string;
  items: GalleryItem[];
  limit: number;
  ctaText: string;
  ctaUrl: string;
}) {
  if (items.length === 0) return null;
  return (
    <section id={mobileSectionId("gallery")} className="scroll-mt-20 bg-background py-16 text-white lg:hidden">
      <MobileHeading text={heading} accent={headingAccent} className="mb-6 px-5" />
      <GalleryBoard items={items} limit={limit} />
      <div className="px-5 pt-2">
        <MobileArrowLink to={ctaUrl} className="text-accent">
          {ctaText}
        </MobileArrowLink>
      </div>
    </section>
  );
}
