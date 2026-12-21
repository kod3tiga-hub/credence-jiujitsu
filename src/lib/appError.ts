/**
 * Rules for the app-wide error screen (`AppErrorFallback`).
 *
 * The one crash a visitor can hit through no bug of ours is a missing code chunk right
 * after a deploy: the open tab still asks for the old `assets/*.js` names, which no longer
 * exist. Reloading fetches the new build, so that case reloads itself - once, guarded by a
 * sessionStorage timestamp so a chunk that is truly broken cannot loop.
 */

const CHUNK_ERROR_PATTERNS = [
  "failed to fetch dynamically imported module",
  "error loading dynamically imported module",
  "importing a module script failed",
  "loading chunk",
  "loading css chunk",
  // Vite's own preload helper, when a page's CSS file is gone.
  "unable to preload css",
  // A missing chunk answered with an HTML page instead of a 404.
  "is not a valid javascript mime type",
  "expected a javascript module script",
];

export function isChunkLoadError(message: string | null | undefined): boolean {
  const m = (message || "").toLowerCase();
  return CHUNK_ERROR_PATTERNS.some((p) => m.includes(p));
}

const RELOAD_KEY = "credence-chunk-reload-at";
/** A second chunk failure within this window is a real fault, not a deploy. */
export const CHUNK_RELOAD_WINDOW_MS = 30_000;

export function shouldAutoReload(lastReloadAt: number | null, now: number): boolean {
  return lastReloadAt === null || now - lastReloadAt > CHUNK_RELOAD_WINDOW_MS;
}

/** Reloads once for a chunk error. Returns whether it did. */
export function reloadForChunkError(now = Date.now()): boolean {
  try {
    const raw = sessionStorage.getItem(RELOAD_KEY);
    if (!shouldAutoReload(raw ? Number(raw) || null : null, now)) return false;
    sessionStorage.setItem(RELOAD_KEY, String(now));
  } catch {
    return false;
  }
  window.location.reload();
  return true;
}

/** What "Copy for support" puts on the clipboard - enough to find the fault. */
export function errorReport(message: string, path: string, at: Date): string {
  return [`Error: ${message}`, `Page: ${path}`, `Time: ${at.toISOString()}`, `Browser: ${navigator.userAgent}`].join("\n");
}

/**
 * The message `errorReport` copies for any failure: an `Error`, a string, or a Supabase error object (message · code · details).
 * `withDetails: false` leaves out Postgres's `details`, which can repeat a value the person typed
 * ("Key (email)=(…) already exists") - the failure log keeps none (Privacy Policy).
 */
export function errorMessageOf(error: unknown, { withDetails = true }: { withDetails?: boolean } = {}): string {
  // A failure put into words (`FailureWithCause`, `src/lib/failureMessage.ts`): the raw error behind it too.
  const cause = error && typeof error === "object" ? (error as { cause?: unknown }).cause : undefined;
  if (error instanceof Error && cause !== undefined) return `${error.message || error.name} — cause: ${errorMessageOf(cause, { withDetails })}`;
  if (error instanceof Error) return error.message || error.name;
  if (typeof error === "string") return error;
  if (error && typeof error === "object") {
    const e = error as { message?: unknown; code?: unknown; details?: unknown };
    const text = [e.message, e.code && `code ${String(e.code)}`, withDetails && e.details].filter(Boolean).join(" · ");
    if (text) return text;
  }
  return "Unknown error";
}
