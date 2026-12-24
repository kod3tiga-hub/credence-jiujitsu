/**
 * Special classes - the named one-off sessions the Schedule Manager creates
 * (a "Class Takeover", a seminar, a workshop), stored in `special_classes`. Pure helpers only, so
 * both the admin grid and the public pages read the same rules.
 *
 * Two kinds, derived from the slot the row points at - never stored:
 *   session  - the slot is a one-time slot (`specific_date` = the session date)
 *   takeover - the slot is an ordinary weekly slot, replaced for that one date
 */

import { addDays, formatYmd, parseYmd } from "@/lib/format";

/** What the admin panel calls the feature. A row's own `label` is what the public sees. */
export const SPECIAL_CLASS_LABEL = "Special Class";

/** Offered in the form's Label field; the admin may type anything else. */
export const LABEL_SUGGESTIONS = ["Special Class", "Class Takeover", "Seminar", "Workshop"] as const;

/** The legend key the public schedule groups special classes under. */
export const SPECIAL_LEGEND_KEY = "__special__";

/**
 * The stand-in class for an OPEN special class - a one-time session saved with no
 * class (anyone signed in can book it; no membership, age group or capacity). Readers
 * written for "every slot has a class" get this instead of `null`, so they keep
 * working; the special-class overlay then shows the real label and title.
 * `max_capacity: 0` is the app's "unlimited".
 */
export const OPEN_SESSION_CLASS = {
  id: null as string | null,
  name: SPECIAL_CLASS_LABEL,
  slug: null as string | null,
  class_type: "special",
  category: "open",
  skill_level: "all-levels",
  description: null as string | null,
  max_capacity: 0,
  capacity: 0,
  duration_minutes: null as number | null,
  card_dot_color: null as string | null,
  card_border_color: null as string | null,
  day: null as string | null,
  time_slot: null as string | null,
  instructor_name: null as string | null,
};

/** A slot with no class - an open special class. */
export const isOpenSession = (slot: { class_id?: string | null } | null | undefined): boolean =>
  !!slot && !slot.class_id;

/**
 * Fills the joined class of an open special class with `OPEN_SESSION_CLASS` under the
 * given key (`class`, `classes`, …). A slot that has a class is returned untouched.
 */
export function withOpenSessionClass<T extends { class_id?: string | null }>(slot: T, key: string = "class"): T {
  if (!slot || slot.class_id || (slot as Record<string, unknown>)[key]) return slot;
  return { ...slot, [key]: OPEN_SESSION_CLASS };
}

export interface SpecialClassRow {
  id: string;
  schedule_id: string;
  session_date: string;
  label: string;
  title: string;
  coach_display: string | null;
  description: string | null;
  highlights: string[];
  price_label: string | null;
  price_note: string | null;
  poster_url: string | null;
  /** Who may book by age: any / adults (16+) / kids (4–15). */
  age_group?: string | null;
}

export type SpecialClassKind = "session" | "takeover";

/** The minimum a slot has to tell us to place a special class. */
export interface SpecialSlotLike {
  id: string;
  day_of_week: number;
  start_time: string;
  end_time?: string;
  specific_date?: string | null;
  is_cancelled?: boolean;
  is_active?: boolean | null;
  room?: string | null;
  coach_name?: string;
  coach_names?: string[];
  class_name?: string;
  /** Set when the slot came from a "modified" week override (mergeWithOverrides). */
  original_schedule_id?: string;
}

/** A cancelling / modifying override for one date. */
export interface SpecialOverrideLike {
  is_cancelled?: boolean;
  override_type?: string;
  start_time?: string;
  end_time?: string;
  room?: string | null;
  coach_name?: string;
  coach_names?: string[];
}

/** `special_classes_title_len`: a title is 1–80 characters. */
export const SPECIAL_TITLE_MAX = 80;

/**
 * The automatic title of a Class Takeover: "Class Takeover with
 * Rafael (All Level)", the class dropped when it would pass 80 characters. The label is then
 * `SPECIAL_CLASS_LABEL` - every named session is a Special Class, a takeover one kind of it.
 * Twin of `takeover_auto_title` in `20261110170000_special_class_takeover_title.sql`, which
 * names the takeovers a guest-coach drop makes; the admin can retype it in the form.
 */
export function takeoverAutoTitle(guest: string | null | undefined, className: string | null | undefined): string {
  const name = (guest ?? "").trim().replace(/\s+/g, " ");
  const cls = (className ?? "").trim();
  const title = `Class Takeover${name ? ` with ${name}` : ""}`;
  if (cls && `${title} (${cls})`.length <= SPECIAL_TITLE_MAX) return `${title} (${cls})`;
  return title.slice(0, SPECIAL_TITLE_MAX);
}

/** The label to show. A blank one falls back to the neutral term. */
export const specialDisplayLabel = (row: Pick<SpecialClassRow, "label"> | null | undefined): string =>
  row?.label?.trim() || SPECIAL_CLASS_LABEL;

/**
 * Who books a special class, as one line: the class a takeover replaces, the class its own
 * session books as, or anyone (an open session, which carries the stand-in name or none).
 * The Schedule Manager's card and the Bookings cards both read it.
 */
export function specialBookingLine(kind: SpecialClassKind, className: string | null | undefined): string {
  if (kind === "takeover") return `Takes over ${className || "the class"}`;
  if (!className || className === SPECIAL_CLASS_LABEL) return "Open to everyone";
  return `Books as ${className}`;
}

/** Own session (a one-time slot) or a takeover of a weekly one. */
export const specialKindOf = (slot: Pick<SpecialSlotLike, "specific_date"> | null | undefined): SpecialClassKind =>
  slot?.specific_date ? "session" : "takeover";

/** `HH:MM` from a `HH:MM[:SS]` time. */
export const hhmm = (time: string | null | undefined): string => (time ? String(time).slice(0, 5) : "");

/** The current time in Asia/Jakarta as `HH:MM`, so "later today" is judged in WIB. */
export const jakartaNowHHMM = (now: Date = new Date()): string =>
  new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Jakarta",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(now);

/**
 * The next date a weekday comes round, used when the admin opens the form from the
 * Recurring Template, where a cell has no date. Today counts only while its start
 * time has not passed yet. `dow` is Sunday = 0, as `class_schedule.day_of_week` is.
 */
export function nextSessionDate(dow: number, startTime: string, todayYmd: string, nowHHMM: string): string {
  const today = parseYmd(todayYmd);
  const diff = (((dow - today.getDay()) % 7) + 7) % 7;
  if (diff === 0 && hhmm(startTime) <= hhmm(nowHHMM)) return formatYmd(addDays(today, 7));
  return formatYmd(addDays(today, diff));
}

/** Does this session run on this date at all? */
export function specialSessionRuns(
  slot: SpecialSlotLike | null | undefined,
  dateStr: string,
  override?: SpecialOverrideLike | null,
): boolean {
  if (!slot) return false;
  if (slot.is_cancelled) return false;
  if (slot.is_active === false) return false;
  if (override?.is_cancelled || override?.override_type === "cancelled") return false;
  if (slot.specific_date) return slot.specific_date === dateStr;
  return parseYmd(dateStr).getDay() === slot.day_of_week;
}

export interface ResolvedSpecialSession {
  startTime: string;
  endTime: string;
  room: string | null;
  /** The guest coach when one is set, otherwise the session's own coaches. */
  coachName: string;
  isGuestCoach: boolean;
}

/**
 * The time, room and coach a special class actually shows: that date's override
 * wins over the slot, and a typed guest coach wins over both.
 */
export function resolveSpecialSession(
  row: Pick<SpecialClassRow, "coach_display"> | null | undefined,
  slot: SpecialSlotLike | null | undefined,
  override?: SpecialOverrideLike | null,
): ResolvedSpecialSession {
  const guest = row?.coach_display?.trim() || "";
  const slotCoaches = override?.coach_names?.length
    ? override.coach_names.join(" · ")
    : override?.coach_name || (slot?.coach_names?.length ? slot.coach_names.join(" · ") : slot?.coach_name || "");
  return {
    startTime: hhmm(override?.start_time || slot?.start_time),
    endTime: hhmm(override?.end_time || slot?.end_time),
    room: (override?.room ?? slot?.room) || null,
    coachName: guest || slotCoaches,
    isGuestCoach: !!guest,
  };
}

/** `?special=new` / `?special=<uuid>` - how the content editor opens the form. */
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type SpecialDeepLink = { kind: "new" } | { kind: "edit"; id: string };

export function parseSpecialDeepLink(params: { get(key: string): string | null }): SpecialDeepLink | null {
  const value = params.get("special")?.trim();
  if (!value) return null;
  if (value === "new") return { kind: "new" };
  return UUID_RE.test(value) ? { kind: "edit", id: value } : null;
}

// The week grid

export interface SpecialCellItem {
  row: SpecialClassRow;
  kind: SpecialClassKind;
  /** The slot the special class sits on, as the grid knows it. */
  slot: SpecialSlotLike;
  dow: number;
  dateStr: string;
  startTime: string;
  endTime: string;
  coachName: string;
  isGuestCoach: boolean;
  /** The class members book this session as. */
  className: string;
  isPast: boolean;
}

export interface SpecialCellsInput {
  weekDates: { dow: number; dateStr: string }[];
  /** Slots as the week grid shows them (overrides already merged in). */
  weekSlots: SpecialSlotLike[];
  /** One-time slots for the visible week, which the template never carries. */
  oneTimeSlots: SpecialSlotLike[];
  specials: SpecialClassRow[];
  todayYmd: string;
}

export interface SpecialCells {
  /** `cell-${dow}-${HH:MM}` → the special classes in that cell. */
  byCell: Map<string, SpecialCellItem[]>;
  /** Slots a special class card stands in for, so the grid hides their own card. */
  coveredSlotIds: Set<string>;
  /** Specials whose session does not run that date - shown in a notice, never lost. */
  hidden: SpecialClassRow[];
}

const cellId = (dow: number, time: string) => `cell-${dow}-${time}`;

/**
 * Place every special class of the visible week into its grid cell.
 *
 * A special class is hidden (not dropped) when its session no longer runs that
 * date - the slot was switched off, or cancelled for that date. It stays reachable
 * through the notice above the grid, so it can still be edited or removed.
 */
export function buildSpecialCells({
  weekDates,
  weekSlots,
  oneTimeSlots,
  specials,
  todayYmd,
}: SpecialCellsInput): SpecialCells {
  const byCell = new Map<string, SpecialCellItem[]>();
  const coveredSlotIds = new Set<string>();
  const hidden: SpecialClassRow[] = [];

  // A merged week slot keeps its own id for an "added" override, so look both up.
  const slotFor = (scheduleId: string): SpecialSlotLike | undefined =>
    oneTimeSlots.find((s) => s.id === scheduleId)
      ?? weekSlots.find((s) => (s.original_schedule_id ?? s.id) === scheduleId);

  for (const row of specials) {
    const weekDate = weekDates.find((d) => d.dateStr === row.session_date.slice(0, 10));
    const slot = slotFor(row.schedule_id);
    if (!weekDate || !slot || !specialSessionRuns(slot, row.session_date)) {
      hidden.push(row);
      continue;
    }

    const session = resolveSpecialSession(row, slot);
    if (!session.startTime) {
      hidden.push(row);
      continue;
    }

    const item: SpecialCellItem = {
      row,
      kind: specialKindOf(slot),
      slot,
      dow: weekDate.dow,
      dateStr: weekDate.dateStr,
      startTime: session.startTime,
      endTime: session.endTime,
      coachName: session.coachName,
      isGuestCoach: session.isGuestCoach,
      className: slot.class_name || "",
      isPast: weekDate.dateStr < todayYmd,
    };

    // The special card stands in for the session's own card, of either kind.
    coveredSlotIds.add(slot.id);

    const key = cellId(weekDate.dow, session.startTime);
    byCell.set(key, [...(byCell.get(key) || []), item]);
  }

  return { byCell, coveredSlotIds, hidden };
}

/**
 * The colours of a special class's label tag ("Seminar", "Class Takeover") - the orange of the
 * special-class stripe. A kind of session, not a status, so it does not take
 * a status tone; call sites add only size and shape.
 */
export const SPECIAL_CLASS_TAG_CLS = "border border-orange-500/30 bg-orange-500/15 text-orange-500";

/**
 * The same orange, filled - for the member portal's solid tags and a tag laid over a photo, where
 * the translucent one cannot be read.
 */
export const SPECIAL_CLASS_TAG_SOLID_CLS = "bg-orange-500 text-black";

/** A special class's label as plain coloured text (a panel heading, not a tag). */
export const SPECIAL_CLASS_TEXT_CLS = "text-orange-500";
