import { TAG_TONE } from "@/components/portal/portalTheme";
import { statusToneColor, type StatusTone } from "@/lib/statusTone";

/**
 * What kind of update a notification is, for the Notifications page's tag and its "Important"
 * filter. Notifications carry only a title and a message, so the kind is read from the titles the
 * database producers write (the same keyword approach as SQL `notification_default_link`); anything
 * else is an ordinary notification with no tag.
 *
 * - Schedule changes are sent only to members booked on that session, so they read "Your booking
 *   changed" (`booked`).
 * - A cancellation is red, like a denied payment: a session cancelled or deleted by the academy is
 *   "Class cancelled" (`cancelled`, important), and a plain "Booking Cancelled" is "Booking
 *   cancelled" (`bookingoff`). That one is sent for a member's own cancel too, so it is coloured
 *   but never important - no pop-up for the member's own action. A staff cancel has its own
 *   templates: *Booking Cancelled by the Academy* (`academyoff`, important - the member did not see
 *   it coming) and *Booking Cancelled* "As you asked, …" (`bookingoff`, the member asked for it).
 * - An approved or recorded payment, and a denied proof, are `payok` / `payno`.
 * - A new special class (`category = 'special_events'`) is "Special event".
 * - A new or cancelled invoice is "New invoice" / "Invoice cancelled" (red): the member has to act
 *   on the first, and must know about the second.
 * - Shop orders: a paid transfer order and a desk order made ready are "Ready for pickup" (sky -
 *   the member collects it); a denied order proof is the same "Payment not accepted" as a
 *   membership proof; an order the academy cancelled, or one that expired, is red. The member's own
 *   order and shop news (new product, sale, back in stock) carry no tag - they are not something to
 *   act on.
 * - Guardian links: a parent's own add is "Waiting for verification" (amber - the
 *   academy acts next), a verified link "Guardian verified" (green), a rejected one "Guardian not
 *   verified" (red). The waiting notice answers the parent's own action, so like a plain booking
 *   cancellation it is coloured but never important.
 * - News & Events: an item sent as **Important** (`news_important`) is "Important update" and opens
 *   the pop-up - sage like a special event, an announcement rather than a status. An ordinary *Send
 *   to members* notice (`news_published`, category News & events) carries no tag.
 *
 * Admins can rename a template, so a notification's `automation_key` decides first and the title is
 * only the fallback for rows without one.
 */

export type NotificationKind =
  | "booked"
  | "cancelled"
  | "bookingoff"
  | "academyoff"
  | "payok"
  | "payno"
  | "special"
  | "invoice"
  | "invoiceoff"
  | "pickup"
  | "ordercancelled"
  | "orderexpired"
  | "guardianwait"
  | "guardianok"
  | "guardianno"
  | "news";

export interface NotificationTag {
  kind: NotificationKind;
  tag: string;
  /** Text colour of the tag (desktop) and the pill's ink and fill (phone). */
  color: string;
  bg: string;
  /** Shown in the "Important" tab and the important-update pop-up. */
  important: boolean;
}

const BOOKING_CHANGE_TITLES = [
  "schedule changed",
  "schedule change",
  "schedule update",
  "class restored",
  "class time changed",
  "coach changed",
];

const CLASS_CANCELLED_TITLES = ["class cancelled", "class cancelled today", "session cancelled"];

/** Templates whose kind is fixed, whatever title an admin gave them (`notifications.automation_key`). */
const KIND_BY_AUTOMATION: Record<string, NotificationKind> = {
  booking_schedule_removed: "cancelled",
  booking_session_cancelled: "cancelled",
  booking_cancelled: "bookingoff",
  booking_cancelled_by_academy: "academyoff",
  booking_cancelled_on_request: "bookingoff",
  payment_approved: "payok",
  payment_recorded: "payok",
  payment_denied: "payno",
  special_class_announced: "special",
  invoice_created: "invoice",
  invoice_cancelled: "invoiceoff",
  package_request_declined: "invoiceoff",
  package_request_cancelled: "invoiceoff",
  shop_payment_verified: "pickup",
  shop_order_ready: "pickup",
  shop_payment_denied: "payno",
  shop_order_cancelled: "ordercancelled",
  shop_order_expired: "orderexpired",
  guardian_link_requested: "guardianwait",
  guardian_verified: "guardianok",
  guardian_rejected: "guardianno",
  news_important: "news",
};

/** A tag in a status tone (colour = who acts next): its ink and its 10 % fill. */
const toned = (tone: StatusTone) => ({ color: statusToneColor(tone), bg: statusToneColor(tone, 0.1) });

const TAGS: Record<NotificationKind, NotificationTag> = {
  // The member should look at a changed booking and pay a new invoice.
  booked: { kind: "booked", tag: "Your booking changed", ...toned("info"), important: true },
  cancelled: { kind: "cancelled", tag: "Class cancelled", ...toned("error"), important: true },
  bookingoff: { kind: "bookingoff", tag: "Booking cancelled", ...toned("error"), important: false },
  academyoff: { kind: "academyoff", tag: "Booking cancelled", ...toned("error"), important: true },
  payok: { kind: "payok", tag: "Payment verified", ...toned("success"), important: true },
  payno: { kind: "payno", tag: "Payment not accepted", ...toned("error"), important: true },
  // An announcement, not a status - the brand sage.
  special: { kind: "special", tag: "Special event", color: TAG_TONE.accent.c, bg: TAG_TONE.accent.bg, important: true },
  invoice: { kind: "invoice", tag: "New invoice", ...toned("info"), important: true },
  invoiceoff: { kind: "invoiceoff", tag: "Invoice cancelled", ...toned("error"), important: true },
  pickup: { kind: "pickup", tag: "Ready for pickup", ...toned("info"), important: true },
  ordercancelled: { kind: "ordercancelled", tag: "Order cancelled", ...toned("error"), important: true },
  orderexpired: { kind: "orderexpired", tag: "Order expired", ...toned("error"), important: true },
  guardianwait: { kind: "guardianwait", tag: "Waiting for verification", ...toned("warning"), important: false },
  guardianok: { kind: "guardianok", tag: "Guardian verified", ...toned("success"), important: true },
  guardianno: { kind: "guardianno", tag: "Guardian not verified", ...toned("error"), important: true },
  news: { kind: "news", tag: "Important update", color: TAG_TONE.accent.c, bg: TAG_TONE.accent.bg, important: true },
};

type TaggableNotification = {
  title: string | null | undefined;
  category?: string | null;
  automation_key?: string | null;
};

export function notificationTag(n: TaggableNotification): NotificationTag | null {
  const byTemplate = n.automation_key ? KIND_BY_AUTOMATION[n.automation_key] : undefined;
  if (byTemplate) return TAGS[byTemplate];
  const t = (n.title || "").trim().toLowerCase();
  if (!t) return null;
  if (n.category === "special_events") return TAGS.special;
  if (CLASS_CANCELLED_TITLES.includes(t)) return TAGS.cancelled;
  if (BOOKING_CHANGE_TITLES.includes(t)) return TAGS.booked;
  if (t === "booking cancelled") return TAGS.bookingoff;
  if (t === "payment approved" || t === "payment recorded") return TAGS.payok;
  if (t === "payment proof denied") return TAGS.payno;
  if (t === "new invoice") return TAGS.invoice;
  if (t === "invoice cancelled") return TAGS.invoiceoff;
  return null;
}

/** The pop-up's button: where the update leads. */
export function notificationCta(kind: NotificationKind): string {
  if (kind === "booked" || kind === "cancelled" || kind === "bookingoff" || kind === "academyoff") return "View My Booking";
  if (kind === "special") return "View Class";
  if (kind === "payok") return "View Membership";
  if (kind === "invoice" || kind === "invoiceoff") return "View Invoice";
  if (kind === "pickup" || kind === "ordercancelled" || kind === "orderexpired") return "View Order";
  if (kind === "guardianwait" || kind === "guardianok" || kind === "guardianno") return "View Family";
  if (kind === "news") return "Read More";
  return "Upload Again";
}

/**
 * A "Special event" update whose session date is before `today` (YYYY-MM-DD, Jakarta). The
 * producer links to `/user/book-class?date=<date>&session=<id>`, so the date is read from
 * there; an update without one is never treated as past.
 */
export function isPastSpecialEvent(
  n: TaggableNotification & { link_to?: string | null },
  today: string,
): boolean {
  if (notificationTag(n)?.kind !== "special") return false;
  const query = (n.link_to || "").split("?")[1];
  const date = query ? new URLSearchParams(query).get("date") : null;
  return !!date && /^\d{4}-\d{2}-\d{2}$/.test(date) && date < today;
}

/** The "Important" tab and the pop-up: every tagged update except a cancel the member made or asked for. */
export const isImportantNotification = (n: TaggableNotification) => notificationTag(n)?.important === true;
