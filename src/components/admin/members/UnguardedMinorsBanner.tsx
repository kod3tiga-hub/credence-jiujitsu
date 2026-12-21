import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { STATUS_TONE_NOTE_CLASS } from "@/lib/statusTone";
import { cn } from "@/lib/utils";
import { useRecordPathResolver } from "@/components/admin/RecordLink";

const CHIP_CLS = "rounded-xl bg-card border border-border px-2 py-1 text-xs text-foreground";

interface MinorAccount {
  id: string;
  full_name: string | null;
  age: number;
  has_guardian: boolean;
}

/**
 * Accounts with their own login that belong to someone under 18 and have no verified guardian -
 * mostly from before the age rule. Amber: the academy acts next. Hidden when there are none.
 */
export function UnguardedMinorsBanner() {
  const resolveRecord = useRecordPathResolver();
  const { data: minors = [] } = useQuery({
    queryKey: ["admin", "minor-accounts"],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("admin_minor_accounts");
      if (error) throw error;
      return ((data || []) as MinorAccount[]).filter((m) => !m.has_guardian);
    },
  });

  if (minors.length === 0) return null;

  return (
    <div data-help="members-minors-banner" className={cn(STATUS_TONE_NOTE_CLASS.warning, "p-4")}>
      <p className="text-sm font-semibold">
        {minors.length} under-18 account{minors.length > 1 ? "s" : ""} need a guardian
      </p>
      <p className="mt-1 text-muted-foreground">
        These accounts have their own login but belong to a minor. Confirm the guardian with the family, then sort out the account according to the academy's policy.
      </p>
      <div className="mt-2 flex flex-wrap gap-2">
        {minors.map((m) => {
          // A real link to the account's page; plain when the viewer cannot open it.
          const path = resolveRecord({ type: "member", id: m.id });
          const label = <><span data-help-private>{m.full_name || "Unnamed"}</span> · {m.age} yrs</>;
          return path ? (
            <Link key={m.id} to={path} className={cn(CHIP_CLS, "hover:border-accent/50 transition-colors")}>{label}</Link>
          ) : (
            <span key={m.id} className={CHIP_CLS}>{label}</span>
          );
        })}
      </div>
    </div>
  );
}
