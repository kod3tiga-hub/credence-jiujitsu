import { Helmet } from "react-helmet-async";
import { ExternalLink } from "lucide-react";
import Footer from "@/components/Footer";
import TestimonialCard from "@/components/shared/TestimonialCard";
import GoogleReviewShot from "@/components/shared/GoogleReviewShot";
import { useLocation, usePageSection, useTestimonials } from "@/hooks/useContent";
import { splitTestimonials } from "@/lib/testimonials";
import { useIsCmsPreview } from "@/contexts/CmsPreviewContext";
import { getSectionDefaults } from "@/lib/pageSectionDefaults";
import { PAGE_CTA_DEFAULTS } from "@/lib/pageCtaDefaults";
import PageCtaBand from "@/components/shared/PageCtaBand";
import PageHero from "@/components/shared/PageHero";
import { MobileSwitch } from "@/components/mobile/mobileUi";
import TestimonialsPageMobile from "@/components/mobile/pages/TestimonialsMobile";
import { PUBLIC_TYPE } from "@/lib/typeStyles";

export default function TestimonialsPage() {
  const { data: testimonials, isLoading } = useTestimonials(false);
  const { data: heroData } = usePageSection("testimonials", "hero");
  const { data: listData } = usePageSection("testimonials", "list");
  const { data: ctaData } = usePageSection("testimonials", "cta");
  const { data: location } = useLocation();
  // The editor preview keeps both headings on screen so they can be edited with no reviews yet.
  const isCmsPreview = useIsCmsPreview();

  const hero = { ...getSectionDefaults("testimonials", "hero"), ...heroData };
  // Older saved rows may still carry the key names from before the hero moved to PageHero.
  const heading1 = heroData?.heading_1 ?? heroData?.title_line_1 ?? hero.heading_1;
  const heading2 = heroData?.heading_2 ?? heroData?.title_accent ?? hero.heading_2;

  const cta = { ...PAGE_CTA_DEFAULTS.testimonials, ...ctaData };

  const listContent = { ...getSectionDefaults("testimonials", "list"), ...listData };

  // Google review screenshots on top (at most 3), member stories underneath.
  const { googleReviews, memberStories } = splitTestimonials(testimonials);
  const googleListingUrl: string | null = location?.google_maps_url || null;

  if (isLoading) {
    return (
      <div className="min-h-screen bg-background">        <main className="container-custom pt-28 pb-12">
          <div className="animate-pulse space-y-6">
            <div className="h-10 bg-muted rounded w-64 mx-auto" />
            <div className="h-4 bg-muted/60 rounded w-96 mx-auto" />
            <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6 mt-10">
              {[1, 2, 3, 4, 5, 6].map((i) => (
                <div key={i} className="h-[360px] bg-muted/40 rounded-xl" />
              ))}
            </div>
          </div>
        </main>
        <Footer />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <Helmet>
        <title>Testimonials | Credence Jiu Jitsu</title>
        <meta name="description" content="Read what Credence Jiu Jitsu members say about training at our BJJ academy. Real stories from real students." />
        <meta property="og:title" content="Testimonials | Credence Jiu Jitsu" />
        <meta property="og:description" content="Read what Credence Jiu Jitsu members say about training at our BJJ academy." />
        <link rel="canonical" href="https://www.credencejiujitsu.com/testimonials" />
      </Helmet>
      {/* Mobile design below lg; the desktop page (children) is untouched and shows from lg. */}
      <MobileSwitch
        mobile={
          <TestimonialsPageMobile
            hero={{ heading_1: heading1, heading_2: heading2, subtitle: hero.subtitle }}
            googleReviews={googleReviews.map((t) => ({
              id: t.id,
              screenshotUrl: t.screenshot_url || "",
              screenshotWidth: t.screenshot_width,
              screenshotHeight: t.screenshot_height,
              authorName: t.author_name,
              content: t.content,
              reviewUrl: t.source_review_url,
            }))}
            memberStories={memberStories.map((t) => ({
              id: t.id,
              name: t.author_name || "Anonymous",
              content: t.content || "",
            }))}
            googleListingUrl={googleListingUrl}
            labels={{
              heading: listContent.heading,
              googleButton: listContent.google_button_label,
              membersHeading: listContent.members_heading,
              empty: listContent.empty_state,
            }}
          />
        }
      >
      <main>
        <PageHero
          desktopOnly
          heading_1={heading1}
          heading_2={heading2}
          subtitle={hero.subtitle}
          backgroundUrl={hero.background_image_url}
          cmsSection="hero"
        />

        <section data-cms-section="list" className="py-10">
          <div className="container-custom">
            {googleReviews.length > 0 || isCmsPreview ? (
              <>
                <h2 className={`text-2xl md:text-3xl ${PUBLIC_TYPE.blockTitle} font-black tracking-wide mb-8`} data-cms-section="list" data-cms-field="heading">{listContent.heading}</h2>
                {/* Centred, so one or two screenshots don't hug the left edge. */}
                <div className="flex flex-wrap items-start justify-center gap-8 pt-3">
                  {googleReviews.map((review) => (
                    <GoogleReviewShot
                      key={review.id}
                      className="w-full md:w-[calc(50%-1rem)] lg:w-[calc(33.333%-1.5rem)]"
                      screenshotUrl={review.screenshot_url || ""}
                      width={review.screenshot_width}
                      height={review.screenshot_height}
                      authorName={review.author_name}
                      content={review.content}
                      reviewUrl={review.source_review_url}
                    />
                  ))}
                </div>
              </>
            ) : null}

            {googleListingUrl ? (
              <div className={googleReviews.length > 0 ? "mt-8" : ""}>
                <a
                  href={googleListingUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 rounded-xl bg-accent px-5 py-3 text-sm font-semibold text-accent-foreground hover:bg-accent/90 transition-colors"
                >
                  <span data-cms-section="list" data-cms-field="google_button_label">{listContent.google_button_label}</span>
                  <ExternalLink className="h-4 w-4" aria-hidden="true" />
                </a>
              </div>
            ) : null}

            {memberStories.length > 0 || isCmsPreview ? (
              <div className="mt-14">
                <h2 className={`text-2xl md:text-3xl ${PUBLIC_TYPE.blockTitle} font-black tracking-wide mb-8`} data-cms-section="list" data-cms-field="members_heading">{listContent.members_heading}</h2>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                  {memberStories.map((story) => (
                    <TestimonialCard
                      key={story.id}
                      studentName={story.author_name}
                      studentImage={story.author_photo_url || undefined}
                      rating={story.rating || 5}
                      content={story.content}
                      source={story.source}
                    />
                  ))}
                </div>
              </div>
            ) : null}

            {googleReviews.length === 0 && memberStories.length === 0 ? (
              <div className="text-center py-14 text-muted-foreground" data-cms-section="list" data-cms-field="empty_state">{listContent.empty_state}</div>
            ) : null}
          </div>
        </section>

        <PageCtaBand cta={cta} kicker="Your turn" image={cta.image_url} />
      </main>
      </MobileSwitch>
      <Footer />
    </div>
  );
}
