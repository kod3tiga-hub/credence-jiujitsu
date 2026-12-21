// Web push through OneSignal.
//
// A device is linked to an account by the database, not by OneSignal: after the browser
// subscribes, its OneSignal subscription id is registered with `register_push_subscription`,
// which keys it by auth.uid. The `send-push` edge function reads that table. OneSignal's
// own `login(external_id)` is deliberately not used - anyone who knew another user's id could
// call it from the console and receive that user's notifications.
//
// Push is per account per device. Signing out opts this device out at OneSignal (so a shared
// browser stops showing the last user's messages); the account that switched it on gets it
// back automatically when it signs in here again (`OWNER_KEY`).
//
// The SDK is only downloaded for a signed-in account that switched push on, or when a push
// setting is on screen - never for a guest.
//
// VITE_ONESIGNAL_APP_ID is the public App ID (OneSignal → Settings → Keys & IDs). Left unset,
// the whole feature is hidden.

import { supabase } from "@/integrations/supabase/client";
import { currentPhonePlatform, isStandaloneDisplay } from "@/lib/installApp";

type PushSubscriptionApi = {
  id: string | null | undefined;
  optedIn: boolean | undefined;
  optIn: () => Promise<void>;
  optOut: () => Promise<void>;
  addEventListener: (event: "change", listener: () => void) => void;
  removeEventListener: (event: "change", listener: () => void) => void;
};

type OneSignalApi = {
  init: (options: Record<string, unknown>) => Promise<void>;
  Notifications: {
    isPushSupported: () => boolean;
    requestPermission: () => Promise<void>;
  };
  User: { PushSubscription: PushSubscriptionApi };
};

declare global {
  interface Window {
    OneSignalDeferred?: Array<(oneSignal: OneSignalApi) => void>;
  }
}

const APP_ID = (import.meta.env.VITE_ONESIGNAL_APP_ID as string | undefined)?.trim() || "";
const SDK_URL = "https://cdn.onesignal.com/sdks/web/v16/OneSignalSDK.page.js";
/** Which account switched push on in this browser. */
const OWNER_KEY = "push:owner";
const SUBSCRIPTION_WAIT_MS = 15_000;

export type PushStatus =
  | "unconfigured" // no App ID - the feature is hidden
  | "unsupported" // this browser cannot receive web push
  | "install" // iPhone/iPad in a browser tab - add to Home Screen first
  | "denied" // the visitor blocked notifications for the site
  | "unavailable" // OneSignal would not start here (another origin than its Site URL, blocked script)
  | "off"
  | "on";

export function isPushConfigured(): boolean {
  return APP_ID.length > 0;
}

function readOwner(): string | null {
  try {
    return localStorage.getItem(OWNER_KEY);
  } catch {
    return null;
  }
}

function writeOwner(userId: string | null) {
  try {
    if (userId) localStorage.setItem(OWNER_KEY, userId);
    else localStorage.removeItem(OWNER_KEY);
  } catch {
    // Storage blocked: push still works, it just is not restored on the next sign-in.
  }
}

/** What the browser allows before the SDK is loaded - "install" and "unsupported" need no SDK. */
export function basicPushStatus(): PushStatus | null {
  if (!isPushConfigured()) return "unconfigured";
  if (currentPhonePlatform() === "ios" && !isStandaloneDisplay()) return "install";
  if (!("serviceWorker" in navigator) || !("Notification" in window) || !("PushManager" in window)) {
    return "unsupported";
  }
  if (Notification.permission === "denied") return "denied";
  return null;
}

let sdkPromise: Promise<OneSignalApi> | null = null;

export function loadOneSignal(): Promise<OneSignalApi> {
  if (sdkPromise) return sdkPromise;
  sdkPromise = new Promise<OneSignalApi>((resolve, reject) => {
    window.OneSignalDeferred = window.OneSignalDeferred || [];
    window.OneSignalDeferred.push(async (OneSignal) => {
      try {
        await OneSignal.init({
          appId: APP_ID,
          serviceWorkerPath: "OneSignalSDKWorker.js",
          serviceWorkerParam: { scope: "/" },
          allowLocalhostAsSecureOrigin: true,
          // Consent is given in our own settings, per account - no OneSignal prompts,
          // no "thanks for subscribing" push, and no silent re-subscribe after a sign-out.
          autoResubscribe: false,
          welcomeNotification: { disable: true },
          notifyButton: { enable: false },
        });
        resolve(OneSignal);
      } catch (err) {
        reject(err);
      }
    });
    const script = document.createElement("script");
    script.src = SDK_URL;
    script.defer = true;
    script.onerror = () => reject(new Error("Push notifications could not be loaded"));
    document.head.appendChild(script);
  }).catch((err) => {
    sdkPromise = null;
    throw err;
  });
  return sdkPromise;
}

/** The status for this account on this device, once the SDK is loaded. */
export function pushStatusFor(oneSignal: OneSignalApi, userId: string): PushStatus {
  const basic = basicPushStatus();
  if (basic) return basic;
  if (!oneSignal.Notifications.isPushSupported()) return "unsupported";
  const sub = oneSignal.User.PushSubscription;
  return sub.optedIn && sub.id && readOwner() === userId ? "on" : "off";
}

function waitForSubscriptionId(sub: PushSubscriptionApi): Promise<string | null> {
  if (sub.id && sub.optedIn) return Promise.resolve(sub.id);
  return new Promise((resolve) => {
    const done = (value: string | null) => {
      window.clearTimeout(timer);
      sub.removeEventListener("change", onChange);
      resolve(value);
    };
    const onChange = () => {
      if (sub.id && sub.optedIn) done(sub.id);
    };
    const timer = window.setTimeout(() => done(sub.id && sub.optedIn ? sub.id : null), SUBSCRIPTION_WAIT_MS);
    sub.addEventListener("change", onChange);
  });
}

async function registerDevice(subscriptionId: string) {
  // Not in the generated types yet.
  const { error } = await (supabase as any).rpc("register_push_subscription", {
    p_subscription_id: subscriptionId,
  });
  if (error) throw error;
}

/** Switch push on for this account on this device. Call it from a click. */
export async function enablePush(userId: string): Promise<PushStatus> {
  const oneSignal = await loadOneSignal();
  await oneSignal.Notifications.requestPermission();
  if (Notification.permission === "denied") return "denied";
  if (Notification.permission !== "granted") return "off";

  const sub = oneSignal.User.PushSubscription;
  if (!sub.optedIn) await sub.optIn();
  const id = await waitForSubscriptionId(sub);
  if (!id) throw new Error("This device could not be registered for push notifications.");

  await registerDevice(id);
  writeOwner(userId);
  return "on";
}

/** Switch push off for this account on this device. */
export async function disablePush(): Promise<PushStatus> {
  const oneSignal = await loadOneSignal();
  const sub = oneSignal.User.PushSubscription;
  const id = sub.id;
  await sub.optOut();
  writeOwner(null);
  if (id) {
    await (supabase as any).rpc("unregister_push_subscription", { p_subscription_id: id });
  }
  return "off";
}

/**
 * Keep this device in step with who is signed in. Runs on every sign-in and sign-out; only
 * loads the SDK when this browser has had push switched on.
 */
export async function syncPushForUser(userId: string | null): Promise<void> {
  if (!isPushConfigured()) return;
  const owner = readOwner();
  if (!owner) return;
  if (basicPushStatus()) return;

  const oneSignal = await loadOneSignal();
  const sub = oneSignal.User.PushSubscription;

  if (userId && userId === owner && Notification.permission === "granted") {
    if (!sub.optedIn) await sub.optIn();
    const id = await waitForSubscriptionId(sub);
    if (id) await registerDevice(id);
    return;
  }

  // Signed out, or someone else signed in: this device stops receiving the owner's messages.
  if (sub.optedIn) await sub.optOut();
}
