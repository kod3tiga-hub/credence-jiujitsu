import { supabase } from "@/integrations/supabase/client";
import { convertToWebP } from "@/lib/imageUtils";
import { fetchAllPages } from "@/lib/supabasePaging";
import { galleryCopyPath, sessionPhotoErrorMessage, sessionPhotoKey, sessionPhotoPath, type GalleryCategory } from "@/lib/sessionPhotoRules";
import { isOffline, offlineMessage } from "@/lib/offline";
import { answerLost } from "@/lib/recoveryHelp";
import { reportActionDone, reportActionFailure } from "@/lib/failureLog";

/**
 * Session photos - reads go through RLS (`session_photos`, private bucket `session-photos`),
 * writes only through the SQL functions. See `src/lib/sessionPhotoRules.ts`.
 */

export const SESSION_PHOTOS_BUCKET = "session-photos";
const GALLERY_BUCKET = "gallery-photos";
/** Signed links to a private photo live 5 minutes, like a payment proof. */
const PHOTO_LINK_SECONDS = 300;

export interface SessionPhoto {
  id: string;
  schedule_id: string | null;
  session_date: string;
  class_id: string | null;
  class_name_snapshot: string | null;
  storage_path: string;
  caption: string | null;
  uploaded_by: string | null;
  created_at: string;
  gallery_id: string | null;
  drive_url: string | null;
  storage_removed_at: string | null;
}

/** One session: a live slot, or a deleted slot's leftovers (matched by class, like check-ins). */
export interface PhotoSession {
  scheduleId: string | null;
  date: string;
  classId?: string | null;
  className?: string | null;
}

type Result<T> = { success: true; data: T } | { success: false; error: string };

const COLUMNS = "id, schedule_id, session_date, class_id, class_name_snapshot, storage_path, caption, uploaded_by, created_at, gallery_id, drive_url, storage_removed_at";

export async function fetchSessionPhotos(session: PhotoSession): Promise<SessionPhoto[]> {
  let query = supabase.from("session_photos").select(COLUMNS).eq("session_date", session.date);
  if (session.scheduleId) query = query.eq("schedule_id", session.scheduleId);
  else if (session.classId) query = query.is("schedule_id", null).eq("class_id", session.classId);
  else query = query.is("schedule_id", null).eq("class_name_snapshot", session.className ?? "");
  const { data, error } = await query.order("created_at", { ascending: true }).order("id");
  if (error) throw error;
  return (data as SessionPhoto[]) || [];
}

/**
 * Photo counts per session key (`sessionPhotoKey`) for a date range - Bookings cards and the Per
 * Session Report. Removed photos are hidden by RLS. Page by page: a month of a busy timetable
 * passes the API's per-request row limit.
 */
export async function fetchSessionPhotoCounts(from: string, to: string): Promise<Map<string, number>> {
  const data = await fetchAllPages<Pick<SessionPhoto, "session_date" | "schedule_id" | "class_id" | "class_name_snapshot">>((first, last) =>
    supabase
      .from("session_photos")
      .select("session_date, schedule_id, class_id, class_name_snapshot")
      .gte("session_date", from)
      .lte("session_date", to)
      .order("id")
      .range(first, last),
  );
  const counts = new Map<string, number>();
  data.forEach((p) => {
    const key = sessionPhotoKey(p);
    counts.set(key, (counts.get(key) || 0) + 1);
  });
  return counts;
}

/** Short-lived links for the photos the viewer may read (path → url). */
export async function signSessionPhotos(paths: string[]): Promise<Record<string, string>> {
  if (!paths.length) return {};
  const { data, error } = await supabase.storage.from(SESSION_PHOTOS_BUCKET).createSignedUrls(paths, PHOTO_LINK_SECONDS);
  if (error) throw error;
  const urls: Record<string, string> = {};
  (data || []).forEach((row) => { if (row.path && row.signedUrl) urls[row.path] = row.signedUrl; });
  return urls;
}

const randomName = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

/** A photo to add. `path`: it is already in storage from an earlier try and is not uploaded again. */
export interface PhotoToSend {
  file: File;
  path?: string;
}

/**
 * What became of an upload. `added`: photos now filed on
 * the session. On a failure, `left` is every photo not (known to be) filed - kept for Try again -
 * and `error` the reason: a rule's own wording, the offline refusal, or that they didn't go
 * through. `unclear`: the answer was lost and so was the read that would have told; Try again
 * checks first, so nothing is filed twice.
 */
export type PhotoUploadResult =
  | { success: true; added: number; error?: never; left?: never; unclear?: never }
  | { success: false; error: string; added: number; left: PhotoToSend[]; unclear?: boolean };

export const PHOTOS_NOT_SENT = "The photos didn't go through.";
export const PHOTOS_UNCLEAR = "We couldn't confirm whether the photos went up.";
const NOT_FINISHED_UPLOADING = "A photo did not finish uploading. Try again.";

/** Which of these stored photos are already filed on a session; null when the read failed. */
async function filedPaths(paths: string[]): Promise<Set<string> | null> {
  if (!paths.length) return new Set();
  const { data, error } = await supabase.from("session_photos").select("storage_path").in("storage_path", paths);
  if (error) return null;
  return new Set(((data as { storage_path: string }[]) || []).map((r) => r.storage_path));
}

/**
 * Upload photos to a session: each file is resized to WebP and uploaded into the uploader's own
 * folder, then `add_session_photos` files them all at once. A photo whose upload fails does not
 * stop the others; it comes back in `left`. A file whose record could not be written stays in
 * the private bucket unseen (the archive job clears it) and comes back in `left` with its path,
 * so Try again files it without uploading it again. A failure that is not a rule or offline
 * refusal is recorded in the failure log, once per session until a try files them all.
 */
export async function uploadSessionPhotos(
  userId: string,
  session: { scheduleId: string; date: string },
  photos: PhotoToSend[],
  caption: string | null,
  onProgress?: (done: number, total: number) => void,
): Promise<PhotoUploadResult> {
  const items: PhotoToSend[] = photos.map((p) => ({ ...p }));
  if (isOffline()) return { success: false, error: offlineMessage("photos", true), added: 0, left: items };
  const notPhoto = items.find((p) => !p.file.type.startsWith("image/"));
  if (notPhoto) return { success: false, error: `${notPhoto.file.name} is not a photo.`, added: 0, left: [] };

  const target = `${session.scheduleId}|${session.date}`;
  // Try again after an unclear answer: a stored photo may be filed already.
  const before = await filedPaths(items.flatMap((p) => (p.path ? [p.path] : [])));
  if (!before) {
    reportActionFailure("session-photos.upload", target, undefined);
    return { success: false, error: PHOTOS_UNCLEAR, added: 0, left: items, unclear: true };
  }
  let added = items.filter((p) => p.path && before.has(p.path)).length;
  const todo = items.filter((p) => !(p.path && before.has(p.path)));

  let done = 0;
  /** What went wrong, for the failure log: the filing call's error, else the last upload's. */
  let failure: unknown;
  for (const item of todo) {
    if (!item.path) {
      try {
        const upload = await convertToWebP(item.file, "content");
        const path = sessionPhotoPath(userId, session.date, randomName());
        const { error } = await supabase.storage.from(SESSION_PHOTOS_BUCKET).upload(path, upload, { upsert: false, contentType: upload.type || "image/webp" });
        if (!error) item.path = path;
        else failure = error;
      } catch (e) {
        // stays without a path: kept for Try again
        failure = e;
      }
    }
    onProgress?.(++done, todo.length);
  }

  const stored = todo.filter((p) => p.path);
  let reason = PHOTOS_NOT_SENT;
  let unclear = false;
  let filed = new Set<string>();
  if (stored.length) {
    const paths = stored.map((p) => p.path!);
    const { error } = await supabase.rpc("add_session_photos", {
      p_schedule_id: session.scheduleId,
      p_session_date: session.date,
      p_paths: paths,
      p_caption: caption ?? undefined,
    });
    if (error) failure = error;
    if (!error) filed = new Set(paths);
    else if (answerLost(error)) {
      // The answer was lost: the photos may be filed all the same (one call files all or none).
      const now = await filedPaths(paths);
      if (now) filed = now;
      else unclear = true;
    } else {
      const known = sessionPhotoErrorMessage(error, "");
      if (known) reason = known;
      // A stored file the database could not find: Try again uploads those photos afresh.
      if (known === NOT_FINISHED_UPLOADING) stored.forEach((p) => { p.path = undefined; });
    }
  }
  added += filed.size;
  const left = todo.filter((p) => !(p.path && filed.has(p.path)));
  if (!left.length) {
    reportActionDone("session-photos.upload", target);
    return { success: true, added };
  }
  reportActionFailure("session-photos.upload", target, failure, unclear ? "offline-after-send" : undefined);
  return unclear
    ? { success: false, error: PHOTOS_UNCLEAR, added, left, unclear: true }
    : { success: false, error: reason, added, left };
}

/**
 * Add photos to the public Gallery in one step: each file is copied on the storage server into
 * `gallery-photos/sessions/` (nothing is downloaded), then `publish_session_photos` records the
 * Gallery rows. Photos already in the Gallery are skipped.
 */
export async function publishSessionPhotos(
  photos: SessionPhoto[],
  title: string,
  category: GalleryCategory,
): Promise<Result<number>> {
  const todo = photos.filter((p) => !p.gallery_id && !p.storage_removed_at);
  if (!todo.length) return { success: true, data: 0 };
  try {
    const urls: string[] = [];
    for (const photo of todo) {
      const target = galleryCopyPath(photo.id);
      const { error } = await supabase.storage.from(SESSION_PHOTOS_BUCKET).copy(photo.storage_path, target, { destinationBucket: GALLERY_BUCKET });
      if (error) return { success: false, error: "A photo could not be copied to the Gallery. Please try again." };
      urls.push(supabase.storage.from(GALLERY_BUCKET).getPublicUrl(target).data.publicUrl);
    }
    const { data, error } = await supabase.rpc("publish_session_photos", {
      p_ids: todo.map((p) => p.id),
      p_urls: urls,
      p_title: title,
      p_category: category,
    });
    if (error) return { success: false, error: sessionPhotoErrorMessage(error) };
    return { success: true, data: Number(data) || 0 };
  } catch (e) {
    return { success: false, error: sessionPhotoErrorMessage(e) };
  }
}

export async function removeSessionPhoto(id: string): Promise<Result<null>> {
  const { error } = await supabase.rpc("remove_session_photo", { p_id: id });
  if (error) return { success: false, error: sessionPhotoErrorMessage(error) };
  return { success: true, data: null };
}

/** Members of the session who asked for no photos (Membership T&C media opt-out). */
export async function fetchNoPhotoCount(scheduleId: string, date: string): Promise<number> {
  const { data, error } = await supabase.rpc("coach_session_participants", { p_schedule_id: scheduleId, p_date: date });
  if (error) return 0;
  return ((data as { media_opt_out: boolean | null }[]) || []).filter((r) => r.media_opt_out).length;
}
