/**
 * Portal reads for News & Events: the dashboard
 * carousel, the announcement ribbon, `/user/news` and `/user/news/<slug>`. Each RPC refuses an
 * anonymous call and decides privacy itself - Members-only items, athlete names (the portal's name
 * rule, a child by first name only with `public_recognition`, a coach flagged) and hidden counts.
 */
import { supabase } from "@/integrations/supabase/client";
import type { NewsPageKind, PublicCompetition, PublicNewsCard, PublicNewsDetail } from "@/lib/newsPublic";
import type { NewsWhen } from "@/services/news/newsPublicQueries";
import type { MyCompetitionEntry, PortalCompetitionRow } from "@/lib/competing";

export { fetchSignedInNewsItem as fetchPortalNewsItem } from "@/services/news/newsPublicQueries";

/** Live Public and Members-only items (never announcements), as `get_public_news` shapes them. */
export async function fetchPortalNews({
  kind = null,
  when = "all",
  limit = 50,
  offset = 0,
}: { kind?: NewsPageKind | null; when?: NewsWhen; limit?: number; offset?: number } = {}): Promise<PublicNewsCard[]> {
  const { data, error } = await supabase.rpc("get_portal_news", {
    p_kind: kind,
    p_when: when,
    p_limit: limit,
    p_offset: offset,
  });
  if (error) throw error;
  return Array.isArray(data) ? (data as unknown as PublicNewsCard[]) : [];
}

/** One row of the ribbon (`news_bar(true)`): items shown in the bar inside their window. */
export interface PortalAnnouncement {
  id: string;
  kind: string;
  title: string;
  summary: string | null;
  /** The item's page; an announcement has none. */
  slug: string | null;
  bar_label: string | null;
  special_class_id: string | null;
  is_important: boolean | null;
}

export async function fetchPortalAnnouncements(): Promise<PortalAnnouncement[]> {
  const { data, error } = await supabase.rpc("get_portal_announcements");
  if (error) throw error;
  return (data ?? []) as PortalAnnouncement[];
}

/** One athlete in a division as `get_portal_competition` gives it (names already decided there). */
export interface PortalAthlete {
  /** Only for the viewer's own entries (and staff). */
  entry_id: string | null;
  name: string;
  is_coach: boolean;
  is_mine: boolean;
  /** `confirmed` for others; the viewer's own at any status (`waiting`, `declined`…). */
  status: string;
  result: string | null;
  result_status: string | null;
}

export interface PortalDivision {
  id: string;
  label: string;
  format: string | null;
  belt: string | null;
  age_group: string | null;
  weight_class: string | null;
  approval: string;
  athletes: PortalAthlete[];
  /** Confirmed athletes whose name the viewer may not see, counted. */
  hidden_members: number;
  hidden_children: number;
}

export interface PortalCompetition extends PublicCompetition {
  origin: string | null;
  approval: string;
  item_slug: string | null;
  divisions: PortalDivision[];
}

/** A competition with its divisions and athletes, or null when the viewer may not see it. */
export async function fetchPortalCompetition(competitionId: string): Promise<PortalCompetition | null> {
  const { data, error } = await supabase.rpc("get_portal_competition", { p_competition_id: competitionId });
  if (error) throw error;
  return (data as unknown as PortalCompetition | null) ?? null;
}

export type { PublicNewsDetail as PortalNewsDetail };

// The member side of competitions

/** Approved competitions and the caller's own waiting ones, newest first; `search` = name, organiser, city or year. */
export async function fetchPortalCompetitions(search = "", limit = 30): Promise<PortalCompetitionRow[]> {
  const { data, error } = await supabase.rpc("get_portal_competitions", { p_search: search.trim() || undefined, p_limit: limit });
  if (error) throw error;
  return Array.isArray(data) ? (data as unknown as PortalCompetitionRow[]) : [];
}

/** The entries of everyone this account manages (self, verified children), every status. */
export async function fetchMyCompetitionEntries(): Promise<MyCompetitionEntry[]> {
  const { data, error } = await supabase.rpc("get_my_competition_entries");
  if (error) throw error;
  return (data ?? []) as MyCompetitionEntry[];
}

/** Live items that tag this member (self or a verified child) - Achievements. */
export async function fetchFeaturedNews(memberId: string): Promise<PublicNewsCard[]> {
  const { data, error } = await supabase.rpc("get_member_featured_news", { p_member_id: memberId });
  if (error) throw error;
  return Array.isArray(data) ? (data as unknown as PublicNewsCard[]) : [];
}
