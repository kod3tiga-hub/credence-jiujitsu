import { canAccessAdminPath } from "@/lib/adminAccess";
import { todayJakartaYmd } from "@/lib/format";
import type { AskChoice } from "@/components/admin/ask/askDates";
import { askMemberQuestion, matchAskMember, type AskMember, type AskMemberReply } from "@/components/admin/ask/askMembers";
import { askWhyQuestion, isSessionWhyKind, readWhyCheck, readWhyFollowUp, type AskScheduleRows, type AskWhyReply, type WhyCarry } from "@/components/admin/ask/askWhyCheck";
import { askFollowUps, intentLabel, isSlotFollowUp, pronounReading, readAskQuestion, type AskCarry, type AskFollowUp, type AskIntent, type AskReading } from "@/components/admin/ask/askReading";
import type { StatusTone } from "@/lib/statusTone";
import { askReportQuestion, readReportDownload, type AskReportReply } from "@/components/admin/ask/askReportDownload";
import { askMemberDayQuestion, readMemberDay, type AskMemberDayReply } from "@/components/admin/ask/askMemberDay";
import { reportPeriodUrl } from "@/hooks/useReportDateRange";
import { REPORT_TAB_LIST, reportTabHref } from "@/lib/reportTabs";
import { PAYMENT_SOURCE_LABELS } from "@/components/admin/reports/revenue/revenueReportSelectors";
import { MEASURES, REPORTS_PATH, measureCountQuery, type CountQuery, type MeasureUnit } from "@/components/admin/measures/measures";

export type { CountQuery };

/**
 * Ask's **Quick answers**: a question written in advance that answers with one exact number and
 * opens the part of the page where the records behind it are listed, with the page's filter applied.
 * Every Quick answer is a **measure** (measures/measures.ts) counted by **the page's own rule**, so
 * the number in Ask, on a dashboard card and on the page never disagree.
 */
export interface QuickAnswer {
  key: AskIntent;
  /** The reading line: what Ask understood the question to be, with its dates. */
  label: string;
  /** What Ask did with words it does not use. */
  notes: string[];
  /** The page it opens, for the button and the access check. */
  pagePath: string;
  pageTitle: string;
  /** `pagePath` with the page's filter, so the page opens on exactly the counted records. */
  url: string;
  /** The `data-help` part that flashes once the page opens. */
  part: string;
  /**
   * The number, counted by the page's rule, as React Query options: the cache key the page's
   * writes refresh (e.g. `PAYMENT_VIEW_KEYS`), or the page's own query with `select` counting
   * from it, and the page's own refresh options.
   */
  countQuery: CountQuery;
  /** The number's colour, as on the page's stat (src/lib/statusTone.ts: who acts next). */
  tone: StatusTone;
  /** How the number is written: a count, rupiah, a rate or an age (`formatMeasure`). */
  format: MeasureUnit;
  /** A chart or a comparison was asked for: the Reports tab on the same period, beside the page. */
  reports?: { url: string; title: string };
}

/** A question Ask read but cannot count yet: it asks back (`choice`), or says why (`notes`). */
export interface HeldReading {
  /** The intent read; null when Ask asks who a pronoun stands for. */
  key: AskIntent | null;
  label: string;
  notes: string[];
  choice: AskChoice | null;
}

/** Today in Jakarta and, for Sessions running, the minute of the day it is counted at. */
interface AskClock {
  today: string;
  /** Minutes since midnight in Jakarta; null = the moment the count is read. */
  now: number | null;
}

/**
 * Ask's reply to a question, among the pages the viewer may open - a moderator without the page
 * never gets its Quick answer. A question read but not countable yet (a period to choose, a date
 * that does not exist) comes back `held`, with the question to ask back.
 *
 * @param ctx.today Jakarta's date (`todayJakartaYmd`) unless the caller pins it.
 * @param ctx.choices The admin's answers to Ask's questions so far.
 * @param ctx.members The member directory (askMemberDirectory.ts), null while it loads; only a viewer who
 *   may open Members gets member and Why check replies.
 * @param ctx.schedule The timetable for a Why check (askWhyCheckData.ts), null while it loads.
 * @param ctx.whyCarry The last Why check, so "kalau jumat?" asks it again for Friday.
 * @param ctx.staffAndCoaches Accounts the not-in-Members-List check may name, null while they load.
 */
export function askReplyFor(
  typed: string,
  viewer: { isModerator: boolean; permissions?: string[] | null },
  ctx: {
    today?: string;
    now?: number;
    choices?: Record<string, string>;
    carry?: AskCarry | null;
    members?: AskMember[] | null;
    schedule?: AskScheduleRows | null;
    staffAndCoaches?: AskMember[] | null;
    whyCarry?: WhyCarry | null;
  } = {},
): AskReply {
  const today = ctx.today ?? todayJakartaYmd();
  // "Download laporan kelas oktober": the Reports tab's own file, for viewers who may open Reports.
  if (canAccessAdminPath(REPORTS_PATH, viewer) && askReportQuestion(typed)) {
    return { ...NO_REPLY, report: readReportDownload(typed, { today, choices: ctx.choices }) };
  }
  const reading = readAskQuestion(typed, { today, choices: ctx.choices, carry: ctx.carry });
  // A pronoun is asked back whatever the question was, and carries nothing on.
  if (reading.pronoun) return askedForName(reading);

  const mayOpenMembers = canAccessAdminPath("/admin/members", viewer);
  // "Aktivitas budi kemarin": one member's day, for admins only (the database refuses a moderator).
  const dayAsked = !viewer.isModerator && mayOpenMembers ? askMemberDayQuestion(typed, today) : null;
  if (dayAsked?.pronoun) return askedForName(pronounReading(dayAsked.pronoun));
  if (dayAsked) {
    if (!ctx.members) return { ...NO_REPLY, memberPending: true };
    return { ...NO_REPLY, day: readMemberDay(typed, dayAsked, { today, choices: ctx.choices, members: ctx.members }) };
  }
  const whyAsked = mayOpenMembers ? askWhyQuestion(typed, today) : null;
  if (whyAsked?.pronoun) return askedForName(pronounReading(whyAsked.pronoun));
  const whyFollowUp = mayOpenMembers && !whyAsked && ctx.whyCarry && isSlotFollowUp(typed, today) ? ctx.whyCarry : null;
  if (whyAsked || whyFollowUp) {
    // Not answered without what the check reads (the names; the timetable for a session; staff and
    // coaches for Members List), and not unanswered either.
    const kind = whyAsked?.kind ?? whyFollowUp.kind;
    const waiting =
      !ctx.members || (isSessionWhyKind(kind) ? !ctx.schedule : kind === "members_list" && !ctx.staffAndCoaches);
    if (waiting) return { ...NO_REPLY, memberPending: true };
    const why = { today, choices: ctx.choices, members: ctx.members, schedule: ctx.schedule ?? null, staffAndCoaches: ctx.staffAndCoaches };
    const reply = whyAsked ? readWhyCheck(typed, whyAsked, why) : readWhyFollowUp(typed, whyFollowUp, why);
    return { ...NO_REPLY, why: reply, whyCarry: reply.carry ?? null };
  }

  const aboutMember = mayOpenMembers ? askMemberQuestion(typed, today) : null;
  if (aboutMember?.pronoun) return askedForName(pronounReading(aboutMember.pronoun));
  // The directory is still loading: the question may name a member, so it is not answered without one.
  const memberPending = !!aboutMember && !ctx.members;
  const member = aboutMember && ctx.members ? matchAskMember(aboutMember, ctx.members, today) : null;
  if (member) return { ...NO_REPLY, member };

  const reply = quickReply(reading, viewer, today, ctx.now);
  return { ...reply, memberPending };
}

/** The Quick answer a reading asks for, or the question Ask asks back; `none` when the viewer may not open its page. */
function quickReply(
  reading: AskReading,
  viewer: { isModerator: boolean; permissions?: string[] | null },
  today: string,
  now: number | undefined,
): AskReply {
  if (!reading.intent) return NO_REPLY;
  if (!canAccessAdminPath(MEASURES[reading.intent].pagePath, viewer)) return NO_REPLY;
  const carry = reading.carry ?? null;
  if (reading.held) {
    return { ...NO_REPLY, held: { key: reading.intent, label: reading.label, notes: reading.notes, choice: reading.choice }, carry };
  }
  const withReports = reading.wantsReports && canAccessAdminPath(REPORTS_PATH, viewer);
  return {
    ...NO_REPLY,
    answers: [answerFor(reading.intent, reading, { today, now: now ?? null }, withReports)],
    carry,
    followUps: askFollowUps(reading, today),
  };
}

const NO_REPLY: AskReply = { answers: [], held: null, carry: null, followUps: [], member: null, memberPending: false, why: null, whyCarry: null, report: null, day: null };

/** Ask asks who a pronoun stands for: no intent, nothing carried on. */
const askedForName = (reading: AskReading): AskReply => ({
  ...NO_REPLY,
  held: { key: null, label: reading.label, notes: reading.notes, choice: null },
});

/** Ask's reply to one message: its Quick answers, or the question it asks back, and what a follow-up may carry. */
export interface AskReply {
  answers: QuickAnswer[];
  held: HeldReading | null;
  /** Passed back with the next message, so "kalau minggu depan?" asks this question again. */
  carry: AskCarry | null;
  /** Buttons under the answer: the same question for the period before and after. */
  followUps: AskFollowUp[];
  /** A question about one member: the way to their card, or the members it may be. */
  member: AskMemberReply | null;
  /**
   * The question may name a member and the member directory (or, for a Why check, the timetable) is
   * still loading: not answered yet, not unanswered.
   */
  memberPending: boolean;
  /** A Why check: the member and session to check, or which of them Ask asks for first. */
  why: AskWhyReply | null;
  /** Passed back with the next message, so "kalau jumat?" asks this Why check again. */
  whyCarry: WhyCarry | null;
  /** A report download: the tab and period whose file the card gives, or what Ask asks first. */
  report: AskReportReply | null;
  /** One member's day: the member and day to read, or what Ask asks first. */
  day: AskMemberDayReply | null;
}

/**
 * A Quick answer built for a reading: its reading line, notes, page, filtered URL and count.
 * `withReports`: a chart or a comparison was asked for and the viewer may open Reports, so the
 * entry's Reports tab on the same period sits beside the number.
 */
function answerFor(key: AskIntent, reading: AskReading, clock: AskClock, withReports = false): QuickAnswer {
  const measure = MEASURES[key];
  const { pagePath, pageTitle, part, tone, unit, reportsTab } = measure;
  const ctx = { period: reading.period, filter: { source: reading.source }, ...clock };
  const answer: QuickAnswer = {
    key,
    label: reading.line,
    notes: reading.notes,
    pagePath,
    pageTitle,
    part,
    tone,
    format: unit,
    url: measure.url(ctx),
    countQuery: measureCountQuery(measure, ctx),
  };
  if (!withReports || !reportsTab || !reading.period) return answer;
  const tab = `Reports → ${REPORT_TAB_LIST.find((t) => t.value === reportsTab)?.label ?? reportsTab}`;
  // The Revenue tab opens on every source: a merch or membership total is picked there by hand.
  const source = reading.source ? ` (set Source to ${PAYMENT_SOURCE_LABELS[reading.source]} there)` : "";
  return {
    ...answer,
    notes: [...answer.notes, `Charts and comparisons are in ${tab}${source}.`],
    reports: { url: reportPeriodUrl(reportTabHref(reportsTab), reading.period), title: tab },
  };
}

/**
 * **Waiting on the academy**: the Quick answers where the academy acts next (amber: a proof to
 * check, a request to review, a guardian to verify, a merch order to handle), shown with live counts
 * while the Ask box is empty. Member-side counts (unpaid invoices, unfinished sign-ups) are not here.
 * Only the pages the viewer may open.
 */
const WAITING_ON_ACADEMY: AskIntent[] = ["payments_waiting", "package_requests", "guardian_links", "merch_orders"];

export function waitingOnAcademy(viewer: { isModerator: boolean; permissions?: string[] | null }, ctx: { today?: string } = {}): QuickAnswer[] {
  const clock = { today: ctx.today ?? todayJakartaYmd(), now: null };
  return WAITING_ON_ACADEMY.filter((key) => canAccessAdminPath(MEASURES[key].pagePath, viewer)).map((key) => {
    // These four have no period, so the reading is just the intent's label.
    const label = intentLabel(key);
    return answerFor(key, { intent: key, label, line: label, period: null, held: false, choice: null, notes: [] }, clock);
  });
}

/** The Quick answers a question asks for. Listed above the Guides in the Ask box. */
export function quickAnswersFor(
  typed: string,
  viewer: { isModerator: boolean; permissions?: string[] | null },
  ctx: { today?: string; now?: number; choices?: Record<string, string> } = {},
): QuickAnswer[] {
  return askReplyFor(typed, viewer, ctx).answers;
}
