/**
 * Session photos: documentation photos of a class session, added by
 * the coach teaching it or by staff, shown on the session in Bookings and the coach portal, and
 * copied into the public Gallery in one step. The database is the authority
 * (`add_session_photos`, `publish_session_photos`, `remove_session_photo`); these rules only
 * decide what the screen offers.
 */

/** Photos one session may hold. */
export const SESSION_PHOTO_LIMIT = 30;
/** Photos can be added from this many minutes before the start (like check-in). */
export const SESSION_PHOTO_OPENS_BEFORE_MIN = 30;
/** A coach adds photos up to this many days after the session; staff have no limit. */
export const SESSION_PHOTO_COACH_DAYS = 7;
/**
 * How long a photo stays in the system once it has a copy in Google Drive. Until the
 * Drive archive is switched on nothing is removed - a photo is never lost before it is archived.
 */
export const SESSION_PHOTO_RETENTION_DAYS = 30;

/** Gallery categories (the `gallery.category` CHECK). */
export const GALLERY_CATEGORIES = ["training", "academy", "kids", "competition", "event"] as const;
export type GalleryCategory = (typeof GALLERY_CATEGORIES)[number];
export const DEFAULT_GALLERY_CATEGORY: GalleryCategory = "training";

const DAY_MS = 86_400_000;
const ymdUtc = (ymd: string) => Date.parse(`${ymd}T00:00:00Z`);
const daysBetween = (from: string, to: string) => Math.round((ymdUtc(to) - ymdUtc(from)) / DAY_MS);
const toMin = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
};

export type UploadState = { ok: true; reason?: undefined } | { ok: false; reason: string };

/**
 * Whether photos can be added to a session now (Jakarta date + minutes). Mirrors the time rules
 * of `add_session_photos`.
 */
export function sessionPhotoUploadState(args: {
  staff: boolean;
  sessionDate: string;
  start: string;
  today: string;
  nowMin: number;
  count: number;
}): UploadState {
  const { staff, sessionDate, start, today, nowMin, count } = args;
  const dayDiff = daysBetween(sessionDate, today);
  const beforeStart = dayDiff < 0 || (dayDiff === 0 && nowMin < toMin(start) - SESSION_PHOTO_OPENS_BEFORE_MIN);
  if (beforeStart) return { ok: false, reason: "Photos can be added once the session is about to start." };
  if (!staff && dayDiff > SESSION_PHOTO_COACH_DAYS) return { ok: false, reason: "Photos can be added up to 7 days after the session." };
  if (count >= SESSION_PHOTO_LIMIT) return { ok: false, reason: "A session can hold at most 30 photos." };
  return { ok: true };
}

/** How many more photos fit in the session. */
export const photosLeft = (count: number) => Math.max(0, SESSION_PHOTO_LIMIT - count);

/** The Gallery title offered by default: "Adults Gi · 13 Oct 2026". */
/** The photo viewer's caption: "Adults Gi · Mon 6 Oct 19:00" (`start` is "HH:MM", may be empty). */
export function sessionPhotoViewerTitle(className: string | null | undefined, sessionDate: string, start?: string | null): string {
  const date = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short" })
    .format(new Date(`${sessionDate}T12:00:00Z`))
    .replace(",", "")
    .replace(/\bSept\b/, "Sep");
  const time = (start || "").slice(0, 5);
  return [(className || "Training session").trim(), [date, time].filter(Boolean).join(" ")].join(" · ");
}

export function defaultGalleryTitle(className: string | null | undefined, sessionDate: string): string {
  const date = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", day: "numeric", month: "short", year: "numeric" })
    .format(new Date(`${sessionDate}T12:00:00Z`))
    .replace(/\bSept\b/, "Sep");
  return `${(className || "Training session").trim()} · ${date}`.slice(0, 120);
}

/** Where a photo's Gallery copy is written (`publish_session_photos` checks the prefix). */
export const galleryCopyPath = (photoId: string, stamp: number = Date.now()) => `sessions/${photoId}-${stamp}.webp`;

/** Where an uploaded photo is stored: `<uploader>/<session date>/<random>.webp`. */
export const sessionPhotoPath = (userId: string, sessionDate: string, random: string) => `${userId}/${sessionDate}/${random}.webp`;

/** Count key for a session, the same key Bookings uses for its By Class cards. */
export function sessionPhotoKey(p: { session_date: string; schedule_id: string | null; class_id?: string | null; class_name_snapshot?: string | null }): string {
  return p.schedule_id ? `${p.session_date}__${p.schedule_id}` : `${p.session_date}__class__${p.class_id || p.class_name_snapshot || ""}`;
}

/** Who may remove a photo: the coach who added it, or an admin (never a moderator). */
export function canRemoveSessionPhoto(photo: { uploaded_by: string | null }, viewer: { userId: string | null; isAdmin: boolean; isCoach: boolean }): boolean {
  if (viewer.isAdmin) return true;
  return viewer.isCoach && !!viewer.userId && photo.uploaded_by === viewer.userId;
}

/** Sentences the session-photo functions raise; anything else falls back to a generic line. */
export const SERVER_SESSION_PHOTO_MESSAGES = [
  "Sign in to add session photos.",
  "Only the coach teaching this session or staff can add its photos.",
  "That class session does not exist.",
  "That session does not run on this date.",
  "Photos can be added once the session is about to start.",
  "Photos can be added up to 7 days after the session.",
  "Choose at least one photo.",
  "A session can hold at most 30 photos.",
  "That photo does not belong to you.",
  "A photo did not finish uploading. Try again.",
  "Sign in to add photos to the Gallery.",
  "That Gallery category does not exist.",
  "The title can be at most 120 characters.",
  "That photo no longer exists.",
  "Only the coach teaching this session or staff can add its photos to the Gallery.",
  "The Gallery copy of a photo is missing. Try again.",
  "Only the coach who added this photo or an admin can remove it.",
] as const;

export function sessionPhotoErrorMessage(error: unknown, fallback = "Something went wrong. Please try again."): string {
  const message = error && typeof error === "object" && "message" in error ? String((error as { message: unknown }).message) : "";
  return (SERVER_SESSION_PHOTO_MESSAGES as readonly string[]).includes(message) ? message : fallback;
}
