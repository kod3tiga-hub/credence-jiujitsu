import { supabase } from "@/integrations/supabase/client";
import { invoiceErrorMessage } from "@/lib/invoiceStatus";
import { isOffline, offlineMessage } from "@/lib/offline";

/**
 * Buying a Visit Pass yourself (migration 20261103090000). The signed-in person - never
 * anyone else - makes the Unpaid invoice for a public Visit Pass, for themselves or for a child they are
 * a verified guardian of; everything after that is the usual invoice flow (transfer, upload the proof,
 * the academy approves). Asking twice returns the invoice already open, so a double tap or a retry after
 * a lost answer lands on the same payment page.
 */

export type BuyPassResult = { success: true; invoiceId: string } | { success: false; error: string };

export async function buyVisitPass(input: { planId: string; beneficiaryMemberId?: string | null }): Promise<BuyPassResult> {
  // Offline means refuse, never queue.
  if (isOffline()) return { success: false, error: offlineMessage("purchase") };
  const { data, error } = await supabase.rpc("buy_visit_pass", {
    p_plan_id: input.planId,
    p_beneficiary_member_id: input.beneficiaryMemberId ?? undefined,
  });
  if (error || !data) {
    return { success: false, error: invoiceErrorMessage(error, "We couldn't create your invoice. Please try again.") };
  }
  return { success: true, invoiceId: data as string };
}
