import { STATUS_TONE_NOTE_CLASS } from "@/lib/statusTone";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AlertTriangle, ImageIcon, Loader2, MousePointerClick, RotateCcw } from "lucide-react";
import { cn } from "@/lib/utils";
import type { GuideStep } from "./adminHelpTypes";
import { HelpText } from "./HelpText";
import type { HelpShot } from "./helpShots";
import { HelpRedBox } from "./HelpRedBox";
import { bringIntoView, findHelpTarget, hiddenPartLine, sameSpot, spotAround, type Spot } from "./helpTarget";

/**
 * "Show me" - walks the admin through a task on the real page. Each step draws a red box
 * around one element (found by its `data-help` attribute) and dims the rest; a click step
 * moves on by itself once the admin clicks the boxed element, so they learn by doing it.
 *
 * - A click only counts once the page has reacted: the walkthrough waits for the next step's
 *   element to appear, and if it does not (a slow dialog, a click that missed) it stays on the
 *   step and asks for one more click instead of jumping ahead to "not on the screen".
 * - The box glides from one element to the next, and the instruction card sits docked at the
 *   bottom centre (the top when it would cover the box), so the eye always knows where to look.
 *
 * It also works over an open dialog. Radix dialogs close on a pointerdown outside their
 * content and set `pointer-events: none` on <body>, so every surface here stops the
 * pointerdown from reaching the document and sets `pointer-events: auto` itself.
 *
 * When a step's element is not on the screen (an empty day), the step shows its backup photo
 * instead, if one was taken (`helpShots.ts`), so the walkthrough still teaches without data.
 * The photo is fetched as the step starts, previewed while a slow search goes on, and gives
 * way to the real element if it turns up after the fallback.
 */

type Status = "search" | "found" | "missing";
type ClickState = "idle" | "waiting" | "retry";

const SEARCH_EVERY_MS = 150;
/** A guide's first step: the page (or the one "Try it on the page" opened) may still be loading. */
const FIRST_STEP_WAIT_MS = 4000;
/** Later steps: a click step already waited for this element, so it is there or it is not. */
const STEP_WAIT_MS = 1200;
/** Searching longer than this shows the backup photo as a preview while the search goes on. */
const PREVIEW_AFTER_MS = 500;
/** After falling back to the photo, keep checking at this pace in case the element turns up late. */
const LATE_CHECK_MS = 400;
/** How long a click may take to open the next step before the admin is asked to click again. */
const CLICK_WAIT_MS = 3000;
const GLIDE_MS = 450;
const GLIDE_EASE = "cubic-bezier(.22,1,.36,1)";
const DOCK_GAP = 24;

/** Keeps an event on our surfaces from reaching Radix's outside-click listener. */
const shield = {
  onPointerDown: (e: React.PointerEvent) => e.stopPropagation(),
  onMouseDown: (e: React.MouseEvent) => {
    e.stopPropagation();
    e.preventDefault(); // keep focus where it is (a dialog's focus trap would pull it back)
  },
  onClick: (e: React.MouseEvent) => e.stopPropagation(),
  style: { pointerEvents: "auto" as const },
};

export function AdminGuide({
  steps,
  shotFor,
  onFinish,
}: {
  steps: GuideStep[];
  /** The backup photo of step `index` (0-based), if one was taken. */
  shotFor?: (index: number) => HelpShot | null;
  onFinish: (completed: boolean) => void;
}) {
  const [i, setI] = useState(0);
  const [status, setStatus] = useState<Status>("search");
  const [spot, setSpot] = useState<Spot | null>(null);
  const [searchRun, setSearchRun] = useState(0);
  const [clickState, setClickState] = useState<ClickState>("idle");
  const clickRef = useRef<ClickState>("idle");
  /** True while the box glides to a new element; off afterwards, so it tracks scrolling exactly. */
  const [gliding, setGliding] = useState(false);
  /** The search has run past PREVIEW_AFTER_MS: show the photo while it goes on. */
  const [slowSearch, setSlowSearch] = useState(false);
  /** The step's element is in a part the viewer hid: the page's line, said instead of "not on the screen". */
  const [hiddenLine, setHiddenLine] = useState<string | null>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const [cardH, setCardH] = useState(240);
  const step = steps[i];
  const last = i === steps.length - 1;

  const setClick = (s: ClickState) => {
    clickRef.current = s;
    setClickState(s);
  };

  const go = useCallback(
    (n: number) => {
      if (n < 0) return;
      if (n >= steps.length) {
        onFinish(true);
        return;
      }
      // The box stays where it is until the next element is found, then glides there.
      clickRef.current = "idle";
      setClickState("idle");
      setGliding(true);
      setSlowSearch(false);
      setStatus("search");
      setI(n);
    },
    [steps.length, onFinish],
  );

  // Fetch this step's photo (and the next one's) now, so it is already cached if it is needed.
  useEffect(() => {
    for (const n of [i, i + 1]) {
      const src = shotFor?.(n)?.src;
      if (src) new Image().src = src;
    }
  }, [i, shotFor]);

  // Look for the step's element; a dialog or a list may still be rendering. Once the wait is
  // over the step falls back to its photo, but a late element still takes the box back.
  useEffect(() => {
    if (!step) return;
    const started = Date.now();
    const wait = step.waitMs ?? (i === 0 ? FIRST_STEP_WAIT_MS : STEP_WAIT_MS);
    let fellBack = false;
    let timer = 0;
    setSlowSearch(false);
    setHiddenLine(null);
    const attempt = () => {
      const el = findHelpTarget(step.target);
      if (el) {
        bringIntoView(el);
        if (fellBack) setGliding(true);
        setSlowSearch(false);
        setHiddenLine(null);
        setStatus("found");
        return;
      }
      const elapsed = Date.now() - started;
      // A hidden part is already on the page, out of sight, so there is nothing to wait for.
      const hidden = hiddenPartLine(step.target);
      if (elapsed >= PREVIEW_AFTER_MS) setSlowSearch(true);
      if (!fellBack && (hidden !== null || elapsed >= wait)) {
        fellBack = true;
        setHiddenLine(hidden);
        setSpot(null);
        setStatus("missing");
      }
      timer = window.setTimeout(attempt, fellBack ? LATE_CHECK_MS : SEARCH_EVERY_MS);
    };
    timer = window.setTimeout(attempt, 60);
    return () => window.clearTimeout(timer);
  }, [step, i, searchRun]);

  // Let the glide finish (and a smooth scroll settle), then follow the element without lag.
  useEffect(() => {
    if (status !== "found" || !gliding) return;
    const t = window.setTimeout(() => setGliding(false), GLIDE_MS + 350);
    return () => window.clearTimeout(t);
  }, [status, gliding, i]);

  // Follow the element every frame: it moves while the page scrolls or a dialog animates in.
  useEffect(() => {
    if (status !== "found" || !step) return;
    let frame = 0;
    let lost = 0;
    const tick = () => {
      const el = findHelpTarget(step.target);
      if (!el) {
        // Gone for a few frames (the admin closed the dialog, the list re-rendered): look again.
        if (++lost > 8) {
          setStatus("search");
          setSearchRun((n) => n + 1);
          return;
        }
      } else {
        lost = 0;
        const next = spotAround(el);
        setSpot((prev) => (sameSpot(prev, next) ? prev : next));
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [status, step]);

  // A click step moves on only once the page has reacted to the click: the next step's element
  // must appear. If it does not within CLICK_WAIT_MS, stay here and ask for another click.
  useEffect(() => {
    if (status !== "found" || step?.action !== "click") return;
    const key = step.clickTarget ?? step.target;
    const next = steps[i + 1];
    let poll = 0;
    const onClick = (e: MouseEvent) => {
      if (clickRef.current === "waiting") return;
      const node = e.target as Node | null;
      const hit = Array.from(document.querySelectorAll(`[data-help="${key}"]`)).some((el) => node && el.contains(node));
      if (!hit) return;
      setClick("waiting");
      if (!next) {
        poll = window.setTimeout(() => onFinish(true), 350);
        return;
      }
      const started = Date.now();
      const check = () => {
        if (findHelpTarget(next.target)) {
          go(i + 1);
          return;
        }
        if (Date.now() - started >= CLICK_WAIT_MS) {
          setClick("retry");
          return;
        }
        poll = window.setTimeout(check, 120);
      };
      // Give the click a moment to take effect (a tab switch, a dialog starting to open).
      poll = window.setTimeout(check, 300);
    };
    document.addEventListener("click", onClick, true);
    return () => {
      document.removeEventListener("click", onClick, true);
      window.clearTimeout(poll);
    };
  }, [status, step, steps, i, go, onFinish]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onFinish(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onFinish]);

  // The card's real height decides whether it fits below the box.
  useLayoutEffect(() => {
    const el = cardRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setCardH(el.offsetHeight));
    ro.observe(el);
    setCardH(el.offsetHeight);
    return () => ro.disconnect();
  }, []);

  if (!step) return null;

  const W = window.innerWidth;
  const H = window.innerHeight;
  const phone = W < 640;
  // The photo stands in for a missing element, and previews it while a slow search goes on.
  const previewing = status === "search" && slowSearch;
  const shot = status === "missing" || previewing ? shotFor?.(i) ?? null : null;
  // What the step says, and over its photo, when its element is not on the screen.
  const fallback = hiddenLine
    ? { line: hiddenLine, caption: "This is how it looks:" }
    : { line: step?.missing ?? "This part is not on the screen right now.", caption: "This is how it looks when there is data:" };
  const showBox = status !== "missing" && !!spot;

  // Dock the card: bottom centre, or top centre when it would cover the box, or the middle of
  // the screen when there is no box. Only those positions, so it never jumps around.
  const gap = phone ? 16 : DOCK_GAP;
  const cardW = phone ? W - 32 : Math.min(shot ? 660 : 580, W - 48);
  const bottomTop = H - gap - cardH;
  let cardTop: number;
  if (!showBox) cardTop = Math.max(gap, (H - cardH) / 2);
  else if (spot.y + spot.h + 12 <= bottomTop) cardTop = bottomTop;
  else if (spot.y - 12 >= gap + cardH) cardTop = gap;
  else cardTop = bottomTop;
  const cardLeft = (W - cardW) / 2;

  const glide = `${GLIDE_MS}ms ${GLIDE_EASE}`;
  const boxTransition = gliding ? `left ${glide}, top ${glide}, width ${glide}, height ${glide}` : "none";
  const blocker = "fixed bg-transparent";

  return createPortal(
    <div className="fixed inset-0 z-[200]" style={{ pointerEvents: "none" }} role="dialog" aria-label={`Show me, step ${i + 1} of ${steps.length}`}>
      {showBox ? (
        <>
          {/* Four blockers around the box: the page is dimmed and inert, the boxed element is live. */}
          <div className={blocker} {...shield} style={{ ...shield.style, left: 0, top: 0, width: W, height: Math.max(0, spot.y) }} />
          <div className={blocker} {...shield} style={{ ...shield.style, left: 0, top: spot.y + spot.h, width: W, height: Math.max(0, H - spot.y - spot.h) }} />
          <div className={blocker} {...shield} style={{ ...shield.style, left: 0, top: spot.y, width: Math.max(0, spot.x), height: spot.h }} />
          <div className={blocker} {...shield} style={{ ...shield.style, left: spot.x + spot.w, top: spot.y, width: Math.max(0, W - spot.x - spot.w), height: spot.h }} />
          <HelpRedBox
            spot={spot}
            dim
            className={cn(status === "search" && "opacity-60")}
            style={{ transition: `${boxTransition}, opacity 200ms ease` }}
          >
            {/* A click step glows, so the admin sees it is waiting for them. */}
            {status === "found" && step.action === "click" && clickState !== "waiting" && (
              <span className="absolute inset-0 rounded-lg animate-pulse" style={{ boxShadow: "0 0 24px 6px rgba(239,68,68,.55)" }} />
            )}
          </HelpRedBox>
        </>
      ) : (
        <div className="fixed inset-0 bg-black/60" {...shield} />
      )}

      <div
        ref={cardRef}
        {...shield}
        className="fixed flex max-h-[calc(100vh-32px)] flex-col overflow-y-auto rounded-2xl border border-border bg-card text-foreground shadow-2xl"
        style={{ ...shield.style, left: cardLeft, top: cardTop, width: cardW, transition: `top ${glide}, left ${glide}, width ${glide}` }}
      >
        {/* Progress: one segment per step, the current one filled. */}
        <div className="flex gap-1 px-5 pt-4" aria-hidden>
          {steps.map((_, n) => (
            <span
              key={n}
              className={cn("h-1.5 flex-1 rounded-full transition-colors duration-300", n < i ? "bg-red-500/60" : n === i ? "bg-red-500" : "bg-border")}
            />
          ))}
        </div>

        <div key={i} className="flex flex-col gap-3 px-5 pb-5 pt-4 animate-in fade-in-0 duration-300">
          <div className="flex items-start gap-3.5">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-red-500 text-lg font-black text-white tabular-nums">
              {i + 1}
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">
                Step {i + 1} of {steps.length}
              </p>
              <p className="mt-0.5 text-lg font-black leading-snug tracking-wide">{step.title}</p>
            </div>
            <button
              type="button"
              onClick={() => onFinish(false)}
              className="shrink-0 rounded-lg px-2 py-1 text-sm font-semibold text-muted-foreground transition-colors hover:bg-muted/40 hover:text-foreground"
            >
              Exit
            </button>
          </div>

          {status === "missing" ? (
            <>
              <p className="flex items-start gap-2 text-[15px] leading-relaxed text-amber-500">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>
                  <HelpText text={fallback.line} />
                </span>
              </p>
              {shot && (
                <figure className="space-y-2">
                  <figcaption className="flex items-center gap-1.5 text-sm text-muted-foreground">
                    <ImageIcon className="h-4 w-4 shrink-0" />
                    {fallback.caption}
                  </figcaption>
                  <img
                    src={shot.src}
                    width={shot.width}
                    height={shot.height}
                    alt={`Example: ${step.title}`}
                    className="h-auto max-h-[42vh] w-full rounded-lg border border-border bg-background object-contain"
                  />
                  <p className="text-[15px] leading-relaxed text-muted-foreground">
                    <HelpText text={step.body} />
                  </p>
                </figure>
              )}
            </>
          ) : (
            <>
              <p className="text-[15px] leading-relaxed text-muted-foreground">
                <HelpText text={step.body} />
              </p>
              {previewing && shot && (
                <figure className="space-y-2 animate-in fade-in-0 duration-300">
                  <figcaption className="flex items-center gap-1.5 text-sm text-muted-foreground">
                    <ImageIcon className="h-4 w-4 shrink-0" />
                    While we look for it, this is how it looks:
                  </figcaption>
                  <img
                    src={shot.src}
                    width={shot.width}
                    height={shot.height}
                    alt={`Example: ${step.title}`}
                    className="h-auto max-h-[42vh] w-full rounded-lg border border-border bg-background object-contain opacity-80"
                  />
                </figure>
              )}
            </>
          )}

          {status === "found" && step.action === "click" && (
            <p
              className={cn(
                STATUS_TONE_NOTE_CLASS[clickState === "retry" ? "warning" : "error"],
                "flex items-center gap-2.5 border-0 px-3.5 py-2.5 text-sm font-semibold",
              )}
            >
              {clickState === "waiting" ? (
                <>
                  <Loader2 className="h-4 w-4 shrink-0 animate-spin" /> Opening…
                </>
              ) : clickState === "retry" ? (
                <>
                  <RotateCcw className="h-4 w-4 shrink-0" /> It didn't open yet. Click the button in the red box once more.
                </>
              ) : (
                <>
                  <MousePointerClick className="h-4 w-4 shrink-0" /> Click the button in the red box to continue
                </>
              )}
            </p>
          )}
          {status === "search" && (
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 shrink-0 animate-spin" /> Looking for it on the page…
            </p>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            {i > 0 && (
              <button
                type="button"
                onClick={() => go(i - 1)}
                className="rounded-xl border border-border bg-card px-5 py-2.5 text-sm font-semibold text-foreground transition-colors hover:border-accent/50"
              >
                Back
              </button>
            )}
            <button
              type="button"
              onClick={() => go(i + 1)}
              className="rounded-xl bg-accent px-5 py-2.5 text-sm font-semibold text-background transition-colors hover:bg-accent/90"
            >
              {last ? "Done" : "Next"}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
