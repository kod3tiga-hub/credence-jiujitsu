import { supabase } from "@/integrations/supabase/client";
import { ymdInJakarta } from "@/lib/format";
import { fetchAllPages, fetchByIdChunks } from "@/lib/supabasePaging";

export type PaymentUser = {
  full_name: string | null;
  email: string | null;
  phone: string | null;
};

export type MembershipPlanLite = {
  id: string;
  slug: string | null;
  name: string;
  plan_type: string | null;
  target_audience: string | null;
  duration_months: number | null;
};

/** Where the money came from: a membership payment, or a paid merch order. */
export type PaymentSource = "membership" | "merch";

export type PaymentLedger = {
  id: string;
  /** Missing = a membership payment (`payment_history`). */
  source?: PaymentSource;
  /** A merch order's number (ORD-2026-0001); null for a membership payment. */
  order_number?: string | null;
  user_id: string | null;
  /** Who the payment is for - a child when a guardian paid a child's invoice. */
  beneficiary_member_id?: string | null;
  /** The beneficiary's kind: `child` when a guardian paid for a child; null where the viewer may not read members. */
  beneficiary?: { member_type: string | null } | null;
  amount: number;
  status: string | null;
  paid_at: string | null;
  created_at: string;
  membership_id: string | null;
  payment_method: string | null;
  notes: string | null;
  payment_proof_url: string | null;
  user: PaymentUser | null;
  plan_id?: string | null;
  plan?: MembershipPlanLite | null;
};

type MembershipPlanLink = {
  id: string;
  plan_id: string | null;
};

type PaymentProofEditRef = {
  payment_id: string;
};

export type LedgerSortBy = "date" | "amount";

export type LedgerFilters = {
  search: string;
  method: string;
  sortBy: LedgerSortBy;
};

export const EMPTY_PAYMENTS: PaymentLedger[] = [];
export const EMPTY_PLANS: MembershipPlanLite[] = [];
export const EMPTY_PROOF_EDITED_IDS = new Set<string>();

/** The payment's calendar day in Asia/Jakarta - a 03:00 WIB payment belongs to that day, not the UTC one before. */
export const getPaymentDateValue = (payment: PaymentLedger) =>
  ymdInJakarta(payment.paid_at || payment.created_at) || null;

// Merch orders

/** A shop order's `paid_method` as a ledger payment method (one method list for both sources). */
export const SHOP_PAID_METHOD_TO_LEDGER: Record<string, string> = {
  transfer: "bank_transfer",
  cash: "cash",
  qris: "qris",
};

export type ShopRevenueRow = {
  id: string;
  order_number: string;
  user_id: string | null;
  walk_in_name: string | null;
  paid_method: string | null;
  total_amount: number | string;
  paid_at: string;
  created_at: string;
  buyer: PaymentUser | null;
};

/**
 * A paid merch order as a ledger row (split by method). The money arrived at `paid_at` - the transfer was
 * verified, or the order was paid at the desk. A walk-in has no account, only a name.
 */
export function shopOrderToLedger(o: ShopRevenueRow): PaymentLedger {
  return {
    id: o.id,
    source: "merch",
    order_number: o.order_number,
    user_id: o.user_id,
    amount: Number(o.total_amount) || 0,
    status: "completed",
    paid_at: o.paid_at,
    created_at: o.created_at,
    membership_id: null,
    payment_method: o.paid_method ? SHOP_PAID_METHOD_TO_LEDGER[o.paid_method] ?? o.paid_method : null,
    notes: null,
    payment_proof_url: null,
    user: o.buyer ?? (o.walk_in_name ? { full_name: o.walk_in_name, email: null, phone: null } : null),
    plan_id: null,
    plan: null,
  };
}

/**
 * Merch money: every order that has been paid and not cancelled since (a refund after a cancel is
 * handled outside the app, so a cancelled order is not revenue). RLS shows the orders to an admin
 * and to a moderator whose grant covers Merch Orders; anyone else reads none.
 */
export async function fetchShopRevenue(): Promise<PaymentLedger[]> {
  const rows = await fetchAllPages((from, to) =>
    supabase
      .from("shop_orders")
      .select("id, order_number, user_id, walk_in_name, paid_method, total_amount, paid_at, created_at, buyer:users!shop_orders_user_id_fkey(full_name, email, phone)")
      .not("paid_at", "is", null)
      .neq("status", "cancelled")
      .order("id")
      .range(from, to),
  );
  return (rows as unknown as ShopRevenueRow[]).map(shopOrderToLedger);
}

/**
 * The payment ledger's query: its cache key and freshness, shared by the Payment Ledger, the Revenue
 * and Overview tabs, and Ask's "revenue" Quick answer, so all read one cache.
 */
export const REVENUE_DATA_QUERY = { queryKey: ["admin", "revenue-data"], staleTime: 60_000 } as const;

export async function fetchPaymentLedger(): Promise<{
  payments: PaymentLedger[];
  plans: MembershipPlanLite[];
  proofEditedIds: Set<string>;
}> {
  // Every payment, page by page - the API stops at `max_rows` per request, and
  // the ledger is all-time. Any read that fails rejects the whole ledger, so the reports show the
  // recovery box instead of a period with less (or no) money in it.
  const [paymentRows, planRes, merchPayments] = await Promise.all([
    fetchAllPages((from, to) =>
      supabase
        .from("payment_history")
        .select("id, user_id, beneficiary_member_id, amount, status, paid_at, created_at, membership_id, payment_method, notes, payment_proof_url, user:users!payment_history_user_id_fkey(full_name, email, phone), beneficiary:members!payment_history_beneficiary_member_id_fkey(member_type)")
        // "completed" and "verified" both mean Completed per paymentStatusMeta() - count both.
        .in("status", ["completed", "verified"])
        .order("id")
        .range(from, to),
    ),
    supabase.from("membership_plans").select("id, slug, name, plan_type, target_audience, duration_months"),
    // Merch money joins the ledger as its own source.
    fetchShopRevenue(),
  ]);
  if (planRes.error) throw planRes.error;

  const paymentData = paymentRows as unknown as PaymentLedger[];
  const planData = (planRes.data || []) as MembershipPlanLite[];
  const planById: Record<string, MembershipPlanLite> = {};
  planData.forEach((plan) => { planById[plan.id] = plan; });

  let enrichedPayments = paymentData;
  let proofEditedIds = new Set<string>();

  if (paymentData.length > 0) {
    const memIds = paymentData
      .map((payment) => payment.membership_id)
      .filter((membershipId): membershipId is string => Boolean(membershipId));

    // In batches: thousands of ids in one `.in()` make a URL the server refuses.
    const [memberships, proofEdits] = await Promise.all([
      fetchByIdChunks<MembershipPlanLink>(memIds, (chunk) =>
        supabase.from("user_memberships").select("id, plan_id").in("id", chunk).order("id"),
      ),
      fetchByIdChunks<PaymentProofEditRef>(paymentData.map((payment) => payment.id), (chunk) =>
        supabase.from("payment_proof_edits").select("payment_id").in("payment_id", chunk).order("id"),
      ),
    ]);

    const planMap: Record<string, string> = {};
    memberships.forEach((membership) => {
      if (membership.plan_id) planMap[membership.id] = membership.plan_id;
    });

    enrichedPayments = paymentData.map((payment) => {
      const resolvedPlanId = payment.membership_id ? planMap[payment.membership_id] : null;
      return {
        ...payment,
        plan_id: resolvedPlanId,
        plan: resolvedPlanId ? planById[resolvedPlanId] || null : null,
      };
    });

    proofEditedIds = new Set(
      proofEdits
        .map((item) => item.payment_id)
        .filter(Boolean)
    );
  }

  return { payments: [...enrichedPayments, ...merchPayments], plans: planData, proofEditedIds };
}

// Pure filters

export function filterPaymentsInRange(payments: PaymentLedger[], from: string | null, to: string | null): PaymentLedger[] {
  return payments.filter((p) => {
    const dateValue = getPaymentDateValue(p);
    if (!dateValue) return false;
    if (from && dateValue < from) return false;
    if (to && dateValue > to) return false;
    return true;
  });
}

export function applyLedgerFilters(paymentsInRange: PaymentLedger[], { search, method, sortBy }: LedgerFilters): PaymentLedger[] {
  const filtered = paymentsInRange.filter((p) => {
    const q = search.trim().toLowerCase();
    const memberName = (p.user?.full_name || "").toLowerCase();
    const memberEmail = (p.user?.email || "").toLowerCase();
    const memberPhone = (p.user?.phone || "").toLowerCase();
    const orderNumber = (p.order_number || "").toLowerCase();
    const matchSearch = !q || memberName.includes(q) || memberEmail.includes(q) || memberPhone.includes(q) || orderNumber.includes(q);
    const matchMethod = method === "all" || (p.payment_method || "unknown") === method;
    return matchSearch && matchMethod;
  });
  if (sortBy === "amount") return [...filtered].sort((a, b) => (b.amount || 0) - (a.amount || 0));
  return [...filtered].sort((a, b) => new Date(b.paid_at || b.created_at).getTime() - new Date(a.paid_at || a.created_at).getTime());
}

// Waiting for verification

/** A member-submitted payment proof that no admin has approved or denied yet. */
export type PendingPayment = {
  id: string;
  user_id: string | null;
  amount: number;
  submittedAt: string;
  planName: string | null;
  member: string;
  phone: string | null;
  hasProof: boolean;
};

/**
 * Payments still `pending` - money the academy has been sent but not yet counted.
 * RLS decides who sees them (an admin, or a moderator with the Payment History grant).
 */
export async function fetchPendingPayments(): Promise<PendingPayment[]> {
  const { data, error } = await supabase
    .from("payment_history")
    .select("id, user_id, amount, created_at, uploaded_at, payment_proof_url, membership_plan_id, user:users!payment_history_user_id_fkey(full_name, email, phone), plan:membership_plans!payment_history_membership_plan_id_fkey(name)")
    .eq("status", "pending")
    .order("created_at", { ascending: true })
    .limit(500);
  if (error) throw error;
  type Row = {
    id: string; user_id: string | null; amount: number | null; created_at: string | null; uploaded_at: string | null;
    payment_proof_url: string | null; user: PaymentUser | null; plan: { name: string } | null;
  };
  return ((data || []) as unknown as Row[]).map((r) => ({
    id: r.id,
    user_id: r.user_id,
    amount: r.amount || 0,
    submittedAt: r.uploaded_at || r.created_at || "",
    planName: r.plan?.name ?? null,
    member: r.user?.full_name || r.user?.email || "Unknown",
    phone: r.user?.phone ?? null,
    hasProof: Boolean(r.payment_proof_url),
  }));
}
