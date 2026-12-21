// "Continue with Google" through a popup of our own - the sign-in the auth pages use when
// VITE_GOOGLE_CLIENT_ID is set.
//
// Why not supabase.auth.signInWithOAuth: that redirect sends the visitor to Google with the
// Supabase callback as redirect_uri, so Google's account chooser reads "to continue to
// <project>.supabase.co". Here the popup asks Google for an ID token with
// redirect_uri on this site (`/google-callback.html`), so the chooser names credencejiujitsu.com,
// and Supabase exchanges the token for a session through signInWithIdToken - the visitor never
// leaves the page.
//
// Opened from the Home Screen icon (an installed app) a popup would open in a separate
// browser sheet that shares neither `window.opener` nor storage with the app, so the sign-in would
// finish there while the app stayed signed out. There the same Google request runs in the app's own
// window instead (`startGoogleSameWindowSignIn`): the callback page parks the token in
// sessionStorage and comes back to the page that asked, where `takeGoogleSameWindowResult` hands
// it to Supabase. Google's chooser still names this site.
//
// Why not Google's own "Sign in with Google" button (Google Identity Services): it cannot be
// restyled, and it ignores clicks unless it is visibly on screen (a clickjacking guard), so it
// cannot sit hidden over our button. Our button opens the popup itself instead.
//
// VITE_GOOGLE_CLIENT_ID is the public Web client ID - the same one Supabase's Google provider
// lists, so Supabase accepts its tokens. Its Authorized redirect URIs in Google Cloud must list
// `<origin>/google-callback.html` for every origin the app is opened on (the www origin and
// http://localhost:8080). Left unset, the auth pages fall back to the Supabase redirect.

const CLIENT_ID = (import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined)?.trim() || "";
const AUTH_ENDPOINT = "https://accounts.google.com/o/oauth2/v2/auth";

/** The static page Google returns to; it hands the token back and closes (public/google-callback.html). */
export const GOOGLE_CALLBACK_PATH = "/google-callback.html";
/** Message type and channel name shared with public/google-callback.html - keep them equal. */
export const GOOGLE_MESSAGE_TYPE = "credence:google-sign-in";
export const GOOGLE_CHANNEL = "credence-google-sign-in";
/** sessionStorage keys shared with public/google-callback.html for the same-window sign-in - keep them equal. */
export const GOOGLE_SAME_WINDOW_PENDING_KEY = "credence-google-same-window";
export const GOOGLE_SAME_WINDOW_RESULT_KEY = "credence-google-same-window-result";

export function isGoogleIdentityConfigured(): boolean {
  return CLIENT_ID.length > 0;
}

/** Lower-case hex SHA-256 - the form Supabase compares the token's `nonce` claim against. */
export async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

function randomHex(bytes: number): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(bytes)), (b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * A nonce pair: Google puts `hashed` in the ID token, Supabase gets `raw` and checks that it
 * hashes to the claim - so a token captured elsewhere cannot be replayed here.
 */
export async function createGoogleNonce(): Promise<{ raw: string; hashed: string }> {
  const raw = randomHex(32);
  return { raw, hashed: await sha256Hex(raw) };
}

/** Google's sign-in URL for the popup: an ID token, returned in the fragment of our callback page. */
export function buildGoogleAuthUrl(options: { clientId: string; origin: string; nonce: string; state: string }): string {
  const params = new URLSearchParams({
    client_id: options.clientId,
    redirect_uri: `${options.origin}${GOOGLE_CALLBACK_PATH}`,
    response_type: "id_token",
    scope: "openid email profile",
    nonce: options.nonce,
    state: options.state,
    prompt: "select_account",
  });
  return `${AUTH_ENDPOINT}?${params.toString()}`;
}

export type GooglePopupResult =
  | { kind: "credential"; credential: string; rawNonce: string }
  /** The browser refused to open the popup - fall back to the redirect. */
  | { kind: "blocked" }
  /** The visitor backed out on Google's screen, or a newer click replaced this one. */
  | { kind: "cancelled" }
  | { kind: "failed" };

type CallbackMessage = { type?: unknown; idToken?: unknown; state?: unknown; error?: unknown };

let cancelPending: (() => void) | null = null;

/**
 * Opens Google's account chooser in a popup and resolves with the ID token and the raw nonce
 * to hand to Supabase. Must be called straight from a click, so the popup is not blocked: the
 * window opens empty at once and is pointed at Google once the nonce is ready.
 *
 * The answer comes back from public/google-callback.html both through `window.opener` and a
 * BroadcastChannel, because Google may cut the popup's link to its opener (its pages already
 * report a Cross-Origin-Opener-Policy). Either path is same-origin only, and `state` must match.
 * Closing the popup is not detected for the same reason; the button simply stays usable.
 */
export function startGooglePopupSignIn(): Promise<GooglePopupResult> {
  cancelPending?.();

  const width = 480;
  const height = 640;
  const left = Math.max(0, Math.round(window.screenX + (window.outerWidth - width) / 2));
  const top = Math.max(0, Math.round(window.screenY + (window.outerHeight - height) / 2));
  const popup = window.open("", "credence-google-sign-in", `popup=yes,width=${width},height=${height},left=${left},top=${top}`);
  if (!popup) return Promise.resolve({ kind: "blocked" });

  return new Promise<GooglePopupResult>((resolve) => {
    let settled = false;
    let channel: BroadcastChannel | null = null;
    let state = "";
    let rawNonce = "";

    const finish = (result: GooglePopupResult) => {
      if (settled) return;
      settled = true;
      window.removeEventListener("message", onWindowMessage);
      channel?.close();
      if (cancelPending === cancel) cancelPending = null;
      resolve(result);
    };
    const cancel = () => finish({ kind: "cancelled" });
    cancelPending = cancel;

    const handle = (data: CallbackMessage) => {
      if (!data || data.type !== GOOGLE_MESSAGE_TYPE || !state || data.state !== state) return;
      try { popup.close(); } catch { /* already gone */ }
      if (typeof data.idToken === "string" && data.idToken) finish({ kind: "credential", credential: data.idToken, rawNonce });
      else if (data.error === "access_denied") finish({ kind: "cancelled" });
      else finish({ kind: "failed" });
    };
    function onWindowMessage(event: MessageEvent) {
      if (event.origin !== window.location.origin) return;
      handle(event.data as CallbackMessage);
    }
    window.addEventListener("message", onWindowMessage);
    if (typeof BroadcastChannel !== "undefined") {
      channel = new BroadcastChannel(GOOGLE_CHANNEL);
      channel.onmessage = (event) => handle(event.data as CallbackMessage);
    }

    createGoogleNonce()
      .then((nonce) => {
        if (settled) return;
        state = randomHex(16);
        rawNonce = nonce.raw;
        popup.location.href = buildGoogleAuthUrl({ clientId: CLIENT_ID, origin: window.location.origin, nonce: nonce.hashed, state });
      })
      .catch(() => {
        try { popup.close(); } catch { /* already gone */ }
        finish({ kind: "failed" });
      });
  });
}

/**
 * The installed app's sign-in: the same request as the popup, in this window. Only returns when
 * it could not leave (no crypto, storage blocked); otherwise the page is already on its way to
 * Google and comes back through public/google-callback.html to the page it left.
 */
export async function startGoogleSameWindowSignIn(): Promise<GooglePopupResult> {
  cancelPending?.();
  try {
    const nonce = await createGoogleNonce();
    const state = randomHex(16);
    const returnTo = `${window.location.pathname}${window.location.search}`;
    sessionStorage.setItem(GOOGLE_SAME_WINDOW_PENDING_KEY, JSON.stringify({ state, rawNonce: nonce.raw, returnTo }));
    window.location.assign(buildGoogleAuthUrl({ clientId: CLIENT_ID, origin: window.location.origin, nonce: nonce.hashed, state }));
    return new Promise<GooglePopupResult>(() => {});
  } catch {
    return { kind: "failed" };
  }
}

/** What the callback page left after a same-window sign-in, read once; null when there is none. */
export function takeGoogleSameWindowResult(): GooglePopupResult | null {
  let raw: string | null;
  try {
    raw = sessionStorage.getItem(GOOGLE_SAME_WINDOW_RESULT_KEY);
    sessionStorage.removeItem(GOOGLE_SAME_WINDOW_RESULT_KEY);
  } catch {
    return null;
  }
  if (!raw) return null;
  try {
    const result = JSON.parse(raw) as { idToken?: unknown; rawNonce?: unknown; error?: unknown };
    if (typeof result.idToken === "string" && result.idToken && typeof result.rawNonce === "string" && result.rawNonce) {
      return { kind: "credential", credential: result.idToken, rawNonce: result.rawNonce };
    }
    if (result.error === "access_denied") return { kind: "cancelled" };
    return { kind: "failed" };
  } catch {
    return { kind: "failed" };
  }
}
