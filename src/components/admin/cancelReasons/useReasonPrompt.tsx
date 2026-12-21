import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Trash2 } from "lucide-react";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useAuthContext } from "@/contexts/AuthContext";
import { cn } from "@/lib/utils";
import { STATUS_TONE_NOTE_CLASS } from "@/lib/statusTone";
import { CANCEL_NOTE_MAX, choiceReady, choiceText, reasonArgs, type CancelChoice, type CancelReasonContext } from "@/lib/cancelReasons";
import CancelReasonPicker, { emptyPick, pickChoice, useCancelReasons, type ReasonPick } from "./CancelReasonPicker";

/** What a schedule cancel or delete asks before it runs. */
export interface ReasonPromptOptions {
  context: CancelReasonContext;
  /** Two-tone title: the first word muted, the rest bright (CANCEL THIS DATE). */
  title: string;
  description: ReactNode;
  /** The bookings line, in the warning tone. */
  warning?: string | null;
  confirmLabel: string;
  /** A reason must be picked before Confirm turns on. */
  required: boolean;
  /** Who reads the reason, when anyone will. */
  memberLine?: string | null;
  presetLabel?: string;
}

/** The answer: the choice (null when none was needed and none picked), the note, and the text it copies. */
export interface ReasonAnswer {
  choice: CancelChoice | null;
  note: string;
  text: string | null;
}

/** The reason arguments of an answer, for the cancel and delete RPCs. */
export const answerArgs = (answer: ReasonAnswer | null | undefined) => reasonArgs(answer?.choice ?? null, answer?.note ?? "");

/**
 * The pick a dialog with its own layout holds: it starts empty each time `resetKey` changes; `ready`
 * says whether Confirm may turn on; `answer()` is what the action receives.
 */
export function useReasonPick(context: CancelReasonContext, resetKey: unknown, required: boolean, enabled = true) {
  const reasonsQuery = useCancelReasons(context, enabled);
  const reasons = useMemo(() => reasonsQuery.data ?? [], [reasonsQuery.data]);
  const [pick, setPick] = useState<ReasonPick>(emptyPick());

  useEffect(() => {
    setPick(emptyPick());
  }, [resetKey]);

  const choice = pickChoice(pick);
  const ready = (!required || choiceReady(choice, context)) && pick.note.length <= CANCEL_NOTE_MAX;
  const answer = (): ReasonAnswer => {
    const picked = choiceReady(choice, context) ? choice : null;
    return { choice: picked, note: pick.note, text: choiceText(picked, reasons) };
  };
  return { pick, setPick, ready, answer };
}

/**
 * A dialog with the reason picker that a schedule action can await - the reason-asking twin of
 * `useConfirm()`: `const answer = await askReason({...}); if (!answer) return;`. Closing it any other
 * way answers null. Render `reasonPrompt` once where the hook is used.
 */
export function useReasonPrompt() {
  const [options, setOptions] = useState<ReasonPromptOptions | null>(null);
  const resolverRef = useRef<((value: ReasonAnswer | null) => void) | null>(null);

  const settle = useCallback((value: ReasonAnswer | null) => {
    resolverRef.current?.(value);
    resolverRef.current = null;
    setOptions(null);
  }, []);

  const askReason = useCallback((next: ReasonPromptOptions) => {
    // A new request while one is open answers the earlier one with "no".
    resolverRef.current?.(null);
    setOptions(next);
    return new Promise<ReasonAnswer | null>((resolve) => {
      resolverRef.current = resolve;
    });
  }, []);

  const reasonPrompt = <ReasonPromptDialog options={options} onSettle={settle} />;
  return { askReason, reasonPrompt };
}

function ReasonPromptDialog({ options, onSettle }: { options: ReasonPromptOptions | null; onSettle: (value: ReasonAnswer | null) => void }) {
  const { isAdmin } = useAuthContext();
  const open = !!options;
  const context = options?.context ?? "session";
  const { pick, setPick, ready, answer } = useReasonPick(context, options, !!options?.required, open);
  const [verb, ...nounWords] = (options?.title ?? "").split(" ");

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onSettle(null); }}>
      <DialogContent className="max-w-md w-full flex flex-col rounded-3xl sm:rounded-3xl p-0 gap-0 max-h-[90vh] overflow-hidden">
        <DialogHeader className="px-6 pt-6 pb-4 shrink-0">
          <DialogTitle className="text-2xl font-black tracking-wider">
            <span className="text-muted-foreground/50">{verb}</span>{" "}
            <span className="text-foreground">{nounWords.join(" ")}</span>
          </DialogTitle>
        </DialogHeader>

        {options && (
          <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
            <div className="space-y-3">
              <p className="text-sm text-muted-foreground whitespace-pre-line">{options.description}</p>
              {options.warning && <p className={STATUS_TONE_NOTE_CLASS.warning}>{options.warning}</p>}
            </div>
            <CancelReasonPicker
              context={context}
              value={pick}
              onChange={setPick}
              isAdmin={isAdmin}
              memberLine={options.memberLine}
              presetLabel={options.presetLabel}
              helpPrefix={`schedule-${context}-cancel`}
              noteId={`reason-prompt-note-${context}`}
            />
          </div>
        )}

        <DialogFooter className="px-6 py-4 border-t border-border/60 shrink-0 flex flex-row items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => onSettle(null)}
            className="rounded-xl bg-card border border-border px-4 py-2 text-sm font-semibold text-foreground hover:border-accent/50 transition-colors"
          >
            Go back
          </button>
          <button
            type="button"
            onClick={() => onSettle(answer())}
            disabled={!ready}
            className={cn(
              "rounded-xl bg-destructive px-4 py-2 text-sm font-semibold text-destructive-foreground hover:bg-destructive/90 transition-colors flex items-center gap-2",
              "disabled:opacity-50 disabled:pointer-events-none",
            )}
          >
            <Trash2 className="w-4 h-4" /> {options?.confirmLabel}
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
