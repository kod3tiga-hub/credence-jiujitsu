/**
 * Error tracking (Sentry). Sentry starts only on production (`VITE_SENTRY_DSN`, `src/main.tsx`);
 * anywhere else every call here does nothing, because `captureException` without a started client
 * is a no-op.
 *
 * Sentry on its own only sees errors nothing caught, and this app catches almost every one: a
 * crash lands in `AppErrorBoundary`, a failed load or save in a recovery message. So the places
 * that catch them also report them here:
 * - `trackCrash()` from `AppErrorBoundary` (`src/App.tsx`), for everyone, guests included;
 * - `trackFailure()` from the failure log's `send()` (`src/lib/failureLog.ts`), once per episode,
 *   with the same message the `app_failures` row keeps (no Postgres `details`, no typed value).
 */
import * as Sentry from "@sentry/react";

export interface TrackedFailure {
  kind: string;
  what: string;
  surface: string;
  reason: string;
  /** The page's route pattern (`/admin/members/:id`), never an id. */
  path: string;
  /** Already free of typed values (`errorMessageOf(…, { withDetails: false })`). */
  message: string;
}

/** A failure a signed-in person saw a recovery message for. Never throws. */
export function trackFailure(failure: TrackedFailure): void {
  try {
    const error = new Error(failure.message);
    error.name = `${failure.kind} failure`;
    Sentry.captureException(error, {
      level: "error",
      tags: { kind: failure.kind, what: failure.what, surface: failure.surface, reason: failure.reason, page: failure.path },
      // Every failure is raised in the same place (`send()`), so Sentry's default grouping by stack
      // would put them all in one issue: group by what failed and its message instead.
      fingerprint: [failure.kind, failure.what, failure.message.slice(0, 200)],
    });
  } catch {
    // never in the way
  }
}

/** A render crash caught by the app's error boundary. Never throws. */
export function trackCrash(error: unknown, componentStack?: string | null): void {
  try {
    Sentry.captureException(error, {
      level: "fatal",
      tags: { kind: "crash" },
      contexts: componentStack ? { react: { componentStack } } : undefined,
    });
  } catch {
    // never in the way
  }
}
