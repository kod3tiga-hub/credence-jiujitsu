import { supabase } from "@/integrations/supabase/client";
import { fetchAllPages, fetchByIdChunks } from "@/lib/supabasePaging";
import { WAITING_PAYMENT_FILTER, paymentStatusKind } from "@/lib/paymentStatus";

/**
 * The payment ledger - every `payment_history` row, member uploads and staff-recorded payments
 * alike (Admin → Memberships → Payments → Payments tab, and the page's REVENUE figure).
 */

export const PAYMENT_LEDGER_KEY = ["admin", "payments-manager"] as const;

export interface LedgerPayment {
  id: string;
  user_id: string;
  membership_id: string | null;
  membership_plan_id: string | null;
  amount: number;
  payment_method: string | null;
  payment_proof_url: string | null;
  status: string | null;
  notes: string | null;
  /** Transfer date entered by the member (or admin) - a calendar date, not a timestamp. */
  paid_at: string | null;
  uploaded_by: string | null;
  uploaded_at: string | null;
  processed_by: string | null;
  processed_at: string | null;
  created_at: string | null;
  /** Name of the admin who verified, denied, or recorded the payment. */
  processed_by_name: string | null;
  user?: { full_name: string | null; email: string; phone?: string | null } | null;
  /** The chosen package: from `membership_plan_id`, or through the membership for older rows. */
  package_name: string | null;
  /** Why the admin denied this proof and the optional note. */
  rejection_reason: string | null;
  rejection_note?: string | null;
  /** The invoice this payment answers - every payment has one. */
  invoice: { id: string; invoice_number: string; status: string; plan_name_snapshot: string | null } | null;
}

export async function fetchPaymentLedger(): Promise<LedgerPayment[]> {
  // Every payment, page by page - the API returns at most `max_rows` rows per request, and
  // the ledger is all-time.
  const rows: any[] = await fetchAllPages((from, to) =>
    supabase
      .from("payment_history")
      .select(`*, user:users!payment_history_user_id_fkey(full_name, email, phone), ${PAYMENT_PACKAGE_EMBEDS}`)
      .order("created_at", { ascending: false })
      .order("id")
      .range(from, to),
  );

  const processorNames = await fetchProcessorNames(rows);
  return rows.map((p) => ({
    ...p,
    package_name: paymentPackageName(p),
    processed_by_name: p.processed_by ? processorNames.get(p.processed_by) ?? null : null,
  }));
}

/**
 * The embeds that name a payment's package and invoice - `payment_history` select fragments
 * read by {@link paymentPackageName}.
 */
export const PAYMENT_PACKAGE_EMBEDS =
  "plan:membership_plans!payment_history_membership_plan_id_fkey(name), membership:user_memberships!payment_history_membership_id_fkey(plan:membership_plans!user_memberships_plan_id_fkey(name)), invoice:payment_invoices!payment_history_invoice_id_fkey(id, invoice_number, status, plan_name_snapshot)";

/**
 * A member's submission carries its package in membership_plan_id before any membership exists
 * (a denied one never gets a membership); older admin-recorded rows only reach it through the
 * membership, and the invoice's snapshot covers a plan deleted since.
 */
export function paymentPackageName(p: {
  plan?: { name: string | null } | null;
  membership?: { plan?: { name: string | null } | null } | null;
  invoice?: { plan_name_snapshot: string | null } | null;
}): string | null {
  return p.plan?.name ?? p.membership?.plan?.name ?? p.invoice?.plan_name_snapshot ?? null;
}

/** processed_by has no foreign key to embed, so the acting admins are looked up separately. */
export async function fetchProcessorNames(rows: { processed_by?: string | null }[]): Promise<Map<string, string>> {
  const processorIds = [...new Set(rows.map((p) => p.processed_by).filter(Boolean))] as string[];
  const processorNames = new Map<string, string>();
  for (const u of await fetchByIdChunks(processorIds, (chunk) =>
    supabase.from("users").select("id, full_name, email").in("id", chunk).order("id"),
  )) {
    processorNames.set(u.id, u.full_name || u.email);
  }
  return processorNames;
}

/** Money from completed payments - what REVENUE shows. */
export const completedRevenue = (payments: LedgerPayment[]) =>
  payments.filter((p) => paymentStatusKind(p.status) === "completed").reduce((sum, p) => sum + Number(p.amount || 0), 0);

export const WAITING_PAYMENTS_COUNT_KEY = ["admin", "waiting-payments-count"] as const;

/**
 * How many payments wait for verification: the rows the Payments tab lists on its Waiting view
 * (`?status=waiting`, every date), counted on the server without loading the ledger. Ask's Quick
 * answer shows it. Like the page, it counts every account's
 * payment: a payment is the academy's money whoever paid it.
 */
export async function countWaitingPayments(): Promise<number> {
  const { count, error } = await supabase
    .from("payment_history")
    .select("id", { count: "exact", head: true })
    .or(WAITING_PAYMENT_FILTER);
  if (error) throw error;
  return count ?? 0;
}
