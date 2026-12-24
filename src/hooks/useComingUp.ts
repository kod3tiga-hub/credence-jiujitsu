import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { useSpecialClasses } from "@/hooks/useSpecialClasses";
import { COMING_UP_MAX, comingUpCards, type ComingUpCard } from "@/lib/newsPublic";
import { fetchPublicNews } from "@/services/news/newsPublicQueries";

/**
 * The *Coming up* carousel's cards: upcoming Public events and competitions, upcoming special
 * classes (never typed twice), then the latest news. Not persisted to localStorage - like special
 * classes it is time-sensitive.
 */
export function useComingUp({ enabled = true }: { enabled?: boolean } = {}) {
  const upcoming = useQuery({
    queryKey: ["public-news", "upcoming", COMING_UP_MAX],
    queryFn: () => fetchPublicNews({ when: "upcoming", limit: COMING_UP_MAX }),
    staleTime: 60_000,
    enabled,
  });
  const latestNews = useQuery({
    queryKey: ["public-news", "latest-news"],
    queryFn: () => fetchPublicNews({ kind: "news", when: "all", limit: 2 }),
    staleTime: 60_000,
    enabled,
  });
  const specials = useSpecialClasses({ enabled });

  const cards = useMemo<ComingUpCard[]>(
    () =>
      comingUpCards({
        upcoming: upcoming.data ?? [],
        specials: specials.data ?? [],
        latestNews: latestNews.data ?? [],
      }),
    [upcoming.data, specials.data, latestNews.data],
  );

  return {
    cards,
    // A part that failed shows nothing, so the section stays honest instead of announcing less.
    isLoading: enabled && (upcoming.isPending || latestNews.isPending || specials.isPending),
  };
}
