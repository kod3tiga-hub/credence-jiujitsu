import React, { useState, useEffect, useMemo } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { useNavigate, Link, useLocation, Navigate } from 'react-router-dom';
import { z } from 'zod';
import { useAuthContext } from '@/contexts/AuthContext';
import { useToast } from '@/hooks/use-toast';
import { readKeepSignedIn } from '@/lib/keepSignedIn';
import { LoginSuccessDialog } from '@/components/shared/LoginSuccessDialog';
import { LoginErrorDialog } from '@/components/shared/LoginErrorDialog';
import { AuthShell, AUTH_INPUT_CLS, AUTH_LABEL_CLS, AUTH_PRIMARY_BUTTON_CLS } from '@/components/shared/AuthShell';
import { useSiteOptions } from '@/hooks/useSiteOptions';
import { homePathFor } from '@/lib/homePath';
import { isGoogleIdentityConfigured } from '@/lib/googleIdentity';
import { currentInAppBrowser, IN_APP_BROWSER_NAME } from '@/lib/inAppBrowser';
import { GoogleIcon, GoogleSignInButton, GOOGLE_BUTTON_CLS } from '@/components/shared/GoogleSignInButton';
import { AcademyHelpLine } from '@/components/shared/AcademyHelpLine';
import { offerSignInHelp } from '@/lib/authErrorMessages';
import { writeSignupDraft } from '@/lib/registrationFlow';

/**
  * Sign In (`/auth`, `/login`). Creating an account is its own page (`/register`,
  * src/pages/Register.tsx): `?mode=signup` and the legacy `?mode=complete` (finish an
  * unfinished registration) both go there.
 */

const signInSchema = z.object({
  email: z.string().email("Invalid email address"),
  password: z.string().min(1, "Password is required")
});

export default function Auth() {
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [showSuccessDialog, setShowSuccessDialog] = useState(false);
  const [showErrorDialog, setShowErrorDialog] = useState(false);
  const [errorTitle, setErrorTitle] = useState("SIGN IN FAILED");
  const [errorMessage, setErrorMessage] = useState("Invalid email or password.");
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  // The last choice on this device (src/lib/keepSignedIn.ts).
  const [rememberMe, setRememberMe] = useState(() => readKeepSignedIn() === "keep");
  const inApp = useMemo(() => currentInAppBrowser(), []);
  // Every failed attempt's message, so help is offered once signing in keeps failing (offerSignInHelp).
  const [failures, setFailures] = useState<string[]>([]);
  const noteFailure = (message: string) => setFailures((f) => [...f, message]);

  const { user, isAdmin, isModerator, isCoach, loading, authResolved, passwordRecovery, signIn, resendSignupCode, signInWithGoogle, signInWithGoogleIdToken } = useAuthContext();
  const { toast } = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const { data: siteOptions } = useSiteOptions();
  const params = new URLSearchParams(location.search);
  const mode = params.get('mode');
  const returnTo = params.get('returnTo');

  useEffect(() => {
    if (loading || !authResolved) return;
    if (!user) return;
    // A reset link's session is only for setting a new password - App sends it to /reset-password.
    if (passwordRecovery) return;
    const safeReturnTo = (path: string | null) => {
      if (!path || !path.startsWith('/') || path.startsWith('//')) return '/dashboard';
      return path;
    };
    const timer = setTimeout(() => {
      navigate(returnTo ? safeReturnTo(returnTo) : homePathFor({ isAdmin, isModerator, isCoach }), { replace: true });
    }, 100);
    return () => clearTimeout(timer);
  }, [user, isAdmin, isModerator, isCoach, loading, authResolved, passwordRecovery, navigate, returnTo]);

  // Old links: Create Account and "finish your registration" both live at /register.
  if (mode === 'signup' || mode === 'complete') {
    const target = mode === 'signup' ? '/register/who' : '/register';
    return <Navigate to={`${target}${returnTo ? `?returnTo=${encodeURIComponent(returnTo)}` : ''}`} replace />;
  }

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrors({});
    const result = signInSchema.safeParse({ email, password });
    if (!result.success) {
      const fieldErrors: Record<string, string> = {};
      result.error.errors.forEach(err => {
        if (err.path[0]) fieldErrors[err.path[0] as string] = err.message;
      });
      setErrors(fieldErrors);
      return;
    }
    setIsLoading(true);
    const { error } = await signIn(email, password, rememberMe);
    // An account whose email was never confirmed (the person left the sign-up's code screen): the
    // password was right - Supabase checks it first - so a new code is sent and the sign-up's code
    // screen opens, instead of a dead end. A wrong password never gets here.
    if (error?.code === "email_not_confirmed") {
      const address = email.trim();
      const resent = await resendSignupCode(address);
      writeSignupDraft({ email: address, codeSentTo: address });
      setIsLoading(false);
      navigate('/register/code', {
        state: { codeFor: address, codeResent: !resent.error, codeNote: resent.error ? resent.error.message : "A new code is on its way." },
      });
      return;
    }
    setIsLoading(false);
    if (error) {
      // Lockout message will be from the hook (includes "locked" or "failed attempts")
      const isLockout = error.message.includes("locked") || error.message.includes("temporarily");
      setErrorTitle(
        error.code === "account_inactive" ? "ACCOUNT INACTIVE"
          : isLockout ? "ACCOUNT LOCKED"
          : "SIGN IN FAILED",
      );
      setErrorMessage(error.message);
      setShowErrorDialog(true);
      noteFailure(error.message);
    } else {
      setShowSuccessDialog(true);
    }
  };

  const handleGoogleAuth = async () => {
    setIsLoading(true);
    const redirectUri = `${window.location.origin}/auth?mode=signin`;
    const result = await signInWithGoogle(redirectUri, rememberMe);

    setIsLoading(false);
    if (result.error) {
      console.error('Google sign in failed:', result.error);
      noteFailure('google');
      toast({ title: "Google sign in failed", description: "Could not sign you in with Google. Please try again.", variant: "destructive" });
    }
  };

  // Google popup (VITE_GOOGLE_CLIENT_ID set, src/lib/googleIdentity.ts): it returns an ID token and
  // the session starts on this page, so the redirect effect above takes over. A brand-new
  // address becomes an account with no profile; the portal sends it to /register to finish.
  const handleGoogleCredential = async (credential: string, rawNonce: string) => {
    setIsLoading(true);
    const { error } = await signInWithGoogleIdToken(credential, rawNonce, rememberMe);
    setIsLoading(false);
    if (error) {
      console.error('Google sign in failed:', error);
      noteFailure('google');
      toast({ title: "Google sign in failed", description: "Could not sign you in with Google. Please try again.", variant: "destructive" });
    }
  };

  const handleGoogleUnavailable = () => {
    noteFailure('google');
    toast({ title: "Google sign in failed", description: "Google sign-in is temporarily unavailable. Please try again.", variant: "destructive" });
  };

  const renderGoogleButton = () =>
    // Google refuses sign-in inside Instagram / Facebook / WhatsApp's own browser.
    inApp ? (
      <p className="text-center text-xs leading-relaxed text-muted-foreground">
        Google sign-in doesn't work inside {IN_APP_BROWSER_NAME[inApp]}'s browser. Sign in with your email above, or open this page in your phone's browser.
      </p>
    ) : isGoogleIdentityConfigured() ? (
      <GoogleSignInButton
        disabled={isLoading}
        onCredential={handleGoogleCredential}
        onError={handleGoogleUnavailable}
        onBlocked={handleGoogleAuth}
        keepSignedIn={rememberMe}
      />
    ) : (
      <button type="button" onClick={handleGoogleAuth} disabled={isLoading} className={GOOGLE_BUTTON_CLS}>
        <GoogleIcon />
        Continue with Google
      </button>
    );

  const inputClasses = AUTH_INPUT_CLS;
  const registrationsClosed = siteOptions?.allowRegistrations === false;

  return (
    <AuthShell compactLogo backLink={{ label: 'Back to Home', onClick: () => navigate('/') }}>
      <div className="text-center space-y-2">
        <h1 className="text-3xl font-bold text-foreground">Welcome Back</h1>
        <p className="text-sm text-muted-foreground">Sign in to continue your journey</p>
      </div>

      <form key="signin" onSubmit={handleSignIn} className="space-y-4 animate-in fade-in slide-in-from-left-4 duration-500">
        <div className="space-y-1.5">
          <label htmlFor="signin-email" className={AUTH_LABEL_CLS}>Email</label>
          <input id="signin-email" type="email" autoComplete="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Enter your email" className={inputClasses} disabled={isLoading} />
          {errors.email && <p className="text-xs text-destructive">{errors.email}</p>}
        </div>

        <div className="space-y-1.5">
          <label htmlFor="signin-password" className={AUTH_LABEL_CLS}>Password</label>
          <div className="relative">
            <input id="signin-password" type={showPassword ? 'text' : 'password'} autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Enter your password" className={inputClasses + " pr-11"} disabled={isLoading} />
            <button type="button" onClick={() => setShowPassword(!showPassword)} aria-label={showPassword ? 'Hide password' : 'Show password'} className="absolute inset-y-0 right-3 flex items-center text-muted-foreground hover:text-foreground transition-colors">
              {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
          </div>
          {errors.password && <p className="text-xs text-destructive">{errors.password}</p>}
        </div>

        <div className="flex items-center justify-between">
          <label
            className="flex items-center gap-3 cursor-pointer group"
            role="checkbox"
            aria-checked={rememberMe}
            tabIndex={0}
            onClick={() => !isLoading && setRememberMe(!rememberMe)}
            onKeyDown={(e) => { if ((e.key === ' ' || e.key === 'Enter') && !isLoading) { e.preventDefault(); setRememberMe(!rememberMe); } }}
          >
            <div className={`w-4 h-4 rounded border flex items-center justify-center transition-all duration-200 ${rememberMe ? 'bg-accent border-accent' : 'border-border/80 bg-secondary/40'}`}>
              {rememberMe && <svg width="10" height="8" viewBox="0 0 10 8" fill="none"><path d="M1 4L3.5 6.5L9 1" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></svg>}
            </div>
            <span className="text-sm text-muted-foreground">Keep me signed in</span>
          </label>
          <Link
            to="/reset-password"
            state={{ email: email.trim() }}
            className="text-xs text-accent hover:underline"
          >
            Forgot password?
          </Link>
        </div>

        <button type="submit" disabled={isLoading} className={AUTH_PRIMARY_BUTTON_CLS}>
          {isLoading ? 'Signing In...' : 'Sign In'}
        </button>

        {/* Stays once shown (the failure popup fades): the way to help when signing in keeps failing. */}
        {offerSignInHelp(failures) && (
          <AcademyHelpLine
            tone="auth"
            lead="Still can't sign in?"
            help={{
              problem: `I can't sign in to the app${signInSchema.shape.email.safeParse(email.trim()).success ? ` with ${email.trim()}` : ''}`,
              page: 'Sign In',
            }}
          />
        )}

        <div className="flex items-center gap-3">
          <div className="flex-1 h-px bg-border/50" />
          <span className="text-xs text-muted-foreground">or</span>
          <div className="flex-1 h-px bg-border/50" />
        </div>

        {renderGoogleButton()}

        {!registrationsClosed && (
          <p className="text-center text-sm text-muted-foreground">
            New here?{' '}
            {/* Straight to the first question: someone here has already decided (the start screen is for the public Join buttons). */}
            <Link to="/register/who" state={{ from: "signin" }} className="text-accent hover:underline font-medium">Create Account</Link>
          </p>
        )}
      </form>

      <LoginSuccessDialog
        open={showSuccessDialog}
        onOpenChange={setShowSuccessDialog}
        title="WELCOME BACK"
        message="You have signed in successfully. Let's get back to training!"
      />

      <LoginErrorDialog
        open={showErrorDialog}
        onOpenChange={setShowErrorDialog}
        title={errorTitle}
        message={errorMessage}
      />
    </AuthShell>
  );
}
