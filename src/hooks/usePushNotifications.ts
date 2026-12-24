import { useCallback, useEffect, useState } from "react";
import { useAuthContext } from "@/contexts/AuthContext";
import { toast } from "@/hooks/use-toast";
import { failureSentence } from "@/lib/failureMessage";
import {
  basicPushStatus, disablePush, enablePush, loadOneSignal, pushStatusFor, type PushStatus,
} from "@/lib/pushNotifications";

/**
 * The push switch for the signed-in account on this device. `status` is null while it is
 * being worked out; "unconfigured" means the feature is hidden (no OneSignal App ID).
 * The SDK is loaded as soon as a switch is on screen, so the click can ask for permission
 * straight away (Safari only allows it inside the click).
 */
export function usePushNotifications() {
  const { user } = useAuthContext();
  const userId = user?.id ?? null;
  const [status, setStatus] = useState<PushStatus | null>(() => basicPushStatus());
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!userId) return;
    const basic = basicPushStatus();
    if (basic) {
      setStatus(basic);
      return;
    }
    let cancelled = false;
    loadOneSignal()
      .then((oneSignal) => !cancelled && setStatus(pushStatusFor(oneSignal, userId)))
      .catch((err) => {
        // Most often: this origin is not the OneSignal app's Site URL (e.g. localhost).
        console.error("Push notifications unavailable:", err);
        if (!cancelled) setStatus("unavailable");
      });
    return () => {
      cancelled = true;
    };
  }, [userId]);

  const setOn = useCallback(
    async (on: boolean) => {
      if (!userId || busy) return;
      setBusy(true);
      try {
        const next = on ? await enablePush(userId) : await disablePush();
        setStatus(next);
        if (next === "on") toast({ title: "Push notifications on", description: "This device will get your notifications." });
        else if (next === "denied") toast({ title: "Notifications are blocked", description: "Allow notifications for this site in your browser settings, then try again.", tone: "info" });
        else if (!on) toast({ title: "Push notifications off", description: "Your notifications still arrive in the app.", tone: "info" });
      } catch (err) {
        toast({
          title: "Error",
          description: failureSentence(err, "Push notifications could not be changed. Please try again."),
          variant: "destructive",
        });
      } finally {
        setBusy(false);
      }
    },
    [userId, busy],
  );

  return { status, busy, setOn };
}

/** The one-line explanation shown under the push switch. */
export function pushStatusText(status: PushStatus | null): string {
  switch (status) {
    case "on":
      return "This device gets your notifications, even when the app is closed.";
    case "install":
      return "On iPhone, add Credence to your Home Screen first (Share → Add to Home Screen), then open it from there to turn this on.";
    case "denied":
      return "Notifications are blocked for this site. Allow them in your browser settings, then come back here.";
    case "unsupported":
      return "This browser can’t receive push notifications.";
    case "unavailable":
      return "Push notifications can’t start right now. Please try again later.";
    default:
      return "Get your notifications on this device, even when the app is closed.";
  }
}
