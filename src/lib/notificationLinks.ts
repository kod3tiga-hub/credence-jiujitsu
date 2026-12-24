/**
 * Where a notification takes the reader when it is clicked.
 *
 * `notifications.link_to` is filled on insert - by the producer when it knows the
 * page, otherwise by the `trg_set_notification_link` trigger. The inference below
 * mirrors `public.notification_default_link()` and only matters for a row whose
 * link is missing or belongs to the other audience (an admin link is never
 * followed from the member portal, and vice versa).
 */

export type NotificationAudience = "admin" | "member";

export interface LinkableNotification {
  title: string;
  message?: string | null;
  link_to?: string | null;
}

/** Notifications older than this are purged by the `purge-old-notifications` cron job. */
export const NOTIFICATION_RETENTION_DAYS = 14;

function belongsTo(link: string, audience: NotificationAudience): boolean {
  if (!link.startsWith("/") || link.startsWith("//")) return false;
  return audience === "admin"
    ? link === "/admin" || link.startsWith("/admin/")
    : link === "/dashboard" || link.startsWith("/user/");
}

function inferLink(text: string, audience: NotificationAudience): string {
  if (audience === "admin") {
    if (/payment|pembayaran|proof|bukti/.test(text)) return "/admin/memberships/payments";
    if (/order|merch/.test(text)) return "/admin/merch/orders";
    if (/book|cancel|check|class|schedule/.test(text)) return "/admin/bookings";
    if (/member|signed up/.test(text)) return "/admin/members";
    return "/admin/notifications";
  }

  if (/payment|pembayaran|proof|bukti|membership|expir|renew/.test(text)) return "/user/membership";
  if (/order|merch|pickup/.test(text)) return "/user/orders";
  if (/belt|promot|stripe/.test(text)) return "/user/progress";
  if (/book|class|schedule|cancel|check|session/.test(text)) return "/user/schedule";
  if (/welcome/.test(text)) return "/dashboard";
  return "/user/notifications";
}

export function resolveNotificationLink(
  notification: LinkableNotification,
  audience: NotificationAudience,
): string {
  if (notification.link_to && belongsTo(notification.link_to, audience)) {
    return notification.link_to;
  }
  return inferLink(`${notification.title} ${notification.message ?? ""}`.toLowerCase(), audience);
}
