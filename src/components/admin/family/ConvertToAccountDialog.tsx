import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Search, UserCheck } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { showFailureToast } from "@/components/shared/failureToast";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { FORM_INPUT_CLS } from "@/lib/formStyles";
import { invalidateFamilyViews } from "@/services/members/familyViews";

const inputCls = `${FORM_INPUT_CLS} pl-9`;

// Age transition: link a now-16+ child to the account they created when they
// signed up. Admin searches for the teen's new account and confirms the link.
export default function ConvertToAccountDialog({
  open,
  onOpenChange,
  memberId,
  memberName,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  memberId: string | null;
  memberName: string;
}) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<{ id: string; label: string } | null>(null);

  const { data: results = [] } = useQuery({
    queryKey: ["admin", "account-search", query],
    enabled: open && query.trim().length >= 2,
    queryFn: async () => {
      const q = query.trim();
      const { data } = await supabase
        .from("users")
        .select("id, full_name, email")
        .or(`full_name.ilike.%${q}%,email.ilike.%${q}%`)
        .limit(8);
      return (data || []) as { id: string; full_name: string | null; email: string | null }[];
    },
  });

  const mutation = useMutation({
    mutationFn: async () => {
      if (!memberId || !selected) throw new Error("Pick the teen's account.");
      const { error } = await supabase.rpc("admin_convert_child_to_account", {
        p_member_id: memberId,
        p_account_id: selected.id,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast({ title: "Converted to independent account", description: `${memberName} now manages their own account.` });
      invalidateFamilyViews(qc);
      setQuery(""); setSelected(null);
      onOpenChange(false);
    },
    onError: (e: unknown) => {
      showFailureToast({ title: "Couldn't convert to an own account", error: e });
    },
  });

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) { setQuery(""); setSelected(null); } onOpenChange(v); }}>
      <DialogContent data-help="family-convert-dialog" className="max-w-md w-full flex flex-col rounded-3xl sm:rounded-3xl p-0 gap-0 max-h-[90vh] overflow-hidden">
        <DialogHeader className="px-6 pt-6 pb-4 shrink-0">
          <DialogTitle className="text-2xl font-black tracking-wider">
            <span className="text-muted-foreground/50">CONVERT</span> <span className="text-foreground">TO ACCOUNT</span>
          </DialogTitle>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-4">
          <p className="text-sm text-muted-foreground">
            Link <span data-help-private className="font-semibold text-foreground">{memberName}</span> to the account they created when
            signing up. Their training history is preserved and guardianship ends.
          </p>

          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input data-help="family-convert-search" className={inputCls} placeholder="Search by name or email…" value={query} onChange={(e) => { setQuery(e.target.value); setSelected(null); }} />
          </div>

          {query.trim().length >= 2 && (
            <div data-help="family-convert-results" data-help-private className="space-y-1">
              {results.length === 0 ? (
                <p className="text-sm text-muted-foreground px-1 py-2">No accounts found.</p>
              ) : results.map((u) => {
                const label = `${u.full_name || "Unnamed"} · ${u.email || ""}`;
                const isSel = selected?.id === u.id;
                return (
                  <button
                    key={u.id}
                    type="button"
                    onClick={() => setSelected({ id: u.id, label })}
                    className={cn("w-full text-left rounded-xl px-3 py-2 text-sm transition-colors flex items-center gap-2", isSel ? "bg-accent/15 border border-accent/40" : "bg-card border border-border hover:border-accent/50")}
                  >
                    {isSel && <UserCheck className="w-4 h-4 text-accent shrink-0" />}
                    <span className="truncate">{label}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <DialogFooter className="px-6 py-4 border-t border-border/60 shrink-0 flex flex-row items-center justify-end gap-2">
          <button type="button" onClick={() => onOpenChange(false)} className="rounded-xl bg-card border border-border px-4 py-2 text-sm font-semibold text-foreground hover:border-accent/50 transition-colors">Cancel</button>
          <button type="button" onClick={() => mutation.mutate()} disabled={!selected || mutation.isPending} data-help="family-convert-confirm"
            className="rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-background hover:bg-accent/90 transition-colors disabled:opacity-50 disabled:pointer-events-none">
            {mutation.isPending ? "Linking…" : "Link account"}
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
