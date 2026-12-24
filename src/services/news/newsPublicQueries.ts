/**
 * Public reads for News & Events: the homepage carousel, `/news` and
 * `/news/<slug>`. Kept free of admin imports so the homepage chunk stays small. Privacy is the
 * database's: `get_public_news*` return live Public items with athlete counts only.
 */
import { supabase } from "@/integrations/supabase/client";
import type { NewsPageKind, PublicNewsCard, PublicNewsDetail } from "@/lib/newsPublic";

/** `upcoming` = events and competitions not over yet, nearest first; `past`; `all` = newest first. */
export type NewsWhen = "upcoming" | "past" | "all";

/** How many cards one `/news` page loads. */
export const NEWS_PAGE_SIZE = 12;

export async function fetchPublicNews({
  kind = null,
  when = "all",
  limit = NEWS_PAGE_SIZE,
  offset = 0,
}: { kind?: NewsPageKind | null; when?: NewsWhen; limit?: number; offset?: number } = {}): Promise<PublicNewsCard[]> {
  const { data, error } = await supabase.rpc("get_public_news", {
    p_kind: kind,
    p_when: when,
    p_limit: limit,
    p_offset: offset,
  });
  if (error) throw error;
  return Array.isArray(data) ? (data as unknown as PublicNewsCard[]) : [];
}

/** A live Public item by slug, or null (missing, a draft, or Members only). */
export async function fetchPublicNewsItem(slug: string): Promise<PublicNewsDetail | null> {
  const { data, error } = await supabase.rpc("get_public_news_item", { p_slug: slug });
  if (error) throw error;
  return (data as unknown as PublicNewsDetail | null) ?? null;
}

/** Whether the slug is a live Members-only item, so a guest is asked to sign in instead of a 404. */
export async function fetchNewsNeedsSignIn(slug: string): Promise<boolean> {
  const { data, error } = await supabase.rpc("news_item_needs_sign_in", { p_slug: slug });
  if (error) throw error;
  return data === true;
}

/** Any live item by slug for a signed-in account, with the portal's name rules (Members-only ones too). */
export async function fetchSignedInNewsItem(slug: string): Promise<PublicNewsDetail | null> {
  const { data, error } = await supabase.rpc("get_portal_news_item", { p_slug: slug });
  if (error) throw error;
  return (data as unknown as PublicNewsDetail | null) ?? null;
}
