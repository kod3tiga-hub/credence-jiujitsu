import { Helmet } from "react-helmet-async";
import { useState, useMemo } from "react";
import Footer from "@/components/Footer";
import { cn } from "@/lib/utils";
import { useGallery, usePageSection } from "@/hooks/useContent";
import { Camera } from "lucide-react";
import HeroPhoto from "@/components/shared/HeroPhoto";
import { getSectionDefaults } from "@/lib/pageSectionDefaults";
import { PAGE_CTA_DEFAULTS } from "@/lib/pageCtaDefaults";
import PageCtaBand from "@/components/shared/PageCtaBand";
import {
  GalleryCategoryChips,
  GalleryCountStrip,
  GalleryLightbox,
  GalleryMasonryGrid,
  GalleryMasonrySkeleton,
} from "@/components/gallery/GalleryMasonry";
import { buildGalleryCategories, filterGalleryByCategory } from "@/lib/galleryCategories";
import { MobileSwitch } from "@/components/mobile/mobileUi";
import GalleryMobile from "@/components/mobile/pages/GalleryMobile";
import { KICKER_CLS, PUBLIC_TYPE } from "@/lib/typeStyles";

export default function GalleryPage() {
  const { data: gallery, isLoading } = useGallery();
  const { data: heroData } = usePageSection("gallery", "hero");
  const hero = { ...getSectionDefaults("gallery", "hero"), ...heroData };
  const { data: headerData } = usePageSection("gallery", "header");
  const header = { ...getSectionDefaults("gallery", "header"), ...headerData };
  const { data: ctaData } = usePageSection("gallery", "cta");
  const cta = { ...PAGE_CTA_DEFAULTS.gallery, ...ctaData };
  // The stored photo; HeroPhoto sizes it to the screen.
  const heroBg = String(hero.background_image_url || "").trim();

  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<string>("all");

  const categories = useMemo(() => (gallery ? buildGalleryCategories(gallery) : []), [gallery]);
  const totalCategories = Math.max(categories.length - 1, 0);

  const filteredGallery = useMemo(
    () => (gallery ? filterGalleryByCategory(gallery, selectedCategory) : []),
    [gallery, selectedCategory],
  );

  const selectCategory = (value: string) => {
    setSelectedCategory(value);
    setLightboxIndex(null);
  };

  return (
    <>
      <Helmet>
        <title>Gallery | Credence Jiu Jitsu</title>
        <meta name="description" content="Browse photos from Credence Jiu Jitsu training sessions, competitions, and events. See our team in action." />
        <meta property="og:title" content="Gallery | Credence Jiu Jitsu" />
        <meta property="og:description" content="Browse photos from Credence Jiu Jitsu training sessions, competitions, and events." />
        <link rel="canonical" href="https://www.credencejiujitsu.com/gallery" />
      </Helmet>
      <div className="min-h-screen bg-background">
        {/* Mobile design below lg; the desktop page (children) is untouched and shows from lg. */}
        <MobileSwitch mobile={<GalleryMobile hero={hero} items={gallery || []} loading={isLoading} />}>
        <main>
          {/* Hero - editorial full-bleed, centered (matches schedule page) */}
          <section
            data-cms-section="hero"
            className="relative flex min-h-[44vh] flex-col overflow-hidden bg-background"
          >
            {heroBg && (
              <div className="absolute inset-0">
                <HeroPhoto url={heroBg} desktopOnly className="h-full w-full object-cover bw-technical" />
              </div>
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-background via-background/70 to-background/30" />
            <div className="pointer-events-none absolute inset-x-0 top-0 h-40 bg-gradient-to-b from-background/80 to-transparent" />
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-background/85 via-background/35 to-transparent" />

            <div className="container-custom relative z-10 flex flex-1 flex-col items-center justify-center py-20 text-center md:py-24">
              <h1 className={`text-5xl md:text-6xl ${PUBLIC_TYPE.pageTitle} font-black tracking-wider text-white`}>
                <span data-cms-section="hero" data-cms-field="heading_1" className="text-white">
                  {hero.heading_1}
                </span>{" "}
                <span data-cms-section="hero" data-cms-field="heading_2" className="text-accent">
                  {hero.heading_2}
                </span>
              </h1>
              {hero.subtitle && (
                <p
                  data-cms-section="hero"
                  data-cms-field="subtitle"
                  className={`mt-5 max-w-3xl text-lg text-white/80 md:text-xl ${PUBLIC_TYPE.pageSubtitle}`}
                >
                  {hero.subtitle}
                </p>
              )}
            </div>
          </section>

          {/* Body - dark editorial masonry */}
          <div className="bg-background pb-20 pt-10 md:pb-28 md:pt-12">
            <div className="container-custom">
              {/* Header: eyebrow + heading on the left, copy + stats on the right */}
              {!isLoading && gallery && gallery.length > 0 && (
                <div data-cms-section="header" className="grid grid-cols-1 lg:grid-cols-[1.15fr_0.85fr] gap-6 lg:gap-10 mb-7 border-b border-border/50 pb-6">
                  <div>
                    <div className="mb-4 flex items-center gap-2.5">
                      <span className="h-px w-6 bg-accent" aria-hidden="true" />
                      <span className={cn(KICKER_CLS, "text-accent")} data-cms-section="header" data-cms-field="kicker">{header.kicker}</span>
                    </div>
                    <h2 className={`font-display font-black uppercase leading-[0.9] tracking-[-0.01em] text-[clamp(30px,4vw,46px)] text-white ${PUBLIC_TYPE.blockTitle}`}>
                      <span data-cms-section="header" data-cms-field="heading_1">{header.heading_1}</span>{" "}
                      <span className="text-accent" data-cms-section="header" data-cms-field="heading_2">{header.heading_2}</span>
                    </h2>
                  </div>

                  <div className="flex flex-col justify-end gap-4">
                    <p className="text-[13px] leading-[1.65] text-foreground/70 max-w-[460px]" data-cms-section="header" data-cms-field="text">
                      {header.text}
                    </p>
                    <div className="flex gap-7">
                      <div>
                        <div className="font-display font-black text-[32px] leading-none text-white">
                          <span className="text-accent">{gallery.length}</span>
                        </div>
                        <div className="text-[9px] tracking-[0.14em] uppercase text-foreground/60 mt-1" data-cms-section="header" data-cms-field="photos_label">{header.photos_label}</div>
                      </div>
                      <div>
                        <div className="font-display font-black text-[32px] leading-none text-white">{totalCategories}</div>
                        <div className="text-[9px] tracking-[0.14em] uppercase text-foreground/60 mt-1" data-cms-section="header" data-cms-field="categories_label">{header.categories_label}</div>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {!isLoading && gallery && gallery.length > 0 && (
                <GalleryCategoryChips categories={categories} selected={selectedCategory} onSelect={selectCategory} />
              )}

              {isLoading ? (
                <GalleryMasonrySkeleton />
              ) : filteredGallery.length > 0 ? (
                <GalleryMasonryGrid items={filteredGallery} onOpen={setLightboxIndex} />
              ) : (
                /* Empty State */
                <div className="rounded-xl border border-dashed border-border bg-card/40 py-20 text-center">
                  <Camera className="w-14 h-14 text-foreground/30 mx-auto mb-4" />
                  <p className="text-foreground/70 text-base font-medium">
                    No photos yet in this category
                  </p>
                  <p className="text-foreground/50 text-sm mt-1">Check back soon</p>
                </div>
              )}

              {/* Footer count strip */}
              {!isLoading && filteredGallery.length > 0 && (
                <div className="mt-5 pt-4 border-t border-border/50">
                  <GalleryCountStrip shown={filteredGallery.length} />
                </div>
              )}
            </div>
          </div>

          {/* Closing CTA band (imageless dark band - the gallery already carries the imagery) */}
          <PageCtaBand cta={cta} kicker="Train with us" />
        </main>
        </MobileSwitch>
        <Footer />
      </div>

      <GalleryLightbox items={filteredGallery} index={lightboxIndex} onChange={setLightboxIndex} />
    </>
  );
}
