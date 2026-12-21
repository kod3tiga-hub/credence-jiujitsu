import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import { useOnlineStatus } from "@/hooks/useOnlineStatus";
import { SLOW_AFTER_MS } from "@/lib/recoveryHelp";

/**
 * The quiet line under a loader that has run ~10 seconds:
 * "Taking longer than usual - your connection may be slow. [Try again]". Render it **next to the
 * loader** - it starts counting when it mounts and goes when the loader does (a load that ends in
 * a failure hands over to `RecoveryBox`). The loader itself is never restyled, and the line
 * has no motion. Try again (`restartLoading`, `src/lib/recoveryHelp.ts`) restarts the count.
 * Offline, a retry cannot work: the line says the page loads when the connection is back.
 * `PortalLoading onRetry` renders it for portal pages.
 */
export function SlowConnectionLine({ surface, onRetry, className }: { surface: "portal" | "admin"; onRetry: () => unknown; className?: string }) {
  const online = useOnlineStatus();
  const [slow, setSlow] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    setSlow(false);
    const timer = window.setTimeout(() => setSlow(true), SLOW_AFTER_MS);
    return () => window.clearTimeout(timer);
  }, [attempt]);

  const retry = () => {
    setAttempt((a) => a + 1);
    try {
      void Promise.resolve(onRetry()).catch(() => {});
    } catch {
      // The line starts counting again either way.
    }
  };
  const portal = surface === "portal";

  return (
    <div role="status" aria-live="polite" className={className}>
      {slow && (
        <p className={cn("m-0", portal ? "text-[14px] leading-[1.5] text-portal-sub" : "text-sm text-muted-foreground")}>
          {online ? "Taking longer than usual — your connection may be slow." : "You're offline — this page will load when you're back."}
          {online && (
            <>
              {" "}
              <button
                type="button"
                onClick={retry}
                className={cn("font-bold underline-offset-4 hover:underline", portal ? "text-portal-sage" : "text-accent")}
              >
                Try again
              </button>
            </>
          )}
        </p>
      )}
    </div>
  );
}
