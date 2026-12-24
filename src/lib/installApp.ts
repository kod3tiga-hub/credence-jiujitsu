/**
 * Installing Credence on a phone: the site added to the Home Screen
 * opens full screen from its icon, like an app. Nothing here is a native app - the manifest
 * (`public/manifest.webmanifest`) and the tags in `index.html` do the installing; this module
 * answers the questions the small "Install app" offer needs:
 *
 *   - is the app already running from the icon? (then never offer it, and Google sign-in must
 *     stay in the same window - `src/lib/googleIdentity.ts`)
 *   - which phone is it? (iPhone has no install prompt, only Share → Add to Home Screen)
 *   - has the member closed the Home strip? (closed once, gone for good on this device)
 *   - Android's own install prompt, caught once at boot so the How button can show it later.
 */

import { currentInAppBrowser } from "@/lib/inAppBrowser";

export type PhonePlatform = "ios" | "android" | "other";

/** The offer's one line, the same in every place it shows. */
export const INSTALL_LINE = "Install Credence on your phone";
/** The phone outline the offer uses in the portal (Lucide `smartphone`). */
export const PHONE_ICON_PATHS: [string, string] = ["M7 2h10a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2z", "M12 18h.01"];

/** iPadOS reports a Mac user agent; a Mac has no touch points, an iPad has five. */
export function phonePlatform(userAgent: string | null | undefined, maxTouchPoints = 0): PhonePlatform {
  if (!userAgent) return "other";
  if (/iPhone|iPad|iPod/.test(userAgent) || (userAgent.includes("Macintosh") && maxTouchPoints > 1)) return "ios";
  if (/\bAndroid\b/i.test(userAgent)) return "android";
  return "other";
}

export function currentPhonePlatform(): PhonePlatform {
  try {
    return typeof navigator === "undefined" ? "other" : phonePlatform(navigator.userAgent, navigator.maxTouchPoints);
  } catch {
    return "other";
  }
}

/** Opened from the Home Screen icon: Android reports the display mode, iPhone `navigator.standalone`. */
export function isStandaloneDisplay(): boolean {
  try {
    if (typeof window === "undefined") return false;
    return (
      window.matchMedia?.("(display-mode: standalone)").matches === true ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true
    );
  } catch {
    return false;
  }
}

/**
 * The offer shows on a phone browser only: never on a computer, never inside the installed app,
 * and never in an Instagram / Facebook / … webview, which cannot add anything to the Home Screen.
 */
export function shouldOfferInstall(s: { platform: PhonePlatform; standalone: boolean; inApp: boolean; installed: boolean }): boolean {
  return s.platform !== "other" && !s.standalone && !s.inApp && !s.installed;
}

// The Home strip, closed once

const STRIP_CLOSED_KEY = "credence-install-strip-closed";

export function installStripClosed(): boolean {
  try {
    return localStorage.getItem(STRIP_CLOSED_KEY) === "1";
  } catch {
    return false;
  }
}

export function closeInstallStrip(): void {
  try {
    localStorage.setItem(STRIP_CLOSED_KEY, "1");
  } catch {
    // Storage blocked: the strip goes for this visit and may come back on the next one.
  }
}

// Android's install prompt

/** Chrome-only event, not in the DOM types. */
type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

let deferredPrompt: BeforeInstallPromptEvent | null = null;
let installedThisVisit = false;
let captured = false;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((fn) => fn());

/**
 * Called once from `main.tsx`. Chrome fires `beforeinstallprompt` early and only once per page, so
 * it is kept here until someone taps How.
 */
export function captureInstallPrompt(): void {
  if (captured || typeof window === "undefined") return;
  captured = true;
  // A prerendered page starts the app only once it has loaded; its start script keeps a prompt
  // that came before that (APP_START_SCRIPT in scripts/prerender.mjs).
  const early = (window as Window & { __credenceInstallPrompt?: BeforeInstallPromptEvent }).__credenceInstallPrompt;
  if (early) deferredPrompt = early;
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    deferredPrompt = event as BeforeInstallPromptEvent;
    notify();
  });
  window.addEventListener("appinstalled", () => {
    deferredPrompt = null;
    installedThisVisit = true;
    notify();
  });
}

export function subscribeInstallState(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export const hasInstallPrompt = () => deferredPrompt !== null;
export const installedThisSession = () => installedThisVisit;

/** Shows the phone's own install prompt. A prompt can be shown once; Chrome sends a new event later. */
export async function promptInstall(): Promise<"accepted" | "dismissed" | "unavailable"> {
  const event = deferredPrompt;
  if (!event) return "unavailable";
  deferredPrompt = null;
  notify();
  try {
    await event.prompt();
    const { outcome } = await event.userChoice;
    return outcome;
  } catch {
    return "unavailable";
  }
}

/** Everything the offer reads from the device, in one place for the hook. */
export function currentInstallState(): { platform: PhonePlatform; standalone: boolean; inApp: boolean } {
  return { platform: currentPhonePlatform(), standalone: isStandaloneDisplay(), inApp: currentInAppBrowser() !== null };
}

