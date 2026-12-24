import { useEffect, useRef, useState, type ReactNode } from "react";
import { AlertTriangle, Check, Copy, RefreshCw } from "lucide-react";
import { cn } from "@/lib/utils";
import { errorMessageOf, errorReport } from "@/lib/appError";
import { holdLoadFailure } from "@/lib/failureLog";
import { academyHelpLink, type AcademyHelpContext } from "@/lib/recoveryHelp";
import { useAdminWhatsApp } from "@/hooks/useMembership";
import { PButton, PRIMARY_BTN, SECONDARY_BTN, TYPE } from "@/components/portal/PortalUI";

interface BaseProps {
  /** What didn't load: "Couldn't load your schedule". */
  title: string;
  /** One sentence that is true for this page: "Your bookings are safe - nothing was changed." */
  safety: string;
  /**
   * Re-runs the failed queries (`refetchFailed` in `src/lib/recoveryHelp.ts`), or the failed action. A promise holds the button until it settles.
   * Left out when trying again cannot help - a refusal only the academy can lift (the 5-cancel limit): there is no
   * Try again, and on the portal WhatsApp the academy becomes the main action.
   */
  onRetry?: () => unknown;
  /** Facts under the safety sentence - the per-person results of a family booking. */
  details?: ReactNode;
  className?: string;
  /**
     * `load` (the default): the box stands in place of content, and is recorded in the failure log
     * while it is on screen (`holdLoadFailure`). `action`: the message of an action that
     * failed - its service already recorded the outcome, so the box records nothing.
     */
  kind?: "load" | "action";
}

type RecoveryBoxProps =
  | (BaseProps & {
      /** Member and coach portals: the help action is WhatsApp the academy. */
      surface: "portal";
      /** What goes into the WhatsApp message. It has no field for the error - technical text never goes in. */
      help: AcademyHelpContext;
      /** For the failure log only (its developer detail) - never on screen, never in the message. */
      error?: unknown;
    })
  | (BaseProps & {
      /** Admin panel: the help action is Copy details for the developer. */
      surface: "admin";
      /** Goes onto the clipboard only - never on screen. */
      error: unknown;
    });

/**
 * A **load failure**: the box a page or section shows in place of its content when
 * its data could not be fetched, kept until the data loads - never an empty list. It answers what
 * didn't load, whether the person's data is safe, one main action (Try again) and a way to get help.
 * The technical message is never on screen. Looks like `AppErrorFallback` (rounded-xl card, tinted
 * icon tile) in each surface's tokens; no motion of its own.
 *
 * Also the message of **a payment or booking that failed**: shown inside that screen,
 * beside the form, with `onRetry` = the action again - the Upload payment proof screen,
 * the Book page and the Cancel booking dialog, the coach Check In / Check Out dialogs
 * and a session-photo upload.
 */
export function RecoveryBox(props: RecoveryBoxProps) {
  const { title, safety, onRetry, details, className, kind = "load" } = props;
  const [retrying, setRetrying] = useState(false);
  const portal = props.surface === "portal";

  // One failure-log episode while the box is on screen; the error it had when it appeared.
  const error = useRef(props.error);
  useEffect(() => (kind === "load" ? holdLoadFailure(error.current) : undefined), [kind]);

  const retry = () => {
    if (!onRetry) return;
    let result: unknown;
    try {
      result = onRetry();
    } catch {
      return;
    }
    if (result instanceof Promise) {
      setRetrying(true);
      result.finally(() => setRetrying(false)).catch(() => {});
    }
  };
  const retryLabel = retrying ? "Trying again…" : "Try again";

  if (portal) {
    return (
      <div role="alert" className={cn("flex flex-col gap-4 rounded-xl border border-portal-line bg-portal-card p-5", className)}>
        <span className="flex h-11 w-11 items-center justify-center rounded-full bg-portal-red/10">
          <AlertTriangle className="h-5 w-5 text-portal-red" aria-hidden />
        </span>
        <div className="flex flex-col gap-1">
          <h2 className={cn(TYPE.cardTitle, "m-0 text-white")}>{title}</h2>
          <p className={cn(TYPE.secondary, "m-0 text-portal-sub")}>{safety}</p>
        </div>
        {details}
        <div className="flex flex-col gap-2 sm:flex-row">
          {onRetry && (
            <PButton tier="primary" onClick={retry} disabled={retrying} className={cn(PRIMARY_BTN, "min-h-12 flex-1 px-4 text-[15px]")}>
              <RefreshCw className={cn("h-4 w-4", retrying && "animate-spin")} aria-hidden />
              {retryLabel}
            </PButton>
          )}
          <AcademyWhatsAppButton help={props.help} main={!onRetry} />
        </div>
      </div>
    );
  }

  return (
    <div role="alert" className={cn("space-y-5 rounded-xl border border-border bg-card p-6 text-foreground", className)}>
      <span className="flex h-11 w-11 items-center justify-center rounded-full bg-destructive/10">
        <AlertTriangle className="h-5 w-5 text-destructive" aria-hidden />
      </span>
      <div className="space-y-1.5">
        <h2 className="text-lg font-bold">{title}</h2>
        <p className="text-sm leading-relaxed text-foreground/70">{safety}</p>
      </div>
      {details}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        {onRetry && (
          <button
            type="button"
            onClick={retry}
            disabled={retrying}
            className="flex min-h-10 items-center justify-center gap-2 rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-background transition-colors hover:bg-accent/90 disabled:opacity-50"
          >
            <RefreshCw className={cn("h-4 w-4", retrying && "animate-spin")} aria-hidden />
            {retryLabel}
          </button>
        )}
        <CopyDetailsButton error={props.error} />
      </div>
    </div>
  );
}

/**
 * Opens WhatsApp on the academy number with the context. Without a number (none set in Site
 * Settings) the box still points to help in words, so the person is never left with Try again alone.
 * `main`: the box has no Try again, so this is its one action and looks like it.
 */
function AcademyWhatsAppButton({ help, main = false }: { help: AcademyHelpContext; main?: boolean }) {
  const { data: number } = useAdminWhatsApp();
  const href = academyHelpLink(number, help);
  if (!href)
    return (
      <p className={cn(TYPE.caption, "m-0 self-center text-portal-sub")}>
        {main ? "Let the academy know at the front desk." : "If it keeps happening, let the academy know."}
      </p>
    );
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      data-tier={main ? "primary" : "secondary"}
      className={cn(main ? PRIMARY_BTN : SECONDARY_BTN, "min-h-12 flex-1 px-4 text-[15px]")}
    >
      WhatsApp the academy
    </a>
  );
}

/**
 * Copies message, page, time and browser (`errorReport()`) and confirms inline. A blocked
 * clipboard says so - the details still stay off screen on purpose. Also used on its own beside
 * an admin failure that stays inside a dialog (the Restore dialog).
 */
export function CopyDetailsButton({ error }: { error: unknown }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(errorReport(errorMessageOf(error), window.location.pathname, new Date()));
      setState("copied");
    } catch {
      setState("failed");
    }
  };
  const label =
    state === "copied" ? "Copied — send it to the developer"
    : state === "failed" ? "Couldn't copy — write down the message on this page and send it to the developer"
    : "Copy details for the developer";
  return (
    <button
      type="button"
      onClick={copy}
      className="flex min-h-9 items-center justify-center gap-1.5 text-xs font-semibold text-foreground/60 hover:text-foreground"
    >
      {state === "copied" ? <Check className="h-3.5 w-3.5" aria-hidden /> : <Copy className="h-3.5 w-3.5" aria-hidden />}
      {label}
    </button>
  );
}
