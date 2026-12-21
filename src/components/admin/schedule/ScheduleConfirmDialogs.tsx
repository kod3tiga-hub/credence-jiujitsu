import { cn } from "@/lib/utils";
import { STATUS_TONE_NOTE_CLASS } from "@/lib/statusTone";
import { Dispatch, SetStateAction } from "react";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from "@/components/ui/dialog";
import { format } from "date-fns";
import { Trash2, ArrowRightLeft, RotateCcw } from "lucide-react";
import { parseYmd } from "@/lib/format";
import { useAuthContext } from "@/contexts/AuthContext";
import { MEMBERS_SEE_REASON, REPLACE_SLOT_REASON } from "@/lib/cancelReasons";
import CancelReasonPicker from "@/components/admin/cancelReasons/CancelReasonPicker";
import { useReasonPick, type ReasonAnswer } from "@/components/admin/cancelReasons/useReasonPrompt";
import { formatTime } from "./schedule-utils";
import {
  RESET_DATE_BUTTON, deleteScheduleBookingNotice, deleteScheduleTitle, replaceSlotBookingNotice, resetDateTitle,
} from "./scheduleDeleteCopy";
import type { ScheduleSlot, DeleteConfirm } from "./scheduleTypes";

interface Props {
  deleteConfirm: DeleteConfirm | null;
  setDeleteConfirm: Dispatch<SetStateAction<DeleteConfirm | null>>;
  executeDelete: (slot: ScheduleSlot, reason: ReasonAnswer | null) => void;
  replaceConfirm: {
    movingSlot: ScheduleSlot;
    replacedSlots: ScheduleSlot[];
    targetDow: number;
    targetTime: string;
    targetEndTime: string;
  } | null;
  onCancelReplace: () => void;
  /** The reason the replaced slots are deleted with (REPLACE SLOT comes with *Schedule change* picked). */
  onConfirmReplace: (reason: ReasonAnswer) => void;
}

export default function ScheduleConfirmDialogs({
  deleteConfirm,
  setDeleteConfirm,
  executeDelete,
  replaceConfirm,
  onCancelReplace,
  onConfirmReplace,
}: Props) {
  // This Week, a card changed for that week only: the bin undoes the change (RESET THIS DATE).
  const resets = !!deleteConfirm?.removesOverride;
  const [verb, ...nounWords] = (resets ? resetDateTitle : deleteScheduleTitle).split(" ");
  const timeLabel = deleteConfirm?.slot.start_time
    ? `${formatTime(deleteConfirm.slot.start_time)}${deleteConfirm.slot.end_time ? ` - ${formatTime(deleteConfirm.slot.end_time)}` : ""}`
    : "";
  const dateLabel = deleteConfirm?.date ? format(parseYmd(deleteConfirm.date), "EEE, MMM d") : "";
  const { isAdmin } = useAuthContext();
  // Deleting a slot that cancels bookings needs a reason; resetting a date does not.
  const counting = !!deleteConfirm && !resets && deleteConfirm.bookingCount === null && !deleteConfirm.countFailed;
  const deleteNeedsReason = !!deleteConfirm && !resets && !counting
    && (!!deleteConfirm.countFailed || (deleteConfirm.bookingCount ?? 0) > 0);
  const deleteReason = useReasonPick("slot", deleteConfirm?.slot.id ?? null, deleteNeedsReason, deleteNeedsReason);
  const replaceReason = useReasonPick("slot", replaceConfirm, true, !!replaceConfirm);

  return (
    <>
      <Dialog open={!!deleteConfirm} onOpenChange={(open) => !open && setDeleteConfirm(null)}>
        <DialogContent className="max-w-md w-full flex flex-col rounded-3xl sm:rounded-3xl p-0 gap-0 max-h-[90vh] overflow-hidden">
          <DialogHeader className="px-6 pt-6 pb-4 shrink-0">
            <DialogTitle className="text-2xl font-black tracking-wider">
              <span className="text-muted-foreground/50">{verb}</span>{" "}
              <span className="text-foreground">{nounWords.join(" ")}</span>
            </DialogTitle>
          </DialogHeader>

          <div data-help="schedule-delete-text" className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
            <div>
              {resets ? (
                <p className="text-sm text-muted-foreground">
                  Reset{" "}
                  <strong className="text-foreground">{deleteConfirm?.slot.class_name}</strong> ({timeLabel})
                  {dateLabel ? <> on <strong className="text-foreground">{dateLabel}</strong></> : null} to the weekly
                  schedule? This week's change is removed.
                </p>
              ) : (
                <p className="text-sm text-muted-foreground">
                  Delete{" "}
                  <strong className="text-foreground">{deleteConfirm?.slot.class_name}</strong>{" "}
                  ({timeLabel})?
                  {" "}This cannot be undone.
                </p>
              )}
              {deleteConfirm?.bookingCount === null && (
                <p className="mt-3 text-xs text-muted-foreground">Checking for existing bookings...</p>
              )}
              {/* This Week mode removes only that week's override: nothing is cancelled. */}
              {deleteConfirm?.removesOverride && deleteConfirm.bookingCount !== null && deleteConfirm.bookingCount > 0 && (
                <p className={cn("mt-3", STATUS_TONE_NOTE_CLASS.warning)}>
                  {deleteConfirm.bookingCount} upcoming booking
                  {deleteConfirm.bookingCount === 1 ? "" : "s"} exist for this class.
                  They will not be cancelled automatically.
                </p>
              )}
              {deleteConfirm && !deleteConfirm.removesOverride && deleteConfirm.bookingCount !== null
                && (deleteConfirm.countFailed || deleteConfirm.bookingCount > 0) && (
                <p className={cn("mt-3", STATUS_TONE_NOTE_CLASS.warning)}>
                  {deleteScheduleBookingNotice(deleteConfirm.countFailed ? null : deleteConfirm.bookingCount)}
                </p>
              )}
            </div>
            {deleteNeedsReason && (
              <CancelReasonPicker
                context="slot"
                value={deleteReason.pick}
                onChange={deleteReason.setPick}
                isAdmin={isAdmin}
                memberLine={MEMBERS_SEE_REASON}
                helpPrefix="schedule-delete"
                noteId="schedule-delete-note"
              />
            )}
          </div>

          <DialogFooter className="px-6 py-4 border-t border-border/60 shrink-0 flex flex-row items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setDeleteConfirm(null)}
              className="rounded-xl bg-card border border-border px-4 py-2 text-sm font-semibold text-foreground hover:border-accent/50 transition-colors"
            >
              Cancel
            </button>
            <button
              type="button"
              data-help="schedule-delete-confirm"
              disabled={counting || (deleteNeedsReason && !deleteReason.ready)}
              onClick={() => {
                const s = deleteConfirm?.slot;
                const reason = deleteNeedsReason ? deleteReason.answer() : null;
                setDeleteConfirm(null);
                if (s) executeDelete(s, reason);
              }}
              className="rounded-xl bg-destructive px-4 py-2 text-sm font-semibold text-destructive-foreground hover:bg-destructive/90 transition-colors flex items-center gap-2 disabled:opacity-50 disabled:pointer-events-none"
            >
              {resets ? <><RotateCcw className="w-4 h-4" /> {RESET_DATE_BUTTON}</> : <><Trash2 className="w-4 h-4" /> Delete</>}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!replaceConfirm} onOpenChange={(open) => !open && onCancelReplace()}>
        <DialogContent className="max-w-md w-full flex flex-col rounded-3xl sm:rounded-3xl p-0 gap-0 max-h-[90vh] overflow-hidden">
          <DialogHeader className="px-6 pt-6 pb-4 shrink-0">
            <DialogTitle className="text-2xl font-black tracking-wider">
              <span className="text-muted-foreground/50">REPLACE</span>{" "}
              <span className="text-foreground">SLOT?</span>
            </DialogTitle>
          </DialogHeader>

          <div data-help="schedule-replace-text" className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
            <p className="text-sm text-muted-foreground">
              Moving{" "}
              <strong className="text-foreground">{replaceConfirm?.movingSlot.class_name}</strong>{" "}
              here will replace{" "}
              <strong className="text-foreground">
                {replaceConfirm?.replacedSlots.map((slot) => slot.class_name).join(", ")}
              </strong>.
              This replacement remains unsaved until you click Save.
              {replaceConfirm && ` ${replaceSlotBookingNotice(replaceConfirm.replacedSlots.length)}`}
            </p>
            {replaceConfirm && (
              <CancelReasonPicker
                context="slot"
                value={replaceReason.pick}
                onChange={replaceReason.setPick}
                isAdmin={isAdmin}
                memberLine={MEMBERS_SEE_REASON}
                presetLabel={REPLACE_SLOT_REASON}
                helpPrefix="schedule-replace"
                noteId="schedule-replace-note"
              />
            )}
          </div>

          <DialogFooter className="px-6 py-4 border-t border-border/60 shrink-0 flex flex-row items-center justify-end gap-2">
            <button
              type="button"
              onClick={onCancelReplace}
              className="rounded-xl bg-card border border-border px-4 py-2 text-sm font-semibold text-foreground hover:border-accent/50 transition-colors"
            >
              Cancel
            </button>
            <button
              type="button"
              data-help="schedule-replace-confirm"
              disabled={!replaceReason.ready}
              onClick={() => onConfirmReplace(replaceReason.answer())}
              className="rounded-xl bg-destructive px-4 py-2 text-sm font-semibold text-destructive-foreground hover:bg-destructive/90 transition-colors flex items-center gap-2 disabled:opacity-50 disabled:pointer-events-none"
            >
              <ArrowRightLeft className="w-4 h-4" /> Replace
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
