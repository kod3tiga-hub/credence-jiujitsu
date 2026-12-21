/**
 * Ask's **one member's day**: "aktivitas budi jumat 7 november", "kegiatan siti kemarin",
 * "budi ngapain aja hari ini". The reply lists, in time order, what happened for that member on that day -
 * bookings made or cancelled (late or not), check-ins, invoices and payments, a package starting or ending,
 * a belt promotion - read by the database (`admin_member_day_activity`, askMemberDayData.ts), with a link to
 * Member Detail. Notifications sent to the member are not part of it.
 *
 * Admins only: the database refuses a moderator, so a moderator is never offered it. The day is read
 * looking back (a day without a year is the last one), today when none is typed; a period of a few
 * days is asked as one button per day.
 */
import { periodLine, scanAskDates, type AskChoice } from "@/components/admin/ask/askDates";
import { NOT_A_NAME, askMemberDetails, membersNamed, type AskMember } from "@/components/admin/ask/askMembers";
import { PERSON_PRONOUNS } from "@/components/admin/ask/askReading";
import { beltDisplayLabel } from "@/lib/beltUtils";
import { addDays, formatIDR, formatYmd, parseYmd } from "@/lib/format";

/** The words that ask for a member's day. "Riwayat" is not one: "riwayat latihan budi" opens their Attendance card. */
const ACTIVITY = /^(aktivitas|aktifitas|aktivitasnya|aktifitasnya|activity|activities|kegiatan|kegiatannya|ngapain|ngapa)$/;
/** The Activity Log and how-to questions are not about one member's day. */
const NOT_A_MEMBER_DAY = /^(log|logs|catatan|cara|caranya|gimana|gmn|bagaimana|bgmn|how|admin|admins|staff|moderator|moderators)$/;
/** Words of the question itself: never part of a name. */
const QUESTION_WORDS = new Set(["apa", "aja", "saja", "semua", "pada", "on", "all", "day", "what", "did", "do", "does"]);

/** A period of up to this many days is asked as one button per day. */
const MAX_DAY_BUTTONS = 7;
/** Enough buttons to scan; a longer list needs another word of the name. */
const MAX_CHOICES = 8;

/** A member's-day question: the words left to read as a name, or a pronoun Ask will not guess. */
export interface AskMemberDayQuestion {
  terms: string[];
  pronoun?: string;
}

/** Reads a member's-day question; null when it is none, or names nobody (then a Guide may answer it). */
export function askMemberDayQuestion(text: string, today: string): AskMemberDayQuestion | null {
  const words = scanAskDates(text, { today }).rest;
  if (!words.some((w) => ACTIVITY.test(w)) || words.some((w) => NOT_A_MEMBER_DAY.test(w))) return null;
  const pronoun = words.find((w) => PERSON_PRONOUNS.has(w));
  if (pronoun) return { terms: [], pronoun };
  const terms = words.filter((w) => /^\p{L}[\p{L}']*$/u.test(w) && !ACTIVITY.test(w) && !NOT_A_NAME.has(w) && !QUESTION_WORDS.has(w));
  return terms.length ? { terms } : null;
}

/** The member and the day the database reads. */
export interface MemberDayTarget {
  /** The detail page's id (`AskMember.id`): the account's, or `members.id` for a child member. */
  memberId: string;
  child: boolean;
  memberName: string;
  /** `YYYY-MM-DD`, Jakarta. */
  date: string;
}

export interface AskMemberDayReply {
  /** The reading line: `Budi Santoso · yesterday (5 Nov)`. */
  label: string;
  notes: string[];
  /** Which member, or which day; the answer comes back in `choices`. */
  choice: AskChoice | null;
  target: MemberDayTarget | null;
  /** Member Detail of that member. */
  url: string | null;
}

const LABEL = "Member’s day";
const EXAMPLE = "aktivitas budi kemarin";
const dayLine = (date: string, today: string, said: string | null = null) => periodLine({ from: date, to: date, said, forceYear: false }, today);

/**
 * Reads the member and the day. `choices.day_member` is the picked member's id, `choices.day_pick` the
 * picked date; a date Ask asked about is in `choices` too.
 */
export function readMemberDay(
  text: string,
  question: AskMemberDayQuestion,
  ctx: { today: string; choices?: Record<string, string>; members: AskMember[] },
): AskMemberDayReply {
  const { today, choices = {}, members } = ctx;
  const held = (label: string, notes: string[], choice: AskChoice | null = null): AskMemberDayReply => ({ label, notes, choice, target: null, url: null });

  const picked = choices.day_member ? members.find((m) => m.id === choices.day_member) : undefined;
  const named = picked ? [picked] : membersNamed(question.terms, members);
  if (!named.length) return held(LABEL, [`No member is named “${question.terms.join(" ")}”. Type the member’s name: “${EXAMPLE}”.`]);
  if (named.length > 1) {
    const shown = named.slice(0, MAX_CHOICES);
    const more = named.length - shown.length;
    return held(LABEL, more > 0 ? [`${more} more. Type more of the name to narrow the list.`] : [], {
      id: "day_member",
      question: "Which member do you mean?",
      options: shown.map((m) => ({ label: m.name, value: m.id, detail: askMemberDetails(m, today).join(" · ") })),
    });
  }
  const [member] = named;
  const url = `/admin/members/${member.id}`;

  // The day: looking back. None typed: today.
  const read = scanAskDates(text, { today, choices }).resolve("past");
  if (read.pending || read.invalid) return held(member.name, read.notes, read.choice);
  const notes = [...read.notes];
  const period = read.period ?? { from: today, to: today, said: "today", forceYear: false };
  if (!read.period) notes.push("No day typed, so today is shown.");
  if (period.from > today) return held(`${member.name} · ${periodLine(period, today)}`, [...notes, "That day has not come yet, so nothing has happened on it."]);

  let date = period.from === period.to ? period.from : null;
  let said = period.from === period.to ? period.said : null;
  if (!date) {
    const last = period.to > today ? today : period.to;
    const days: string[] = [];
    for (let d = period.from; d <= last; d = formatYmd(addDays(parseYmd(d), 1))) days.push(d);
    if (choices.day_pick && days.includes(choices.day_pick)) {
      date = choices.day_pick;
    } else if (days.length > MAX_DAY_BUTTONS) {
      return held(`${member.name} · ${periodLine(period, today)}`, [...notes, `Ask shows one day at a time. Name one day, such as “${EXAMPLE}”.`]);
    } else {
      return held(`${member.name} · ${periodLine(period, today)}`, notes, {
        id: "day_pick",
        question: "Which day?",
        options: days.map((d) => ({ label: dayLine(d, today), value: d })),
      });
    }
    said = null;
  }
  return {
    label: `${member.name} · ${dayLine(date, today, said)}`,
    notes,
    choice: null,
    target: { memberId: member.id, child: member.child, memberName: member.name, date },
    url,
  };
}

// The day, as the database read it

/** One row of `admin_member_day_activity`. */
export interface MemberDayRow {
  /** Null for what has a date but no time: a package starting or ending, a belt promotion. */
  happened_at: string | null;
  kind: string;
  detail: Record<string, unknown> | null;
}

/** One line of the reply: the time (null = that day, no time), what happened, and its detail. */
export interface MemberDayLine {
  time: string | null;
  title: string;
  detail: string | null;
}

const TIME = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Jakarta", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

const text = (value: unknown) => (typeof value === "string" && value.trim() ? value.trim() : null);
const join = (...parts: (string | null)[]) => parts.filter(Boolean).join(" · ") || null;

/** Who acted, when it was not the member: a guardian of the child, or staff. */
function byWhom(detail: Record<string, unknown>): string {
  if (detail.by === "guardian") return " by guardian";
  if (detail.by === "staff") return " by staff";
  return "";
}

/** `Kids BJJ · 7 Nov, 16:00 - 17:00`: the session a booking is for. */
function sessionOf(detail: Record<string, unknown>, today: string): string | null {
  const day = text(detail.session_date);
  const when = [day && dayLine(day, today), text(detail.time)].filter(Boolean).join(", ");
  return join(text(detail.class), when || null);
}

/** `INV-0012 · Monthly Adults · Rp 500.000 · for Ayu`: the invoice a step is about. */
function invoiceOf(detail: Record<string, unknown>): string | null {
  const amount = typeof detail.amount === "number" ? formatIDR(detail.amount) : typeof detail.amount === "string" ? formatIDR(Number(detail.amount)) : null;
  const forName = text(detail.for);
  return join(text(detail.invoice_number), text(detail.plan), amount, forName && `for ${forName}`);
}

const reasonOf = (detail: Record<string, unknown>) => {
  const reason = text(detail.reason);
  return reason ? `Reason: ${reason}` : null;
};

/** The lines of a member's day, in the database's order (no-time lines first, then by time). Unknown kinds are left out. */
export function memberDayLines(rows: MemberDayRow[], today: string): MemberDayLine[] {
  return rows.flatMap((row): MemberDayLine[] => {
    const d = row.detail ?? {};
    const time = row.happened_at ? TIME.format(new Date(row.happened_at)) : null;
    const line = (title: string, detail: string | null) => [{ time, title, detail }];
    switch (row.kind) {
      case "booking_made":
        return line(`${d.walk_in === true ? "Walk-in" : d.rebook === true ? "Booked again" : "Booked"}${byWhom(d)}`, sessionOf(d, today));
      case "booking_cancelled":
        // Late is said only when the database knows it; an earlier cancel of a re-booked row is not known.
        return line(`${d.late === true ? "Cancelled late (within 4 hours)" : "Cancelled"}${byWhom(d)}`, join(sessionOf(d, today), reasonOf(d)));
      case "checked_in":
        return line("Checked in", sessionOf(d, today));
      case "invoice_created":
        return line("Invoice created", invoiceOf(d));
      case "payment_sent":
        return line("Payment proof sent", invoiceOf(d));
      case "payment_verified":
        return line("Payment verified", invoiceOf(d));
      case "payment_recorded":
        return line("Payment recorded at the desk", invoiceOf(d));
      case "payment_denied":
        return line("Payment proof declined", join(invoiceOf(d), reasonOf(d)));
      case "package_started":
        return line("Package starts", text(d.plan));
      case "package_ended":
        return line("Package’s last day", text(d.plan));
      case "belt_promotion": {
        const stripes = (v: unknown) => (typeof v === "number" ? v : null);
        const from = text(d.from_belt) ? beltDisplayLabel(text(d.from_belt), stripes(d.from_stripes)) : null;
        const to = beltDisplayLabel(text(d.to_belt), stripes(d.to_stripes));
        return line("Belt promotion", from ? `${from} → ${to}` : to);
      }
      default:
        return [];
    }
  });
}
