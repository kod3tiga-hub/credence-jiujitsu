import { useCallback, useMemo, useState } from "react";
import { getImageFallbackUrl, getOptimizedImageUrl } from "@/lib/imageDelivery";
import { cn } from "@/lib/utils";
import { PhotoLightbox, type LightboxPhoto } from "@/components/shared/PhotoLightbox";
import {
  TILE_SPAN_PATTERN,
  formatCategoryLabel,
  type GalleryCategory,
  type GalleryItem,
} from "@/lib/galleryCategories";

/**
 * The gallery's editorial masonry, shared by the `/gallery` page and its mini version on
 * the homepage (`GalleryPreview`) - the same split the public schedule uses. A change to
 * how a photo, a filter chip, or the lightbox looks belongs here, so both follow.
 */

const GRID_CLS = "grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 auto-rows-[10px] grid-flow-dense gap-[3px]";

export function GalleryCategoryChips({
  categories,
  selected,
  onSelect,
}: {
  categories: GalleryCategory[];
  selected: string;
  onSelect: (value: string) => void;
}) {
  return (
    <div className="mb-3 inline-flex flex-wrap gap-1.5 rounded-full border border-border bg-card p-1.5">
      {categories.map((category) => {
        const isActive = selected === category.value;
        return (
          <button
            key={category.value}
            type="button"
            aria-pressed={isActive}
            onClick={() => onSelect(category.value)}
            className={cn(
              "rounded-full px-4 py-1.5 font-barlow text-xs font-bold uppercase tracking-[0.06em] transition-colors",
              isActive
                ? "bg-accent text-accent-foreground"
                : "text-foreground/55 hover:text-accent",
            )}
          >
            {category.label}
            <span className="ml-1.5 opacity-50">{category.count}</span>
          </button>
        );
      })}
    </div>
  );
}

export function GalleryMasonrySkeleton({ tiles = TILE_SPAN_PATTERN.length * 2 }: { tiles?: number }) {
  return (
    <div className={GRID_CLS}>
      {Array.from({ length: tiles }).map((_, i) => (
        <div
          key={i}
          className="bg-card animate-pulse"
          style={{ gridRow: `span ${TILE_SPAN_PATTERN[i % TILE_SPAN_PATTERN.length]}` }}
        />
      ))}
    </div>
  );
}

export function GalleryMasonryGrid({
  items,
  onOpen,
}: {
  items: GalleryItem[];
  onOpen: (index: number) => void;
}) {
  const [loadedImages, setLoadedImages] = useState<Set<string>>(new Set());
  const onImageLoad = useCallback((url: string) => {
    setLoadedImages((prev) => new Set(prev).add(url));
  }, []);

  return (
    <div className={GRID_CLS}>
      {items.map((image, index) => {
        const thumbnailSrc = getOptimizedImageUrl(image.image_url, { width: 900, quality: 76, format: "webp" });
        const span = TILE_SPAN_PATTERN[index % TILE_SPAN_PATTERN.length];

        return (
          <button
            key={image.id}
            type="button"
            className="group relative w-full bg-card overflow-hidden text-left"
            style={{ gridRow: `span ${span}` }}
            onClick={() => onOpen(index)}
          >
            <img
              src={thumbnailSrc}
              srcSet={[320, 640, 900, 1280]
                .map((w) => `${getOptimizedImageUrl(image.image_url, { width: w, quality: 76, format: "webp" })} ${w}w`)
                .join(", ")}
              alt={image.title || "Gallery image"}
              className={`w-full h-full object-cover transition-all duration-500 ease-out group-hover:scale-[1.06] ${
                loadedImages.has(thumbnailSrc) ? "opacity-100" : "opacity-0"
              }`}
              onLoad={() => onImageLoad(thumbnailSrc)}
              onError={(event) => {
                const target = event.currentTarget;
                if (target.dataset.fallbackApplied === "true") return;
                target.dataset.fallbackApplied = "true";
                const fallbackSrc = getImageFallbackUrl(image.image_url);
                target.src = fallbackSrc;
                onImageLoad(fallbackSrc);
              }}
              loading="lazy"
              decoding="async"
              {...({ fetchpriority: "low" } as Record<string, string>)}
              sizes="(max-width: 768px) 50vw, (max-width: 1024px) 33vw, 25vw"
            />

            {/* Hover scrim */}
            <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/20 to-transparent opacity-0 transition-opacity duration-300 group-hover:opacity-100" />

            {/* Index number */}
            <span className="absolute top-3 right-4 font-display text-[11px] tracking-[0.1em] text-white/40 opacity-0 transition-opacity duration-300 group-hover:opacity-100 z-20">
              {String(index + 1).padStart(2, "0")}
            </span>

            {/* Caption */}
            <div className="absolute inset-0 z-20 flex flex-col justify-end p-4 opacity-0 transition-opacity duration-300 group-hover:opacity-100">
              {image.category && (
                <div className="text-[8px] tracking-[0.14em] uppercase font-semibold mb-1 text-accent">
                  {formatCategoryLabel(image.category)}
                </div>
              )}
              {(image.title || image.description) && (
                <div className="font-display text-[18px] md:text-[20px] leading-[0.95] uppercase text-white">
                  {image.title || image.description}
                </div>
              )}
            </div>

            {/* Skeleton placeholder while loading */}
            {!loadedImages.has(thumbnailSrc) && <div className="absolute inset-0 bg-card animate-pulse" />}
          </button>
        );
      })}
    </div>
  );
}

/** Full-screen viewer: Escape closes, arrow keys and a horizontal swipe step through. */
export function GalleryLightbox({
  items,
  index,
  onChange,
}: {
  items: GalleryItem[];
  index: number | null;
  onChange: (index: number | null) => void;
}) {
  // The viewer itself is shared with session photos (PhotoLightbox); the Gallery sizes its photos.
  const photos = useMemo<LightboxPhoto[]>(
    () =>
      items.map((item) => ({
        key: item.id,
        src: getOptimizedImageUrl(item.image_url, { width: 2048, quality: 84, format: "webp" }),
        fallbackSrc: getImageFallbackUrl(item.image_url),
        alt: item.title || "",
        title: item.title,
        description: item.description,
        badge: item.category ? formatCategoryLabel(item.category) : null,
      })),
    [items],
  );
  return <PhotoLightbox photos={photos} index={index} onChange={onChange} />;
}

/** "Showing N photos" + the dot strip under the grid. */
export function GalleryCountStrip({ shown, total }: { shown: number; total?: number }) {
  return (
    <div className="flex items-center gap-5">
      <span className="text-[11px] text-foreground/60 tracking-[0.08em]">
        Showing <b className="text-accent">{shown}</b>
        {total !== undefined && total > shown ? <> of {total}</> : null} photos
      </span>
      <div className="flex gap-1.5">
        {Array.from({ length: Math.max(1, Math.min(6, shown)) }).map((_, i) => (
          <span key={i} className={`w-1.5 h-1.5 rounded-full ${i === 0 ? "bg-accent" : "bg-border"}`} />
        ))}
      </div>
    </div>
  );
}
