import { DesktopCopy, PhoneCopy } from "@/components/mobile/mobileUi";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useHomepageSection, useGallery } from "@/hooks/useContent";
import { cn } from "@/lib/utils";
import SectionEyebrow from "@/components/shared/SectionEyebrow";
import { MaskedWords } from "@/components/shared/WelcomeTitle";
import { useIsCmsPreview } from "@/contexts/CmsPreviewContext";
import CommunityMobile from "@/components/mobile/CommunityMobile";
import { COMMUNITY_MAX_TAGS, COMMUNITY_SECTION_FALLBACKS } from "@/lib/homepageSectionFallbacks";
import { IMAGE_WIDTHS, responsiveImage, showOriginalImage } from "@/lib/imageDelivery";

// Dark band, sharing the `--dark-band` token with LocationSection so the two stay in sync.
// Set inline so it wins over `.homepage-light-section { background-color:#fff }`.
const BAND_BG = "hsl(var(--dark-band))";

const SLIDE_INTERVAL_MS = 5000;

// Crossfading image slideshow that fills its (relative) parent. Renders a single
// static image when given one slide; auto-rotates when given several.
function ImageSlides({ slides }: { slides: string[] }) {
  const [idx, setIdx] = useState(0);

  // Restart from the first slide whenever the picked set changes.
  useEffect(() => {
    setIdx(0);
  }, [slides.length]);

  useEffect(() => {
    if (slides.length <= 1) return;
    const t = setInterval(() => setIdx((i) => (i + 1) % slides.length), SLIDE_INTERVAL_MS);
    return () => clearInterval(t);
  }, [slides.length]);

  if (slides.length === 0) return null;

  return (
    <>
      {slides.map((src, i) => (
        <img
          key={`${src}-${i}`}
          {...responsiveImage(src, { widths: IMAGE_WIDTHS.half, sizes: "56vw" })}
          onError={(e) => showOriginalImage(e.currentTarget, src)}
          alt="Credence Jiu Jitsu community"
          className={cn(
            "absolute inset-0 h-full w-full object-cover transition-opacity duration-1000 ease-in-out",
            i === idx ? "opacity-100" : "opacity-0",
          )}
          loading="lazy"
          decoding="async"
        />
      ))}
    </>
  );
}

export default function Community() {
  const isCmsPreview = useIsCmsPreview();
  const { data, isLoading } = useHomepageSection("community");

  // Gallery-sourced slideshow images. Only fetch the gallery when this section
  // actually references it (most homepages fall back to the single image).
  const galleryIds = Array.isArray(data?.gallery_image_ids)
    ? (data.gallery_image_ids as unknown[]).filter(
        (id): id is string => typeof id === "string" && id.trim().length > 0,
      )
    : [];
  const { data: galleryRows } = useGallery(undefined, undefined, { enabled: galleryIds.length > 0 });

  if (isLoading) {
    return <section className="min-h-[320px] animate-pulse" style={{ backgroundColor: BAND_BG }} aria-hidden="true" />;
  }

  if (!data) return null;

  const c = data;
  const showStats = c.show_stats !== false;
  const stats = showStats && Array.isArray(c.stats) ? c.stats : [];
  const cmsTags = Array.isArray(c.highlight_tags)
    ? c.highlight_tags.filter((tag: unknown): tag is string => typeof tag === "string" && tag.trim().length > 0)
    : [];
  const displayTags = cmsTags.slice(0, COMMUNITY_MAX_TAGS);
  const image = typeof c.image_url === "string" && c.image_url.trim() ? c.image_url : "";

  // Keep the line1 → accent word-rise stagger continuous across the two heading spans.
  const headingLine1 = String(c.heading_line1 || "");
  const headingAccent = String(c.heading_accent || "");
  const headingLine1WordCount = headingLine1.trim().split(/\s+/).filter(Boolean).length;

  // Resolve picked gallery IDs → image URLs (in the order chosen in the CMS).
  // Falls back to the single `image_url` when no gallery images are selected.
  const galleryById = new Map<string, string>();
  (galleryRows || []).forEach((g) => {
    if (g?.id && typeof g.image_url === "string" && g.image_url.trim()) {
      galleryById.set(g.id, g.image_url);
    }
  });
  const gallerySlides = galleryIds
    .map((id) => galleryById.get(id))
    .filter((url): url is string => Boolean(url));
  const slides = gallerySlides.length > 0 ? gallerySlides : image ? [image] : [];

  const storyUrl = typeof c.story_url === "string" && c.story_url.trim() ? c.story_url : COMMUNITY_SECTION_FALLBACKS.story_url;
  const storyText = String(c.story_text || "").trim() || COMMUNITY_SECTION_FALLBACKS.story_text;
  const dedicationStat = showStats
    ? stats.find((stat: any) => String(stat?.label || "").toLowerCase().includes("dedication")) || stats[stats.length - 1] || null
    : null;
  // Index in `stats`, so the inline-edit anchors below address the right row.
  const dedicationIndex = dedicationStat ? stats.indexOf(dedicationStat) : -1;

  return (
    <>
    <PhoneCopy>
      <CommunityMobile
        slides={slides}
        headingLine1={headingLine1}
        headingAccent={headingAccent}
        bodyText={String(c.body_text || "")}
        bodyText2={String(c.body_text_2 || "")}
        tags={displayTags}
        storyUrl={storyUrl}
        storyText={storyText}
      />
    </PhoneCopy>
    <DesktopCopy>
    <section
      id="community"
      className="homepage-light-section relative overflow-hidden"
      style={{ backgroundColor: BAND_BG }}
    >
      {/*  Tatami / quadrant grid  */}
      {/* Thin brand-green seams: coarse "competition quadrant" lines layered over
          finer "tatami mat" lines, so the dark band reads as a planned system
          rather than empty space. Masked to fade toward the edges. */}
      <div
        className="pointer-events-none absolute inset-0"
        aria-hidden="true"
        style={{
          backgroundImage: `
            repeating-linear-gradient(to right, hsl(var(--accent) / 0.12) 0 1px, transparent 1px 352px),
            repeating-linear-gradient(to bottom, hsl(var(--accent) / 0.12) 0 1px, transparent 1px 352px),
            repeating-linear-gradient(to right, hsl(var(--accent) / 0.055) 0 1px, transparent 1px 88px),
            repeating-linear-gradient(to bottom, hsl(var(--accent) / 0.055) 0 1px, transparent 1px 88px)
          `,
          backgroundPosition: "center",
          maskImage: "radial-gradient(125% 105% at 28% 50%, #000 50%, transparent 100%)",
          WebkitMaskImage: "radial-gradient(125% 105% at 28% 50%, #000 50%, transparent 100%)",
        }}
      />

      {/*  Image layer  */}
      {/* Desktop: full-bleed to the right edge of the screen. */}
      <div className="hidden lg:block absolute inset-y-0 right-0 w-[56%] xl:w-[54%]">
        <div className="relative h-full w-full overflow-hidden border-l border-accent/20 bg-black/30">
          <ImageSlides slides={slides} />
          {/* legibility + a soft left fade so the card edge melts into the image */}
          <div className="absolute inset-0 bg-gradient-to-t from-black/20 via-transparent to-transparent" />
          <div className="absolute inset-0 bg-gradient-to-r from-black/15 via-transparent to-transparent" />

          {/* framing accents (kept inside bounds - section clips overflow) */}
          <div className="absolute top-5 right-5 h-16 w-16 border-t-2 border-r-2 border-accent/70" />
          <div className="absolute bottom-5 left-5 h-16 w-16 border-b-2 border-l-2 border-accent/70" />

          {dedicationStat && (
            <div className="absolute bottom-6 right-6 rounded-md bg-accent px-4 py-3">
              <div className="font-display text-[36px] font-black leading-none text-background">
                <span data-cms-field={`stats.${dedicationIndex}.value`}>{dedicationStat?.value}</span>
                <span data-cms-field={`stats.${dedicationIndex}.suffix`}>{dedicationStat?.suffix}</span>
              </div>
              <div className="mt-0.5 text-[9px] uppercase tracking-[0.1em] text-background/70" data-cms-field={`stats.${dedicationIndex}.label`}>
                {dedicationStat?.label}
              </div>
            </div>
          )}
        </div>
      </div>

      {/*  Content card (overlaps the image - Z-depth)  */}
      <div className="container-custom relative z-10 pb-14 lg:py-32">
        <div className="relative z-10 lg:w-[52%] xl:w-[50%]">
          {/* offset shadow-block behind the card for extra depth */}
          <div className="absolute -bottom-3 -left-3 hidden h-full w-full rounded-xl bg-accent/15 lg:block" aria-hidden="true" />

          <div className="relative -mt-12 rounded-xl border-l-[3px] border-accent bg-white p-7 pb-10 shadow-2xl sm:p-9 sm:pb-12 lg:mt-0 lg:p-11 lg:pb-14">
            <SectionEyebrow animated className="mb-3.5" cmsField="badge_text">{c.badge_text}</SectionEyebrow>

            <h2 className="mb-5 font-display text-[clamp(36px,3.6vw,58px)] font-black uppercase leading-[0.88] tracking-[-0.01em]">
              <span className="block text-foreground">
                <MaskedWords text={headingLine1} cmsField="heading_line1" />
              </span>
              <span className="block text-accent">
                <MaskedWords text={headingAccent} startIndex={headingLine1WordCount} cmsField="heading_accent" />
              </span>
            </h2>

            <p className="mb-2.5 max-w-[470px] text-[15px] font-light leading-[1.7] text-foreground/70" data-cms-field="body_text">{c.body_text}</p>
            {c.body_text_2 && <p className="mb-5 max-w-[470px] text-[15px] font-light leading-[1.7] text-foreground/70"><span data-cms-field="body_text_2">{c.body_text_2}</span></p>}

            {displayTags.length > 0 ? (
              <div className="mb-8 flex flex-wrap gap-2">
                {displayTags.map((tag: string, i: number) => (
                  <span
                    key={`${tag}-${i}`}
                    data-cms-field={`highlight_tags.${i}`}
                    className="rounded border border-border/70 px-3 py-1.5 text-[10px] uppercase tracking-[0.07em] text-muted-foreground/80"
                  >
                    {tag}
                  </span>
                ))}
              </div>
            ) : null}

            <div>
              <Link to={storyUrl} className="inline-flex w-fit items-center gap-2 font-barlow text-[13px] uppercase tracking-[0.07em] text-accent-ink transition-all hover:gap-3.5">
                <span data-cms-field="story_text">{storyText}</span>
                <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                  <path d="M3 8h10M9 4l4 4-4 4" />
                </svg>
              </Link>
            </div>
          </div>
        </div>
      </div>
    </section>
    </DesktopCopy>
    </>
  );
}
