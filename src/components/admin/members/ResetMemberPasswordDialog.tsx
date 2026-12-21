import { useState } from "react";
import { Copy, KeyRound, Loader2 } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { PasswordRequirements } from "@/components/shared/PasswordRequirements";
import { isStrongPassword } from "@/lib/passwordPolicy";
import { invokeEdgeFunction } from "@/lib/edgeFunctions";
import { toast } from "@/hooks/use-toast";
import { failureOf } from "@/lib/failureMessage";
import { showFailureToast } from "@/components/shared/failureToast";
import { cn } from "@/lib/utils";
import { FORM_INPUT_CLS, FORM_LABEL_CLS } from "@/lib/formStyles";
import { isPlaceholderEmail } from "@/lib/placeholderEmail";

/**
 * Reset a member's password.
 *
 * An account an admin created never had a password the member knows - the importer sets
 * a random one and shows it once. This is the second chance: issue a new temporary
 * password and hand it over. The server (`reset-member-password`) refuses staff targets.
 */

interface Props {
  userId: string;
  memberName: string;
  email: string | null;
}

export function ResetMemberPasswordButton(props: Props) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <Tooltip delayDuration={0}>
        <TooltipTrigger asChild>
          <button
            type="button"
            data-help="member-detail-reset-password"
            onClick={() => setOpen(true)}
            className="rounded-xl bg-card border border-border p-2 hover:border-accent/50 transition-colors"
            aria-label="Reset password"
          >
            <KeyRound className="w-4 h-4 text-foreground" />
          </button>
        </TooltipTrigger>
        <TooltipContent side="bottom">Reset password</TooltipContent>
      </Tooltip>

      <ResetMemberPasswordDialog {...props} open={open} onOpenChange={setOpen} />
    </>
  );
}

function ResetMemberPasswordDialog({
  userId,
  memberName,
  email,
  open,
  onOpenChange,
}: Props & { open: boolean; onOpenChange: (open: boolean) => void }) {
  const [mode, setMode] = useState<"auto" | "manual">("auto");
  const [manualPassword, setManualPassword] = useState("");
  const [saving, setSaving] = useState(false);
  const [issuedPassword, setIssuedPassword] = useState<string | null>(null);

  const isPlaceholder = isPlaceholderEmail(email);
  const manualValid = isStrongPassword(manualPassword);

  const close = () => {
    onOpenChange(false);
    // Clear the secret as soon as the dialog closes; it is never shown twice.
    setIssuedPassword(null);
    setManualPassword("");
    setMode("auto");
  };

  const copy = async (text: string, what: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast({ title: `${what} copied` });
    } catch {
      toast({ title: "Couldn't copy", description: "Select the text and copy it by hand.", variant: "destructive" });
    }
  };

  const submit = async () => {
    if (mode === "manual" && !manualValid) return;
    setSaving(true);
    try {
      const result = await invokeEdgeFunction<{ new_password?: string }>(
        "reset-member-password",
        {
          body: {
            target_user_id: userId,
            ...(mode === "manual" ? { new_password: manualPassword } : {}),
          },
        },
      );
      if (!result.success) throw failureOf(result);

      const generated = result.data?.new_password;
      if (generated) {
        setIssuedPassword(generated);
        toast({ title: "Password reset — copy it before closing" });
      } else {
        toast({ title: `Password updated for ${memberName}` });
        close();
      }
    } catch (err) {
      showFailureToast({ title: `Couldn't reset ${memberName}'s password`, error: err });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) close(); else onOpenChange(true); }}>
      <DialogContent className="max-w-md w-full flex flex-col rounded-3xl sm:rounded-3xl p-0 gap-0 max-h-[90vh] overflow-hidden">
        <DialogHeader className="px-6 pt-6 pb-4 shrink-0">
          <DialogTitle className="text-2xl font-black tracking-wider">
            <span className="text-muted-foreground/50">RESET</span>{" "}
            <span className="text-foreground">PASSWORD</span>
          </DialogTitle>
          <p className="text-xs text-muted-foreground">
            Issue a new password for <span data-help-private>{memberName}</span> and hand it over. They can change it in Profile.
          </p>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-4">
          <div className="rounded-xl bg-card border border-border p-3">
            <p className="text-[11px] text-muted-foreground">Signs in with</p>
            <p data-help-private className="text-sm font-mono text-foreground break-all">{email || "—"}</p>
            {isPlaceholder && (
              <p className="mt-1 text-[11px] text-amber-500">
                This is a placeholder address — no email can reach it, so “Forgot password?” will
                never work. Give the member this exact address together with the password.
              </p>
            )}
          </div>

          {issuedPassword ? (
            <div data-help="member-detail-reset-issued" className="rounded-xl border border-accent/30 bg-accent/5 p-4 space-y-2">
              <p className="text-xs font-semibold text-accent">New password — shown once</p>
              <div className="flex items-center gap-2 rounded-lg bg-background px-3 py-2 border border-border">
                <code className="flex-1 text-sm font-mono text-foreground break-all">{issuedPassword}</code>
                <button
                  type="button"
                  onClick={() => void copy(issuedPassword, "Password")}
                  className="rounded-lg p-1 text-muted-foreground hover:bg-accent/10 hover:text-accent transition-colors shrink-0"
                  aria-label="Copy password"
                >
                  <Copy className="w-4 h-4" />
                </button>
              </div>
              <p className="text-[11px] text-muted-foreground">
                It is not stored anywhere. Copy it before closing this dialog.
              </p>
            </div>
          ) : (
            <>
              <button
                type="button"
                data-help="member-detail-reset-auto"
                onClick={() => setMode("auto")}
                className={cn(
                  "w-full rounded-xl border p-3 text-left transition-colors",
                  mode === "auto" ? "border-accent bg-accent/5" : "border-border bg-card hover:border-accent/50",
                )}
              >
                <p className="text-sm font-semibold text-foreground">Generate automatically</p>
                <p className="text-xs text-muted-foreground mt-0.5">
                  The server creates a strong temporary password and shows it once.
                </p>
              </button>

              <button
                type="button"
                data-help="member-detail-reset-manual"
                onClick={() => setMode("manual")}
                className={cn(
                  "w-full rounded-xl border p-3 text-left transition-colors",
                  mode === "manual" ? "border-accent bg-accent/5" : "border-border bg-card hover:border-accent/50",
                )}
              >
                <p className="text-sm font-semibold text-foreground">Set it manually</p>
                <p className="text-xs text-muted-foreground mt-0.5">Type the password yourself.</p>
              </button>

              {mode === "manual" && (
                <div className="space-y-1.5">
                  <Label className={FORM_LABEL_CLS}>
                    New Password
                  </Label>
                  <Input
                    type="text"
                    value={manualPassword}
                    onChange={(e) => setManualPassword(e.target.value)}
                    placeholder="Type the new password"
                    className={FORM_INPUT_CLS}
                  />
                  <PasswordRequirements password={manualPassword} />
                </div>
              )}
            </>
          )}
        </div>

        <div className="px-6 py-4 border-t border-border/60 shrink-0 flex flex-row items-center justify-end gap-2">
          <button
            type="button"
            onClick={close}
            disabled={saving}
            className="rounded-xl bg-card border border-border px-4 py-2 text-sm font-semibold text-foreground hover:border-accent/50 transition-colors disabled:opacity-50 disabled:pointer-events-none"
          >
            {issuedPassword ? "Done" : "Cancel"}
          </button>
          {!issuedPassword && (
            <button
              type="button"
              data-help="member-detail-reset-submit"
              onClick={() => void submit()}
              disabled={saving || (mode === "manual" && !manualValid)}
              className="rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-background hover:bg-accent/90 transition-colors flex items-center gap-2 disabled:opacity-50 disabled:pointer-events-none"
            >
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <KeyRound className="w-4 h-4" />}
              Reset Password
            </button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
