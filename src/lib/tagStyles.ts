/**
 * Colours of the tags that are **not** a status - facts about a person or an item (an age
 * group, a pre-system member, a featured entry). A status takes a tone from
 * `src/lib/statusTone.ts` through `StatusChip`; these keep their own colours so they never
 * borrow a status meaning. Call sites add only size and shape.
 */

/** Age group (Adults / Kids). Which group a person is in comes from `agePolicy.ts`. */
export const AUDIENCE_TAG_CLASS = {
  adults: "bg-emerald-500/10 text-emerald-600 border-emerald-500/30",
  kids: "bg-amber-400/20 text-amber-500 border-amber-400/30",
  unknown: "bg-muted text-muted-foreground border-border",
} as const;

/** "Legacy" - a member from before the system went live (`isLegacyMember()`): tenure, so grey. */
export const LEGACY_TAG_CLS = "rounded border border-border bg-muted/40 px-1.5 py-0.5 font-semibold text-foreground";

/** "★ Featured" - the gold of the star, on FAQs. */
export const FEATURED_TAG_CLS = "bg-amber-500/10 text-amber-500";

/**
 * News & Events kind on the public site and the portal carousel: what the
 * item is, never a status. A special class keeps its own orange (`SPECIAL_CLASS_TAG_CLS`).
 */
export const NEWS_KIND_TAG_CLASS = {
  news: "border-white/20 bg-white/10 text-white",
  event: "border-accent/30 bg-accent/15 text-accent",
  competition: "border-amber-400/30 bg-amber-400/15 text-amber-300",
} as const;
