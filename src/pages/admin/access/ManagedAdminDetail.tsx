import { StatusChip } from "@/components/shared/StatusChip";
import { useState, useEffect } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, KeyRound, Save, Check, X } from "lucide-react";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import AccessPermissionChecklist from "@/components/admin/access/AccessPermissionChecklist";
import { PasswordRequirements } from "@/components/shared/PasswordRequirements";
import { invokeEdgeFunction } from "@/lib/edgeFunctions";
import { useToast } from "@/hooks/use-toast";
import { showFailureToast } from "@/components/shared/failureToast";
import { AdminLoadFailed, AdminSlowLine } from "@/components/admin/AdminLoadState";
import { loadFailed } from "@/lib/recoveryHelp";
import { failureOf } from "@/lib/failureMessage";
import { FORM_INPUT_CLS, FORM_LABEL_CLS } from "@/lib/formStyles";
import { PASSWORD_REQUIREMENT_MESSAGE, strongPasswordSchema } from "@/lib/passwordPolicy";
import { cn } from "@/lib/utils";

interface ManagedAdmin {
  id: string;
  user_id: string;
  sequence_number: number;
  full_name: string;
  email: string;
  is_active: boolean;
  permissions: string[];
  last_login_at: string | null;
  created_at: string;
}

async function fetchManagedAdmins(): Promise<ManagedAdmin[]> {
  const result = await invokeEdgeFunction<{ accounts: ManagedAdmin[] }>(
    "list-managed-admins",
    { method: "GET" },
    "Failed to fetch",
  );
  if (!result.success) throw new Error(result.error);
  return result.data?.accounts ?? [];
}

async function callEdgeFunction<T = Record<string, unknown>>(
  name: string,
  method: "POST" | "PUT",
  body: Record<string, unknown>,
): Promise<T> {
  const result = await invokeEdgeFunction<T>(name, { method, body });
  if (!result.success) throw failureOf(result);
  return result.data;
}

export default function ManagedAdminDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const [editPermissions, setEditPermissions] = useState<string[]>([]);
  const [permissionsChanged, setPermissionsChanged] = useState(false);
  const [savingPermissions, setSavingPermissions] = useState(false);
  const [togglingActive, setTogglingActive] = useState(false);

  const [resetOpen, setResetOpen] = useState(false);
  const [resetMode, setResetMode] = useState<"auto" | "manual">("auto");
  const [manualPassword, setManualPassword] = useState("");
  const [showManualPassword, setShowManualPassword] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [generatedPassword, setGeneratedPassword] = useState("");

  // Use shared query key so list + detail stay in sync
  const accountQuery = useQuery({
    queryKey: ["admin", "managed-accounts"],
    queryFn: fetchManagedAdmins,
    select: (accounts) => accounts.find((a) => a.user_id === id),
    staleTime: 60000,
  });
  // `isPending`: offline a first load is paused, not fetching, and must still read as loading.
  const { data: account, isPending: isLoading, error } = accountQuery;

  useEffect(() => {
    if (account) {
      setEditPermissions(account.permissions);
      setPermissionsChanged(false);
    }
  }, [account?.user_id]);

  const handleToggleActive = async () => {
    if (!account) return;
    setTogglingActive(true);
    try {
      await callEdgeFunction("update-managed-admin", "PUT", {
        target_user_id: account.user_id,
        is_active: !account.is_active,
      });
      await queryClient.invalidateQueries({ queryKey: ["admin", "managed-accounts"] });
      toast({
        title: "Success",
        description: `Admin -${account.sequence_number} ${!account.is_active ? "diaktifkan" : "dinonaktifkan"}`,
      });
    } catch (e) {
      showFailureToast({ title: "Couldn't change the account", error: e });
    } finally {
      setTogglingActive(false);
    }
  };

  const handleSavePermissions = async () => {
    if (!account) return;
    if (editPermissions.length === 0) {
      toast({ title: "Error", description: "Select at least one page", variant: "destructive" });
      return;
    }
    setSavingPermissions(true);
    try {
      await callEdgeFunction("update-managed-admin", "PUT", {
        target_user_id: account.user_id,
        permissions: editPermissions,
      });
      await queryClient.invalidateQueries({ queryKey: ["admin", "managed-accounts"] });
      setPermissionsChanged(false);
      toast({ title: "Success", description: "Permissions berhasil disimpan" });
    } catch (e) {
      showFailureToast({ title: "Couldn't save the permissions", error: e });
    } finally {
      setSavingPermissions(false);
    }
  };

  const handleResetPassword = async () => {
    if (!account) return;
    if (resetMode === "manual" && !strongPasswordSchema.safeParse(manualPassword).success) {
      toast({ title: "Error", description: PASSWORD_REQUIREMENT_MESSAGE, variant: "destructive" });
      return;
    }
    setResetting(true);
    try {
      const body: Record<string, string> = { target_user_id: account.user_id };
      if (resetMode === "manual") body.new_password = manualPassword;

      const result = await callEdgeFunction<{ new_password?: string }>("reset-managed-admin-password", "POST", body);

      if (resetMode === "auto" && result.new_password) {
        setGeneratedPassword(result.new_password);
        // Don't close - show the password first
      } else {
        // Manual: close and show toast
        handleCloseReset();
        toast({ title: "Password reset" });
      }
    } catch (e) {
      showFailureToast({ title: "Couldn't reset the password", error: e });
    } finally {
      setResetting(false);
    }
  };

  const handleCloseReset = () => {
    setResetOpen(false);
    setResetMode("auto");
    setManualPassword("");
    setShowManualPassword(false);
    setGeneratedPassword("");
  };

  if (isLoading) {
    return (
      <div className="space-y-6">
        <AdminPageHeader title="ADMIN DETAIL" subtitle="Memuat data akun..." />
        <div className="h-32 rounded-xl bg-muted/30 animate-pulse" />
        <div className="h-64 rounded-xl bg-muted/30 animate-pulse" />
        <AdminSlowLine />
      </div>
    );
  }

  // A failed read is not "Account not found".
  if (loadFailed(accountQuery)) {
    return (
      <div className="space-y-6">
        <AdminPageHeader title="ADMIN DETAIL" subtitle="Account details" />
        <AdminLoadFailed title="Couldn't load this account" queries={[accountQuery]} />
      </div>
    );
  }

  if (error || !account) {
    return (
      <div className="space-y-6">
        <AdminPageHeader
          title="ADMIN DETAIL"
          subtitle="Account not found"
          actions={
            <button
              type="button"
              onClick={() => navigate("/admin/access-management")}
              className="rounded-xl bg-card border border-border px-4 py-2 text-sm font-semibold text-foreground hover:border-accent/50 transition-colors flex items-center gap-2"
            >
              <ArrowLeft className="w-4 h-4" /> Back
            </button>
          }
        />
        <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-8 text-center">
          <p className="text-sm text-muted-foreground">
            This account does not exist, or you don't have access to it.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title="ADMIN DETAIL"
        subtitle={`Kelola akun dan izin akses Admin -${account.sequence_number}`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-help="access-detail-reset"
              onClick={() => setResetOpen(true)}
              className="rounded-xl bg-card border border-border px-4 py-2 text-sm font-semibold text-foreground hover:border-accent/50 transition-colors flex items-center gap-2"
            >
              <KeyRound className="w-4 h-4" /> Reset Password
            </button>

            <button
              type="button"
              data-help="access-detail-toggle"
              onClick={handleToggleActive}
              disabled={togglingActive}
              className={`rounded-xl px-4 py-2 text-sm font-semibold transition-colors flex items-center gap-2 disabled:opacity-50 disabled:pointer-events-none ${
                account.is_active
                  ? "bg-card border border-destructive/50 text-destructive hover:bg-destructive hover:text-destructive-foreground hover:border-destructive"
                  : "bg-card border border-border text-foreground hover:border-accent/50"
              }`}
            >
              {account.is_active ? (
                <><X className="w-4 h-4" /> Deactivate</>
              ) : (
                <><Check className="w-4 h-4" /> Activate</>
              )}
            </button>

            <button
              type="button"
              data-help="access-detail-back"
              onClick={() => navigate("/admin/access-management")}
              className="rounded-xl bg-card border border-border p-2 hover:border-accent/50 transition-colors"
              aria-label="Back"
            >
              <ArrowLeft className="w-4 h-4 text-foreground" />
            </button>
          </div>
        }
      />

      <div data-help="access-detail-info" className="rounded-xl bg-card border border-border p-4 sm:p-6 space-y-4">
        <p className={FORM_LABEL_CLS}>
          Account Information
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1">
            <p className="text-xs text-muted-foreground">Full Name</p>
            <p data-help-private className="text-sm font-semibold text-foreground">{account.full_name}</p>
          </div>
          <div className="space-y-1">
            <p className="text-xs text-muted-foreground">Email</p>
            <p data-help-private className="text-sm font-semibold text-foreground">{account.email}</p>
          </div>
          <div className="space-y-1">
            <p className="text-xs text-muted-foreground">Label</p>
            <span className="inline-flex items-center rounded-full bg-accent/10 px-3 py-1 text-xs font-semibold text-accent">
              Admin -{account.sequence_number}
            </span>
          </div>
          <div className="space-y-1">
            <p className="text-xs text-muted-foreground">Status</p>
            <StatusChip tone={account.is_active ? "success" : "neutral"} className="gap-1 px-3 py-1">
              {account.is_active ? (
                <><Check className="w-3 h-3" /> Active</>
              ) : (
                <><X className="w-3 h-3" /> Inactive</>
              )}
            </StatusChip>
          </div>
          <div className="space-y-1">
            <p className="text-xs text-muted-foreground">Dibuat</p>
            <p className="text-sm text-foreground">
              {new Date(account.created_at).toLocaleDateString("id-ID", {
                day: "numeric",
                month: "long",
                year: "numeric",
              })}
            </p>
          </div>
          <div className="space-y-1">
            <p className="text-xs text-muted-foreground">Login Terakhir</p>
            <p className="text-sm text-foreground">
              {account.last_login_at
                ? new Date(account.last_login_at).toLocaleDateString("id-ID", {
                    day: "numeric",
                    month: "long",
                    year: "numeric",
                    hour: "2-digit",
                    minute: "2-digit",
                  })
                : "Never signed in"}
            </p>
          </div>
        </div>
      </div>

      <div data-help="access-detail-permissions" className="rounded-xl bg-card border border-border p-4 sm:p-6 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <p className={FORM_LABEL_CLS}>
              Izin Akses
            </p>
            <p className="text-xs text-muted-foreground mt-0.5">
              {editPermissions.length} pages selected
            </p>
          </div>
          {permissionsChanged && (
            <button
              type="button"
              data-help="access-detail-save"
              onClick={handleSavePermissions}
              disabled={savingPermissions || editPermissions.length === 0}
              className="rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-background hover:bg-accent/90 transition-colors flex items-center gap-2 disabled:opacity-50 disabled:pointer-events-none"
            >
              <Save className="w-4 h-4" />
              {savingPermissions ? "Saving..." : "Save Changes"}
            </button>
          )}
        </div>

        <AccessPermissionChecklist
          selected={editPermissions}
          onChange={(perms) => {
            setEditPermissions(perms);
            setPermissionsChanged(true);
          }}
        />

        {permissionsChanged && (
          <div className="flex items-center justify-end gap-2 pt-2 border-t border-border/60">
            <button
              type="button"
              data-help="access-detail-cancel"
              onClick={() => {
                setEditPermissions(account.permissions);
                setPermissionsChanged(false);
              }}
              className="rounded-xl bg-card border border-border px-4 py-2 text-sm font-semibold text-foreground hover:border-accent/50 transition-colors"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSavePermissions}
              disabled={savingPermissions || editPermissions.length === 0}
              className="rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-background hover:bg-accent/90 transition-colors flex items-center gap-2 disabled:opacity-50 disabled:pointer-events-none"
            >
              <Save className="w-4 h-4" />
              {savingPermissions ? "Saving..." : "Save Changes"}
            </button>
          </div>
        )}
      </div>

      <Dialog open={resetOpen} onOpenChange={(open) => { if (!open) handleCloseReset(); }}>
        <DialogContent className="max-w-md w-full flex flex-col rounded-3xl sm:rounded-3xl p-0 gap-0">
          <DialogHeader className="px-6 pt-6 pb-4 shrink-0">
            <DialogTitle className="text-xl font-black tracking-wider">
              <span className="text-muted-foreground/50">RESET</span>{" "}
              <span className="text-foreground">PASSWORD</span>
            </DialogTitle>
            <p data-help-private className="text-xs text-muted-foreground mt-1">
              Admin -{account.sequence_number} · {account.full_name}
            </p>
          </DialogHeader>

          <div className="px-6 py-5 space-y-5">
            {generatedPassword ? (
              /*  Show generated password (one-time view)  */
              <div className="space-y-4">
                <div data-help="access-detail-reset-result" className="rounded-xl bg-accent/10 border border-accent/20 p-4 space-y-3">
                  <p className="text-xs font-semibold text-accent">✓ Password Reset</p>
                  <div className="flex items-center gap-2 bg-background rounded-lg px-3 py-2 border border-border">
                    <code data-help-private className="flex-1 text-sm font-mono text-foreground tracking-wider">
                      {generatedPassword}
                    </code>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard.writeText(generatedPassword);
                        toast({ title: "Copied!" });
                      }}
                      className="text-xs font-semibold text-accent hover:underline shrink-0"
                    >
                      Copy
                    </button>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Password ini hanya ditampilkan satu kali. Bagikan ke Admin dengan aman, lalu tutup dialog ini.
                  </p>
                </div>
              </div>
            ) : (
              /*  Mode selection  */
              <div className="space-y-4">
                <label data-help="access-detail-reset-auto" className={`flex items-start gap-3 rounded-xl p-4 border cursor-pointer transition-colors ${
                  resetMode === "auto" ? "border-accent bg-accent/5" : "border-border hover:border-accent/40"
                }`}>
                  <input
                    type="radio"
                    name="resetMode"
                    value="auto"
                    checked={resetMode === "auto"}
                    onChange={() => setResetMode("auto")}
                    className="mt-0.5 accent-accent"
                  />
                  <div>
                    <p className="text-sm font-semibold text-foreground">Generate automatically</p>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      The server generates a secure random 16-character password. It is shown only once.
                    </p>
                  </div>
                </label>

                <label data-help="access-detail-reset-manual" className={`flex items-start gap-3 rounded-xl p-4 border cursor-pointer transition-colors ${
                  resetMode === "manual" ? "border-accent bg-accent/5" : "border-border hover:border-accent/40"
                }`}>
                  <input
                    type="radio"
                    name="resetMode"
                    value="manual"
                    checked={resetMode === "manual"}
                    onChange={() => setResetMode("manual")}
                    className="mt-0.5 accent-accent"
                  />
                  <div className="flex-1 space-y-2">
                    <p className="text-sm font-semibold text-foreground">Set it manually</p>
                    <p className="text-xs text-muted-foreground">
                      Type the new password yourself (8+ chars, upper, lower, number, symbol).
                    </p>
                    {resetMode === "manual" && (
                      <div className="mt-2 space-y-1.5">
                        <div className="relative">
                          <Input
                            type={showManualPassword ? "text" : "password"}
                            value={manualPassword}
                            onChange={(e) => setManualPassword(e.target.value)}
                            placeholder="Password baru..."
                            className={cn(FORM_INPUT_CLS, "pr-14")}
                            onClick={(e) => e.stopPropagation()}
                          />
                          <button
                            type="button"
                            onClick={(e) => { e.stopPropagation(); setShowManualPassword(!showManualPassword); }}
                            className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground hover:text-foreground transition-colors"
                          >
                            {showManualPassword ? "Hide" : "Show"}
                          </button>
                        </div>
                        <PasswordRequirements password={manualPassword} />
                      </div>
                    )}
                  </div>
                </label>
              </div>
            )}
          </div>

          <DialogFooter className="px-6 py-4 border-t border-border/60 shrink-0 flex flex-row items-center justify-end gap-2">
            {generatedPassword ? (
              <button
                type="button"
                data-help="access-detail-reset-done"
                onClick={handleCloseReset}
                className="rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-background hover:bg-accent/90 transition-colors"
              >
                Selesai
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={handleCloseReset}
                  className="rounded-xl bg-card border border-border px-4 py-2 text-sm font-semibold text-foreground hover:border-accent/50 transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  data-help="access-detail-reset-confirm"
                  onClick={handleResetPassword}
                  disabled={resetting || (resetMode === "manual" && !strongPasswordSchema.safeParse(manualPassword).success)}
                  className="rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-background hover:bg-accent/90 transition-colors flex items-center gap-2 disabled:opacity-50 disabled:pointer-events-none"
                >
                  <KeyRound className="w-4 h-4" />
                  {resetting ? "Memproses..." : "Reset Password"}
                </button>
              </>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
