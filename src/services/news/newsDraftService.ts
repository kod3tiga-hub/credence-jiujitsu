import { supabase } from "@/integrations/supabase/client";
import { failureResult } from "@/lib/failureMessage";
import { isDraftKind, type DraftResult, type DraftSuggestion } from "@/lib/newsDrafts";

/**
 * Automatic drafts. Staff read the suggestions and write the drafts only
 * through the RPCs: a draft is always a draft, and a suggestion is offered once.
 */

export const NEWS_DRAFT_SUGGESTIONS_KEY = ["admin", "news-draft-suggestions"] as const;
export const NEWS_DRAFTS_MADE_KEY = ["admin", "news-drafts-made"] as const;

export interface DraftMade {
  source_key: string;
  status: "drafted" | "dismissed";
  /** The draft, or null once it was deleted (or the suggestion was dismissed). */
  item_id: string | null;
}

export async function fetchDraftSuggestions(): Promise<DraftSuggestion[]> {
  const { data, error } = await supabase.rpc("admin_news_draft_suggestions");
  if (error) throw error;
  return (data ?? []).filter((row) => isDraftKind(row.draft_kind)) as DraftSuggestion[];
}

export async function fetchDraftsMade(): Promise<DraftMade[]> {
  const { data, error } = await supabase.rpc("admin_news_drafts_made");
  if (error) throw error;
  return (data ?? []) as DraftMade[];
}

/** Makes the draft for a suggestion key; a key that already has one returns it (`existed`). */
export async function createDraft(
  key: string,
): Promise<{ success: true; draft: DraftResult; error?: never } | { success: false; error: string; cause?: unknown }> {
  const { data, error } = await supabase.rpc("admin_create_news_draft", { p_key: key });
  if (error) return failureResult(error, "Couldn't make the draft.");
  return { success: true, draft: data as unknown as DraftResult };
}

export async function dismissDraft(key: string): Promise<{ success: true; error?: never } | { success: false; error: string; cause?: unknown }> {
  const { error } = await supabase.rpc("admin_dismiss_news_draft", { p_key: key });
  if (error) return failureResult(error, "Couldn't dismiss the suggestion.");
  return { success: true };
}
