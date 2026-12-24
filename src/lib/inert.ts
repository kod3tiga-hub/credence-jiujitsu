/**
 * Spread onto an element to make it `inert`: no focus, no clicks, skipped by screen readers and by
 * accessibility checkers. React 18 drops an unknown boolean prop; `inert=""` reaches the DOM as an
 * attribute. Use it for content that is on screen but out of play (a hidden bar, a closed viewer,
 * a session that has already started).
 */
export const INERT = { inert: "" } as Record<string, string>;
