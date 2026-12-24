/**
 * The **Why checks** for "can't book" and "can't check in": "kenapa budi tidak bisa booking kids bjj kamis" runs the database's own
 * booking rules for that member and that session (`admin_why_cant_book`, migration
 * *_why_check_cant_book); "kenapa budi tidak bisa check in" its check-in rules (`admin_why_cant_check_in`,
 * *_why_check_cant_check_in). Either lists what fails first, each with a button to the part that
 * fixes it, then folds what passes.
 *
 * This file reads the question and words the result; it decides no rule. The member comes from the
 * member directory (askMembers.ts), the session from the timetable (askWhyCheckData.ts), the date from
 * askDates.ts (a booking looks ahead, a check-in back: a day with no year is the next one or the last
 * one). What is missing or fits several is asked with buttons, never guessed. A child member
 * is checked too: the guardian link, and for a booking the child's own package and their age
 * against the class (`admin_why_cant_book_child`).
 */
import { askTokens, periodLine, scanAskDates, type AskChoice, type AskTense, type AskTime } from "@/components/admin/ask/askDates";
import { NOT_A_NAME, askMemberDetails, membersNamed, type AskMember } from "@/components/admin/ask/askMembers";
import { PERSON_PRONOUNS } from "@/components/admin/ask/askReading";
import { canAccessAdminPath } from "@/lib/adminAccess";
import { STAFF_ALERT_KEYS, TEMPLATE_FIELDS, toFriendlyTemplate } from "@/lib/automationTemplates";
import { addDays, formatYmd, parseYmd } from "@/lib/format";
import type { NotificationCategory } from "@/services/portal/portalPrefs";

// The question

/** "Can't" in either language; `bisa` alone ("bisa booking?") asks how, not why. */
const CANT_ONE = /^(gabisa|gbs|gakbisa|can't|cant|cannot|unable|gagal|failed|fails|ditolak|refused|rejected)$/;
const NOT = /^(tidak|tdk|gak|ga|gk|nggak|ngga|enggak|belum|blm|not|isn't|isnt|doesn't|doesnt|don't|dont|didn't|didnt|aren't|wasn't|never)$/;
const CAN = /^(bisa|bs|can|able)$/;
const BOOK = /^(booking\w*|book|books|booked|dibooking|reservasi)$/;
/** "check in", "check-in", "checked in" and "cek in" all reach here as `checkin` (askTokens). */
const CHECK_IN = /^(checkin|absen|presensi)$/;
const HOW_TO = /^(cara|caranya|gimana|gmn|bagaimana|how)$/;
/** Members List: a list word beside a member word ("members list", "daftar member", "member list"). */
const LIST = /^(list|daftar|roster|memberlist|memberslist)$/;
const MEMBER_WORD = /^(member|members|anggota|murid|siswa)$/;
/** Not there: a "not" with one of these ("tidak ada", "isn't in", "not showing"), or a missing word alone. */
const THERE = /^(ada|muncul|kelihatan|keliatan|terlihat|tampil|masuk|nongol|listed|showing|shown|appear\w*|there|in|found)$/;
const MISSING = /^(hilang|ilang|missing|gaada|gada|vanished|gone)$/;
const NOTIFY = /^(notif\w*|pemberitahuan|push)$/;
/** Not receiving: a "not" with one of these ("tidak dapat", "doesn't get"), so "notifikasi belum dibaca" is not one. */
const RECEIVE = /^(dapat|dapet|terima|menerima|nerima|diterima|receiv\w*|get|gets|getting|got|arriv\w*|nyampe)$/;
/** Words of the question itself: never a name or a class. */
const QUESTION_WORDS = new Set(["kenapa", "mengapa", "knp", "napa", "why", "kok", "kelas", "class", "sesi", "session", "pukul", "at", "on", "from", "dari"]);
const TRIGGER_WORDS = [BOOK, CHECK_IN, CANT_ONE, CAN, NOT, LIST, MEMBER_WORD, THERE, MISSING, NOTIFY, RECEIVE];

/**
 * Which Why check: a booking or a check-in (one session), or a person's place in Members List or the
 * notifications they get (the person alone).
 */
export type WhyKind = "book" | "check_in" | "members_list" | "notifications";

/** The kinds about one session: a day and a class are read, and a follow-up may change them. */
const SESSION_KINDS: ReadonlySet<WhyKind> = new Set(["book", "check_in"]);

/**
 * Per kind: the reading line's start, an example question; for a session kind, which way a day without
 * a year looks and the days read when none is typed.
 */
const KINDS: Record<WhyKind, { label: string; example: string; tense?: AskTense; days?: number }> = {
  book: { label: "Can’t book", tense: "future", days: 7, example: "kenapa budi tidak bisa booking …" },
  check_in: { label: "Can’t check in", tense: "past", days: 1, example: "kenapa budi tidak bisa check in …" },
  members_list: { label: "Not in Members List", example: "kenapa budi tidak ada di members list" },
  notifications: { label: "No notifications", example: "kenapa budi tidak dapat notifikasi" },
};

/** A Why question: its kind, the words left to read as a name and a class, or a pronoun Ask will not guess. */
export interface AskWhyQuestion {
  kind: WhyKind;
  terms: string[];
  pronoun?: string;
}

/** Which Why check a question asks for, or null. A notification or Members List word wins over a booking one. */
function whyKindOf(words: string[]): WhyKind | null {
  const has = (re: RegExp) => words.some((w) => re.test(w));
  const not = has(NOT);
  const cant = words.some((w, i) => CANT_ONE.test(w) || (NOT.test(w) && CAN.test(words[i + 1] ?? "")));
  if (has(NOTIFY) && (cant || has(MISSING) || (not && (has(RECEIVE) || has(THERE))))) return "notifications";
  if (has(LIST) && has(MEMBER_WORD) && (has(MISSING) || (not && has(THERE)))) return "members_list";
  if (!cant) return null;
  // "Tidak bisa check in booking-nya" is about the check-in: the booking is already made.
  return has(CHECK_IN) ? "check_in" : has(BOOK) ? "book" : null;
}

/** Reads a Why question (can't book, can't check in, not in Members List, no notifications); null when it is none. */
export function askWhyQuestion(text: string, today: string): AskWhyQuestion | null {
  const words = scanAskDates(text, { today }).rest;
  const kind = whyKindOf(words);
  if (!kind || words.some((w) => HOW_TO.test(w))) return null;
  const pronoun = words.find((w) => PERSON_PRONOUNS.has(w));
  if (pronoun) return { kind, terms: [], pronoun };
  const terms = words.filter(
    (w) => /^\p{L}[\p{L}']*$/u.test(w) && !TRIGGER_WORDS.some((re) => re.test(w)) && !NOT_A_NAME.has(w) && !QUESTION_WORDS.has(w),
  );
  return { kind, terms };
}

// The timetable

/** The timetable as askWhyCheckData.ts reads it: the weekly and one-time slots, and the dates' overrides. */
export interface AskScheduleRows {
  slots: {
    id: string;
    class_id: string | null;
    day_of_week: number;
    specific_date: string | null;
    start_time: string;
    end_time: string;
    class: { name: string | null } | null;
  }[];
  overrides: {
    schedule_id: string | null;
    override_date: string;
    override_type: string | null;
    is_cancelled: boolean | null;
    start_time: string | null;
    end_time: string | null;
  }[];
}

/** One session on one date: what a member books and checks in to. */
interface AskSession {
  scheduleId: string;
  className: string;
  date: string;
  /** `HH:MM`, that date's time when an override moved it. */
  start: string;
  /** Cancelled for that date: still offered, so the check can say why. */
  cancelled: boolean;
}

const OPEN_SESSION = "Open session";
const nameOf = (s: AskScheduleRows["slots"][number]) => s.class?.name || OPEN_SESSION;

function sessionsOn(rows: AskScheduleRows, date: string): AskSession[] {
  const dow = parseYmd(date).getDay();
  return rows.slots
    .filter((s) => (s.specific_date ? s.specific_date === date : s.day_of_week === dow))
    .map((s) => {
      const own = rows.overrides.filter((o) => o.schedule_id === s.id && o.override_date === date);
      const cancelled = own.some((o) => o.override_type === "cancelled" || !!o.is_cancelled);
      const moved = own.find((o) => !cancelled && o.start_time);
      return { scheduleId: s.id, className: nameOf(s), date, start: (moved?.start_time ?? s.start_time).slice(0, 5), cancelled };
    })
    .sort((a, b) => a.start.localeCompare(b.start));
}

const spanLine = (from: string, to: string, today: string) => periodLine({ from, to, said: null, forceYear: false }, today);
/** `Kids BJJ · Thu 22 Oct 16:00`; `joint` sits between the class and the day. */
const sessionLine = (s: AskSession, today: string, joint = " · ") =>
  `${s.className}${joint}${spanLine(s.date, s.date, today)} ${s.start}${s.cancelled ? " (cancelled that day)" : ""}`;

/** Does a session start at a typed time? "jam 7" fits 07:00 and 19:00; "18:00" never fits 18:30. */
function startsAt(s: AskSession, t: AskTime): boolean {
  const [h, m] = s.start.split(":").map(Number);
  if ("part" in t) return h >= t.fromHour && h < t.toHour;
  const hours = t.eitherHalf ? [t.hour, t.hour + 12] : [t.hour];
  return hours.includes(h) && t.minute === m;
}

// The reply

/** The check to run, and the member (and, for a booking or a check-in, the session) it runs for. */
export interface WhyCheckTarget {
  kind: WhyKind;
  /** The detail page's id (`AskMember.id`): the account's, or `members.id` for a child member. */
  memberId: string;
  /** A child member: a guardian books for them, and their fixes are on the Family card. */
  child: boolean;
  /** A booking's or a check-in's session. */
  scheduleId?: string;
  date?: string;
  /** Members List and notifications: the name, for the button that searches Members List for it. */
  memberName?: string;
}

/** Ask's reply to a Why question: the check to run, or what it asks first. */
export interface AskWhyReply {
  /** The reading line: `Can’t book · Budi Santoso · Kids BJJ, Thu 15 Oct 16:00`. */
  label: string;
  notes: string[];
  /** The member or the session to pick; the answer comes back in `choices`. */
  choice: AskChoice | null;
  check: WhyCheckTarget | null;
  /** With a booking or check-in check: what a follow-up with only a new day or time ("kalau jumat?") asks again with. */
  carry?: WhyCarry;
}

/** The last Why check's kind, member and words, for a follow-up that adds only a slot. */
export interface WhyCarry {
  kind: WhyKind;
  memberId: string;
  memberName: string;
  terms: string[];
}

/** Enough buttons to scan; a longer list needs another word. */
const MAX_CHOICES = 8;
/** A day typed as a long range ("bulan depan") is too many sessions to list. */
const MAX_DAYS = 31;

/** Is a Why check about one session (a booking, a check-in), so a day and a class are read? */
export const isSessionWhyKind = (kind: WhyKind) => SESSION_KINDS.has(kind);

/** What a Why check reads its question against. */
export interface WhyCheckContext {
  today: string;
  choices?: Record<string, string>;
  members: AskMember[];
  /** The timetable; a check about the person alone does not read it. */
  schedule: AskScheduleRows | null;
  /** Staff and coach accounts: only Members List's check names them (it is about them). */
  staffAndCoaches?: AskMember[] | null;
}

/**
 * Reads a Why question into the check to run. `choices.why_member` is the picked member's id,
 * `choices.why_session` the picked `scheduleId|date`; a date Ask asked about is in `choices` too.
 */
export function readWhyCheck(text: string, question: AskWhyQuestion, ctx: WhyCheckContext): AskWhyReply {
  const { today, choices = {} } = ctx;
  const schedule = ctx.schedule ?? { slots: [], overrides: [] };
  const { label: kindLabel, tense, days: daysUnsaid, example } = KINDS[question.kind];
  const held = (label: string, notes: string[], choice: AskChoice | null = null): AskWhyReply => ({ label, notes, choice, check: null });

  // The member: an account or a child member; for Members List, a staff or coach account too.
  const people = question.kind === "members_list" ? [...ctx.members, ...(ctx.staffAndCoaches ?? [])] : ctx.members;
  const classWords = new Set(schedule.slots.flatMap((s) => askTokens(nameOf(s))));
  const picked = choices.why_member ? people.find((m) => m.id === choices.why_member) : undefined;
  const named = picked ? [picked] : membersNamed(question.terms, people);
  if (!named.length) {
    const nameTerms = question.terms.filter((w) => !classWords.has(w));
    if (!nameTerms.length) return held(kindLabel, [`Type the member’s name: “${example}”.`]);
    const nobody =
      question.kind === "members_list"
        ? `No member, staff or coach account is named “${nameTerms.join(" ")}”: they may have no account yet. Add them on Members List.`
        : `No member is named “${nameTerms.join(" ")}”.`;
    return held(kindLabel, [nobody]);
  }
  if (named.length > 1) {
    const shown = named.slice(0, MAX_CHOICES);
    const more = named.length - shown.length;
    return held(kindLabel, more > 0 ? [`${more} more. Type more of the name to narrow the list.`] : [], {
      id: "why_member",
      question: "Which member do you mean?",
      options: shown.map((m) => ({ label: m.name, value: m.id, detail: askMemberDetails(m, today).join(" · ") })),
    });
  }
  const [member] = named;
  const label = `${kindLabel} · ${member.name}`;
  // Members List and notifications are about the person alone: no session is read.
  if (!isSessionWhyKind(question.kind)) {
    return { label, notes: [], choice: null, check: { kind: question.kind, memberId: member.id, child: member.child, memberName: member.name } };
  }

  // The day: a booking looks ahead, a check-in back. No day typed: the next 7 days, or today.
  const scan = scanAskDates(text, { today, choices });
  const read = scan.resolve(tense);
  if (read.pending || read.invalid) return held(label, read.notes, read.choice);
  const notes = [...read.notes];
  const from = read.period?.from ?? today;
  const to = read.period?.to ?? formatYmd(addDays(parseYmd(today), daysUnsaid - 1));
  const days: string[] = [];
  for (let d = from; d <= to && days.length < MAX_DAYS; d = formatYmd(addDays(parseYmd(d), 1))) days.push(d);
  let sessions = days.flatMap((d) => sessionsOn(schedule, d));

  // The class: the timetable's classes whose names hold the most of the question's words, so a class
  // named but not running that day finds no session rather than another class.
  const score = (className: string) => question.terms.filter((w) => askTokens(className).includes(w)).length;
  const names = [...new Set(schedule.slots.map(nameOf))];
  const best = Math.max(0, ...names.map(score));
  const classSaid = best > 0 ? names.filter((n) => score(n) === best) : [];
  if (best > 0) sessions = sessions.filter((s) => classSaid.includes(s.className));

  // The time: "jam 7" fits either half of the day; one session at either hour is taken.
  for (const t of scan.times) {
    sessions = sessions.filter((s) => startsAt(s, t));
    if (!("part" in t) && t.eitherHalf && sessions.length === 1) {
      notes.push(`“${t.hour}:${String(t.minute).padStart(2, "0")}” read as ${sessions[0].start}, the only session at either hour.`);
    }
  }

  const pickedSession = choices.why_session ? sessions.find((s) => `${s.scheduleId}|${s.date}` === choices.why_session) : undefined;
  if (pickedSession) sessions = [pickedSession];
  if (!sessions.length) {
    const what = classSaid.length === 1 ? `${classSaid[0]} session` : "session";
    return held(label, [...notes, `No ${what} on ${spanLine(from, to, today)}.`]);
  }
  if (sessions.length > 1) {
    const shown = sessions.slice(0, MAX_CHOICES);
    const more = sessions.length - shown.length;
    return held(label, more > 0 ? [...notes, `${more} more: add the class, the day or the time.`] : notes, {
      id: "why_session",
      question: "Which session?",
      options: shown.map((s) => ({ label: sessionLine(s, today), value: `${s.scheduleId}|${s.date}` })),
    });
  }
  const [session] = sessions;
  return {
    label: `${label} · ${sessionLine(session, today, ", ")}`,
    notes,
    choice: null,
    check: { kind: question.kind, memberId: member.id, child: member.child, scheduleId: session.scheduleId, date: session.date },
    carry: { kind: question.kind, memberId: member.id, memberName: member.name, terms: question.terms },
  };
}

/**
 * A follow-up of a Why check: "kalau jumat?" asks the last one again, the same member and
 * class, on the new day or time, and says what it carried over.
 */
export function readWhyFollowUp(text: string, carry: WhyCarry, ctx: WhyCheckContext): AskWhyReply {
  const reply = readWhyCheck(text, { kind: carry.kind, terms: carry.terms }, { ...ctx, choices: { ...ctx.choices, why_member: carry.memberId } });
  return { ...reply, notes: [`Carried over from your last question: ${KINDS[carry.kind].label} · ${carry.memberName}.`, ...reply.notes] };
}

// The result

/**
 * One row of a Why check: a rule, its place in the order it is read, and how it went. From the database
 * (`admin_why_cant_book`, `admin_why_cant_check_in`, `admin_why_no_notifications`), or for Members List
 * from `membersListRows()`, which reads the page's own rules.
 */
export interface WhyRuleRow {
  rule: string;
  rule_order: number;
  /** `skip`: not read (the session is gone, an earlier package rule already failed, or there is no booking to check in). */
  status: "pass" | "fail" | "skip";
  /** What the database tells the member when this rule refuses a booking or a check-in (a template's title for `template:` rows). */
  message: string;
  /**
   * A check-in's `booking_confirmed`: the booking's status. Notifications: `pref:` = 'default' (never
   * switched) or a child's guardians who switched it off; `template:` = its category.
   */
  detail?: string | null;
}

/** As in `WhyCheckTarget`: the account's id or a child member's `members.id`, and the session or the name. */
type FixContext = Omit<WhyCheckTarget, "kind">;

/** The part that fixes a failing rule: its page, filtered, and the `data-help` part that flashes. */
interface WhyFix {
  page: string;
  path: string;
  url: string;
  part: string;
}

/** Words that may depend on the row (a booking's status, a template's title) or on whom it is about (a child). */
type RuleText = string | ((row: WhyRuleRow, c: FixContext) => string);

interface WhyRuleWords {
  /** The rule's name, for a rule that was not read (`skip`). */
  name: string;
  passed: RuleText;
  failed: RuleText;
  /** False when the database's message is not one a member sees (an unfinished sign-up). */
  memberSees?: false;
  fix?: (c: FixContext, detail: string | null) => WhyFix | null;
}

/** A child member's guardian link, details and package are all on their Family card. */
const familyCard = ({ memberId }: FixContext): WhyFix => ({
  page: "Family",
  path: "/admin/members",
  url: `/admin/members/${memberId}?tab=family`,
  part: "member-detail-family",
});
/** A package is fixed on Memberships, and a child's on the Family card, where it is granted. */
const memberships = (c: FixContext): WhyFix =>
  c.child
    ? familyCard(c)
    : { page: "Memberships", path: "/admin/members", url: `/admin/members/${c.memberId}?tab=memberships`, part: "member-detail-memberships" };
/** What a member fills in themselves (ready to train): an adult's profile, a child's Family card. */
const profileOrFamily = (c: FixContext): WhyFix =>
  c.child
    ? familyCard(c)
    : { page: "Member Detail", path: "/admin/members", url: `/admin/members/${c.memberId}`, part: "member-detail-profile" };
const schedulePage = (): WhyFix => ({ page: "Schedule", path: "/admin/classes/schedule", url: "/admin/classes/schedule", part: "schedule-grid" });
/** An unfinished sign-up is listed under Registration incomplete; they finish it themselves. */
const registrationIncomplete = (): WhyFix => ({
  page: "Registration incomplete",
  path: "/admin/members",
  url: "/admin/members?registration=incomplete",
  part: "members-list",
});
/** The session on Bookings (By Class, that date): where staff book, undo an absence and check in. */
const bookingsSession = ({ scheduleId = "", date = "" }: FixContext): WhyFix => ({
  page: "Bookings",
  path: "/admin/bookings",
  url: `/admin/bookings?date=${date}&schedule_id=${scheduleId}`,
  part: "bookings-class-detail",
});

/**
 * Admin-facing words and the fix for each rule `admin_why_cant_book` returns, by its `rule`. Keep
 * these keys in step with the migration's. The words say what was checked; the rule itself is the database's.
 */
export const WHY_CANT_BOOK_RULES: Record<string, WhyRuleWords> = {
  guardian_verified: {
    name: "A verified guardian",
    passed: "A verified guardian can book for them",
    failed: "No guardian link of theirs is verified: no guardian can book for them until one is.",
    // The portal shows a guardian only the children of a verified link: there is no message.
    memberSees: false,
    fix: familyCard,
  },
  registration_finished: {
    name: "Registration finished",
    passed: "Their registration is finished",
    failed: "Their registration is not finished: the portal sends them back to sign-up, so they cannot book. They finish it themselves.",
    memberSees: false,
    fix: registrationIncomplete,
  },
  on_schedule: {
    name: "Session on the schedule",
    passed: "The session is on the schedule",
    failed: "The session is no longer on the schedule: it was deleted.",
    fix: schedulePage,
  },
  runs_on_date: {
    name: "Session runs that day",
    passed: "The session runs on that date",
    failed: "The session does not run on that date: it is switched off or cancelled for that day, or the date is not its day.",
    fix: schedulePage,
  },
  active_membership: {
    name: "A package they can use",
    passed: "They have a package they can use on that date",
    failed: "They have no package they can use on that date: none is active, it has ended or not started yet, or no sessions are left on it.",
    fix: memberships,
  },
  plan_audience: {
    name: "Package for this age group",
    passed: "Their package is for this class’s group (kids or adults)",
    failed: "Their package is for the other group: a kids package for an adults class, or the other way round.",
    fix: memberships,
  },
  class_access: {
    name: "Package covers this class",
    passed: "Their package covers this class",
    failed: "Their package does not list this class.",
    fix: memberships,
  },
  not_started: {
    name: "Session not started",
    passed: "The session has not started yet",
    failed: "The session has already started, or is in the past: a member can book only before it starts.",
  },
  capacity: {
    name: "A free spot",
    passed: "The session has a free spot",
    failed: "The session is full.",
    fix: () => ({ page: "Class List", path: "/admin/classes/list", url: "/admin/classes/list", part: "class-list-row-capacity" }),
  },
  visits_left: {
    name: "Visits left on the Visit Pass",
    passed: "Their Visit Pass has visits left, or they do not need one",
    failed: "Their Visit Pass has no visits left (a late cancel or a no-show uses a visit).",
    fix: memberships,
  },
  pass_ends: {
    name: "Visit Pass still valid on that date",
    passed: "Their Visit Pass is valid on that date, or they do not need one",
    failed: "Their Visit Pass ends before that date.",
    fix: memberships,
  },
  not_already_booked: {
    name: "Not booked already",
    passed: "They are not booked into this session already",
    failed: "They are already booked into this session.",
    fix: ({ date = "" }) => ({
      page: "Bookings",
      path: "/admin/bookings",
      url: `/admin/bookings?view=full_list&from=${date}&to=${date}&status=active_only`,
      part: "bookings-full-list",
    }),
  },
  cancel_limit: {
    name: "Fewer than 5 cancels",
    passed: "They have cancelled this session fewer than 5 times",
    failed:
      "They have cancelled this session 5 times, so they cannot book it again themselves. Staff can still book them in with Book Members.",
    fix: bookingsSession,
  },
  // The class's own age range and gender rule (Class Manager → Who can join), one rule for the member,
  // a guardian and staff, so the member is shown the database's own sentence ("Girls Class is for girls aged 6–15.").
  class_fit: {
    name: "Who can join the class",
    passed: "Their age and gender fit this class",
    failed: ({ message }) =>
      `${message} The class's age range and gender rule are set in Class Manager → Who can join; staff cannot book them into it either.`,
    fix: () => ({ page: "Class List", path: "/admin/classes/list", url: "/admin/classes/list", part: "class-list-row-edit" }),
  },
  // After the grace of attended classes (Site Settings, 3 by default) a member's new booking
  // needs their belt and experience. Staff bookings are not held to it.
  belt_needed: {
    name: "Belt and experience given",
    passed: "Their belt and experience are known, or they are still within the first classes",
    failed:
      "They attended their first classes and have not added their belt and experience, so they cannot book more themselves. They add it in the app; staff can still book them in with Book Members.",
    fix: profileOrFamily,
  },
};

/** The status words of a check-in's booking that is not confirmed. */
const BOOKING_NOT_CONFIRMED: Record<string, string> = {
  // Cancelled by the member, by staff, or with the session itself: rebooking needs the session to run.
  cancelled: "Their booking for this session is cancelled: it can be booked again only while the session still runs that day and has not started.",
  no_show: "They are marked absent for this session: undo it on Bookings, then check them in.",
  attended: "They are already checked in to this session.",
  checked_in: "They are already checked in to this session.",
};
const checkedIn = (detail: string | null) => detail === "attended" || detail === "checked_in";

/**
 * Admin-facing words and the fix for each rule `admin_why_cant_check_in` returns, by its `rule`. Keep
 * these keys in step with the migration's. A package is not among them: it is read when they book,
 * never at check-in.
 */
export const WHY_CANT_CHECK_IN_RULES: Record<string, WhyRuleWords> = {
  guardian_verified: {
    name: "A verified guardian",
    passed: "A verified guardian can check them in",
    failed: "No guardian link of theirs is verified: no guardian can check them in until one is.",
    // The portal shows a guardian only the children of a verified link: there is no message.
    memberSees: false,
    fix: familyCard,
  },
  registration_finished: {
    name: "Registration finished",
    passed: "Their registration is finished",
    failed: "Their registration is not finished: the portal sends them back to sign-up, so they cannot check in. They finish it themselves.",
    memberSees: false,
    fix: registrationIncomplete,
  },
  has_booking: {
    name: "A booking for this session",
    passed: "They have a booking for this session",
    failed: "They have no booking for this session: there is nothing to check in to. Book them first.",
    // The portal lists no session to check in to: there is no message.
    memberSees: false,
    fix: bookingsSession,
  },
  booking_confirmed: {
    name: "Booking confirmed",
    passed: "Their booking is confirmed",
    failed: ({ detail }) => BOOKING_NOT_CONFIRMED[detail ?? ""] ?? `Their booking is “${detail}”: only a confirmed booking can be checked in.`,
    // The portal offers Check in on a confirmed booking only: there is no message.
    memberSees: false,
    fix: (c, detail) => (checkedIn(detail) ? null : bookingsSession(c)),
  },
  check_in_opened: {
    name: "Check-in open",
    passed: "Check-in has opened: the session has started",
    failed: "Check-in has not opened yet: it opens when the session starts.",
  },
  not_ended: {
    name: "Session not ended",
    passed: "The session has not ended",
    failed: "The session has ended: a member can check in only while it runs. Staff can still check them in on Bookings.",
    fix: bookingsSession,
  },
  // Ready to train: no one can check them in, staff included, until these are there.
  // detail = the date a waiting item (someone who existed before) starts to refuse.
  waiver_signed: {
    name: "Waiver signed",
    passed: ({ detail }) =>
      detail ? `They have not signed the current waiver yet; it refuses check-in from ${detail.replace("Refuses from ", "")}` : "They signed the current waiver",
    failed: "They have not signed the current waiver, so no one can check them in. They sign it in the app, or at the front desk with Sign waiver.",
    fix: profileOrFamily,
  },
  emergency_contact: {
    name: "Emergency contact",
    passed: ({ detail }) =>
      detail ? `Their emergency contact is missing; it refuses check-in from ${detail.replace("Refuses from ", "")}` : "Their emergency contact is filled in",
    failed: "Their emergency contact is missing, so no one can check them in until it is added.",
    fix: profileOrFamily,
  },
  medical_info: {
    name: "Medical info",
    passed: ({ detail }) =>
      detail ? `Their medical info is missing; it refuses check-in from ${detail.replace("Refuses from ", "")}` : "Their medical info is filled in (None counts)",
    failed: "Their medical info is missing (None is enough), so no one can check them in until it is added.",
    fix: profileOrFamily,
  },
};

// Not in Members List

/** The accounts Members List leaves out, as the page reads them (`fetchStaffAccountIds()`, `fetchCoachAccountIds()`, `incomplete_registrations`). */
export interface MembersListAccounts {
  staff: ReadonlySet<string>;
  coaches: ReadonlySet<string>;
  /** Unfinished sign-ups: listed only under Registration status → Registration incomplete. */
  incomplete: ReadonlySet<string>;
}

/**
 * Members List's rules for one person, in the page's own terms: an account is listed unless it is a
 * staff or coach account (`fetchNonMemberAccountIds()`), and an unfinished sign-up only under its
 * filter; every child member is listed. The page decides with the same sets (MembersList.tsx).
 */
export function membersListRows(t: Pick<WhyCheckTarget, "memberId" | "child">, accounts: MembersListAccounts): WhyRuleRow[] {
  const row = (rule: string, rule_order: number, status: WhyRuleRow["status"]): WhyRuleRow => ({ rule, rule_order, status, message: "" });
  const fails = (yes: boolean) => (yes ? "fail" : "pass");
  if (t.child) return [row("child_member", 0, "pass")];
  const staff = accounts.staff.has(t.memberId);
  const coach = accounts.coaches.has(t.memberId);
  return [
    row("not_staff", 0, fails(staff)),
    row("not_coach", 1, fails(coach)),
    // The page never lists a staff or coach account, not even under Registration incomplete
    // (`listedIncompleteRegistrations()`): their sign-up is not a reason.
    row("registration_finished", 2, staff || coach ? "skip" : fails(accounts.incomplete.has(t.memberId))),
  ];
}

/** Admin-facing words and the fix for each rule `membersListRows()` returns. */
export const WHY_NOT_IN_MEMBERS_LIST_RULES: Record<string, WhyRuleWords> = {
  child_member: {
    name: "A child member",
    passed: "A child member: always listed, with their guardian (Family → Children lists only them)",
    failed: "",
    memberSees: false,
  },
  not_staff: {
    name: "Not a staff account",
    passed: "Not a staff account",
    failed: "An admin or moderator account: staff are never listed as members.",
    memberSees: false,
    fix: () => ({ page: "Access Management", path: "/admin/access-management", url: "/admin/access-management", part: "access-table" }),
  },
  not_coach: {
    name: "Not a coach account",
    passed: "Not a coach account",
    failed: "A coach account: coaches are never listed as members. They are on Coaches, and on Bookings where they train.",
    memberSees: false,
    fix: () => ({ page: "Coaches", path: "/admin/coaches", url: "/admin/coaches", part: "coaches-card" }),
  },
  registration_finished: {
    name: "Registration finished",
    passed: "Their registration is finished",
    failed: "Their registration is not finished: Members List hides unfinished sign-ups unless Registration status is Registration incomplete.",
    memberSees: false,
    fix: registrationIncomplete,
  },
};

// No notifications

/** Each Notification Settings switch as the portal names it (SettingsPanels.tsx). */
const NOTIFICATION_CATEGORY_LABELS: Record<NotificationCategory, string> = {
  class_reminders: "Class reminders",
  booking_confirmations: "Booking confirmations",
  booking_changes: "Booking changes",
  schedule_changes: "Schedule changes",
  special_events: "Special events",
  payments: "Payments",
  friends: "Friends",
  training_reminders: "Training reminders",
  streak_reminders: "Streak reminders",
  shop_news: "Shop news",
  news_events: "News & events",
};
const categoryLabel = (category: string) => NOTIFICATION_CATEGORY_LABELS[category as NotificationCategory] ?? category.replace(/_/g, " ");

/** Where a member changes their own switches; staff cannot change them for them. */
const PORTAL_SETTINGS = "Profile → Notifications in the portal";

/** Auto Notifications, where a template is switched on and off. */
const autoNotifications = (): WhyFix => ({
  page: "Auto Notifications",
  path: "/admin/members/notifications",
  url: "/admin/members/notifications?tab=automations",
  part: "notify-auto-intro",
});

/** A template's title as the edit form shows it: `Sale: [Product]`, never `{{product}}`. */
const templateTitle = (title: string) => toFriendlyTemplate(title, Object.keys(TEMPLATE_FIELDS));

/** The member's own switch for one category (`pref:<category>`); a child's are their guardians'. */
function categoryWords(category: string): WhyRuleWords {
  const label = categoryLabel(category);
  return {
    name: label,
    passed: `${label}: switched on`,
    failed: ({ detail }, c) =>
      c.child
        ? `${detail} switched off ${label} in their Notification Settings, so these notices for this child do not reach them. They switch it back on: ${PORTAL_SETTINGS}.`
        : detail === "default"
          ? `${label} are off: they start off, and the member has not switched them on. Only they can: ${PORTAL_SETTINGS}.`
          : `They switched off ${label} in their Notification Settings, so these notices are not sent to them. Only they can switch it back on: ${PORTAL_SETTINGS}.`,
    memberSees: false,
  };
}

/** The academy's switch for one template (`template:<key>`): off, it is sent to nobody. */
const TEMPLATE_WORDS: WhyRuleWords = {
  name: "Auto Notification",
  passed: ({ message }) => message,
  failed: ({ message }) => `“${templateTitle(message)}” is switched off in Auto Notifications: it is sent to nobody until it is switched back on.`,
  memberSees: false,
  fix: autoNotifications,
};

/** Admin-facing words and the fix for the fixed rules `admin_why_no_notifications` returns. */
export const WHY_NO_NOTIFICATIONS_RULES: Record<string, WhyRuleWords> = {
  registration_finished: {
    name: "Registration finished",
    passed: "Their registration is finished",
    failed:
      "Their registration is not finished: the welcome waits until they finish it, and with no package yet there are no booking or payment notices. They finish it themselves.",
    memberSees: false,
    fix: registrationIncomplete,
  },
  guardian_verified: {
    name: "A verified guardian",
    passed: "A verified guardian receives their notices",
    failed: "No guardian link of theirs is verified: a child has no login, so their notices go to a verified guardian, and there is none yet.",
    memberSees: false,
    fix: familyCard,
  },
  push_device: {
    name: "Push on a device",
    passed: (_row, c) => `Push is switched on on a phone or browser of ${c.child ? "a guardian" : "theirs"}`,
    failed: (_row, c) =>
      `Push is not switched on on any phone or browser of ${c.child ? "their guardians" : "theirs"}: notifications wait in the portal’s bell and do not pop up on the phone. They switch push on: ${PORTAL_SETTINGS}.`,
    memberSees: false,
  },
  // Not from the database: the passing templates, folded into one line by whyCheckResult().
  templates_on: { name: "Auto Notifications", passed: ({ message }) => message, failed: "", memberSees: false },
};

/**
 * A member's template rows as the reply shows them: staff alerts left out (`STAFF_ALERT_KEYS`), each
 * template switched off kept, the ones switched on folded into one `templates_on` line.
 */
function foldTemplateRows(rows: WhyRuleRow[]): WhyRuleRow[] {
  const isTemplate = (r: WhyRuleRow) => r.rule.startsWith("template:");
  const staffAlert = (r: WhyRuleRow) => (STAFF_ALERT_KEYS as readonly string[]).includes(r.rule.slice("template:".length));
  const templates = rows.filter((r) => isTemplate(r) && !staffAlert(r));
  const on = templates.filter((r) => r.status === "pass");
  const off = templates.filter((r) => r.status !== "pass");
  const folded: WhyRuleRow[] = on.length
    ? [
        {
          rule: "templates_on",
          rule_order: Math.min(...on.map((r) => r.rule_order)),
          status: "pass",
          message: `${off.length ? "The other" : "All"} ${on.length} Auto Notifications are switched on`,
        },
      ]
    : [];
  return [...rows.filter((r) => !isTemplate(r)), ...off, ...folded];
}

// The kinds

const WHY_RULES: Record<WhyKind, Record<string, WhyRuleWords>> = {
  book: WHY_CANT_BOOK_RULES,
  check_in: WHY_CANT_CHECK_IN_RULES,
  members_list: WHY_NOT_IN_MEMBERS_LIST_RULES,
  notifications: WHY_NO_NOTIFICATIONS_RULES,
};

/** The words for one row's rule; a notification check's categories and templates are named by the row. */
function wordsFor(kind: WhyKind, rule: string): WhyRuleWords | undefined {
  if (kind === "notifications" && rule.startsWith("pref:")) return categoryWords(rule.slice("pref:".length));
  if (kind === "notifications" && rule.startsWith("template:")) return TEMPLATE_WORDS;
  return WHY_RULES[kind][rule];
}

/**
 * How a reply speaks of each kind's rules as a whole; `notARule` is what admins may expect checked but
 * the database does not; `allPassFix` is the button shown when nothing fails.
 */
export const WHY_KIND_WORDS: Record<
  WhyKind,
  { checking: string; allPass: (child: boolean) => string; notARule?: string; allPassFix?: (c: FixContext) => WhyFix }
> = {
  book: {
    checking: "Checking the booking rules…",
    allPass: (child) =>
      `Every booking rule passes: ${child ? "a guardian can book this session for them" : "they can book this session"}. If the portal still refuses, ask what it says.`,
  },
  check_in: {
    checking: "Checking the check-in rules…",
    allPass: (child) =>
      `Every check-in rule passes: ${child ? "a guardian can check them in to this session now" : "they can check in to this session now"}. If the portal still refuses, ask what it says.`,
    notARule: "Not a check-in rule: their package, which is read when they book.",
  },
  members_list: {
    checking: "Checking Members List’s rules…",
    allPass: () => "They are in Members List: if you cannot see them there, a filter or the search hides them.",
    allPassFix: ({ memberName = "" }) => ({
      page: "Members List",
      path: "/admin/members",
      url: `/admin/members?name=${encodeURIComponent(memberName)}`,
      part: "members-list",
    }),
  },
  notifications: {
    checking: "Checking their notification settings…",
    allPass: (child) =>
      `Every rule passes: their notices reach ${child ? "a verified guardian" : "them"}, in the portal’s bell and as push. If one still does not arrive, ask which one it is.`,
    notARule: "Always sent, whatever their switches: the welcome, guardian notices, belt promotions, shop order updates and messages sent from Send Notification.",
  },
};

/** One rule as the reply shows it; `fix` only on a failing rule, and only to a page the viewer may open. */
export interface WhyRuleLine {
  rule: string;
  label: string;
  /** What the member is told when the database refuses on this rule. */
  memberSees: string | null;
  fix: { page: string; url: string; part: string } | null;
}

export interface WhyCheckResult {
  failing: WhyRuleLine[];
  passing: WhyRuleLine[];
  skipped: WhyRuleLine[];
  /** Nothing fails: the button to where the admin looks next (Members List searched for the name), when the viewer may open it. */
  allPassFix: WhyRuleLine["fix"];
}

type Viewer = { isModerator: boolean; permissions?: string[] | null };

const shownFix = (fix: WhyFix | null, viewer: Viewer): WhyRuleLine["fix"] =>
  fix && canAccessAdminPath(fix.path, viewer) ? { page: fix.page, url: fix.url, part: fix.part } : null;

/** The rows in the database's order: failing first with their fixes, then passing and not-read folded. */
export function whyCheckResult(rows: WhyRuleRow[], ctx: FixContext & { kind: WhyKind; viewer: Viewer }): WhyCheckResult {
  const text = (t: RuleText, row: WhyRuleRow) => (typeof t === "function" ? t(row, ctx) : t);
  const line = (row: WhyRuleRow): WhyRuleLine => {
    const words = wordsFor(ctx.kind, row.rule);
    const failed = row.status === "fail";
    // A rule added to the database before its words here still shows, by its own message.
    if (!words) return { rule: row.rule, label: row.message, memberSees: failed ? row.message : null, fix: null };
    const fix = failed && words.fix ? words.fix(ctx, row.detail ?? null) : null;
    return {
      rule: row.rule,
      label: failed ? text(words.failed, row) : row.status === "skip" ? words.name : text(words.passed, row),
      memberSees: failed && words.memberSees !== false ? row.message : null,
      fix: shownFix(fix, ctx.viewer),
    };
  };
  const shown = ctx.kind === "notifications" ? foldTemplateRows(rows) : rows;
  const sorted = [...shown].sort((a, b) => a.rule_order - b.rule_order);
  const failing = sorted.filter((r) => r.status === "fail").map(line);
  const allPassFix = WHY_KIND_WORDS[ctx.kind].allPassFix;
  return {
    failing,
    passing: sorted.filter((r) => r.status === "pass").map(line),
    skipped: sorted.filter((r) => r.status === "skip").map(line),
    allPassFix: !failing.length && allPassFix ? shownFix(allPassFix(ctx), ctx.viewer) : null,
  };
}
