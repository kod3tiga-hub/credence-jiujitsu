/**
 * Being offline.
 *
 * The device's own online flag decides. While it is off, the portals and the admin panel show
 * `OfflineBanner`, and an action - book, cancel, check in, upload a proof, save - is **refused
 * before anything is sent**, with a sentence that says so. Nothing is queued to send later: a
 * queued booking could land on a full class or past the 4-hour cutoff. The screen keeps what the
 * person chose or typed, because the refusal comes back like any other failed attempt.
 */

/**
 * The light BJJ lines the member and coach portals show, one picked at random each time the
 * banner appears. **The owner edits this list** - keep each line short; the facts follow it.
 */
export const OFFLINE_LIGHT_LINES = [
  "You're offline — even the best guard gets passed sometimes.",
  "Connection tapped out. We'll pick up where you left off.",
  "No signal. Breathe, reset your grip — we're reconnecting.",
  "Lost connection. Good time for a water break.",
  "Stalemate with the Wi-Fi. Hang tight.",
] as const;

/** What follows the light line in the portals. */
export const OFFLINE_PORTAL_FACTS = "Your bookings are safe. We'll reconnect automatically.";
/** Payment screens and the admin panel: no joke where money or staff work is on screen. */
export const OFFLINE_NEUTRAL = "You're offline. Nothing was sent — we'll reconnect automatically.";

export function pickOfflineLine(random = Math.random): string {
  return OFFLINE_LIGHT_LINES[Math.floor(random() * OFFLINE_LIGHT_LINES.length)];
}

/** Portal screens where money is handled: Membership (plans, invoices, proof upload), the cart, orders. */
export function isPaymentScreen(pathname: string): boolean {
  return pathname.startsWith("/user/membership") || pathname.startsWith("/user/merch/cart") || pathname.startsWith("/user/orders");
}

export function offlineBannerText({ surface, pathname, line }: { surface: "portal" | "admin"; pathname: string; line: string }): string {
  if (surface === "admin" || isPaymentScreen(pathname)) return OFFLINE_NEUTRAL;
  return `${line} ${OFFLINE_PORTAL_FACTS}`;
}

export function isOffline(): boolean {
  return typeof navigator !== "undefined" && navigator.onLine === false;
}

/** "You're offline - this booking wasn't sent. Try again when you're back." (`plural`: "these photos weren't"). */
export function offlineMessage(what: string, plural = false): string {
  return `You're offline — ${plural ? "these" : "this"} ${what} ${plural ? "weren't" : "wasn't"} sent. Try again when you're back.`;
}

/** An action refused because the device is offline. Its message is the sentence to show. */
export class OfflineError extends Error {
  constructor(what: string, plural = false) {
    super(offlineMessage(what, plural));
    this.name = "OfflineError";
  }
}

/** The sentence for a failed save: the offline refusal's own words, else the caller's. */
export function failureText(error: unknown, fallback: string): string {
  return error instanceof OfflineError ? error.message : fallback;
}

/** Call first in an action: throws `OfflineError` while offline, so nothing is sent. */
export function refuseWhileOffline(what: string): void {
  if (isOffline()) throw new OfflineError(what);
}
