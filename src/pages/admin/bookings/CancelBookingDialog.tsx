import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, Loader2 } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { formatDate } from "@/lib/format";
import { CANCEL_NOTE_MAX, LATE_NOT_TOLD, MEMBER_SEES_REASON, choiceKind, type CancelChoice } from "@/lib/cancelReasons";
import CancelReasonPicker, { emptyPick, pickChoice, useCancelReasons, type ReasonPick } from "@/components/admin/cancelReasons/CancelReasonPicker";
import { LATE_CANCEL_HOURS, staffCancelIsLate } from "./bookingsListHelpers";

export interface CancelTarget {
  user_name: string;
  class_name: string;
  booking_date: string;
  class_time: string;
}

/**
 * Bookings → Cancel this booking: the reasons grouped
 * Member asked / Academy decision, **Other** (text + kind), an optional note, and the line that the
 * member reads the reason. Confirm waits for a reason. The late warning shows only for Member asked
 * within 4 hours - the rule `admin_cancel_bookings` applies. Admins also get **Edit reasons**.
 */
export default function CancelBookingDialog({
  target,
  isAdmin,
  loading,
  onClose,
  onConfirm,
}: {
  target: CancelTarget | null;
  isAdmin: boolean;
  loading: boolean;
  onClose: () => void;
  onConfirm: (choice: CancelChoice, note: string, late: boolean) => void;
}) {
  const open = !!target;
  const reasonsQuery = useCancelReasons("booking", open);
  const [pick, setPick] = useState<ReasonPick>(emptyPick());

  // Each booking starts empty.
  useEffect(() => {
    if (open) setPick(emptyPick());
  }, [open, target]);

  const reasons = useMemo(() => reasonsQuery.data ?? [], [reasonsQuery.data]);
  const choice: CancelChoice | null = pickChoice(pick);
  const kind = choiceKind(choice, reasons);
  const late = !!target && staffCancelIsLate(kind, target.booking_date, target.class_time);
  const ready = !!kind && pick.note.length <= CANCEL_NOTE_MAX;

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o && !loading) onClose(); }}>
      <DialogContent className="sm:max-w-lg w-full flex flex-col rounded-3xl sm:rounded-3xl p-0 gap-0 max-h-[90vh] overflow-hidden">
        <DialogHeader className="px-6 pt-6 pb-4 shrink-0 text-left">
          <DialogTitle className="text-xl font-bold">Cancel this booking?</DialogTitle>
          {target && (
            <DialogDescription className="text-sm text-muted-foreground">
              {target.user_name} · {target.class_name} · {formatDate(target.booking_date)}
            </DialogDescription>
          )}
        </DialogHeader>

        <div className="flex-1 overflow-y-auto px-6 pb-5 space-y-5">
          <CancelReasonPicker
            context="booking"
            value={pick}
            onChange={setPick}
            isAdmin={isAdmin}
            memberLine={MEMBER_SEES_REASON}
            helpPrefix="bookings-cancel"
            noteId="cancel-note"
          />
          {late && (
            <p className="flex items-start gap-1.5 text-xs text-amber-600">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-px" />
              Class starts within {LATE_CANCEL_HOURS}h — this will be flagged as a late cancellation. {LATE_NOT_TOLD}
            </p>
          )}
        </div>

        <DialogFooter className="px-6 py-4 border-t border-border/60 shrink-0 flex flex-row items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            disabled={loading}
            className="rounded-xl bg-card border border-border px-4 py-2 text-sm font-semibold text-foreground hover:border-accent/50 transition-colors disabled:opacity-50 disabled:pointer-events-none"
          >
            Go back
          </button>
          <button
            type="button"
            data-help="bookings-cancel-confirm"
            onClick={() => choice && onConfirm(choice, pick.note, late)}
            disabled={!ready || loading}
            className="rounded-xl bg-card border border-destructive/50 px-4 py-2 text-sm font-semibold text-destructive hover:bg-destructive hover:text-destructive-foreground hover:border-destructive transition-colors flex items-center gap-2 disabled:opacity-50 disabled:pointer-events-none"
          >
            {loading && <Loader2 className="h-4 w-4 animate-spin" />}
            Cancel booking
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
