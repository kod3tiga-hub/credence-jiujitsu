import { useState, useEffect, useRef, useCallback } from 'react';
import { User, Session } from '@supabase/supabase-js';
import { supabase } from '@/integrations/supabase/client';
import { createSignupProbeClient } from '@/lib/signupProbe';
import { toast } from '@/hooks/use-toast';
import { INITIAL_AUTH_REDIRECT } from '@/lib/authRedirect';
import { CAPTCHA_FAILED_MESSAGE, getCaptchaToken, isCaptchaError } from '@/lib/turnstile';
import { setKeepSignedIn } from '@/lib/keepSignedIn';
import {
  CODE_OFFLINE_MESSAGE, CODE_RESEND_OFFLINE_MESSAGE, SIGN_IN_OFFLINE_MESSAGE, SIGN_UP_OFFLINE_MESSAGE, signInFailure,
  signupCodeFailureMessage, signupCodeResendFailureMessage,
} from '@/lib/authErrorMessages';
import { isOffline } from '@/lib/offline';
import { logAuthEvent, PENDING_GOOGLE_LOGIN_KEY } from '@/lib/authActivityLog';
import { setFailureLogSignedIn } from '@/lib/failureLog';

interface AuthError {
  message: string;
  /** Set when the request failed for a reason other than wrong credentials (`email_not_confirmed`: the password was right). */
  code?: "account_inactive" | "rate_limited" | "email_not_confirmed";
  /** Sign-up only: Supabase's error name and HTTP status, so the caller can tell a lost answer (`isNetworkAuthError`). Never shown. */
  name?: string;
  status?: number;
}

/**
 * Shown when Supabase Auth refuses a banned login. The only ban in this app is the one
 * `trg_sync_coach_login_access` puts on a deactivated coach.
 */
export const INACTIVE_ACCOUNT_MESSAGE =
  "This account has been deactivated, so it can't sign in. Contact the academy to reactivate it.";

/** How often an open session is re-checked against Supabase Auth while signed in. */
const SESSION_CHECK_INTERVAL_MS = 60_000;

/** Supabase Auth answers that mean the session is gone for good - not a network hiccup. */
const REVOKED_SESSION_CODES = new Set(["session_not_found", "user_not_found", "user_banned"]);

const isBannedError = (error: { code?: string; message: string }) =>
  error.code === "user_banned" || /banned/i.test(error.message);

// `error?: never` lets `if (!result.success) result.error` narrow under
// strictNullChecks: false - same contract as BookingResult in memberBookingService.
export type ReAuthResult = { success: true; error?: never } | { success: false; error: string };

/** `wrong_password` is kept apart so a form can say which field is wrong. */
export type ChangePasswordResult =
  | { success: true; code?: never; error?: never }
  | { success: false; code: "wrong_password" | "failed"; error: string };

/** `expired` = the reset link's session is gone, so the page offers a new link instead of a retry. */
export type RecoveryPasswordResult =
  | { success: true; code?: never; error?: never }
  | { success: false; code: "expired" | "failed"; error: string };

interface AuthResponse {
  error: AuthError | null;
}

/** Profile collected by the 3-step signup form - written by the `handle_new_user` trigger. */
export interface SignUpProfile {
  phone: string;
  date_of_birth: string;
  gender: string;
  experience_level: string;
  first_time_bjj: boolean;
  declared_belt: string;
  emergency_contact_name: string | null;
  emergency_contact_phone: string | null;
  // The studio's registration form - whitelisted by handle_new_user.
  weight_kg: number | null;
  height_cm: number | null;
  institution: string | null;
  residence_area: string | null;
  previous_academy: string | null;
  referral_source: string | null;
  program_interest: string | null;
  /** Lands on the self members row (health data never sits on users). */
  medical_notes?: string;
  /** The Membership T&C + waiver version accepted on the last step (familyPolicy). */
  terms_version?: string;
  /** The package chosen on the form - handle_new_user files it as a package request. */
  requested_plan_id?: string;
}

/**
 * The sign-up's own markers in `user_metadata` (registrationFlow.ts). The user can write these, so
 * they only steer the form - they never grant anything.
 */
export interface SignupMetadata {
  /** "self" | "child" | "self_and_child" - familyPolicy.SignupFor. */
  signup_for?: string;
  /** 2 = the per-step sign-up (registrationCompletion.SIGNUP_FLOW_VERSION). */
  signup_flow?: number;
  /** The package chosen on the class step, filed as a request when the sign-up finishes. */
  requested_plan_id?: string | null;
  /**
   * The package chosen for each child on the child's class page (child member id → plan id), filed
   * as that child's own request when the sign-up finishes (`request_signup_child_package`). Written
   * whole (Supabase replaces a metadata key), so a writer merges the map it read first.
   */
  signup_child_plans?: Record<string, string> | null;
  /** Set once complete_registration has run. */
  registration_completed_at?: string;
}

interface SignUpResponse extends AuthResponse {
  /** False when email confirmation is required: the account exists but has no session yet. */
  hasSession: boolean;
}

interface LockoutData {
  attempts: number;
  lockedUntil: number | null;
}

interface Profile {
  id: string;
  email: string;
  full_name: string | null;
  phone: string | null;
  profile_photo_url: string | null;
  date_of_birth: string | null;
  emergency_contact_name: string | null;
  emergency_contact_phone: string | null;
  is_active: boolean | null;
  created_at: string | null;
  updated_at: string | null;
  gender: string | null;
  experience_level: string | null;
  first_time_bjj: boolean;
  declared_belt: string | null;
  belt_verified_at?: string | null;
  /** When the person answered the belt question; `declared_belt` is "white" on every new account until then. */
  belt_answered_at?: string | null;
  belt_rank: string | null;
  belt_stripes: number | null;
  bio: string | null;
  // The studio's registration form - read by registrationCompletion.ts.
  weight_kg?: number | null;
  height_cm?: number | null;
  institution?: string | null;
  residence_area?: string | null;
  previous_academy?: string | null;
  referral_source?: string | null;
  program_interest?: string | null;
}

interface ManagedAdminData {
  permissions: string[];
  is_active: boolean;
  sequence_number: number;
}

export function useAuth() {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [isModerator, setIsModerator] = useState(false);
  // A coach is a `coaches` row linked to this login and still active - one marker,
  // resolved through the RPC so no `coaches` RLS assumption is baked into the client.
  const [coachId, setCoachId] = useState<string | null>(null);
  const [managedAdminData, setManagedAdminData] = useState<ManagedAdminData | null>(null);
  const [loading, setLoading] = useState(true);
  const [authResolved, setAuthResolved] = useState(false);
  const [roleCheckError, setRoleCheckError] = useState(false);
  const [timedOut, setTimedOut] = useState(false);
  const [timedOutEmail, setTimedOutEmail] = useState("");
  // True while the session came from a password-reset link and no new password is set yet -
  // from the URL on first load, or from the PASSWORD_RECOVERY event.
  const [passwordRecovery, setPasswordRecovery] = useState(() => INITIAL_AUTH_REDIRECT.isRecovery);
  const mountedRef = useRef(true);
  const resolveRunRef = useRef(0);
  const lastResolvedSessionKeyRef = useRef<string | null>(null);

  const getSessionKey = useCallback((nextSession: Session | null) => {
    const userId = nextSession?.user?.id ?? "anonymous";
    return userId;
  }, []);

  const fetchProfile = useCallback(async (userId: string): Promise<Profile | null> => {
    // maybeSingle() so a legitimately missing row resolves to null instead of
    // throwing; a genuine error (network/RLS) is re-thrown so the caller can
    // surface a retryable state rather than a silently-empty profile.
    const { data, error } = await supabase
      .from('users')
      .select('*')
      .eq('id', userId)
      .maybeSingle();

    if (error) {
      console.error('Error fetching profile:', error);
      throw error;
    }
    return (data as Profile) || null;
  }, []);

  const checkAdminRole = useCallback(async (userId: string): Promise<{ isAdmin: boolean; isModerator: boolean; managedAdminData: ManagedAdminData | null; error: boolean }> => {
    try {
      // Fast path: check admin first
      const { data: adminRow } = await supabase
        .from('user_roles')
        .select('role')
        .eq('user_id', userId)
        .eq('role', 'admin')
        .maybeSingle();

      if (adminRow) {
        return { isAdmin: true, isModerator: false, managedAdminData: null, error: false };
      }

      // Check moderator
      const { data: modRow } = await supabase
        .from('user_roles')
        .select('role')
        .eq('user_id', userId)
        .eq('role', 'moderator')
        .maybeSingle();

      if (!modRow) {
        return { isAdmin: false, isModerator: false, managedAdminData: null, error: false };
      }

      // Fetch managed admin account data (read own row via RLS)
      // admin_managed_accounts is missing from the generated types, hence the `as any`.
      const { data: managedAccount } = await (supabase
        .from('admin_managed_accounts')
        .select('permissions, is_active, sequence_number')
        .eq('user_id', userId)
        .maybeSingle() as any);

      // If account is inactive, treat as not-a-moderator
      const active = !!managedAccount?.is_active;
      return {
        isAdmin: false,
        isModerator: active,
        managedAdminData: active ? (managedAccount as ManagedAdminData) : null,
        error: false,
      };
    } catch (error) {
      console.error('Error checking admin role:', error);
      return { isAdmin: false, isModerator: false, managedAdminData: null, error: true };
    }
  }, []);

  const checkCoach = useCallback(async (): Promise<string | null> => {
    try {
      const { data } = await supabase.rpc('current_coach_id');
      return (data as string | null) ?? null;
    } catch (error) {
      console.error('Error resolving coach id:', error);
      return null;
    }
  }, []);

  const clearLocalAuthState = useCallback(() => {
    // Cancel in-flight resolve jobs so stale responses cannot override fresh state.
    resolveRunRef.current += 1;
    lastResolvedSessionKeyRef.current = getSessionKey(null);
    setSession(null);
    setUser(null);
    setProfile(null);
    setIsAdmin(false);
    setIsModerator(false);
    setCoachId(null);
    setManagedAdminData(null);
    setRoleCheckError(false);
    setPasswordRecovery(false);
    setAuthResolved(true);
    setLoading(false);
  }, [getSessionKey]);

  const resolveSessionState = useCallback(async (nextSession: Session | null) => {
    const nextSessionKey = getSessionKey(nextSession);

    // Avoid duplicate bootstrap resolves when getSession and onAuthStateChange emit identical state.
    if (lastResolvedSessionKeyRef.current === nextSessionKey) {
      return;
    }

    lastResolvedSessionKeyRef.current = nextSessionKey;
    const runId = ++resolveRunRef.current;

    setLoading(true);
    setAuthResolved(false);
    setSession(nextSession);

    const nextUser = nextSession?.user ?? null;
    setUser(nextUser);

    if (!nextUser) {
      setProfile(null);
      setIsAdmin(false);
      setIsModerator(false);
      setCoachId(null);
      setManagedAdminData(null);
      setRoleCheckError(false);

      if (!mountedRef.current || runId !== resolveRunRef.current) return;
      setAuthResolved(true);
      setLoading(false);
      return;
    }

    // Clear stale role/profile immediately while resolving the new session.
    setProfile(null);
    setIsAdmin(false);
    setIsModerator(false);
    setCoachId(null);
    setManagedAdminData(null);
    setRoleCheckError(false);

    let resolvedProfile: Profile | null = null;
    let resolvedRole: { isAdmin: boolean; isModerator: boolean; managedAdminData: ManagedAdminData | null; error: boolean };
    let resolvedCoachId: string | null = null;
    try {
      [resolvedProfile, resolvedRole, resolvedCoachId] = await Promise.all([
        fetchProfile(nextUser.id),
        checkAdminRole(nextUser.id),
        checkCoach(),
      ]);
    } catch (error) {
      // A transient profile fetch failure must not masquerade as an empty
      // profile - surface the retryable error state instead.
      console.error('Error resolving session state:', error);
      if (!mountedRef.current || runId !== resolveRunRef.current) return;
      setRoleCheckError(true);
      setAuthResolved(true);
      setLoading(false);
      return;
    }

    if (!mountedRef.current || runId !== resolveRunRef.current) return;

    setProfile(resolvedProfile);
    setIsAdmin(resolvedRole.isAdmin);
    setIsModerator(resolvedRole.isModerator);
    setCoachId(resolvedCoachId);
    setManagedAdminData(resolvedRole.managedAdminData);
    setRoleCheckError(resolvedRole.error);

    // If moderator, update last_login_at via RPC
    if (resolvedRole.isModerator && resolvedRole.managedAdminData) {
      try {
        await supabase.rpc('touch_managed_admin_last_login');
      } catch (error) {
        console.error('Error updating last login:', error);
      }
    }

    setAuthResolved(true);
    setLoading(false);
  }, [fetchProfile, checkAdminRole, checkCoach, getSessionKey]);

  useEffect(() => {
    mountedRef.current = true;

    // Set up auth state listener FIRST
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      (event, session) => {
        if (!mountedRef.current) return;

        if (event === 'PASSWORD_RECOVERY') setPasswordRecovery(true);
        if (event === 'SIGNED_OUT') setPasswordRecovery(false);
        // Back from the Google redirect: log the sign-in once.
        if (event === 'SIGNED_IN' && session?.user) {
          let pendingGoogle = false;
          try {
            pendingGoogle = sessionStorage.getItem(PENDING_GOOGLE_LOGIN_KEY) === "1";
            if (pendingGoogle) sessionStorage.removeItem(PENDING_GOOGLE_LOGIN_KEY);
          } catch {
            // storage unavailable
          }
          if (pendingGoogle) void logAuthEvent("login", session.user.id, "google");
        }
        void resolveSessionState(session);
      }
    );

    // THEN check for existing session
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (!mountedRef.current) return;

      void resolveSessionState(session);
    });

    return () => {
      mountedRef.current = false;
      subscription.unsubscribe();
    };
  }, [resolveSessionState]);

  const userId = user?.id ?? null;

  // The failure log keeps accounts only: signed-out screens report nothing.
  useEffect(() => {
    setFailureLogSignedIn(!!userId);
  }, [userId]);

  // A session can be revoked server-side - deactivating a coach deletes their
  // auth.sessions (trg_sync_coach_login_access). The access token stays valid until it
  // expires, so ask Supabase Auth whether the session still exists: on focus and every
  // minute while signed in. Only a definitive answer signs out; a network error does not.
  useEffect(() => {
    if (!userId) return;
    let cancelled = false;

    const validateSession = async () => {
      const { error } = await supabase.auth.getUser();
      if (cancelled || !error) return;
      if (!REVOKED_SESSION_CODES.has(error.code ?? "") && !isBannedError(error)) return;

      clearLocalAuthState();
      await supabase.auth.signOut({ scope: 'local' });
      toast({
        title: "Signed out",
        description: "Your session has ended. Please sign in again.",
        variant: "destructive",
      });
    };

    const interval = window.setInterval(() => void validateSession(), SESSION_CHECK_INTERVAL_MS);
    const onFocus = () => void validateSession();
    window.addEventListener('focus', onFocus);
    return () => {
      cancelled = true;
      window.clearInterval(interval);
      window.removeEventListener('focus', onFocus);
    };
  }, [userId, clearLocalAuthState]);

  // What is known so far rides along as metadata: the `handle_new_user` trigger validates it
  // and writes it into `public.users` in the same transaction that creates the account (the
  // date of birth there is what refuses an under-18 account). The sign-up creates the account
  // at its second step and saves the rest step by step.
  const signUp = async (
    email: string,
    password: string,
    fullName: string,
    profile?: Partial<SignUpProfile> & SignupMetadata,
  ): Promise<SignUpResponse> => {
    const redirectUrl = `${window.location.origin}/`;

    // Offline: refused before the security check (its token is single-use) - nothing is sent.
    if (isOffline()) return { error: { message: SIGN_UP_OFFLINE_MESSAGE }, hasSession: false };
    const captchaToken = await getCaptchaToken();
    if (captchaToken === null) return { error: { message: CAPTCHA_FAILED_MESSAGE }, hasSession: false };

    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        captchaToken,
        emailRedirectTo: redirectUrl,
        data: {
          full_name: fullName,
          ...profile,
        }
      }
    });

    // A new account has no "Keep me signed in" box: it stays signed in.
    if (data?.session) setKeepSignedIn(true);
    return { error: error ? { message: error.message, name: error.name, status: error.status } : null, hasSession: !!data?.session };
  };

  // The 6-digit code that confirms a new account's email. Email confirmation stays
  // on; the Confirm signup template carries `{{ .Token }}`. A right code starts the session, like a
  // sign-in. Supabase's own text is never shown (authErrorMessages.ts).
  const verifySignupCode = async (email: string, code: string): Promise<AuthResponse> => {
    if (isOffline()) return { error: { message: CODE_OFFLINE_MESSAGE } };
    const { data, error } = await supabase.auth.verifyOtp({ email: email.trim(), token: code.trim(), type: 'signup' });
    if (error) {
      console.error('Sign-up code refused:', error);
      return { error: { message: signupCodeFailureMessage({ code: error.code, status: error.status, name: error.name, message: error.message }) } };
    }
    // A new account has no "Keep me signed in" box: it stays signed in.
    if (data?.session) setKeepSignedIn(true);
    return { error: null };
  };

  // A new code for the same address (the code screen waits a minute between sends).
  const resendSignupCode = async (email: string): Promise<AuthResponse> => {
    if (isOffline()) return { error: { message: CODE_RESEND_OFFLINE_MESSAGE } };
    const captchaToken = await getCaptchaToken();
    if (captchaToken === null) return { error: { message: CAPTCHA_FAILED_MESSAGE } };
    const { error } = await supabase.auth.resend({
      type: 'signup',
      email: email.trim(),
      options: { captchaToken, emailRedirectTo: `${window.location.origin}/` },
    });
    if (error) {
      console.error('Sign-up code not resent:', error);
      if (isCaptchaError(error)) return { error: { message: CAPTCHA_FAILED_MESSAGE } };
      return { error: { message: signupCodeResendFailureMessage({ code: error.code, status: error.status, name: error.name, message: error.message }) } };
    }
    return { error: null };
  };

  // Create Account with an email that already has an account. Create Account never opens that
  // account: a saved password the browser fills in on the studio's shared device would otherwise
  // sign an admin straight in from the sign-up form. The password is tried on a throwaway client
  // that keeps nothing (signupProbe.ts). Only `email_not_confirmed` is used - Supabase checks the
  // password first, so it means this is the person's own unfinished sign-up and a new code may be
  // sent. A right password on a confirmed account ends the throwaway session at once and the caller
  // shows the email-taken box, like a wrong one: the person signs in on the Sign In page.
  const isUnconfirmedOwnAccount = async (email: string, password: string): Promise<boolean> => {
    if (isOffline()) return false;
    const captchaToken = await getCaptchaToken();
    if (captchaToken === null) return false;
    const probe = createSignupProbeClient();
    const { data, error } = await probe.auth.signInWithPassword({ email: email.trim(), password, options: { captchaToken } });
    if (data?.session) await probe.auth.signOut({ scope: 'local' }).catch(() => undefined);
    return error?.code === "email_not_confirmed";
  };

  // Login lockout: UX only, NOT a security control
  // 5 failures → 15 minutes, kept in this browser's localStorage. It gives a careless user
  // clear feedback; clearing storage, a private window, or calling the auth endpoint
  // directly bypasses it. The real brute-force limit is Supabase Auth's own server-side
  // rate limit on sign-ins (Dashboard → Authentication → Rate Limits). Do not remove that
  // setting on the assumption that this lock covers it.
  const getLockoutState = (email: string): LockoutData => {
    try {
      const key = `lockout:${email}`;
      const stored = localStorage.getItem(key);
      if (!stored) return { attempts: 0, lockedUntil: null };
      return JSON.parse(stored);
    } catch {
      return { attempts: 0, lockedUntil: null };
    }
  };

  const setLockoutState = (email: string, data: LockoutData): void => {
    try {
      const key = `lockout:${email}`;
      localStorage.setItem(key, JSON.stringify(data));
    } catch {
      // localStorage might be full or unavailable; graceful degrade
    }
  };

  const clearLockout = (email: string): void => {
    try {
      const key = `lockout:${email}`;
      localStorage.removeItem(key);
    } catch {
      // localStorage might be unavailable
    }
  };

  // `keepSignedIn` is the Sign In screen's checkbox (src/lib/keepSignedIn.ts).
  const signIn = async (email: string, password: string, keepSignedIn = true): Promise<AuthResponse> => {
    // Check if account is locked
    const lockout = getLockoutState(email);
    if (lockout.lockedUntil && lockout.lockedUntil > Date.now()) {
      const minutesRemaining = Math.ceil((lockout.lockedUntil - Date.now()) / 60000);
      return {
        error: {
          message: `Account temporarily locked. Please try again in ${minutesRemaining} minute${minutesRemaining > 1 ? 's' : ''}.`,
        },
      };
    }

    // If locked time has passed, reset the lockout
    if (lockout.lockedUntil && lockout.lockedUntil <= Date.now()) {
      clearLockout(email);
    }

    // Offline: refused before anything is sent - like a failed security check, says nothing
    // about the password, so never a lockout attempt.
    if (isOffline()) return { error: { message: SIGN_IN_OFFLINE_MESSAGE } };
    // A failed security check says nothing about the password - never a lockout attempt.
    const captchaToken = await getCaptchaToken();
    if (captchaToken === null) return { error: { message: CAPTCHA_FAILED_MESSAGE } };

    const { data: signInData, error } = await supabase.auth.signInWithPassword({
      email,
      password,
      options: { captchaToken },
    });

    if (error) {
      if (isCaptchaError(error)) return { error: { message: CAPTCHA_FAILED_MESSAGE } };

      // A deactivated coach is banned server-side. The password was right, so this is not
      // a failed attempt and must not count toward the lockout.
      if (isBannedError(error)) {
        return { error: { message: INACTIVE_ACCOUNT_MESSAGE, code: "account_inactive" } };
      }

      // Only a wrong email/password is a failed attempt; a dropped connection or a server
      // fault says nothing about the password. Supabase's raw text never reaches the screen.
      const failure = signInFailure(error);
      if (!failure.countsAsAttempt) {
        console.error('Sign in failed:', error);
        // Supabase checks the password before the confirmation, so this code means the password was
        // right: the caller may send a new sign-up code (Sign In, /register).
        if (error.code === "email_not_confirmed") return { error: { message: failure.message, code: "email_not_confirmed" } };
        return { error: { message: failure.message } };
      }

      // On failed login, increment attempts
      const currentLockout = getLockoutState(email);
      const newAttempts = currentLockout.attempts + 1;

      if (newAttempts >= 5) {
        // Lock the account for 15 minutes
        setLockoutState(email, {
          attempts: newAttempts,
          lockedUntil: Date.now() + 15 * 60 * 1000,
        });
        return {
          error: {
            message: "Too many failed attempts. Account locked for 15 minutes.",
          },
        };
      }

      // Update attempts without locking
      setLockoutState(email, {
        attempts: newAttempts,
        lockedUntil: null,
      });

      return { error: { message: failure.message } };
    }

    // On successful login, clear the lockout
    clearLockout(email);
    setKeepSignedIn(keepSignedIn);
    void logAuthEvent("login", signInData.user?.id, "password");
    return { error: null };
  };

  const signInWithGoogle = async (redirectUrl?: string, keepSignedIn = true): Promise<AuthResponse> => {
    const targetRedirectUrl = redirectUrl || `${window.location.origin}/auth`;
    // Set before the redirect: the session is written when Google sends the user back.
    setKeepSignedIn(keepSignedIn);
    try {
      sessionStorage.setItem(PENDING_GOOGLE_LOGIN_KEY, "1");
    } catch {
      // storage unavailable: this sign-in just goes unlogged
    }
    
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: targetRedirectUrl
      }
    });

    return { error: error ? { message: error.message } : null };
  };

  /**
   * Google Identity Services sign-in (src/lib/googleIdentity.ts): Google's popup hands back an
   * ID token and Supabase trades it for a session in place, so Google's account chooser names
   * this site instead of the Supabase project domain.
   */
  const signInWithGoogleIdToken = async (
    idToken: string,
    rawNonce: string,
    keepSignedIn = true,
  ): Promise<AuthResponse> => {
    setKeepSignedIn(keepSignedIn);
    const { data: idTokenData, error } = await supabase.auth.signInWithIdToken({
      provider: 'google',
      token: idToken,
      nonce: rawNonce,
    });
    if (!error) void logAuthEvent("login", idTokenData.user?.id, "google");
    return { error: error ? { message: error.message } : null };
  };

  const signOut = async (): Promise<AuthResponse> => {
    // Logged while the session still exists (the row is the user's own).
    await logAuthEvent("logout", user?.id ?? session?.user?.id, "manual");
    // Clear all local auth/role state immediately to prevent stale-session flashes.
    clearLocalAuthState();
    const { error } = await supabase.auth.signOut();
    return { error: error ? { message: error.message } : null };
  };

  const triggerTimeout = useCallback(async () => {
    const email = user?.email ?? session?.user?.email ?? "";
    setTimedOutEmail(email);
    setTimedOut(true);
    await logAuthEvent("logout", user?.id ?? session?.user?.id, "inactivity");
    clearLocalAuthState();
    await supabase.auth.signOut();
  }, [user, session, clearLocalAuthState]);

  const reAuthenticate = useCallback(async (password: string): Promise<ReAuthResult> => {
    if (!timedOutEmail) return { success: false, error: "Sign in again from the login page." };
    const captchaToken = await getCaptchaToken();
    if (captchaToken === null) return { success: false, error: CAPTCHA_FAILED_MESSAGE };
    const { data: reAuthData, error } = await supabase.auth.signInWithPassword({
      email: timedOutEmail,
      password,
      options: { captchaToken },
    });
    if (!error) {
      void logAuthEvent("login", reAuthData.user?.id, "session_timeout");
      setTimedOut(false);
      setTimedOutEmail("");
      return { success: true };
    }
    if (isCaptchaError(error)) return { success: false, error: CAPTCHA_FAILED_MESSAGE };
    // A coach deactivated while away cannot sign back in - say so instead of "wrong password".
    if (isBannedError(error)) return { success: false, error: INACTIVE_ACCOUNT_MESSAGE };
    return { success: false, error: "Wrong password. Please try again." };
  }, [timedOutEmail]);

  // Escape hatch for the timeout modal: the session is already gone (triggerTimeout
  // signed out), so this just clears the blocking state and lets the caller send the
  // user to /auth - for anyone who can't or won't re-enter their password.
  const dismissTimeout = useCallback(() => {
    setTimedOut(false);
    setTimedOutEmail("");
  }, []);

  // Re-fetch the profile row after a self-service update (photo, belt declaration…)
  // so callers don't have to hard-reload the page to see fresh AuthContext state.
  const refreshProfile = useCallback(async (): Promise<void> => {
    const userId = user?.id;
    if (!userId) return;
    try {
      const fresh = await fetchProfile(userId);
      if (mountedRef.current) setProfile(fresh);
    } catch {
      // Keep the stale profile on a transient fetch failure.
    }
  }, [user?.id, fetchProfile]);

  // Re-verify the signed-in user's password before a sensitive action (password change,
  // database restore), so a session left open on a shared device is not enough.
  const confirmPassword = useCallback(async (password: string): Promise<ReAuthResult> => {
    const email = user?.email;
    if (!email) return { success: false, error: "Cannot determine your account email." };
    const captchaToken = await getCaptchaToken();
    if (captchaToken === null) return { success: false, error: CAPTCHA_FAILED_MESSAGE };
    const { error } = await supabase.auth.signInWithPassword({ email, password, options: { captchaToken } });
    if (error) {
      if (isCaptchaError(error)) return { success: false, error: CAPTCHA_FAILED_MESSAGE };
      return { success: false, error: "Current password is incorrect." };
    }
    return { success: true };
  }, [user?.email]);

  // Self-service password change for whoever is signed in (admin, moderator, member, coach).
  const changePassword = useCallback(async (
    currentPassword: string,
    newPassword: string,
  ): Promise<ChangePasswordResult> => {
    const verified = await confirmPassword(currentPassword);
    if (!verified.success) {
      if (verified.error === CAPTCHA_FAILED_MESSAGE) {
        return { success: false, code: "failed", error: CAPTCHA_FAILED_MESSAGE };
      }
      return { success: false, code: "wrong_password", error: verified.error };
    }

    // Supabase Auth has "Require current password when updating" on, so the PUT /user must
    // carry it. supabase-js 2.89 has no typed field for it (`currentPassword` arrived in
    // 2.102) but forwards every attribute in the body, which is what the server reads.
    const { error } = await supabase.auth.updateUser({
      password: newPassword,
      current_password: currentPassword,
    } as Parameters<typeof supabase.auth.updateUser>[0]);
    if (error) {
      console.error("Error changing password:", error);
      return { success: false, code: "failed", error: "Failed to change password." };
    }
    return { success: true };
  }, [confirmPassword]);

  // Sends the reset email. Its link returns to /reset-password, where the new password is
  // set. Supabase answers success for an unknown address too, so this never reveals
  // whether an account exists.
  const resetPassword = async (email: string): Promise<AuthResponse> => {
    const captchaToken = await getCaptchaToken();
    if (captchaToken === null) return { error: { message: CAPTCHA_FAILED_MESSAGE } };

    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      captchaToken,
      redirectTo: `${window.location.origin}/reset-password`,
    });
    if (!error) return { error: null };

    console.error('Password reset email failed:', error);
    if (isCaptchaError(error)) return { error: { message: CAPTCHA_FAILED_MESSAGE } };
    if (error.status === 429 || error.code === 'over_email_send_rate_limit') {
      return {
        error: {
          message: "Too many reset emails were requested. Please wait a few minutes and try again.",
          code: "rate_limited",
        },
      };
    }
    return { error: { message: "We couldn't send the reset email. Please try again, or contact the academy." } };
  };

  // The sign-up's markers (SignupMetadata). The session listener keys on the user id, so a
  // USER_UPDATED event would not refresh `user` - the returned user is set here directly.
  const updateSignupMetadata = useCallback(async (data: SignupMetadata): Promise<{ error: string | null }> => {
    const { data: result, error } = await supabase.auth.updateUser({ data });
    if (error) {
      console.error('Error saving sign-up progress:', error);
      return { error: "We couldn't confirm your progress was saved. Check your connection and try again." };
    }
    if (mountedRef.current && result?.user) setUser(result.user);
    return { error: null };
  }, []);

  // The last step of "Forgot password?": the reset link signed the user in, and this sets
  // their new password. Every other session of the account is then ended, so a device that
  // knew the old password is signed out.
  const completePasswordRecovery = useCallback(async (newPassword: string): Promise<RecoveryPasswordResult> => {
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    if (error) {
      console.error('Error setting the new password:', error);
      if (error.code === 'same_password') {
        return { success: false, code: "failed", error: "Choose a password you haven't used for this account before." };
      }
      if (error.name === 'AuthSessionMissingError' || error.code === 'session_not_found' || error.status === 401) {
        return { success: false, code: "expired", error: "This reset link has expired. Request a new one." };
      }
      return { success: false, code: "failed", error: "Failed to update your password. Please try again." };
    }

    const { error: othersError } = await supabase.auth.signOut({ scope: 'others' });
    if (othersError) console.error('Could not end the other sessions:', othersError);
    if (mountedRef.current) setPasswordRecovery(false);
    return { success: true };
  }, []);

  return {
    user,
    session,
    profile,
    isAdmin,
    isModerator,
    isCoach: !!coachId,
    coachId,
    managedAdminPermissions: managedAdminData?.permissions ?? [],
    managedAdminSequence: managedAdminData?.sequence_number ?? null,
    loading,
    authResolved,
    roleChecked: authResolved,
    roleCheckError,
    signUp,
    verifySignupCode,
    resendSignupCode,
    isUnconfirmedOwnAccount,
    signIn,
    signInWithGoogle,
    signInWithGoogleIdToken,
    signOut,
    resetPassword,
    passwordRecovery,
    recoveryLinkError: INITIAL_AUTH_REDIRECT.errorCode,
    completePasswordRecovery,
    updateSignupMetadata,
    confirmPassword,
    changePassword,
    refreshProfile,
    timedOut,
    timedOutEmail,
    triggerTimeout,
    reAuthenticate,
    dismissTimeout,
  };
}
