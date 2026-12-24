import { StatusChip } from "@/components/shared/StatusChip";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { RecordLink } from "@/components/admin/RecordLink";
import { Plus, Eye, RotateCcw, Check, X } from "lucide-react";
import { useAuthContext } from "@/contexts/AuthContext";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  DialogFooter,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import AccessPermissionChecklist from "@/components/admin/access/AccessPermissionChecklist";
import { PasswordRequirements } from "@/components/shared/PasswordRequirements";
import { invokeEdgeFunction } from "@/lib/edgeFunctions";
import { useToast } from "@/hooks/use-toast";
import { failureOf } from "@/lib/failureMessage";
import { showFailureToast } from "@/components/shared/failureToast";
import { AdminLoadFailed, AdminSlowLine } from "@/components/admin/AdminLoadState";
import { loadFailed } from "@/lib/recoveryHelp";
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

export default function AccessManagement() {
  const { user } = useAuthContext();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [creatingPassword, setCreatingPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showPasswordResult, setShowPasswordResult] = useState("");
  const [showPasswordResultVisible, setShowPasswordResultVisible] = useState(false);

  const [formData, setFormData] = useState({
    full_name: "",
    email: "",
    password: "",
    is_active: true,
    permissions: [] as string[],
  });

  const accountsQuery = useQuery({
    queryKey: ["admin", "managed-accounts"],
    queryFn: async () => {
      const result = await invokeEdgeFunction<{ accounts: ManagedAdmin[] }>(
        "list-managed-admins",
        { method: "GET" },
        "Failed to fetch",
      );
      if (!result.success) throw new Error(result.error);
      return result.data?.accounts ?? [];
    },
    staleTime: 60000,
  });
  // `isPending`: offline a first load is paused, not fetching, and must still read as loading.
  const { data: accounts = [], isPending: isLoading } = accountsQuery;
  const accountsFailed = loadFailed(accountsQuery);

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!formData.full_name.trim() || !formData.email.trim() || !formData.password.trim()) {
      toast({ title: "Error", description: "All fields are required", variant: "destructive" });
      return;
    }

    if (!strongPasswordSchema.safeParse(formData.password).success) {
      toast({ title: "Error", description: PASSWORD_REQUIREMENT_MESSAGE, variant: "destructive" });
      return;
    }

    if (formData.permissions.length === 0) {
      toast({ title: "Error", description: "Select at least one page", variant: "destructive" });
      return;
    }

    try {
      const result = await invokeEdgeFunction<{ label: string }>(
        "create-managed-admin",
        {
          body: {
            full_name: formData.full_name,
            email: formData.email,
            password: formData.password,
            is_active: formData.is_active,
            permissions: formData.permissions,
          },
        },
      );
      if (!result.success) throw failureOf(result);

      const { label } = result.data;

      setShowPasswordResult(formData.password);
      setShowPasswordResultVisible(true);

      setFormData({
        full_name: "",
        email: "",
        password: "",
        is_active: true,
        permissions: [],
      });

      await queryClient.invalidateQueries({ queryKey: ["admin", "managed-accounts"] });

      toast({
        title: "Success",
        description: `${label} account created`,
      });
    } catch (error) {
      showFailureToast({ title: "Couldn't create the account", error, next: "The form still has what you typed. Try again in a moment; if it keeps happening, tap Copy details and send them to the developer." });
    }
  };

  const handleToggleActive = async (accountId: string, currentActive: boolean, sequenceNumber: number) => {
    try {
      const result = await invokeEdgeFunction(
        "update-managed-admin",
        { method: "PUT", body: { target_user_id: accountId, is_active: !currentActive } },
      );
      if (!result.success) throw failureOf(result);

      await queryClient.invalidateQueries({ queryKey: ["admin", "managed-accounts"] });
      const action = !currentActive ? "activated" : "deactivated";
      toast({ title: "Success", description: `Admin -${sequenceNumber} ${action}` });
    } catch (error) {
      showFailureToast({ title: "Couldn't change the account", error });
    }
  };

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title="ACCESS MANAGEMENT"
        subtitle="Manage sub-admin accounts and the pages each one may open"
        actions={
          <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
            <DialogTrigger asChild>
              <button
                type="button"
                data-help="access-create"
                className="rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-background hover:bg-accent/90 transition-colors flex items-center gap-2"
              >
                <span className="text-xl leading-none">+</span>Create New Admin
              </button>
            </DialogTrigger>

            <DialogContent className="max-w-5xl w-full flex flex-col rounded-3xl sm:rounded-3xl p-0 gap-0 max-h-[90vh] overflow-hidden">
              <DialogHeader className="px-6 pt-6 pb-4 shrink-0">
                <DialogTitle className="text-2xl font-black tracking-wider">
                  <span className="text-muted-foreground/50">CREATE</span>{" "}
                  <span className="text-foreground">ADMIN ACCOUNT</span>
                </DialogTitle>
                <DialogDescription>
                  Create a sub-admin account with access to selected pages only
                </DialogDescription>
              </DialogHeader>

              <form
                onSubmit={handleCreateSubmit}
                className="flex-1 overflow-y-auto px-6 py-5 space-y-6
                  [&::-webkit-scrollbar]:w-1.5
                  [&::-webkit-scrollbar-track]:bg-transparent
                  [&::-webkit-scrollbar-thumb]:bg-sage/40
                  [&::-webkit-scrollbar-thumb]:rounded-full
                  [&::-webkit-scrollbar-thumb]:hover:bg-sage/70"
                style={{ scrollbarWidth: "thin", scrollbarColor: "hsl(var(--sage) / 0.4) transparent" }}>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div data-help="access-name" className="space-y-1.5">
                    <Label className={FORM_LABEL_CLS}>
                      Full Name
                    </Label>
                    <Input
                      value={formData.full_name}
                      onChange={(e) => setFormData({ ...formData, full_name: e.target.value })}
                      placeholder="Full name"
                      className={FORM_INPUT_CLS}
                    />
                  </div>

                  <div data-help="access-email" className="space-y-1.5">
                    <Label className={FORM_LABEL_CLS}>
                      Email
                    </Label>
                    <Input
                      type="email"
                      value={formData.email}
                      onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                      placeholder="email@example.com"
                      className={FORM_INPUT_CLS}
                    />
                  </div>

                  <div data-help="access-password" className="space-y-1.5">
                    <Label className={FORM_LABEL_CLS}>
                      Password Default
                    </Label>
                    <div className="relative">
                      <Input
                        type={showPassword ? "text" : "password"}
                        value={formData.password}
                        onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                        placeholder="8+ chars, upper, lower, number, symbol"
                        className={cn(FORM_INPUT_CLS, "pr-10")}
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword(!showPassword)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground hover:text-foreground transition-colors"
                      >
                        {showPassword ? "Hide" : "Show"}
                      </button>
                    </div>
                    <PasswordRequirements password={formData.password} />
                  </div>

                  <div data-help="access-status" className="flex items-center justify-between rounded-xl bg-card border border-border px-4 py-3 h-[42px]">
                    <div>
                      <p className="text-sm font-semibold">Status</p>
                      <p className="text-xs text-muted-foreground">Active / Inactive</p>
                    </div>
                    <Switch
                      checked={formData.is_active}
                      onCheckedChange={(checked) => setFormData({ ...formData, is_active: checked })}
                    />
                  </div>
                </div>

                <div data-help="access-permissions" className="space-y-1.5 col-span-2">
                  <Label className={FORM_LABEL_CLS}>
                    Izin Akses
                  </Label>
                  <AccessPermissionChecklist
                    selected={formData.permissions}
                    onChange={(perms) => setFormData({ ...formData, permissions: perms })}
                  />
                </div>

                {showPasswordResultVisible && (
                  <div data-help="access-password-result" className="rounded-xl bg-accent/10 border border-accent/20 p-4 space-y-2">
                    <p className="text-xs font-semibold text-accent">✓ Account Created</p>
                    <div className="flex items-center gap-2 bg-background rounded-lg px-3 py-2">
                      <code data-help-private className="flex-1 text-sm font-mono text-foreground">
                        {showPasswordResult}
                      </code>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard.writeText(showPasswordResult);
                          toast({ title: "Copied to clipboard" });
                        }}
                        className="text-xs font-semibold text-accent hover:underline"
                      >
                        Copy
                      </button>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Password ini hanya ditampilkan satu kali. Bagikan ke Admin baru dengan aman.
                    </p>
                  </div>
                )}

              <DialogFooter className="px-6 py-4 border-t border-border/60 shrink-0 flex flex-row items-center justify-end gap-2">
                {!showPasswordResultVisible ? (
                  <>
                    <button
                      type="button"
                      onClick={() => setDialogOpen(false)}
                      className="rounded-xl bg-card border border-border px-4 py-2 text-sm font-semibold text-foreground hover:border-accent/50 transition-colors"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      data-help="access-create-submit"
                      disabled={!formData.full_name || !formData.email || !strongPasswordSchema.safeParse(formData.password).success || formData.permissions.length === 0}
                      className="rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-background hover:bg-accent/90 transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
                    >
                      <Plus className="w-4 h-4" /> Create Account
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    data-help="access-done"
                    onClick={() => {
                      setShowPasswordResultVisible(false);
                      setDialogOpen(false);
                    }}
                    className="rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-background hover:bg-accent/90 transition-colors"
                  >
                    Done
                  </button>
                )}
              </DialogFooter>
              </form>
            </DialogContent>
          </Dialog>
        }
      />

      <div data-help="access-table" className="bg-muted/30 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[780px]">
            <thead className="bg-muted/50 sticky top-0 z-10">
              <tr className="border-b border-accent/20">
                <th className="text-left p-3 font-black text-xs">Name</th>
                <th className="text-left p-3 font-black text-xs">Email</th>
                <th className="text-left p-3 font-black text-xs">Status</th>
                <th className="text-left p-3 font-black text-xs">Access</th>
                <th className="text-left p-3 font-black text-xs">Last Login</th>
                <th className="text-right p-3 font-black text-xs">Actions</th>
              </tr>
            </thead>
            <tbody>
              {accountsFailed ? (
                <tr>
                  <td colSpan={6} className="p-4">
                    {/* A failed load is the recovery box, never "No managed admins yet". */}
                    <AdminLoadFailed title="Couldn't load the admin accounts" queries={[accountsQuery]} />
                  </td>
                </tr>
              ) : isLoading ? (
                <tr>
                  <td colSpan={6} className="p-4 text-center text-sm text-muted-foreground">
                    Loading...
                    <AdminSlowLine className="mt-2" />
                  </td>
                </tr>
              ) : accounts.length === 0 ? (
                <tr>
                  <td colSpan={6} className="p-4 text-center text-sm text-muted-foreground">
                    No managed admins yet
                  </td>
                </tr>
              ) : (
                accounts.map((account) => (
                  <tr key={account.id} data-help="access-row" className="border-b border-accent/10 hover:bg-muted/20">
                    <td className="p-3 text-sm">
                      <div data-help-private className="font-medium">
                        <RecordLink to={{ type: "staff", id: account.user_id }}>{account.full_name}</RecordLink>
                      </div>
                      <div className="text-xs text-muted-foreground">Admin -{account.sequence_number}</div>
                    </td>
                    <td data-help-private className="p-3 text-sm text-muted-foreground">{account.email}</td>
                    <td className="p-3 text-sm">
                      <StatusChip tone={account.is_active ? "success" : "neutral"} className="gap-1 px-2 py-1">
                        {account.is_active ? <Check className="w-3 h-3" /> : <X className="w-3 h-3" />}
                        {account.is_active ? "Active" : "Inactive"}
                      </StatusChip>
                    </td>
                    <td data-help="access-pages-count" className="p-3 text-sm text-muted-foreground">{account.permissions.length} pages</td>
                    <td className="p-3 text-sm text-muted-foreground">
                      {account.last_login_at
                        ? new Date(account.last_login_at).toLocaleDateString("id-ID")
                        : "-"}
                    </td>
                    <td className="p-3 text-right space-x-1">
                      <Link
                        data-help="access-view"
                        to={`/admin/access-management/${account.user_id}`}
                        className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-foreground hover:bg-accent/10 transition-colors"
                        title="Edit access"
                        aria-label="Edit access"
                      >
                        <Eye className="w-3.5 h-3.5" />
                      </Link>
                      <button
                        data-help="access-toggle"
                        onClick={() => handleToggleActive(account.user_id, account.is_active, account.sequence_number)}
                        className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold transition-colors ${
                          account.is_active
                            ? "text-destructive hover:bg-destructive/10"
                            : "text-green-600 hover:bg-green-500/10"
                        }`}
                        title={account.is_active ? "Disable" : "Enable"}
                      >
                        {account.is_active ? <X className="w-3.5 h-3.5" /> : <Check className="w-3.5 h-3.5" />}
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
