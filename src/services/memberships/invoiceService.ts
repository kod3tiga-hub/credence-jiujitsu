import { supabase } from "@/integrations/supabase/client";
import { proofReference } from "@/lib/paymentProof";
import { fetchAllPages } from "@/lib/supabasePaging";
import { sanitizeText } from "@/lib/sanitize";
import { canUploadProof, invoiceErrorMessage, toInvoiceStatus, type InvoiceStatus } from "@/lib/invoiceStatus";
import { isOffline, offlineMessage } from "@/lib/offline";
import { reportActionDone, reportActionFailure } from "@/lib/failureLog";
import { reasonWithNote } from "@/lib/cancelReasons";

/**
 * Invoices (tagihan) - the one path the admin panel and the member portal use to read and write
 * them. Every write is a database function, which
 * locks the invoice and checks the transition; `payment_invoices` has no write policy at all.
 */

export interface InvoicePayment {
  id: string;
  status: string;
  amount: number;
  paymentMethod: string | null;
  paidAt: string | null;
  submittedAt: string | null;
  processedAt: string | null;
  proofUrl: string | null;
  notes: string | null;
  /** Why the proof was denied (a copy of the listed reason, or Other) and the optional note. */
  rejectionReason: string | null;
  rejectionNote: string | null;
  /** Uploaded by the member (a proof to verify), else recorded by an admin. */
  byMember: boolean;
}

export interface PaymentInvoice {
  id: string;
  invoiceNumber: string;
  userId: string;
  childMemberId: string | null;
  planId: string | null;
  planName: string;
  planType: string | null;
  durationMonths: number | null;
  /** The validity in days and the visits the package had when issued; null for older invoices. */
  durationDays: number | null;
  visits: number | null;
  amount: number;
  startDate: string;
  notes: string | null;
  status: InvoiceStatus;
  source: "admin" | "legacy";
  membershipId: string | null;
  createdAt: string;
  paidAt: string | null;
  cancelledAt: string | null;
  /** Why the invoice was cancelled (a copy of the listed reason, or Other) and the optional note. */
  cancelReason: string | null;
  cancelNote: string | null;
  memberName: string;
  memberEmail: string;
  memberPhone: string | null;
  childName: string | null;
  /** "adult" / "kids" - the package's audience when the invoice was issued (the PDF's TYPE). */
  planAudience: string | null;
  /**
   * The contact details as they were when the invoice was issued. The PDF prints the current
   * ones and notes the difference.
   */
  issuedTo: { name: string | null; email: string | null; phone: string | null; childName: string | null };
  /** Every proof and payment on the invoice, newest first - nothing is ever overwritten. */
  payments: InvoicePayment[];
}

const PAYMENTS_SELECT =
  "payments:payment_history(id, status, amount, payment_method, paid_at, created_at, uploaded_at, processed_at, payment_proof_url, notes, rejection_reason, rejection_note, uploaded_by)";

const INVOICE_SELECT = [
  "id, invoice_number, user_id, beneficiary_member_id, membership_plan_id, plan_name_snapshot, plan_type_snapshot",
  "duration_months_snapshot, duration_days_snapshot, booking_limit_snapshot, amount, start_date, notes, status, source, membership_id, created_at, paid_at, cancelled_at, cancel_reason, cancel_note",
  "billed_name_snapshot, billed_email_snapshot, billed_phone_snapshot, child_name_snapshot, plan_audience_snapshot",
  "user:users!payment_invoices_user_id_fkey(full_name, email, phone)",
  "child:members!payment_invoices_beneficiary_member_id_fkey(full_name)",
  PAYMENTS_SELECT,
].join(", ");

function mapPayment(p: any): InvoicePayment {
  return {
    id: p.id,
    status: p.status,
    amount: Number(p.amount) || 0,
    paymentMethod: p.payment_method ?? null,
    paidAt: p.paid_at ?? null,
    submittedAt: p.uploaded_at ?? p.created_at ?? null,
    processedAt: p.processed_at ?? null,
    proofUrl: p.payment_proof_url ?? null,
    notes: p.notes ?? null,
    rejectionReason: p.rejection_reason ?? (p.notes?.match(/Denied:\s*(.+)$/)?.[1]?.trim() || null),
    rejectionNote: p.rejection_note ?? null,
    byMember: !!p.uploaded_by,
  };
}

export function mapInvoice(row: any): PaymentInvoice {
  const payments = ((row.payments || []) as any[])
    .map(mapPayment)
    .sort((a, b) => String(b.submittedAt ?? "").localeCompare(String(a.submittedAt ?? "")));
  return {
    id: row.id,
    invoiceNumber: row.invoice_number,
    userId: row.user_id,
    childMemberId: row.beneficiary_member_id ?? null,
    planId: row.membership_plan_id ?? null,
    planName: row.plan_name_snapshot || "Membership",
    planType: row.plan_type_snapshot ?? null,
    durationMonths: row.duration_months_snapshot ?? null,
    durationDays: row.duration_days_snapshot ?? null,
    visits: row.booking_limit_snapshot ?? null,
    amount: Number(row.amount) || 0,
    startDate: String(row.start_date).slice(0, 10),
    notes: row.notes ?? null,
    status: toInvoiceStatus(row.status),
    source: row.source === "legacy" ? "legacy" : "admin",
    membershipId: row.membership_id ?? null,
    createdAt: row.created_at,
    paidAt: row.paid_at ?? null,
    cancelledAt: row.cancelled_at ?? null,
    cancelReason: row.cancel_reason ?? null,
    cancelNote: row.cancel_note ?? null,
    memberName: row.user?.full_name || row.user?.email || "Member",
    memberEmail: row.user?.email || "",
    memberPhone: row.user?.phone ?? null,
    childName: row.child?.full_name ?? row.child_name_snapshot ?? null,
    planAudience: row.plan_audience_snapshot ?? null,
    issuedTo: {
      name: row.billed_name_snapshot ?? null,
      email: row.billed_email_snapshot ?? null,
      phone: row.billed_phone_snapshot ?? null,
      childName: row.child_name_snapshot ?? null,
    },
    payments,
  };
}

/** The reason the latest proof was denied (with its note), while the invoice is Denied. */
export function latestDenialReason(invoice: PaymentInvoice): string | null {
  if (invoice.status !== "denied") return null;
  const denied = invoice.payments.find((p) => p.status === "rejected");
  return denied ? reasonWithNote(denied.rejectionReason, denied.rejectionNote) : null;
}

/** Why the invoice was cancelled, with the note - as the member reads it. */
export const cancelReasonText = (invoice: Pick<PaymentInvoice, "cancelReason" | "cancelNote">): string | null =>
  reasonWithNote(invoice.cancelReason, invoice.cancelNote);

/** The proof waiting for the admin, while the invoice is Waiting for Verification. */
export const pendingPayment = (invoice: PaymentInvoice): InvoicePayment | null =>
  invoice.status === "waiting_verification" ? invoice.payments.find((p) => p.status === "pending") ?? null : null;

// Reads

/** Every invoice, newest first (Admin → Memberships → Invoices). */
export async function fetchAdminInvoices(): Promise<PaymentInvoice[]> {
  // Every invoice, page by page - the API returns at most `max_rows` rows per request.
  const rows = await fetchAllPages<any>((from, to) =>
    supabase.from("payment_invoices").select(INVOICE_SELECT).order("created_at", { ascending: false }).order("id").range(from, to),
  );
  return rows.map(mapInvoice);
}

/** One member's invoices (Member Detail). */
export async function fetchInvoicesForUser(userId: string): Promise<PaymentInvoice[]> {
  const { data, error } = await supabase
    .from("payment_invoices")
    .select(INVOICE_SELECT)
    .eq("user_id", userId)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return ((data || []) as any[]).map(mapInvoice);
}

/**
 * The selected member's invoices in the portal: a child's are the ones billed for them; the
 * account's own are the account's, minus those billed for one of its children.
 */
export async function fetchMemberInvoices(args: {
  userId: string;
  childId: string | null;
  childIds: string[];
}): Promise<PaymentInvoice[]> {
  let q = supabase.from("payment_invoices").select(INVOICE_SELECT).order("created_at", { ascending: false });
  q = args.childId ? q.eq("beneficiary_member_id", args.childId) : q.eq("user_id", args.userId);
  const { data, error } = await q;
  if (error) throw error;
  return ((data || []) as any[])
    .filter((r) => args.childId || !r.beneficiary_member_id || !args.childIds.includes(r.beneficiary_member_id))
    .map(mapInvoice);
}

export async function fetchInvoice(id: string): Promise<PaymentInvoice | null> {
  const { data, error } = await supabase.from("payment_invoices").select(INVOICE_SELECT).eq("id", id).maybeSingle();
  if (error) throw error;
  return data ? mapInvoice(data) : null;
}

// Writes

/**
 * Uploads a proof into the caller's own folder of the private `payment-proofs` bucket (the bucket
 * enforces JPG/PNG/WEBP/PDF and 10 MB). A new name every time - proofs are never overwritten.
 * Returns the `payment-proofs/<path>` reference that is stored: never a signed URL, which anyone
 * holding it could open for its whole life. Screens make a 5-minute link to show it.
 */
export async function uploadPaymentProof(file: File): Promise<{ path: string; proofRef: string }> {
  const { data: authData } = await supabase.auth.getUser();
  const currentUser = authData.user;
  if (!currentUser) throw new Error("Your session has expired. Please sign in again.");

  const extension = file.name.split(".").pop();
  const path = `${currentUser.id}/${Date.now()}-${Math.random().toString(36).slice(2)}.${extension}`;

  const { error: uploadError } = await supabase.storage.from("payment-proofs").upload(path, file);
  if (uploadError) throw uploadError;

  return { path, proofRef: proofReference("payment-proofs", path) };
}

export async function createInvoice(input: {
  userId: string;
  childMemberId?: string | null;
  planId: string;
  amount: number;
  startDate: string;
  notes?: string;
}): Promise<string> {
  const { data, error } = await supabase.rpc("create_payment_invoice", {
    p_user_id: input.userId,
    p_beneficiary_member_id: input.childMemberId ?? null,
    p_plan_id: input.planId,
    p_amount: input.amount,
    p_start_date: input.startDate,
    p_notes: input.notes ? sanitizeText(input.notes) : null,
  });
  if (error) throw error;
  return data as string;
}

/**
 * What became of a payment proof the member sent - always
 * the true state, never a guess:
 * - `sent` - the invoice now waits for the academy. `recovered`: the answer was lost on the way
 *   back, and reading the invoice again showed the proof had reached us. Never said after the
 *   database answered with a refusal - then a waiting proof is someone else's (the other guardian, another device).
 * - `not_sent` - the invoice is unchanged (`invoiceStatus` is Unpaid or Denied). `reason` is the
 *   offline sentence or the database's own wording (`SERVER_INVOICE_MESSAGES`); null when nothing
 *   more is known than that it didn't go through.
 * - `closed` - the invoice no longer takes a proof: the academy cancelled it or took payment at the
 *   desk meanwhile, or another proof is already waiting (`invoiceStatus` says which).
 * - `unknown` - the submit failed and so did the read that would have told; nothing may be promised.
 */
export type ProofSendResult =
  | { status: "sent"; recovered: boolean }
  | { status: "not_sent"; reason: string | null; invoiceStatus: InvoiceStatus }
  | { status: "closed"; invoiceStatus: InvoiceStatus }
  | { status: "unknown" };

/** The outcomes the Upload screen shows a recovery message for. */
export type ProofSendFailure = Extract<ProofSendResult, { status: "not_sent" | "unknown" }>;

/**
 * The database answered: a refusal it raised (our wording) or any other Postgres error, which
 * rolled the submit back. A dropped connection has no code - that answer may have been lost.
 */
export const databaseAnswered = (error: { message?: string; code?: string }) =>
  !!error.code || invoiceErrorMessage(error, null) !== null;

/**
 *  Offline it is refused
 * before the upload starts, never queued. A failed upload leaves the invoice as it was;
 * a failed submit may have landed all the same, so the invoice is read again before answering.
 * Trying again is safe either way: while a proof waits, `submit_invoice_payment` refuses another.
 */
export async function sendPaymentProof(input: {
  invoiceId: string;
  /** The invoice's status on screen - what it still is when nothing reached the database. */
  invoiceStatus: InvoiceStatus;
  paymentMethod: string;
  paidAt: string;
  notes: string;
  proofFile: File;
}): Promise<ProofSendResult> {
  const unchanged = (reason: string | null): ProofSendResult => ({ status: "not_sent", reason, invoiceStatus: input.invoiceStatus });
  if (isOffline()) return unchanged(offlineMessage("payment proof"));

  // The failure log: once per invoice until a proof reaches us; our own
  // refusals (`reportActionFailure`) and a closed invoice are answers, not failures.
  const failed = (error: unknown) => reportActionFailure("portal.payment-proof", input.invoiceId, error);
  const sent = () => reportActionDone("portal.payment-proof", input.invoiceId);

  let uploaded: { path: string; proofRef: string };
  try {
    uploaded = await uploadPaymentProof(input.proofFile);
  } catch (e) {
    failed(e);
    return unchanged(invoiceErrorMessage(e, null));
  }

  const { error } = await supabase.rpc("submit_invoice_payment", {
    p_invoice_id: input.invoiceId,
    p_proof_url: uploaded.proofRef,
    p_proof_path: uploaded.path,
    p_payment_method: input.paymentMethod,
    p_paid_at: input.paidAt,
    p_notes: input.notes ? sanitizeText(input.notes) : null,
  });
  if (!error) {
    sent();
    return { status: "sent", recovered: false };
  }

  let now: PaymentInvoice | null;
  try {
    now = await fetchInvoice(input.invoiceId);
  } catch {
    failed(error);
    return { status: "unknown" };
  }
  if (!now) {
    failed(error);
    return { status: "unknown" };
  }
  if (now.status === "waiting_verification") {
    if (databaseAnswered(error)) return { status: "closed", invoiceStatus: now.status };
    sent();
    return { status: "sent", recovered: true };
  }
  if (canUploadProof(now.status)) {
    failed(error);
    return { status: "not_sent", reason: invoiceErrorMessage(error, null), invoiceStatus: now.status };
  }
  return { status: "closed", invoiceStatus: now.status };
}
