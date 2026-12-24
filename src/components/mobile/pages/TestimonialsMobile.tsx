import { useState } from "react";
import { ChevronDown, ExternalLink } from "lucide-react";
import { cn } from "@/lib/utils";
import GoogleReviewShot from "@/components/shared/GoogleReviewShot";
import type { MobileGoogleReview } from "@/components/mobile/TestimonialsMobile";
import { MobilePlainHero } from "../mobileUi";

export type MobileMemberStory = { id: string; name: string; content: string };

// A story longer than this is folded to four lines with a "Read more".
const LONG_STORY = 180;

// The screenshots that fit on a phone's first screen. The tallest of them is PageSpeed's largest
// paint and is not always the first, so all of them load at once instead of when scrolled near.
const FIRST_SCREEN_SHOTS = 3;

/**
 * `/testimonials` below `lg`: the Google review screenshots stacked, the button to the
 * academy's Google listing, then the member stories with long ones folded.
 */
export default function TestimonialsPageMobile({
  hero,
  googleReviews,
  memberStories,
  googleListingUrl,
  labels,
}: {
  hero: { heading_1?: string; heading_2?: string; subtitle?: string };
  googleReviews: MobileGoogleReview[];
  memberStories: MobileMemberStory[];
  googleListingUrl: string | null;
  labels: { heading: string; googleButton: string; membersHeading: string; empty: string };
}) {
  const [openId, setOpenId] = useState<string | null>(null);

  return (
    <div className="theme-dark bg-background text-white lg:hidden">
      <MobilePlainHero heading={hero.heading_1} accent={hero.heading_2} subtitle={hero.subtitle} />

      <section className="bg-background pb-9 pt-1">
        {googleReviews.length > 0 ? (
          <div className="mx-5">
            <h2 className="mb-4 text-lg font-black tracking-wide">{labels.heading}</h2>
            <div className="flex flex-col gap-7 pt-3">
              {googleReviews.map((review, i) => (
                <GoogleReviewShot
                  key={review.id}
                  priority={i < FIRST_SCREEN_SHOTS}
                  screenshotUrl={review.screenshotUrl}
                  width={review.screenshotWidth}
                  height={review.screenshotHeight}
                  authorName={review.authorName}
                  content={review.content}
                  reviewUrl={review.reviewUrl}
                />
              ))}
            </div>
          </div>
        ) : null}

        {googleListingUrl ? (
          <div className={cn("mx-5", googleReviews.length > 0 && "mt-5")}>
            <a
              href={googleListingUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-accent text-sm font-semibold text-accent-foreground"
            >
              {labels.googleButton}
              <ExternalLink className="h-4 w-4" aria-hidden="true" />
            </a>
          </div>
        ) : null}

        {memberStories.length > 0 ? (
          <div className="mx-5 mt-10">
            <h2 className="mb-2 text-lg font-black tracking-wide">{labels.membersHeading}</h2>
            <div className="flex flex-col border-t border-[#262626]">
              {memberStories.map((story) => {
                const long = story.content.length > LONG_STORY;
                const open = openId === story.id;
                return (
                  <div key={story.id} className="flex gap-3 border-b border-[#262626] py-[18px]">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-accent/20 text-[13px] font-bold text-accent">
                      {(story.name.trim()[0] || "?").toUpperCase()}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="mb-1.5 text-[13px] font-semibold">{story.name}</div>
                      <p className={cn("text-base leading-[1.55] text-white/[0.82]", long && !open && "line-clamp-4")}>"{story.content}"</p>
                      {long ? (
                        <button
                          type="button"
                          onClick={() => setOpenId(open ? null : story.id)}
                          aria-expanded={open}
                          className="mt-1.5 inline-flex min-h-9 items-center gap-1.5 text-[13px] font-semibold uppercase tracking-[0.08em] text-accent"
                        >
                          {open ? "Show less" : "Read more"}
                          <ChevronDown className={cn("h-3.5 w-3.5 transition-transform duration-300", open && "rotate-180")} strokeWidth={2.2} />
                        </button>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : null}

        {googleReviews.length === 0 && memberStories.length === 0 ? (
          <p className="mx-5 mt-6 rounded-[14px] border border-dashed border-[#333] px-4 py-8 text-center text-[13px] text-[#8a8a8a]">
            {labels.empty}
          </p>
        ) : null}
      </section>
    </div>
  );
}
