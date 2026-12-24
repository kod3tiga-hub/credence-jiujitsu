import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useLocation, useNavigationType } from "react-router-dom";
import {
  animate, domAnimation, LazyMotion, m, MotionConfig, useMotionValue, useReducedMotion, useTransform,
  type AnimationPlaybackControls,
} from "framer-motion";
import { cn } from "@/lib/utils";
import { DURATION, EASE, prefersReducedMotion, SPRING } from "@/lib/portalMotion";

/**
 * Shared motion pieces of the member + coach portal. Framer Motion is used only where CSS
 * can't do the job - the bottom sheet (velocity-aware flick + spring), accordion height and
 * the celebration spring - through `LazyMotion` + `domAnimation` and `m` components, the
 * smallest feature set. Everything else is CSS (index.css, `.portal` tokens).
 */

/** Wraps a portal shell. `strict` makes a stray full `motion.*` component throw in development. */
export function PortalMotionProvider({ children }: { children: ReactNode }) {
  return (
    <LazyMotion features={domAnimation} strict>
      <MotionConfig reducedMotion="user">{children}</MotionConfig>
    </LazyMotion>
  );
}

/**
 * The last non-empty value. A dialog whose record is cleared the moment it closes
 * (`open={!!x}` + `setX(null)`) keeps showing that record while its exit animation plays.
 */
export function useHeldValue<T>(value: T | null | undefined): T | null | undefined {
  const held = useRef(value);
  if (value != null) held.current = value;
  return value ?? held.current;
}

/**
 * `portal-stagger` once `key` has changed since mount: give it to a list keyed by the same
 * value and its new rows rise in when the day or filter changes. The first render gets
 * nothing - the page transition already brought the page in.
 */
export function useSwapClass(key: string): string | undefined {
  return useHasChanged(key) ? "portal-stagger" : undefined;
}

/** True once `value` has differed from its first render: animate a change, never the first paint. */
export function useHasChanged(value: string): boolean {
  const first = useRef(value);
  const changed = useRef(false);
  if (value !== first.current) changed.current = true;
  return changed.current;
}

/**
 * Keeps the last thing a component showed on screen for a 150 ms fade after it stops showing
 * anything (an overlay that unmounts the moment it closes). The fading copy takes no clicks.
 * Reduced motion: gone at once.
 */
export function ExitFade({ children }: { children: ReactNode }) {
  const last = useRef<ReactNode>(null);
  const [, rerender] = useState(0);
  const present = children !== null && children !== undefined && children !== false;
  if (present) last.current = children;
  useEffect(() => {
    if (present || !last.current) return;
    const t = window.setTimeout(() => { last.current = null; rerender((n) => n + 1); }, prefersReducedMotion() ? 0 : DURATION.fast);
    return () => window.clearTimeout(t);
  }, [present]);
  if (present) return <>{children}</>;
  return last.current ? <div className="portal-leaving contents">{last.current}</div> : null;
}

// Page transitions (phone shells)

type RouteDir = "forward" | "back" | "fade";

/** Navigation state a Back button passes so the next page slides in from the left. */
export const BACK_NAV_STATE = { portalDir: "back" } as const;

const depthOf = (path: string) => path.split("/").filter(Boolean).length;

/**
 * The phone shells' page transition: forward slides in from the right, Back (the header's
 * back button, the browser's Back, or a shallower page) from the left, and switching between
 * two tabs crossfades. It animates the wrapper with the Web Animations API on a path change,
 * so the page is never remounted (sub-routes of one module keep their state).
 */
export function RouteMotion({ isTabRoot, children, className }: { isTabRoot: (path: string) => boolean; children: ReactNode; className?: string }) {
  const { pathname, state } = useLocation();
  const navType = useNavigationType();
  const ref = useRef<HTMLDivElement>(null);
  const prev = useRef<string | null>(null);
  const running = useRef<Animation | null>(null);

  useLayoutEffect(() => {
    const from = prev.current;
    prev.current = pathname;
    const el = ref.current;
    if (from === null || from === pathname || !el?.animate) return;
    const back = navType === "POP" || (state as { portalDir?: string } | null)?.portalDir === "back";
    const toTab = isTabRoot(pathname);
    const dir: RouteDir = back ? "back" : toTab ? "fade" : depthOf(pathname) < depthOf(from) ? "back" : "forward";
    running.current?.cancel();
    const reduce = prefersReducedMotion();
    const frames: Keyframe[] =
      reduce || dir === "fade"
        ? [{ opacity: 0 }, { opacity: 1 }]
        : [{ opacity: 0, transform: `translateX(${dir === "back" ? -24 : 24}px)` }, { opacity: 1, transform: "none" }];
    running.current = el.animate(frames, {
      duration: reduce ? 100 : dir === "fade" ? DURATION.fast : DURATION.base,
      easing: reduce ? "linear" : `cubic-bezier(${EASE.out.join(",")})`,
    });
    // isTabRoot is a stable module function in both shells.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname]);

  return (
    <div ref={ref} data-route-motion="" className={cn("flex flex-1 flex-col", className)}>
      {children}
    </div>
  );
}

// Bottom sheet

/**
 * Downward speed at release, px/s, over the last 100 ms of pointer moves. A finger that stopped
 * before lifting has no speed. (Framer's `getVelocity()` reads 0 once the last update is 30 ms
 * old, which pointer events - not frame-aligned - often are.)
 */
export function releaseSpeed(trail: { t: number; y: number }[], upAt: number): number {
  const last = trail[trail.length - 1];
  if (!last || upAt - last.t > 100) return 0;
  const first = trail.find((p) => last.t - p.t <= 100) ?? last;
  const dt = last.t - first.t;
  return dt > 0 ? ((last.y - first.y) / dt) * 1000 : 0;
}

const NO_DRAG = "button, a, input, textarea, select, label, [role='checkbox'], [data-sheet-nodrag]";

/**
 * The portal's bottom sheet: slides up on open and down on close, follows the finger, and on
 * release either springs back or - pulled past a third of its height, or flicked down faster than 500 px/s -
 * closes, carrying the flick's velocity. The backdrop fades with the pull. Interruptible:
 * reopening mid-exit, or grabbing it mid-spring, picks up from where it is.
 *
 * `header` is the drag area when given (the body scrolls); otherwise the whole panel drags.
 * Rendered into <body> so a transformed ancestor (a page transition) can't offset it.
 * Reduced motion: a 100 ms fade, no slide.
 */
export function BottomSheet({ open, onClose, label, header, children, className, zIndex = 80, overlayClassName = "bg-black/[.72]" }: {
  open: boolean;
  onClose: () => void;
  label: string;
  header?: ReactNode;
  children: ReactNode;
  /** The panel: shape, padding, layout. Defaults to an auto-height card. */
  className?: string;
  zIndex?: number;
  overlayClassName?: string;
}) {
  const [mounted, setMounted] = useState(open);
  if (open && !mounted) setMounted(true);
  const reduce = useReducedMotion();
  const panel = useRef<HTMLDivElement>(null);
  const y = useMotionValue(0);
  const fade = useMotionValue(0);
  const height = useRef(1);
  const entered = useRef(false);
  const releaseVelocity = useRef(0);
  const controls = useRef<AnimationPlaybackControls | null>(null);
  const drag = useRef<{ start: number; base: number; trail: { t: number; y: number }[] } | null>(null);
  const backdrop = useTransform(y, (v) => 1 - Math.min(1, Math.max(0, v) / height.current));

  useLayoutEffect(() => {
    if (!mounted) return;
    const el = panel.current;
    if (!el) return;
    height.current = Math.max(1, el.offsetHeight);
    controls.current?.stop();
    if (open) {
      if (!entered.current) {
        entered.current = true;
        y.set(reduce ? 0 : height.current);
        fade.set(reduce ? 0 : 1);
        el.focus({ preventScroll: true });
      }
      controls.current = reduce ? animate(fade, 1, { duration: 0.1, ease: "linear" }) : animate(y, 0, SPRING.gentle);
      return;
    }
    let finished = false;
    const done = () => {
      if (finished) return;
      finished = true;
      controls.current?.stop();
      entered.current = false;
      setMounted(false);
    };
    const v = releaseVelocity.current;
    releaseVelocity.current = 0;
    controls.current = reduce
      ? animate(fade, 0, { duration: 0.1, ease: "linear", onComplete: done })
      : v > 50
        // A flick carries its speed; the sheet is gone the moment it clears the screen edge,
        // not when the spring finally comes to rest below it.
        ? animate(y, height.current, { ...SPRING.gentle, velocity: v, onUpdate: (at) => { if (at >= height.current) done(); }, onComplete: done })
        : animate(y, height.current, { duration: DURATION.base / 1000, ease: [...EASE.in], onComplete: done });
  }, [open, mounted, reduce, y, fade]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  useEffect(() => () => controls.current?.stop(), []);

  // While a sheet is open the portal's toasts move to the top of the screen, so a toast never
  // covers the sheet's buttons (index.css, `.portal-toast-viewport`). Counted, for a sheet
  // opened over another.
  useEffect(() => {
    if (!open || typeof document === "undefined") return;
    const root = document.documentElement;
    const n = Number(root.dataset.portalSheets || "0") + 1;
    root.dataset.portalSheets = String(n);
    return () => {
      const left = Number(root.dataset.portalSheets || "1") - 1;
      if (left > 0) root.dataset.portalSheets = String(left);
      else delete root.dataset.portalSheets;
    };
  }, [open]);

  if (!mounted || typeof document === "undefined") return null;

  const dragProps = {
    onPointerDown: (e: ReactPointerEvent<HTMLElement>) => {
      if (!open || e.button !== 0 || (e.target as HTMLElement).closest(NO_DRAG)) return;
      // A mouse press would otherwise select text, and the next one start a native drag that
      // cancels the pointer mid-pull.
      if (e.pointerType === "mouse") e.preventDefault();
      controls.current?.stop();
      drag.current = { start: e.clientY, base: y.get(), trail: [{ t: e.timeStamp, y: e.clientY }] };
      e.currentTarget.setPointerCapture?.(e.pointerId);
    },
    onPointerMove: (e: ReactPointerEvent<HTMLElement>) => {
      const d = drag.current;
      if (!d) return;
      d.trail.push({ t: e.timeStamp, y: e.clientY });
      if (d.trail.length > 8) d.trail.shift();
      const next = d.base + e.clientY - d.start;
      // Pulling up past the resting point gives a little, then stops.
      y.set(next < 0 ? next * 0.2 : next);
    },
    onPointerUp: (e: ReactPointerEvent<HTMLElement>) => {
      const g = drag.current;
      if (!g) return;
      drag.current = null;
      const v = releaseSpeed(g.trail, e.timeStamp);
      const d = y.get();
      if (d > height.current * 0.35 || (v > 500 && d > 12)) {
        releaseVelocity.current = Math.max(0, v);
        onClose();
      } else {
        controls.current = animate(y, 0, { ...SPRING.gentle, velocity: v });
      }
    },
    onPointerCancel: () => {
      if (!drag.current) return;
      drag.current = null;
      controls.current = animate(y, 0, SPRING.gentle);
    },
  };

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={label}
      className={cn("portal fixed inset-0 flex flex-col justify-end font-sans text-white", !open && "pointer-events-none")}
      style={{ zIndex }}
    >
      <m.div aria-hidden className={cn("absolute inset-0", overlayClassName)} style={{ opacity: reduce ? fade : backdrop }} onClick={onClose} />
      <m.div
        ref={panel}
        tabIndex={-1}
        className={cn(
          "relative flex w-full flex-col rounded-t-[24px] border-t border-portal-edge bg-portal-card outline-none",
          !header && "touch-none select-none",
          className,
        )}
        style={{ y, opacity: reduce ? fade : 1 }}
        {...(header ? {} : dragProps)}
      >
        {header && <div className="flex-none touch-none select-none" {...dragProps}>{header}</div>}
        {children}
      </m.div>
    </div>,
    document.body,
  );
}

// Success check

/**
 * A check that draws itself (SVG path), for a success that just happened: a booking made, a
 * check-in recorded. `ring` adds the circle, drawn first. `play={false}` shows it already
 * drawn, so the same icon can stay on screen after the moment has passed without a swap.
 * Reduced motion: shown drawn, no animation.
 */
export function DrawnCheck({ size = 20, color = "currentColor", ring = false, play = true, strokeWidth = 2.5, className }: {
  size?: number;
  color?: string;
  ring?: boolean;
  play?: boolean;
  strokeWidth?: number;
  className?: string;
}) {
  return (
    <svg
      aria-hidden
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={cn("flex-none", play && "portal-drawn-check", ring && "portal-drawn-check-ring", className)}
    >
      {ring && <circle cx={12} cy={12} r={10} pathLength={100} />}
      <path d={ring ? "m7.5 12.5 3 3 6-6.5" : "M20 6 9 17l-5-5"} pathLength={100} />
    </svg>
  );
}
