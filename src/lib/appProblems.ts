/**
 * The admin card **App problems this week** and its full list on System Logs: what the failure log (`app_failures`, written
 * by `src/lib/failureLog.ts`) says, in plain words. Admins only - the table's SELECT
 * policy is `is_admin_account`, and a moderator sees neither the card nor the tab.
 */
import { presetRange } from "@/lib/reportPeriod";
import { ymdInJakarta } from "@/lib/format";
import { addDaysYmd } from "@/lib/portalFormat";
import type { StatusTone } from "@/lib/statusTone";
import { FAILURE_ACTIONS, type FailureAction, type FailureKind, type FailurePage } from "@/lib/failureLog";

/** The columns the card reads. */
export interface AppProblemRow {
  id: string;
  occurred_at: string;
  user_id: string;
  kind: string;
  what: string;
  recovered_at: string | null;
}

/** What the card says when the week has none (never an empty chart). */
export const APP_PROBLEMS_EMPTY_LINE = "No problems recorded this week.";

/** How many of the most frequent problems the card lists. */
const TOP_PROBLEMS = 5;

/** The full list keeps what the log keeps (the purge). */
export const APP_PROBLEMS_LIST_DAYS = 30;

interface YmdRange {
  from: string;
  to: string;
}

/**
 * This week and last week, Monday to Sunday in Jakarta (the Reports' week), and `since` - the
 * moment last week began, from which the card reads.
 */
export function problemWeeks(today: string): { thisWeek: YmdRange; lastWeek: YmdRange; since: string } {
  const monday = presetRange("week", today).from as string;
  const lastWeek = presetRange("last_week", today) as YmdRange;
  return {
    thisWeek: { from: monday, to: addDaysYmd(monday, 6) },
    lastWeek,
    since: new Date(`${lastWeek.from}T00:00:00+07:00`).toISOString(),
  };
}

export interface AppProblemCount {
  count: number;
  /** How many of them people got past (`recovered_at` set). */
  recovered: number;
}

export interface TopAppProblem {
  kind: string;
  what: string;
  label: string;
  count: number;
  /** How many different accounts ran into it. */
  accounts: number;
}

export interface AppProblemsSummary {
  thisWeek: AppProblemCount;
  lastWeek: AppProblemCount;
  top: TopAppProblem[];
}

const inRange = (ymd: string, range: YmdRange) => ymd >= range.from && ymd <= range.to;

/**
 * The card's numbers: this week's and last week's problems, and this week's most frequent ones.
 * A problem is a key and its kind together - a page that did not load and a save on that page
 * that failed are two different problems.
 */
export function summarizeAppProblems(rows: readonly AppProblemRow[], today: string): AppProblemsSummary {
  const { thisWeek, lastWeek } = problemWeeks(today);
  const summary: AppProblemsSummary = { thisWeek: { count: 0, recovered: 0 }, lastWeek: { count: 0, recovered: 0 }, top: [] };
  const groups = new Map<string, { kind: string; what: string; count: number; accounts: Set<string> }>();
  for (const row of rows) {
    const day = ymdInJakarta(row.occurred_at);
    const week = inRange(day, thisWeek) ? summary.thisWeek : inRange(day, lastWeek) ? summary.lastWeek : null;
    if (!week) continue;
    week.count += 1;
    if (row.recovered_at) week.recovered += 1;
    if (week !== summary.thisWeek) continue;
    const key = `${row.kind} ${row.what}`;
    const group = groups.get(key) ?? { kind: row.kind, what: row.what, count: 0, accounts: new Set<string>() };
    group.count += 1;
    group.accounts.add(row.user_id);
    groups.set(key, group);
  }
  summary.top = [...groups.values()]
    .sort((a, b) => b.count - a.count || b.accounts.size - a.accounts.size)
    .slice(0, TOP_PROBLEMS)
    .map(({ kind, what, count, accounts }) => ({ kind, what, label: appProblemLabel(what, kind), count, accounts: accounts.size }));
  return summary;
}

/** Each signed-in page by its failure key (`FAILURE_PAGES`), as the people using it would name it. */
const PAGE_NAMES: Record<FailurePage, string> = {
  // Member portal
  "portal.home": "Member home",
  "portal.my-schedule": "My Schedule",
  "portal.booking": "A booking's page",
  "portal.notifications": "Notifications",
  "portal.book-class": "Book a Class",
  "portal.book-class.info": "Booking info",
  "portal.membership": "Membership",
  "portal.membership.plans": "Packages",
  "portal.membership.plan": "A package's page",
  "portal.membership.invoices": "Invoices",
  "portal.membership.invoice": "An invoice",
  "portal.membership.upload": "Upload payment proof",
  "portal.membership.payments": "Payment history",
  "portal.membership.how-to": "How to pay",
  "portal.waiver": "Waiver",
  "portal.complete": "Finish your profile",
  "portal.family": "Family",
  "portal.public-profile": "A member's profile",
  "portal.friends": "Training partners",
  "portal.orders": "My orders",
  "portal.order": "An order",
  "portal.shop": "Shop",
  "portal.cart": "Cart",
  "portal.shop.product": "A shop product",
  "portal.progress": "Progress",
  "portal.training-history": "Training history",
  "portal.achievements": "Achievements",
  "portal.news": "News & Events",
  "portal.news.item": "A news or event page",
  "portal.news.competition": "A competition page",
  "portal.profile": "Profile",
  "portal.profile.personal": "Personal details",
  "portal.profile.edit": "Edit profile",
  "portal.settings": "Settings",
  "portal.profile.story": "My story",
  "portal.settings.language": "Language",
  "portal.settings.notifications": "Notification settings",
  "portal.settings.privacy": "Privacy settings",
  "portal.legal": "Legal",
  "portal.legal.document": "A legal document",
  // Coach portal
  "coach.home": "Coach home",
  "coach.profile": "Coach profile",
  "coach.profile.personal": "Coach personal details",
  "coach.schedule": "Coach schedule",
  "coach.history": "Coach history",
  "coach.class": "Coach class page",
  // Sign-up
  register: "Sign-up",
  "register.step": "A sign-up step",
  // Admin panel
  "admin.dashboard": "Dashboard",
  "admin.content.homepage": "Homepage editor",
  "admin.content.pages": "Pages editor",
  "admin.content.testimonials": "Testimonials",
  "admin.content.gallery": "Gallery",
  "admin.content.faqs": "FAQs",
  "admin.content.partnership": "Partnership",
  "admin.news": "News & Events",
  "admin.announcements": "Announcements (now News & Events)",
  "admin.classes.list": "Classes",
  "admin.classes.schedule": "Schedule Manager",
  "admin.classes.locations": "Locations",
  "admin.coaches": "Coaches",
  "admin.coaches.detail": "A coach's page",
  "admin.coaches.training": "Coach training",
  "admin.members": "Members list",
  "admin.members.family": "Family",
  "admin.members.detail": "Member detail",
  "admin.members.attendance": "Member attendance",
  "admin.members.notifications": "Send Notification",
  "admin.memberships.plans": "Membership plans",
  "admin.memberships.invoices": "Invoices",
  "admin.memberships.payments": "Payments",
  "admin.bookings": "Bookings",
  "admin.settings": "Settings",
  "admin.settings.site": "Site Settings",
  "admin.settings.email-templates": "Email Templates",
  "admin.settings.backup": "Backup & Restore",
  "admin.settings.logs": "Activity Log",
  "admin.settings.password": "Change Password",
  "admin.help": "Help",
  "admin.reports": "Reports",
  "admin.reports.members": "Members report",
  "admin.reports.revenue": "Revenue report",
  "admin.reports.classes": "Classes report",
  "admin.reports.class-sessions": "Per Session Report",
  "admin.reports.coach-performance": "Coach performance report",
  "admin.reports.coach-attendance": "Coach attendance report",
  "admin.reports.payment-ledger": "Payment ledger",
  "admin.reports.member-attendance": "Member attendance report",
  "admin.reports.recent-new": "Recent new members",
  "admin.reports.expiring-soon": "Expiring soon",
  "admin.reports.recently-inactive": "Recently inactive",
  "admin.registrations": "Registrations",
  "admin.merch.products": "Merch products",
  "admin.merch.orders": "Merch orders",
  "admin.notifications": "Notifications",
  "admin.access": "Access management",
  "admin.access.detail": "A sub-admin's access",
};

/** Each action that reports itself (`FAILURE_ACTIONS`), as a sentence ending "failed". */
const ACTION_LABELS: Record<FailureAction, string> = {
  "portal.book": "Booking a class failed",
  "portal.cancel-booking": "Cancelling a booking failed",
  "portal.payment-proof": "Sending a payment proof failed",
  "admin.payments.record": "Record payment failed",
  "admin.payments.verify": "Verify payment failed",
  "admin.payments.deny": "Decline payment failed",
  "coach.check-in": "Coach check-in failed",
  "coach.check-out": "Coach check-out failed",
  "session-photos.upload": "Uploading session photos failed",
  "admin.book-members": "Book Members failed",
  "portal.competition-claim": "Saying I'm competing failed",
  "portal.competition-add": "Adding a competition failed",
  "portal.competition-result": "Sending a competition result failed",
  "portal.competition-withdraw": "Withdrawing a competition entry failed",
};

const isAction = (what: string): what is FailureAction => (FAILURE_ACTIONS as readonly string[]).includes(what);

/**
 * A failure-log key in plain words: "My Schedule didn't load", "Verify payment failed". A page
 * with no key yet (`unknown.<path>`) is named by its path; a key this list does not know (added to
 * the log later) is shown as it is, so it still counts.
 */
export function appProblemLabel(what: string, kind: FailureKind | string): string {
  if (isAction(what)) return ACTION_LABELS[what];
  const page = what.startsWith("unknown.")
    ? `The page /${what.slice("unknown.".length)}`
    : (PAGE_NAMES[what as FailurePage] ?? what);
  if (kind === "action") return `An action on ${page} failed`;
  if (kind === "crash") return `${page} stopped with an error`;
  return `${page} didn't load`;
}

/** The list's Recovered column: done once the person got past it (`statusTone.ts`). */
export function problemRecoveryMeta(recoveredAt: string | null): { label: string; tone: StatusTone } {
  return recoveredAt ? { label: "Recovered", tone: "success" } : { label: "Not recovered", tone: "error" };
}

/** The roles the log records (`app_failures.role`), as the list names a staff account. */
const STAFF_ROLE_LABELS: Record<string, string> = { admin: "Admin", moderator: "Moderator" };

/** A staff account's role in words ("Admin", "Moderator"); null for a member or a coach. */
export function staffRoleLabel(role: string): string | null {
  return STAFF_ROLE_LABELS[role] ?? null;
}

/**
 * What the list's *Copy details* puts on the clipboard for the developer: the developer text the
 * log kept (message, page, time, browser) and what the row says around it. Never on screen.
 */
export function appProblemReport(row: {
  occurred_at: string;
  user_id: string;
  role: string;
  surface: string;
  kind: string;
  what: string;
  reason: string;
  detail: string | null;
  recovered_at: string | null;
}): string {
  return [
    row.detail || "Error: (no detail recorded)",
    `Logged: ${row.occurred_at}`,
    `Account: ${row.user_id} (${row.role})`,
    `Problem: ${row.what} · ${row.kind} · ${row.surface} · ${row.reason}`,
    `Recovered: ${row.recovered_at ?? "no"}`,
  ].join("\n");
}
