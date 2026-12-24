import { supabase } from "@/integrations/supabase/client";
import { reasonArgs, type CancelChoice } from "@/lib/cancelReasons";
import { invoiceErrorMessage } from "@/lib/invoiceStatus";
import { sanitizeText } from "@/lib/sanitize";

/**
 * Package requests: the package a member chose on the studio's registration form, or asked for
 * later in the portal. The admin turns a request into an ordinary Unpaid invoice
 * (`approve_package_request` → `create_payment_invoice`) or updates its status. Every write is a
 * SQL function.
 */

/** `withdrawn` appears only on older rows: a member cannot withdraw a request. */
export type PackageRequestStatus = "pending" | "approved" | "declined" | "cancelled" | "withdrawn";

export type PackageRequestSource = "signup" | "member_portal" | "admin_invoice" | "buy_pass" | "desk_payment";

/** Where a request came from, in the words of the button that made it (Payments → Package Requests, *From*). */
export const PACKAGE_REQUEST_SOURCE_LABELS: Record<PackageRequestSource, string> = {
  signup: "Sign-up",
  member_portal: "Member portal",
  admin_invoice: "Create Invoice",
  buy_pass: "Buy this pass",
  desk_payment: "Update Membership Status",
};

export const packageRequestSourceLabel = (source: string | null | undefined) =>
  PACKAGE_REQUEST_SOURCE_LABELS[source as PackageRequestSource] ?? "Member portal";

export interface PackageRequest {
  id: string;
  userId: string;
  memberName: string;
  memberEmail: string;
  memberPhone: string | null;
  /** The child it is for; null = the account holder. */
  beneficiaryMemberId: string | null;
  childName: string | null;
  planId: string | null;
  planName: string | null;
  planPrice: number | null;
  /** 'private' for Private Class, or the class they registered for. */
  program: string | null;
  note: string | null;
  source: PackageRequestSource;
  status: PackageRequestStatus;
  invoiceId: string | null;
  /** The invoice's number and status once it has one (null when it cannot be read). */
  invoiceNumber: string | null;
  invoiceStatus: string | null;
  declineReason: string | null;
  cancelReason: string | null;
  cancelNote: string | null;
  createdAt: string;
}

type Result<T = undefined> = { success: true; data: T } | { success: false; error: string };

const SELECT = `
  id, user_id, beneficiary_member_id, membership_plan_id, program_interest, note, source, status,
  invoice_id, decline_reason, cancel_reason, cancel_note, created_at,
  member:users!package_requests_user_id_fkey(full_name, email, phone),
  child:members!package_requests_beneficiary_member_id_fkey(full_name),
  plan:membership_plans!package_requests_membership_plan_id_fkey(name, price),
  invoice:payment_invoices!package_requests_invoice_id_fkey(invoice_number, status)
`;

/** Approved requests whose invoice is still Unpaid or Declined: the ones Update Status can still cancel. */
const SELECT_OPEN_INVOICE = SELECT.replace(
  "invoice:payment_invoices!package_requests_invoice_id_fkey(",
  "invoice:payment_invoices!package_requests_invoice_id_fkey!inner(",
);

/** The invoice statuses a request can be cancelled with (Cancel Invoice's rule). */
export const CANCELLABLE_INVOICE_STATUSES = ["unpaid", "denied"] as const;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function mapRequest(r: any): PackageRequest {
  return {
    id: r.id,
    userId: r.user_id,
    memberName: r.member?.full_name || r.member?.email || "Member",
    memberEmail: r.member?.email || "",
    memberPhone: r.member?.phone ?? null,
    beneficiaryMemberId: r.beneficiary_member_id,
    // A sub-admin may not read `members`; the request still shows, as "a child".
    childName: r.beneficiary_member_id ? r.child?.full_name || "a child" : null,
    planId: r.membership_plan_id,
    planName: r.plan?.name ?? null,
    planPrice: r.plan?.price != null ? Number(r.plan.price) : null,
    program: r.program_interest,
    note: r.note,
    source: r.source,
    status: r.status,
    invoiceId: r.invoice_id,
    invoiceNumber: r.invoice?.invoice_number ?? null,
    invoiceStatus: r.invoice?.status ?? null,
    declineReason: r.decline_reason,
    cancelReason: r.cancel_reason ?? null,
    cancelNote: r.cancel_note ?? null,
    createdAt: r.created_at,
  };
}

/** Pending, or Approved with its invoice still Unpaid / Declined - what Update Status can act on. */
export const canUpdatePackageRequestStatus = (r: Pick<PackageRequest, "status" | "invoiceStatus">) =>
  r.status === "pending" ||
  (r.status === "approved" && (CANCELLABLE_INVOICE_STATUSES as readonly string[]).includes(r.invoiceStatus ?? ""));

/** Declined is only for a request that has no invoice yet. */
export const canDeclinePackageRequest = (r: Pick<PackageRequest, "status" | "invoiceId">) => r.status === "pending" && !r.invoiceId;

/** The member may change the package while the request waits and has no invoice. */
export const canEditPackageRequest = (r: Pick<PackageRequest, "status" | "invoiceId">) => r.status === "pending" && !r.invoiceId;

/** Admin: requests, newest first (pending only by default). */
export async function fetchPackageRequests(status: PackageRequestStatus | "all" = "pending"): Promise<PackageRequest[]> {
  let q = supabase.from("package_requests").select(SELECT).order("created_at", { ascending: false });
  if (status !== "all") q = q.eq("status", status);
  const { data, error } = await q;
  if (error) throw error;
  return (data ?? []).map(mapRequest);
}

/**
 * Admin, Payments → Package Requests: the Pending requests, then the Approved ones whose invoice is
 * still Unpaid or Declined (they can still be cancelled), newest first in each.
 */
export async function fetchPackageRequestsToUpdate(): Promise<PackageRequest[]> {
  const [pending, approved] = await Promise.all([
    supabase.from("package_requests").select(SELECT).eq("status", "pending").order("created_at", { ascending: false }),
    supabase
      .from("package_requests")
      .select(SELECT_OPEN_INVOICE)
      .eq("status", "approved")
      .in("invoice.status", [...CANCELLABLE_INVOICE_STATUSES])
      .order("created_at", { ascending: false }),
  ]);
  if (pending.error) throw pending.error;
  if (approved.error) throw approved.error;
  return [...(pending.data ?? []), ...(approved.data ?? [])].map(mapRequest);
}

/** Member: their own requests (RLS keeps it to their account). */
export async function fetchMyPackageRequests(userId: string): Promise<PackageRequest[]> {
  const { data, error } = await supabase
    .from("package_requests")
    .select(SELECT)
    .eq("user_id", userId)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []).map(mapRequest);
}

/** What the Payments page needs beside a request that the request row cannot carry. */
export interface PackageRequestContext {
  /** The child's birth date for a child's request, else the account holder's. */
  beneficiaryDob: string | null;
  guardianLinkId: string | null;
  /** The guardian link's status for a child's request; null for the account holder's own. */
  guardianStatus: "pending" | "verified" | "rejected" | null;
}

/**
 * Admin: birth date + guardian status per request (`package_request_context`). A sub-admin with
 * the Payments grant cannot read `members` or `guardian_relationships`, so the database reads them.
 */
export async function fetchPackageRequestContext(ids: string[]): Promise<Record<string, PackageRequestContext>> {
  if (ids.length === 0) return {};
  const { data, error } = await supabase.rpc("package_request_context", { p_ids: ids });
  if (error) throw error;
  return Object.fromEntries(
    (data ?? []).map((r) => [
      r.request_id,
      {
        beneficiaryDob: r.beneficiary_dob ?? null,
        guardianLinkId: r.guardian_link_id ?? null,
        guardianStatus: (r.guardian_status as PackageRequestContext["guardianStatus"]) ?? null,
      },
    ]),
  );
}

// The error itself, not its text: invoiceErrorMessage reads `.message` off an object.
const fail = (error: { message?: string } | null, fallback: string) =>
  ({ success: false as const, error: invoiceErrorMessage(error, fallback) });

export async function requestPackage(input: {
  beneficiaryMemberId?: string | null;
  planId?: string | null;
  program?: string | null;
  note?: string | null;
}): Promise<Result<string>> {
  const { data, error } = await supabase.rpc("request_package", {
    p_beneficiary_member_id: input.beneficiaryMemberId ?? undefined,
    p_plan_id: input.planId ?? undefined,
    p_program: input.program ?? undefined,
    p_note: input.note?.trim() || undefined,
  });
  if (error) return fail(error, "Could not send your request. Please try again.");
  return { success: true, data: data as string };
}

/** Member: Edit Request → the package of a Pending request with no invoice (own, or a child's as guardian). */
export async function updatePackageRequest(id: string, planId: string): Promise<Result> {
  const { error } = await supabase.rpc("update_package_request", { p_request_id: id, p_plan_id: planId });
  if (error) return fail(error, "Could not save the change. Please try again.");
  return { success: true, data: undefined };
}

/** Admin: create the invoice for a request. Returns the new invoice id. */
export async function approvePackageRequest(
  id: string,
  input: { planId: string; amount: number; startDate: string; notes?: string },
): Promise<Result<string>> {
  const { data, error } = await supabase.rpc("approve_package_request", {
    p_request_id: id,
    p_plan_id: input.planId,
    p_amount: input.amount,
    p_start_date: input.startDate,
    p_notes: input.notes?.trim() || undefined,
  });
  if (error) return fail(error, "Could not create the invoice.");
  return { success: true, data: data as string };
}

export async function declinePackageRequest(id: string, reason: string): Promise<Result> {
  const { error } = await supabase.rpc("decline_package_request", { p_request_id: id, p_reason: reason.trim() });
  if (error) return fail(error, "Could not decline the request.");
  return { success: true, data: undefined };
}

/** Admin: Update Status → Cancelled, with a reason from the invoice list or Other; its open invoice goes with it. */
export async function cancelPackageRequest(id: string, choice: CancelChoice, note = ""): Promise<Result> {
  const args = reasonArgs(choice, note);
  const { error } = await supabase.rpc("cancel_package_request", {
    p_request_id: id,
    ...args,
    ...(args.p_reason !== undefined ? { p_reason: sanitizeText(args.p_reason).trim() } : {}),
    ...(args.p_note !== undefined ? { p_note: sanitizeText(args.p_note).trim() } : {}),
  });
  if (error) return fail(error, "Could not cancel the request.");
  return { success: true, data: undefined };
}
