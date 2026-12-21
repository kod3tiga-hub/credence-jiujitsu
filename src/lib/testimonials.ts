/**
 * Testimonials on the website:
 * a **Google review** is shown as a screenshot of the review as Google displays it,
 * never retyped, and at most {@link GOOGLE_REVIEWS_SHOWN} show at a time; a
 * **member story** is shown as text once the academy publishes it.
 *
 * The database repeats both Google-review rules (`fn_testimonials_google_review_rules`);
 * `SERVER_TESTIMONIAL_MESSAGES` stays equal to its RAISE text.
 */

export const GOOGLE_REVIEWS_SHOWN = 3;

export const SERVER_TESTIMONIAL_MESSAGES = {
  screenshotRequired: "A Google review needs its screenshot before it can show on the website.",
  tooMany: "At most 3 Google reviews can show on the website. Hide one first.",
} as const;

type TestimonialLike = {
  source?: string | null;
  is_published?: boolean | null;
  screenshot_url?: string | null;
};

export const isGoogleReview = (t: TestimonialLike) => t.source === "google_uploaded";

const hasScreenshot = (t: TestimonialLike) => Boolean(t.screenshot_url?.trim());

/**
 * Splits published rows into what the website shows: the Google reviews that have a
 * screenshot (at most three, in the order given) and the member stories. A Google review
 * without a screenshot is never shown - a typed-in review must not appear.
 */
export function splitTestimonials<T extends TestimonialLike>(rows: T[] | null | undefined) {
  const published = (rows ?? []).filter((t) => t.is_published !== false);
  return {
    googleReviews: published.filter((t) => isGoogleReview(t) && hasScreenshot(t)).slice(0, GOOGLE_REVIEWS_SHOWN),
    memberStories: published.filter((t) => !isGoogleReview(t)),
  };
}

/** The screenshot's text alternative: who wrote it and their words, for search engines and screen readers. */
export function googleReviewAlt(authorName: string | null | undefined, content: string | null | undefined) {
  const name = authorName?.trim() || "a reviewer";
  const words = content?.trim();
  return words ? `Google review by ${name}: ${words}` : `Google review by ${name}`;
}

/** The database's refusal, in its own words, or `null` when the error is something else. */
export function testimonialRuleMessage(error: unknown): string | null {
  const text = error && typeof error === "object" && "message" in error ? String((error as { message: unknown }).message) : "";
  return Object.values(SERVER_TESTIMONIAL_MESSAGES).find((message) => text.includes(message)) ?? null;
}
