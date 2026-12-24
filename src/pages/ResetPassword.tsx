import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Helmet } from "react-helmet-async";
import { z } from "zod";
import { AlertCircle, CheckCircle2, Eye, EyeOff, MailCheck } from "lucide-react";
import { useAuthContext } from "@/contexts/AuthContext";
import { AuthShell, AUTH_INPUT_CLS, AUTH_LABEL_CLS, AUTH_PRIMARY_BUTTON_CLS } from "@/components/shared/AuthShell";
import { PasswordRequirements } from "@/components/shared/PasswordRequirements";
import { strongPasswordSchema } from "@/lib/passwordPolicy";
import { isPlaceholderEmail } from "@/lib/placeholderEmail";
import { homePathFor } from "@/lib/homePath";
import { cn } from "@/lib/utils";
import { STATUS_TONE_CLASS, type StatusTone } from "@/lib/statusTone";

/** Supabase allows one reset email per address per minute; the button waits out the same minute. */
const RESEND_COOLDOWN_SECONDS = 60;

const LABEL_CLS = AUTH_LABEL_CLS;
const LINK_BUTTON_CLS = "text-accent hover:underline font-medium";

const emailSchema = z.string().trim().email("Enter a valid email address");

const newPasswordSchema = z
  .object({ password: strongPasswordSchema, confirmPassword: z.string() })
  .refine((d) => d.password === d.confirmPassword, {
    message: "Passwords don't match",
    path: ["confirmPassword"],
  });

type View = "request" | "sent" | "verifying" | "set" | "done" | "expired";

function StatusIcon({ tone, children }: { tone: StatusTone; children: ReactNode }) {
  return (
    <div
      className={cn(
        // Below lg the status rides on the logo instead (AuthShell `badge`), as in the mobile design.
        "mx-auto hidden h-12 w-12 items-center justify-center rounded-full lg:flex",
        STATUS_TONE_CLASS[tone],
      )}
    >
      {children}
    </div>
  );
}

function Heading({ title, subtitle }: { title: string; subtitle: ReactNode }) {
  return (
    <div className="text-center space-y-2">
      <h1 className="text-3xl font-bold text-foreground max-lg:text-[30px] max-lg:leading-[1.1]">{title}</h1>
      <p className="text-sm text-muted-foreground max-lg:mx-auto max-lg:max-w-[320px] max-lg:text-[15px] max-lg:leading-[1.55]">{subtitle}</p>
    </div>
  );
}

/**
 * "Forgot password?" from start to finish, on one route:
 *   request  → the member types their email and gets a reset link
 *   sent     → "Check your email", with a resend once the minute is up
 *   set      → the link brought them back signed in; they choose the new password
 *   done     → the password is changed and every other device is signed out
 *   expired  → the link was used already or timed out; they ask for a new one
 *
 * The link returns here (`resetPassword` sets `redirectTo`), and `App` also sends a reset
 * session that lands anywhere else to this page, so an old email pointing at /auth works too.
 */
export default function ResetPassword() {
  const {
    user,
    isAdmin,
    isModerator,
    isCoach,
    loading,
    authResolved,
    passwordRecovery,
    recoveryLinkError,
    resetPassword,
    completePasswordRecovery,
    signOut,
  } = useAuthContext();
  const navigate = useNavigate();
  const location = useLocation();
  const prefilledEmail = (location.state as { email?: string } | null)?.email ?? "";

  const [email, setEmail] = useState(prefilledEmail);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);
  const [linkExpired, setLinkExpired] = useState(false);
  const [linkErrorDismissed, setLinkErrorDismissed] = useState(false);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setTimeout(() => setCooldown((s) => s - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [cooldown]);

  const view: View = done
    ? "done"
    : linkExpired
      ? "expired"
      : passwordRecovery
        ? !authResolved || loading
          ? "verifying"
          : user
            ? "set"
            : "expired"
        : recoveryLinkError && !linkErrorDismissed
          ? "expired"
          : sentTo
            ? "sent"
            : "request";

  const backToSignIn = { label: "Back to Sign In", onClick: () => navigate("/auth") };

  const sendLink = async (address: string) => {
    setErrors({});
    setSubmitting(true);
    const { error } = await resetPassword(address);
    setSubmitting(false);
    if (error) {
      setErrors({ email: error.message });
      return false;
    }
    setSentTo(address);
    setCooldown(RESEND_COOLDOWN_SECONDS);
    return true;
  };

  const handleRequest = async (e: FormEvent) => {
    e.preventDefault();
    const parsed = emailSchema.safeParse(email);
    if (!parsed.success) {
      setErrors({ email: parsed.error.errors[0].message });
      return;
    }
    if (isPlaceholderEmail(parsed.data)) {
      setErrors({
        email: "This account has no email inbox, so no link can reach it. Ask the academy to reset your password.",
      });
      return;
    }
    await sendLink(parsed.data);
  };

  const handleResend = async () => {
    if (!sentTo || cooldown > 0) return;
    await sendLink(sentTo);
  };

  const handleSetPassword = async (e: FormEvent) => {
    e.preventDefault();
    setErrors({});
    const parsed = newPasswordSchema.safeParse({ password, confirmPassword });
    if (!parsed.success) {
      const fieldErrors: Record<string, string> = {};
      parsed.error.errors.forEach((err) => {
        const field = err.path[0] as string;
        if (field && !fieldErrors[field]) fieldErrors[field] = err.message;
      });
      setErrors(fieldErrors);
      return;
    }
    setSubmitting(true);
    const result = await completePasswordRecovery(parsed.data.password);
    setSubmitting(false);
    if (!result.success) {
      if (result.code === "expired") setLinkExpired(true);
      else setErrors({ password: result.error });
      return;
    }
    setPassword("");
    setConfirmPassword("");
    setDone(true);
  };

  // Leaving the new-password step signs the reset session out: it exists only to set a password.
  const handleCancel = async () => {
    await signOut();
    navigate("/auth", { replace: true });
  };

  const requestNewLink = () => {
    setLinkExpired(false);
    setLinkErrorDismissed(true);
    setSentTo(null);
    setErrors({});
    // A dead reset session is dropped; an ordinary sign-in on this device is left alone.
    if (passwordRecovery) void signOut();
  };

  const renderPasswordField = (
    id: string,
    label: string,
    value: string,
    onChange: (v: string) => void,
    shown: boolean,
    toggle: () => void,
    placeholder: string,
    autoComplete: string,
  ) => (
    <div className="space-y-1.5">
      <label htmlFor={id} className={LABEL_CLS}>{label}</label>
      <div className="relative">
        <input
          id={id}
          type={shown ? "text" : "password"}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          autoComplete={autoComplete}
          className={AUTH_INPUT_CLS + " pr-11"}
          disabled={submitting}
        />
        <button
          type="button"
          onClick={toggle}
          aria-label={shown ? "Hide password" : "Show password"}
          className="absolute inset-y-0 right-3 flex items-center text-muted-foreground hover:text-foreground transition-colors"
        >
          {shown ? <EyeOff size={16} /> : <Eye size={16} />}
        </button>
      </div>
    </div>
  );

  return (
    <AuthShell
      backLink={view === "set" || view === "verifying" ? null : backToSignIn}
      badge={view === "sent" ? "mail" : view === "done" ? "check" : view === "expired" ? "x" : null}
    >
      <Helmet>
        <title>Reset Password | Credence Jiu Jitsu</title>
        <meta name="robots" content="noindex" />
      </Helmet>

      {view === "request" && (
        <form onSubmit={handleRequest} className="space-y-6 animate-in fade-in duration-500" noValidate>
          <Heading
            title="Reset Password"
            subtitle="Enter the email you signed up with and we'll send you a link to set a new password."
          />
          <div className="space-y-1.5">
            <label htmlFor="reset-email" className={LABEL_CLS}>Email</label>
            <input
              id="reset-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Enter your email"
              autoComplete="email"
              className={AUTH_INPUT_CLS}
              disabled={submitting}
            />
            {errors.email && <p className="text-xs text-destructive">{errors.email}</p>}
          </div>
          <button type="submit" disabled={submitting} className={AUTH_PRIMARY_BUTTON_CLS}>
            {submitting ? "Sending..." : "Send Reset Link"}
          </button>
          <p className="text-center text-sm text-muted-foreground">
            Remembered it?{" "}
            <button type="button" onClick={() => navigate("/auth")} className={LINK_BUTTON_CLS}>Sign In</button>
          </p>
        </form>
      )}

      {view === "sent" && (
        <div className="space-y-6 animate-in fade-in duration-500">
          <StatusIcon tone="info"><MailCheck className="h-6 w-6" /></StatusIcon>
          <Heading
            title="Check Your Email"
            subtitle={
              <>
                If an account exists for <span className="font-semibold text-foreground">{sentTo}</span>, we've sent
                it a link to set a new password. The link works once and expires after a while.
              </>
            }
          />
          <button type="button" onClick={handleResend} disabled={submitting || cooldown > 0} className={AUTH_PRIMARY_BUTTON_CLS}>
            {submitting ? "Sending..." : cooldown > 0 ? `Resend Link (${cooldown}s)` : "Resend Link"}
          </button>
          {errors.email && <p className="text-center text-xs text-destructive">{errors.email}</p>}
          <p className="text-center text-sm text-muted-foreground">
            Nothing arrived? Check your spam folder, or{" "}
            <button type="button" onClick={() => { setSentTo(null); setErrors({}); }} className={LINK_BUTTON_CLS}>
              use a different email
            </button>
            .
          </p>
        </div>
      )}

      {view === "verifying" && (
        <p className="text-center text-sm text-muted-foreground animate-pulse">Checking your reset link...</p>
      )}

      {view === "set" && (
        <form onSubmit={handleSetPassword} className="space-y-4 animate-in fade-in duration-500" noValidate>
          <Heading
            title="Set New Password"
            subtitle={
              <>
                Choose a new password for <span className="font-semibold text-foreground">{user?.email}</span>.
              </>
            }
          />
          {renderPasswordField(
            "new-password", "New Password", password, setPassword,
            showPassword, () => setShowPassword((v) => !v), "Enter a new password", "new-password",
          )}
          {password.length > 0 && <PasswordRequirements password={password} />}
          {errors.password && <p className="text-xs text-destructive">{errors.password}</p>}
          {renderPasswordField(
            "confirm-new-password", "Confirm New Password", confirmPassword, setConfirmPassword,
            showConfirmPassword, () => setShowConfirmPassword((v) => !v), "Enter the new password again", "new-password",
          )}
          {errors.confirmPassword && <p className="text-xs text-destructive">{errors.confirmPassword}</p>}
          <button type="submit" disabled={submitting} className={AUTH_PRIMARY_BUTTON_CLS}>
            {submitting ? "Updating..." : "Update Password"}
          </button>
          <p className="text-center text-sm">
            <button type="button" onClick={handleCancel} disabled={submitting} className="text-muted-foreground hover:text-foreground">
              Cancel
            </button>
          </p>
        </form>
      )}

      {view === "done" && (
        <div className="space-y-6 animate-in fade-in duration-500">
          <StatusIcon tone="success"><CheckCircle2 className="h-6 w-6" /></StatusIcon>
          <Heading
            title="Password Updated"
            subtitle="Your new password is set and you're signed in. Any other device signed in to this account has been signed out."
          />
          <button
            type="button"
            onClick={() => navigate(homePathFor({ isAdmin, isModerator, isCoach }), { replace: true })}
            className={AUTH_PRIMARY_BUTTON_CLS}
          >
            Continue
          </button>
        </div>
      )}

      {view === "expired" && (
        <div className="space-y-6 animate-in fade-in duration-500">
          <StatusIcon tone="error"><AlertCircle className="h-6 w-6" /></StatusIcon>
          <Heading
            title="Link Expired"
            subtitle="This reset link has expired or was already used. Request a new one to set your password."
          />
          <button type="button" onClick={requestNewLink} className={AUTH_PRIMARY_BUTTON_CLS}>
            Send a New Link
          </button>
        </div>
      )}
    </AuthShell>
  );
}
