import { STATUS_TONE_NOTE_CLASS } from "@/lib/statusTone";
import { format } from "date-fns";
import { Loader2, RotateCcw, Trash2 } from "lucide-react";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from "@/components/ui/dialog";
import { parseYmd } from "@/lib/format";
import ScheduleScopeToggle from "@/components/admin/schedule/ScheduleScopeToggle";
import { useAuthContext } from "@/contexts/AuthContext";
import { MEMBERS_SEE_REASON } from "@/lib/cancelReasons";
import CancelReasonPicker from "@/components/admin/cancelReasons/CancelReasonPicker";
import { useReasonPick, type ReasonAnswer } from "@/components/admin/cancelReasons/useReasonPrompt";
import {
  CANCEL_DATE_BUTTON, DELETE_EVERY_WEEK_BUTTON, RESTORE_BOOKINGS_NOTICE, RESTORE_DATE_BUTTON, cancelSessionBookingNotice,
  cancelSessionTitle, deleteScheduleBookingNotice, deleteScheduleTitle, restoreSessionTitle,
} from "@/components/admin/schedule/scheduleDeleteCopy";
import type { ScheduleMode } from "@/components/admin/schedule/scheduleTypes";

export interface RemoveSessionState {
  className: string;
  classTime: string;
  date: string;
  scope: ScheduleMode;
  /** Which choices this session allows (see removeOptions()). */
  thisDate: boolean;
  everyWeek: boolean;
  /** Already cancelled on that date: "This date only" restores it (RESTORE THIS DATE). */
  restores?: boolean;
  /** Bookings the chosen removal cancels; null while counting. */
  count: number | null;
  countFailed?: boolean;
}

interface Props {
  state: RemoveSessionState | null;
  working: boolean;
  onScopeChange: (next: ScheduleMode) => void;
  onOpenChange: (open: boolean) => void;
  /** `reason`: why the date is cancelled (always), or the slot deleted (when that cancels bookings). */
  onConfirm: (reason: ReasonAnswer | null) => void;
}

/**
 * Bookings → the red calendar (*Cancel or delete class*): taking a session off the
 * timetable with the Schedule page's choice - this date only (CANCEL THIS DATE, cancels
 * that date's bookings) or every week (DELETE SCHEDULE, deletes the weekly slot and
 * cancels all its upcoming bookings). The title follows the choice, so it reads like the
 * Schedule page's own dialogs. Wording comes from scheduleDeleteCopy.ts. Cancelling the date
 * always asks why; deleting the slot asks when it cancels bookings.
 */
export default function RemoveSessionDialog({ state, working, onScopeChange, onOpenChange, onConfirm }: Props) {
  const dateLabel = state ? format(parseYmd(state.date), "EEE, MMM d") : "";
  const count = state?.countFailed ? null : state?.count ?? null;
  const counting = !!state && state.count === null && !state.countFailed;
  const deletes = state?.scope === "template";
  const restores = !deletes && !!state?.restores;
  const [verb, ...nounWords] = (deletes ? deleteScheduleTitle : restores ? restoreSessionTitle : cancelSessionTitle).split(" ");
  const { isAdmin } = useAuthContext();
  const books = !counting && (!!state?.countFailed || (count ?? 0) > 0);
  const needsReason = !!state && !restores && !counting && (!deletes || books);
  const reason = useReasonPick(deletes ? "slot" : "session", state ? `${state.scope}-${state.date}` : null, needsReason, needsReason);

  return (
    <Dialog open={!!state} onOpenChange={(open) => !working && onOpenChange(open)}>
      <DialogContent className="max-w-md w-full flex flex-col rounded-3xl sm:rounded-3xl p-0 gap-0 max-h-[90vh] overflow-hidden">
        <DialogHeader className="px-6 pt-6 pb-4 shrink-0">
          <DialogTitle className="text-2xl font-black tracking-wider">
            <span className="text-muted-foreground/50">{verb}</span>{" "}
            <span className="text-foreground">{nounWords.join(" ")}</span>
          </DialogTitle>
        </DialogHeader>

        {state && (
          <div data-help="bookings-remove-text" className="flex-1 overflow-y-auto px-6 py-5 space-y-4">
            <p className="text-sm text-muted-foreground">
              {deletes ? "Delete" : restores ? "Restore" : "Cancel"} <strong className="text-foreground">{state.className}</strong>
              {state.classTime ? ` (${state.classTime})` : ""}
              {deletes ? " from every week" : <> on <strong className="text-foreground">{dateLabel}</strong></>}?
            </p>

            {state.thisDate && state.everyWeek && (
              <div data-help="bookings-remove-scope">
                <ScheduleScopeToggle
                  value={state.scope}
                  onChange={onScopeChange}
                  dateLabel={dateLabel}
                />
              </div>
            )}

            <p className="text-xs text-muted-foreground">
              {restores
                ? `The class runs on ${dateLabel} again, as in the weekly schedule.`
                : state.scope === "week"
                ? `The class is cancelled on ${dateLabel} only. Other weeks keep running.`
                : "The class is deleted from the weekly schedule — every week from now on. This cannot be undone."}
            </p>

            {restores ? (
              <p className="text-xs text-muted-foreground bg-muted/30 border border-border rounded-xl px-3 py-2">
                {RESTORE_BOOKINGS_NOTICE}
              </p>
            ) : counting ? (
              <p className="text-xs text-muted-foreground">Checking for existing bookings...</p>
            ) : (
              (state.countFailed || (count ?? 0) > 0) && (
                <p className={STATUS_TONE_NOTE_CLASS.warning}>
                  {state.scope === "week" ? cancelSessionBookingNotice(count) : deleteScheduleBookingNotice(count)}
                </p>
              )
            )}

            {needsReason && (
              <CancelReasonPicker
                context={deletes ? "slot" : "session"}
                value={reason.pick}
                onChange={reason.setPick}
                isAdmin={isAdmin}
                memberLine={books ? MEMBERS_SEE_REASON : null}
                helpPrefix="bookings-remove"
                noteId="bookings-remove-note"
              />
            )}
          </div>
        )}

        <DialogFooter className="px-6 py-4 border-t border-border/60 shrink-0 flex flex-row items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            disabled={working}
            className="rounded-xl bg-card border border-border px-4 py-2 text-sm font-semibold text-foreground hover:border-accent/50 transition-colors disabled:opacity-50 disabled:pointer-events-none"
          >
            Cancel
          </button>
          <button
            type="button"
            data-help="bookings-remove-confirm"
            onClick={() => onConfirm(needsReason ? reason.answer() : null)}
            disabled={working || counting || (needsReason && !reason.ready)}
            className={restores
              ? "rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-background hover:bg-accent/90 transition-colors flex items-center gap-2 disabled:opacity-50 disabled:pointer-events-none"
              : "rounded-xl bg-destructive px-4 py-2 text-sm font-semibold text-destructive-foreground hover:bg-destructive/90 transition-colors flex items-center gap-2 disabled:opacity-50 disabled:pointer-events-none"}
          >
            {working ? <Loader2 className="w-4 h-4 animate-spin" /> : restores ? <RotateCcw className="w-4 h-4" /> : <Trash2 className="w-4 h-4" />}
            {deletes ? DELETE_EVERY_WEEK_BUTTON : restores ? RESTORE_DATE_BUTTON : CANCEL_DATE_BUTTON}
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
