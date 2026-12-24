import { toast } from "@/hooks/use-toast";
import { ToastAction } from "@/components/ui/toast";
import { errorMessageOf, errorReport } from "@/lib/appError";
import { ownWords } from "@/lib/failureMessage";
import { isOwnRefusal, reportFailure } from "@/lib/failureLog";
import { isOffline, OfflineError } from "@/lib/offline";
import { answerLost } from "@/lib/recoveryHelp";

/** What to do next when the caller has nothing more specific. */
export const FAILURE_NEXT_STEP = "Try again in a moment. If it keeps happening, tap Copy details and send them to the developer.";
/** A form save that failed: the dialog stays open with what was typed. */
export const FAILURE_NEXT_FORM_KEPT = "Your changes are still in the form. Try again in a moment; if it keeps happening, tap Copy details and send them to the developer.";
/** A content editor's save that failed: the editor keeps what was typed. */
export const FAILURE_NEXT_EDITOR_KEPT = "Your changes are still in the editor. Try again in a moment; if it keeps happening, tap Copy details and send them to the developer.";
/** An upload that failed: the person still has the file. */
export const FAILURE_NEXT_SAME_FILE = "Try again with the same file in a moment. If it keeps happening, tap Copy details and send them to the developer.";
/**
 * A refresh that failed after the page had loaded: what is on screen stays, from before. A page's
 * first load that fails is a recovery box instead (`AdminLoadFailed`); a toast is kept
 * only for a side read the page can do without (Bookings' schedule editor).
 */
export const FAILURE_NEXT_STALE = "What's on screen is from before. Try Refresh again in a moment; if it keeps happening, tap Copy details and send them to the developer.";
/** The answer was lost on the way back (no code): the write may have landed, so nothing is promised. */
export const FAILURE_ANSWER_LOST =
  "We didn't hear back, so it may have gone through. Check the page before trying again; if it keeps happening, tap Copy details and send them to the developer.";
const OFFLINE_NEXT_STEP = "You're offline. Check the connection, then try again.";

/** The Admin System Design secondary button, small - a toast's action (`showUndoToast()`, Copy details). */
export const TOAST_ACTION_CLS =
  "h-8 shrink-0 rounded-lg border-border bg-card px-3 text-xs font-semibold text-foreground hover:border-white hover:bg-white hover:text-black focus:ring-0 focus:ring-offset-0";

/**
 * **A small admin save that failed**: a toast that says what failed (`title`) and what to do
 * (`next`), with **Copy details** for the developer; the raw error goes onto the clipboard only.
 * `ownWords` (a refusal our database raised, a taken phone number, an offline refusal) replaces
 * `next`; `also` is a fact the caller knows whatever the reason and always follows. Offline, the
 * toast says so and offers nothing to copy.
 *
 * `unchanged` ("Nothing was saved.") goes before `next`, and only when known: an answer lost on
 * the way back (`answerLost`) may have saved, so the toast says `FAILURE_ANSWER_LOST` instead.
 *
 * A failure that is not our own refusal is recorded in the failure log under the page's key. A
 * toast has no "later", so it is never marked recovered.
 */
export function showFailureToast({
  title,
  error,
  next = FAILURE_NEXT_STEP,
  also,
  unchanged,
}: {
  title: string;
  error: unknown;
  next?: string;
  also?: string;
  unchanged?: string;
}) {
  const offline = error instanceof OfflineError || isOffline();
  // Offline, being offline is the fact - not a failure of the app; a toast has no box to wait on screen.
  if (!offline && !isOwnRefusal(error)) reportFailure({ kind: "action", error, context: title });
  const own = ownWords(error);
  const lost = !!unchanged && answerLost((error ?? {}) as { code?: string });
  const main =
    error instanceof OfflineError ? own
    : offline ? OFFLINE_NEXT_STEP
    : own ?? (lost ? FAILURE_ANSWER_LOST : unchanged ? `${unchanged} ${next}` : next);
  toast({
    title,
    description: also ? `${main} ${also}` : main,
    variant: "destructive",
    action: offline ? undefined : (
      <ToastAction altText="Copy details for the developer" className={TOAST_ACTION_CLS} onClick={() => void copyDetails(error)}>
        Copy details
      </ToastAction>
    ),
  });
}

/**
 * Call first in an admin save that is not inside a `try`: offline, it shows the refusal
 * under `title` and answers true, so the caller returns before anything is sent or changed on screen.
 */
export function refusedOffline(title: string): boolean {
  if (!isOffline()) return false;
  showFailureToast({ title, error: new OfflineError("change") });
  return true;
}

async function copyDetails(error: unknown) {
  try {
    await navigator.clipboard.writeText(errorReport(errorMessageOf(error), window.location.pathname, new Date()));
    toast({ title: "Details copied — send them to the developer", tone: "info" });
  } catch {
    toast({ title: "Couldn't copy — tell the developer what you did and the time it failed", variant: "destructive" });
  }
}
