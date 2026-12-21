/**
 * Notification and privacy preferences. Stored on the member's own `users`
 * row (`notification_prefs`, `privacy_prefs`) and enforced in the database -
 * `fn_apply_notification_prefs` drops a switched-off notification, the read RPCs hide what privacy
 * hides. These readers apply the same defaults as SQL `notification_pref_on()` /
 * `privacy_setting()`, so the switches show what is enforced.
 */

export type NotificationCategory =
  | "class_reminders"
  | "booking_confirmations"
  | "booking_changes"
  | "schedule_changes"
  | "special_events"
  | "payments"
  | "friends"
  | "training_reminders"
  | "streak_reminders"
  | "shop_news"
  /** News & Events items sent to members. Important ones arrive anyway. */
  | "news_events";

export type PopupMode = "full" | "compact" | "off";

export type NotificationPrefs = Partial<Record<NotificationCategory, boolean>> & { popup_mode?: PopupMode };

export type PrivacyLevel = "friends" | "members" | "only_me";
export type PrivacyItem = "photo" | "belt" | "stats" | "history" | "achievements";

export interface PrivacyPrefs {
  photo?: PrivacyLevel;
  belt?: PrivacyLevel;
  stats?: PrivacyLevel;
  history?: PrivacyLevel;
  achievements?: PrivacyLevel;
  find?: "members" | "none";
  lists?: boolean;
  requests?: boolean;
}

/** On unless switched off; streak reminders start off (SQL `notification_pref_on`). */
export function notificationOn(prefs: NotificationPrefs | null | undefined, key: NotificationCategory): boolean {
  const v = prefs?.[key];
  return typeof v === "boolean" ? v : key !== "streak_reminders";
}

export function popupMode(prefs: NotificationPrefs | null | undefined): PopupMode {
  const m = prefs?.popup_mode;
  return m === "compact" || m === "off" ? m : "full";
}

/** Today's behaviour is the default: photo and belt for all members, training for friends. */
export const PRIVACY_DEFAULTS: Required<PrivacyPrefs> = {
  photo: "members",
  belt: "members",
  stats: "friends",
  history: "friends",
  achievements: "friends",
  find: "members",
  lists: true,
  requests: true,
};

export function privacyOf(prefs: PrivacyPrefs | null | undefined): Required<PrivacyPrefs> {
  return { ...PRIVACY_DEFAULTS, ...(prefs || {}) };
}

export const PRIVACY_LEVEL_LABEL: Record<PrivacyLevel, string> = { friends: "Friends", members: "All members", only_me: "Only me" };
export const FIND_LABEL: Record<"members" | "none", string> = { members: "All members", none: "No one" };

/** Training visibility - the desktop's "Show my progress to friends" switch. */
const PROGRESS_ITEMS: PrivacyItem[] = ["stats", "history", "achievements"];

export function progressVisible(prefs: PrivacyPrefs | null | undefined): boolean {
  const p = privacyOf(prefs);
  return PROGRESS_ITEMS.some((k) => p[k] !== "only_me");
}

/** Switch progress on (friends see it) or off (only you), leaving the other items alone. */
export function withProgressVisible(prefs: PrivacyPrefs | null | undefined, on: boolean): PrivacyPrefs {
  const next: PrivacyPrefs = { ...(prefs || {}) };
  PROGRESS_ITEMS.forEach((k) => {
    next[k] = on ? "friends" : "only_me";
  });
  return next;
}
