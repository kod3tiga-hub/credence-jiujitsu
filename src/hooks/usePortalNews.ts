import { useCallback, useEffect, useMemo, useState } from "react";
import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuthContext } from "@/contexts/AuthContext";
import { useSpecialClasses } from "@/hooks/useSpecialClasses";
import { COMING_UP_MAX, comingUpCards, portalNewsPath, type ComingUpCard, type NewsPageKind } from "@/lib/newsPublic";
import { NEWS_PAGE_SIZE } from "@/services/news/newsPublicQueries";
import {
  fetchFeaturedNews, fetchMyCompetitionEntries, fetchPortalAnnouncements, fetchPortalCompetition, fetchPortalCompetitions,
  fetchPortalNews, fetchPortalNewsItem,
} from "@/services/news/newsPortalQueries";
import { keepDismissed, parseDismissed, ribbonItems, ribbonStorageKey, specialSessionHref } from "@/services/portal/portalNews";

/**
 * News & Events in the member and coach portals. Keys live under the private
 * root `"portal-news"` (never in `PERSISTED_PUBLIC_KEYS`: Members-only items and athlete names), and
 * like every member query they are `staleTime: 0`.
 */
const ROOT = "portal-news";

/**
 * The dashboard carousel: the homepage's rules with Public and Members-only items, opening
 * the portal's pages; a special class opens its session (Book for a member, the class page for a coach).
 */
export function usePortalComingUp() {
  const { user, isCoach } = useAuthContext();
  const upcoming = useQuery({
    queryKey: [ROOT, user?.id, "upcoming", COMING_UP_MAX],
    queryFn: () => fetchPortalNews({ when: "upcoming", limit: COMING_UP_MAX }),
    staleTime: 0,
    enabled: !!user,
  });
  const latestNews = useQuery({
    queryKey: [ROOT, user?.id, "latest-news"],
    queryFn: () => fetchPortalNews({ kind: "news", when: "all", limit: 2 }),
    staleTime: 0,
    enabled: !!user,
  });
  const specials = useSpecialClasses({ enabled: !!user });

  const cards = useMemo<ComingUpCard[]>(
    () =>
      comingUpCards({
        upcoming: upcoming.data ?? [],
        specials: specials.data ?? [],
        latestNews: latestNews.data ?? [],
        itemHref: portalNewsPath,
        specialHref: (session) => specialSessionHref(session, isCoach),
      }),
    [upcoming.data, specials.data, latestNews.data, isCoach],
  );

  return { cards, queries: [upcoming, latestNews, specials], isPending: upcoming.isPending || latestNews.isPending || specials.isPending };
}

/** The ribbon: live bar items, minus the ones this account dismissed on this device. */
export function usePortalRibbon() {
  const { user, isCoach } = useAuthContext();
  const userId = user?.id ?? "";
  const announcements = useQuery({
    queryKey: [ROOT, userId, "ribbon"],
    queryFn: fetchPortalAnnouncements,
    staleTime: 0,
    enabled: !!userId,
  });
  const specials = useSpecialClasses({ enabled: !!userId });
  const [dismissed, setDismissed] = useState<string[]>([]);

  useEffect(() => {
    if (!userId) return;
    try {
      setDismissed(parseDismissed(localStorage.getItem(ribbonStorageKey(userId))));
    } catch {
      setDismissed([]);
    }
  }, [userId]);

  const all = announcements.data;
  const dismiss = useCallback(
    (id: string) => {
      setDismissed((prev) => {
        const next = [...new Set(all ? keepDismissed(all, [...prev, id]) : [...prev, id])];
        try {
          localStorage.setItem(ribbonStorageKey(userId), JSON.stringify(next));
        } catch {
          // Blocked storage: dismissed for this visit only.
        }
        return next;
      });
    },
    [all, userId],
  );

  return {
    items: ribbonItems(all ?? [], dismissed),
    specials: specials.data ?? [],
    isCoach,
    dismiss,
  };
}

/** `/user/news`: events and competitions to come (nearest first), then everything else, newest first. */
export function usePortalNewsList(kind: NewsPageKind | null) {
  const { user } = useAuthContext();
  const showsUpcoming = kind !== "news";
  const upcoming = useQuery({
    queryKey: [ROOT, user?.id, "list", "upcoming", kind],
    queryFn: () => fetchPortalNews({ kind, when: "upcoming", limit: 50 }),
    staleTime: 0,
    enabled: !!user && showsUpcoming,
  });
  const past = useInfiniteQuery({
    queryKey: [ROOT, user?.id, "list", "past", kind],
    queryFn: ({ pageParam }) => fetchPortalNews({ kind, when: "past", limit: NEWS_PAGE_SIZE, offset: pageParam }),
    initialPageParam: 0,
    getNextPageParam: (last, pages) => (last.length < NEWS_PAGE_SIZE ? undefined : pages.length * NEWS_PAGE_SIZE),
    staleTime: 0,
    enabled: !!user,
  });
  return { upcoming, past, showsUpcoming, queries: showsUpcoming ? [upcoming, past] : [past] };
}

/** One item with the portal's rules (Members-only too). */
export function usePortalNewsItem(slug: string) {
  const { user } = useAuthContext();
  return useQuery({
    queryKey: [ROOT, user?.id, "item", slug],
    queryFn: () => fetchPortalNewsItem(slug),
    staleTime: 0,
    enabled: !!user && !!slug,
  });
}

/** A competition's divisions and athletes; null id = not a competition, nothing read. */
export function usePortalCompetition(competitionId: string | null | undefined) {
  const { user } = useAuthContext();
  return useQuery({
    queryKey: [ROOT, user?.id, "competition", competitionId],
    queryFn: () => fetchPortalCompetition(competitionId as string),
    staleTime: 0,
    enabled: !!user && !!competitionId,
  });
}

// The member side of competitions

/** Competitions a member may see (approved, and their own waiting ones); `search` narrows it. */
export function usePortalCompetitions(search = "", enabled = true) {
  const { user } = useAuthContext();
  const q = search.trim();
  return useQuery({
    queryKey: [ROOT, user?.id, "competitions", q],
    queryFn: () => fetchPortalCompetitions(q),
    staleTime: 0,
    enabled: !!user && enabled,
  });
}

/** Every entry of the people this account manages (self, verified children), any status. */
export function useMyCompetitionEntries() {
  const { user } = useAuthContext();
  return useQuery({
    queryKey: [ROOT, user?.id, "my-entries"],
    queryFn: fetchMyCompetitionEntries,
    staleTime: 0,
    enabled: !!user,
  });
}

/** Items featuring this member (Achievements); null id = nothing read. */
export function useFeaturedNews(memberId: string | null | undefined) {
  const { user } = useAuthContext();
  return useQuery({
    queryKey: [ROOT, user?.id, "featured", memberId],
    queryFn: () => fetchFeaturedNews(memberId as string),
    staleTime: 0,
    enabled: !!user && !!memberId,
  });
}

/** After a claim, a result, a withdrawal or a new competition: every portal news view reads again. */
export function useInvalidatePortalNews() {
  const queryClient = useQueryClient();
  return useCallback(() => queryClient.invalidateQueries({ queryKey: [ROOT] }), [queryClient]);
}
