import GoogleReviewShot from "@/components/shared/GoogleReviewShot";
import { MobileArrowLink, MobileHeading } from "./mobileUi";

export type MobileGoogleReview = {
  id: string;
  screenshotUrl: string;
  screenshotWidth?: number | null;
  screenshotHeight?: number | null;
  authorName: string | null;
  content: string | null;
  reviewUrl: string | null;
};

/** Mobile Testimonials (below `lg`): the Google review screenshots as a sideways swipe row, and a link to the rest. */
export default function TestimonialsMobile({
  reviews,
  heading,
  headingAccent,
  ctaText,
  ctaUrl,
}: {
  reviews: MobileGoogleReview[];
  heading: string;
  headingAccent: string;
  ctaText: string;
  ctaUrl: string;
}) {
  if (reviews.length === 0) return null;

  return (
    <section className="bg-background py-16 text-white lg:hidden">
      <div className="mb-6 px-5">
        <MobileHeading text={heading} accent={headingAccent} stacked />
      </div>
      <div className="flex snap-x snap-mandatory items-start gap-3 overflow-x-auto px-5 pb-2 pt-4 scroll-px-5">
        {reviews.map((review) => (
          <GoogleReviewShot
            key={review.id}
            className="w-[82%] shrink-0 snap-start"
            screenshotUrl={review.screenshotUrl}
            width={review.screenshotWidth}
            height={review.screenshotHeight}
            authorName={review.authorName}
            content={review.content}
            reviewUrl={review.reviewUrl}
          />
        ))}
      </div>
      <div className="px-5 pt-2">
        <MobileArrowLink to={ctaUrl} className="text-white">
          {ctaText}
        </MobileArrowLink>
      </div>
    </section>
  );
}
