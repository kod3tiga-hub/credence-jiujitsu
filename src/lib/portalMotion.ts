/**
 * Motion tokens of the member + coach portal.
 *  Pick a token, never a one-off value.
 *
 * Personality: everyday interactions are quick and crisp; only milestones (a stripe, a belt)
 * celebrate. Animate transform and opacity only.
 */

/** Milliseconds. */
export const DURATION = {
  /** Press feedback (scale down on touch). */
  press: 120,
  /** Colour / opacity changes, anything leaving. */
  fast: 150,
  /** Most transitions: dialogs, list swaps, page changes. */
  base: 220,
  /** Sheets and large surfaces. */
  slow: 400,
  /** Milestone celebrations only. */
  celebrate: 900,
} as const;

/** Cubic-bezier control points (Framer Motion takes the array, CSS the string). */
export const EASE = {
  /** Entering. */
  out: [0.2, 0, 0, 1],
  /** Leaving. */
  in: [0.4, 0, 1, 1],
  /** Moving on screen. */
  inOut: [0.4, 0, 0.2, 1],
  /** A release that settles with a small overshoot. */
  settle: [0.34, 1.3, 0.64, 1],
} as const;

export const cssEase = (e: readonly number[]) => `cubic-bezier(${e.join(", ")})`;

/** Framer Motion springs. `bouncy` is for celebrations only. */
export const SPRING = {
  snappy: { type: "spring", stiffness: 500, damping: 35, mass: 1 },
  gentle: { type: "spring", stiffness: 260, damping: 30, mass: 1 },
  bouncy: { type: "spring", stiffness: 380, damping: 14, mass: 1 },
} as const;

export const prefersReducedMotion = (): boolean => {
  try {
    return typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
};

/**
 * A light haptic tick. Only Android browsers have the Vibration API - iOS Safari has no
 * `navigator.vibrate`, so this does nothing there and can never throw.
 */
export function haptic(ms: number): void {
  try {
    if (typeof navigator === "undefined" || typeof navigator.vibrate !== "function") return;
    // Before the first tap Chrome refuses vibration and logs an intervention (a celebration
    // that opens on page load would hit it) - skip it quietly instead.
    const activation = (navigator as Navigator & { userActivation?: { hasBeenActive: boolean } }).userActivation;
    if (activation && !activation.hasBeenActive) return;
    navigator.vibrate(ms);
  } catch {
    /* no haptics on this device */
  }
}
