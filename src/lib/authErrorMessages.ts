/**
 * What a member reads when Supabase Auth refuses a sign-in or sign-up.
 *
 * Supabase's own text ("AuthRetryableFetchError: Failed to fetch", "Database error saving new
 * user", "Request rate limit reached") describes our infrastructure, not what the visitor should
 * do, so it is never put on screen. Each failure is mapped to a fixed line here; the raw error
 * stays in the console for debugging.
 */

type SupabaseAuthFailure = { code?: string; status?: number; name?: string; message?: string };

export const WRONG_CREDENTIALS_MESSAGE = "Invalid email or password.";
export const AUTH_NETWORK_MESSAGE =
  "We couldn't reach the server. Check your internet connection and try again.";
export const AUTH_RATE_LIMIT_MESSAGE =
  "Too many attempts in a short time. Please wait a few minutes and try again.";
export const AUTH_UNAVAILABLE_MESSAGE =
  "Sign in is temporarily unavailable. Please try again in a moment.";
export const EMAIL_NOT_CONFIRMED_MESSAGE =
  "This email address hasn't been confirmed yet. Please contact the academy.";
export const SIGN_UP_FAILED_MESSAGE =
  "We couldn't create your account. Please try again, or contact the academy.";
/** Refused before sending: nothing reached the server. */
export const SIGN_IN_OFFLINE_MESSAGE = "You're offline — you weren't signed in. Try again when you're back.";
export const SIGN_UP_OFFLINE_MESSAGE = "You're offline — your account wasn't created. Try again when you're back.";

/** the 6-digit code that confirms a new account's email. */
export const CODE_WRONG_MESSAGE = "That code didn't work. Check the 6 digits, or tap Resend Code for a new one.";
export const CODE_RESEND_FAILED_MESSAGE = "We couldn't send a new code. Please try again in a moment.";
export const CODE_OFFLINE_MESSAGE = "You're offline — the code wasn't checked. Try again when you're back.";
export const CODE_RESEND_OFFLINE_MESSAGE = "You're offline — no new code was sent. Try again when you're back.";

/** The request never got an answer (offline, blocked, dropped). */
export function isNetworkAuthError(error: SupabaseAuthFailure): boolean {
  const message = (error.message ?? "").toLowerCase();
  return (
    error.name === "AuthRetryableFetchError" ||
    error.status === 0 ||
    message.includes("failed to fetch") ||
    message.includes("networkerror") ||
    message.includes("load failed") ||
    message.includes("network request failed")
  );
}

function isRateLimited(error: SupabaseAuthFailure): boolean {
  return error.status === 429 || (error.code ?? "").startsWith("over_") || /rate limit/i.test(error.message ?? "");
}

/**
 * The message for a refused password sign-in, and whether it counts toward the 5-attempt
 * lockout - only a wrong email/password does; a dropped connection or a server fault says
 * nothing about the password.
 */
export function signInFailure(error: SupabaseAuthFailure): { message: string; countsAsAttempt: boolean } {
  if (error.code === "invalid_credentials" || /invalid login credentials/i.test(error.message ?? ""))
    return { message: WRONG_CREDENTIALS_MESSAGE, countsAsAttempt: true };
  if (error.code === "email_not_confirmed") return { message: EMAIL_NOT_CONFIRMED_MESSAGE, countsAsAttempt: false };
  if (isRateLimited(error)) return { message: AUTH_RATE_LIMIT_MESSAGE, countsAsAttempt: false };
  if (isNetworkAuthError(error)) return { message: AUTH_NETWORK_MESSAGE, countsAsAttempt: false };
  return { message: AUTH_UNAVAILABLE_MESSAGE, countsAsAttempt: false };
}

/** A sign-up failure the form has no specific handling for (see `handleSignUpError` in Auth.tsx). */
export function signUpFailureMessage(error: SupabaseAuthFailure): string {
  if (isRateLimited(error)) return AUTH_RATE_LIMIT_MESSAGE;
  if (isNetworkAuthError(error)) return AUTH_NETWORK_MESSAGE;
  return SIGN_UP_FAILED_MESSAGE;
}

/** A refused sign-up code (wrong, expired, or too many tries) - never Supabase's own text. */
export function signupCodeFailureMessage(error: SupabaseAuthFailure): string {
  if (isRateLimited(error)) return AUTH_RATE_LIMIT_MESSAGE;
  if (isNetworkAuthError(error)) return AUTH_NETWORK_MESSAGE;
  return CODE_WRONG_MESSAGE;
}

/** A new code that could not be sent. */
export function signupCodeResendFailureMessage(error: SupabaseAuthFailure): string {
  if (isRateLimited(error)) return AUTH_RATE_LIMIT_MESSAGE;
  if (isNetworkAuthError(error)) return AUTH_NETWORK_MESSAGE;
  return CODE_RESEND_FAILED_MESSAGE;
}

/**
 * Whether Sign In offers **WhatsApp the academy**, given the messages
 * of the failed attempts so far: a first wrong password is usually a typo - Forgot password? is
 * right there - so help waits for the second; anything else (offline, the server, a lock, an
 * inactive account, Google) is offered help at once, because trying again alone may not fix it.
 */
export function offerSignInHelp(failures: readonly string[]): boolean {
  if (failures.length === 0) return false;
  return failures.length >= 2 || failures[failures.length - 1] !== WRONG_CREDENTIALS_MESSAGE;
}
