import { useAuthContext } from "@/contexts/AuthContext";
import { useInactivityTimer } from "@/hooks/useInactivityTimer";
import { SessionTimeoutModal } from "@/components/SessionTimeoutModal";
import { inactivityLogoutApplies } from "@/lib/keepSignedIn";

/**
 * Drives the 30-minute inactivity logout. On timeout the session is signed out and
 * `SessionTimeoutModal` takes over the screen, so the user can re-enter their password and carry
 * on where they were. Deliberately no redirect to /auth: that would throw away whatever was open.
 * The modal offers a "sign in as someone else" way out to /auth.
 */
export function SessionGuard() {
  const { user, timedOut, triggerTimeout } = useAuthContext();

  // Off for a session signed in with "Keep me signed in" ticked (src/lib/keepSignedIn.ts).
  useInactivityTimer(triggerTimeout, !!user && !timedOut && inactivityLogoutApplies());

  if (!timedOut) return null;
  return <SessionTimeoutModal />;
}
