/**
 * The failure log.
 *
 * Each failure a signed-in person sees a recovery message for is recorded once through
 * `log_app_failure`, so an admin can see which problems keep happening, and
 * marked through `mark_app_failure_recovered` when the same thing later works. The calls come
 * from the shared places that already show a message - `RecoveryBox` (a load failure),
 * `showFailureToast` (an admin save), the payment / booking / check-in services (an action), and
 * `AppErrorFallback` (a crash) - never from the pages themselves.
 *
 * **Never in the way:** fire and forget, never throws, never shows anything, and nothing is sent
 * while offline - a failure seen offline is sent once the connection is back, if its episode is
 * still open (its box still on screen). Nothing is queued past the page: episodes live in memory.
 * **Our own refusals are not failures** (a booking rule, a database refusal we wrote, a form
 * error, an offline refusal): the callers report only server, network and unknown outcomes.
 * Signed-out screens and the public site report nothing - the log keeps accounts only.
 */
import { matchPath } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { errorMessageOf, errorReport } from "@/lib/appError";
import { trackFailure } from "@/lib/errorTracking";
import { FailureWithCause, ownWords } from "@/lib/failureMessage";
import { isOffline, OfflineError } from "@/lib/offline";

// The three lists mirror the CHECKs on `app_failures` - the generated types only say `string`.
export const FAILURE_SURFACES = ["portal", "coach", "admin", "register"] as const;
export type FailureSurface = (typeof FAILURE_SURFACES)[number];
/** load = a page or list that didn't load · action = a save, booking, payment or check-in · crash = `AppErrorFallback`. */
export const FAILURE_KINDS = ["load", "action", "crash"] as const;
export type FailureKind = (typeof FAILURE_KINDS)[number];
/**
 * The split the recovery messages make: the answer was lost (no answer, or offline), the server
 * answered with an error, or it can't be told. `refused` exists in the table for a refusal that
 * is not ours; our own refusals are never reported, so it stays unused here.
 */
export const FAILURE_REASONS = ["offline-after-send", "server", "refused", "unknown"] as const;
export type FailureReason = (typeof FAILURE_REASONS)[number];

/**
 * The page keys: every signed-in page, by its route in `App.tsx`. A failure's `what` is its page's
 * key (or an action key below); a page missing here reports `unknown.<path>` so it still counts -
 * add it when it shows up on the card.
 */
export const FAILURE_PAGES = {
  // Member portal
  "/dashboard": "portal.home",
  "/user/dashboard": "portal.home",
  "/user/schedule": "portal.my-schedule",
  "/user/bookings/:id": "portal.booking",
  "/user/notifications": "portal.notifications",
  "/user/book-class": "portal.book-class",
  "/user/book-class/info": "portal.book-class.info",
  "/user/membership": "portal.membership",
  "/user/membership/plans": "portal.membership.plans",
  "/user/membership/plans/:id": "portal.membership.plan",
  "/user/membership/invoices": "portal.membership.invoices",
  "/user/membership/invoices/:id": "portal.membership.invoice",
  "/user/membership/upload": "portal.membership.upload",
  "/user/membership/payments": "portal.membership.payments",
  "/user/membership/how-to": "portal.membership.how-to",
  "/user/waiver": "portal.waiver",
  "/user/complete/:item": "portal.complete",
  "/user/family": "portal.family",
  "/user/profile/:id": "portal.public-profile",
  "/user/friends": "portal.friends",
  "/user/orders": "portal.orders",
  "/user/orders/:id": "portal.order",
  "/user/merch": "portal.shop",
  "/user/merch/cart": "portal.cart",
  "/user/merch/:id": "portal.shop.product",
  "/user/progress": "portal.progress",
  "/user/progress/history": "portal.training-history",
  "/user/progress/achievements": "portal.achievements",
  "/user/news": "portal.news",
  "/user/news/:slug": "portal.news.item",
  "/user/news/competition/:id": "portal.news.competition",
  "/profile": "portal.profile",
  "/user/profile": "portal.profile",
  "/user/profile/personal": "portal.profile.personal",
  "/user/profile/edit/:section": "portal.profile.edit",
  "/user/profile/settings": "portal.settings",
  "/user/profile/story": "portal.profile.story",
  "/user/profile/language": "portal.settings.language",
  "/user/profile/notifications": "portal.settings.notifications",
  "/user/profile/privacy": "portal.settings.privacy",
  "/user/profile/legal": "portal.legal",
  "/user/profile/legal/:kind": "portal.legal.document",
  // Coach portal
  "/user/coach": "coach.home",
  "/user/coach/profile": "coach.profile",
  "/user/coach/profile/personal": "coach.profile.personal",
  "/user/coach/schedule": "coach.schedule",
  "/user/coach/history": "coach.history",
  "/user/coach/class": "coach.class",
  // Sign-up
  "/register": "register",
  "/register/:step": "register.step",
  // Admin panel
  "/admin": "admin.dashboard",
  "/admin/content/homepage": "admin.content.homepage",
  "/admin/content/pages": "admin.content.pages",
  "/admin/content/testimonials": "admin.content.testimonials",
  "/admin/content/gallery": "admin.content.gallery",
  "/admin/content/faqs": "admin.content.faqs",
  "/admin/content/partnership": "admin.content.partnership",
  "/admin/news": "admin.news",
  "/admin/announcements": "admin.announcements",
  "/admin/classes/list": "admin.classes.list",
  "/admin/classes/schedule": "admin.classes.schedule",
  "/admin/classes/locations": "admin.classes.locations",
  "/admin/settings/locations": "admin.classes.locations",
  "/admin/coaches": "admin.coaches",
  "/admin/coaches/:id": "admin.coaches.detail",
  "/admin/coaches/:id/training": "admin.coaches.training",
  "/admin/members": "admin.members",
  "/admin/members/list": "admin.members",
  "/admin/members/family": "admin.members.family",
  "/admin/members/:id": "admin.members.detail",
  "/admin/members/attendance": "admin.members.attendance",
  "/admin/members/notifications": "admin.members.notifications",
  "/admin/memberships/plans": "admin.memberships.plans",
  "/admin/memberships/invoices": "admin.memberships.invoices",
  "/admin/memberships/payments": "admin.memberships.payments",
  "/admin/bookings": "admin.bookings",
  "/admin/bookings/list": "admin.bookings",
  "/admin/settings": "admin.settings",
  "/admin/settings/site": "admin.settings.site",
  "/admin/settings/email-templates": "admin.settings.email-templates",
  "/admin/settings/backup": "admin.settings.backup",
  "/admin/settings/logs": "admin.settings.logs",
  "/admin/settings/password": "admin.settings.password",
  "/admin/help": "admin.help",
  "/admin/reports": "admin.reports",
  "/admin/reports/members": "admin.reports.members",
  "/admin/reports/revenue": "admin.reports.revenue",
  "/admin/reports/classes": "admin.reports.classes",
  "/admin/reports/classes/sessions": "admin.reports.class-sessions",
  "/admin/reports/coach/performance": "admin.reports.coach-performance",
  "/admin/reports/coach/attendance": "admin.reports.coach-attendance",
  "/admin/reports/revenue/ledger": "admin.reports.payment-ledger",
  "/admin/reports/members/attendance": "admin.reports.member-attendance",
  "/admin/reports/members/recent-new": "admin.reports.recent-new",
  "/admin/reports/members/expiring-soon": "admin.reports.expiring-soon",
  "/admin/reports/members/recently-inactive": "admin.reports.recently-inactive",
  "/admin/registrations": "admin.registrations",
  "/admin/merch/products": "admin.merch.products",
  "/admin/merch/orders": "admin.merch.orders",
  "/admin/notifications": "admin.notifications",
  "/admin/access-management": "admin.access",
  "/admin/access-management/:id": "admin.access.detail",
} as const;
export type FailurePage = (typeof FAILURE_PAGES)[keyof typeof FAILURE_PAGES];

/** The actions whose outcome messages report themselves, from their services. */
export const FAILURE_ACTIONS = [
  "portal.book",
  "portal.cancel-booking",
  "portal.payment-proof",
  "admin.payments.record",
  "admin.payments.verify",
  "admin.payments.deny",
  "coach.check-in",
  "coach.check-out",
  "session-photos.upload",
  "admin.book-members",
  "portal.competition-claim",
  "portal.competition-add",
  "portal.competition-result",
  "portal.competition-withdraw",
] as const;
export type FailureAction = (typeof FAILURE_ACTIONS)[number];
export type FailureWhat = FailurePage | FailureAction | `unknown.${string}`;

/** The database refuses any other `what` (CHECK on `app_failures.what`). */
export const WHAT_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._/:-]{0,119}$/;

const PATTERNS = Object.keys(FAILURE_PAGES) as (keyof typeof FAILURE_PAGES)[];
// A fixed route wins over a parameter in the same place (`/user/merch/cart` before `/user/merch/:id`).
const STATIC_PATTERNS = PATTERNS.filter((p) => !p.includes(":"));
const PARAM_PATTERNS = PATTERNS.filter((p) => p.includes(":"));
/** A segment that looks like an id: a uuid, a number, or a long token with digits. */
const ID_SEGMENT = /^(?:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|\d+|(?=.*\d)[^/]{12,})$/i;

/**
 * The page a pathname is on: its route pattern (`/admin/members/:id`, never the member's id) and
 * key. An unknown page keeps its path with id-like segments replaced and anything the key's
 * pattern refuses stripped, as `unknown.<path>`.
 */
export function failurePage(pathname: string): { path: string; what: FailureWhat } {
  const clean = (pathname.split(/[?#]/)[0] || "/").replace(/\/+$/, "") || "/";
  const pattern = STATIC_PATTERNS.find((p) => p === clean) ?? PARAM_PATTERNS.find((p) => matchPath(p, clean));
  if (pattern) return { path: pattern, what: FAILURE_PAGES[pattern] };
  const path = clean
    .split("/")
    .map((s) => (ID_SEGMENT.test(s) ? ":id" : s.replace(/[^A-Za-z0-9._-]/g, "")))
    .join("/")
    .slice(0, 200);
  return { path, what: `unknown.${path.replace(/^\/+/, "")}`.slice(0, 120) as FailureWhat };
}

/**
 * A URL or path reduced to its id-free path (`failurePage`), without origin, query or hash -
 * what Sentry may keep of a page address (`beforeSend` / `beforeBreadcrumb` in `src/main.tsx`).
 */
export function idFreePath(urlOrPath: string): string {
  try {
    return failurePage(new URL(urlOrPath, "https://x.invalid").pathname).path;
  } catch {
    return "/";
  }
}

/** Which part of the app a pathname belongs to; null for the public site (not logged). */
export function failureSurface(pathname: string): FailureSurface | null {
  if (pathname === "/admin" || pathname.startsWith("/admin/")) return "admin";
  if (pathname === "/user/coach" || pathname.startsWith("/user/coach/")) return "coach";
  if (pathname === "/register" || pathname.startsWith("/register/")) return "register";
  if (pathname.startsWith("/user/") || pathname === "/dashboard" || pathname === "/profile") return "portal";
  return null;
}

/**
 * Our own refusal - the app working, never a failure: an offline refusal, a refusal our database
 * raised, a taken phone number, a sentence our own code threw (`ownWords()`). A failure put into
 * words (`FailureWithCause`) is judged by the error behind it.
 */
export function isOwnRefusal(error: unknown): boolean {
  if (error instanceof OfflineError) return true;
  if (error instanceof FailureWithCause) return error.cause != null && isOwnRefusal(error.cause);
  return ownWords(error) !== null;
}

const NETWORK_WORDING = /failed to fetch|networkerror|network request failed|load failed|fetch failed/i;

/** The reason column for a failure, from its raw error. */
export function failureReason(error: unknown): FailureReason {
  if (isOffline()) return "offline-after-send";
  if (error instanceof FailureWithCause) return error.cause == null ? "unknown" : failureReason(error.cause);
  if (!error || typeof error !== "object") return "unknown";
  const e = error as { code?: unknown; status?: unknown; message?: unknown };
  // supabase-js reports a dropped connection as `code: ""` (`answerLost()`).
  if (e.code === "" || (typeof e.message === "string" && NETWORK_WORDING.test(e.message))) return "offline-after-send";
  if (typeof e.code === "string" || (typeof e.status === "number" && e.status >= 400)) return "server";
  return "unknown";
}

let signedIn = false;
/** Set by the auth provider: signed-out screens report nothing. */
export function setFailureLogSignedIn(value: boolean): void {
  signedIn = value;
  if (!value) {
    episodes.forEach((e) => e.waiting?.());
    episodes.clear();
    loadHolds.clear();
  }
}

export interface FailureReport {
  kind: FailureKind;
  /** An action key; a load or a crash leaves it out and the page's key is used. */
  what?: FailureWhat;
  /** The raw error - it goes into `detail` (as Copy details builds it) and decides the reason. */
  error?: unknown;
  reason?: FailureReason;
  /** Words before the error in `detail` ("Couldn't save the location"). */
  context?: string;
  /**
   * Names one episode in memory (never sent): a second report under the same name while it is
   * open, on the same page, adds no row, and `reportRecovered(episode)` marks its row. On another
   * page it is a new episode. Left out: a row of its own, never marked.
   */
  episode?: string;
}

interface Episode {
  /** The page it was seen on (pathname + search). */
  route: string;
  /** The row's id once stored; null when nothing was stored (cap, no account). */
  id: Promise<string | null> | null;
  /** Waiting for the connection: the listener to remove when the episode closes first. */
  waiting: (() => void) | null;
}

const episodes = new Map<string, Episode>();

function send(report: FailureReport, surface: FailureSurface, page: { path: string; what: FailureWhat }): Promise<string | null> {
  const what = report.what ?? page.what;
  // No Postgres `details`: it can repeat a typed value, and the Privacy Policy promises none.
  const message = errorMessageOf(report.error, { withDetails: false });
  const worded = report.context ? `${report.context} — ${message}` : message;
  const detail = errorReport(worded, page.path, new Date()).slice(0, 500);
  // Also to Sentry (production only). A crash is sent by the error boundary itself, for guests too;
  // a dropped connection is the person's network, not a fault to fix.
  const reason = report.reason ?? failureReason(report.error);
  if (report.kind !== "crash" && reason !== "offline-after-send") {
    trackFailure({ kind: report.kind, what: WHAT_PATTERN.test(what) ? what : page.what, surface, reason, path: page.path, message: worded });
  }
  return Promise.resolve()
    .then(() =>
      supabase.rpc("log_app_failure", {
        p_surface: surface,
        p_kind: report.kind,
        p_what: WHAT_PATTERN.test(what) ? what : page.what,
        p_path: page.path,
        p_reason: reason,
        p_detail: detail,
      }),
    )
    .then(({ data, error }) => (error ? null : ((data as string | null) ?? null)))
    .catch(() => null);
}

/** Records a failure whose recovery message is on screen. Fire and forget: never throws. */
export function reportFailure(report: FailureReport): void {
  try {
    if (!signedIn) return;
    const pathname = window.location.pathname;
    const surface = failureSurface(pathname);
    if (!surface) return;
    const route = pathname + window.location.search;
    const open = report.episode ? episodes.get(report.episode) : undefined;
    if (open?.route === route) return;
    if (open && report.episode) endEpisode(report.episode);
    const page = failurePage(pathname);
    const reason = report.reason ?? failureReason(report.error);
    const episode: Episode = { route, id: null, waiting: null };
    if (report.episode) episodes.set(report.episode, episode);
    if (!isOffline()) {
      episode.id = send({ ...report, reason }, surface, page);
      return;
    }
    // Offline: sent when the connection is back, if the episode is still open by then and the
    // person is still on that page (its message still on screen).
    const onOnline = () => {
      window.removeEventListener("online", onOnline);
      episode.waiting = null;
      if (report.episode && episodes.get(report.episode) !== episode) return;
      if (window.location.pathname + window.location.search !== route) return void (report.episode && endEpisode(report.episode));
      if (signedIn) episode.id = send({ ...report, reason }, surface, page);
    };
    episode.waiting = () => window.removeEventListener("online", onOnline);
    window.addEventListener("online", onOnline);
  } catch {
    // never in the way
  }
}

/** Closes an episode without marking it (its message went away for another reason). */
export function endEpisode(episode: string): void {
  const open = episodes.get(episode);
  if (!open) return;
  episodes.delete(episode);
  open.waiting?.();
}

/** The same thing worked: marks the episode's row recovered, once. A no-op when none is open. */
export function reportRecovered(episode: string): void {
  try {
    const open = episodes.get(episode);
    if (!open) return;
    endEpisode(episode);
    // Never sent (it failed offline and recovered first): there is no row, and none is written.
    open.id
      ?.then((id) => (id ? supabase.rpc("mark_app_failure_recovered", { p_id: id }) : null))
      .then(undefined, () => {});
  } catch {
    // never in the way
  }
}

/** Load boxes on screen per page (pathname + search): a page with three failed sections is one episode. */
const loadHolds = new Map<string, number>();

/**
 * A load-failure box went on screen (`RecoveryBox`): joins its page's open load episode or starts
 * one. Returns the release for when the box leaves. The episode is marked recovered when the last
 * box of the page leaves while the person is still on that page and online - the data arrived
 * (Try again, the reconnect refresh, a focus refetch); leaving the page closes it unmarked. The
 * release waits a tick, so a box that re-mounts at once (React's development double mount) keeps its episode.
 */
export function holdLoadFailure(error: unknown): () => void {
  try {
    const route = window.location.pathname + window.location.search;
    const episode = `load:${route}`;
    const held = loadHolds.get(episode) ?? 0;
    loadHolds.set(episode, held + 1);
    if (!held) reportFailure({ kind: "load", error, episode });
    return () => {
      setTimeout(() => {
        const left = (loadHolds.get(episode) ?? 1) - 1;
        if (left > 0) return void loadHolds.set(episode, left);
        loadHolds.delete(episode);
        if (window.location.pathname + window.location.search === route && !isOffline()) reportRecovered(episode);
        else endEpisode(episode);
      }, 0);
    };
  } catch {
    return () => {};
  }
}

/**
 * An action's service saw it fail (`what` + `target`, e.g. the session and date - the target is
 * never sent). Our own refusals (`isOwnRefusal()`: a rule, a refusal our database raised, an
 * offline refusal, a form error) are the app working and are not reported. The next try of the
 * same action and target that ends done calls `reportActionDone()`.
 */
export function reportActionFailure(what: FailureAction, target: string, error: unknown, reason?: FailureReason): void {
  if (isOwnRefusal(error)) return;
  reportFailure({ kind: "action", what, error, reason, episode: `${what}:${target}` });
}

/** The action went through (or Try again found it done): marks its open episode recovered. */
export function reportActionDone(what: FailureAction, target: string): void {
  reportRecovered(`${what}:${target}`);
}
