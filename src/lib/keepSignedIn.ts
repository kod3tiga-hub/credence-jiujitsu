/**
 * "Keep me signed in" on the Sign In screen.
 *
 * - Ticked   ("keep")    - the session survives closing the browser, and the 30-minute
 *                          inactivity logout (`SessionGuard`) is switched off.
 * - Unticked ("session") - the session ends when the whole browser is closed; the
 *                          30-minute inactivity logout stays on.
 * - No choice ("legacy") - signed in before this existed: behaves as before (survives a
 *                          restart, 30-minute logout on), so a deploy signs nobody out.
 *
 * The Supabase session always lives in localStorage (`integrations/supabase/client.ts` is
 * generated - don't edit it), so every tab shares it. "Browser closed" is detected instead:
 * every open tab writes a heartbeat to localStorage, and a tab also marks its own
 * sessionStorage. A tab that opens with no mark of its own and no fresh heartbeat from
 * another tab is the first tab of a new browser session - for "session", its saved tokens
 * are dropped before the Supabase client reads them. A reload keeps the tab's mark; a new
 * tab next to an open one sees the fresh heartbeat. `main.tsx` imports this module first,
 * so `endSessionIfBrowserClosed()` runs before the Supabase client module is evaluated.
 */

export type KeepSignedIn = "keep" | "session" | "legacy";

const PREF_KEY = "credence-keep-signed-in";
const ALIVE_KEY = "credence-tab-alive";
const TAB_KEY = "credence-tab-open";

export const HEARTBEAT_MS = 15_000;
/** Longer than Chrome's once-a-minute timer throttling of a long-hidden tab. */
export const CLOSED_AFTER_MS = 90_000;

export function readKeepSignedIn(): KeepSignedIn {
  try {
    const v = localStorage.getItem(PREF_KEY);
    return v === "1" ? "keep" : v === "0" ? "session" : "legacy";
  } catch {
    return "legacy";
  }
}

export function setKeepSignedIn(keep: boolean): void {
  try {
    localStorage.setItem(PREF_KEY, keep ? "1" : "0");
  } catch {
    // storage unavailable - the session behaves as "legacy"
  }
}

/** The 30-minute inactivity logout applies unless the member ticked the box. */
export const inactivityLogoutApplies = (pref: KeepSignedIn = readKeepSignedIn()) => pref !== "keep";

/** Supabase's own keys: `sb-<project>-auth-token` and its `-code-verifier`. */
export const isAuthStorageKey = (key: string) => key.startsWith("sb-") && key.includes("-auth-token");

export function browserWasClosed(s: { pref: KeepSignedIn; tabMarked: boolean; lastAlive: number | null; now: number }): boolean {
  if (s.pref !== "session" || s.tabMarked) return false;
  return s.lastAlive === null || s.now - s.lastAlive > CLOSED_AFTER_MS;
}

export function endSessionIfBrowserClosed(now = Date.now()): boolean {
  try {
    const raw = localStorage.getItem(ALIVE_KEY);
    const closed = browserWasClosed({
      pref: readKeepSignedIn(),
      tabMarked: sessionStorage.getItem(TAB_KEY) === "1",
      lastAlive: raw ? Number(raw) || null : null,
      now,
    });
    if (closed) {
      for (let i = localStorage.length - 1; i >= 0; i--) {
        const key = localStorage.key(i);
        if (key && isAuthStorageKey(key)) localStorage.removeItem(key);
      }
    }
    return closed;
  } catch {
    return false;
  }
}

export function startTabHeartbeat(): void {
  const beat = () => {
    try {
      localStorage.setItem(ALIVE_KEY, String(Date.now()));
    } catch {
      // storage unavailable
    }
  };
  try {
    sessionStorage.setItem(TAB_KEY, "1");
  } catch {
    // storage unavailable
  }
  beat();
  window.setInterval(beat, HEARTBEAT_MS);
  document.addEventListener("visibilitychange", beat);
}
