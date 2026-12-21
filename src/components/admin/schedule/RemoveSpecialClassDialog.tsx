import { cn } from "@/lib/utils";
import { STATUS_TONE_NOTE_CLASS } from "@/lib/statusTone";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Trash2 } from "lucide-react";
import { formatDate } from "@/lib/format";
import type { SpecialClassKind } from "@/lib/specialClasses";
import { useAuthContext } from "@/contexts/AuthContext";
import { MEMBERS_SEE_REASON } from "@/lib/cancelReasons";
import CancelReasonPicker from "@/components/admin/cancelReasons/CancelReasonPicker";
import { useReasonPick, type ReasonAnswer } from "@/components/admin/cancelReasons/useReasonPrompt";
import {
  removeSpecialSessionNotice,
  removeSpecialSessionTitle,
  removeSpecialTakeoverNotice,
  removeSpecialTakeoverTitle,
} from "./scheduleDeleteCopy";

export interface RemoveSpecialClassTarget {
  id: string;
  title: string;
  sessionDate: string;
  kind: SpecialClassKind;
  /** The class it takes over or books as. */
  className: string;
  /** Own session only: bookings the delete will cancel; null = still counting. */
  bookingCount: number | null;
  countFailed?: boolean;
}

interface Props {
  target: RemoveSpecialClassTarget | null;
  removing: boolean;
  onOpenChange: (open: boolean) => void;
  /** `reason`: why the session is deleted, when that cancels bookings; null otherwise. */
  onConfirm: (reason: ReasonAnswer | null) => void;
}

/**
 * Removing a takeover only stops that date reading differently.
 */
export default function RemoveSpecialClassDialog({ target, removing, onOpenChange, onConfirm }: Props) {
  const isSession = target?.kind === "session";
  // The house dialog title is a muted verb plus the subject.
  const title = isSession ? removeSpecialSessionTitle : removeSpecialTakeoverTitle;
  const verb = title.slice(0, title.indexOf(" "));
  const noun = title.slice(title.indexOf(" ") + 1);
  const { isAdmin } = useAuthContext();
  const needsReason = !!target && isSession && (!!target.countFailed || (target.bookingCount ?? 0) > 0);
  const reason = useReasonPick("slot", target?.id ?? null, needsReason, needsReason);

  return (
    <Dialog open={!!target} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md w-full flex flex-col rounded-3xl sm:rounded-3xl p-0 gap-0 max-h-[90vh] overflow-hidden">
        <DialogHeader className="px-6 pt-6 pb-4 shrink-0">
          <DialogTitle className="text-2xl font-black tracking-wider">
            <span className="text-muted-foreground/50">{verb}</span>{" "}
            <span className="text-foreground">{noun}</span>
          </DialogTitle>
        </DialogHeader>

        <div data-help="schedule-remove-special-text" className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
          {target && (
            <>
              <p className="text-sm text-muted-foreground">
                Remove <strong className="text-foreground">{target.title}</strong> on{" "}
                <strong className="text-foreground">{formatDate(target.sessionDate)}</strong>?
              </p>
              {isSession ? (
                <>
                  {target.bookingCount === null && !target.countFailed && (
                    <p className="mt-3 text-xs text-muted-foreground">Checking upcoming bookings...</p>
                  )}
                  {(target.bookingCount !== null || target.countFailed) && (
                    <p className={cn("mt-3", STATUS_TONE_NOTE_CLASS.warning)}>
                      {removeSpecialSessionNotice(target.countFailed ? null : target.bookingCount)}
                    </p>
                  )}
                </>
              ) : (
                <p className="mt-3 text-xs text-muted-foreground bg-muted/50 border border-border/40 rounded-xl px-3 py-2">
                  {removeSpecialTakeoverNotice(target.className || "The class")}
                </p>
              )}
              {needsReason && (
                <CancelReasonPicker
                  context="slot"
                  value={reason.pick}
                  onChange={reason.setPick}
                  isAdmin={isAdmin}
                  memberLine={MEMBERS_SEE_REASON}
                  helpPrefix="schedule-remove-special"
                  noteId="schedule-remove-special-note"
                />
              )}
            </>
          )}
        </div>

        <DialogFooter className="px-6 py-4 border-t border-border/60 shrink-0 flex flex-row items-center justify-end gap-2">
          <button
            type="button"
            disabled={removing}
            onClick={() => onOpenChange(false)}
            className="rounded-xl bg-card border border-border px-4 py-2 text-sm font-semibold text-foreground hover:border-accent/50 transition-colors disabled:opacity-50 disabled:pointer-events-none"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={removing || (isSession && target?.bookingCount === null && !target?.countFailed) || (needsReason && !reason.ready)}
            data-help="schedule-remove-special-confirm"
            onClick={() => onConfirm(needsReason ? reason.answer() : null)}
            className="rounded-xl bg-destructive px-4 py-2 text-sm font-semibold text-destructive-foreground hover:bg-destructive/90 transition-colors flex items-center gap-2 disabled:opacity-50 disabled:pointer-events-none"
          >
            <Trash2 className="w-4 h-4" />
            {removing ? "Removing..." : isSession ? "Delete Session" : "Remove Special Class"}
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
