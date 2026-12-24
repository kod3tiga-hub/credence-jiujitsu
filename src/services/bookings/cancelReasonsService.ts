import { supabase } from "@/integrations/supabase/client";
import { sanitizeText } from "@/lib/sanitize";
import { failureResult } from "@/lib/failureMessage";
import { isCancelKind, type CancelKind, type CancelReason, type CancelReasonContext } from "@/lib/cancelReasons";

/** A reason list's cache key (the reason pickers and Edit reasons). */
export const cancelReasonsQueryKey = (context: CancelReasonContext) => ["admin", "booking-cancel-reasons", context] as const;

/** The booking list's key (Bookings' Cancel dialog). */
export const CANCEL_REASONS_QUERY_KEY = cancelReasonsQueryKey("booking");

/**
 * Every reason of one list, hidden ones included (Edit reasons shows them), in list order. Admins read
 * every list; a moderator reads the one their grant covers (RLS: booking → Bookings, session / slot →
 * Schedule); anyone else gets none.
 */
export async function fetchCancelReasons(context: CancelReasonContext = "booking"): Promise<CancelReason[]> {
  const { data, error } = await supabase
    .from("booking_cancel_reasons")
    .select("id, label, kind, sort_order, is_hidden")
    .eq("context", context)
    .order("sort_order")
    .order("label");
  if (error) throw error;
  const rows = (data ?? []) as CancelReason[];
  return context === "booking" ? rows.filter((r) => isCancelKind(r.kind)) : rows.map((r) => ({ ...r, kind: null }));
}

/** A row of the Edit reasons form; `id` is absent for a reason added in this save. */
export interface CancelReasonDraft {
  id?: string;
  label: string;
  kind: CancelKind | null;
  is_hidden: boolean;
}

/**
 * Saves one whole list in its new order (admins only): one upsert, so the Activity Log keeps it
 * as one entry (Before / After of the list, `fn_activity_log_booking_cancel_reasons`). A reason is never
 * deleted, only hidden, so a row left out of `drafts` stays as it was.
 */
export async function saveCancelReasons(
  drafts: readonly CancelReasonDraft[],
  context: CancelReasonContext = "booking",
): Promise<{ success: true } | { success: false; error: string; cause?: unknown }> {
  const rows = drafts.map((d, i) => ({
    id: d.id ?? crypto.randomUUID(),
    context,
    label: sanitizeText(d.label.trim()),
    kind: context === "booking" ? d.kind : null,
    sort_order: i + 1,
    is_hidden: d.is_hidden,
  }));
  const { error } = await supabase.from("booking_cancel_reasons").upsert(rows, { onConflict: "id" });
  if (error) return failureResult(error, "Couldn't save the reasons.");
  return { success: true };
}
