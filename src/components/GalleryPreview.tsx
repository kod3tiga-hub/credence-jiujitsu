import { useMemo, useState } from "react";
import { useIsCmsPreview } from "@/contexts/CmsPreviewContext";
import { useGallery, useHomepageSection } from "@/hooks/useContent";
import { MobileSwitch } from "@/components/mobile/mobileUi";
import { GallerySectionMobile } from "@/components/mobile/pages/GalleryMobile";
import SectionEyebrow from "@/components/shared/SectionEyebrow";
import SectionLink from "@/components/shared/SectionLink";
import { SECTION_ITEM_LIMITS, SECTION_LINK_FALLBACKS } from "@/lib/homepageSectionFallbacks";
import {
  GalleryCategoryChips,
  GalleryCountStrip,
  GalleryLightbox,
  GalleryMasonryGrid,
  GalleryMasonrySkeleton,
} from "@/components/gallery/GalleryMasonry";
import { buildGalleryCategories, filterGalleryByCategory, type GalleryItem } from "@/lib/galleryCategories";

/**
 * The homepage Gallery section: a mini version of `/gallery` (same header, chips, masonry and
 * lightbox), capped at `item_limit` photos with a link to the full page. The pool is the photos
 * picked in Admin → Content → Homepage → Gallery, or the whole gallery; a category filter
 * applies before the cap.
 */

const DEFAULT_LIMIT = SECTION_ITEM_LIMITS.gallery;

const pickText = (...values: unknown[]) => {
  for (const value of values) {
    if (typeof value !== "string") continue;
    const trimmed = value.trim();
    if (trimmed) return trimmed;
  }
  return "";
};

/** Reads a CMS text under any of its historical key names, at any nesting depth. */
const readCmsText = (source: unknown, aliases: string[]) => {
  const normalize = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, "");
  const targets = aliases.map(normalize);
  const queue: unknown[] = [source];

  while (queue.length > 0) {
    const current = queue.shift();
    if (!current || typeof current !== "object") continue;

    for (const [key, value] of Object.entries(current as Record<string, unknown>)) {
      if (typeof value === "string" && targets.includes(normalize(key))) {
        const trimmed = value.trim();
        if (trimmed) return trimmed;
      }
    }

    for (const value of Object.values(current as Record<string, unknown>)) {
      if (value && typeof value === "object" && !Array.isArray(value)) {
        queue.push(value);
      }
    }
  }

  return "";
};

export default function GalleryPreview() {
  // The editor previews a switched-off section too: hidden on the site, not in the preview.
  const isCmsPreview = useIsCmsPreview();
  const { data: gallery, isLoading } = useGallery();
  const { data: sectionConfig, isLoading: isSectionLoading } = useHomepageSection("gallery");

  const [selectedCategory, setSelectedCategory] = useState<string>("all");
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);

  const selectedIds = useMemo(
    () => (Array.isArray(sectionConfig?.selected_gallery_ids) ? (sectionConfig.selected_gallery_ids as string[]) : []),
    [sectionConfig?.selected_gallery_ids],
  );

  const limit =
    typeof sectionConfig?.item_limit === "number" && sectionConfig.item_limit > 0
      ? sectionConfig.item_limit
      : DEFAULT_LIMIT;

  const pool: GalleryItem[] = useMemo(() => {
    const all = (gallery || []).map((item) => ({
      id: item.id,
      image_url: item.image_url,
      title: item.title,
      description: item.description,
      category: item.category,
    }));
    if (selectedIds.length === 0) return all;
    const byId = new Map(all.map((item) => [item.id, item]));
    const picked = selectedIds.map((id) => byId.get(id)).filter(Boolean) as GalleryItem[];
    return picked.length > 0 ? picked : all;
  }, [gallery, selectedIds]);

  const categories = useMemo(() => buildGalleryCategories(pool), [pool]);
  const totalCategories = Math.max(categories.length - 1, 0);

  const inCategory = useMemo(() => filterGalleryByCategory(pool, selectedCategory), [pool, selectedCategory]);
  const shown = useMemo(() => inCategory.slice(0, limit), [inCategory, limit]);

  const selectCategory = (value: string) => {
    setSelectedCategory(value);
    setLightboxIndex(null);
  };

  const badgeText = pickText(readCmsText(sectionConfig, ["badge_text", "badge"]));
  const heading = pickText(readCmsText(sectionConfig, ["heading", "title", "heading_line_1", "heading_line1"]));
  const headingAccent = pickText(
    readCmsText(sectionConfig, ["heading_accent", "title_accent", "heading_line_2", "heading_line2"]),
  );
  const subtitle = pickText(
    readCmsText(sectionConfig, ["subtitle", "sub_title", "subheading", "description", "body_text"]),
  );
  const ctaText = pickText(readCmsText(sectionConfig, ["cta_text", "cta_label", "button_text", "link_text"])) || SECTION_LINK_FALLBACKS.gallery.cta_text;
  const ctaUrl = pickText(readCmsText(sectionConfig, ["cta_url", "cta_link", "button_url", "link_url", "url"])) || SECTION_LINK_FALLBACKS.gallery.cta_url;

  if (isSectionLoading) {
    return <section className="min-h-[320px] bg-background animate-pulse" aria-hidden="true" />;
  }

  if (!sectionConfig) return null;

  if (sectionConfig.is_enabled === false && !isCmsPreview) return null;

  return (
    <MobileSwitch
      mobile={
        <GallerySectionMobile
          heading={heading}
          headingAccent={headingAccent}
          items={pool}
          limit={limit}
          ctaText={ctaText}
          ctaUrl={ctaUrl}
        />
      }
    >
      <section id="gallery" className="bg-background section-padding-compact">
        <div className="container-custom">
          {/* Header: eyebrow + heading on the left, copy + stats on the right (as on /gallery) */}
          <div className="grid grid-cols-1 lg:grid-cols-[1.15fr_0.85fr] gap-6 lg:gap-10 mb-7 border-b border-border/50 pb-6">
            <div>
              <SectionEyebrow className="mb-4" cmsField="badge_text">{badgeText}</SectionEyebrow>
              <h2 className="section-heading">
                <span className="block text-white" data-cms-field="heading">{heading}</span>
                <span className="block text-accent" data-cms-field="heading_accent">{headingAccent}</span>
              </h2>
            </div>

            <div className="flex flex-col justify-end gap-4">
              <p className="text-[13px] leading-[1.65] text-foreground/70 max-w-[460px]" data-cms-field="subtitle">
                {subtitle}
              </p>
              <div className="flex gap-7">
                <div>
                  <div className="font-display font-black text-[32px] leading-none text-white">
                    <span className="text-accent">{pool.length}</span>
                  </div>
                  <div className="text-[9px] tracking-[0.14em] uppercase text-foreground/60 mt-1">Photos</div>
                </div>
                <div>
                  <div className="font-display font-black text-[32px] leading-none text-white">{totalCategories}</div>
                  <div className="text-[9px] tracking-[0.14em] uppercase text-foreground/60 mt-1">Categories</div>
                </div>
              </div>
            </div>
          </div>

          {pool.length > 0 ? (
            <GalleryCategoryChips categories={categories} selected={selectedCategory} onSelect={selectCategory} />
          ) : null}

          {isLoading ? (
            <GalleryMasonrySkeleton tiles={Math.min(limit, 8)} />
          ) : shown.length > 0 ? (
            <GalleryMasonryGrid items={shown} onOpen={setLightboxIndex} />
          ) : (
            <div className="rounded-xl border border-dashed border-border bg-card/40 py-16 text-center">
              <p className="text-sm text-foreground/60">No photos yet in this category.</p>
            </div>
          )}

          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mt-5 pt-4 border-t border-border/50">
            <GalleryCountStrip shown={shown.length} total={inCategory.length} />
            {ctaText ? (
              <SectionLink to={ctaUrl} variant="outline"><span data-cms-field="cta_text">{ctaText}</span></SectionLink>
            ) : null}
          </div>
        </div>
      </section>

      <GalleryLightbox items={shown} index={lightboxIndex} onChange={setLightboxIndex} />
    </MobileSwitch>
  );
}
