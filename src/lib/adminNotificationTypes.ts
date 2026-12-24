import type { ElementType } from "react";
import {
  AlertTriangle, Bell, Calendar, CalendarClock, CheckCircle2, CreditCard, Handshake, ShoppingBag,
  UserRound, Users,
} from "lucide-react";

/**
 * What an admin notification is about - the type chip, icon and *All Types* filter of the admin
 * Notifications page. These are fact tags, not statuses, so they keep their own
 * colours instead of a `StatusChip` tone.
 */
export type AdminNotificationType =
  | "booking" | "checkin" | "schedule" | "cancellation" | "member" | "coach" | "payment" | "order"
  | "partnership" | "other";

export interface AdminNotificationTypeInput {
  title: string;
  /** Set server-side at insert time (`fn_apply_notification_prefs`). */
  category: string | null;
  /** The `automation_settings` template the notice came from (also set by that trigger). */
  automation_key?: string | null;
}

/**
 * Staff alerts and the welcome notice have no category (they are always sent), so the template
 * they were written from decides - an admin may rename a template's title, never its key.
 *
 */
const AUTOMATION_KEY_TYPE: Record<string, AdminNotificationType> = {
  checkins_pending: "checkin",
  partnership_to_review: "partnership",
  welcome_member: "member",
  competition_claim_to_review: "member",
};

/**
 * `automation_settings.category` (and the SQL fallback `notification_category_for()`)
 * classifies a notification correctly at insert time - e.g. "Membership Activated" is
 * `payments`, not guessed from the word "member" in its title. Prefer it over guessing from
 * the title text.
 */
const CATEGORY_TYPE: Record<string, AdminNotificationType> = {
  payments: "payment",
  booking_confirmations: "booking",
  booking_changes: "booking",
  schedule_changes: "schedule",
  special_events: "schedule",
  class_reminders: "booking",
  training_reminders: "member",
  streak_reminders: "member",
  friends: "member",
  shop_news: "order",
};

/** Keyword fallback for a notification with neither a known template nor a category (admin-only
 *  alerts with no `automation_settings` row, such as "New Member" or "Schedule Deleted", and any
 *  notification sent before `category` existed). Order matters: check the more specific
 *  "membership"/"schedule" words before the generic "member" one, and "cancelled" before
 *  "booking", or "Membership Activated", "Schedule Deleted" and "Booking Cancelled" land in the
 *  wrong bucket. An unknown title is **Other**. */
export function adminNotificationTypeFromTitle(title: string): AdminNotificationType {
  const t = title.toLowerCase();
  // "Check-ins Waiting" - the morning staff alert.
  if (t.includes("check-in")) return "checkin";
  // "Partnership to Review" - a Work With Us inquiry.
  if (t.includes("partnership")) return "partnership";
  // "Low Stock" is the shop's alert.
  if (t.includes("order") || t.includes("stock") || t.includes("🛒")) return "order";
  if (t.includes("membership") || t.includes("payment") || t.includes("pembayaran") || t.includes("📄")) return "payment";
  if (t.includes("schedule") || t.includes("class cancelled") || t.includes("class restored") || t.includes("takeover")) return "schedule";
  // "New Coach" - a coach account is not a member and gets its own type.
  if (t.includes("coach")) return "coach";
  if (t.includes("member") || t.includes("welcome") || t.includes("guardian") || t.includes("🥋")) return "member";
  if (t.includes("cancellation") || t.includes("cancelled")) return "cancellation";
  if (t.includes("booking") || t.includes("booked")) return "booking";
  return "other";
}

export function adminNotificationType(notif: AdminNotificationTypeInput): AdminNotificationType {
  const byKey = notif.automation_key ? AUTOMATION_KEY_TYPE[notif.automation_key] : undefined;
  if (byKey) return byKey;
  const byCategory = notif.category ? CATEGORY_TYPE[notif.category] : undefined;
  if (byCategory) return byCategory;
  return adminNotificationTypeFromTitle(notif.title);
}

export interface AdminNotificationTypeStyle {
  label: string;
  icon: ElementType;
  cardColor: string;
  iconColor: string;
  chipColor: string;
}

/**
 * The admin panel is always dark, so every type uses its light shade (the app sets no `dark`
 * class, so a `dark:` variant never applies). Key order = the *All Types* filter order.
 */
export const ADMIN_NOTIFICATION_TYPES: Record<AdminNotificationType, AdminNotificationTypeStyle> = {
  booking: {
    label: "Booking",
    icon: Calendar,
    cardColor: "bg-zinc-100/10",
    iconColor: "text-zinc-100",
    chipColor: "bg-zinc-100/10 border-zinc-100/30 text-zinc-100",
  },
  checkin: {
    label: "Check-in",
    icon: CheckCircle2,
    cardColor: "bg-green-400/10",
    iconColor: "text-green-400",
    chipColor: "bg-green-400/10 border-green-400/30 text-green-400",
  },
  schedule: {
    label: "Schedule",
    icon: CalendarClock,
    cardColor: "bg-sky-300/10",
    iconColor: "text-sky-300",
    chipColor: "bg-sky-300/10 border-sky-300/30 text-sky-300",
  },
  cancellation: {
    label: "Cancellation",
    icon: AlertTriangle,
    cardColor: "bg-red-400/10",
    iconColor: "text-red-400",
    chipColor: "bg-red-400/10 border-red-400/30 text-red-400",
  },
  member: {
    label: "Member",
    icon: Users,
    cardColor: "bg-emerald-500/10",
    iconColor: "text-emerald-400",
    chipColor: "bg-emerald-500/10 border-emerald-500/30 text-emerald-400",
  },
  coach: {
    label: "Coach",
    icon: UserRound,
    cardColor: "bg-teal-500/10",
    iconColor: "text-teal-400",
    chipColor: "bg-teal-500/10 border-teal-500/30 text-teal-400",
  },
  payment: {
    label: "Payment",
    icon: CreditCard,
    cardColor: "bg-amber-500/10",
    iconColor: "text-amber-400",
    chipColor: "bg-amber-500/10 border-amber-500/30 text-amber-400",
  },
  order: {
    label: "Order",
    icon: ShoppingBag,
    cardColor: "bg-violet-500/10",
    iconColor: "text-violet-300",
    chipColor: "bg-violet-500/10 border-violet-500/30 text-violet-300",
  },
  partnership: {
    label: "Partnership",
    icon: Handshake,
    cardColor: "bg-pink-300/10",
    iconColor: "text-pink-300",
    chipColor: "bg-pink-300/10 border-pink-300/30 text-pink-300",
  },
  other: {
    label: "Other",
    icon: Bell,
    cardColor: "bg-muted/40",
    iconColor: "text-muted-foreground",
    chipColor: "bg-muted/40 border-border text-muted-foreground",
  },
};

export const ADMIN_NOTIFICATION_TYPE_ORDER = Object.keys(ADMIN_NOTIFICATION_TYPES) as AdminNotificationType[];
