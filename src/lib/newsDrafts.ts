import type { NewsAudience } from "@/lib/newsItems";

/**
 * Automatic drafts. The database finds what is
 * worth writing about (`admin_news_draft_suggestions`) and writes the draft (`admin_create_news_draft`):
 * always a draft, never published, people tagged only with photo consent on. This file holds the words
 * the page shows and the key format the two sides share, so they agree.
 */

export const DRAFT_KINDS = ["results", "promotions", "recap", "coach", "month"] as const;
export type DraftKind = (typeof DRAFT_KINDS)[number];

export const isDraftKind = (value: unknown): value is DraftKind =>
  typeof value === "string" && (DRAFT_KINDS as readonly string[]).includes(value);

/** One row of the *Suggested drafts* strip (`admin_news_draft_suggestions()`). */
export interface DraftSuggestion {
  source_key: string;
  draft_kind: DraftKind;
  title: string;
  detail: string;
  source_date: string;
}

/** What `admin_create_news_draft` answers. `existed` = the suggestion already had a live draft. */
export interface DraftResult {
  item_id: string;
  existed: boolean;
  /** People tagged, and people left out because their photo consent is off. */
  featured: number;
  left_out: number;
}

export const DRAFT_KIND_LABEL: Record<DraftKind, string> = {
  results: "Competition results",
  promotions: "Belt promotions",
  recap: "Class recap",
  coach: "New coach",
  month: "Monthly recap",
};

/** The default audience each maker gives its draft; the admin can change it in the editor. */
export const DRAFT_KIND_AUDIENCE: Record<DraftKind, NewsAudience> = {
  results: "public",
  promotions: "members",
  recap: "public",
  coach: "public",
  month: "members",
};

/** One line under a suggestion: what the draft will hold. */
export const DRAFT_KIND_HINT: Record<DraftKind, string> = {
  results: "Medals and the medals per division.",
  promotions: "Who moved up that day, by belt.",
  recap: "The class and its published photos.",
  coach: "The coach's photo, belt and bio.",
  month: "The month's medals, promotions and events.",
};

export const DRAFT_KEYS = {
  results: (competitionId: string) => `results:${competitionId}`,
} as const;

/** The sentence under the new draft: who was tagged and who was left out for their photo consent. */
export function draftCreatedMessage(result: Pick<DraftResult, "featured" | "left_out">): string {
  const featured =
    result.featured === 0
      ? "Nobody is tagged."
      : `${result.featured} ${result.featured === 1 ? "person is" : "people are"} tagged — untick a name in Featured people to leave it out.`;
  const left =
    result.left_out > 0
      ? ` ${result.left_out} ${result.left_out === 1 ? "person was" : "people were"} left out: photo consent is off.`
      : "";
  return `${featured}${left}`;
}
