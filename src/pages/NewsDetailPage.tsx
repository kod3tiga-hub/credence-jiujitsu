import type { ReactNode } from "react";
import { Helmet } from "react-helmet-async";
import { Link, Navigate, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { AlertCircle, ArrowLeft, CalendarClock, CalendarDays, Clock, ExternalLink, Lock, MapPin, Ticket, Trophy, Users } from "lucide-react";
import Footer from "@/components/Footer";
import NotFound from "@/pages/NotFound";
import { Button } from "@/components/ui/button";
import { useAuthContext } from "@/contexts/AuthContext";
import { usePageSection } from "@/hooks/useContent";
import PageCtaBand from "@/components/shared/PageCtaBand";
import CtaAngleButton from "@/components/shared/CtaAngleButton";
import { RichText } from "@/components/shared/RichText";
import { PublicPageLoading } from "@/components/shared/PublicPageLoading";
import { resolveCtaImage } from "@/lib/pageCtaDefaults";
import { getSectionDefaults } from "@/lib/pageSectionDefaults";
import { getImageFallbackUrl, getOptimizedImageUrl } from "@/lib/imageDelivery";
import { FRAME_CLS } from "@/lib/imageSpecs";
import { LEGAL_BODY_CLS } from "@/lib/legalPage";
import { KICKER_CLS, PUBLIC_TYPE } from "@/lib/typeStyles";
import { todayJakartaYmd } from "@/lib/format";
import { COMPETITION_LEVEL_LABEL, type CompetitionLevel } from "@/lib/newsItems";
import { cn } from "@/lib/utils";
import {
  NEWS_CARD_KIND_LABEL,
  PORTAL_NEWS_READY,
  SITE_ORIGIN,
  athleteCountLabel,
  newsCardTagCls,
  competitionIsOver,
  newsDateLabel,
  newsDescription,
  newsPageTitle,
  newsPath,
  newsPlaceLabel,
  newsStructuredData,
  newsTimeLabel,
  portalNewsPath,
  ymdLabel,
  type PublicNewsDetail,
} from "@/lib/newsPublic";
import { fetchNewsNeedsSignIn, fetchPublicNewsItem, fetchSignedInNewsItem } from "@/services/news/newsPublicQueries";

/** One row of the facts panel. */
function Fact({ icon, label, children }: { icon: ReactNode; label: string; children: ReactNode }) {
  return (
    <div className="flex gap-3">
      <span className="mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-accent/15 text-accent">{icon}</span>
      <div className="min-w-0">
        <dt className="text-[11px] font-semibold uppercase tracking-[0.14em] text-foreground/60">{label}</dt>
        <dd className="mt-0.5 text-sm leading-snug text-foreground">{children}</dd>
      </div>
    </div>
  );
}

/** A link in the facts panel that leaves the site (the organiser's rules, an event's page). */
function OutLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex items-center gap-2 font-barlow text-sm font-bold uppercase tracking-[0.16em] text-accent transition-all hover:gap-3"
    >
      {children}
      <ExternalLink className="h-4 w-4" />
    </a>
  );
}

/**
 * `/news/<slug>`: one item's page - cover, date(s), venue,
 * the body through the shared rich-text renderer, and for a competition its facts, *Register on the
 * organiser's site* and the number of Credence athletes (never names on the public site). A
 * Members-only item asks a guest to sign in; a signed-in member or coach is sent to the portal's
 * version (`/user/news/<slug>`, `PORTAL_NEWS_READY`); staff read it here.
 */
export default function NewsDetailPage() {
  const { slug = "" } = useParams();
  const { user, authResolved, isAdmin, isModerator } = useAuthContext();
  const { data: listsData } = usePageSection("news", "lists");
  const { data: ctaData } = usePageSection("news", "cta");
  const lists = { ...getSectionDefaults("news", "lists"), ...listsData };
  const cta = { ...getSectionDefaults("news", "cta"), ...ctaData };

  const sendToPortal = PORTAL_NEWS_READY && authResolved && !!user && !isAdmin && !isModerator;

  const publicItem = useQuery({
    queryKey: ["public-news", "item", slug],
    queryFn: () => fetchPublicNewsItem(slug),
    enabled: !!slug && !sendToPortal,
    staleTime: 60_000,
  });
  const missing = publicItem.isSuccess && publicItem.data === null;
  const needsSignIn = useQuery({
    queryKey: ["public-news", "needs-sign-in", slug],
    queryFn: () => fetchNewsNeedsSignIn(slug),
    enabled: missing,
    staleTime: 60_000,
  });
  // A Members-only item for a signed-in account, read with the portal's rules (a private key root).
  const signedInItem = useQuery({
    queryKey: ["news-signed-in-item", slug, user?.id],
    queryFn: () => fetchSignedInNewsItem(slug),
    enabled: missing && needsSignIn.data === true && !!user,
  });

  if (sendToPortal) return <Navigate to={portalNewsPath(slug)} replace />;

  const waitingForAuth = missing && needsSignIn.data === true && !authResolved;
  const loading =
    publicItem.isPending ||
    (missing && needsSignIn.isPending) ||
    waitingForAuth ||
    (missing && needsSignIn.data === true && !!user && signedInItem.isPending);
  const failed = publicItem.isError || needsSignIn.isError || signedInItem.isError;

  if (failed) {
    return (
      <div className="min-h-screen bg-background">
        <div className="flex min-h-[60vh] flex-col items-center justify-center gap-4 px-6 pt-24 text-center">
          <AlertCircle className="h-10 w-10 text-destructive" />
          <p className="text-foreground/70">Could not load this page. Please try again.</p>
          <Button
            onClick={() => {
              if (publicItem.isError) void publicItem.refetch();
              if (needsSignIn.isError) void needsSignIn.refetch();
              if (signedInItem.isError) void signedInItem.refetch();
            }}
          >
            Try Again
          </Button>
        </div>
        <Footer />
      </div>
    );
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-background pt-16">
        <PublicPageLoading />
      </div>
    );
  }

  const item: PublicNewsDetail | null = publicItem.data ?? signedInItem.data ?? null;

  if (!item && needsSignIn.data === true && !user) {
    // A Members-only item is not on the public site; its link asks a guest to sign in.
    return (
      <div className="min-h-screen bg-background text-foreground">
        <Helmet>
          <title>Members only | Credence Jiu Jitsu</title>
          <meta name="robots" content="noindex" />
        </Helmet>
        <main className="container-custom flex min-h-[70vh] flex-col items-center justify-center pb-20 pt-32 text-center">
          <span className="mb-6 inline-flex h-14 w-14 items-center justify-center rounded-xl bg-accent/15 text-accent">
            <Lock className="h-6 w-6" />
          </span>
          <h1 className="font-display text-3xl font-black uppercase tracking-wide text-white md:text-4xl">For members</h1>
          <p className="mt-4 max-w-md text-foreground/70">Sign in with your Credence account to read this post.</p>
          <div className="mt-8">
            <CtaAngleButton text="Sign in" url={`/auth?returnTo=${encodeURIComponent(newsPath(slug))}`} />
          </div>
          <Link to="/news" className="mt-6 text-sm font-semibold text-accent hover:text-accent/80">
            {lists.back_text}
          </Link>
        </main>
        <Footer />
      </div>
    );
  }

  if (!item) return <NotFound />;

  const today = todayJakartaYmd();
  const competition = item.kind === "competition" ? item.competition : null;
  const over = competition ? competitionIsOver(competition, today) : false;
  const cover = item.cover_image_url || competition?.poster_url || "";
  const body = item.body || competition?.description || "";
  const dateLabel = newsDateLabel(item);
  const timeLabel = newsTimeLabel(item);
  const place = newsPlaceLabel(item);
  const athletes = competition ? athleteCountLabel(competition.athlete_count, over) : "";
  const levelLabel = competition?.level ? COMPETITION_LEVEL_LABEL[competition.level as CompetitionLevel] ?? competition.level : "";
  const isPublic = item.audience === "public";
  const title = newsPageTitle(item);
  const description = newsDescription(item);
  const url = `${SITE_ORIGIN}${newsPath(item.slug)}`;
  const ctaImage = resolveCtaImage(cta.image_url, "");
  const registrationOpen =
    !!competition?.registration_url && !over && (!competition.registration_deadline || competition.registration_deadline >= today);

  const facts: ReactNode[] = [];
  if (dateLabel) facts.push(<Fact key="date" icon={<CalendarDays className="h-4 w-4" />} label={item.kind === "news" ? "Published" : "Date"}>{dateLabel}</Fact>);
  if (timeLabel) facts.push(<Fact key="time" icon={<Clock className="h-4 w-4" />} label="Time">{timeLabel}</Fact>);
  if (place) facts.push(<Fact key="place" icon={<MapPin className="h-4 w-4" />} label="Venue">{place}</Fact>);
  if (competition?.organiser) facts.push(<Fact key="org" icon={<Trophy className="h-4 w-4" />} label="Organiser">{competition.organiser}{levelLabel ? ` · ${levelLabel}` : ""}</Fact>);
  if (competition && !competition.organiser && levelLabel) facts.push(<Fact key="level" icon={<Trophy className="h-4 w-4" />} label="Level">{levelLabel}</Fact>);
  if (competition?.registration_deadline && !over) facts.push(<Fact key="deadline" icon={<CalendarClock className="h-4 w-4" />} label="Registration closes">{ymdLabel(competition.registration_deadline)}</Fact>);
  if (competition?.fee_text) facts.push(<Fact key="fee" icon={<Ticket className="h-4 w-4" />} label="Fee">{competition.fee_text}</Fact>);
  if (athletes) facts.push(<Fact key="athletes" icon={<Users className="h-4 w-4" />} label="Credence team">{athletes}</Fact>);

  // Register on the organiser's site is the hero's button; the panel keeps the other links.
  const hasActions = !!competition?.rules_url || (item.kind === "event" && !!item.external_url);

  return (
    <div className="min-h-screen bg-background text-foreground">
      <Helmet>
        <title>{title}</title>
        {description ? <meta name="description" content={description} /> : null}
        {isPublic ? <link rel="canonical" href={url} /> : <meta name="robots" content="noindex" />}
        <meta property="og:type" content="article" />
        <meta property="og:title" content={title} />
        {description ? <meta property="og:description" content={description} /> : null}
        {isPublic ? <meta property="og:url" content={url} /> : null}
        {cover ? <meta property="og:image" content={cover} /> : null}
        {cover ? <meta name="twitter:card" content="summary_large_image" /> : null}
        {isPublic ? <script type="application/ld+json">{JSON.stringify(newsStructuredData(item))}</script> : null}
      </Helmet>
      <main>
        {/* Hero - the cover in black and white behind, in colour beside the title */}
        <section className="relative overflow-hidden bg-background">
          {cover && (
            <div className="absolute inset-0" aria-hidden="true">
              <img src={getOptimizedImageUrl(cover, { width: 1600, quality: 70, format: "webp" })} alt="" className="h-full w-full object-cover opacity-50 bw-technical" />
            </div>
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-background via-background/85 to-background/60" />
          <div className="pointer-events-none absolute inset-x-0 top-0 h-40 bg-gradient-to-b from-background/80 to-transparent" />

          <div className="container-custom relative z-10 grid items-center gap-10 pb-12 pt-28 md:pt-32 lg:grid-cols-12 lg:gap-14 lg:pb-16">
            <div className={cover ? "lg:col-span-7" : "lg:col-span-10"}>
              <Link to="/news" className="mb-8 inline-flex items-center gap-2 text-sm font-semibold text-foreground/70 transition-colors hover:text-accent">
                <ArrowLeft className="h-4 w-4" />
                {lists.back_text}
              </Link>
              <div className="mb-5 flex flex-wrap items-center gap-3">
                <span className={cn("rounded-full px-3 py-1 text-[11px] font-bold uppercase tracking-[0.1em]", newsCardTagCls(item.kind))}>
                  {NEWS_CARD_KIND_LABEL[item.kind]}
                </span>
                {!isPublic && (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-border px-3 py-1 text-[11px] font-bold uppercase tracking-[0.1em] text-foreground/70">
                    <Lock className="h-3 w-3" /> Members only
                  </span>
                )}
                {dateLabel ? <span className={`${KICKER_CLS} text-foreground/70`}>{dateLabel}</span> : null}
              </div>
              <h1 className={`font-display text-4xl font-black uppercase leading-[0.95] tracking-wide text-white md:text-5xl ${PUBLIC_TYPE.pageTitle}`}>
                {item.title}
              </h1>
              {item.summary ? <p className="mt-6 max-w-2xl text-lg leading-relaxed text-white/80">{item.summary}</p> : null}
              {registrationOpen && competition ? (
                <div className="mt-8">
                  <CtaAngleButton text="Register on the organiser's site" url={competition.registration_url} />
                </div>
              ) : null}
            </div>
            {cover && (
              <div className="lg:col-span-5">
                <div className={cn("relative mx-auto max-w-sm overflow-hidden rounded-xl border border-border bg-black/40 lg:max-w-none", FRAME_CLS.poster)}>
                  <img
                    src={getOptimizedImageUrl(cover, { width: 900, quality: 85, format: "webp" })}
                    onError={(e) => {
                      const fallback = getImageFallbackUrl(cover);
                      if (e.currentTarget.src !== fallback) e.currentTarget.src = fallback;
                    }}
                    alt={item.title}
                    className="absolute inset-0 h-full w-full object-cover"
                  />
                </div>
              </div>
            )}
          </div>
        </section>

        {/* Body + facts */}
        <div className="container-custom grid gap-10 pb-20 pt-10 md:pb-28 md:pt-12 lg:grid-cols-12 lg:gap-14">
          <article className="lg:col-span-8">
            {body ? (
              <RichText html={body} className={LEGAL_BODY_CLS} />
            ) : (
              <p className={LEGAL_BODY_CLS}>{item.summary || "More details soon."}</p>
            )}
            {item.people.length > 0 && (
              <p className="mt-10 border-t border-border pt-6 text-sm text-foreground/70">
                <span className={`${KICKER_CLS} mr-2 text-accent`}>Featuring</span>
                {item.people.join(", ")}
              </p>
            )}
          </article>

          {(facts.length > 0 || hasActions) && (
            <aside className="lg:col-span-4">
              <div className="space-y-6 rounded-xl border border-border bg-card p-6 lg:sticky lg:top-28">
                {facts.length > 0 && <dl className="space-y-5">{facts}</dl>}
                {hasActions && (
                  <div className={cn("flex flex-col items-start gap-4", facts.length > 0 && "border-t border-border pt-6")}>
                    {competition?.rules_url ? <OutLink href={competition.rules_url}>Official rules & info</OutLink> : null}
                    {item.kind === "event" && item.external_url ? <OutLink href={item.external_url}>More information</OutLink> : null}
                  </div>
                )}
              </div>
            </aside>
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
