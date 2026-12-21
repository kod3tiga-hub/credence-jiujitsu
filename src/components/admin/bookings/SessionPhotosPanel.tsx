import { useState } from "react";
import { Camera, ChevronDown, ChevronUp } from "lucide-react";
import { SessionPhotosSection } from "@/components/shared/SessionPhotosSection";
import { useSessionPhotos } from "@/hooks/useSessionPhotos";

/**
 * Session photos inside the selected session in Bookings: the photos
 * the coach or staff added, with Add photos, Add to Gallery and Remove. Collapsible like the
 * Coach Check-in panel; the header carries the count.
 */
export default function SessionPhotosPanel({ scheduleId, occurrenceDate, start, classId = null, className }: {
  scheduleId: string | null;
  occurrenceDate: string;
  /** "HH:MM" - photos can be added from 30 minutes before. */
  start: string;
  classId?: string | null;
  className: string;
}) {
  const [open, setOpen] = useState(false);
  const { data: photos = [] } = useSessionPhotos({ scheduleId, date: occurrenceDate, classId, className });
  const count = photos.filter((p) => !p.storage_removed_at).length;

  return (
    <div className="border-t border-border">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center justify-between px-4 py-3 text-sm font-medium transition-colors hover:bg-muted/30"
      >
        <span className="flex items-center gap-2">
          <Camera className="h-3.5 w-3.5 text-muted-foreground" />
          Session Photos
          <span className="rounded-full bg-muted px-1.5 py-0.5 text-[10px] font-semibold leading-none text-muted-foreground">{count}</span>
        </span>
        {open ? <ChevronUp className="h-3.5 w-3.5 text-muted-foreground" /> : <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />}
      </button>
      {open && (
        <div className="px-4 pb-4">
          <SessionPhotosSection
            variant="admin"
            canAdd={!!scheduleId}
            collapsedTitle
            target={{ scheduleId, date: occurrenceDate, start, classId, className }}
          />
        </div>
      )}
    </div>
  );
}
