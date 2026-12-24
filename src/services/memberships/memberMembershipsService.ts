import { supabase } from "@/integrations/supabase/client";
import { fetchNonMemberAccountIds } from "@/lib/staffAccounts";
import { sanitizeText } from "@/lib/sanitize";
import { databaseAnswered, fetchInvoice, uploadPaymentProof } from "@/services/memberships/invoiceService";
import { canRecordDeskPayment, invoiceErrorMessage, type InvoiceStatus } from "@/lib/invoiceStatus";
import { choiceReady, reasonArgs, type CancelChoice } from "@/lib/cancelReasons";
import { isOffline, OfflineError } from "@/lib/offline";
import { fetchAllPagesResult } from "@/lib/supabasePaging";
import { reportActionDone, reportActionFailure, type FailureAction } from "@/lib/failureLog";

export interface UserWithMembership {
  id: string;
  full_name: string | null;
  email: string;
  created_at: string | null;
  /** Decides which packages fit (packageAudience.ts). */
  date_of_birth?: string | null;
  membership?: {
    id: string;
    plan_id: string;
    status: string | null;
    category: string | null;
    start_date: string;
    end_date: string;
    bookings_remaining: number | null;
    plan: { name: string; plan_type: string | null; price: number } | null;
  } | null;
}

export interface Plan {
  id: string;
  slug: string;
  name: string;
  price: number;
  plan_type: string | null;
  duration_months: number | null;
  /** Visits of a visit pass (null = counted by time) and its validity in days (null = months or unlimited). */
  booking_limit?: number | null;
  duration_days?: number | null;
  sale_channel?: string | null;
  target_audience: string | null;
  is_active: boolean;
  /** Class ids the package books (empty = every class of its audience). */
  class_access?: unknown;
}

type RecordMembershipPaymentInput = {
  userId: string;
  userName: string;
  planId: string;
  amount: number;
  paymentMethod: string;
  paidAt: string;
  membershipStartDate?: string;
  notes: string;
  proofFile: File | null;
  processedBy: string | null;
  plans: Plan[];
  /** Settle this Unpaid/Denied invoice instead of creating a new one. */
  invoiceId?: string | null;
};

export interface UserPaymentHistoryItem {
  id: string;
  date: string;
  amount: number;
  status: "completed" | "verified" | "pending" | "rejected" | "failed";
  plan_name: string;
  payment_proof_url?: string;
}

export const fetchMemberMembershipUsers = async (): Promise<UserWithMembership[]> => {
  // Both reads page past the API's 1 000-row cap.
  const { data: usersData, error: usersError } = await fetchAllPagesResult((from, to) => supabase
    .from("users")
    .select("id, full_name, email, created_at, date_of_birth")
    .order("full_name").order("id").range(from, to));

  if (usersError) throw usersError;

  // A membership is a member's - staff and coach accounts are left out.
  const nonMemberIds = await fetchNonMemberAccountIds();

  const { data: membershipsData, error: membershipsError } = await fetchAllPagesResult((from, to) => supabase
    .from("user_memberships")
    .select("id, user_id, plan_id, status, category, start_date, end_date, bookings_remaining, plan:membership_plans(name, plan_type, price)")
    .order("created_at", { ascending: false }).order("id").range(from, to));

  if (membershipsError) throw membershipsError;

  const membershipMap = new Map<string, UserWithMembership["membership"]>();
  ((membershipsData || []) as Array<UserWithMembership["membership"] & { user_id: string }>).forEach((membership) => {
    if (!membershipMap.has(membership.user_id)) {
      membershipMap.set(membership.user_id, membership);
    }
  });

  return ((usersData || []) as UserWithMembership[])
    .filter((user) => !nonMemberIds.has(user.id))
    .map((user) => ({ ...user, membership: membershipMap.get(user.id) || null }));
};

export const fetchMembershipPlans = async (): Promise<Plan[]> => {
  const { data, error } = await supabase
    .from("membership_plans")
    .select("id, slug, name, price, plan_type, duration_months, duration_days, booking_limit, sale_channel, target_audience, is_active, class_access")
    .order("price");

  if (error) throw error;
  return (data || []) as Plan[];
};

export const fetchUserPaymentHistory = async (userId: string): Promise<UserPaymentHistoryItem[]> => {
  const { data, error } = await supabase
    .from("payment_history")
    .select("id, paid_at, created_at, amount, status, payment_proof_url, plan:membership_plans(name)")
    .eq("user_id", userId)
    .order("created_at", { ascending: false });

  if (error) throw error;

  return (data || []).map((payment: any) => ({
    id: payment.id,
    date: payment.paid_at || payment.created_at,
    amount: payment.amount,
    status: payment.status as UserPaymentHistoryItem["status"],
    plan_name: payment.plan?.name || "Plan",
    payment_proof_url: payment.payment_proof_url || undefined,
  }));
};

type UpdateMembershipInput = {
  id: string;
  status: string | null;
  end_date: string;
  bookings_remaining: number | null;
};

export const updateMembership = async (payload: UpdateMembershipInput) => {
  const { error } = await supabase
    .from("user_memberships")
    .update({
      status: payload.status,
      end_date: payload.end_date,
      bookings_remaining: payload.bookings_remaining,
    })
    .eq("id", payload.id);

  if (error) throw error;
};

// Payments against an invoice
//
// A member uploads a proof only against one of their invoices (invoiceService.ts →
// submit_invoice_payment). The admin decides here. Every step is one database function, so the
// payment, the invoice, the membership, the registration and the notification are written in a
// single transaction.

/** The values allowed by CHECK payment_history_payment_method_check. */
export const PAYMENT_METHODS = ["bank_transfer", "cash", "other"] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

/**
 *  The database creates the invoice already Paid
 * (or settles `invoiceId`), creates or extends the membership and records the registration.
 */
export const recordMembershipPayment = async (payload: RecordMembershipPaymentInput & { proofRef?: string }) => {
  const { userId, planId, amount, paymentMethod, paidAt, membershipStartDate, notes, proofFile, plans, invoiceId } = payload;

  const problem = deskPaymentProblem(payload);
  if (problem) throw new Error(problem);
  const plan = plans.find((p) => p.id === planId);

  // A Try again after a failed attempt hands back the proof it already uploaded (recordDeskPayment).
  const proofRef = payload.proofRef ?? (await uploadPaymentProof(proofFile)).proofRef;

  const { data, error } = await supabase.rpc("admin_record_payment", {
    p_user_id: userId,
    p_beneficiary_member_id: null,
    p_plan_id: planId || null,
    p_amount: amount,
    p_start_date: membershipStartDate || paidAt.slice(0, 10),
    p_payment_method: paymentMethod,
    p_paid_at: paidAt.slice(0, 10),
    p_proof_url: proofRef,
    p_notes: notes ? sanitizeText(notes) : null,
    p_invoice_id: invoiceId ?? null,
  });
  if (error) throw error;

  return { planName: (data as { plan_name?: string } | null)?.plan_name ?? plan?.name ?? "" };
};

/** What stops a desk payment before anything is uploaded - each sentence is in `SERVER_INVOICE_MESSAGES`. */
function deskPaymentProblem({ planId, plans, invoiceId, proofFile }: RecordMembershipPaymentInput): string | null {
  const plan = plans.find((p) => p.id === planId);
  if (!invoiceId && !plan) return "Selected package not found.";
  if (plan && !plan.target_audience) return "Selected package is missing a target audience (adults/kids). Please update the package settings.";
  if (!proofFile) return "Payment proof is required before recording payment.";
  return null;
}

export interface PendingPaymentSubmission {
  id: string;
  user_id: string;
  member_name: string;
  member_email: string;
  amount: number;
  payment_method: string | null;
  payment_date: string;
  notes: string | null;
  payment_proof_url: string | null;
  plan_id: string | null;
  plan_name: string | null;
  submitted_at: string | null;
  invoice_id: string;
  invoice_number: string | null;
  /** Proofs denied earlier on the same invoice: this one is a re-upload. */
  previous_denials: number;
  /** Set when a guardian paid for a child: the membership goes to this child on approval. */
  child_member_id: string | null;
  child_name: string | null;
}

export type ChildBeneficiary = { memberId: string; name: string };

/**
 * Payments a guardian made for a child, by payment id. Read through the
 * payment_child_beneficiaries RPC because a moderator with only the Payments grant
 * cannot read `members`.
 */
export const fetchChildBeneficiaries = async (paymentIds: string[]): Promise<Map<string, ChildBeneficiary>> => {
  const map = new Map<string, ChildBeneficiary>();
  if (paymentIds.length === 0) return map;
  const { data, error } = await supabase.rpc("payment_child_beneficiaries", { p_payment_ids: paymentIds });
  if (error) throw error;
  ((data as Array<{ payment_id: string; member_id: string; member_name: string | null }>) || []).forEach((r) =>
    map.set(r.payment_id, { memberId: r.member_id, name: r.member_name || "Child" }),
  );
  return map;
};

type PendingSubmissionRow = {
  id: string;
  user_id: string;
  amount: number;
  payment_method: string | null;
  payment_date: string;
  notes: string | null;
  payment_proof_url: string | null;
  uploaded_at: string | null;
  membership_plan_id: string | null;
  invoice_id: string;
  plan: { id: string; name: string } | null;
  user: { full_name: string | null; email: string | null } | null;
  invoice: { invoice_number: string | null; plan_name_snapshot: string | null } | null;
};

/** Payment proofs waiting for admin verification. */
export const fetchPendingPaymentSubmissions = async (): Promise<PendingPaymentSubmission[]> => {
  const { data, error } = await supabase
    .from("payment_history")
    .select(
      "id, user_id, amount, payment_method, payment_date, notes, payment_proof_url, uploaded_at, membership_plan_id, invoice_id, plan:membership_plans(id, name), user:users!payment_history_user_id_fkey(full_name, email), invoice:payment_invoices(invoice_number, plan_name_snapshot)",
    )
    .eq("status", "pending")
    .not("uploaded_by", "is", null)
    .order("uploaded_at", { ascending: false });

  if (error) throw error;

  const rows = (data || []) as PendingSubmissionRow[];
  const children = await fetchChildBeneficiaries(rows.map((r) => r.id));

  // How many proofs were already denied on each invoice (a re-upload is flagged as such).
  const invoiceIds = [...new Set(rows.map((r) => r.invoice_id))];
  const denials = new Map<string, number>();
  if (invoiceIds.length > 0) {
    const { data: denied, error: deniedError } = await supabase
      .from("payment_history")
      .select("invoice_id")
      .in("invoice_id", invoiceIds)
      .eq("status", "rejected");
    if (deniedError) throw deniedError;
    ((denied || []) as Array<{ invoice_id: string }>).forEach((d) => denials.set(d.invoice_id, (denials.get(d.invoice_id) ?? 0) + 1));
  }

  return rows.map((row) => ({
    id: row.id,
    user_id: row.user_id,
    member_name: row.user?.full_name || row.user?.email || "Member",
    member_email: row.user?.email || "",
    amount: row.amount,
    payment_method: row.payment_method,
    payment_date: row.payment_date,
    notes: row.notes,
    payment_proof_url: row.payment_proof_url,
    plan_id: row.membership_plan_id || row.plan?.id || null,
    plan_name: row.plan?.name || row.invoice?.plan_name_snapshot || null,
    submitted_at: row.uploaded_at,
    invoice_id: row.invoice_id,
    invoice_number: row.invoice?.invoice_number ?? null,
    previous_denials: denials.get(row.invoice_id) ?? 0,
    child_member_id: children.get(row.id)?.memberId ?? null,
    child_name: children.get(row.id)?.name ?? null,
  }));
};

export const verifyMemberPaymentSubmission = async (args: { paymentId: string; adminId?: string }) => {
  const { data, error } = await supabase.rpc("verify_invoice_payment", { p_payment_id: args.paymentId });
  if (error) throw error;
  const result = (data || {}) as { plan_name?: string | null; end_date?: string | null; child_name?: string | null };
  return { planName: result.plan_name ?? "", endDate: result.end_date ?? null, childName: result.child_name ?? null };
};

/** The database's sentence for a denial without a usable reason (`SERVER_INVOICE_MESSAGES`). */
const DENY_REASON_REQUIRED = "A reason of at least 5 characters is required.";

/** What a denial sends: a reason from the payment-proof list or Other, and an optional note. */
export interface DenyReason {
  choice: CancelChoice | null;
  note?: string;
}

export const rejectMemberPaymentSubmission = async (args: { paymentId: string; adminId?: string } & DenyReason) => {
  // The reason is required - the member is always told why.
  if (!choiceReady(args.choice, "payment_proof")) throw new Error(DENY_REASON_REQUIRED);
  const reason = reasonArgs(args.choice, args.note ?? "");

  const { error } = await supabase.rpc("deny_invoice_payment", {
    p_payment_id: args.paymentId,
    ...reason,
    ...(reason.p_reason !== undefined ? { p_reason: sanitizeText(reason.p_reason).trim() } : {}),
    ...(reason.p_note !== undefined ? { p_note: sanitizeText(reason.p_note).trim() } : {}),
  });
  if (error) throw error;
};

// What became of an admin's payment action
//
// Record Payment, Verify and Deny never throw from here: each says what is true, so the dialog
// can keep its message (and the form) instead of a toast that fades. Offline, nothing is sent.
// When the call fails, the payment is read again before anything is promised.

/**
 * - `done` - it went through. `recovered`: the answer was lost on the way back and reading again
 *   showed it had landed (`planName` is then "" for Verify/Deny - the dialog already knows it).
 * - `not_done` - nothing changed. `reason` is the offline sentence or the database's own wording
 *   (`SERVER_INVOICE_MESSAGES`), null when nothing more is known. Record Payment adds
 *   `invoiceStatus` (on an invoice) and `proofRef`, the proof it already uploaded.
 * - `closed` - decided before this attempt arrived (another admin, or an earlier try whose answer
 *   was lost): the proof is already Completed / Denied (`now` = the payment status), or the
 *   invoice was paid, cancelled or got a member's proof (`now` = the invoice status). Nothing
 *   more was written.
 * - `unknown` - the call failed and so did the read that would have told. Record Payment adds
 *   `proofRef`, which the next try checks before sending again.
 * `error` is kept for Copy details for the developer - never shown on screen.
 */
export type PaymentActionResult =
  | { status: "done"; recovered: boolean; planName: string }
  | { status: "not_done"; reason: string | null; error: unknown; proofRef?: string | null; invoiceStatus?: InvoiceStatus }
  | { status: "closed"; now: string | null; error: unknown }
  | { status: "unknown"; error: unknown; proofRef?: string };

/** What a dialog shows a message for. */
export type PaymentActionFailureResult = Exclude<PaymentActionResult, { status: "done" }>;

/**
 * The failure log: a `not_done` or `unknown` outcome is recorded once
 * per payment until a try ends `done`. `reportActionFailure` leaves out our own refusals - the
 * offline sentence, a form problem, a refusal our database raised - and a `closed` outcome is an
 * answer, not a failure.
 */
function withFailureLog(what: FailureAction, target: string, result: PaymentActionResult): PaymentActionResult {
  if (result.status === "done") reportActionDone(what, target);
  else if (result.status === "not_done" || result.status === "unknown") reportActionFailure(what, target, result.error);
  return result;
}

const offlineResult = (what: string, extra: { proofRef?: string | null; invoiceStatus?: InvoiceStatus } = {}): PaymentActionResult => {
  const error = new OfflineError(what);
  return { status: "not_done", reason: error.message, error, ...extra };
};

async function readPaymentStatus(paymentId: string): Promise<string | null> {
  const { data, error } = await supabase.from("payment_history").select("id, status").eq("id", paymentId).maybeSingle();
  if (error) throw error;
  return (data as { status: string } | null)?.status ?? null;
}

/** A desk payment carrying this proof: every upload has a new name, so it names one attempt. */
async function deskPaymentLanded(proofRef: string): Promise<boolean> {
  const { data, error } = await supabase
    .from("payment_history")
    .select("id, status")
    .eq("payment_proof_url", proofRef)
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return !!data;
}

/**
 * Verify / Deny: trying again is safe - the database decides a proof only once. `unresolved`: the
 * last try came back `unknown`, so offline now must not claim nothing changed.
 */
async function decideProof(
  paymentId: string,
  decided: "completed" | "rejected",
  what: string,
  unresolved: boolean,
  send: () => Promise<string>,
): Promise<PaymentActionResult> {
  if (isOffline()) return unresolved ? { status: "unknown", error: new OfflineError(what) } : offlineResult(what);
  try {
    return { status: "done", recovered: false, planName: await send() };
  } catch (error) {
    let now: string | null;
    try {
      now = await readPaymentStatus(paymentId);
    } catch {
      return { status: "unknown", error };
    }
    // Decided after a lost answer: ours landed. After a refusal the database gave, it was decided
    // before ours arrived (another admin, or an earlier try of this one) - nothing more was written.
    if (now === decided && !databaseAnswered(error as { message?: string; code?: string }))
      return { status: "done", recovered: true, planName: "" };
    if (now === "pending") return { status: "not_done", reason: invoiceErrorMessage(error, null), error };
    return { status: "closed", now, error };
  }
}

export const verifyPaymentProof = async (args: { paymentId: string; unresolved?: boolean }) =>
  withFailureLog(
    "admin.payments.verify",
    args.paymentId,
    await decideProof(args.paymentId, "completed", "verification", !!args.unresolved, async () => (await verifyMemberPaymentSubmission(args)).planName),
  );

export const denyPaymentProof = (args: { paymentId: string; unresolved?: boolean } & DenyReason) => {
  if (!choiceReady(args.choice, "payment_proof")) {
    return Promise.resolve<PaymentActionResult>({ status: "not_done", reason: DENY_REASON_REQUIRED, error: new Error(DENY_REASON_REQUIRED) });
  }
  return decideProof(args.paymentId, "rejected", "decline", !!args.unresolved, async () => {
    await rejectMemberPaymentSubmission(args);
    return "";
  }).then((result) => withFailureLog("admin.payments.deny", args.paymentId, result));
};

/**
 *  `previous` is the
 * last failed attempt: its proof is looked up first, so a payment whose answer was lost is never
 * recorded twice, and the same file is not uploaded again.
 */
export type DeskPaymentInput = RecordMembershipPaymentInput & {
  /** On an invoice: its status on screen - what it still is when nothing reached the database. */
  invoiceStatus?: InvoiceStatus;
};

export async function recordDeskPayment(
  input: DeskPaymentInput,
  previous?: DeskPaymentAttempt | null,
): Promise<PaymentActionResult> {
  return withFailureLog("admin.payments.record", input.invoiceId ?? `${input.userId}|${input.planId}`, await attemptDeskPayment(input, previous));
}

async function attemptDeskPayment(input: DeskPaymentInput, previous?: DeskPaymentAttempt | null): Promise<PaymentActionResult> {
  const unchanged = input.invoiceStatus ? { invoiceStatus: input.invoiceStatus } : {};
  if (isOffline())
    // After a try whose outcome isn't known, offline says nothing new - never "nothing was saved".
    return previous
      ? { status: "unknown", error: new OfflineError("payment"), proofRef: previous.proofRef }
      : offlineResult("payment", { proofRef: null, ...unchanged });
  const planName = input.plans.find((p) => p.id === input.planId)?.name ?? "";

  if (previous) {
    try {
      if (await deskPaymentLanded(previous.proofRef)) return { status: "done", recovered: true, planName };
    } catch (error) {
      return { status: "unknown", error, proofRef: previous.proofRef };
    }
  }

  const problem = deskPaymentProblem(input);
  if (problem) return { status: "not_done", reason: problem, error: new Error(problem), proofRef: previous?.proofRef ?? null, ...unchanged };

  let proofRef: string;
  try {
    proofRef = previous && previous.proofFile === input.proofFile ? previous.proofRef : (await uploadPaymentProof(input.proofFile)).proofRef;
  } catch (error) {
    return { status: "not_done", reason: invoiceErrorMessage(error, null), error, proofRef: null, ...unchanged };
  }

  try {
    return { status: "done", recovered: false, planName: (await recordMembershipPayment({ ...input, proofRef })).planName };
  } catch (error) {
    // A refusal the database answered with rolled the whole call back: nothing landed. Only the
    // invoice is read, to say whether it can still be paid here.
    if (databaseAnswered(error as { message?: string; code?: string })) {
      const reason = invoiceErrorMessage(error, null);
      if (!input.invoiceId) return { status: "not_done", reason, error, proofRef };
      try {
        const invoice = await fetchInvoice(input.invoiceId);
        if (!invoice || !canRecordDeskPayment(invoice.status)) return { status: "closed", now: invoice?.status ?? null, error };
        return { status: "not_done", reason, error, proofRef, invoiceStatus: invoice.status };
      } catch {
        return { status: "not_done", reason, error, proofRef, ...unchanged };
      }
    }
    try {
      if (await deskPaymentLanded(proofRef)) return { status: "done", recovered: true, planName };
      if (!input.invoiceId) return { status: "not_done", reason: invoiceErrorMessage(error, null), error, proofRef };
      const invoice = await fetchInvoice(input.invoiceId);
      if (invoice && canRecordDeskPayment(invoice.status))
        return { status: "not_done", reason: invoiceErrorMessage(error, null), error, proofRef, invoiceStatus: invoice.status };
      return { status: "closed", now: invoice?.status ?? null, error };
    } catch {
      return { status: "unknown", error, proofRef };
    }
  }
}

export type DeskPaymentAttempt = { proofFile: File | null; proofRef: string };

/** The `previous` to hand the next `recordDeskPayment` after `result` (null once settled either way). */
export function nextDeskPaymentAttempt(
  previous: DeskPaymentAttempt | null,
  result: PaymentActionResult,
  proofFile: File | null,
): DeskPaymentAttempt | null {
  if (result.status === "done" || result.status === "closed" || !result.proofRef) return null;
  return result.proofRef === previous?.proofRef ? previous : { proofFile, proofRef: result.proofRef };
}
