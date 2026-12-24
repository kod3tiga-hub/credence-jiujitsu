/**
 * "Pending" on the Members list and Member Detail: the member
 * is waiting on a payment - an invoice an admin created that is not verified yet
 * (Unpaid, Waiting for Verification, Denied) or a package the member asked for that has
 * no invoice yet. It sits beside the current membership's own status, never replaces
 * it: a member renewing while their plan runs is **Active** and **Pending** at once.
 */
import type { QueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { invoiceStatusMeta } from "@/lib/invoiceStatus";

/** The invoice statuses still waiting on a payment. */
export const OPEN_INVOICE_STATUSES = ["unpaid", "waiting_verification", "denied"] as const;

export type AwaitingPayment = {
  source: "invoice" | "request";
  /** Invoice status (unpaid · waiting_verification · denied), or "pending" for a request. */
  status: string;
  plan_name: string;
  created_at: string;
};

/** A row of the `members_awaiting_payment()` RPC: user_id = an adult, member_id = a child. */
export type AwaitingPaymentRow = AwaitingPayment & { user_id: string | null; member_id: string | null };

/** "Unpaid", "Waiting for Verification", "Declined" or "Package requested". */
export const awaitingPaymentLabel = (a: Pick<AwaitingPayment, "source" | "status">) =>
  a.source === "request" ? "Package requested" : invoiceStatusMeta(a.status).label;

/**
 * Everyone waiting on a payment. Read through an RPC because a moderator with only the
 * Members grant cannot read `payment_invoices` / `package_requests`; it returns who is
 * waiting and on which package, nothing else. A refused call reads as "nobody".
 */
export async function fetchAwaitingPayments(): Promise<AwaitingPaymentRow[]> {
  const { data, error } = await (supabase as any).rpc("members_awaiting_payment");
  if (error) return [];
  return (data || []) as AwaitingPaymentRow[];
}

/** The key that ties a "Pending" line to its invoice or request: both reads return the same `created_at` text. */
export const awaitingPaymentKey = (a: Pick<AwaitingPayment, "source" | "created_at">) => `${a.source}|${a.created_at}`;

/**
 * The id of each open invoice and package request, keyed by `awaitingPaymentKey`, so a
 * "Pending" line can link to the one it names - `members_awaiting_payment` returns
 * no id, and changing it needs a migration. Read straight from the tables, so only a viewer who may
 * open Payments gets ids; anyone else (or a failed read) gets none and the line stays plain text.
 */
export async function fetchAwaitingPaymentIds(): Promise<Map<string, string>> {
  const [invoices, requests] = await Promise.all([
    supabase.from("payment_invoices" as any).select("id, created_at").in("status", OPEN_INVOICE_STATUSES as unknown as string[]),
    supabase.from("package_requests" as any).select("id, created_at").eq("status", "pending"),
  ]);
  const ids = new Map<string, string>();
  ((invoices.data || []) as any[]).forEach((i) => ids.set(awaitingPaymentKey({ source: "invoice", created_at: i.created_at }), i.id));
  ((requests.data || []) as any[]).forEach((r) => ids.set(awaitingPaymentKey({ source: "request", created_at: r.created_at }), r.id));
  return ids;
}

/** The one to show when a member has several: an invoice beats a request, then the newest. */
export function pickAwaitingPayment<T extends AwaitingPayment>(rows: T[]): T | null {
  return rows.reduce<T | null>((best, row) => {
    if (!best) return row;
    if (row.source !== best.source) return row.source === "invoice" ? row : best;
    return row.created_at > best.created_at ? row : best;
  }, null);
}

/** What Member Detail lists: each open invoice / request, with where to act on it. */
export type OpenBillingItem = AwaitingPayment & {
  id: string;
  /** The invoice number (INV-…), or null for a package request. */
  number: string | null;
  /** Invoices → this invoice (Verify / Deny), or the Package Requests panel. */
  link: string;
};

/**
 * A member's open invoices and package requests, newest first. An adult's own rows have
 * no beneficiary; a child's carry the child's member id. Read straight from the tables,
 * so it only returns rows the viewer may open (an admin, or the Invoices grant) - the
 * same people the links lead to.
 */
export async function fetchOpenBillingFor(memberKey: string, isChild: boolean): Promise<OpenBillingItem[]> {
  let invoiceQuery = supabase
    .from("payment_invoices" as any)
    .select("id, invoice_number, status, plan_name_snapshot, created_at")
    .in("status", OPEN_INVOICE_STATUSES as unknown as string[]);
  let requestQuery = supabase
    .from("package_requests" as any)
    .select("id, status, created_at, plan:membership_plans(name)")
    .eq("status", "pending");
  if (isChild) {
    invoiceQuery = invoiceQuery.eq("beneficiary_member_id", memberKey);
    requestQuery = requestQuery.eq("beneficiary_member_id", memberKey);
  } else {
    invoiceQuery = invoiceQuery.eq("user_id", memberKey).is("beneficiary_member_id", null);
    requestQuery = requestQuery.eq("user_id", memberKey).is("beneficiary_member_id", null);
  }
  const [invoices, requests] = await Promise.all([invoiceQuery, requestQuery]);

  const items: OpenBillingItem[] = [
    ...((invoices.data || []) as any[]).map((i) => ({
      id: i.id,
      number: i.invoice_number ?? null,
      source: "invoice" as const,
      status: i.status,
      plan_name: i.plan_name_snapshot || "Package",
      created_at: i.created_at,
      link: `/admin/memberships/payments?tab=invoices&invoice=${i.id}`,
    })),
    ...((requests.data || []) as any[]).map((r) => ({
      id: r.id,
      number: null,
      source: "request" as const,
      status: r.status,
      plan_name: r.plan?.name || "Package request",
      created_at: r.created_at,
      link: "/admin/memberships/payments?tab=invoices&requests=pending",
    })),
  ];
  return items.sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
}

/** Every query that shows "Pending" - refreshed after an invoice or package request changes. */
export const AWAITING_PAYMENT_KEYS = [
  ["admin", "members"],
  ["admin", "members-awaiting-payment"],
  ["admin", "member-open-billing"],
] as const;

export function invalidateAwaitingPayment(queryClient: QueryClient) {
  for (const queryKey of AWAITING_PAYMENT_KEYS) void queryClient.invalidateQueries({ queryKey: [...queryKey] });
}
