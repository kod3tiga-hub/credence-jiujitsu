import { DesktopCopy, PhoneCopy } from "@/components/mobile/mobileUi";
import { LazyMotion, domAnimation, m, useReducedMotion } from "framer-motion";
import GoogleReviewShot from "./shared/GoogleReviewShot";
import { splitTestimonials } from "@/lib/testimonials";
import { useIsCmsPreview } from "@/contexts/CmsPreviewContext";
import { useHomepageSection, useTestimonials } from "@/hooks/useContent";
import SectionEyebrow from "./shared/SectionEyebrow";
import SectionLink from "./shared/SectionLink";
import { SECTION_ITEM_LIMITS, SECTION_LINK_FALLBACKS } from "@/lib/homepageSectionFallbacks";
import { MaskedWords, RevealText } from "@/components/shared/WelcomeTitle";
import TestimonialsMobile from "@/components/mobile/TestimonialsMobile";

// The Google reviews stacked one under another, every word visible (no card covers
// another), kept tight because the homepage is long: full column width (a wider card is a
// shorter one), small gaps, a gentle left/right zig-zag and tilt.
const STACK = [
  { className: "w-[96%] self-start", rotate: -1 },
  { className: "mt-4 w-[96%] self-end", rotate: 0.8 },
  { className: "mt-4 w-[96%] self-start", rotate: -0.6 },
];

// Each card drops in after the one before; replays when the section comes back into view,
// as the headings do.
const DROP_EASE = [0.22, 1, 0.36, 1] as const;
const dropIn = (rotate: number, index: number) => ({
  hidden: { opacity: 0, y: 40, scale: 0.95, rotate: 0 },
  in: { opacity: 1, y: 0, scale: 1, rotate, transition: { duration: 0.7, ease: DROP_EASE, delay: 0.1 + index * 0.15 } },
});

export default function Testimonials() {
  // The editor previews a switched-off section too: hidden on the site, not in the preview.
  const isCmsPreview = useIsCmsPreview();
  const reduceMotion = useReducedMotion();
  const { data: testimonials, isLoading } = useTestimonials(false);
  const { data: sectionConfig, isLoading: isSectionLoading } = useHomepageSection("testimonials");

  if (sectionConfig?.is_enabled === false && !isCmsPreview) return null;

  if (isSectionLoading) {
    return <section className="min-h-[320px] bg-background animate-pulse" aria-hidden="true" />;
  }

  if (!sectionConfig) return null;

  const pickText = (...values: unknown[]) => {
    for (const value of values) {
      if (typeof value !== "string") continue;
      const trimmed = value.trim();
      if (trimmed) return trimmed;
    }
    return "";
  };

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

  const badgeText = pickText(readCmsText(sectionConfig, ["badge_text", "badge"]));
  const heading = pickText(readCmsText(sectionConfig, ["heading", "title", "heading_line_1", "heading_line1"]));
  const headingAccent = pickText(readCmsText(sectionConfig, ["heading_accent", "title_accent", "heading_line_2", "heading_line2"]));
  const subtitle = pickText(readCmsText(sectionConfig, ["subtitle", "sub_title", "subheading", "description", "body_text"]));
  const ctaText = pickText(readCmsText(sectionConfig, ["cta_text", "cta_label", "button_text", "link_text"])) || SECTION_LINK_FALLBACKS.testimonials.cta_text;
  const ctaUrl = pickText(readCmsText(sectionConfig, ["cta_url", "cta_link", "button_url", "link_url", "url"])) || SECTION_LINK_FALLBACKS.testimonials.cta_url;

  // Only the Google review screenshots (at most 3) - member stories stay on /testimonials.
  // With none shown the section is hidden; the editor preview keeps it so it can be edited.
  const { googleReviews } = splitTestimonials(testimonials);
  if (!isLoading && googleReviews.length === 0 && !isCmsPreview) return null;

  return (
    <>
    <PhoneCopy>
      <TestimonialsMobile
        heading={heading}
        headingAccent={headingAccent}
        ctaText={ctaText}
        ctaUrl={ctaUrl}
        reviews={googleReviews.map((t) => ({
          id: t.id,
          screenshotUrl: t.screenshot_url || "",
          screenshotWidth: t.screenshot_width,
          screenshotHeight: t.screenshot_height,
          authorName: t.author_name,
          content: t.content,
          reviewUrl: t.source_review_url,
        }))}
      />
    </PhoneCopy>
    <DesktopCopy>
    <section className="bg-background section-padding-compact overflow-hidden">
      <div className="container-custom grid grid-cols-[minmax(0,5fr)_minmax(0,7fr)] items-center gap-10">
        <div className="text-left max-w-[760px]">
          <SectionEyebrow animated className="mb-2" cmsField="badge_text">{badgeText}</SectionEyebrow>
          <h2 className="section-heading">
            <span className="block text-foreground">
              <MaskedWords text={heading} cmsField="heading" />
            </span>
            <span className="block text-accent">
              <MaskedWords text={headingAccent} startIndex={heading.trim().split(/\s+/).filter(Boolean).length} cmsField="heading_accent" />
            </span>
          </h2>
          <RevealText as="p" delay={0.4} className="text-[13px] leading-[1.65] text-muted-foreground mt-3 max-w-[44ch]" data-cms-field="subtitle">
            {subtitle}
          </RevealText>
          {ctaText ? (
            <div className="mt-6 animate-in fade-in slide-in-from-bottom-4 fill-mode-forwards" style={{ animationDelay: "500ms" }}>
              <SectionLink to={ctaUrl}><span data-cms-field="cta_text">{ctaText}</span></SectionLink>
            </div>
          ) : null}
        </div>

        {isLoading ? (
          <div className="flex flex-col gap-6">
            {Array.from({ length: 2 }).map((_, i) => (
              <div key={i} className="h-[200px] w-[78%] bg-card rounded-xl animate-pulse" />
            ))}
          </div>
        ) : googleReviews.length === 0 ? (
          <div className="text-center text-muted-foreground py-8">
            No Google review screenshots are shown yet. Pick up to 3 in Testimonials.
          </div>
        ) : (
          <LazyMotion features={domAnimation}>
            <m.div
              className="relative flex flex-col pt-3"
              initial={reduceMotion ? false : "hidden"}
              whileInView={reduceMotion ? undefined : "in"}
              viewport={{ once: false, amount: 0.2 }}
            >
              <div aria-hidden="true" className="pointer-events-none absolute inset-[12%] rounded-full bg-sage/20 blur-3xl" />
              {googleReviews.map((review, index) => {
                const spot = STACK[index] ?? STACK[0];
                return (
                  <m.div
                    key={review.id}
                    className={spot.className}
                    style={reduceMotion ? { rotate: spot.rotate } : undefined}
                    variants={dropIn(spot.rotate, index)}
                  >
                    <GoogleReviewShot
                      screenshotUrl={review.screenshot_url || ""}
                      width={review.screenshot_width}
                      height={review.screenshot_height}
                      authorName={review.author_name}
                      content={review.content}
                      reviewUrl={review.source_review_url}
                    />
                  </m.div>
                );
              })}
            </m.div>
          </LazyMotion>
        )}
      </div>
    </section>
    </DesktopCopy>
    </>
  );
}
