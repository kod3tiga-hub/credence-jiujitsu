import { useState } from "react";
import { z } from "zod";
import { Eye, EyeOff, KeyRound, Save, ShieldCheck } from "lucide-react";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuthContext } from "@/contexts/AuthContext";
import { useToast } from "@/hooks/use-toast";
import { refusedOffline } from "@/components/shared/failureToast";
import { cn } from "@/lib/utils";
import { strongPasswordSchema } from "@/lib/passwordPolicy";
import { PasswordRequirements } from "@/components/shared/PasswordRequirements";
import { FORM_INPUT_CLS, FORM_LABEL_CLS } from "@/lib/formStyles";

const passwordSchema = z
  .object({
    current_password: z.string().min(1, "Current password is required"),
    new_password: strongPasswordSchema,
    confirm_password: z.string(),
  })
  .refine((d) => d.new_password === d.confirm_password, {
    message: "New passwords do not match",
    path: ["confirm_password"],
  })
  .refine((d) => d.new_password !== d.current_password, {
    message: "New password must be different from current password",
    path: ["new_password"],
  });

type StrengthLabel = "Weak" | "Fair" | "Good" | "Strong";

function evaluateStrength(value: string): { score: number; label: StrengthLabel; color: string } {
  let score = 0;
  if (value.length >= 8) score++;
  if (value.length >= 12) score++;
  if (/[A-Z]/.test(value) && /[a-z]/.test(value)) score++;
  if (/\d/.test(value)) score++;
  if (/[^A-Za-z0-9]/.test(value)) score++;

  if (score <= 1) return { score: 1, label: "Weak", color: "bg-destructive" };
  if (score === 2) return { score: 2, label: "Fair", color: "bg-amber-500" };
  if (score === 3 || score === 4) return { score: 3, label: "Good", color: "bg-sage" };
  return { score: 4, label: "Strong", color: "bg-emerald-500" };
}

const inputCls = `${FORM_INPUT_CLS} pr-10`;

export default function ChangePassword() {
  const { user, changePassword } = useAuthContext();
  const { toast } = useToast();
  const [saving, setSaving] = useState(false);
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);

  const [form, setForm] = useState({
    current_password: "",
    new_password: "",
    confirm_password: "",
  });

  const strength = evaluateStrength(form.new_password);
  const canSubmit =
    !!form.current_password &&
    !!form.new_password &&
    !!form.confirm_password &&
    !saving;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.email) {
      toast({
        title: "Not signed in",
        description: "Cannot determine your account email.",
        variant: "destructive",
      });
      return;
    }

    const validation = passwordSchema.safeParse(form);
    if (!validation.success) {
      toast({
        title: "Invalid input",
        description: validation.error.errors[0].message,
        variant: "destructive",
      });
      return;
    }

    if (refusedOffline("Couldn't change your password")) return;
    setSaving(true);
    try {
      const result = await changePassword(form.current_password, form.new_password);
      if (!result.success) {
        toast(
          result.code === "wrong_password"
            ? {
                title: "Current password incorrect",
                description: "Please re-enter your current password and try again.",
                variant: "destructive",
              }
            : {
                // Already a sentence for people (src/lib/authErrorMessages.ts).
                title: "Couldn't change your password",
                description: result.error,
                variant: "destructive",
              },
        );
        return;
      }

      toast({
        title: "Password updated",
        description: "Your admin password has been changed successfully.",
      });

      setForm({ current_password: "", new_password: "", confirm_password: "" });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title="CHANGE PASSWORD"
        subtitle="Update the password used to sign in to your admin account."
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 rounded-2xl bg-muted/30 border border-border p-4 sm:p-6">
          <div data-help="change-password-account" className="flex items-center gap-2 mb-5">
            <div className="rounded-xl bg-accent/10 p-2">
              <KeyRound className="w-4 h-4 text-accent" />
            </div>
            <div>
              <p className="text-sm font-semibold text-foreground">Account credentials</p>
              <p className="text-xs text-muted-foreground">
                Signed in as <span data-help-private className="font-mono">{user?.email ?? "—"}</span>
              </p>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div data-help="change-password-current" className="space-y-1.5">
              <Label htmlFor="current_password" className={FORM_LABEL_CLS}>
                Current Password
              </Label>
              <div className="relative">
                <Input
                  id="current_password"
                  type={showCurrent ? "text" : "password"}
                  autoComplete="current-password"
                  value={form.current_password}
                  onChange={(e) => setForm((f) => ({ ...f, current_password: e.target.value }))}
                  className={inputCls}
                  placeholder="Enter your current password"
                />
                <button
                  type="button"
                  onClick={() => setShowCurrent((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
                  aria-label={showCurrent ? "Hide password" : "Show password"}
                >
                  {showCurrent ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div data-help="change-password-new" className="space-y-1.5">
              <Label htmlFor="new_password" className={FORM_LABEL_CLS}>
                New Password
              </Label>
              <div className="relative">
                <Input
                  id="new_password"
                  type={showNew ? "text" : "password"}
                  autoComplete="new-password"
                  value={form.new_password}
                  onChange={(e) => setForm((f) => ({ ...f, new_password: e.target.value }))}
                  className={inputCls}
                  placeholder="Create a strong password"
                />
                <button
                  type="button"
                  onClick={() => setShowNew((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
                  aria-label={showNew ? "Hide password" : "Show password"}
                >
                  {showNew ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>

              {form.new_password.length > 0 && (
                <div className="flex items-center gap-2 pt-1">
                  <div className="flex-1 grid grid-cols-4 gap-1">
                    {[1, 2, 3, 4].map((i) => (
                      <div
                        key={i}
                        className={cn(
                          "h-1.5 rounded-full transition-colors",
                          i <= strength.score ? strength.color : "bg-muted",
                        )}
                      />
                    ))}
                  </div>
                  <span className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground min-w-[44px] text-right">
                    {strength.label}
                  </span>
                </div>
              )}
              <PasswordRequirements password={form.new_password} />
            </div>

            <div data-help="change-password-confirm" className="space-y-1.5">
              <Label htmlFor="confirm_password" className={FORM_LABEL_CLS}>
                Confirm New Password
              </Label>
              <div className="relative">
                <Input
                  id="confirm_password"
                  type={showConfirm ? "text" : "password"}
                  autoComplete="new-password"
                  value={form.confirm_password}
                  onChange={(e) => setForm((f) => ({ ...f, confirm_password: e.target.value }))}
                  className={inputCls}
                  placeholder="Re-enter new password"
                />
                <button
                  type="button"
                  onClick={() => setShowConfirm((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
                  aria-label={showConfirm ? "Hide password" : "Show password"}
                >
                  {showConfirm ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              {form.confirm_password.length > 0 &&
                form.confirm_password !== form.new_password && (
                  <p className="text-xs text-destructive pt-1">Passwords do not match.</p>
                )}
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                data-help="change-password-clear"
                onClick={() =>
                  setForm({ current_password: "", new_password: "", confirm_password: "" })
                }
                disabled={saving}
                className="rounded-xl bg-card border border-border px-4 py-2 text-sm font-semibold text-foreground hover:bg-white hover:text-black hover:border-white transition-colors disabled:opacity-50 disabled:pointer-events-none"
              >
                Clear
              </button>
              <button
                type="submit"
                data-help="change-password-update"
                disabled={!canSubmit}
                className="rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-background hover:bg-accent/90 transition-colors flex items-center gap-2 disabled:opacity-50 disabled:pointer-events-none"
              >
                <Save className="w-4 h-4" />
                {saving ? "Saving…" : "Update Password"}
              </button>
            </div>
          </form>
        </div>

        <div data-help="change-password-tips" className="rounded-2xl bg-muted/30 border border-border p-4 sm:p-6 h-fit">
          <div className="flex items-center gap-2 mb-4">
            <div className="rounded-xl bg-accent/10 p-2">
              <ShieldCheck className="w-4 h-4 text-accent" />
            </div>
            <p className="text-sm font-semibold text-foreground">Password tips</p>
          </div>
          <ul className="space-y-2 text-xs text-muted-foreground leading-relaxed">
            <li>• Use at least 12 characters for stronger protection.</li>
            <li>• Mix uppercase, lowercase, numbers, and symbols.</li>
            <li>• Avoid reusing a password from another site.</li>
            <li>• Never share your admin password with anyone.</li>
            <li>• Update it periodically if you suspect any risk.</li>
          </ul>
        </div>
      </div>
    </div>
  );
}
