import { useEffect, useState } from "react";
import { AlertTriangle, Copy, Check, RefreshCw } from "lucide-react";
import { errorReport } from "@/lib/appError";
import { reportFailure } from "@/lib/failureLog";
import { OpeningLoader } from "@/components/shared/OpeningLoader";

/**
 * The screen `AppErrorBoundary` (App.tsx) shows when a page throws while rendering.
 * Members get a plain message and two ways out. The technical message (a stack-style line
 * such as "Cannot read properties of undefined", or a chunk file name) is never shown - it
 * names the part of the app that failed - and only goes onto the clipboard through
 * "Copy for support", so it can be sent to the admin. It renders outside the router and the toaster - both are
 * inside the boundary that just failed - so it uses full-page navigation and inline feedback.
 * A crash is recorded in the failure log; a reload for a new version is not one.
 */
export function AppErrorFallback({ message, updating }: { message: string; updating: boolean }) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!updating) reportFailure({ kind: "crash", error: message, reason: "unknown" });
  }, [message, updating]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(errorReport(message, window.location.pathname, new Date()));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard blocked: nothing to show instead - the message stays off screen on purpose.
    }
  };

  if (updating) return <OpeningLoader label="Updating to the latest version…" />;

  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-4 text-foreground sm:p-6">
      <div role="alert" className="w-full max-w-md space-y-5 rounded-xl border border-border bg-card p-6">
        <span className="flex h-11 w-11 items-center justify-center rounded-full bg-destructive/10">
          <AlertTriangle className="h-5 w-5 text-destructive" aria-hidden />
        </span>
        <div className="space-y-1.5">
          <h1 className="text-xl font-bold">This page didn’t load</h1>
          <p className="text-sm leading-relaxed text-foreground/70">
            Sorry, something went wrong on our side. Try reloading the page — that usually fixes it. If it keeps happening, please let the academy know.
          </p>
        </div>

        <div className="flex flex-col gap-2 sm:flex-row">
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-accent px-4 text-sm font-semibold text-background transition-colors hover:bg-accent/90"
          >
            <RefreshCw className="h-4 w-4" aria-hidden />Reload page
          </button>
          <button
            type="button"
            onClick={() => window.location.assign("/")}
            className="min-h-11 flex-1 rounded-xl border border-border bg-card px-4 text-sm font-semibold text-foreground transition-colors hover:border-accent/50"
          >
            Go to home
          </button>
        </div>

        <div className="flex justify-center border-t border-border pt-3">
          <button
            type="button"
            onClick={copy}
            className="flex min-h-9 items-center gap-1.5 text-xs font-semibold text-foreground/60 hover:text-foreground"
          >
            {copied ? <Check className="h-3.5 w-3.5" aria-hidden /> : <Copy className="h-3.5 w-3.5" aria-hidden />}
            {copied ? "Copied — send it to the academy" : "Copy error details for support"}
          </button>
        </div>
      </div>
    </div>
  );
}
