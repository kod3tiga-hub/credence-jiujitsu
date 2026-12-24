import { useEffect, useRef } from "react";
import { startGooglePopupSignIn, startGoogleSameWindowSignIn, takeGoogleSameWindowResult, type GooglePopupResult } from "@/lib/googleIdentity";
import { isStandaloneDisplay } from "@/lib/installApp";
import { setKeepSignedIn } from "@/lib/keepSignedIn";

export const GoogleIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4"/>
    <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/>
    <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05"/>
    <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/>
  </svg>
);

/**
 * The look of "Continue with Google" on the sign-in pages: black, with the Sign In button's
 * shape and height (`rounded-xl`, 52px below `lg`). The `group-*` states come from the wrapper
 * in `GoogleSignInButton`, so keyboard focus still shows on it.
 */
export const GOOGLE_BUTTON_CLS =
  "flex w-full items-center justify-center gap-2.5 rounded-xl border border-white/15 bg-black py-3 text-sm font-medium text-white transition-all duration-200 hover:border-white/30 hover:bg-[#161616] group-hover:border-white/30 group-hover:bg-[#161616] group-focus-within:border-accent disabled:cursor-not-allowed disabled:opacity-50 max-lg:h-[52px] max-lg:py-0 max-lg:text-[15px]";

interface GoogleSignInButtonProps {
  disabled?: boolean;
  /** The ID token from Google's popup and the raw nonce to hand to Supabase. */
  onCredential: (credential: string, rawNonce: string) => void;
  /** Google returned no token. */
  onError: () => void;
  /** The browser blocked the popup: the caller falls back to the Supabase redirect. */
  onBlocked: () => void;
  /**
   * The "Keep me signed in" choice on screen. The installed app leaves the page for Google and
   * comes back, so the choice is saved before it goes; the page reads it back on return.
   */
  keepSignedIn?: boolean;
}

/**
 * "Continue with Google" through our own popup (src/lib/googleIdentity.ts). The click opens the
 * popup directly, so the browser allows it; backing out on Google's screen is not an error.
 * Opened from the Home Screen icon there is no popup: Google runs in this window and the answer
 * is picked up when the page loads again.
 */
export function GoogleSignInButton({ disabled, onCredential, onError, onBlocked, keepSignedIn }: GoogleSignInButtonProps) {
  const deliver = (result: GooglePopupResult) => {
    if (result.kind === "credential") onCredential(result.credential, result.rawNonce);
    else if (result.kind === "blocked") onBlocked();
    else if (result.kind === "failed") onError();
  };
  const deliverRef = useRef(deliver);
  deliverRef.current = deliver;

  useEffect(() => {
    const returned = takeGoogleSameWindowResult();
    if (returned) deliverRef.current(returned);
  }, []);

  const handleClick = async () => {
    if (isStandaloneDisplay()) {
      if (keepSignedIn !== undefined) setKeepSignedIn(keepSignedIn);
      deliver(await startGoogleSameWindowSignIn());
      return;
    }
    deliver(await startGooglePopupSignIn());
  };

  return (
    <div className="group relative w-full">
      <button type="button" className={GOOGLE_BUTTON_CLS} disabled={disabled} onClick={handleClick}>
        <GoogleIcon />
        Continue with Google
      </button>
    </div>
  );
}
