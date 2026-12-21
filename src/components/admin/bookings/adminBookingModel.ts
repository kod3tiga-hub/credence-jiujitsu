/**
 * The Book Members dialog's rules, without React. The
 * dialog works on a date, a class (a schedule slot on that date) and the people picked -
 * accounts and child members alike. Every "can this person be booked?" answer comes from
 * `adminBookingRefusal()`, the mirror of the database's `admin_booking_refusal()`, which
 * `admin_book_sessions` asks again for each person and date.
 */
import {
  ADMIN_BOOKING_REFUSAL_LABEL,
  adminBookingRefusal,
  type AdminBookingRefusal,
} from "@/lib/adminBookingEligibility";
import { packageChoice, usablePackages, type PackageRow } from "@/lib/classAccess";
import { sessionFitCheck, type ClassJoinRule } from "@/lib/classEligibility";
import { isVisitPass } from "@/lib/membershipStatus";
import { addDays, formatDate, formatYmd, parseYmd } from "@/lib/format";
import { creditsText } from "@/lib/visitPass";

/** Someone the dialog can book: an account (`users.id`) or a child member (`members.id`, no login). */
export interface BookingPerson {
  /** `u:<users.id>` or `m:<members.id>` - unique across both kinds. */
  key: string;
  kind: "account" | "child";
  id: string;
  name: string;
  dateOfBirth: string | null;
  /** `users.gender` / `members.gender` (`male` / `female`), null when none is recorded. */
  gender?: string | null;
  /** An active coach trains without a package (marked with `CoachChip`). */
  isActiveCoach: boolean;
  packages: PackageRow[];
  /** A child's guardian links; empty for an account. */
  links: ReadonlyArray<{ verification_status: string | null }>;
  /** A child's verified guardian (else the first linked one), for "Child · Guardian: <name>". */
  guardianName: string | null;
  /** Extra text the search box matches (email, phone), lower case. */
  search: string;
}

/** A class running on the chosen date. */
export interface BookingSlot {
  scheduleId: string;
  /** Null for an open session (a special class without a class). */
  classId: string | null;
  className: string;
  /** `classes.category`: kids / adults / open - only the package-audience stand-in for an unknown birth date reads it. */
  classCategory: string | null;
  /** The class's "Who can join" settings; null for an open session. Who may book it is decided from these. */
  classRule?: ClassJoinRule | null;
  /** That date's special class age group (`specialAgeRule`); null = none. */
  specialRule?: ClassJoinRule | null;
  startTime: string;
  endTime: string;
  coachName: string;
  /** Null = no limit (capacity 0, or the capacity switch is off). */
  capacity: number | null;
  /** Active bookings on that date. */
  bookedCount: number;
  /** A one-time slot runs on its own date only: no Repeat weekly. */
  oneTime: boolean;
}

/** `slot|date|personKey` - an active booking the dialog already knows about. */
export const bookedKey = (scheduleId: string, date: string, personKey: string) => `${scheduleId}|${date}|${personKey}`;

/**
 * Why this person cannot be booked into `slot` on `date` - null when they can. With no class
 * picked yet, only what holds for every class is checked: the guardian link and having a
 * package at all (an active coach needs none).
 */
export function personRefusal(
  person: BookingPerson,
  slot: BookingSlot | null,
  date: string,
  today: string,
): AdminBookingRefusal | null {
  const member = {
    isChild: person.kind === "child",
    dateOfBirth: person.dateOfBirth,
    isActiveCoach: person.isActiveCoach,
    gender: person.gender,
    firstName: person.kind === "child" ? person.name : null,
  };
  if (slot) {
    return adminBookingRefusal({
      member, packages: person.packages, links: person.links,
      classCategory: slot.classCategory, classRule: slot.classRule, specialRule: slot.specialRule, classId: slot.classId, bookingDate: date, today,
    });
  }
  if (member.isChild && !person.links.some((l) => l.verification_status === "verified")) return "guardian_not_verified";
  if (!person.isActiveCoach && usablePackages(person.packages, today, date).length === 0) return "no_package";
  return null;
}

/**
 * The class's own sentence for a person it does not fit ("Girls Class is for girls aged 6–15.",
 * "Toddlers is for ages 4–5. Rafi is 7.") - the tooltip of a `class_not_for_them` refusal.
 */
export function classRefusalDetail(person: BookingPerson, slot: BookingSlot, date: string): string | null {
  return sessionFitCheck(
    [slot.classRule, slot.specialRule],
    {
      dateOfBirth: person.dateOfBirth,
      gender: person.gender,
      isChild: person.kind === "child",
      firstName: person.kind === "child" ? person.name : null,
    },
    date,
  )?.message ?? null;
}

/**
 * Which package a booking into `slot` on `date` will use - the line under a bookable person's name: a running time-based package that lists the class costs no credit, otherwise the Visit Pass
 * that ends soonest pays one. Null when no class is picked, for an active coach (no package) and when the
 * person cannot be booked (the refusal is shown instead). The database decides; this only says what it will do.
 */
export function payingPackageLine(
  person: BookingPerson,
  slot: BookingSlot | null,
  date: string,
  today: string,
): string | null {
  if (!slot || person.isActiveCoach) return null;
  const { pays } = packageChoice(person.packages, today, date, slot.classId);
  if (!pays) return null;
  const name = pays.plan?.name || "package";
  if (!isVisitPass(pays.plan)) return `Covered by ${name} · no credit used`;
  const left = pays.bookings_remaining ?? 0;
  const until = pays.end_date ? ` · until ${formatDate(pays.end_date)}` : "";
  return `Uses 1 credit from ${name} · ${creditsText(left)} left${until}`;
}

export interface MemberRow {
  person: BookingPerson;
  refusal: AdminBookingRefusal | null;
  /** Already booked into this class on this date. */
  booked: boolean;
}

/**
 * The member list: without a search, only the people who can be booked (plus anyone
 * already picked or already booked, so nothing picked disappears and a booking just made shows
 * ✓). Typing a name also shows the people who cannot be booked, with the reason, so nobody
 * seems to be missing. `hiddenCount` is how many the empty search leaves out.
 */
export function memberRows({
  people, slot, date, today, search, bookedKeys, pickedKeys,
}: {
  people: BookingPerson[];
  slot: BookingSlot | null;
  date: string;
  today: string;
  search: string;
  bookedKeys: ReadonlySet<string>;
  pickedKeys: ReadonlySet<string>;
}): { rows: MemberRow[]; hiddenCount: number } {
  const q = search.trim().toLowerCase();
  const all = people.map((person) => ({
    person,
    refusal: personRefusal(person, slot, date, today),
    booked: !!slot && bookedKeys.has(bookedKey(slot.scheduleId, date, person.key)),
  }));
  if (q) {
    const matches = (p: BookingPerson) =>
      p.name.toLowerCase().includes(q) || (p.guardianName ?? "").toLowerCase().includes(q) || p.search.includes(q);
    return { rows: all.filter((r) => matches(r.person)), hiddenCount: 0 };
  }
  const rows = all.filter((r) => !r.refusal || r.booked || pickedKeys.has(r.person.key));
  return { rows, hiddenCount: all.length - rows.length };
}

export interface ClassMark {
  /** ok: everyone picked can take it · partial: some cannot · none: nobody picked can. */
  state: "ok" | "partial" | "none";
  label: string | null;
}

/**
 * How a class row reads for the people already picked (member first): one person who
 * cannot take it shows their reason; several show how many cannot. A "none" class cannot be
 * picked; a "partial" one can, and Confirm skips the people it does not fit.
 */
export function classMark(slot: BookingSlot, picked: BookingPerson[], date: string, today: string): ClassMark {
  const refusals = picked.map((p) => personRefusal(p, slot, date, today));
  const cannot = refusals.filter((r) => r !== null);
  if (cannot.length === 0) return { state: "ok", label: null };
  if (cannot.length < picked.length) return { state: "partial", label: `${cannot.length} of ${picked.length} can't` };
  if (picked.length === 1) return { state: "none", label: ADMIN_BOOKING_REFUSAL_LABEL[cannot[0]] };
  return { state: "none", label: "None can book" };
}

export type SkipReason = AdminBookingRefusal | "booked" | "visit_pass";

export interface BookingPlan {
  /** The session dates: the chosen date, then one a week while Repeat weekly is on. */
  dates: string[];
  userIds: string[];
  memberIds: string[];
  /** Picked but not booked, with why - the footer names them. */
  skipped: Array<{ person: BookingPerson; reason: SkipReason }>;
  /** Booked, but not every week: a package that lists the class starts or ends inside the range. */
  partialWeeks: Array<{ person: BookingPerson; covered: number }>;
}

/** Only Visit Passes to book with: a pass is booked one session at a time, never weekly. */
const onlyVisitPasses = (person: BookingPerson, date: string, today: string) => {
  if (person.isActiveCoach) return false;
  const usable = usablePackages(person.packages, today, date);
  return usable.length > 0 && usable.every((p) => isVisitPass(p.plan));
};

const addWeeks = (ymd: string, weeks: number) => formatYmd(addDays(parseYmd(ymd), weeks * 7));

/**
 * What Confirm sends to `admin_book_sessions`, and who it leaves out. The database checks each
 * person on each date again; this decides what the footer promises. A person is booked when at
 * least one of the dates fits them - a renewal queued behind a package without the class still
 * covers the weeks from its start date, and the database books only those.
 */
export function bookingPlan({
  slot, date, today, picked, weekly, weeks, bookedKeys,
}: {
  slot: BookingSlot;
  date: string;
  today: string;
  picked: BookingPerson[];
  weekly: boolean;
  weeks: number;
  bookedKeys: ReadonlySet<string>;
}): BookingPlan {
  const repeat = weekly && !slot.oneTime;
  const dates = repeat ? Array.from({ length: weeks }, (_, i) => addWeeks(date, i)) : [date];
  const plan: BookingPlan = { dates, userIds: [], memberIds: [], skipped: [], partialWeeks: [] };

  for (const person of picked) {
    if (!repeat && bookedKeys.has(bookedKey(slot.scheduleId, date, person.key))) {
      plan.skipped.push({ person, reason: "booked" });
      continue;
    }
    const refusals = dates.map((d) => personRefusal(person, slot, d, today));
    const covered = refusals.filter((r) => r === null).length;
    if (covered === 0) {
      plan.skipped.push({ person, reason: refusals[0] });
      continue;
    }
    if (repeat && onlyVisitPasses(person, date, today)) {
      plan.skipped.push({ person, reason: "visit_pass" });
      continue;
    }
    if (covered < dates.length) plan.partialWeeks.push({ person, covered });
    (person.kind === "child" ? plan.memberIds : plan.userIds).push(person.id);
  }
  return plan;
}

/** The parts of a session date the strip and the footer show: "Wed", 21, "Oct". */
export function sessionDateParts(ymd: string): { weekday: string; day: number; month: string } {
  const d = parseYmd(ymd);
  return {
    weekday: d.toLocaleDateString("en-GB", { weekday: "short" }),
    day: d.getDate(),
    month: d.toLocaleDateString("en-GB", { month: "short" }),
  };
}

/** "Wed 21 Oct" - how the footer and the panel headings name a session date. */
export function sessionDateLabel(ymd: string): string {
  const { weekday, day, month } = sessionDateParts(ymd);
  return `${weekday} ${day} ${month}`;
}

const SKIP_TEXT: Record<SkipReason, string> = {
  ...ADMIN_BOOKING_REFUSAL_LABEL,
  booked: "already booked",
  visit_pass: "a Visit Pass is booked one session at a time",
};

const plural = (n: number) => `${n} member${n === 1 ? "" : "s"}`;

/** The footer summary: what Confirm will do, then who it leaves out and why. */
export function bookingSummary({
  slot, date, pickedCount, plan,
}: {
  slot: BookingSlot | null;
  date: string;
  pickedCount: number;
  plan: BookingPlan | null;
}): { headline: string; notes: string[] } {
  if (!slot) {
    return {
      headline: pickedCount === 0 ? "Pick a class and who to book." : `${plural(pickedCount)} picked · now pick a class`,
      notes: [],
    };
  }
  const where = `${slot.className} · ${sessionDateLabel(date)}`;
  if (pickedCount === 0 || !plan) return { headline: `Pick who to book into ${where}`, notes: [] };
  const count = plan.userIds.length + plan.memberIds.length;
  const weeks = plan.dates.length > 1 ? ` · ${plan.dates.length} weeks` : "";
  return {
    headline: `${plural(count)} → ${where}${weeks}`,
    notes: [
      ...plan.skipped.map((s) => `${s.person.name} skipped: ${SKIP_TEXT[s.reason]}`),
      ...plan.partialWeeks.map((p) => `${p.person.name}: ${p.covered} of ${plan.dates.length} weeks (the other weeks aren't in the package)`),
    ],
  };
}
