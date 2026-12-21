import { useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { WifiOff } from "lucide-react";
import { cn } from "@/lib/utils";
import { useOnlineStatus } from "@/hooks/useOnlineStatus";
import { offlineBannerText, pickOfflineLine } from "@/lib/offline";

/**
 * The offline notice. Mounted once per shell: the member and coach
 * shells (`surface="portal"`) and `AdminLayout` (`surface="admin"`). While the device is offline
 * the portals show one light line, picked at random, then the facts; payment screens and the
 * admin panel get the neutral sentence (`offlineBannerText`). When the connection returns the
 * notice goes and every query on screen that failed or is out of date loads again - the app's
 * `refetchOnReconnect` is off, so this is what refreshes it.
 *
 * The `role="status"` region is always in the page (empty while online) so a screen reader
 * announces the sentence when it appears. The portal box reuses `animate-portal-up`; the admin
 * one has no motion.
 */
export function OfflineBanner({ surface, className, boxClassName }: {
  surface: "portal" | "admin";
  /** The always-present region (placement, e.g. sticky). It has no height while online. */
  className?: string;
  /** The visible box (its spacing), so an empty region never adds a gap. */
  boxClassName?: string;
}) {
  const online = useOnlineStatus();
  const { pathname } = useLocation();
  const queryClient = useQueryClient();
  const [line, setLine] = useState(pickOfflineLine);
  // A new line is picked in the same render the device goes offline, so the live region
  // announces one sentence, not the old line and then the new one.
  const [shownFor, setShownFor] = useState(online);
  if (shownFor !== online) {
    setShownFor(online);
    if (!online) setLine(pickOfflineLine());
  }
  const wasOnline = useRef(online);

  useEffect(() => {
    if (online && !wasOnline.current)
      void queryClient.refetchQueries({ type: "active", predicate: (q) => q.state.status === "error" || q.isStale() });
    wasOnline.current = online;
  }, [online, queryClient]);

  return (
    <div role="status" aria-live="polite" className={className}>
      {!online && (
        <p
          className={cn(
            "m-0 flex items-start gap-2.5",
            surface === "portal"
              ? "rounded-xl border border-portal-edge bg-portal-raised px-4 py-3 text-[14px] leading-[1.5] text-portal-soft animate-portal-up"
              : "rounded-xl border border-border bg-card px-4 py-3 text-sm text-foreground",
            boxClassName,
          )}
        >
          <WifiOff className="mt-0.5 h-4 w-4 flex-none" aria-hidden />
          <span>{offlineBannerText({ surface, pathname, line })}</span>
        </p>
      )}
    </div>
  );
}
