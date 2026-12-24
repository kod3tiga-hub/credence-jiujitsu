// Cloudflare Turnstile - the captcha Supabase Auth requires once "Enable Captcha protection"
// is on (Dashboard → Authentication → Attack Protection). With it on, every password
// sign-in, email sign-up and reset-email request must carry a fresh `captchaToken`, or Auth
// answers `captcha_failed`. OAuth (Google) is not affected.
//
// The widget is rendered on demand, not placed in each form: `getCaptchaToken()` mounts it
// in a floating host with `appearance: "interaction-only"`, so it stays invisible unless
// Cloudflare wants the visitor to click, and removes it again once a token arrives. A token
// is single-use, so every auth call asks for its own.
//
// VITE_TURNSTILE_SITE_KEY is the public site key (Cloudflare → Turnstile → the widget). Left
// unset, no token is sent - correct only while captcha protection is off in Supabase.

type TurnstileRenderOptions = {
  sitekey: string;
  appearance?: "always" | "execute" | "interaction-only";
  callback: (token: string) => void;
  "error-callback"?: (code?: string) => void;
  "expired-callback"?: () => void;
  "timeout-callback"?: () => void;
};

type TurnstileApi = {
  render: (container: HTMLElement, options: TurnstileRenderOptions) => string | undefined;
  remove: (widgetId: string) => void;
};

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

const SITE_KEY = (import.meta.env.VITE_TURNSTILE_SITE_KEY as string | undefined)?.trim() || "";
const SCRIPT_URL = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
// Long enough for a visitor to solve an interactive challenge.
const TOKEN_TIMEOUT_MS = 120_000;

export const CAPTCHA_FAILED_MESSAGE =
  "The security check could not be completed. Please refresh the page and try again.";

export function isCaptchaConfigured(): boolean {
  return SITE_KEY.length > 0;
}

/** Supabase Auth's answer when the token was missing, invalid, or already used. */
export function isCaptchaError(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false;
  return error.code === "captcha_failed" || (error.message ?? "").toLowerCase().includes("captcha");
}

let scriptPromise: Promise<TurnstileApi> | null = null;

function loadTurnstile(): Promise<TurnstileApi> {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  if (scriptPromise) return scriptPromise;

  scriptPromise = new Promise<TurnstileApi>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = SCRIPT_URL;
    script.async = true;
    script.onload = () => {
      if (window.turnstile) resolve(window.turnstile);
      else reject(new Error("Turnstile did not initialise"));
    };
    script.onerror = () => reject(new Error("Turnstile script failed to load"));
    document.head.appendChild(script);
  }).catch((err) => {
    // Let the next attempt try again (a blocked request, a flaky connection).
    scriptPromise = null;
    throw err;
  });

  return scriptPromise;
}

/**
 * A fresh Turnstile token, `undefined` when no site key is configured, or `null` when the
 * check could not be completed (script blocked, challenge failed or abandoned).
 */
export async function getCaptchaToken(): Promise<string | undefined | null> {
  if (!SITE_KEY) return undefined;

  let api: TurnstileApi;
  try {
    api = await loadTurnstile();
  } catch (err) {
    console.error("Captcha unavailable:", err);
    return null;
  }

  const host = document.createElement("div");
  host.setAttribute("data-turnstile-host", "");
  Object.assign(host.style, {
    position: "fixed",
    left: "50%",
    bottom: "24px",
    transform: "translateX(-50%)",
    zIndex: "2147483000",
  });
  document.body.appendChild(host);

  let widgetId: string | undefined;
  try {
    return await new Promise<string | null>((resolve) => {
      const timer = window.setTimeout(() => resolve(null), TOKEN_TIMEOUT_MS);
      const finish = (value: string | null) => {
        window.clearTimeout(timer);
        resolve(value);
      };
      widgetId = api.render(host, {
        sitekey: SITE_KEY,
        appearance: "interaction-only",
        callback: (token) => finish(token),
        "error-callback": (code) => {
          console.error("Captcha error:", code);
          finish(null);
        },
        "expired-callback": () => finish(null),
        "timeout-callback": () => finish(null),
      });
    });
  } finally {
    if (widgetId) {
      try {
        api.remove(widgetId);
      } catch {
        // Already gone.
      }
    }
    host.remove();
  }
}
