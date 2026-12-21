import { DesktopCopy, PhoneCopy } from "@/components/mobile/mobileUi";
import { Button } from "@/components/ui/button";
import { useHomepageSection } from "@/hooks/useContent";
import { getImageFallbackUrl, getOptimizedImageUrl } from "@/lib/imageDelivery";
import { ArrowRight } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useIsCmsPreview } from "@/contexts/CmsPreviewContext";
import { scrollToSection } from "@/lib/scrollToSection";
import HeroMobile from "@/components/mobile/HeroMobile";
import HeroBackgroundVideo, { heroVideoEnabled } from "@/components/HeroBackgroundVideo";
import authHero768Webp from "@/assets/auth/auth-training-768.webp";
import authHero1280Webp from "@/assets/auth/auth-training-1280.webp";
import { HERO_SECTION_FALLBACKS, HERO_SIGN_IN_PATHS } from "@/lib/homepageSectionFallbacks";
import { useStaticHandover } from "@/lib/prerenderBoot";

export default function Hero() {
  const navigate = useNavigate();
  const isCmsPreview = useIsCmsPreview();
  const { data, isLoading } = useHomepageSection("hero");
  // Over a prerendered page the entrance already played on the copy this render replaces: start
  // in its end state (zoom 1, spotlight at 0.4, lines in place) instead of playing it twice.
  const skipEntrance = useStaticHandover();

  if (isLoading || !data) {
    return (
      <section className="relative min-h-screen supports-[height:100svh]:min-h-[100svh] flex items-center justify-start overflow-hidden">
        <div className="absolute inset-0">
          <div className="w-full h-full bg-gradient-to-br from-background via-background/90 to-background/80" />
          <div className="absolute inset-0 bg-gradient-to-t from-background via-transparent to-transparent" />
        </div>

        <div className="hero-nav-container py-10 md:py-12 relative">
          <div className="max-w-3xl space-y-7 animate-pulse">
            <div className="h-4 w-56 bg-accent/20 rounded" />
            <div className="space-y-3">
              <div className="h-14 w-full bg-accent/10 rounded" />
              <div className="h-14 w-4/5 bg-accent/10 rounded" />
            </div>
            <div className="h-8 w-3/4 bg-accent/10 rounded" />
            <div className="h-6 w-3/5 bg-accent/10 rounded" />
            <div className="flex flex-col sm:flex-row gap-4">
              <div className="h-12 w-40 bg-accent/20 rounded" />
              <div className="h-12 w-40 bg-accent/10 rounded" />
            </div>
          </div>
        </div>
      </section>
    );
  }

  const c = data;
  const primaryUrl = c.cta_primary_url || HERO_SECTION_FALLBACKS.cta_primary_url;
  const secondaryUrl = c.cta_secondary_url || HERO_SECTION_FALLBACKS.cta_secondary_url;
  const primaryText = String(c.cta_primary_text || "").trim();
  const secondaryText = String(c.cta_secondary_text || "").trim();

  const handlePrimary = () => {
    if (primaryUrl.startsWith("#")) {
      scrollToSection(primaryUrl.slice(1));
    } else {
      navigate(HERO_SIGN_IN_PATHS.includes(primaryUrl) ? HERO_SECTION_FALLBACKS.cta_primary_url : primaryUrl);
    }
  };

  const handleSecondary = () => {
    if (secondaryUrl.startsWith("#")) {
      scrollToSection(secondaryUrl.slice(1));
    } else {
      navigate(secondaryUrl);
    }
  };

  const bgImage = c.background_image_url || "";
  const bgImageSrc = getOptimizedImageUrl(bgImage, { width: 1920, quality: 80, format: "webp" });
  const bgImageSrcset = bgImage
    ? [320, 768, 1280, 1920]
        .map((w) => `${getOptimizedImageUrl(bgImage, { width: w, quality: 80, format: "webp" })} ${w}w`)
        .join(", ")
    : undefined;
  // Mobile has its own photo (Admin → Homepage → Hero → Mobile Background Image); without
  // one it uses the sign-in page photo, as the mobile design does.
  const mobileBg = String(c.mobile_background_image_url || "").trim();
  const mobileBgSrc = mobileBg
    ? getOptimizedImageUrl(mobileBg, { width: 768, quality: 80, format: "webp" })
    : authHero768Webp;
  const mobileBgSrcset = mobileBg
    ? [320, 768, 1280].map((w) => `${getOptimizedImageUrl(mobileBg, { width: w, quality: 80, format: "webp" })} ${w}w`).join(", ")
    : `${authHero768Webp} 768w, ${authHero1280Webp} 1280w`;
  // Admin → Homepage → Hero → Play background video (missing = on). Off = the photos only.
  const showVideo = heroVideoEnabled(c);
  const badgeText = String(c.badge_text || "").trim();
  const subtitleExtra = String(c.subtitle_extra || c.subtitle || c.subtext || "").trim();
  const heroLines = [
    { key: "line1", text: String(c.title_line1 || "").trim(), className: "hero-title-1 text-foreground" },
    { key: "line2", text: String(c.title_line2 || "").trim(), className: "hero-title-2 text-muted-foreground" },
    { key: "line3", text: String(c.title_line3 || "").trim(), className: "hero-title-3" },
  ].filter((line) => line.text);

  return (
    <>
    {/* Mobile design (below lg). The desktop hero below only shows from lg. */}
    <PhoneCopy>
      <HeroMobile
        lines={heroLines.map(({ key, text }) => ({ key, text }))}
        subtitle={subtitleExtra}
        imageRaw={mobileBg || mobileBgSrc}
        imageSrc={mobileBgSrc}
        imageSrcSet={mobileBgSrcset}
        primaryText={primaryText}
        secondaryText={secondaryText}
        onPrimary={handlePrimary}
        onSecondary={handleSecondary}
        showVideo={showVideo}
      />
    </PhoneCopy>
    <DesktopCopy>
    <section className="relative min-h-screen supports-[height:100svh]:min-h-[100svh] flex items-center justify-start overflow-hidden">
      <div className="absolute inset-0 bg-black">
        {/* The 200px offset frames the photo beside the two-column `hero-grid`; below lg
            the grid collapses to one column, so the same shift would leave the left half
            of the screen as flat black. Keep this breakpoint and `.hero-grid`'s in sync.
            Only the photo is shifted: the video below covers the full width. */}
        {bgImage && (
          <div className="absolute inset-0 translate-x-0 lg:translate-x-[200px]" data-hero-photo-frame>
            <img
              src={bgImageSrc}
              srcSet={bgImageSrcset}
              alt="Brazilian Jiu-Jitsu training at Credence"
              loading="eager"
              decoding="async"
              // React 18.3 types only know camelCase `fetchPriority`, but only lowercase
              // `fetchpriority` actually renders to the DOM - spread it to satisfy both.
              {...({ fetchpriority: "high" } as Record<string, string>)}
              // This copy is hidden below lg (the mobile hero has its own photo); the 1px
              // size there makes a phone pick the smallest candidate instead of a full one.
              sizes="(max-width: 1023px) 1px, 100vw"
              className={skipEntrance ? "w-full h-full object-cover" : "w-full h-full object-cover animate-hero-flash-zoom"}
              onError={(event) => {
                const image = event.currentTarget;
                if (image.dataset.fallbackApplied === "true") return;
                image.dataset.fallbackApplied = "true";
                image.src = getImageFallbackUrl(bgImage);
              }}
            />
          </div>
        )}
        {/* Plays over the photo once it can, edge to edge (no 200px shift); the photo shows
            while it loads, with reduced motion, or if it fails. The left-to-right scrim appears
            with the film only, so the headline over the uncovered left side stays readable. */}
        <HeroBackgroundVideo
          screen="desktop"
          enabled={showVideo}
          className={skipEntrance ? undefined : "animate-hero-flash-zoom"}
          scrimClassName="bg-gradient-to-r from-black/70 via-black/30 to-transparent"
        />
        <div className={skipEntrance ? "absolute inset-0 bg-black/90 opacity-40" : "absolute inset-0 bg-black/90 animate-hero-spotlight"} aria-hidden="true" />
      </div>

      <div className="hero-nav-container py-10 md:py-12 relative z-10">
        <div className="hero-grid">
          <div className="hero-text-col">
            <div className="space-y-6">
              {badgeText && (
                <div
                  data-cms-field="badge_text"
                  className="inline-flex items-center rounded-full border border-accent/40 px-4 py-1.5 font-barlow text-xs md:text-sm font-semibold uppercase tracking-[0.18em] text-accent"
                >
                  {badgeText}
                </div>
              )}
              {/* The `vh` term only ever wins on a wide-but-short viewport - which is what
                  zooming in produces - so the headline stops pushing the CTAs off screen. */}
              <h1 className="font-display font-extrabold tracking-tight leading-[0.88] text-[clamp(54.4px,min(10.224vw,17vh),128px)] uppercase">
                {heroLines.map((line, index) => (
                  <span
                    key={line.key}
                    data-text={line.key === "line3" ? line.text : undefined}
                    data-cms-field={`title_line${line.key.slice(4)}`}
                    className={skipEntrance ? `block ${line.className}` : `block ${line.className} animate-hero-hit will-change-transform will-change-filter`}
                    style={{ animationDelay: `${index * 0.1}s` }}
                  >
                    {line.text}
                  </span>
                ))}
              </h1>
              {subtitleExtra && (
                <p
                  data-cms-field="subtitle_extra"
                  className="font-barlow text-[17.1px] md:text-[20.9px] text-[#ffffff] leading-relaxed max-w-[620px] translate-y-[9px]"
                >
                  {subtitleExtra}
                </p>
              )}
            </div>
            <div className="mt-7 translate-y-6">
              <div
                className="flex flex-col sm:flex-row items-start sm:items-center gap-4"
              >
              {/* A button whose text is empty is left out, as on the phone. */}
              {primaryText && <Button
                variant="ghost"
                size="lg"
                onClick={handlePrimary}
                className="group relative origin-left scale-95 overflow-visible bg-transparent text-black hover:bg-transparent rounded-none font-barlow font-bold uppercase tracking-[0.16em]"
              >
                <span className="absolute inset-0 z-0 bg-white [clip-path:polygon(0_0,calc(100%-15px)_0,100%_15px,100%_100%,15px_100%,0_calc(100%-15px))]" />
                <span
                  className={`relative z-10 inline-flex items-center gap-2 transition-opacity duration-150${isCmsPreview ? "" : " group-hover:opacity-0"}`}
                >
                  <span data-cms-field="cta_primary_text">{primaryText}</span>
                  <ArrowRight className="w-4 h-4 text-black" />
                </span>
                {/* The hover layer covers the label, so inside the CMS preview it is left
                    out - otherwise a click lands on it and the label cannot be edited. */}
                {!isCmsPreview && <span className="hero-cta-shimmer absolute inset-0 z-20 inline-flex items-center justify-center gap-2 overflow-hidden bg-accent text-black opacity-0 transition-[transform,opacity] duration-200 ease-overshoot group-hover:-translate-x-[5px] group-hover:-translate-y-[5px] group-hover:opacity-100 [clip-path:polygon(0_0,calc(100%-15px)_0,100%_15px,100%_100%,15px_100%,0_calc(100%-15px))]">
                  {primaryText}
                  <ArrowRight className="w-4 h-4 text-black" />
                </span>}
              </Button>}
              {secondaryText && <Button
                variant="ghost"
                size="lg"
                onClick={handleSecondary}
                className="group relative origin-left scale-95 overflow-visible bg-transparent text-white hover:text-accent hover:bg-transparent rounded-none px-7"
              >
                <svg
                  className="pointer-events-none absolute inset-0 !h-full !w-full"
                  viewBox="0 0 100 100"
                  preserveAspectRatio="none"
                  fill="none"
                  aria-hidden="true"
                >
                  <path
                    d="M1 1 L91 1 L99 15 L99 99"
                    stroke="hsl(var(--accent))"
                    strokeWidth="1"
                    vectorEffect="non-scaling-stroke"
                    className="opacity-0 [stroke-dasharray:400] [stroke-dashoffset:400] transition-[stroke-dashoffset,opacity] duration-500 ease-out group-hover:opacity-100 group-hover:[stroke-dashoffset:0]"
                  />
                  <path
                    d="M99 99 L9 99 L1 85 L1 1"
                    stroke="hsl(var(--accent))"
                    strokeWidth="1"
                    vectorEffect="non-scaling-stroke"
                    className="opacity-0 [stroke-dasharray:400] [stroke-dashoffset:400] transition-[stroke-dashoffset,opacity] duration-500 ease-out group-hover:opacity-100 group-hover:[stroke-dashoffset:0]"
                  />
                </svg>
                <span data-cms-field="cta_secondary_text">{secondaryText}</span>
              </Button>}
              </div>
            </div>
          </div>

          <div className="hidden lg:block" aria-hidden="true" />
        </div>
      </div>
    </section>
    </DesktopCopy>
    </>
  );
}
