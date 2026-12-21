import { supabase } from "@/integrations/supabase/client";
import { failureResult } from "@/lib/failureMessage";
import { fetchAllPages } from "@/lib/supabasePaging";
import {
  isNewsKind,
  isNewsStatus,
  newsItemPayload,
  type NewsAttention,
  type NewsForm,
  type NewsItem,
  type NewsTagCandidate,
} from "@/lib/newsItems";

/**
 * Admin → News & Events. Staff read the tables directly (admin, or a
 * moderator whose grant covers `/admin/news`) and write only through the RPCs, which keep the
 * rules: slug, scheduled publish, the consent block on featured people, one notification per item.
 * Delete is admin only - `admin_delete_news_item` refuses anyone else.
 */

export const NEWS_ITEMS_KEY = ["admin", "news-items"] as const;
export const NEWS_ATTENTION_KEY = ["admin", "news-attention"] as const;
export const NEWS_TAG_CANDIDATES_KEY = ["admin", "news-tag-candidates"] as const;

type Result = { success: true; error?: never } | { success: false; error: string; cause?: unknown };

export async function fetchNewsItems(): Promise<NewsItem[]> {
  const rows = await fetchAllPages((from, to) =>
    supabase
      .from("news_items")
      .select("*, competition:competitions(*), tags:news_item_tags(member_id, show_name)")
      .order("created_at", { ascending: false })
      .order("id")
      .range(from, to),
  );
  return (rows as unknown as NewsItem[]).map((row) => ({
    ...row,
    kind: isNewsKind(row.kind) ? row.kind : "news",
    status: isNewsStatus(row.status) ? row.status : "draft",
    audience: row.audience === "members" ? "members" : "public",
    competition: row.competition ?? null,
    tags: row.tags ?? [],
  }));
}

export async function fetchNewsAttention(): Promise<NewsAttention[]> {
  const { data, error } = await supabase.rpc("admin_news_attention");
  if (error) throw error;
  return (data ?? []) as NewsAttention[];
}

export async function fetchNewsTagCandidates(): Promise<NewsTagCandidate[]> {
  const { data, error } = await supabase.rpc("admin_news_tag_candidates");
  if (error) throw error;
  return (data ?? []) as NewsTagCandidate[];
}

/**
 * Creates (`id` null) or changes an item in one call - a competition item and its competition
 * record together (`admin_save_competition_item`). A special class's own item changes only its status.
 */
export async function saveNewsItem(
  id: string | null,
  form: NewsForm,
  opts: { specialClass?: boolean } = {},
): Promise<{ success: true; id: string; error?: never } | { success: false; error: string; cause?: unknown }> {
  const { item, competition } = newsItemPayload(form, opts);
  const { data, error } = competition
    ? await supabase.rpc("admin_save_competition_item", { p_item_id: id, p_item: item as never, p_competition: competition as never })
    : await supabase.rpc("admin_save_news_item", { p_id: id, p_item: item as never });
  if (error) return failureResult(error, "Couldn't save the item.");
  return { success: true, id: (data as string) ?? id ?? "" };
}

/** Admin only: the database refuses a moderator's delete ("Only an admin can delete. Hide it instead."). */
export async function deleteNewsItem(id: string): Promise<Result> {
  const { error } = await supabase.rpc("admin_delete_news_item", { p_id: id });
  if (error) return failureResult(error, "Couldn't delete the item.");
  return { success: true };
}
