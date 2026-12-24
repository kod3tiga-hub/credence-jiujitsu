import { canAccessAdminPath } from "@/lib/adminAccess";
import { parseYmd } from "@/lib/format";

/**
 * Record links:
 * an admin row that shows a record whose parent has its own page opens that page. This file knows
 * the address of each parent type and who may open it; `RecordLink` / `RecordRowLink` draw the link.
 *
 * Parents that get a link: member (child included), coach, session, invoice (and a package
 * request, decided beside the invoices), merch order, competition, staff account. Package, class, product and location are settings with no page
 * per record, so they stay plain text.
 */
export type RecordTarget =
  /**
   * An account id, or a child's `members.id` (a child has no account; its page is keyed by that id).
   * `tab` opens one of Member Detail's tabs (e.g. a guardian's `family`).
   */
  | { type: "member"; id: string | null | undefined; tab?: string }
  | { type: "coach"; id: string | null | undefined }
  /** One session = the Bookings page opened on a date and slot; see `sessionPath`. */
  | { type: "session"; date: string | null | undefined; scheduleId?: string | null; classId?: string | null }
  | { type: "invoice"; id: string | null | undefined }
  /** Opens on the Payments page's Package Requests panel, highlighted. */
  | { type: "package-request"; id: string | null | undefined }
  | { type: "merch-order"; id: string | null | undefined }
  | { type: "competition"; id: string | null | undefined }
  | { type: "staff"; id: string | null | undefined };

export type RecordViewer = { isModerator: boolean; permissions?: string[] | null };

/** URL params that name the session Bookings opens on (besides `date`). */
export const SESSION_SCHEDULE_PARAM = "schedule_id";
export const SESSION_CLASS_PARAM = "class_id";

/** What Bookings reads out of an address to find one session. */
export interface SessionAddress {
  date: string;
  scheduleId: string | null;
  classId: string | null;
}

/**
 * The key of a session's card on Bookings (`buildClassGroups`): a weekly or one-time slot is
 * `<date>__<schedule_id>`; a class added for one date (an "added" override, no slot row) is
 * `<date>__class__<class_id>`. Null when the address names neither.
 */
export function sessionGroupKey(address: Pick<SessionAddress, "date" | "scheduleId" | "classId">): string | null {
  if (!address.date) return null;
  if (address.scheduleId) return `${address.date}__${address.scheduleId}`;
  if (address.classId) return `${address.date}__class__${address.classId}`;
  return null;
}

/** The session named by a Bookings address, or null when it names none. */
export function sessionFromSearch(params: URLSearchParams): SessionAddress | null {
  const date = params.get("date");
  const scheduleId = params.get(SESSION_SCHEDULE_PARAM);
  const classId = scheduleId ? null : params.get(SESSION_CLASS_PARAM);
  if (!date || (!scheduleId && !classId)) return null;
  return { date, scheduleId, classId };
}

/**
 * Every way of opening a session produces one of these: a weekly slot on a date, a slot
 * changed for one date (the weekly slot's id), a one-time slot (its own id) or a class added for
 * one date (its class id). Null without a date or an id to tell the slot apart.
 */
export function sessionPath(session: { date: string | null | undefined; scheduleId?: string | null; classId?: string | null }): string | null {
  const address = session.date && session.scheduleId
    ? `${SESSION_SCHEDULE_PARAM}=${encodeURIComponent(session.scheduleId)}`
    : session.date && session.classId
      ? `${SESSION_CLASS_PARAM}=${encodeURIComponent(session.classId)}`
      : null;
  if (!session.date || !address) return null;
  return `/admin/bookings?date=${session.date}&${address}&view=by_class`;
}

/**
 * History state a report row hands to Member Detail, so its back button says *Back to Report*
 * (`MemberDetail`'s `fromReport`). The browser's own Back works either way.
 */
export const FROM_REPORT_STATE = { fromReport: true } as const;

const enc = encodeURIComponent;

/**
 * The address of a record's own page, or null when the row has no id to open (a guest without an
 * account, a deleted record). Permission is `canOpenRecord()`'s job, not this one's.
 */
export function recordPath(target: RecordTarget): string | null {
  switch (target.type) {
    case "session":
      return sessionPath(target);
    case "member":
      if (!target.id) return null;
      return `/admin/members/${enc(target.id)}${target.tab ? `?tab=${enc(target.tab)}` : ""}`;
    case "coach":
      return target.id ? `/admin/coaches/${enc(target.id)}` : null;
    case "invoice":
      return target.id ? `/admin/memberships/payments?invoice=${enc(target.id)}` : null;
    case "package-request":
      return target.id ? `/admin/memberships/payments?tab=invoices&requests=pending&request=${enc(target.id)}` : null;
    case "merch-order":
      return target.id ? `/admin/merch/orders?order=${enc(target.id)}` : null;
    case "competition":
      return target.id ? `/admin/news?competition=${enc(target.id)}` : null;
    case "staff":
      return target.id ? `/admin/access-management/${enc(target.id)}` : null;
  }
}

/**
 * Where the link goes for this viewer, or null - the row then shows plain text, never a link that
 * ends in a refusal or an empty page: the id is missing, or a moderator lacks the page.
 */
export function openableRecordPath(target: RecordTarget, viewer: RecordViewer): string | null {
  const path = recordPath(target);
  return path && canAccessAdminPath(path, viewer) ? path : null;
}

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "Tue 4 Nov" - a session's day in the Bookings marker. Pure string work, so no timezone shifts the day. */
export function sessionDayLabel(ymd: string): string {
  const date = parseYmd(ymd);
  return `${WEEKDAYS[date.getDay()]} ${date.getDate()} ${MONTHS[date.getMonth()]}`;
}

/** "Adults Gi · Wed 4 Nov · 19:00" - a session card, as the Bookings marker names it. */
export function sessionMarkerLabel(group: { class_name: string; occurrence_date: string; class_time: string }): string {
  const start = group.class_time.split(" - ")[0]?.trim();
  return [group.class_name, sessionDayLabel(group.occurrence_date), start].filter(Boolean).join(" · ");
}

/**
 * What the Bookings marker says for the session its address names: nothing without a session;
 * its label once its card is there; "no longer exists" once the days are loaded and the card is not
 * (a deleted slot, a wrong id) - never a silent fallback to another class.
 */
export function sessionMarker(
  address: SessionAddress | null,
  groups: readonly { key: string; class_name: string; occurrence_date: string; class_time: string }[],
  loaded: boolean,
): { missing: false; label: string | null } | { missing: true } | null {
  const key = address ? sessionGroupKey(address) : null;
  if (!key) return null;
  const group = groups.find((g) => g.key === key);
  if (group) return { missing: false, label: sessionMarkerLabel(group) };
  return loaded ? { missing: true } : { missing: false, label: null };
}

/**
 * The coach a displayed name stands for, when the row carries a name and no id (a booking's coach
 * snapshot, the Bookings drawer): the one coach whose `full_name` or `name` matches, ignoring case
 * and spacing. Null for no match or for two coaches with the same name - plain text, never a guess.
 */
export function coachIdByName(
  coaches: readonly { id: string; full_name: string | null; name?: string | null }[],
  displayName: string | null | undefined,
): string | null {
  const wanted = displayName?.trim().toLowerCase();
  if (!wanted) return null;
  const matches = coaches.filter((c) => [c.full_name, c.name].some((n) => n?.trim().toLowerCase() === wanted));
  return matches.length === 1 ? matches[0].id : null;
}

/** What `accountRecordTarget()` needs to tell an account apart. Null while a list is still loading. */
export interface AccountDirectory {
  /** An account → its `coaches.id`, for a coach's account. */
  coachIdOf: (accountId: string) => string | null;
  /** Every staff account (admins and sub-admins, `get_staff_account_ids()`). */
  staffIds: ReadonlySet<string> | null;
  /** The sub-admins (`admin_managed_accounts`): the only staff with a page of their own. */
  managedStaffIds: ReadonlySet<string> | null;
}

/**
 * The page a name that stands for an account opens (the Activity Log's User and By,
 * App Problems, notification recipients): a coach → Coach Detail, a sub-admin → their staff page,
 * a full admin → none (no page of their own), anyone else → Member Detail. Null while the staff
 * list is unknown, so a staff name never links to Member Detail by mistake.
 */
export function accountRecordTarget(accountId: string | null | undefined, directory: AccountDirectory): RecordTarget | null {
  if (!accountId) return null;
  const coachId = directory.coachIdOf(accountId);
  if (coachId) return { type: "coach", id: coachId };
  if (!directory.staffIds) return null;
  if (directory.staffIds.has(accountId)) {
    return directory.managedStaffIds?.has(accountId) ? { type: "staff", id: accountId } : null;
  }
  return { type: "member", id: accountId };
}
