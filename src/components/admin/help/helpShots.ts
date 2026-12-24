import { HELP_SHOTS } from "./helpShots.generated";

/**
 * Backup photos for "Show me". When a step's element is not on the screen (no classes that
 * day, nobody booked yet), the walkthrough shows a photo of that step taken on a day that had
 * data, with the red box already drawn on it. The photos live in `public/help/<slug>/` and are
 * listed in `helpShots.generated.ts`.
 */

export interface HelpShot {
  src: string;
  width: number;
  height: number;
}

/** `bookings/check-in/4` - the page slug, the topic id and the 1-based step number. */
export const helpShotKey = (slug: string, topicId: string, stepNumber: number) => `${slug}/${topicId}/${stepNumber}`;

export const helpShotPath = (slug: string, topicId: string, stepNumber: number) => `/help/${slug}/${topicId}-${stepNumber}.webp`;

export function findHelpShot(slug: string, topicId: string, stepNumber: number): HelpShot | null {
  const shot = HELP_SHOTS[helpShotKey(slug, topicId, stepNumber)];
  if (!shot) return null;
  return { src: `${helpShotPath(slug, topicId, stepNumber)}?v=${shot.taken}`, width: shot.width, height: shot.height };
}
