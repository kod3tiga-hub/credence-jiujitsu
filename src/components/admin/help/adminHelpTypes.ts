/**
 * Admin help assistant - a scripted, per-page chat. Nothing is generated: every question,
 * answer and "Show me" walkthrough is written here in advance, so an answer can never be
 * wrong about the screen it describes.
 *
 * Text fields accept `**bold**` for the names of buttons and labels.
 */

/** One step of a "Show me" walkthrough: a red box around a real element on the page. */
export interface GuideStep {
  /** The `data-help="…"` value of the element to box. The first visible match is used. */
  target: string;
  title: string;
  body: string;
  /** "click": the step moves on by itself once the admin clicks the boxed element. */
  action?: "click";
  /**
   * With `action: "click"`, only a click inside an element with this `data-help` value moves
   * on (a day chip inside the week strip, not the strip's arrows). Defaults to `target`.
   */
  clickTarget?: string;
  /** Shown instead of the box when the element is not on screen (no classes that day, …). */
  missing?: string;
  /**
   * How long to look for the element before the step falls back to "not on the screen" and its
   * photo. Defaults to 4 s for a guide's first step (the page may still be loading) and 1.2 s
   * after that. Raise it for an element that loads slowly on its own (a list fetched when a
   * dialog opens). The element still takes over the moment it appears, even after the fallback.
   */
  waitMs?: number;
  /** Clicking this element changes data (checks a member in, confirms a booking). Not read by the app. */
  commits?: boolean;
  /** Sample text for this field when the help photos are taken. The walkthrough ignores it. */
  example?: string;
}

export interface HelpTopic {
  id: string;
  /** The button the admin taps, phrased the way they would ask it. */
  question: string;
  /** Chat bubbles, in order. A line starting with "- " is rendered as a bullet. */
  answer: string[];
  /** Numbered steps shown under the answer. */
  steps?: string[];
  /** Enables the **Show me** button. */
  guide?: GuideStep[];
  /** Topic ids offered as the next questions. */
  followUps?: string[];
}

/**
 * A tutorial film for a page (served from `public/guide/videos/<name>.mp4` + `.jpg`). Shown at the top of the help panel and the page's
 * User Manual entry; each chapter is a button that jumps to `at` seconds.
 */
export interface HelpVideo {
  name: string;
  title: string;
  description: string;
  /** Length of the whole film. */
  seconds: number;
  chapters: { title: string; at: number }[];
}

/** The sidebar group a page belongs to - the User Manual lists pages under these headings. */
export type HelpSection = "DAILY" | "INSIGHT" | "SETUP" | "WEBSITE" | "STUDIO";

/** Every page's first topic: what the page is for and what each button on it does. */
export const PAGE_TOUR_ID = "page-tour";

/** `?help=<topic id>` on an admin page starts that walkthrough (the User Manual's "Try it on the page"). */
export const HELP_PARAM = "help";

/**
 * "Try it on the page" also leaves its request here ({ path, topic, at }), because some pages
 * rewrite their own query string on load (Schedule, Reports, Payments) and would drop `?help=`.
 */
export const HELP_REQUEST_KEY = "admin-help-request";

/**
 * Opening a Guide (or an Ask reply) at its part leaves { path, target, at } here: the page it
 * opens scrolls to `[data-help="<target>"]` and flashes the red box once, with no walkthrough
 * (`HelpPartFlash`). Storage, not the address, so a page rewriting its own query keeps it.
 */
export const HELP_PART_KEY = "admin-help-part";

export interface PageHelp {
  /**
   * The admin route this help belongs to. Exact (`/admin/bookings`) or with one `:param`
   * segment for a detail page (`/admin/members/:id`); an exact route always wins.
   */
  path: string;
  /** Folder name of the page's backup photos: `public/help/<slug>/`. Unique. */
  slug: string;
  /** Short page name shown in the chat header and the User Manual. */
  title: string;
  /** Sidebar group, and position within it, for the User Manual. */
  section: HelpSection;
  order: number;
  /** One sentence: what this page is for. Shown in the User Manual list. */
  summary: string;
  /** The greeting, shown when the chat opens. */
  intro: string;
  /**
   * Topic ids offered first; every other topic is under "More questions".
   * The first one is always the page tour (`PAGE_TOUR_ID`).
   */
  menu: string[];
  topics: HelpTopic[];
  /** A tutorial film for the whole page, shown above the guides. */
  video?: HelpVideo;
  /** Source files that carry this page's `data-help` anchors (a reference for maintainers; not read by the app). */
  sourceFiles: string[];
  /**
   * Required for a `:param` route: how to reach the page (its URL is not known in advance),
   * shown in the User Manual instead of "Try it on the page".
   */
  howToOpen?: string;
  /**
   * For a `:param` route: how a real page is reached when the help photos are taken - open `path`
   * and click the first visible `data-help="<click>"` there. Not read by the app.
   */
  captureFrom?: { path: string; click: string };
}
