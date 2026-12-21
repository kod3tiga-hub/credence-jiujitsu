import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useLocation } from "react-router-dom";
import { cn } from "@/lib/utils";
import { HELP_PART_KEY } from "./adminHelpTypes";
import { HelpRedBox } from "./HelpRedBox";
import { bringIntoView, findHelpTarget, sameSpot, spotAround, type Spot } from "./helpTarget";

/** A request older than this is stale (the admin went somewhere else first). */
const FRESH_MS = 30_000;
/** How long to look for the part: the page's chunk and its data may still be loading. */
const WAIT_MS = 4000;
const SEARCH_EVERY_MS = 150;
/** The box stays this long, then fades out over FADE_MS (the box's `duration-400`). */
const SHOW_MS = 1600;
const FADE_MS = 400;

interface PartRequest {
  path: string;
  target: string;
  at: number;
}

function takeRequest(pathname: string): PartRequest | null {
  try {
    const saved = JSON.parse(sessionStorage.getItem(HELP_PART_KEY) ?? "null") as PartRequest | null;
    if (!saved || saved.path !== pathname) return null;
    sessionStorage.removeItem(HELP_PART_KEY);
    return Date.now() - saved.at < FRESH_MS ? saved : null;
  } catch {
    return null;
  }
}

/**
 * Opens a Guide at its part: when a page opens with a request
 * left by `helpPartUrl`, it scrolls to that `data-help` part and flashes the walkthrough's red
 * box once - no walkthrough, no dimming, nothing to click away. A part that is not on the screen
 * (an empty day) is given up quietly after a few seconds; the page has opened all the same.
 *
 * Mounted by `AdminHelpTools`, so it exists only while Show help tools is on. The request is
 * taken from storage the moment its page opens, and the search is not tied to the address after
 * that: Schedule, Reports and Payments rewrite their own query on load, which must not cancel it.
 */
export function HelpPartFlash() {
  const { pathname, key } = useLocation();
  const [request, setRequest] = useState<PartRequest | null>(null);

  useEffect(() => {
    const taken = takeRequest(pathname);
    if (taken) setRequest(taken);
  }, [pathname, key]);

  // Leaving the page drops a flash that has not finished.
  useEffect(() => {
    setRequest((r) => (r && r.path !== pathname ? null : r));
  }, [pathname]);

  if (!request) return null;
  return <Flash key={request.at} target={request.target} onDone={() => setRequest(null)} />;
}

function Flash({ target, onDone }: { target: string; onDone: () => void }) {
  const [spot, setSpot] = useState<Spot | null>(null);
  const [fading, setFading] = useState(false);

  useEffect(() => {
    const started = Date.now();
    let timer = 0;
    let frame = 0;
    let foundAt = 0;

    // Follow the part while the page scrolls to it, fade out, then finish.
    const follow = () => {
      const el = findHelpTarget(target);
      if (el) {
        const next = spotAround(el);
        setSpot((prev) => (sameSpot(prev, next) ? prev : next));
      }
      const shown = Date.now() - foundAt;
      if (shown >= SHOW_MS + FADE_MS) {
        onDone();
        return;
      }
      if (shown >= SHOW_MS) setFading(true);
      frame = requestAnimationFrame(follow);
    };

    const search = () => {
      const el = findHelpTarget(target);
      if (el) {
        bringIntoView(el);
        foundAt = Date.now();
        follow();
        return;
      }
      if (Date.now() - started >= WAIT_MS) {
        onDone();
        return;
      }
      timer = window.setTimeout(search, SEARCH_EVERY_MS);
    };
    timer = window.setTimeout(search, 60);

    return () => {
      window.clearTimeout(timer);
      cancelAnimationFrame(frame);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- one flash per mount (keyed by request)
  }, [target]);

  if (!spot) return null;
  return createPortal(
    <div className="pointer-events-none fixed inset-0 z-[200]">
      <HelpRedBox
        spot={spot}
        className={cn(
          "animate-in fade-in-0 transition-opacity duration-400 motion-reduce:animate-none motion-reduce:transition-none",
          fading && "opacity-0",
        )}
      />
    </div>,
    document.body,
  );
}
