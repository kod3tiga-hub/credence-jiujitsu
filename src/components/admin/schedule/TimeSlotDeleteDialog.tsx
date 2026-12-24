import { cn } from "@/lib/utils";
import { STATUS_TONE_NOTE_CLASS } from "@/lib/statusTone";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Trash2 } from "lucide-react";
import { useAuthContext } from "@/contexts/AuthContext";
import { MEMBERS_SEE_REASON } from "@/lib/cancelReasons";
import CancelReasonPicker from "@/components/admin/cancelReasons/CancelReasonPicker";
import { useReasonPick, type ReasonAnswer } from "@/components/admin/cancelReasons/useReasonPrompt";
import { deleteTimeSlotBookingNotice } from "./scheduleDeleteCopy";

interface Props {
  open: boolean;
  time: string;
  classCount: number;
  /** Bookings the delete will cancel (count_cancellable_schedule_bookings); null = counting. */
  bookingCount: number | null;
  /** The count could not be read - the warning is shown without a number. */
  countFailed?: boolean;
  deleting: boolean;
  onOpenChange: (open: boolean) => void;
  /** `reason`: why, when the row's classes hold upcoming bookings; null otherwise. */
  onConfirm: (reason: ReasonAnswer | null) => void;
}

export default function TimeSlotDeleteDialog({
  open,
  time,
  classCount,
  bookingCount,
  countFailed = false,
  deleting,
  onOpenChange,
  onConfirm,
}: Props) {
  const { isAdmin } = useAuthContext();
  // One reason for every class in the row, needed when the delete cancels bookings.
  const needsReason = open && classCount > 0 && bookingCount !== null && (countFailed || bookingCount > 0);
  const reason = useReasonPick("slot", open ? time : null, needsReason, needsReason);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md w-full flex flex-col rounded-3xl sm:rounded-3xl p-0 gap-0 max-h-[90vh] overflow-hidden">
        <DialogHeader className="px-6 pt-6 pb-4 shrink-0">
          <DialogTitle className="text-2xl font-black tracking-wider">
            <span className="text-muted-foreground/50">DELETE</span>{" "}
            <span className="text-foreground">TIME SLOT</span>
          </DialogTitle>
        </DialogHeader>

        <div data-help="schedule-time-delete-text" className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
          <div>
            {classCount > 0 ? (
              <p className="text-sm text-muted-foreground">
                This permanently deletes{" "}
                <strong className="text-foreground">{classCount}</strong> recurring class
                {classCount === 1 ? "" : "es"} scheduled at{" "}
                <strong className="text-foreground">{time}</strong>.
              </p>
            ) : (
              <p className="text-sm text-muted-foreground">
                This removes the empty <strong className="text-foreground">{time}</strong> row.
              </p>
            )}
            {classCount > 0 && bookingCount === null && (
              <p className="mt-3 text-xs text-muted-foreground">Checking upcoming bookings...</p>
            )}
            {classCount > 0 && bookingCount !== null && (countFailed || bookingCount > 0) && (
              <p className={cn("mt-3", STATUS_TONE_NOTE_CLASS.warning)}>
                {deleteTimeSlotBookingNotice(countFailed ? null : bookingCount)}
              </p>
            )}
          </div>
          {needsReason && (
            <CancelReasonPicker
              context="slot"
              value={reason.pick}
              onChange={reason.setPick}
              isAdmin={isAdmin}
              memberLine={MEMBERS_SEE_REASON}
              helpPrefix="schedule-time-delete"
              noteId="schedule-time-delete-note"
            />
          )}
        </div>

        <DialogFooter className="px-6 py-4 border-t border-border/60 shrink-0 flex flex-row items-center justify-end gap-2">
          <button
            type="button"
            disabled={deleting}
            onClick={() => onOpenChange(false)}
            className="rounded-xl bg-card border border-border px-4 py-2 text-sm font-semibold text-foreground hover:border-accent/50 transition-colors disabled:opacity-50 disabled:pointer-events-none"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={deleting || (classCount > 0 && bookingCount === null) || (needsReason && !reason.ready)}
            data-help="schedule-time-delete-confirm"
            onClick={() => onConfirm(needsReason ? reason.answer() : null)}
            className="rounded-xl bg-destructive px-4 py-2 text-sm font-semibold text-destructive-foreground hover:bg-destructive/90 transition-colors flex items-center gap-2 disabled:opacity-50 disabled:pointer-events-none"
          >
            <Trash2 className="w-4 h-4" />
            {deleting ? "Deleting..." : "Delete Time Slot"}
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
