import { useMemo, useState, type ReactNode } from "react";
import { Link, Navigate, useParams, useSearchParams } from "react-router-dom";
import { cn } from "@/lib/utils";
import { useIsPortalDesktop } from "@/hooks/usePortalLayout";
import { usePortalCompetition, usePortalCompetitions, usePortalNewsItem, usePortalNewsList } from "@/hooks/usePortalNews";
import { useReadNotificationsLinkedTo } from "@/hooks/useMemberNotifications";
import { loadFailed } from "@/lib/recoveryHelp";
import { todayJakartaYmd } from "@/lib/format";
import { FRAME_CLS } from "@/lib/imageSpecs";
import { COMPETITION_LEVEL_LABEL, type CompetitionLevel } from "@/lib/newsItems";
import {
  NEWS_CARD_KIND_LABEL, NEWS_FILTERS, PORTAL_NEWS_PATH, athleteCountLabel, competitionIsOver, dayRangeLabel, isNewsPageKind, itemCard,
  newsDateLabel, newsPlaceLabel, newsTimeLabel, portalNewsPath, ymdLabel, type NewsPageKind,
} from "@/lib/newsPublic";
import { approvalMeta } from "@/lib/competitions";
import { portalCompetitionPath, type PortalCompetitionRow } from "@/lib/competing";
import {
  IM_COMPETING_READY, RESULT_COLOR, athleteLine, divisionsWithAthletes, hiddenAthletesLine,
} from "@/services/portal/portalNews";
import type { PortalCompetition } from "@/services/news/newsPortalQueries";
import { CoachChip } from "@/components/shared/CoachChip";
import { RichText } from "@/components/shared/RichText";
import { LOAD_SAFETY, PortalLoadFailed, PortalPageLoading } from "@/components/portal/PortalLoadState";
import {
  Chip, ClassPhotoImg, Kicker, PageTitle, PButton, PortalIcon, PortalLoading, PresetChips, PRIMARY_BTN, RowChevron, SECONDARY_BTN, SectionLabel, Tag,
} from "@/components/portal/PortalUI";
import { MiniIcon, NewsKindChip, PortalNewsCard, type NewsBackState } from "@/components/portal/NewsParts";
import { AddCompetitionFlow, ImCompetingDialog, MyCompetitionEntries } from "@/components/portal/CompetingDialogs";

/**
 * News & Events inside the member and coach portals:
 * Public and Members-only items, in the portal shell. The carousel, the ribbon and notifications open
 * these pages, and a signed-in member or coach opening a public `/news/<slug>` link is sent here. The
 * portal version adds what the public site leaves out: athlete names per division (a coach marked
 * with `CoachChip`), *I'm competing*, *Your entries* and *Add a competition*. A competition a member
 * added has no item: once approved it is listed under *More competitions* and opens at
 * `/user/news/competition/<id>`.
 */

const GRID = "grid grid-cols-2 gap-3 sm:gap-4 lg:[grid-template-columns:repeat(auto-fill,minmax(220px,1fr))]";

export default function PortalNews() {
  const desktop = useIsPortalDesktop();
  const [params, setParams] = useSearchParams();
  const rawKind = params.get("kind");
  const kind: NewsPageKind | null = isNewsPageKind(rawKind) ? rawKind : null;
  const { upcoming, past, showsUpcoming, queries } = usePortalNewsList(kind);
  const showsCompetitions = kind === null || kind === "competition";
  const competitionsQ = usePortalCompetitions("", showsCompetitions);
  const [adding, setAdding] = useState(false);
  // Competitions with no item - approved member-added ones, and the viewer's own still waiting.
  const moreCompetitions = useMemo(() => (competitionsQ.data ?? []).filter((c) => !c.item_slug), [competitionsQ.data]);

  const today = todayJakartaYmd();
  const upcomingCards = useMemo(
    () => (showsUpcoming ? (upcoming.data ?? []).map((item) => itemCard(item, today, portalNewsPath)) : []),
    [showsUpcoming, upcoming.data, today],
  );
  const pastCards = useMemo(() => (past.data?.pages ?? []).flat().map((item) => itemCard(item, today, portalNewsPath)), [past.data, today]);
  const back: NewsBackState = { backLabel: "News & Events", backTo: kind ? `${PORTAL_NEWS_PATH}?kind=${kind}` : PORTAL_NEWS_PATH };

  const pickKind = (value: string) => {
    const next = new URLSearchParams(params);
    if (value === "all") next.delete("kind");
    else next.set("kind", value);
    setParams(next, { replace: true });
  };

  let content: ReactNode;
  if (loadFailed(queries)) {
    content = <PortalLoadFailed title="Couldn't load news & events" safety={LOAD_SAFETY.news} page="News & Events" queries={queries} />;
  } else if (past.isPending || (showsUpcoming && upcoming.isPending)) {
    content = <PortalLoading />;
  } else if (upcomingCards.length === 0 && pastCards.length === 0) {
    content = <p className="m-0 text-[16px] text-portal-sub">Nothing posted here yet.</p>;
  } else {
    content = (
      <>
        {upcomingCards.length > 0 && (
          <section className="flex flex-col gap-3">
            <SectionLabel color={desktop ? "#a6a6a6" : undefined}>Coming up</SectionLabel>
            <div className={GRID}>{upcomingCards.map((c) => <PortalNewsCard key={c.key} card={c} back={back} />)}</div>
          </section>
        )}
        {pastCards.length > 0 && (
          <section className="flex flex-col gap-3">
            <SectionLabel color={desktop ? "#a6a6a6" : undefined}>{upcomingCards.length > 0 ? "Earlier" : "Latest"}</SectionLabel>
            <div className={GRID}>{pastCards.map((c) => <PortalNewsCard key={c.key} card={c} back={back} />)}</div>
            {past.hasNextPage && (
              <PButton
                tier="secondary"
                disabled={past.isFetchingNextPage}
                onClick={() => void past.fetchNextPage()}
                className={cn(SECONDARY_BTN, "min-h-[52px] px-6 text-[16px] font-bold", desktop ? "self-start" : "w-full")}
              >
                {past.isFetchingNextPage ? "Loading…" : "Show more"}
              </PButton>
            )}
          </section>
        )}
      </>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <PageTitle desktop={desktop} topBar>News & Events</PageTitle>
        <PButton tier="secondary" onClick={() => setAdding(true)} className={cn(SECONDARY_BTN, "min-h-11 px-4 text-[15px]")}>Add a competition</PButton>
      </div>
      <PresetChips
        label="Filter by kind"
        options={NEWS_FILTERS.map((f) => ({ value: f.value, label: f.label }))}
        value={kind ?? "all"}
        onChange={pickKind}
      />
      {content}
      {showsCompetitions && moreCompetitions.length > 0 && <MoreCompetitions rows={moreCompetitions} back={back} />}
      <AddCompetitionFlow open={adding} onOpenChange={setAdding} desktop={desktop} />
    </div>
  );
}

/** Competitions with no News & Events item: added by members - approved, or the viewer's own still waiting. */
function MoreCompetitions({ rows, back }: { rows: PortalCompetitionRow[]; back: NewsBackState }) {
  return (
    <section className="flex flex-col gap-3" data-news-more-competitions="">
      <SectionLabel>More competitions</SectionLabel>
      <div className="flex flex-col rounded-xl border border-portal-line bg-portal-card px-4">
        {rows.map((c) => (
          <Link key={c.id} to={portalCompetitionPath(c)} state={back} className="flex min-h-[64px] items-center gap-3 border-b border-portal-line py-2.5 text-white no-underline last:border-b-0 hover:text-white">
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="text-[16px] font-semibold">{c.name}</span>
              <span className="text-[14px] text-portal-sub">
                {[dayRangeLabel(c.starts_on, c.ends_on), c.city, athleteCountLabel(c.athlete_count, true)].filter(Boolean).join(" · ")}
              </span>
            </span>
            {c.approval === "pending" && <Chip tone={approvalMeta(c.approval).tone} shape="md">{approvalMeta(c.approval).label}</Chip>}
            <RowChevron />
          </Link>
        ))}
      </div>
    </section>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5 border-b border-portal-line py-3 last:border-b-0">
      <dt className="text-[13px] text-portal-sub">{label}</dt>
      <dd className="m-0 text-[16px] text-white">{children}</dd>
    </div>
  );
}

function OutLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-1.5 text-[15px] font-bold text-portal-sage no-underline hover:text-portal-sage">
      {children}
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M15 3h6v6" /><path d="M10 14 21 3" /><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
      </svg>
    </a>
  );
}

/** The competition's athletes, grouped by division: names the database chose, the rest counted. */
function Athletes({ competition, over, desktop }: { competition: PortalCompetition; over: boolean; desktop: boolean }) {
  const divisions = divisionsWithAthletes(competition.divisions);
  const count = athleteCountLabel(competition.athlete_count, over);
  return (
    <section className="flex flex-col gap-3" data-news-athletes="">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className={cn("m-0 font-bold", desktop ? "text-[22px]" : "text-[20px]")}>Credence team</h2>
        {count && <span className="text-[14px] text-portal-sub">{count}</span>}
      </div>
      {divisions.length === 0 ? (
        <p className="m-0 text-[15px] text-portal-sub">No Credence athletes are listed yet.</p>
      ) : (
        <div className={cn("grid gap-3", desktop && "grid-cols-2")}>
          {divisions.map((d) => {
            const hidden = hiddenAthletesLine(d);
            return (
              <div key={d.id} className="flex flex-col rounded-xl border border-portal-line bg-portal-card px-4 py-3">
                <span className="pb-1 text-[13px] font-bold uppercase tracking-[.06em] text-portal-soft">{d.label}</span>
                {d.athletes.map((a, i) => {
                  const line = athleteLine(a);
                  const medal = a.result && a.result_status === "confirmed" ? RESULT_COLOR[a.result] : undefined;
                  return (
                    <div key={`${a.name}-${i}`} className="flex min-h-12 items-center gap-2.5 border-b border-portal-line py-2 last:border-b-0">
                      {medal ? <span aria-hidden className="h-2.5 w-2.5 flex-none rounded-full" style={{ background: medal }} /> : null}
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className="flex flex-wrap items-center gap-2 text-[16px] text-white">
                          {a.name}
                          {a.is_coach && <CoachChip />}
                          {a.is_mine && <Tag tone="accent" shape="md">You</Tag>}
                        </span>
                        {line && <span className="text-[14px] text-portal-sub">{line}</span>}
                      </span>
                    </div>
                  );
                })}
                {hidden && <span className="pt-2 text-[14px] text-portal-sub">{hidden}</span>}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

/** A slug that is missing, a draft, or taken down: say so, with the way back. */
function NotAvailable({ desktop }: { desktop: boolean }) {
  return (
    <div className="flex flex-col items-start gap-4">
      <PageTitle desktop={desktop}>This post isn't available</PageTitle>
      <p className="m-0 text-[16px] text-portal-sub">It may have been taken down or moved. The academy's other news is on News & Events.</p>
      <Link to={PORTAL_NEWS_PATH} className={cn(SECONDARY_BTN, "min-h-[52px] px-6 text-[16px] font-bold no-underline hover:text-white")}>News & Events</Link>
    </div>
  );
}

export function PortalNewsItem() {
  const desktop = useIsPortalDesktop();
  const { slug = "" } = useParams();
  const itemQ = usePortalNewsItem(slug);
  const item = itemQ.data ?? null;
  const competitionId = item?.kind === "competition" ? item.competition?.id ?? null : null;
  const compQ = usePortalCompetition(competitionId);
  const [competing, setCompeting] = useState(false);
  // Opening the page reads the notices that link to it (its publish notice, an athlete's notice).
  useReadNotificationsLinkedTo(slug ? portalNewsPath(slug) : undefined);

  const queries = competitionId ? [itemQ, compQ] : [itemQ];
  if (loadFailed(queries))
    return <PortalLoadFailed title="Couldn't load this post" safety={LOAD_SAFETY.news} page="News & Events · Post" queries={queries} />;
  if (itemQ.isPending || (competitionId && compQ.isPending)) return <PortalPageLoading />;
  if (!item) return <NotAvailable desktop={desktop} />;

  const today = todayJakartaYmd();
  const competition = compQ.data ?? null;
  const facts = item.competition;
  const over = facts ? competitionIsOver(facts, today) : false;
  const cover = item.cover_image_url || facts?.poster_url || "";
  const body = item.body || facts?.description || competition?.description || "";
  const dateLabel = newsDateLabel(item);
  const timeLabel = newsTimeLabel(item);
  const place = newsPlaceLabel(item);
  const levelLabel = facts?.level ? COMPETITION_LEVEL_LABEL[facts.level as CompetitionLevel] ?? facts.level : "";
  const registrationOpen = !!facts?.registration_url && !over && (!facts.registration_deadline || facts.registration_deadline >= today);
  const membersOnly = item.audience === "members";

  const factRows: ReactNode[] = [];
  if (dateLabel) factRows.push(<Fact key="date" label={item.kind === "news" ? "Published" : "Date"}>{dateLabel}</Fact>);
  if (timeLabel) factRows.push(<Fact key="time" label="Time">{timeLabel}</Fact>);
  if (place) factRows.push(<Fact key="place" label="Venue">{place}</Fact>);
  if (facts?.organiser) factRows.push(<Fact key="org" label="Organiser">{facts.organiser}{levelLabel ? ` · ${levelLabel}` : ""}</Fact>);
  if (facts && !facts.organiser && levelLabel) factRows.push(<Fact key="level" label="Level">{levelLabel}</Fact>);
  if (facts?.registration_deadline && !over) factRows.push(<Fact key="deadline" label="Registration closes">{ymdLabel(facts.registration_deadline)}</Fact>);
  if (facts?.fee_text) factRows.push(<Fact key="fee" label="Fee">{facts.fee_text}</Fact>);
  const links: ReactNode[] = [];
  if (facts?.rules_url) links.push(<OutLink key="rules" href={facts.rules_url}>Official rules & info</OutLink>);
  if (item.kind === "event" && item.external_url) links.push(<OutLink key="more" href={item.external_url}>More information</OutLink>);

  const head = (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <NewsKindChip kind={item.kind} label={NEWS_CARD_KIND_LABEL[item.kind]} />
        {membersOnly && (
          <span className="inline-flex items-center gap-1 rounded-full border border-portal-edge px-2.5 py-0.5 text-[12px] font-bold uppercase tracking-[.06em] text-portal-soft">
            <PortalIcon name="lock" size={12} /> Members only
          </span>
        )}
      </div>
      <PageTitle desktop={desktop} topBar>{item.title}</PageTitle>
      {(dateLabel || place) && (
        <div className="flex flex-col gap-1 text-[15px] text-portal-soft">
          {dateLabel && <span className="flex items-start gap-1.5"><MiniIcon name="calendar" />{[dateLabel, timeLabel].filter(Boolean).join(" · ")}</span>}
          {place && <span className="flex items-start gap-1.5"><MiniIcon name="pin" />{place}</span>}
        </div>
      )}
      {item.summary && <p className="m-0 text-[17px] leading-[1.5] text-white/85">{item.summary}</p>}
      {(registrationOpen || IM_COMPETING_READY) && facts && (
        <div className={cn("flex gap-2.5 pt-1", desktop ? "flex-wrap" : "flex-col")}>
          {registrationOpen && (
            <a href={facts.registration_url as string} target="_blank" rel="noopener noreferrer" className={cn(PRIMARY_BTN, "min-h-[52px] px-6 text-[17px] no-underline hover:text-portal-bg")}>
              Register on the organiser's site
            </a>
          )}
          {IM_COMPETING_READY && (
            <PButton tier="secondary" onClick={() => setCompeting(true)} className={cn(SECONDARY_BTN, "min-h-[52px] px-6 text-[17px] font-bold")}>
              {over ? "I competed" : "I'm competing"}
            </PButton>
          )}
        </div>
      )}
    </div>
  );

  const poster = cover ? (
    <div className={cn("relative overflow-hidden rounded-xl border border-portal-line bg-portal-raised", FRAME_CLS.poster)}>
      <ClassPhotoImg src={cover} />
    </div>
  ) : null;

  const factsPanel = factRows.length > 0 || links.length > 0 ? (
    <div className="flex flex-col rounded-xl border border-portal-line bg-portal-card px-4 py-1">
      {factRows.length > 0 && <dl className="m-0">{factRows}</dl>}
      {links.length > 0 && <div className={cn("flex flex-col py-2", factRows.length > 0 && "border-t border-portal-line")}>{links}</div>}
    </div>
  ) : null;

  const article = (
    <article className="flex flex-col gap-4">
      {body
        ? <RichText html={body} className="text-[16px] leading-[1.6] text-portal-soft" />
        : !item.summary && <p className="m-0 text-[16px] text-portal-sub">More details soon.</p>}
      {item.people.length > 0 && (
        <p className="m-0 border-t border-portal-line pt-4 text-[15px] text-portal-soft">
          <Kicker className="mr-2">Featuring</Kicker>
          {item.people.join(", ")}
        </p>
      )}
    </article>
  );

  const athletes = competition ? (
    <>
      <MyCompetitionEntries competitionId={competition.id} startsOn={competition.starts_on} desktop={desktop} />
      <Athletes competition={competition} over={over} desktop={desktop} />
      <ImCompetingDialog competitionId={competition.id} open={competing} onOpenChange={setCompeting} desktop={desktop} />
    </>
  ) : null;

  if (desktop) {
    const side = poster || factsPanel;
    return (
      <div className="flex flex-col gap-8">
        <div className="grid items-start gap-8" style={{ gridTemplateColumns: side ? "minmax(0,1fr) 340px" : "minmax(0,1fr)" }}>
          <div className="flex flex-col gap-6">
            {head}
            {article}
          </div>
          {side && (
            <div className="flex flex-col gap-4">
              {poster}
              {factsPanel}
            </div>
          )}
        </div>
        {athletes}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      {poster && <div className="mx-auto w-full max-w-[360px]">{poster}</div>}
      {head}
      {factsPanel}
      {article}
      {athletes}
    </div>
  );
}

/**
 * `/user/news/competition/<id>`: a competition a member added (approved, or the viewer's own still
 * waiting) - its facts, *Your entries*, the athletes and *I'm competing*. One with a live item opens
 * that item's page instead.
 */
export function PortalCompetitionPage() {
  const desktop = useIsPortalDesktop();
  const { id = "" } = useParams();
  const compQ = usePortalCompetition(id || null);
  const [competing, setCompeting] = useState(false);
  useReadNotificationsLinkedTo(id ? `${PORTAL_NEWS_PATH}/competition/${id}` : undefined);

  if (loadFailed(compQ))
    return <PortalLoadFailed title="Couldn't load this competition" safety={LOAD_SAFETY.competitions} page="News & Events · Competition" queries={[compQ]} />;
  if (compQ.isPending) return <PortalPageLoading />;
  const competition = compQ.data ?? null;
  if (!competition) return <NotAvailable desktop={desktop} />;
  if (competition.item_slug) return <Navigate to={portalNewsPath(competition.item_slug)} replace />;

  const over = competitionIsOver(competition, todayJakartaYmd());
  const levelLabel = competition.level ? COMPETITION_LEVEL_LABEL[competition.level as CompetitionLevel] ?? competition.level : "";
  const place = [competition.venue, competition.city].filter(Boolean).join(", ");
  const pending = competition.approval === "pending";
  const facts: ReactNode[] = [];
  facts.push(<Fact key="date" label="Date">{dayRangeLabel(competition.starts_on, competition.ends_on)}</Fact>);
  if (place) facts.push(<Fact key="place" label="Venue">{place}</Fact>);
  if (competition.organiser || levelLabel)
    facts.push(<Fact key="org" label="Organiser">{[competition.organiser, levelLabel].filter(Boolean).join(" · ")}</Fact>);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <NewsKindChip kind="competition" label={NEWS_CARD_KIND_LABEL.competition} />
          {pending && <Chip tone={approvalMeta(competition.approval).tone} shape="md">{approvalMeta(competition.approval).label}</Chip>}
        </div>
        <PageTitle desktop={desktop} topBar>{competition.name}</PageTitle>
        <p className="m-0 text-[15px] leading-[1.5] text-portal-sub">
          {pending ? "You added this competition. Others see it once the academy approves it." : "Added by a Credence member."}
        </p>
        <div className={cn("flex gap-2.5 pt-1", desktop ? "flex-wrap" : "flex-col")}>
          <PButton tier="secondary" onClick={() => setCompeting(true)} className={cn(SECONDARY_BTN, "min-h-[52px] px-6 text-[17px] font-bold")}>
            {over ? "I competed" : "I'm competing"}
          </PButton>
        </div>
      </div>
      <div className={cn("flex flex-col rounded-xl border border-portal-line bg-portal-card px-4 py-1", desktop && "max-w-[560px]")}>
        <dl className="m-0">{facts}</dl>
      </div>
      <MyCompetitionEntries competitionId={competition.id} startsOn={competition.starts_on} desktop={desktop} />
      <Athletes competition={competition} over={over} desktop={desktop} />
      <ImCompetingDialog competitionId={competition.id} open={competing} onOpenChange={setCompeting} desktop={desktop} />
    </div>
  );
}
