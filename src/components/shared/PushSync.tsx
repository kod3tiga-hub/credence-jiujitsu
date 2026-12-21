import { useEffect } from "react";
import { useAuthContext } from "@/contexts/AuthContext";
import { syncPushForUser } from "@/lib/pushNotifications";

/**
 * Keeps web push in step with who is signed in (see src/lib/pushNotifications.ts): the
 * account that switched push on gets it back when it signs in here, and signing out stops
 * this device receiving that account's messages. Renders nothing; does nothing for a
 * browser that never had push switched on.
 */
export function PushSync() {
  const { user, authResolved } = useAuthContext();
  const userId = user?.id ?? null;

  useEffect(() => {
    if (!authResolved) return;
    syncPushForUser(userId).catch((err) => console.warn("Push sync skipped:", err));
  }, [authResolved, userId]);

  return null;
}
