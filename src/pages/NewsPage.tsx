import { useMemo } from "react";
import { Helmet } from "react-helmet-async";
import { useSearchParams } from "react-router-dom";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { AlertCircle } from "lucide-react";
import Footer from "@/components/Footer";
import { Button } from "@/components/ui/button";
import { usePageSection } from "@/hooks/useContent";
import { useViewSpecialClass } from "@/hooks/useViewSpecialClass";
import PageCtaBand from "@/components/shared/PageCtaBand";
import NewsCard from "@/components/news/NewsCard";
import { resolveCtaImage } from "@/lib/pageCtaDefaults";
import { getSectionDefaults } from "@/lib/pageSectionDefaults";
import HeroPhoto from "@/components/shared/HeroPhoto";
import { KICKER_CLS, PUBLIC_TYPE } from "@/lib/typeStyles";
import { todayJakartaYmd } from "@/lib/format";
import { cn } from "@/lib/utils";
import { NEWS_FILTERS, SITE_ORIGIN, isNewsPageKind, itemCard, type NewsPageKind } from "@/lib/newsPublic";
import { NEWS_PAGE_SIZE, fetchPublicNews } from "@/services/news/newsPublicQueries";

const GRID_CLS = "grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4";

/** Pulse blocks in the cards' shape while the list loads. */
function CardsLoading({ count = 4 }: { count?: number }) {
  return (
    <div className={GRID_CLS} aria-busy="true" aria-label="Loading">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="animate-pulse overflow-hidden rounded-xl border border-border bg-card">
          <div className="aspect-[4/5] bg-muted/30" />
          <div className="space-y-3 p-5">
            <div className="h-3 w-1/2 rounded bg-muted/30" />
            <div className="h-5 w-4/5 rounded bg-muted/30" />
          </div>
        </div>
      ))}
    </div>
  );
}

/**
 * `/news`: every live Public item but announcements, filterable by
 * kind - the events and competitions still to come first (nearest first), then the news and the
 * past ones (newest first, twelve at a time). Dark interior page; copy is edited
 * in Admin → Pages → News & Events, the items in Admin → News & Events.
 */
export default function NewsPage() {
  const [params, setParams] = useSearchParams();
  const rawKind = params.get("kind");
  const kind: NewsPageKind | null = isNewsPageKind(rawKind) ? rawKind : null;

  const { data: heroData } = usePageSection("news", "hero");
  const { data: listsData } = usePageSection("news", "lists");
  const { data: ctaData } = usePageSection("news", "cta");
  const hero = { ...getSectionDefaults("news", "hero"), ...heroData };
  const lists = { ...getSectionDefaults("news", "lists"), ...listsData };
  const cta = { ...getSectionDefaults("news", "cta"), ...ctaData };
  const { go: viewSpecialClass } = useViewSpecialClass();

  // News never has dates to come; only events and competitions do.
  const showsUpcoming = kind !== "news";
  const upcoming = useQuery({
    queryKey: ["public-news", "list", "upcoming", kind],
    queryFn: () => fetchPublicNews({ kind, when: "upcoming", limit: 50 }),
    staleTime: 60_000,
    enabled: showsUpcoming,
  });
  const past = useInfiniteQuery({
    queryKey: ["public-news", "list", "past", kind],
    queryFn: ({ pageParam }) => fetchPublicNews({ kind, when: "past", limit: NEWS_PAGE_SIZE, offset: pageParam }),
    initialPageParam: 0,
    getNextPageParam: (last, pages) => (last.length < NEWS_PAGE_SIZE ? undefined : pages.length * NEWS_PAGE_SIZE),
    staleTime: 60_000,
  });

  const today = todayJakartaYmd();
  const upcomingCards = useMemo(() => (showsUpcoming ? (upcoming.data ?? []).map((item) => itemCard(item, today)) : []), [showsUpcoming, upcoming.data, today]);
  const pastCards = useMemo(() => (past.data?.pages ?? []).flat().map((item) => itemCard(item, today)), [past.data, today]);

  const loading = past.isPending || (showsUpcoming && upcoming.isPending);
  const failed = past.isError || (showsUpcoming && upcoming.isError);
  const empty = !loading && !failed && upcomingCards.length === 0 && pastCards.length === 0;

  // The stored photo; HeroPhoto sizes it to the screen.
  const heroBg = String(hero.background_image_url || "").trim();
  const ctaImage = resolveCtaImage(cta.image_url, hero.background_image_url);

  const pickKind = (value: NewsPageKind | "all") => {
    const next = new URLSearchParams(params);
    if (value === "all") next.delete("kind");
    else next.set("kind", value);
    setParams(next, { replace: true });
  };

  return (
    <div className="min-h-screen bg-background text-foreground">
      <Helmet>
        <title>News & Events | Credence Jiu Jitsu</title>
        <meta name="description" content="News, events and competitions from Credence Jiu Jitsu, a Brazilian Jiu-Jitsu academy in Kelapa Gading, Jakarta — upcoming events, tournament results and academy stories." />
        <meta property="og:title" content="News & Events | Credence Jiu Jitsu" />
        <meta property="og:description" content="Upcoming events, competitions and stories from the Credence Jiu Jitsu mats in Kelapa Gading, Jakarta." />
        <link rel="canonical" href={`${SITE_ORIGIN}/news`} />
      </Helmet>
      <main>
        {/* Hero - editorial full-bleed, centered */}
        <section data-cms-section="hero" className="relative flex min-h-[44vh] flex-col overflow-hidden bg-background">
          {heroBg && (
            <div className="absolute inset-0">
              <HeroPhoto url={heroBg} className="h-full w-full object-cover bw-technical" />
            </div>
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-background via-background/70 to-background/30" />
          <div className="pointer-events-none absolute inset-x-0 top-0 h-40 bg-gradient-to-b from-background/80 to-transparent" />
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-background/85 via-background/35 to-transparent" />

          <div className="container-custom relative z-10 flex flex-1 flex-col items-center justify-center pb-16 pt-28 text-center md:py-24">
            <h1 className={`text-4xl font-black tracking-wider text-white sm:text-5xl md:text-6xl ${PUBLIC_TYPE.pageTitle}`}>
              <span data-cms-section="hero" data-cms-field="heading_1" className="text-white">
                {hero.heading_1}
              </span>{" "}
              <span data-cms-section="hero" data-cms-field="heading_2" className="text-accent">
                {hero.heading_2}
              </span>
            </h1>
            {hero.subtitle && (
              <p data-cms-section="hero" data-cms-field="subtitle" className={`mt-5 max-w-3xl text-lg text-white/80 md:text-xl ${PUBLIC_TYPE.pageSubtitle}`}>
                {hero.subtitle}
              </p>
            )}
          </div>
        </section>

        <div data-cms-section="lists" className="container-custom pb-20 pt-10 md:pb-28 md:pt-12">
          {/* Kind filter - the rounded-full pill group of /merch and /gallery. */}
          <div className="mb-10 flex flex-wrap gap-2" role="tablist" aria-label="Filter by kind">
            {NEWS_FILTERS.map((filter) => {
              const active = (kind ?? "all") === filter.value;
              return (
                <button
                  key={filter.value}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => pickKind(filter.value)}
                  className={cn(
                    "rounded-full border px-4 py-2 text-xs font-bold uppercase tracking-[0.14em] transition-colors",
                    active ? "border-accent bg-accent text-background" : "border-border bg-card text-foreground/80 hover:border-accent/50 hover:text-foreground",
                  )}
                >
                  {filter.label}
                </button>
              );
            })}
          </div>

          {failed ? (
            <div className="flex flex-col items-center justify-center gap-4 rounded-xl border border-border bg-card px-6 py-16 text-center">
              <AlertCircle className="h-10 w-10 text-destructive" />
              <p className="text-foreground/70">Could not load the news and events. Please try again.</p>
              <Button
                onClick={() => {
                  void past.refetch();
                  if (showsUpcoming) void upcoming.refetch();
                }}
              >
                Try Again
              </Button>
            </div>
          ) : loading ? (
            <CardsLoading />
          ) : (
            <>
              {upcomingCards.length > 0 && (
                <section className="mb-16">
                  <div className="mb-6 flex items-center gap-2.5">
                    <span className="h-0.5 w-6 bg-accent" />
                    <h2 data-cms-field="upcoming_heading" className={`${KICKER_CLS} text-accent`}>{lists.upcoming_heading}</h2>
                  </div>
                  <div className={GRID_CLS}>
                    {upcomingCards.map((card) => (
                      <NewsCard key={card.key} card={card} onOpen={viewSpecialClass} />
                    ))}
                  </div>
                </section>
              )}

              {pastCards.length > 0 && (
                <section>
                  <div className="mb-6 flex items-center gap-2.5">
                    <span className="h-0.5 w-6 bg-accent" />
                    <h2 data-cms-field="latest_heading" className={`${KICKER_CLS} text-accent`}>{lists.latest_heading}</h2>
                  </div>
                  <div className={GRID_CLS}>
                    {pastCards.map((card) => (
                      <NewsCard key={card.key} card={card} />
                    ))}
                  </div>
                  {past.hasNextPage && (
                    <div className="mt-10 flex justify-center">
                      <button
                        type="button"
                        onClick={() => void past.fetchNextPage()}
                        disabled={past.isFetchingNextPage}
                        className="rounded-xl border border-border bg-card px-6 py-3 text-sm font-bold uppercase tracking-[0.14em] text-foreground transition-colors hover:border-white hover:bg-white hover:text-black disabled:opacity-60"
                      >
                        <span data-cms-field="more_text">{lists.more_text}</span>
                      </button>
                    </div>
                  )}
                </section>
              )}

              {empty && (
                <p data-cms-field="empty_text" className="rounded-xl border border-border bg-card px-6 py-16 text-center text-foreground/70">
                  {lists.empty_text}
                </p>
              )}
            </>
          )}
        </div>

        <PageCtaBand
          cta={{ heading: cta.heading, subtitle: cta.subtitle, button_1_text: cta.button_1_text, button_1_url: cta.button_1_url }}
          kicker="News & Events"
          image={ctaImage}
          fallbackUrl="/schedule"
        />
      </main>
      <Footer />
    </div>
  );
}
