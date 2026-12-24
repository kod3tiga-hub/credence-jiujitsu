import { useCallback } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useCoachIdByAccount } from "@/hooks/useCoachIdLookup";
import { accountRecordTarget, type RecordTarget } from "@/lib/recordLinks";
import { fetchStaffAccountIds } from "@/lib/staffAccounts";

/**
 * The sub-admins' account ids: the staff with a page of their own (`/admin/access-management/:id`).
 * Only an admin can read the table, and only an admin can open those pages; anyone else gets an
 * empty set, so a staff name stays plain text for them either way.
 */
async function fetchManagedStaffIds(): Promise<Set<string>> {
  const { data, error } = await supabase.from("admin_managed_accounts").select("user_id");
  if (error) return new Set();
  return new Set((data ?? []).map((a) => a.user_id as string));
}

/**
 * Where a name that stands for an account goes (`accountRecordTarget`): a coach to
 * Coach Detail, a sub-admin to their staff page, a full admin nowhere, anyone else to Member
 * Detail. A failed read leaves the names as plain text - a link is a convenience here.
 */
export function useAccountRecordTarget(): (accountId: string | null | undefined) => RecordTarget | null {
  const coachIdOf = useCoachIdByAccount();
  const { data: staffIds } = useQuery({
    queryKey: ["admin", "staff-account-ids"],
    queryFn: fetchStaffAccountIds,
    staleTime: 5 * 60_000,
  });
  const { data: managedStaffIds } = useQuery({
    queryKey: ["admin", "managed-staff-account-ids"],
    queryFn: fetchManagedStaffIds,
    staleTime: 5 * 60_000,
  });
  return useCallback(
    (accountId) => accountRecordTarget(accountId, { coachIdOf, staffIds: staffIds ?? null, managedStaffIds: managedStaffIds ?? null }),
    [coachIdOf, staffIds, managedStaffIds],
  );
}
