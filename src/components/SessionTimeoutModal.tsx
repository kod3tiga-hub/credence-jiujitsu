import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Lock } from "lucide-react";
import { Input } from "@/components/ui/input";
import { useAuthContext } from "@/contexts/AuthContext";
import { cn } from "@/lib/utils";
import { FORM_INPUT_CLS, FORM_LABEL_CLS } from "@/lib/formStyles";

export function SessionTimeoutModal() {
  const { timedOutEmail, reAuthenticate, dismissTimeout } = useAuthContext();
  const navigate = useNavigate();
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  // The modal is blocking by design, so anyone who can't recall their password
  // needs a way out. The session is already signed out at this point.
  const handleSignInAsSomeoneElse = () => {
    dismissTimeout();
    navigate("/auth", { replace: true });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!password || loading) return;
    setLoading(true);
    setError(null);
    const result = await reAuthenticate(password);
    if (!result.success) {
      setError(result.error);
      setPassword("");
    }
    setLoading(false);
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-background/80 backdrop-blur-sm">
      <div className="bg-card border border-border rounded-3xl shadow-2xl p-8 w-full max-w-sm mx-4 flex flex-col gap-6">
        {/* Icon + heading */}
        <div className="flex flex-col items-center gap-3 text-center">
          <div className="rounded-2xl bg-accent/10 border border-accent/20 p-4">
            <Lock className="w-7 h-7 text-accent" />
          </div>
          <div>
            <h2 className="text-xl font-black tracking-wide text-foreground">
              <span className="text-muted-foreground/50">SESSION</span>{" "}
              <span>EXPIRED</span>
            </h2>
            <p className="text-xs text-muted-foreground mt-1">
              You were inactive for 30 minutes. Enter your password to continue.
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          {/* Email (readonly) */}
          <div className="space-y-1.5">
            <label className={FORM_LABEL_CLS}>
              Email
            </label>
            <Input
              value={timedOutEmail}
              readOnly
              className="rounded-xl bg-muted/40 border-border text-muted-foreground cursor-default focus-visible:ring-0 focus-visible:ring-offset-0"
            />
          </div>

          {/* Password */}
          <div className="space-y-1.5">
            <label className={FORM_LABEL_CLS}>
              Password
            </label>
            <Input
              type="password"
              value={password}
              onChange={(e) => { setPassword(e.target.value); setError(null); }}
              placeholder="Enter your password"
              autoFocus
              className={cn(
                FORM_INPUT_CLS,
                error && "border-destructive focus-visible:border-destructive"
              )}
            />
            {error && <p className="text-xs text-destructive">{error}</p>}
          </div>

          <button
            type="submit"
            disabled={!password || loading}
            className="rounded-xl bg-accent px-4 py-2.5 text-sm font-semibold text-background hover:bg-accent/90 transition-colors disabled:opacity-50 disabled:pointer-events-none"
          >
            {loading ? "Verifying..." : "Sign Back In"}
          </button>

          <button
            type="button"
            onClick={handleSignInAsSomeoneElse}
            disabled={loading}
            className="text-xs text-muted-foreground hover:text-foreground transition-colors disabled:opacity-50 disabled:pointer-events-none"
          >
            Sign in as someone else
          </button>
        </form>
      </div>
    </div>
  );
}
