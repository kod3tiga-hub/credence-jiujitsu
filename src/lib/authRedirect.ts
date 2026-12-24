/**
 * What a Supabase Auth email link carried when it brought the visitor here.
 *
 * A password-reset link returns as `…/reset-password#access_token=…&type=recovery`; an
 * expired or already-used one as `…#error=access_denied&error_code=otp_expired&…`.
 * supabase-js consumes those parameters and strips them from the address bar once it has
 * verified the token - asynchronously, after a network round-trip - so the URL is read
 * here, while the modules are still being evaluated and the address is untouched.
 */
export interface AuthRedirectParams {
  /** The link was a password-reset link and carried a session. */
  isRecovery: boolean;
  /** Supabase's `error_code` (e.g. `otp_expired`), or its `error` when no code was sent. */
  errorCode: string | null;
}

export function parseAuthRedirect(hash: string, search: string): AuthRedirectParams {
  const params = new URLSearchParams(hash.replace(/^#/, ""));
  new URLSearchParams(search).forEach((value, key) => {
    if (!params.has(key)) params.set(key, value);
  });
  return {
    isRecovery: params.get("type") === "recovery" && !params.has("error"),
    errorCode: params.get("error_code") || params.get("error") || null,
  };
}

/** The parameters the page was first loaded with. */
export const INITIAL_AUTH_REDIRECT: AuthRedirectParams =
  typeof window === "undefined"
    ? { isRecovery: false, errorCode: null }
    : parseAuthRedirect(window.location.hash, window.location.search);
