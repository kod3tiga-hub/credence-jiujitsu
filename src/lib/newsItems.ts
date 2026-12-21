/**
 * News & Events: one content
 * list with four kinds, edited on Admin → News & Events. The words, statuses and the editor's
 * form live here so the page and its help agree. The rules themselves are the database's
 * (`20261030160000_news_events.sql`): a scheduled item goes live at its time, plain news never
 * notifies, an announcement is always in the bar, an item featuring someone without photo consent
 * is not published.
 */
import { z } from "zod";
import type { StatusTone } from "@/lib/statusTone";
import { endOfDayJakartaIso, ymdInJakarta } from "@/lib/format";

export const NEWS_KINDS = ["news", "event", "competition", "announcement"] as const;
export type NewsKind = (typeof NEWS_KINDS)[number];

export const NEWS_KIND_LABEL: Record<NewsKind, string> = {
  news: "News",
  event: "Event",
  competition: "Competition",
  announcement: "Announcement",
};

/** One line under the kind picker in the editor. */
export const NEWS_KIND_HINT: Record<NewsKind, string> = {
  news: "News or an article. Shown on the website and in the portal; never sends a notification.",
  event: "Something happening on a date, for information (not bookable — a bookable session is a special class in Schedule).",
  competition: "A tournament: its details and the organiser's registration link. Athletes are added after saving.",
  announcement: "A short notice for the bar at the top of the website and the portal, e.g. “Studio closed 17 August”.",
};

export const NEWS_AUDIENCES = ["public", "members"] as const;
export type NewsAudience = (typeof NEWS_AUDIENCES)[number];

export const NEWS_AUDIENCE_LABEL: Record<NewsAudience, string> = { public: "Public", members: "Members only" };

export const NEWS_AUDIENCE_HINT: Record<NewsAudience, string> = {
  public: "The website, Google and the member and coach portals.",
  members: "Only signed-in members and coaches, in the portal. Not on the website, not on Google.",
};

export const NEWS_STATUSES = ["draft", "scheduled", "published", "hidden"] as const;
export type NewsStatus = (typeof NEWS_STATUSES)[number];

/** Colour = who acts next: a draft waits on the academy; scheduled and hidden need no one. */
const STATUS_META: Record<NewsStatus, { label: string; tone: StatusTone; hint: string }> = {
  draft: { label: "Draft", tone: "warning", hint: "Only staff see it here. Publish it when it is ready." },
  scheduled: { label: "Scheduled", tone: "neutral", hint: "Goes live by itself at the time you pick." },
  published: { label: "Published", tone: "success", hint: "Live now." },
  hidden: { label: "Hidden", tone: "neutral", hint: "Taken off the website and the portal; kept here." },
};

export const isNewsStatus = (value: unknown): value is NewsStatus =>
  typeof value === "string" && (NEWS_STATUSES as readonly string[]).includes(value);

export const isNewsKind = (value: unknown): value is NewsKind =>
  typeof value === "string" && (NEWS_KINDS as readonly string[]).includes(value);

/** What an item's status says now: a scheduled item whose time has come is live (SQL `news_is_live`). */
export function newsStatusMeta(status: string | null | undefined, publishAt?: string | null, now: number = Date.now()) {
  const s = isNewsStatus(status) ? status : "draft";
  if (s === "scheduled" && publishAt && new Date(publishAt).getTime() <= now) return STATUS_META.published;
  return STATUS_META[s];
}

export const COMPETITION_LEVELS = ["local", "national", "international"] as const;
export type CompetitionLevel = (typeof COMPETITION_LEVELS)[number];
export const COMPETITION_LEVEL_LABEL: Record<CompetitionLevel, string> = {
  local: "Local",
  national: "National",
  international: "International",
};

export interface CompetitionRecord {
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
  description: string | null;
  /** `admin` | `member` and `pending` | `approved` | `merged`. */
  origin?: string;
  approval?: string;
}

export interface NewsItemTag {
  member_id: string;
  show_name: boolean;
}

export interface NewsItem {
  id: string;
  kind: NewsKind;
  title: string;
  slug: string | null;
  summary: string | null;
  body: string | null;
  cover_image_url: string | null;
  audience: NewsAudience;
  status: NewsStatus;
  publish_at: string | null;
  starts_at: string | null;
  ends_at: string | null;
  venue: string | null;
  external_url: string | null;
  in_bar: boolean;
  bar_starts_at: string | null;
  bar_ends_at: string | null;
  bar_label: string | null;
  bar_order: number;
  send_notification: boolean;
  is_important: boolean;
  special_class_id: string | null;
  competition_id: string | null;
  created_at: string;
  updated_at: string;
  competition: CompetitionRecord | null;
  tags: NewsItemTag[];
}

/** A person an item may feature (`admin_news_tag_candidates()`); `refusal` = why they cannot be, or null. */
export interface NewsTagCandidate {
  member_id: string;
  full_name: string;
  is_child: boolean;
  is_coach: boolean;
  refusal: string | null;
}

/** A Needs attention row (`admin_news_attention()`). */
export interface NewsAttention {
  kind: "consent" | "competition" | "division" | "entry" | "result";
  item_id: string | null;
  competition_id: string | null;
  division_id: string | null;
  entry_id: string | null;
  member_id: string | null;
  title: string;
  detail: string;
  since: string | null;
}

export const NEWS_ATTENTION_LABEL: Record<NewsAttention["kind"], string> = {
  consent: "Replace the photo",
  competition: "Competition to approve",
  division: "Division to approve",
  entry: "Athlete to confirm",
  result: "Result to confirm",
};

/** Where an item stands in the announcement bar right now. */
export type BarState = "off" | "on" | "waiting" | "ended";

export function barState(item: Pick<NewsItem, "in_bar" | "bar_starts_at" | "bar_ends_at">, now: number = Date.now()): BarState {
  if (!item.in_bar) return "off";
  if (item.bar_ends_at && new Date(item.bar_ends_at).getTime() <= now) return "ended";
  if (item.bar_starts_at && new Date(item.bar_starts_at).getTime() > now) return "waiting";
  return "on";
}

export const BAR_STATE_LABEL: Record<BarState, string> = {
  off: "—",
  on: "In the bar",
  waiting: "Bar later",
  ended: "Bar ended",
};

// Dates in Jakarta

/** "YYYY-MM-DD" + "HH:mm" in Asia/Jakarta (WIB, UTC+7) as a UTC ISO timestamp; null when the date is missing. */
export function jakartaDateTimeIso(ymd: string, hhmm: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return null;
  const time = /^\d{2}:\d{2}$/.test(hhmm) ? hhmm : "00:00";
  const parsed = new Date(`${ymd}T${time}:00+07:00`);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

/** 00:00 WIB of a day, as a UTC ISO timestamp (the bar's first day). */
export const startOfDayJakartaIso = (ymd: string): string | null => jakartaDateTimeIso(ymd, "00:00");

/** An ISO timestamp's time of day in Jakarta, "HH:mm". */
export function hhmmInJakarta(value?: string | null): string {
  if (!value) return "";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "";
  return new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Jakarta", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(parsed);
}

// The editor's form

/** What the editor asks to do with the item on Save. */
export type PublishChoice = "draft" | "published" | "scheduled" | "hidden";

export interface CompetitionForm {
  name: string;
  organiser: string;
  level: "" | CompetitionLevel;
  starts_on: string;
  ends_on: string;
  venue: string;
  city: string;
  registration_url: string;
  registration_deadline: string;
  fee_text: string;
  rules_url: string;
}

export interface NewsForm {
  kind: NewsKind;
  title: string;
  summary: string;
  body: string;
  cover_image_url: string;
  audience: NewsAudience;
  publish: PublishChoice;
  publish_date: string;
  publish_time: string;
  /** Event. */
  starts_date: string;
  starts_time: string;
  ends_date: string;
  ends_time: string;
  venue: string;
  external_url: string;
  /** Announcement bar. */
  in_bar: boolean;
  bar_from: string;
  bar_until: string;
  bar_label: string;
  bar_order: number;
  send_notification: boolean;
  is_important: boolean;
  tags: NewsItemTag[];
  competition: CompetitionForm;
}

const EMPTY_COMPETITION: CompetitionForm = {
  name: "",
  organiser: "",
  level: "",
  starts_on: "",
  ends_on: "",
  venue: "",
  city: "",
  registration_url: "",
  registration_deadline: "",
  fee_text: "",
  rules_url: "",
};

export function emptyNewsForm(kind: NewsKind = "news"): NewsForm {
  return {
    kind,
    title: "",
    summary: "",
    body: "",
    cover_image_url: "",
    audience: "public",
    publish: "draft",
    publish_date: "",
    publish_time: "09:00",
    starts_date: "",
    starts_time: "",
    ends_date: "",
    ends_time: "",
    venue: "",
    external_url: "",
    in_bar: kind === "announcement",
    bar_from: "",
    bar_until: "",
    bar_label: "",
    bar_order: 0,
    send_notification: false,
    is_important: false,
    tags: [],
    competition: { ...EMPTY_COMPETITION },
  };
}

export function formFromItem(item: NewsItem): NewsForm {
  const c = item.competition;
  const live = item.status === "scheduled" && item.publish_at && new Date(item.publish_at).getTime() <= Date.now();
  return {
    kind: item.kind,
    title: item.title,
    summary: item.summary ?? "",
    body: item.body ?? "",
    cover_image_url: item.cover_image_url ?? "",
    audience: item.audience,
    publish: live ? "published" : item.status,
    publish_date: item.status === "scheduled" ? ymdInJakarta(item.publish_at) : "",
    publish_time: item.status === "scheduled" ? hhmmInJakarta(item.publish_at) : "09:00",
    starts_date: ymdInJakarta(item.starts_at),
    starts_time: hhmmInJakarta(item.starts_at),
    ends_date: ymdInJakarta(item.ends_at),
    ends_time: hhmmInJakarta(item.ends_at),
    venue: item.venue ?? "",
    external_url: item.external_url ?? "",
    in_bar: item.in_bar,
    bar_from: ymdInJakarta(item.bar_starts_at),
    bar_until: ymdInJakarta(item.bar_ends_at),
    bar_label: item.bar_label ?? "",
    bar_order: item.bar_order ?? 0,
    send_notification: item.send_notification,
    is_important: item.is_important,
    tags: item.tags.map((t) => ({ member_id: t.member_id, show_name: t.show_name })),
    competition: c
      ? {
          name: c.name,
          organiser: c.organiser ?? "",
          level: (COMPETITION_LEVELS as readonly string[]).includes(c.level ?? "") ? (c.level as CompetitionLevel) : "",
          starts_on: c.starts_on ?? "",
          ends_on: c.ends_on ?? "",
          venue: c.venue ?? "",
          city: c.city ?? "",
          registration_url: c.registration_url ?? "",
          registration_deadline: c.registration_deadline ?? "",
          fee_text: c.fee_text ?? "",
          rules_url: c.rules_url ?? "",
        }
      : { ...EMPTY_COMPETITION },
  };
}

/** Which notification boxes a kind offers: plain news never notifies. */
export const kindNotifies = (kind: NewsKind) => kind !== "news";

/** Whether the kind has a detail page, a cover and a body (an announcement is the bar only). */
export const kindHasPage = (kind: NewsKind) => kind !== "announcement";

const link = z
  .string()
  .trim()
  .max(1000, "The link is too long")
  .refine((v) => !v || /^https?:\/\/\S+$/i.test(v), "A link must start with http:// or https://");

const ymd = z.string().refine((v) => !v || /^\d{4}-\d{2}-\d{2}$/.test(v), "Pick a date");

/** The table's limits (`news_items`, `competitions` checks), said in words. */
export const newsFormSchema = z
  .object({
    kind: z.enum(NEWS_KINDS),
    title: z.string().trim().min(1, "Type a title").max(200, "The title is too long (at most 200 characters)"),
    summary: z.string().trim().max(500, "The summary is too long (at most 500 characters)"),
    body: z.string().max(100000, "The text is too long"),
    audience: z.enum(NEWS_AUDIENCES),
    publish: z.enum(["draft", "published", "scheduled", "hidden"]),
    publish_date: ymd,
    publish_time: z.string(),
    starts_date: ymd,
    ends_date: ymd,
    venue: z.string().trim().max(200, "The venue is too long (at most 200 characters)"),
    external_url: link,
    in_bar: z.boolean(),
    bar_from: ymd,
    bar_until: ymd,
    bar_label: z.string().trim().max(40, "The bar label is too long (at most 40 characters)"),
    competition: z.object({
      name: z.string().trim().max(160, "The competition name is too long (at most 160 characters)"),
      organiser: z.string().trim().max(120, "The organiser is too long (at most 120 characters)"),
      starts_on: ymd,
      ends_on: ymd,
      venue: z.string().trim().max(200, "The venue is too long (at most 200 characters)"),
      city: z.string().trim().max(120, "The city is too long (at most 120 characters)"),
      registration_url: link,
      registration_deadline: ymd,
      fee_text: z.string().trim().max(200, "The fee text is too long (at most 200 characters)"),
      rules_url: link,
    }),
  })
  .passthrough()
  .superRefine((f, ctx) => {
    const issue = (message: string) => ctx.addIssue({ code: z.ZodIssueCode.custom, message });
    if (f.publish === "scheduled") {
      const at = jakartaDateTimeIso(f.publish_date, f.publish_time);
      if (!at) issue("Pick the date and time to publish it");
      else if (new Date(at).getTime() <= Date.now()) issue("Pick a publish time in the future, or choose Publish now");
    }
    if (f.kind === "event") {
      if (!f.starts_date) issue("Pick the event's date");
      if (f.ends_date && f.starts_date && f.ends_date < f.starts_date) issue("The event ends before it starts");
    }
    if (f.kind === "competition") {
      const name = f.competition.name.trim() || f.title.trim();
      if (name.length < 2) issue("Type the competition's name");
      if (!f.competition.starts_on) issue("Pick the competition's first day");
      if (f.competition.ends_on && f.competition.starts_on && f.competition.ends_on < f.competition.starts_on) {
        issue("The competition ends before it starts");
      }
    }
    if (f.in_bar && f.bar_from && f.bar_until && f.bar_until < f.bar_from) issue("The bar's last day is before its first day");
  });

/** The first problem with the form, in words, or null when it can be saved. */
export function newsFormProblem(form: NewsForm): string | null {
  const result = newsFormSchema.safeParse(form);
  return result.success ? null : result.error.errors[0]?.message ?? "Check the form";
}

const orNull = (v: string) => (v.trim() ? v.trim() : null);

/**
 * The `p_item` for `admin_save_news_item` (and `p_competition` for a competition). A special
 * class's own item sends only its status: everything else follows the special class.
 */
export function newsItemPayload(form: NewsForm, opts: { specialClass?: boolean } = {}): {
  item: Record<string, unknown>;
  competition: Record<string, unknown> | null;
} {
  const status = form.publish;
  const publish_at = status === "scheduled" ? jakartaDateTimeIso(form.publish_date, form.publish_time) : undefined;
  if (opts.specialClass) {
    return { item: { status, ...(publish_at !== undefined ? { publish_at } : {}) }, competition: null };
  }
  const hasPage = kindHasPage(form.kind);
  const notifies = kindNotifies(form.kind);
  const inBar = form.kind === "announcement" || form.in_bar;
  const item: Record<string, unknown> = {
    kind: form.kind,
    title: form.title.trim(),
    summary: orNull(form.summary),
    body: hasPage ? orNull(form.body) : null,
    cover_image_url: hasPage ? orNull(form.cover_image_url) : null,
    audience: form.audience,
    status,
    ...(publish_at !== undefined ? { publish_at } : {}),
    starts_at: form.kind === "event" ? jakartaDateTimeIso(form.starts_date, form.starts_time) : null,
    ends_at:
      form.kind === "event" && (form.ends_date || form.ends_time)
        ? jakartaDateTimeIso(form.ends_date || form.starts_date, form.ends_time || "23:59")
        : null,
    venue: form.kind === "event" ? orNull(form.venue) : null,
    external_url: form.kind === "event" ? orNull(form.external_url) : null,
    in_bar: inBar,
    bar_starts_at: inBar ? startOfDayJakartaIso(form.bar_from) : null,
    bar_ends_at: inBar ? endOfDayJakartaIso(form.bar_until) : null,
    bar_label: inBar ? orNull(form.bar_label) : null,
    bar_order: inBar && Number.isFinite(form.bar_order) ? Math.trunc(form.bar_order) : 0,
    // Important always tells members, even when they switched News & events off.
    send_notification: notifies && (form.send_notification || form.is_important),
    is_important: notifies && form.is_important,
    tags: hasPage ? form.tags.map((t) => ({ member_id: t.member_id, show_name: t.show_name })) : [],
  };
  const c = form.competition;
  const competition =
    form.kind === "competition"
      ? {
          name: c.name.trim() || form.title.trim(),
          organiser: orNull(c.organiser),
          level: c.level || null,
          starts_on: c.starts_on || null,
          ends_on: c.ends_on || null,
          venue: orNull(c.venue),
          city: orNull(c.city),
          registration_url: orNull(c.registration_url),
          registration_deadline: c.registration_deadline || null,
          fee_text: orNull(c.fee_text),
          rules_url: orNull(c.rules_url),
          poster_url: orNull(form.cover_image_url),
          description: orNull(form.body),
        }
      : null;
  return { item, competition };
}
