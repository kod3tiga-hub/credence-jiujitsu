import { useEffect, useMemo } from "react";
import { RecoveryBox } from "@/components/shared/RecoveryBox";
import { mediumDate } from "@/lib/portalFormat";
import { cn } from "@/lib/utils";
import { PHOTOS_NOT_SENT, type PhotoToSend } from "@/services/sessionPhotos/sessionPhotos";

/**
 * The recovery message of a session-photo upload that failed. It stays in the Session photos section - the coach class page and the Bookings
 * panel - with the photos that didn't go up shown small, how many did, and Try again, which
 * sends only those. Every sentence is only what `uploadSessionPhotos` knows.
 */

/** Photos that didn't go up, kept on screen for Try again. */
export interface PendingUpload {
  left: PhotoToSend[];
  /** Photos of this pick already filed on the session (they show in the grid). */
  added: number;
  total: number;
  error: string;
  unclear: boolean;
}

export function photoUploadFailureMessage({ left, added, total, error, unclear }: PendingUpload): { title: string; safety: string; reason: string | null } {
  const n = left.length;
  const kept = n === 1 ? "photo is" : "photos are";
  if (unclear)
    return {
      title: "We couldn't confirm the photos went up",
      safety: `The connection dropped before the answer came back. Your ${kept} kept here — Try again is safe: a photo that already went up won't be added twice.`,
      reason: null,
    };
  if (added > 0)
    return {
      title: `${added} of ${total} photos were added`,
      safety: `They're with the session's photos below. The other ${n === 1 ? "photo is" : `${n} photos are`} kept here — Try again sends only ${n === 1 ? "that one" : "those"}.`,
      reason: error === PHOTOS_NOT_SENT ? null : error,
    };
  return { title: error, safety: `Your ${kept} kept here — nothing was added to the session.`, reason: null };
}

/** Small previews of the kept photos; their object URLs are released when they leave. */
function KeptPhotos({ photos, tile }: { photos: PhotoToSend[]; tile: string }) {
  const urls = useMemo(() => photos.map((p) => URL.createObjectURL(p.file)), [photos]);
  useEffect(() => () => urls.forEach((u) => URL.revokeObjectURL(u)), [urls]);
  return (
    <div className="grid grid-cols-5 gap-1.5" aria-label={`${photos.length} photo${photos.length === 1 ? "" : "s"} not added yet`}>
      {urls.map((u, i) => (
        <img key={u} src={u} alt={photos[i].file.name} className={cn("aspect-square w-full rounded-lg object-cover", tile)} />
      ))}
    </div>
  );
}

export function PhotoUploadFailureBox({ variant, pending, target, sub, tile, onRetry }: {
  variant: "portal" | "admin";
  pending: PendingUpload;
  target: { className: string; date: string; start: string };
  /** The section's own caption and tile classes, so the box matches its surface. */
  sub: string;
  tile: string;
  onRetry: () => unknown;
}) {
  const { title, safety, reason } = photoUploadFailureMessage(pending);
  const details = (
    <div className="flex flex-col gap-2">
      {reason && <p className={cn(sub, "m-0")}>{reason}</p>}
      <KeptPhotos photos={pending.left} tile={tile} />
    </div>
  );
  if (variant === "portal")
    return (
      <RecoveryBox
        surface="portal"
        kind="action"
        title={title}
        safety={safety}
        details={details}
        help={{ problem: "I couldn't add session photos in the app", page: "Class details", classTitle: target.className, date: `${mediumDate(target.date)}, ${target.start}` }}
        onRetry={onRetry}
      />
    );
  // Staff: Copy details carries the sentence on screen - the service keeps no raw error text.
  return <RecoveryBox surface="admin" kind="action" title={title} safety={safety} details={details} error={pending.error} onRetry={onRetry} />;
}
