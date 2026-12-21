/**
 * News & Events on the public site:
 * the homepage *Coming up* carousel, `/news` and `/news/<slug>`. The reads are the database's
 * (`get_public_news`, `get_public_news_item`, `news_item_needs_sign_in` - Public items only, athlete
 * counts only); this file only shapes what they return, so the portal carousel can reuse it.
 */
import { ymdInJakarta } from "@/lib/format";
import { hhmmInJakarta, type NewsKind } from "@/lib/newsItems";
import { NEWS_KIND_TAG_CLASS } from "@/lib/tagStyles";
import { SPECIAL_CLASS_TAG_CLS } from "@/lib/specialClasses";
import type { SpecialClassSession } from "@/services/specialClasses/specialClassQueries";

/** The one live origin and the structured-data entity. */
export const SITE_ORIGIN = "https://www.credencejiujitsu.com";
export const ORGANIZATION_ID = `${SITE_ORIGIN}/#organization`;

/** A kind that has a page (an announcement is the bar only). */
export type NewsPageKind = Exclude<NewsKind, "announcement">;

/** `news_item_json(…).competition` - counts only on the public site. */
export interface PublicCompetition {
  id: string;
  name: string;
  organiser: string | null;
  level: string | null;
  starts_on: string;
  ends_on: string | null;
  venue: string | null;
  city: string | null;
  registration_url: string | null;
  registration_deadline: string | null;
  fee_text: string | null;
  rules_url: string | null;
  poster_url: string | null;
  athlete_count: number;
  description?: string | null;
}

/** One item as the list and the carousel get it (`news_item_json(id, false, false)`). */
export interface PublicNewsCard {
  id: string;
  kind: NewsPageKind;
  title: string;
  slug: string;
  summary: string | null;
  cover_image_url: string | null;
  audience: "public" | "members";
  publish_at: string | null;
  starts_at: string | null;
  ends_at: string | null;
  venue: string | null;
  external_url: string | null;
  special_class_id: string | null;
  competition: PublicCompetition | null;
}

/** One item with its page (`p_detail`): the body and the people it features. */
export interface PublicNewsDetail extends PublicNewsCard {
  body: string | null;
  people: string[];
}

export const newsPath = (slug: string) => `/news/${slug}`;

/**
 * The portal's version of an item: a signed-in member or coach opening a public
 * link is sent there. Staff stay on the public page.
 */
export const PORTAL_NEWS_READY = true;
export const PORTAL_NEWS_PATH = "/user/news";
export const portalNewsPath = (slug: string) => `${PORTAL_NEWS_PATH}/${slug}`;

/** The `/news` filter pills: every kind with a page. */
export const NEWS_FILTERS: { value: NewsPageKind | "all"; label: string }[] = [
  { value: "all", label: "All" },
  { value: "news", label: "News" },
  { value: "event", label: "Events" },
  { value: "competition", label: "Competitions" },
];

export const NEWS_CARD_KIND_LABEL: Record<NewsPageKind, string> = {
  news: "News",
  event: "Event",
  competition: "Competition",
};

export const isNewsPageKind = (value: unknown): value is NewsPageKind =>
  value === "news" || value === "event" || value === "competition";

// Dates (Asia/Jakarta)

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const isYmd = (value: string | null | undefined): value is string => !!value && /^\d{4}-\d{2}-\d{2}$/.test(value);

/** "2026-11-12" → "12 Nov 2026" (string work only, so no timezone can move the day). */
export function ymdLabel(ymd: string): string {
  if (!isYmd(ymd)) return "";
  const [y, m, d] = ymd.split("-").map(Number);
  return `${d} ${MONTHS[m - 1]} ${y}`;
}

/** One day, or a span: "12–13 Nov 2026", "30 Nov - 2 Dec 2026", "30 Dec 2026 - 1 Jan 2027". */
export function dayRangeLabel(from: string, to?: string | null): string {
  if (!isYmd(from)) return "";
  if (!isYmd(to) || to <= from) return ymdLabel(from);
  const [fy, fm, fd] = from.split("-").map(Number);
  const [ty, tm, td] = to.split("-").map(Number);
  if (fy !== ty) return `${ymdLabel(from)} – ${ymdLabel(to)}`;
  if (fm !== tm) return `${fd} ${MONTHS[fm - 1]} – ${td} ${MONTHS[tm - 1]} ${ty}`;
  return `${fd}–${td} ${MONTHS[tm - 1]} ${ty}`;
}

/** The day(s) an item is about: an event's or competition's dates, a news item's publish day. */
export function newsDateLabel(item: Pick<PublicNewsCard, "kind" | "publish_at" | "starts_at" | "ends_at" | "competition">): string {
  if (item.kind === "competition" && item.competition) return dayRangeLabel(item.competition.starts_on, item.competition.ends_on);
  if (item.kind === "event" && item.starts_at) return dayRangeLabel(ymdInJakarta(item.starts_at), ymdInJakarta(item.ends_at));
  return item.publish_at ? ymdLabel(ymdInJakarta(item.publish_at)) : "";
}

/**
 * An event's hours, "18:30 - 20:00 WIB". The editor saves a date without a time as 00:00 and an
 * end without a time as 23:59 (`newsItemPayload`), so those are not hours anyone typed.
 */
export function newsTimeLabel(item: Pick<PublicNewsCard, "kind" | "starts_at" | "ends_at">): string {
  if (item.kind !== "event" || !item.starts_at) return "";
  const start = hhmmInJakarta(item.starts_at);
  if (!start || start === "00:00") return "";
  const sameDay = !item.ends_at || ymdInJakarta(item.ends_at) === ymdInJakarta(item.starts_at);
  const end = sameDay && item.ends_at ? hhmmInJakarta(item.ends_at) : "";
  return end && end !== "23:59" && end !== start ? `${start} – ${end} WIB` : `${start} WIB`;
}

/** Where it happens: an event's venue, a competition's venue and city. */
export function newsPlaceLabel(item: Pick<PublicNewsCard, "kind" | "venue" | "competition">): string {
  if (item.kind === "competition" && item.competition) {
    return [item.competition.venue, item.competition.city].map((v) => (v ?? "").trim()).filter(Boolean).join(", ");
  }
  return item.kind === "event" ? (item.venue ?? "").trim() : "";
}

/** True once the competition's last day is before today (Jakarta). */
export const competitionIsOver = (c: Pick<PublicCompetition, "starts_on" | "ends_on">, todayYmd: string) =>
  (c.ends_on || c.starts_on) < todayYmd;

/** The public site gives the number only - "5 Credence athletes compete". Empty for none. */
export function athleteCountLabel(count: number, over = false): string {
  if (!count || count < 1) return "";
  const who = count === 1 ? "Credence athlete" : "Credence athletes";
  const verb = over ? "competed" : count === 1 ? "competes" : "compete";
  return `${count} ${who} ${verb}`;
}

// Coming up

/** At most this many cards in the carousel. */
export const COMING_UP_MAX = 6;

/** One carousel card, the same for an item and a special class. */
export interface ComingUpCard {
  key: string;
  kind: NewsPageKind | "special";
  /** The chip: Event, Competition, News, or the special class's own label (Seminar, Open Mat…). */
  kindLabel: string;
  title: string;
  dateLabel: string;
  timeLabel: string;
  place: string;
  /** A competition's athlete count, in words; empty otherwise. */
  meta: string;
  imageUrl: string;
  /** The item's page; null for a special class (it opens the homepage section, `useViewSpecialClass`). */
  href: string | null;
  /** "YYYY-MM-DD HH:mm" in Jakarta - how the upcoming cards are ordered. */
  sortKey: string;
}

/** The chip colour of a card's kind (not a status). */
export const newsCardTagCls = (kind: ComingUpCard["kind"]) =>
  kind === "special" ? SPECIAL_CLASS_TAG_CLS : `border ${NEWS_KIND_TAG_CLASS[kind]}`;

/**
 * `todayYmd` words a finished competition's count in the past tense ("5 … competed"); `hrefOf` is
 * where the card opens (the public page, or the portal's version).
 */
export function itemCard(item: PublicNewsCard, todayYmd?: string, hrefOf: (slug: string) => string = newsPath): ComingUpCard {
  const competition = item.kind === "competition" ? item.competition : null;
  const startYmd = competition ? competition.starts_on : item.kind === "event" ? ymdInJakarta(item.starts_at) : ymdInJakarta(item.publish_at);
  const startTime = item.kind === "event" ? hhmmInJakarta(item.starts_at) : "00:00";
  return {
    key: `item-${item.id}`,
    kind: item.kind,
    kindLabel: NEWS_CARD_KIND_LABEL[item.kind],
    title: item.title,
    dateLabel: newsDateLabel(item),
    timeLabel: newsTimeLabel(item),
    place: newsPlaceLabel(item),
    meta: competition ? athleteCountLabel(competition.athlete_count, !!todayYmd && competitionIsOver(competition, todayYmd)) : "",
    imageUrl: item.cover_image_url || competition?.poster_url || "",
    href: hrefOf(item.slug),
    sortKey: `${startYmd} ${startTime || "00:00"}`,
  };
}

/** `hrefOf` gives the portal's session page; on the public site a special class has none (null). */
export function specialClassCard(session: SpecialClassSession, hrefOf?: (session: SpecialClassSession) => string): ComingUpCard {
  return {
    key: `special-${session.id}`,
    kind: "special",
    kindLabel: session.label,
    title: session.title,
    dateLabel: ymdLabel(session.sessionDate),
    timeLabel: session.endTime ? `${session.startTime} – ${session.endTime} WIB` : `${session.startTime} WIB`,
    place: session.room || "",
    meta: "",
    imageUrl: session.posterUrl || "",
    href: hrefOf ? hrefOf(session) : null,
    sortKey: `${session.sessionDate} ${session.startTime}`,
  };
}

/**
 * The carousel: upcoming events, competitions and special classes, nearest first, then the
 * latest news - two, or one when five or more things are coming up - at most six cards. Empty
 * when there is nothing, and the section hides.
 */
export function comingUpCards({
  upcoming,
  specials,
  latestNews,
  itemHref = newsPath,
  specialHref,
}: {
  upcoming: PublicNewsCard[];
  specials: SpecialClassSession[];
  latestNews: PublicNewsCard[];
  /** Where an item's card opens; the portal passes `portalNewsPath`. */
  itemHref?: (slug: string) => string;
  /** Where a special class's card opens in the portal; the public site has no page (null href). */
  specialHref?: (session: SpecialClassSession) => string;
}): ComingUpCard[] {
  const dated = [
    ...upcoming.filter((item) => item.kind === "event" || item.kind === "competition").map((item) => itemCard(item, undefined, itemHref)),
    ...specials.map((session) => specialClassCard(session, specialHref)),
  ].sort((a, b) => a.sortKey.localeCompare(b.sortKey));
  const news = latestNews.filter((item) => item.kind === "news").map((item) => itemCard(item, undefined, itemHref));
  const newsCount = Math.min(news.length, dated.length >= COMING_UP_MAX - 1 ? 1 : 2);
  return [...dated.slice(0, COMING_UP_MAX - newsCount), ...news.slice(0, newsCount)];
}

// SEO

/**
 * A competition page's title carries its name, city and year ("Jakarta Open - Jakarta 2026"),
 * adding only what the name does not already say.
 */
export function competitionPageTitle(name: string, city?: string | null, startsOn?: string | null): string {
  const base = name.trim();
  const lower = base.toLowerCase();
  const extras: string[] = [];
  const place = (city ?? "").trim();
  if (place && !lower.includes(place.toLowerCase())) extras.push(place);
  const year = isYmd(startsOn) ? startsOn.slice(0, 4) : "";
  if (year && !lower.includes(year)) extras.push(year);
  return extras.length ? `${base} — ${extras.join(" ")}` : base;
}

/** The `<title>` of an item's page. */
export function newsPageTitle(item: Pick<PublicNewsCard, "kind" | "title" | "competition">): string {
  const head =
    item.kind === "competition" && item.competition
      ? competitionPageTitle(item.competition.name || item.title, item.competition.city, item.competition.starts_on)
      : item.title;
  return `${head} | Credence Jiu Jitsu`;
}

/** The meta description: the summary, else the opening of the body as plain text. */
export function newsDescription(item: Pick<PublicNewsDetail, "summary" | "body">, max = 160): string {
  const source = (item.summary ?? "").trim() || htmlToText(item.body ?? "");
  if (source.length <= max) return source;
  const cut = source.slice(0, max - 1);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), max - 20)).trimEnd()}…`;
}

function htmlToText(html: string): string {
  return html
    .replace(/<(br|\/p|\/h[1-6]|\/li|\/blockquote)\s*\/?>/gi, " ")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * The page's structured data: `Event` only for an event - Credence's own, organised by the one
 * `…/#organization` entity - and `Article` for news and competitions (never `Event` for another
 * organiser's tournament).
 */
export function newsStructuredData(item: PublicNewsDetail): Record<string, unknown> {
  const url = `${SITE_ORIGIN}${newsPath(item.slug)}`;
  const image = item.cover_image_url || item.competition?.poster_url || undefined;
  const description = newsDescription(item) || undefined;
  if (item.kind === "event" && item.starts_at) {
    return {
      "@context": "https://schema.org",
      "@type": "Event",
      name: item.title,
      ...(description ? { description } : {}),
      startDate: item.starts_at,
      ...(item.ends_at ? { endDate: item.ends_at } : {}),
      eventStatus: "https://schema.org/EventScheduled",
      eventAttendanceMode: "https://schema.org/OfflineEventAttendanceMode",
      location: item.venue?.trim() ? { "@type": "Place", name: item.venue.trim() } : { "@id": ORGANIZATION_ID },
      organizer: { "@id": ORGANIZATION_ID },
      ...(image ? { image: [image] } : {}),
      url,
    };
  }
  return {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: item.title.length > 110 ? `${item.title.slice(0, 109)}…` : item.title,
    ...(description ? { description } : {}),
    ...(image ? { image: [image] } : {}),
    ...(item.publish_at ? { datePublished: item.publish_at } : {}),
    author: { "@id": ORGANIZATION_ID },
    publisher: { "@id": ORGANIZATION_ID },
    mainEntityOfPage: url,
    url,
  };
}
