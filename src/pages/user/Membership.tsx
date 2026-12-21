import { useRef, useState } from "react";
import { LOAD_SAFETY, PortalLoadFailed, PortalPageLoading } from "@/components/portal/PortalLoadState";
import { loadFailed } from "@/lib/recoveryHelp";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { useAuthContext } from "@/contexts/AuthContext";
import { useMemberContext } from "@/contexts/MemberContext";
import { useIsPortalDesktop } from "@/hooks/usePortalLayout";
import { useMembershipPlans } from "@/hooks/useContent";
import { useAdminWhatsApp } from "@/hooks/useMembership";
import { useInvoiceDownload } from "@/hooks/useInvoiceDownload";
import { useReadNotificationsLinkedTo } from "@/hooks/useMemberNotifications";
import { daysUntil, usePortalMember, usePortalMembership, type PortalMembership } from "@/hooks/useMemberPortal";
import { PAYMENT_METHODS as PAYMENT_METHOD_VALUES, type PaymentMethod } from "@/services/memberships/memberMembershipsService";
import { cancelReasonText, fetchMemberInvoices, latestDenialReason, pendingPayment, sendPaymentProof, type PaymentInvoice, type ProofSendFailure } from "@/services/memberships/invoiceService";
import { reasonWithNote } from "@/lib/cancelReasons";
import { canEditPackageRequest, fetchMyPackageRequests, requestPackage, type PackageRequest } from "@/services/memberships/packageRequestService";
import { EditPackageRequestDialog, memberPackageRequestsKey } from "@/components/portal/EditPackageRequestDialog";
import { packageRequestStatusMeta } from "@/lib/packageRequestStatus";
import { audienceForDob, childrenForPlan, groupPlansForAccount, isKidsPlanAudience, plansForAudience } from "@/lib/packageAudience";
import { useMyFamily, type FamilyRow } from "@/hooks/usePortalProfile";
import { AddChildDialog } from "@/components/portal/AddChildDialog";
import { canUploadProof, estimatedEndDate, invoicePeriodLabel, invoiceStatusMeta, isOpenInvoice } from "@/lib/invoiceStatus";
import { RecoveryBox } from "@/components/shared/RecoveryBox";
import { PAYMENT_METHOD_LABELS, paymentMethodLabel, paymentStatusMeta, paymentStatusKind } from "@/lib/paymentStatus";
import { ADULT_MIN_AGE, getAgeFromDob } from "@/lib/agePolicy";
import { formatIDR, todayJakartaYmd } from "@/lib/format";
import { addDaysYmd, dayMonthYear, daysBetween, jakartaYmd } from "@/lib/portalFormat";
import { academyHelpLink } from "@/lib/recoveryHelp";
import { AlertTriangle, Clock } from "lucide-react";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import {
  StickyActionBar, DateField, PortalAvatar, PresetChips, RowChevron, PageTitle, Chip, DESKTOP_FIELD, Kicker, PHONE_FIELD, PButton, PortalDialog, PortalSelect, PortalSheetDialog, SelectField, PRIMARY_BTN, SECONDARY_BTN, Spinner,
} from "@/components/portal/PortalUI";
import { BottomSheet, DrawnCheck } from "@/components/portal/PortalMotion";
import { beltRingColor, firstNameOf } from "@/components/portal/portalTheme";
import { statusToneColor, type StatusTone } from "@/lib/statusTone";
import { BankAccountRows, useBankAccounts } from "@/components/portal/BankAccounts";
import { bankAccountsSentence, type BankAccount } from "@/lib/bankAccounts";
import { PORTAL_PATHS } from "@/components/portal/portalRoutes";
import { isFreeTrial, isVisitPass } from "@/lib/membershipStatus";
import { heldOf, heldPassChip, heldPassState, validForText, visitsText } from "@/lib/visitPassMember";
import { HeldPackages } from "@/components/portal/HeldPackages";
import { buyVisitPass } from "@/services/memberships/visitPassService";

/**
 * The membership in force, the member's invoices (tagihan), the public plans (`useMembershipPlans`,
 * no free trials - read only) and the payment history.
 *
 * A payment proof is uploaded only against an invoice the academy created
 * (`submit_invoice_payment`): Unpaid or Denied invoices take an upload, nothing else does. Payment
 * statuses keep the project vocabulary (`paymentStatusMeta`), invoice statuses theirs
 * (`invoiceStatusMeta`).
 */

export const MEMBERSHIP_PATHS = {
  plans: `${PORTAL_PATHS.membership}/plans`,
  plan: (id: string) => `${PORTAL_PATHS.membership}/plans/${id}`,
  invoices: `${PORTAL_PATHS.membership}/invoices`,
  invoice: (id: string) => `${PORTAL_PATHS.membership}/invoices/${id}`,
  upload: (invoiceId: string) => `${PORTAL_PATHS.membership}/upload?invoice=${invoiceId}`,
  payments: `${PORTAL_PATHS.membership}/payments`,
  howTo: `${PORTAL_PATHS.membership}/how-to`,
};

const PAYMENT_METHODS: PaymentMethod[] = [...PAYMENT_METHOD_VALUES];
const MAX_FILE_BYTES = 10 * 1024 * 1024;
const ACCEPTED_TYPES = ["image/png", "image/jpeg", "image/jpg", "image/webp", "application/pdf"];

/** How to pay: the bank accounts from Site Settings, else "ask the front desk". */
const payLine = (accounts: BankAccount[]) =>
  accounts.length
    ? `Transfer to ${bankAccountsSentence(accounts)}, or pay at the front desk.`
    : "Transfer the exact price to the academy bank account, or pay at the front desk. Ask the front desk for the account number.";

/** The purchase steps: the academy invoices a plan the member agreed to, the member pays it. */
const howSteps = (accounts: BankAccount[]): [string, string][] => [
  ["Agree on a plan", "Talk to the front desk about the plan that fits how often you train. Available Plans shows every price."],
  ["Get your invoice", "The academy sends you an invoice for that plan. It appears under Membership › Invoices."],
  ["Pay and upload the proof", `${payLine(accounts)} Then open the invoice and upload a photo or PDF of the receipt.`],
  ["Start training", "The academy verifies it, usually within one day. Your plan starts once it is approved."],
];

interface Payment {
  id: string;
  date: string;
  amount: number;
  status: string;
  method: string | null;
  notes: string | null;
  rejectionReason: string | null;
  invoiceId: string | null;
  planName: string;
}

/**
 * The selected member's payments. A child's are the ones a guardian paid for them
 * (`beneficiary_member_id`); the guardian's own are their account's, minus those paid for a child.
 */
function usePayments() {
  const { user } = useAuthContext();
  const { members, activeMember } = useMemberContext();
  const childId = activeMember?.relation === "child" ? activeMember.id : null;
  const childIds = members.filter((m) => m.relation === "child").map((m) => m.id);
  return useQuery({
    queryKey: ["member-dashboard", "payments", user?.id, childId ?? "self", childIds.join(",")],
    enabled: !!user,
    staleTime: 0,
    queryFn: async (): Promise<Payment[]> => {
      let q = supabase
        .from("payment_history")
        .select("id, paid_at, created_at, amount, status, payment_method, notes, rejection_reason, rejection_note, invoice_id, beneficiary_member_id, plan:membership_plans(name)")
        .order("created_at", { ascending: false });
      q = childId ? q.eq("beneficiary_member_id", childId) : q.eq("user_id", user!.id);
      const { data, error } = await q;
      if (error) throw error;
      const rows = ((data as any[]) || []).filter((p) => childId || !childIds.includes(p.beneficiary_member_id));
      return rows.map((p) => ({
        id: p.id,
        date: String(p.paid_at || p.created_at).slice(0, 10),
        amount: Number(p.amount) || 0,
        status: p.status,
        method: p.payment_method,
        notes: p.notes,
        rejectionReason: reasonWithNote(p.rejection_reason, p.rejection_note),
        invoiceId: p.invoice_id ?? null,
        planName: p.plan?.name || "Plan",
      }));
    },
  });
}

const deniedReason = (p: Payment) => p.rejectionReason || p.notes?.match(/Denied:\s*(.+)$/)?.[1]?.trim() || "";

/** The selected member's invoices - a child's are the ones billed for them. */
function useInvoices() {
  const { user } = useAuthContext();
  const { members, activeMember } = useMemberContext();
  const childId = activeMember?.relation === "child" ? activeMember.id : null;
  const childIds = members.filter((m) => m.relation === "child").map((m) => m.id);
  return useQuery({
    queryKey: ["member-dashboard", "invoices", user?.id, childId ?? "self", childIds.join(",")],
    enabled: !!user,
    staleTime: 0,
    queryFn: () => fetchMemberInvoices({ userId: user!.id, childId, childIds }),
  });
}

const payTone = (status: string): StatusTone => paymentStatusMeta(status).tone;

function paymentNote(p: Payment): { text: string; color: string } | null {
  const t = paymentStatusKind(p.status);
  if (t === "denied" || t === "failed") return { text: deniedReason(p) || "The academy could not verify this proof", color: statusToneColor("error") };
  if (t === "waiting") return { text: "Usually verified within one day", color: "#a6a6a6" };
  return null;
}

type Plan = { id: string; name: string; price: number; plan_type: string | null; booking_limit?: number | null; duration_days?: number | null; duration_months: number | null; target_audience: string | null; features: unknown; description: string | null };

// The same reading of target_audience as the database (plan_audience_problem).
const isKidsPlan = (p: Plan) => isKidsPlanAudience(p.target_audience);
const planMeta = (p: Plan) => {
  const audience = isKidsPlan(p) ? `Ages under ${ADULT_MIN_AGE}` : `Ages ${ADULT_MIN_AGE} and over`;
  if (isVisitPass(p)) return `${visitsText(p.booking_limit ?? 1)} · ${validForText(p)} · ${audience}`;
  return audience;
};
const planIncludes = (p: Plan): string[] => {
  const f = typeof p.features === "string" ? (() => { try { return JSON.parse(p.features as string); } catch { return []; } })() : p.features;
  return Array.isArray(f) ? f.map(String) : [];
};

/**
 * The Pending package requests the member can still change (Edit Request). A
 * selected child shows that child's; the account holder sees every one the account made - their own and
 * their children's, a child still waiting for guardian verification included (not in the switcher yet).
 */
function usePackageRequestsToEdit() {
  const { user } = useAuthContext();
  const { activeMember } = useMemberContext();
  const childId = activeMember?.relation === "child" ? activeMember.id : null;
  const query = useQuery({
    queryKey: memberPackageRequestsKey(user?.id),
    enabled: !!user?.id,
    staleTime: 0,
    queryFn: () => fetchMyPackageRequests(user!.id),
  });
  const rows = (query.data ?? []).filter((r) => canEditPackageRequest(r) && (childId ? r.beneficiaryMemberId === childId : true));
  return { query, rows };
}

function useMembershipData() {
  const member = usePortalMember();
  const { user, profile } = useAuthContext();
  const membershipQ = usePortalMembership();
  const plansQ = useMembershipPlans();
  const paymentsQ = usePayments();
  const invoicesQ = useInvoices();
  const requestsToEdit = usePackageRequestsToEdit();
  const { data: whatsapp } = useAdminWhatsApp();
  const allPlans = (plansQ.data as unknown as Plan[]) ?? [];
  // A selected child sees the plans of their age group (a 16–17-year-old child member trains as an
  // adult). The account holder sees their own under "For you" and, as an adult, the kids packages
  // apart under "For your child" - asked for a child through
  // "Who is this for?", never for the parent.
  const groups = member.isChild
    ? { forYou: plansForAudience(allPlans, member.audience), forChild: [] as Plan[] }
    : groupPlansForAccount(allPlans, audienceForDob(member.dob));
  const payments = paymentsQ.data ?? [];
  const pending = payments.find((p) => paymentStatusKind(p.status) === "waiting") ?? null;
  const invoices = invoicesQ.data ?? [];
  const openInvoices = invoices.filter((i) => isOpenInvoice(i.status));
  const waLink = whatsapp ? `https://wa.me/${String(whatsapp).replace(/\D/g, "")}?text=${encodeURIComponent("Hi! I have a question about my membership or payment.")}` : "";
  return {
    member, user, profile, membership: membershipQ.data ?? null, groups, allPlans, payments, pending, waLink, invoices, openInvoices,
    /** Pending package requests the member can still change (Edit Request). */
    requests: requestsToEdit.rows,
    isPending: membershipQ.isPending || plansQ.isPending || paymentsQ.isPending || invoicesQ.isPending || requestsToEdit.query.isPending,
    /** For `loadFailed()` - a failure here would read "no package, no invoices, no requests". */
    queries: [membershipQ, plansQ, paymentsQ, invoicesQ, requestsToEdit.query],
  };
}

type MD = ReturnType<typeof useMembershipData>;

/** Every Membership screen reads the same data, so each one fails the same way, under its own title. */
function MembershipLoadFailed({ d, title, page }: { d: MD; title: string; page: string }) {
  return <PortalLoadFailed title={title} safety={LOAD_SAFETY.membership} page={page} queries={d.queries} />;
}

interface MemView {
  hasPlan: boolean;
  kicker: string;
  chip: string;
  tone: StatusTone;
  name: string;
  showBar: boolean;
  pct: number;
  rows: [string, string][];
  note: string;
  cta: string;
}

export function memView(m: PortalMembership | null, pending: Payment | null, today: string): MemView {
  const current = m ? `${m.plan?.name || "Plan"}${m.end_date ? ` · ends ${dayMonthYear(m.end_date.slice(0, 10))}` : ""}` : "None";
  if (pending) {
    return {
      hasPlan: true, kicker: "New plan", chip: "Waiting for Verification", tone: "warning", name: pending.planName, showBar: false, pct: 0,
      rows: [["Submitted", dayMonthYear(pending.date)], ["Amount", formatIDR(pending.amount)], ["Current plan", current]],
      note: "The academy is checking your payment proof. Your current plan keeps working until it ends.", cta: "Upload another proof",
    };
  }
  if (!m) {
    return { hasPlan: false, kicker: "Membership", chip: "No Membership", tone: "neutral", name: "No Active Membership", showBar: false, pct: 0, rows: [], note: "", cta: "Upload payment proof" };
  }
  const isTrial = isFreeTrial(m.plan);
  const isPass = isVisitPass(m.plan);
  const start = m.start_date ? dayMonthYear(m.start_date.slice(0, 10)) : "—";
  const end = m.end_date ? m.end_date.slice(0, 10) : null;
  const active = m.lifecycle === "active";
  if (isPass) {
    const left = m.bookings_remaining ?? 0;
    const limit = Math.max(left, m.plan?.booking_limit ?? left, 1);
    // A pass is spent or expired, and says which. Visits used up while the date still runs is "All
    // visits used · Valid until …", never "Expired · Ended …". A row the academy closed itself
    // (status expired / inactive) is Expired whatever its visits.
    const state = m.status === "active" ? heldPassState(m, today) : "expired";
    const usable = state === "active";
    const ended = !!end && end < today;
    const expiredOn = ended ? dayMonthYear(end) : null;
    const chip = heldPassChip(state);
    return {
      hasPlan: true, kicker: "Current plan", chip: chip.label, tone: chip.tone, name: m.plan?.name || "Pass",
      showBar: usable, pct: Math.round((left / limit) * 100),
      rows: [
        [isTrial ? "Given by" : "Bought", isTrial ? "Credence Jiu Jitsu" : start],
        ["Visits", usable ? `${left} of ${limit} left` : state === "expired" ? `${visitsText(left)} unused` : "All used"],
        [ended ? "Ended" : "Valid until", end ? dayMonthYear(end) : "No end date"],
      ],
      note: usable
        ? (isTrial ? "A free trial from the academy. It is not sold in the plan list." : "One visit is used each time you book. Cancel more than 4 hours before class and it comes back.")
        : state === "expired"
          ? `This pass ended${expiredOn ? ` on ${expiredOn}` : ""}. Buy a new pass or a plan to keep booking.`
          : isTrial ? "Your free trial visits are used up. Choose a plan to keep training." : "All visits are used. Buy a new pass or a plan to keep booking.",
      cta: usable ? "Renew early" : "Renew",
    };
  }
  const days = end ? Math.max(0, daysUntil(end, today)) : 0;
  const total = m.start_date && end ? Math.max(1, daysBetween(m.start_date.slice(0, 10), end)) : Math.max(1, days);
  // Paid in advance with nothing running today (the shown row is the queued one itself).
  if (active && m.start_date && m.start_date.slice(0, 10) > today) {
    return {
      hasPlan: true, kicker: "Next plan", chip: `Starts ${dayMonthYear(m.start_date.slice(0, 10))}`, tone: "success", name: m.plan?.name || "Membership", showBar: false, pct: 0,
      rows: [["Starts", start], ["Ends", end ? dayMonthYear(end) : "—"]], note: "Your plan is paid and starts on its start date.", cta: "Renew early",
    };
  }
  if (!active) {
    return {
      hasPlan: true, kicker: "Current plan", chip: "Expired", tone: "error", name: m.plan?.name || "Membership", showBar: false, pct: 0,
      rows: [["Started", start], ["Ended", end ? dayMonthYear(end) : "—"]], note: "Renew to book classes again.", cta: "Renew",
    };
  }
  // A renewal paid early waits for this plan to end, then starts on its own.
  const next = m.next?.start_date ? m.next : null;
  const nextStart = next ? dayMonthYear(next.start_date!.slice(0, 10)) : "";
  return {
    hasPlan: true, kicker: "Current plan", chip: "Active", tone: "success", name: m.plan?.name || "Membership", showBar: true, pct: Math.min(100, Math.round((days / total) * 100)),
    rows: [
      ["Started", start], ["Ends", end ? dayMonthYear(end) : "—"], ["Remaining", `${days} ${days === 1 ? "day" : "days"}`],
      ...(next ? [["Next plan", `${next.plan?.name || "Membership"} · from ${nextStart}`] as [string, string]] : []),
    ],
    note: next
      ? `Your ${next.plan?.name || "next plan"} is paid. It starts on ${nextStart}, right after this plan ends.`
      : m.plan?.description || `${days} ${days === 1 ? "day" : "days"} remaining.`,
    cta: "Renew early",
  };
}

const Tick = ({ size = 16, width = 2.5 }: { size?: number; width?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="#8db097" strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" className="mt-px flex-none" aria-hidden><path d="M20 6 9 17l-5-5" /></svg>
);
const Chevron = (_: { size?: number }) => <RowChevron />;
const H1 = ({ children, desktop }: { children: React.ReactNode; desktop: boolean }) => <PageTitle desktop={desktop}>{children}</PageTitle>;

/** One invoice as a tappable row (overview and the Invoices page). */
function InvoiceRow({ invoice, onOpen, desktop }: { invoice: PaymentInvoice; onOpen: () => void; desktop: boolean }) {
  const meta = invoiceStatusMeta(invoice.status);
  return (
    <button
      type="button"
      onClick={onOpen}
      className={cn(
        "flex w-full items-center gap-3 border-0 bg-transparent text-left",
        desktop ? "border-t border-portal-line py-3" : "min-h-16 border-b border-portal-line px-0.5 py-3.5",
      )}
    >
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className={cn("font-semibold text-white", desktop ? "text-[15px]" : "text-[16px]")}>
          {invoice.planName}{invoice.childName ? ` · ${invoice.childName}` : ""}
        </span>
        <span className="text-[13px] text-portal-sub">{invoice.invoiceNumber} · {formatIDR(invoice.amount)}</span>
      </span>
      <Chip tone={invoiceStatusMeta(invoice.status).tone} shape={desktop ? "full" : "md"} className="flex-none">{meta.label}</Chip>
      {!desktop && <Chevron />}
    </button>
  );
}

/**
 * My Membership → **Package Requests**: each Pending request with its chip and **Edit Request**. There is no withdraw: the academy cancels a request the member no longer wants.
 */
function PackageRequestRows({ requests, desktop, onEdit }: { requests: PackageRequest[]; desktop: boolean; onEdit: (r: PackageRequest) => void }) {
  return (
    <>
      {requests.map((r) => {
        const status = packageRequestStatusMeta(r.status);
        const sub = [r.childName ? `For ${firstNameOf(r.childName)}` : null, `Requested ${dayMonthYear(r.createdAt.slice(0, 10))}`].filter(Boolean).join(" · ");
        return (
          <div key={r.id} className="flex items-center gap-3 border-t border-portal-line py-3">
            <span className="flex min-w-0 flex-1 flex-col gap-1">
              <span className="flex flex-wrap items-center gap-2">
                <span className={cn("font-semibold text-white", desktop ? "text-[15px]" : "text-[16px]")}>{r.planName ?? "Package"}</span>
                <Chip tone={status.tone} shape="md" className="flex-none">{status.label}</Chip>
              </span>
              <span className={cn("text-portal-sub", desktop ? "text-[13px]" : "text-[14px]")}>{sub}</span>
            </span>
            <PButton tier="secondary" onClick={() => onEdit(r)} className={cn(SECONDARY_BTN, "min-h-11 whitespace-nowrap px-4 text-[15px]")}>
              Edit Request
            </PButton>
          </div>
        );
      })}
    </>
  );
}

export default function Membership() {
  const desktop = useIsPortalDesktop();
  const navigate = useNavigate();
  const d = useMembershipData();
  const [editing, setEditing] = useState<PackageRequest | null>(null);
  const today = todayJakartaYmd();
  if (loadFailed(d.queries)) return <MembershipLoadFailed d={d} title="Couldn't load your membership" page="Membership" />;
  if (d.isPending) return <PortalPageLoading />;
  const mh = memView(d.membership, d.pending, today);
  // The invoice the member can act on now: upload to it (first time, or again after a denial).
  const payable = d.openInvoices.find((i) => canUploadProof(i.status)) ?? null;
  const editDialog = <EditPackageRequestDialog request={editing} desktop={desktop} onClose={() => setEditing(null)} />;

  if (desktop)
    return (
      <div className="flex flex-col gap-6">
        <H1 desktop>Membership</H1>
        <div className="grid items-start gap-6" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,380px),1fr))" }}>
          <section className="flex flex-col gap-4 rounded-xl border border-[rgba(141,176,151,.35)] bg-[linear-gradient(160deg,rgba(141,176,151,.08),#121212_60%)] p-6">
            <div className="flex items-center justify-between gap-2.5">
              <Kicker>{mh.kicker}</Kicker>
              <Chip tone={mh.tone}>{mh.chip}</Chip>
            </div>
            <span className="text-[30px] font-extrabold">{mh.name}</span>
            {mh.showBar && <div className="h-1.5 overflow-hidden rounded-full bg-portal-line"><div className="h-full bg-portal-sage" style={{ width: `${mh.pct}%` }} /></div>}
            {mh.rows.length > 0 && (
              <div className="border-t border-portal-line">
                {mh.rows.map(([k, v]) => (
                  <div key={k} className="flex justify-between gap-3 border-b border-portal-line py-[11px]"><span className="text-[15px] text-portal-sub">{k}</span><span className="text-[15px] font-semibold">{v}</span></div>
                ))}
              </div>
            )}
            <HeldPackages held={d.membership?.held} />
            <span className="text-[15px] leading-[1.5] text-portal-soft">{mh.hasPlan ? mh.note : "Ask the front desk for an invoice for the plan you want. It appears under Invoices: pay it, upload the payment proof, and the academy verifies it, usually within one day."}</span>
            <div className="flex flex-wrap gap-2.5">
              {payable && (
                <PButton tier="primary" onClick={() => navigate(MEMBERSHIP_PATHS.upload(payable.id))} className={cn(PRIMARY_BTN, "min-h-12 px-6 text-[16px]")}>Upload Payment Proof</PButton>
              )}
              <PButton tier="secondary" onClick={() => navigate(MEMBERSHIP_PATHS.plans)} className={cn(SECONDARY_BTN, "min-h-12 px-5 text-[15px]")}>See all plans</PButton>
            </div>
          </section>
          <div className="flex flex-col gap-6">
            {d.requests.length > 0 && (
              <section className="flex flex-col gap-1 rounded-xl border border-portal-line bg-portal-card p-6">
                <div className="mb-2 flex items-baseline justify-between gap-3">
                  <span className="text-[20px] font-bold">Package Requests</span>
                </div>
                <PackageRequestRows requests={d.requests} desktop onEdit={setEditing} />
              </section>
            )}
            <section className="flex flex-col gap-1 rounded-xl border border-portal-line bg-portal-card p-6">
              <div className="mb-2 flex items-baseline justify-between gap-3">
                <span className="text-[20px] font-bold">Invoices</span>
                <button type="button" onClick={() => navigate(MEMBERSHIP_PATHS.invoices)} className="min-h-9 bg-transparent p-0 text-[15px] font-bold text-portal-sage">See all</button>
              </div>
              {d.openInvoices.slice(0, 3).map((i) => (
                <InvoiceRow key={i.id} invoice={i} desktop onOpen={() => navigate(MEMBERSHIP_PATHS.invoice(i.id))} />
              ))}
              {d.openInvoices.length === 0 && <p className="m-0 border-t border-portal-line py-3 text-[15px] text-portal-sub">No open invoices</p>}
            </section>
            <section className="flex flex-col gap-1 rounded-xl border border-portal-line bg-portal-card p-6">
              <div className="mb-2 flex items-baseline justify-between gap-3">
                <span className="text-[20px] font-bold">Recent payments</span>
                <button type="button" onClick={() => navigate(MEMBERSHIP_PATHS.payments)} className="min-h-9 bg-transparent p-0 text-[15px] font-bold text-portal-sage">See all</button>
              </div>
              {d.payments.slice(0, 3).map((p) => (
                <div key={p.id} className="flex items-center gap-3 border-t border-portal-line py-3">
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5"><span className="text-[15px] font-semibold">{p.planName}</span><span className="text-[13px] text-portal-sub">{dayMonthYear(p.date)} · {formatIDR(p.amount)}</span></span>
                  <Chip tone={payTone(p.status)}>{paymentStatusMeta(p.status).label}</Chip>
                </div>
              ))}
              {d.payments.length === 0 && <p className="m-0 border-t border-portal-line py-3 text-[15px] text-portal-sub">No payment history yet</p>}
            </section>
            <button type="button" data-tier="secondary" onClick={() => navigate(MEMBERSHIP_PATHS.howTo)} className="flex items-center gap-3.5 rounded-xl border border-portal-line bg-portal-card p-6 text-left text-white hover:border-portal-edge-hi">
              <span className="flex h-11 w-11 flex-none items-center justify-center rounded-full bg-[rgba(141,176,151,.12)]">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#8db097" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><circle cx="12" cy="12" r="10" /><path d="M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3M12 17h.01" /></svg>
              </span>
              <span className="flex flex-1 flex-col gap-0.5"><span className="text-[17px] font-semibold">How to purchase</span><span className="text-[14px] text-portal-sub">Transfer, upload the proof, then wait for verification</span></span>
              <Chevron size={18} />
            </button>
          </div>
        </div>
        {editDialog}
      </div>
    );

  const rows: { label: string; onOpen: () => void }[] = [
    { label: "Invoices", onOpen: () => navigate(MEMBERSHIP_PATHS.invoices) },
    { label: "Available Plans", onOpen: () => navigate(MEMBERSHIP_PATHS.plans) },
    { label: "Payment History", onOpen: () => navigate(MEMBERSHIP_PATHS.payments) },
    { label: "How to Purchase", onOpen: () => navigate(MEMBERSHIP_PATHS.howTo) },
  ];
  // The phone shows what decides the next step: when the plan ends and how much is left. The
  // start date only stays when there is no end to show (an expired plan keeps Started + Ended).
  const phoneRows = mh.rows.some(([k]) => k === "Ends") ? mh.rows.filter(([k]) => k !== "Started") : mh.rows;
  return (
    <div className="flex flex-col gap-6">
      <H1 desktop={false}>My Membership</H1>
      {mh.hasPlan ? (
        <div className="flex flex-col gap-3 border-t border-portal-line px-0.5 pt-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[20px] font-semibold leading-[1.25] text-white">{mh.name}</span>
            <Chip tone={mh.tone} shape="md" className="flex-none">{mh.chip}</Chip>
          </div>
          {mh.showBar && (
            <div className="h-1.5 overflow-hidden rounded-full bg-portal-line">
              <div className="h-full rounded-full bg-portal-sage" style={{ width: `${mh.pct}%` }} />
            </div>
          )}
          <div className="h-px bg-portal-line" />
          {phoneRows.map(([k, v]) => (
            <div key={k} className="flex items-center justify-between gap-3"><span className="text-[16px] text-portal-sub">{k}</span><span className="text-right text-[16px] font-bold text-white">{v}</span></div>
          ))}
          <p className="m-0 text-[14px] leading-[1.5] text-portal-sub">{mh.note}</p>
          <HeldPackages held={d.membership?.held} className="pt-1" />
        </div>
      ) : (
        <div className="border-t border-portal-line px-0.5 pt-4">
          <div className="mb-1.5 text-[20px] font-semibold leading-[1.25] text-white">No Active Membership</div>
          <p className="m-0 text-[16px] leading-[1.5] text-portal-sub">Ask the front desk for an invoice for the plan you want. It appears under Invoices: pay it, upload the payment proof, and the academy verifies it, usually within one day.</p>
        </div>
      )}
      {d.openInvoices.length > 0 && (
        <div className="flex flex-col">
          <Kicker>Your invoices</Kicker>
          {d.openInvoices.map((i) => (
            <InvoiceRow key={i.id} invoice={i} desktop={false} onOpen={() => navigate(MEMBERSHIP_PATHS.invoice(i.id))} />
          ))}
        </div>
      )}
      {payable && (
        <PButton tier="primary" onClick={() => navigate(MEMBERSHIP_PATHS.upload(payable.id))} className={cn(PRIMARY_BTN, "min-h-[52px] w-full text-[17px]")}>Upload Payment Proof</PButton>
      )}
      {d.requests.length > 0 && (
        <div className="flex flex-col">
          <Kicker>Package Requests</Kicker>
          <PackageRequestRows requests={d.requests} desktop={false} onEdit={setEditing} />
        </div>
      )}
      <div className="flex flex-col gap-2.5">
        {rows.map((r) => (
          <button key={r.label} type="button" onClick={r.onOpen} className="flex min-h-14 w-full items-center gap-3 border-0 border-b border-portal-line bg-transparent px-0.5 py-3 text-left">
            <span className="min-w-0 flex-1 text-[16px] font-semibold text-white">{r.label}</span>
            <Chevron />
          </button>
        ))}
      </div>
      {d.waLink && (
        <div className="flex flex-col gap-3 rounded-xl border border-[rgba(141,176,151,.3)] bg-[rgba(141,176,151,.08)] p-4">
          <div className="flex flex-col gap-1">
            <span className="text-[17px] font-semibold text-white">Need Help?</span>
            <span className="text-[15px] leading-[1.5] text-portal-sub">Questions about plans or payments? Message the front desk on WhatsApp.</span>
          </div>
          <a href={d.waLink} target="_blank" rel="noopener noreferrer" className="flex min-h-[52px] w-full items-center gap-2 whitespace-nowrap rounded-xl border border-portal-edge bg-portal-card px-4 text-[16px] font-bold text-white no-underline hover:text-white">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#8db097" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z" /></svg>
            Chat on WhatsApp
          </a>
        </div>
      )}
      {editDialog}
    </div>
  );
}

const FOR_CHILD_LINE = `Packages for children under ${ADULT_MIN_AGE}. Ask for one for a child on your account, or add your child first.`;

export function MembershipPlans() {
  const desktop = useIsPortalDesktop();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const d = useMembershipData();
  if (loadFailed(d.queries)) return <MembershipLoadFailed d={d} title="Couldn't load the packages" page="Membership packages" />;
  if (d.isPending) return <PortalPageLoading />;
  const currentId = d.membership?.plan_id;
  // "Choose a package" on Family carries the child (?for=) through to the plan page.
  const forId = params.get("for");
  const open = (id: string) => navigate(forId ? `${MEMBERSHIP_PATHS.plan(id)}?for=${encodeURIComponent(forId)}` : MEMBERSHIP_PATHS.plan(id));
  const { forYou, forChild } = d.groups;
  // Headings only when there are two groups; a child's list or an unknown age is one plain list.
  const grouped = forChild.length > 0;
  const none = forYou.length === 0 && forChild.length === 0;

  if (desktop) {
    const cards = (plans: Plan[]) => (
      <div className="grid gap-4" style={{ gridTemplateColumns: "repeat(auto-fill,minmax(260px,1fr))" }}>
        {plans.map((p) => {
          const cur = p.id === currentId;
          return (
            <div key={p.id} className="flex flex-col gap-3.5 rounded-xl border bg-portal-card p-[22px]" style={{ borderColor: cur ? "rgba(141,176,151,.5)" : "#262626" }}>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[13px] text-portal-sub">{planMeta(p)}</span>
                {cur && <span className="rounded-full border border-[rgba(141,176,151,.3)] bg-[rgba(141,176,151,.10)] px-2 py-0.5 text-[12px] text-portal-sage">Current</span>}
              </div>
              <span className="text-[20px] font-bold">{p.name}</span>
              <span className="text-[28px] font-extrabold">{formatIDR(p.price)}</span>
              <div className="flex flex-1 flex-col gap-2">
                {planIncludes(p).map((i) => <span key={i} className="flex gap-2 text-[14px] leading-[1.5] text-portal-soft"><Tick />{i}</span>)}
              </div>
              <PButton tier="secondary" onClick={() => open(p.id)} className={cn(SECONDARY_BTN, "min-h-11 px-3.5 text-[15px]")}>Details</PButton>
            </div>
          );
        })}
      </div>
    );
    const heading = (title: string, line?: string) => (
      <div className="flex flex-col gap-1">
        <span className="text-[20px] font-bold">{title}</span>
        {line && <span className="text-[15px] text-portal-sub">{line}</span>}
      </div>
    );
    return (
      <div className="flex flex-col gap-6">
        <div className="flex flex-col gap-1.5">
          <H1 desktop>Available plans</H1>
          <span className="text-[15px] text-portal-sub">To start a plan, ask the front desk for an invoice. You pay and upload the proof on that invoice. A Visit Pass you can buy here yourself.</span>
        </div>
        {forYou.length > 0 && (
          <section className="flex flex-col gap-4">
            {grouped && heading("For you")}
            {cards(forYou)}
          </section>
        )}
        {grouped && (
          <section className="flex flex-col gap-4">
            {heading("For your child", FOR_CHILD_LINE)}
            {cards(forChild)}
          </section>
        )}
        {none && <p className="m-0 text-[16px] text-portal-sub">No plans are available right now.</p>}
      </div>
    );
  }

  const rows = (plans: Plan[]) => (
    <div className="flex flex-col gap-2.5">
      {plans.map((p) => (
        <button key={p.id} type="button" onClick={() => open(p.id)} className="flex min-h-16 w-full items-center gap-3 border-0 border-b border-portal-line bg-transparent px-0.5 py-4 text-left">
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="line-clamp-2 text-[17px] font-bold text-white">{p.name}</span>
            <span className="truncate text-[14px] text-portal-sub">{planMeta(p)}</span>
          </div>
          <span className="whitespace-nowrap text-[16px] font-bold text-white">{formatIDR(p.price)}</span>
          <Chevron />
        </button>
      ))}
    </div>
  );
  return (
    <div className="flex flex-col gap-5">
      <H1 desktop={false}>Available Plans</H1>
      {forYou.length > 0 && (
        <section className="flex flex-col gap-1">
          {grouped && <Kicker>For you</Kicker>}
          {rows(forYou)}
        </section>
      )}
      {grouped && (
        <section className="flex flex-col gap-1">
          <Kicker>For your child</Kicker>
          <p className="m-0 text-[14px] leading-[1.5] text-portal-sub">{FOR_CHILD_LINE}</p>
          {rows(forChild)}
        </section>
      )}
      {none && <p className="m-0 text-[16px] text-portal-sub">No plans are available right now.</p>}
    </div>
  );
}

interface ChildChoice {
  id: string;
  name: string;
  photo: string | null;
  belt: string | null;
  dateOfBirth: string | null;
  status: string | null;
}

/** The children on the account (pending ones included) as "Who is this for?" rows. */
const familyChoices = (family: FamilyRow[]): ChildChoice[] =>
  family
    .filter((m) => m.role === "child")
    .map((m) => ({
      id: m.id,
      name: m.full_name || "Your child",
      photo: m.profile_photo_url,
      belt: m.belt_rank,
      dateOfBirth: m.date_of_birth,
      status: m.verification_status,
    }));

/**
 * Buy this pass: a Visit Pass sold to the public is bought here, not requested - the
 * invoice is made at once (`buy_visit_pass`) and the person lands on its payment page. For whoever is
 * selected, or - an adult account holder looking at a kids pass - for a child they guard (verified guardians
 * only; a child still awaiting verification waits for the academy).
 */
function BuyVisitPass({ plan, desktop }: { plan: Plan; desktop: boolean }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { activeMember } = useMemberContext();
  const member = usePortalMember();
  const [params] = useSearchParams();
  const { data: family = [] } = useMyFamily();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);

  const children = childrenForPlan(plan, familyChoices(family));
  const forId = params.get("for");
  const cameForChild = !!forId && children.some((c) => c.id === forId);
  const askWho = !member.isChild && (cameForChild || (isKidsPlan(plan) && audienceForDob(member.dob).audience !== "kids"));
  const picked = children.find((c) => c.id === forId && c.status === "verified") ?? null;
  const busy = !!busyId;

  const buy = async (childId: string | null) => {
    setBusyId(childId ?? "self");
    const result = await buyVisitPass({ planId: plan.id, beneficiaryMemberId: childId });
    setBusyId(null);
    if (result.success === false) {
      toast({ title: "Error", description: result.error, variant: "destructive" });
      return;
    }
    void queryClient.invalidateQueries({ queryKey: ["member-dashboard"] });
    navigate(MEMBERSHIP_PATHS.invoice(result.invoiceId));
  };

  const ownChild = member.isChild ? activeMember?.id ?? null : null;
  const label = picked ? `Buy for ${firstNameOf(picked.name)}` : askWho ? "Buy this pass" : member.isChild ? `Buy for ${member.firstName}` : "Buy this pass";
  const onPress = () => (askWho ? (picked ? buy(picked.id) : setSheetOpen(true)) : buy(ownChild));
  const button = (
    <PButton tier="primary" disabled={busy} onClick={onPress}
      className={cn(PRIMARY_BTN, desktop ? "min-h-12 px-6 text-[16px]" : "min-h-[52px] w-full text-[17px]")}>
      {busy ? "Creating your invoice…" : label}
    </PButton>
  );
  const note = (
    <div className="flex flex-col gap-1.5">
      <p className="m-0 text-[14px] leading-[1.5] text-portal-sub">
        You get your invoice right away. Pay it, upload the proof, and the pass starts once the academy approves it. Nothing is charged now.
      </p>
      {picked && (
        <button type="button" onClick={() => setSheetOpen(true)} className="min-h-11 self-start border-0 bg-transparent p-0 text-left text-[15px] font-bold text-portal-sage">
          Choose another child
        </button>
      )}
    </div>
  );

  const rows = (
    <div className="flex flex-col gap-2">
      {children.length === 0 && (
        <p className="m-0 text-[15px] leading-[1.5] text-portal-sub">No child on your account fits this pass yet. Add your child on the Family page first.</p>
      )}
      {children.map((c) => (
        <div key={c.id} className="flex min-h-16 items-center gap-3 rounded-xl border border-portal-edge bg-portal-bg px-4 py-3">
          <PortalAvatar photo={c.photo} name={c.name} size={40} ring={beltRingColor(c.belt)} fontSize={14} />
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="line-clamp-2 text-[16px] font-bold text-white">{c.name}</span>
            <span className="truncate text-[14px] text-portal-sub">
              {[getAgeFromDob(c.dateOfBirth) != null ? `Age ${getAgeFromDob(c.dateOfBirth)}` : null, c.status === "verified" ? null : "Awaiting verification"].filter(Boolean).join(" · ") || "Your child"}
            </span>
          </div>
          <PButton tier="primary" disabled={busy || c.status !== "verified"} onClick={() => { setSheetOpen(false); void buy(c.id); }}
            className={cn(PRIMARY_BTN, "min-h-11 whitespace-nowrap px-4 text-[15px]")}>
            {busyId === c.id ? "Creating…" : "Buy"}
          </PButton>
        </div>
      ))}
      {children.some((c) => c.status !== "verified") && (
        <p className="m-0 text-[14px] leading-[1.5] text-portal-sub">The academy verifies you as guardian first. Message the front desk if it is taking long.</p>
      )}
    </div>
  );
  const title = (
    <div className="flex flex-col gap-1">
      <span className="text-[22px] font-bold text-white">Who is this for?</span>
      <span className="text-[15px] leading-[1.5] text-portal-sub">{plan.name} · {formatIDR(plan.price)}</span>
    </div>
  );
  const sheet = askWho
    ? desktop ? (
        <PortalDialog open={sheetOpen} onOpenChange={setSheetOpen} width={460} label="Who is this for?" className="gap-4">
          {title}
          {rows}
        </PortalDialog>
      ) : (
        <BottomSheet open={sheetOpen} onClose={() => setSheetOpen(false)} label="Who is this for?" className="gap-4 px-4 pt-2.5 pb-[calc(34px+env(safe-area-inset-bottom))]">
          <div className="h-1 w-10 cursor-grab self-center rounded-full bg-portal-faint" />
          {title}
          {rows}
        </BottomSheet>
      )
    : null;

  if (!desktop) return <>{note}<StickyActionBar>{button}</StickyActionBar>{sheet}</>;
  return <div className="flex flex-col gap-2">{button}{note}{sheet}</div>;
}

/** A Visit Pass sold to the public is bought; any other package is requested and invoiced by the academy. */
function PlanAction({ plan, desktop }: { plan: Plan; desktop: boolean }) {
  return isVisitPass(plan) && !isFreeTrial(plan) ? <BuyVisitPass plan={plan} desktop={desktop} /> : <RequestPackage plan={plan} desktop={desktop} />;
}

/**
 * Request this package: files a package request for whoever is selected - the account holder or a
 * child they manage. The academy turns it into an invoice (or declines or cancels it with a
 * reason); while it waits, the button is **Edit Request** - the package can be changed until the
  * invoice is made.
 *
 * A kids package seen by the account holder - or any package opened from a child's "Choose a
 * package" (?for=) that fits that child - is asked for a child instead (`RequestForChild`).
 */
function RequestPackage({ plan, desktop }: { plan: Plan; desktop: boolean }) {
  const { user } = useAuthContext();
  const { activeMember } = useMemberContext();
  const member = usePortalMember();
  const [params] = useSearchParams();
  const { data: family = [] } = useMyFamily();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<PackageRequest | null>(null);
  const key = memberPackageRequestsKey(user?.id);
  const { data: requests = [] } = useQuery({
    queryKey: key,
    enabled: !!user?.id,
    staleTime: 0,
    queryFn: () => fetchMyPackageRequests(user!.id),
  });
  const childId = member.isChild ? activeMember?.id ?? null : null;
  const pending = requests.find((r) => r.status === "pending" && r.planId === plan.id && (r.beneficiaryMemberId ?? null) === childId);

  const children = familyChoices(family);
  const forId = params.get("for");
  const cameForChild = !!forId && childrenForPlan(plan, children).some((c) => c.id === forId);
  const askWho = !member.isChild && (cameForChild || (isKidsPlan(plan) && audienceForDob(member.dob).audience !== "kids"));
  if (askWho) return <RequestForChild plan={plan} desktop={desktop} requests={requests} children={children} preselect={cameForChild ? forId : null} />;

  const send = async () => {
    if (pending) {
      setEditing(pending);
      return;
    }
    setBusy(true);
    const result = await requestPackage({ planId: plan.id, beneficiaryMemberId: childId });
    setBusy(false);
    if (result.success === false) {
      toast({ title: "Error", description: result.error, variant: "destructive" });
      return;
    }
    toast({ title: "Request sent. The academy will confirm it and send your invoice." });
    void queryClient.invalidateQueries({ queryKey: key });
  };

  const button = (
    <PButton tier={pending ? "secondary" : "primary"} disabled={busy} onClick={send}
      className={cn(pending ? SECONDARY_BTN : PRIMARY_BTN, desktop ? "min-h-12 px-6 text-[16px]" : "min-h-[52px] w-full text-[17px]")}>
      {busy ? "Sending…" : pending ? "Edit Request" : "Request this package"}
    </PButton>
  );
  const note = (
    <p className="m-0 text-[14px] leading-[1.5] text-portal-sub">
      {pending
        ? "Requested — the academy will confirm it and send your invoice under Membership › Invoices. Until then you can change the package."
        : "The academy confirms your request and sends the invoice under Membership › Invoices. Nothing is charged now."}
    </p>
  );
  const editDialog = <EditPackageRequestDialog request={editing} desktop={desktop} onClose={() => setEditing(null)} />;
  // On the phone the button stays pinned above the tab bar; the note stays in the page.
  if (!desktop) return <>{note}<StickyActionBar>{button}</StickyActionBar>{editDialog}</>;
  return <div className="flex flex-col gap-2">{button}{note}{editDialog}</div>;
}

/**
 * "Who is this for?": the parent asks for a package for one of their
 * children - verified or still awaiting verification (the academy verifies the parent before it
 * creates the invoice) - or adds the child first. The request is billed to the parent's account
 * with the child as the beneficiary, exactly like an admin-made child invoice.
 */
function RequestForChild({ plan, desktop, requests, children, preselect }: {
  plan: Plan;
  desktop: boolean;
  requests: PackageRequest[];
  children: ChildChoice[];
  preselect: string | null;
}) {
  const { user } = useAuthContext();
  const queryClient = useQueryClient();
  const [sheetOpen, setSheetOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [editing, setEditing] = useState<PackageRequest | null>(null);
  // A child just added from here is picked for the main button.
  const [added, setAdded] = useState<string | null>(null);
  const fits = childrenForPlan(plan, children);
  const pendingFor = (id: string) => requests.find((r) => r.status === "pending" && r.planId === plan.id && r.beneficiaryMemberId === id);
  const picked = fits.find((c) => c.id === (added ?? preselect)) ?? null;
  const requested = fits.filter((c) => pendingFor(c.id));

  /** Asks for the package for that child; a request already waiting opens Edit Package Request instead. */
  const toggle = async (c: ChildChoice) => {
    const pending = pendingFor(c.id);
    if (pending) {
      setSheetOpen(false);
      setEditing(pending);
      return;
    }
    setBusyId(c.id);
    const result = await requestPackage({ planId: plan.id, beneficiaryMemberId: c.id });
    setBusyId(null);
    if (result.success === false) {
      toast({ title: "Error", description: result.error, variant: "destructive" });
      return;
    }
    toast({ title: `Request sent for ${firstNameOf(c.name)}. The academy will confirm it and send your invoice.` });
    void queryClient.invalidateQueries({ queryKey: memberPackageRequestsKey(user?.id) });
  };

  const statusLine = (c: ChildChoice) => {
    const age = getAgeFromDob(c.dateOfBirth);
    const parts = [age != null ? `Age ${age}` : null, c.status === "verified" ? null : "Awaiting verification", pendingFor(c.id) ? "Requested" : null];
    return parts.filter(Boolean).join(" · ") || "Your child";
  };

  const pickedPending = picked ? pendingFor(picked.id) : undefined;
  const mainLabel = picked
    ? (pickedPending ? "Edit Request" : `Request for ${firstNameOf(picked.name)}`)
    : "Request this package";
  const busy = !!busyId;
  const button = (
    <PButton tier={pickedPending ? "secondary" : "primary"} disabled={busy} onClick={() => (picked ? toggle(picked) : setSheetOpen(true))}
      className={cn(pickedPending ? SECONDARY_BTN : PRIMARY_BTN, desktop ? "min-h-12 px-6 text-[16px]" : "min-h-[52px] w-full text-[17px]")}>
      {busy && picked ? "Sending…" : mainLabel}
    </PButton>
  );
  const note = (
    <div className="flex flex-col gap-1.5">
      <p className="m-0 text-[14px] leading-[1.5] text-portal-sub">
        {requested.length > 0
          ? `Requested for ${requested.map((c) => firstNameOf(c.name)).join(" and ")} — the academy will confirm it and send the invoice to you.`
          : "A package for your child. The invoice comes to you, for your child. Nothing is charged now."}
      </p>
      {picked && (
        <button type="button" onClick={() => setSheetOpen(true)} className="min-h-11 self-start border-0 bg-transparent p-0 text-left text-[15px] font-bold text-portal-sage">
          Choose another child
        </button>
      )}
    </div>
  );

  const rows = (
    <div className="flex flex-col gap-2">
      {fits.length === 0 && (
        <p className="m-0 text-[15px] leading-[1.5] text-portal-sub">No child on your account fits this package yet. Add your child to ask for it.</p>
      )}
      {fits.map((c) => {
        const pending = pendingFor(c.id);
        return (
          <div key={c.id} className="flex min-h-16 items-center gap-3 rounded-xl border border-portal-edge bg-portal-bg px-4 py-3">
            <PortalAvatar photo={c.photo} name={c.name} size={40} ring={beltRingColor(c.belt)} fontSize={14} />
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="line-clamp-2 text-[16px] font-bold text-white">{c.name}</span>
              <span className="truncate text-[14px] text-portal-sub">{statusLine(c)}</span>
            </div>
            <PButton tier={pending ? "secondary" : "primary"} disabled={busy} onClick={() => toggle(c)}
              className={cn(pending ? SECONDARY_BTN : PRIMARY_BTN, "min-h-11 whitespace-nowrap px-4 text-[15px]")}>
              {busyId === c.id ? "Sending…" : pending ? "Edit Request" : "Request"}
            </PButton>
          </div>
        );
      })}
      <button
        type="button"
        onClick={() => { setSheetOpen(false); setAddOpen(true); }}
        className="flex min-h-14 w-full items-center gap-3 rounded-xl border-2 border-dashed border-portal-faint bg-transparent px-4 py-2 text-left"
      >
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#8db097" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M12 5v14M5 12h14" /></svg>
        <span className="text-[16px] font-bold text-portal-sage">Add a child</span>
      </button>
      {fits.some((c) => c.status !== "verified") && (
        <p className="m-0 text-[14px] leading-[1.5] text-portal-sub">The academy verifies you as guardian before it sends the invoice.</p>
      )}
    </div>
  );
  const title = (
    <div className="flex flex-col gap-1">
      <span className="text-[22px] font-bold text-white">Who is this for?</span>
      <span className="text-[15px] leading-[1.5] text-portal-sub">{plan.name} · {formatIDR(plan.price)}</span>
    </div>
  );
  const sheet = desktop ? (
    <PortalDialog open={sheetOpen} onOpenChange={setSheetOpen} width={460} label="Who is this for?" className="gap-4">
      {title}
      {rows}
    </PortalDialog>
  ) : (
    <BottomSheet open={sheetOpen} onClose={() => setSheetOpen(false)} label="Who is this for?" className="gap-4 px-4 pt-2.5 pb-[calc(34px+env(safe-area-inset-bottom))]">
      <div className="h-1 w-10 cursor-grab self-center rounded-full bg-portal-faint" />
      {title}
      {rows}
    </BottomSheet>
  );
  const addChild = <AddChildDialog open={addOpen} onOpenChange={setAddOpen} desktop={desktop} onAdded={setAdded} />;
  const editDialog = <EditPackageRequestDialog request={editing} desktop={desktop} onClose={() => setEditing(null)} />;

  if (!desktop) return <>{note}<StickyActionBar>{button}</StickyActionBar>{sheet}{addChild}{editDialog}</>;
  return <div className="flex flex-col gap-2">{button}{note}{sheet}{addChild}{editDialog}</div>;
}

export function MembershipPlanDetail() {
  const desktop = useIsPortalDesktop();
  const navigate = useNavigate();
  const { id } = useParams();
  const d = useMembershipData();
  const accounts = useBankAccounts();
  if (loadFailed(d.queries)) return <MembershipLoadFailed d={d} title="Couldn't load this package" page="Package details" />;
  if (d.isPending) return <PortalPageLoading />;
  const p = d.allPlans.find((x) => x.id === id);
  if (!p) return <p className="m-0 text-[16px] text-portal-sub">This plan is no longer available.</p>;
  const includes = planIncludes(p);

  if (desktop)
    return (
      <div className="grid items-start gap-6" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,380px),1fr))" }}>
        <section className="flex flex-col gap-4 rounded-xl border border-portal-line bg-portal-card p-6">
          <Kicker>{planMeta(p)}</Kicker>
          <H1 desktop>{p.name}</H1>
          <span className="text-[36px] font-extrabold">{formatIDR(p.price)}</span>
          {includes.length > 0 && (
            <div className="flex flex-col border-t border-portal-line">
              {includes.map((i) => <span key={i} className="flex gap-2.5 border-b border-portal-line py-3 text-[16px]"><Tick size={18} />{i}</span>)}
            </div>
          )}
          {p.description && <p className="m-0 text-[15px] leading-[1.5] text-portal-soft">{p.description}</p>}
          <PlanAction plan={p} desktop />
        </section>
        <section className="flex flex-col gap-3 rounded-xl border border-portal-line bg-portal-card p-6">
          <span className="text-[20px] font-bold">How it works</span>
          {howSteps(accounts).map(([t, s], i) => (
            <div key={t} className="flex gap-3.5 border-t border-portal-line py-3">
              <span className="flex h-7 w-7 flex-none items-center justify-center rounded-full bg-[rgba(141,176,151,.12)] text-[14px] font-bold text-portal-sage">{i + 1}</span>
              <span className="flex flex-col gap-0.5"><span className="text-[16px] font-semibold">{t}</span><span className="text-[14px] leading-[1.5] text-portal-sub">{s}</span></span>
            </div>
          ))}
        </section>
      </div>
    );

  return (
    <div className="flex flex-col gap-5">
      <div>
        <PageTitle desktop={false} topBar>{p.name}</PageTitle>
        <p className="m-0 mt-1.5 text-[16px] text-portal-sub">{planMeta(p)}</p>
        <p className="m-0 mt-2 text-[22px] font-semibold text-white">{formatIDR(p.price)}</p>
      </div>
      {includes.length > 0 && (
        <div className="flex flex-col gap-3 border-t border-portal-line px-0.5 pt-4">
          <Kicker>What it includes</Kicker>
          {includes.map((i) => (
            <div key={i} className="flex items-start gap-2.5"><span className="mt-0.5"><Tick size={20} width={2} /></span><span className="text-[16px] leading-[1.5] text-white">{i}</span></div>
          ))}
        </div>
      )}
      <PlanAction plan={p} desktop={false} />
    </div>
  );
}

// Upload payment proof (against an invoice)

const submissionSchema = z.object({
  paidAt: z.string().min(1, "Enter the transfer date."),
  notes: z.string().max(500, "Notes can be at most 500 characters."),
});

/** What a member reads when the re-check found the proof had arrived after all. */
const PROOF_REACHED_US = "Your proof did reach us — it's waiting for the academy to check it.";

/**
 * The recovery message of a proof that did not (or may not) have gone through - kept on the
 * Upload screen, not a fading toast. Every sentence is only what is known: "still
 * Unpaid" only after the invoice was read or nothing reached the database; otherwise nothing is
 * promised. The server's own wording (`SERVER_INVOICE_MESSAGES`) is the title when it has one.
 */
function proofFailureMessage(result: ProofSendFailure): { title: string; safety: string } {
  if (result.status === "unknown")
    return {
      title: "We couldn't confirm whether your proof reached us",
      safety: "Your bank transfer isn't affected, and your file is still selected. Trying again is safe — if your proof already reached us, this screen will say so.",
    };
  return {
    title: result.reason ?? "It didn't go through",
    safety: `Your invoice is still ${invoiceStatusMeta(result.invoiceStatus).label} — your bank transfer isn't affected, and your file is still selected.`,
  };
}

export function MembershipUpload() {
  const desktop = useIsPortalDesktop();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [params] = useSearchParams();
  const d = useMembershipData();
  const today = todayJakartaYmd();
  const fileRef = useRef<HTMLInputElement>(null);
  const [method, setMethod] = useState<PaymentMethod>("bank_transfer");
  const [paidAt, setPaidAt] = useState(today);
  const [notes, setNotes] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState(false);
  const [error, setError] = useState("");
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState<{ plan: string; amount: number; number: string; recovered: boolean } | null>(null);
  const [failure, setFailure] = useState<ProofSendFailure | null>(null);

  const invoiceId = params.get("invoice") ?? "";
  const invoice = d.invoices.find((i) => i.id === invoiceId) ?? null;

  if (loadFailed(d.queries)) return <MembershipLoadFailed d={d} title="Couldn't load your invoice" page="Upload payment proof" />;
  if (d.isPending) return <PortalPageLoading />;

  // A proof is only ever uploaded against an invoice that is waiting for one.
  if (!sent && (!invoice || !canUploadProof(invoice.status))) {
    return (
      <div className="flex flex-col gap-4">
        <H1 desktop={desktop}>Upload payment proof</H1>
        <p className="m-0 text-[16px] leading-[1.5] text-portal-sub">
          {invoice
            ? `Invoice ${invoice.invoiceNumber} is ${invoiceStatusMeta(invoice.status).label.toLowerCase()} and does not need a payment proof.`
            : "A payment proof is uploaded on one of your invoices. Ask the front desk for an invoice for the plan you want."}
        </p>
        <PButton tier="primary" onClick={() => navigate(MEMBERSHIP_PATHS.invoices)} className={cn(PRIMARY_BTN, "min-h-12 self-start px-6 text-[16px]")}>See my invoices</PButton>
      </div>
    );
  }

  const pick = (f: File | null) => {
    setFailure(null); // its "your file is still selected" no longer holds
    if (!f) { setFile(null); return; }
    if (!ACCEPTED_TYPES.includes(f.type) || f.size > MAX_FILE_BYTES) { setFileError(true); setFile(null); return; }
    setFileError(false);
    setFile(f);
  };
  const forLine = invoice?.childName ? `For ${invoice.childName} · invoice ${invoice.invoiceNumber}` : `Invoice ${invoice?.invoiceNumber ?? ""}`;
  const validate = () => {
    const parsed = submissionSchema.safeParse({ paidAt, notes });
    if (!parsed.success) { setError(parsed.error.issues[0]?.message || "Please check your entries."); return false; }
    if (!file) { setError("Attach your payment proof."); return false; }
    if (paidAt > today) { setError("The transfer date cannot be in the future."); return false; }
    setError("");
    return true;
  };
  // Never throws: every outcome comes back as what is true about the invoice.
  const submit = async () => {
    if (!file || !invoice) return;
    setBusy(true);
    // A failure message stays up while trying again (its button says "Trying again…"), until the new answer replaces it.
    const result = await sendPaymentProof({ invoiceId: invoice.id, invoiceStatus: invoice.status, paymentMethod: method, paidAt, notes, proofFile: file });
    setBusy(false);
    setConfirm(false);
    if (result.status === "not_sent" || result.status === "unknown") { setFailure(result); return; }
    setFailure(null);
    // Sent, or closed meanwhile (the invoice re-reads as Paid or Cancelled and this screen says so).
    void queryClient.invalidateQueries({ queryKey: ["member-dashboard"] });
    // The database has just read this invoice's "Payment not accepted" / "New invoice" - drop their pop-up now.
    void queryClient.invalidateQueries({ queryKey: ["member-notifications"] });
    if (result.status === "closed") return;
    if (desktop) {
      toast({ title: result.recovered ? PROOF_REACHED_US : "Payment proof sent. The academy usually verifies it within one day." });
      navigate(MEMBERSHIP_PATHS.invoice(invoice.id));
    } else {
      setSent({ plan: invoice.planName, amount: invoice.amount, number: invoice.invoiceNumber, recovered: result.recovered });
    }
  };
  const failureBox = failure && invoice && (
    <RecoveryBox
      surface="portal"
      kind="action"
      {...proofFailureMessage(failure)}
      help={{ problem: "my payment proof won't send in the app", page: "Upload payment proof", invoice: invoice.invoiceNumber }}
      onRetry={() => (validate() ? submit() : undefined)}
    />
  );
  const openConfirm = () => { if (validate()) setConfirm(true); };
  const fileInput = <input ref={fileRef} type="file" accept={ACCEPTED_TYPES.join(",")} className="hidden" onChange={(e) => pick(e.target.files?.[0] || null)} />;
  const deniedBefore = invoice ? latestDenialReason(invoice) : null;

  if (desktop) {
    const field = DESKTOP_FIELD;
    return (
      <div className="flex flex-col gap-6">
        <div className="flex flex-col gap-1.5"><H1 desktop>Upload payment proof</H1><span className="text-[15px] text-portal-sub">{forLine}</span></div>
        <div className="grid items-start gap-6" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,380px),1fr))" }}>
          <section className="flex flex-col gap-4 rounded-xl border border-portal-line bg-portal-card p-6">
            <div className="flex flex-col gap-2 rounded-xl bg-portal-raised p-4">
              <div className="flex justify-between gap-3"><span className="text-[15px] text-portal-sub">Package</span><span className="text-right text-[15px] font-semibold">{invoice?.planName}</span></div>
              <div className="flex justify-between gap-3"><span className="text-[15px] text-portal-sub">Amount</span><span className="text-[18px] font-bold">{formatIDR(invoice?.amount ?? 0)}</span></div>
            </div>
            {deniedBefore && <p className="m-0 text-[14px] leading-[1.5] text-portal-danger">Your last proof was declined: {deniedBefore}</p>}
            <div className="grid grid-cols-2 gap-3">
              <div className="flex flex-col gap-1.5">
                <label className="text-[14px] font-bold">Payment method</label>
                <PortalSelect ariaLabel="Payment method" value={method} onChange={(v) => setMethod(v as PaymentMethod)} className={field}
                  options={PAYMENT_METHODS.map((m) => ({ value: m, label: PAYMENT_METHOD_LABELS[m] }))} />
              </div>
              <DateField label="Transfer date" value={paidAt} onChange={setPaidAt} maxDate={today} allowClear={false} field={field} labelClassName="text-[14px] font-bold" />
            </div>
            <div className="flex flex-col gap-1.5">
              <span className="text-[14px] font-bold">Proof of payment</span>
              <label className="relative flex min-h-[150px] cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border border-dashed bg-portal-card p-5 text-center hover:border-portal-sage" style={{ borderColor: file ? "#8db097" : "#4d4d4d" }}>
                <input type="file" accept={ACCEPTED_TYPES.join(",")} onChange={(e) => pick(e.target.files?.[0] || null)} className="absolute h-px w-px opacity-0" />
                <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#8db097" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><path d="m17 8-5-5-5 5M12 3v12" /></svg>
                <span className="text-[16px] font-semibold">{file ? file.name : "Choose a photo or PDF of your receipt"}</span>
                <span className="text-[13px] text-portal-sub">{file ? "Click to choose a different file" : "JPG, PNG, WEBP or PDF · up to 10 MB"}</span>
              </label>
              {fileError && <p className="m-0 text-[14px] text-portal-danger">That file cannot be used. Use a JPG, PNG, WEBP or PDF file of 10 MB or less.</p>}
            </div>
            <div className="flex flex-col gap-1.5">
              <label className="text-[14px] font-bold">Note for the academy (optional)</label>
              <textarea rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} className={cn(field, "min-h-[88px] resize-y px-3.5 py-3")} />
            </div>
            {error && <p role="alert" className="m-0 text-[14px] text-portal-danger">{error}</p>}
            {failureBox}
            <button
              type="button"
              data-tier={file ? "primary" : undefined}
              disabled={!file}
              onClick={openConfirm}
              className="min-h-[52px] whitespace-nowrap rounded-xl px-7 text-[17px] font-bold"
              style={{ background: file ? "#8db097" : "#1f1f1f", color: file ? "#0a0a0a" : "#8a8a8a", cursor: file ? "pointer" : "not-allowed" }}
            >
              Submit payment proof
            </button>
          </section>
          <section className="flex flex-col gap-3.5 rounded-xl border border-portal-line bg-portal-card p-6">
            <span className="text-[20px] font-bold">Transfer to</span>
            <BankAccountRows waLink={d.waLink} />
            <p className="m-0 text-[14px] leading-[1.5] text-portal-sub">The academy checks your proof, usually within one day. Your plan starts once it is approved.</p>
          </section>
        </div>
        <PortalDialog open={confirm} onOpenChange={(o) => !busy && setConfirm(o)} width={460} label="Submit payment proof" className="gap-3.5">
          <span className="text-[24px] font-bold">Submit payment proof?</span>
          <div className="flex flex-col gap-2 rounded-xl bg-portal-raised p-4">
            <div className="flex justify-between gap-3"><span className="text-[15px] text-portal-sub">Invoice</span><span className="text-[15px] font-semibold">{invoice?.invoiceNumber}</span></div>
            <div className="flex justify-between gap-3"><span className="text-[15px] text-portal-sub">Package</span><span className="text-[15px] font-semibold">{invoice?.planName}</span></div>
            <div className="flex justify-between gap-3"><span className="text-[15px] text-portal-sub">Amount</span><span className="text-[15px] font-semibold">{formatIDR(invoice?.amount ?? 0)}</span></div>
            <div className="flex justify-between gap-3"><span className="text-[15px] text-portal-sub">File</span><span className="text-right text-[15px] font-semibold [overflow-wrap:anywhere]">{file?.name}</span></div>
          </div>
          <p className="m-0 text-[14px] text-portal-sub">You can’t book with the new plan until the academy approves it.</p>
          <div className="flex justify-end gap-2.5">
            <PButton tier="secondary" disabled={busy} onClick={() => setConfirm(false)} className={cn(SECONDARY_BTN, "min-h-12 px-5 text-[15px]")}>Cancel</PButton>
            <PButton tier="primary" disabled={busy} onClick={submit} className={cn(PRIMARY_BTN, "min-h-12 px-6 text-[16px]")}>{busy ? "Submitting…" : "Submit"}</PButton>
          </div>
        </PortalDialog>
      </div>
    );
  }

  if (sent)
    return (
      <div className="flex flex-col gap-5">
        <H1 desktop={false}>Upload Payment Proof</H1>
        <div className="flex flex-col gap-4">
          {/* The upload went through: the card pops in, the check draws, then the status lands. */}
          <div className="portal-success-in rounded-xl border p-4" style={{ background: statusToneColor("warning", 0.1), borderColor: statusToneColor("warning", 0.3) }}>
            <div className="mb-2 flex flex-col items-start gap-2">
              <span className="flex items-center gap-2 text-[18px] font-semibold text-white"><DrawnCheck ring size={24} color="#8db097" strokeWidth={2.25} />Proof sent</span>
              <span className="portal-chip-pop"><Chip tone="warning" shape="md">Waiting for Verification</Chip></span>
            </div>
            <p className="m-0 text-[16px] leading-[1.5] text-white">{sent.number} · {sent.plan} · {formatIDR(sent.amount)}</p>
            {sent.recovered && <p className="m-0 mt-1.5 text-[15px] leading-[1.5] text-white">{PROOF_REACHED_US}</p>}
            <p className="m-0 mt-1.5 text-[14px] leading-[1.5] text-portal-sub">The academy checks your transfer and activates the plan, usually within one day. You will get a notification.</p>
          </div>
          <PButton tier="primary" onClick={() => navigate(PORTAL_PATHS.membership)} className={cn(PRIMARY_BTN, "min-h-[52px] w-full text-[17px]")}>Back to Membership</PButton>
        </div>
      </div>
    );

  return (
    <div className="flex flex-col gap-5">
      <H1 desktop={false}>Upload Payment Proof</H1>
      <p className="-mt-2 m-0 text-[15px] text-portal-sub">{forLine}</p>
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-3 border-t border-portal-line px-0.5 pt-4">
          <div className="flex items-center justify-between gap-3"><span className="text-[16px] text-portal-sub">Package</span><span className="text-right text-[16px] font-bold text-white">{invoice?.planName}</span></div>
          <div className="flex items-center justify-between gap-3"><span className="text-[16px] text-portal-sub">Amount</span><span className="text-right text-[16px] font-bold text-white">{formatIDR(invoice?.amount ?? 0)}</span></div>
        </div>
        <div className="flex flex-col gap-2">
          <Kicker>Transfer to</Kicker>
          <BankAccountRows waLink={d.waLink} />
        </div>
        {deniedBefore && <p className="m-0 text-[14px] leading-[1.5] text-portal-danger">Your last proof was declined: {deniedBefore}</p>}
        <div className="flex flex-col gap-1.5">
          <DateField label="Transfer Date" value={paidAt} onChange={setPaidAt} maxDate={today} allowClear={false} />
          <PresetChips label="Transfer date" value={paidAt} onChange={setPaidAt} options={[{ value: today, label: "Today" }, { value: addDaysYmd(today, -1), label: "Yesterday" }]} />
        </div>
        <SelectField label="Payment Method" options={PAYMENT_METHODS.map((m) => ({ value: m, label: PAYMENT_METHOD_LABELS[m] }))} value={method} onChange={(v) => setMethod(v as PaymentMethod)} />
        <div className="flex flex-col gap-1.5">
          <label className="text-[14px] font-bold text-white">Payment Proof</label>
          {file ? (
            <div className="flex items-center gap-3 border-b border-portal-line px-0.5 py-3">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#8db097" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="flex-none" aria-hidden><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><path d="M14 2v6h6" /></svg>
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="truncate text-[16px] font-semibold text-white">{file.name}</span>
                <span className="text-[14px] text-portal-sub">{(file.size / 1024 / 1024).toFixed(1)} MB</span>
              </div>
              <button type="button" onClick={() => { pick(null); if (fileRef.current) fileRef.current.value = ""; }} className="min-h-12 whitespace-nowrap bg-transparent px-3 text-[15px] font-bold text-portal-danger">Remove</button>
            </div>
          ) : (
            <button type="button" onClick={() => fileRef.current?.click()} className="flex min-h-24 w-full flex-col items-center justify-center gap-1.5 rounded-xl border border-portal-edge bg-portal-card text-[16px] font-bold text-white">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#8db097" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M12 17V3M5 10l7-7 7 7M5 21h14" /></svg>
              <span>Choose a file</span>
            </button>
          )}
          {fileInput}
          {fileError && <p data-err="" className="m-0 text-[14px] leading-[1.5] text-portal-danger">That file cannot be used. Use a JPG, PNG, WEBP or PDF file of 10 MB or less.</p>}
          <p className="m-0 text-[14px] leading-[1.5] text-portal-sub">JPG, PNG, WEBP or PDF. Up to 10 MB.</p>
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="up-notes" className="text-[14px] font-bold text-white">Notes (optional)</label>
          <textarea id="up-notes" rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Anything the front desk should know" className={cn(PHONE_FIELD, "resize-y py-3 leading-[1.5]")} />
        </div>
        {error && <p role="alert" className="m-0 text-[14px] text-portal-danger">{error}</p>}
        {failureBox}
        <StickyActionBar>
          <PButton tier="primary" onClick={openConfirm} className={cn(PRIMARY_BTN, "min-h-[52px] w-full text-[17px]")}>Submit Payment Proof</PButton>
        </StickyActionBar>
      </div>
      <PortalSheetDialog
        open={confirm}
        onOpenChange={(o) => !busy && setConfirm(o)}
        label="Submit payment proof"
        actions={
          <>
            <PButton tier="secondary" disabled={busy} onClick={() => setConfirm(false)} className="min-h-[52px] whitespace-nowrap rounded-xl border border-portal-edge bg-portal-card text-[16px] font-bold text-white">Cancel</PButton>
            <PButton tier="primary" disabled={busy} aria-busy={busy} onClick={submit} className={cn(PRIMARY_BTN, "min-h-[52px] text-[16px]")}>{busy ? <><Spinner />Submitting…</> : "Submit"}</PButton>
          </>
        }
      >
        <div className="mb-2.5 text-[24px] font-semibold leading-[1.2]">Submit payment proof</div>
        <p className="m-0 mb-1 text-[16px] font-semibold leading-[1.5] text-white">{invoice?.invoiceNumber} · {invoice?.planName}<br />{formatIDR(invoice?.amount ?? 0)}</p>
        <p className="m-0 mt-2 text-[14px] leading-[1.5] text-portal-sub">Once sent, a payment proof cannot be edited. An admin will verify it.</p>
      </PortalSheetDialog>
    </div>
  );
}

/** The member's invoices: open ones first, then the closed ones. */
export function MembershipInvoices() {
  const desktop = useIsPortalDesktop();
  const navigate = useNavigate();
  const d = useMembershipData();
  if (loadFailed(d.queries)) return <MembershipLoadFailed d={d} title="Couldn't load your invoices" page="Invoices" />;
  if (d.isPending) return <PortalPageLoading />;
  const closed = d.invoices.filter((i) => !isOpenInvoice(i.status));

  const empty = (
    <div className="flex flex-col items-start gap-2 py-6">
      <p className="m-0 text-[16px] font-bold text-white">No invoices yet</p>
      <p className="m-0 text-[15px] leading-[1.5] text-portal-sub">Ask the front desk for an invoice for the plan you want. It will appear here.</p>
    </div>
  );

  const group = (title: string, list: PaymentInvoice[]) =>
    list.length > 0 && (
      <div className="flex flex-col">
        <Kicker>{title}</Kicker>
        {list.map((i) => (
          <InvoiceRow key={i.id} invoice={i} desktop={desktop} onOpen={() => navigate(MEMBERSHIP_PATHS.invoice(i.id))} />
        ))}
      </div>
    );

  return (
    <div className="flex flex-col gap-6">
      <H1 desktop={desktop}>Invoices</H1>
      {d.invoices.length === 0 ? empty : (
        <div className={cn("flex flex-col gap-6", desktop && "rounded-xl border border-portal-line bg-portal-card p-6")}>
          {group("Open", d.openInvoices)}
          {group("Closed", closed)}
        </div>
      )}
    </div>
  );
}

/**
 * Waiting for Verification and Denied as **recovery messages**: what is
 * happening, whether the money is safe, what happens next or the one thing to do, and WhatsApp the
 * academy with the invoice number. The tone is the invoice status's own (`invoiceStatusMeta`).
 */
function InvoiceStateMessage({ invoice }: { invoice: PaymentInvoice }) {
  const { data: whatsapp } = useAdminWhatsApp();
  const denied = invoice.status === "denied";
  const tone = invoiceStatusMeta(invoice.status).tone;
  const forChild = invoice.childName ? ` for ${invoice.childName}` : "";
  const help = academyHelpLink(whatsapp, {
    problem: denied ? `my payment proof${forChild} was declined and I'd like to check what to send` : `my payment proof${forChild} is still waiting for verification`,
    page: "Invoice details",
    invoice: invoice.invoiceNumber,
  });
  const titleId = `invoice-state-${invoice.id}`;
  const Icon = denied ? AlertTriangle : Clock;
  // Without an academy number (none in Site Settings) the help is the front desk, in words.
  const ask = help ? "WhatsApp the academy" : "ask the front desk";
  const line = (text: string, strong = false) => (
    <p className={cn("m-0 leading-[1.5]", strong ? "text-[15px] text-white" : "text-[14px] text-portal-sub")}>{text}</p>
  );

  let lines: React.ReactNode;
  if (denied) {
    const reason = latestDenialReason(invoice);
    lines = (
      <>
        {reason
          ? line(reason, true)
          : line(`The academy didn't give a reason — ${ask} to find out what to send.`, true)}
        {/* Neutral on money: a reason like "the amount does not match" may mean paying the difference. */}
        {line(`Your invoice is still open. Upload a new proof, or ${ask} before paying again.`)}
      </>
    );
  } else {
    const proof = pendingPayment(invoice);
    const sentYmd = proof?.submittedAt ? jakartaYmd(proof.submittedAt) : null;
    // "Usually within one day": past 24 hours the wait is longer than the academy promises.
    const late = !!proof?.submittedAt && Date.now() - Date.parse(proof.submittedAt) > 24 * 60 * 60 * 1000;
    lines = (
      <>
        {line(`${sentYmd ? `We received your payment proof on ${dayMonthYear(sentYmd)}.` : "We received your payment proof."} You don't need to pay or upload again.`, true)}
        {/* Not "your plan starts": a renewal waits for the current plan to end. Not "you'll get a notification": it can be switched off. */}
        {line(`The academy checks it, usually within one day. Once it is approved, this invoice shows ${invoiceStatusMeta("paid").label} and your plan appears under Membership.`)}
        {late
          ? line(`This is taking longer than usual — ${ask}${help ? "; your invoice number is already in the message" : ` with invoice ${invoice.invoiceNumber}`}.`, true)
          : line(`Still waiting after a day? ${help ? "WhatsApp the academy" : "Ask the front desk"}.`)}
      </>
    );
  }

  return (
    <div
      role={denied ? "alert" : "status"}
      aria-labelledby={titleId}
      className="flex flex-col gap-2 rounded-xl border p-4"
      style={{ borderColor: statusToneColor(tone, 0.3), background: statusToneColor(tone, 0.1) }}
    >
      <p id={titleId} className="m-0 flex items-center gap-2 text-[15px] font-bold" style={{ color: statusToneColor(tone) }}>
        <Icon className="h-4 w-4 flex-none" aria-hidden />
        {denied ? "The academy couldn't accept your proof" : "Your proof is with the academy"}
      </p>
      {lines}
      {help && (
        <a href={help} target="_blank" rel="noopener noreferrer" data-tier="secondary" className={cn(SECONDARY_BTN, "mt-1 min-h-12 self-start px-4 text-[15px]")}>
          WhatsApp the academy
        </a>
      )}
    </div>
  );
}

/** One invoice: what it is for, its status and every proof on it, and the upload button when it takes one. */
export function MembershipInvoiceDetail() {
  const desktop = useIsPortalDesktop();
  const navigate = useNavigate();
  const { id } = useParams();
  const d = useMembershipData();
  const { download, isBusy: isDownloading } = useInvoiceDownload();
  useReadNotificationsLinkedTo(id ? MEMBERSHIP_PATHS.invoice(id) : undefined);
  if (loadFailed(d.queries)) return <MembershipLoadFailed d={d} title="Couldn't load this invoice" page="Invoice details" />;
  if (d.isPending) return <PortalPageLoading />;
  const invoice = d.invoices.find((i) => i.id === id);
  if (!invoice) return <p className="m-0 text-[16px] text-portal-sub">This invoice is not available.</p>;

  const meta = invoiceStatusMeta(invoice.status);
  const end = estimatedEndDate(invoice.startDate, invoice.planType, invoice.durationMonths, invoice.durationDays);
  const rows: [string, string][] = [
    ["Invoice", invoice.invoiceNumber],
    ...(invoice.childName ? [["For", invoice.childName] as [string, string]] : []),
    ["Package", invoice.planName],
    ["Price", formatIDR(invoice.amount)],
    ["Start date", dayMonthYear(invoice.startDate)],
    ["Period", `${invoicePeriodLabel(invoice.planType, invoice.durationMonths, { durationDays: invoice.durationDays, visits: invoice.visits })}${invoice.status !== "cancelled" && end ? ` · until about ${dayMonthYear(end)}` : ""}`],
  ];

  const body = (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <span data-portal-title={desktop ? undefined : ""} className={cn("font-extrabold text-white", desktop ? "text-[30px]" : "text-[22px]")}>{invoice.planName}</span>
        <Chip tone={invoiceStatusMeta(invoice.status).tone} shape="md" className="flex-none">{meta.label}</Chip>
      </div>
      <div className="border-t border-portal-line">
        {rows.map(([k, v]) => (
          <div key={k} className="flex justify-between gap-3 border-b border-portal-line py-[11px]">
            <span className="text-[15px] text-portal-sub">{k}</span>
            <span className="text-right text-[15px] font-semibold text-white">{v}</span>
          </div>
        ))}
      </div>
      {invoice.notes && <p className="m-0 text-[15px] leading-[1.5] text-portal-soft">{invoice.notes}</p>}
      {invoice.status === "cancelled" && (
        <div className="rounded-xl border border-portal-edge bg-portal-raised p-4">
          <p className="m-0 text-[15px] font-bold text-white">Invoice cancelled</p>
          <p className="m-0 mt-1 text-[15px] leading-[1.5] text-portal-soft">{cancelReasonText(invoice) || "Cancelled by the academy."}</p>
        </div>
      )}
      {(invoice.status === "waiting_verification" || invoice.status === "denied") && <InvoiceStateMessage invoice={invoice} />}
      {/* The phone has no side column: the accounts sit above the upload while the invoice takes a payment. */}
      {!desktop && canUploadProof(invoice.status) && (
        <div className="flex flex-col gap-2">
          <Kicker>Transfer to</Kicker>
          <BankAccountRows waLink={d.waLink} />
        </div>
      )}
      {canUploadProof(invoice.status) && (
        <PButton tier="primary" onClick={() => navigate(MEMBERSHIP_PATHS.upload(invoice.id))} className={cn(PRIMARY_BTN, desktop ? "min-h-12 self-start px-6 text-[16px]" : "min-h-[52px] w-full text-[17px]")}>
          Upload Payment Proof
        </PButton>
      )}
      {/* The PDF is drawn on the device from this invoice - nothing is stored. */}
      <PButton
        tier="secondary"
        disabled={isDownloading(invoice.id)}
        onClick={() => void download(invoice)}
        className={cn(SECONDARY_BTN, "flex items-center justify-center gap-2", desktop ? "min-h-12 self-start px-6 text-[16px]" : "min-h-[52px] w-full text-[17px]")}
      >
        {isDownloading(invoice.id) && <Spinner />}
        Download Invoice (PDF)
      </PButton>
      {invoice.payments.length > 0 && (
        <div className="flex flex-col">
          <Kicker>Payment proofs</Kicker>
          {invoice.payments.map((p) => (
            <div key={p.id} className="flex items-start gap-3 border-b border-portal-line py-3">
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="text-[15px] font-semibold text-white">{formatIDR(p.amount)} · {paymentMethodLabel(p.paymentMethod)}</span>
                <span className="text-[13px] text-portal-sub">{p.paidAt ? `Paid ${dayMonthYear(p.paidAt.slice(0, 10))}` : ""}</span>
                {p.rejectionReason && <span className="text-[13px] leading-[1.5]" style={{ color: statusToneColor("error") }}>{reasonWithNote(p.rejectionReason, p.rejectionNote)}</span>}
              </span>
              <Chip tone={payTone(p.status)} shape="md" className="flex-none">{paymentStatusMeta(p.status).label}</Chip>
            </div>
          ))}
        </div>
      )}
    </>
  );

  if (desktop)
    return (
      <div className="grid items-start gap-6" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,380px),1fr))" }}>
        <section className="flex flex-col gap-4 rounded-xl border border-portal-line bg-portal-card p-6">{body}</section>
        <section className="flex flex-col gap-3.5 rounded-xl border border-portal-line bg-portal-card p-6">
          <span className="text-[20px] font-bold">Transfer to</span>
          <BankAccountRows waLink={d.waLink} />
        </section>
      </div>
    );

  return <div className="flex flex-col gap-5">{body}</div>;
}

export function MembershipPayments() {
  const desktop = useIsPortalDesktop();
  const navigate = useNavigate();
  const d = useMembershipData();
  if (loadFailed(d.queries)) return <MembershipLoadFailed d={d} title="Couldn't load your payments" page="Payment history" />;
  if (d.isPending) return <PortalPageLoading />;

  if (desktop) {
    const cols = "130px minmax(170px,1fr) 130px 170px 190px minmax(160px,1fr)";
    return (
      <div className="flex flex-col gap-6">
        <H1 desktop>Payment history</H1>
        <div className="overflow-x-auto rounded-xl border border-portal-line bg-portal-card">
          <div className="grid min-w-[980px] gap-4 border-b border-portal-line px-5 py-3 text-[12px] font-bold uppercase tracking-[.06em] text-portal-dim" style={{ gridTemplateColumns: cols }}>
            <span>Date</span><span>Item</span><span>Amount</span><span>Method</span><span>Status</span><span>Note</span>
          </div>
          {d.payments.map((p) => {
            const note = paymentNote(p);
            return (
              <div key={p.id} className="grid min-w-[980px] items-center gap-4 border-b border-portal-line px-5 py-3.5 text-[15px]" style={{ gridTemplateColumns: cols }}>
                <span className="text-portal-soft">{dayMonthYear(p.date)}</span>
                <span className="font-semibold">{p.planName}</span>
                <span className="text-portal-soft">{formatIDR(p.amount)}</span>
                <span className="text-portal-soft">{paymentMethodLabel(p.method)}</span>
                <span><Chip tone={payTone(p.status)}>{paymentStatusMeta(p.status).label}</Chip></span>
                <span className="text-[14px]" style={{ color: note?.color ?? "#a6a6a6" }}>{note?.text ?? ""}</span>
              </div>
            );
          })}
          {d.payments.length === 0 && <p className="m-0 px-5 py-6 text-[15px] text-portal-sub">No payment history yet</p>}
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <H1 desktop={false}>Payment History</H1>
      {d.payments.length > 0 ? (
        <div className="flex flex-col gap-2.5">
          {d.payments.map((p) => {
            const note = paymentNote(p);
            const denied = ["denied", "failed"].includes(paymentStatusKind(p.status));
            return (
              <div key={p.id} className="flex flex-col gap-2.5 border-b border-portal-line px-0.5 py-4">
                <div className="flex items-start gap-3">
                  <div className="flex min-w-0 flex-1 flex-col gap-1">
                    <span className="line-clamp-2 text-[16px] font-semibold leading-[1.3] text-white">{p.planName}</span>
                    <span className="whitespace-nowrap text-[13px] text-portal-sub">{dayMonthYear(p.date)}</span>
                    {note && <span className="text-[13px] leading-[1.5]" style={{ color: note.color }}>{note.text}</span>}
                  </div>
                  <div className="flex flex-none flex-col items-end gap-1.5">
                    <span className="whitespace-nowrap text-[16px] font-semibold leading-[1.3] text-white">{formatIDR(p.amount)}</span>
                    <Chip tone={payTone(p.status)} shape="md" className="leading-[1.3]">{paymentStatusMeta(p.status).label}</Chip>
                  </div>
                </div>
                {denied && p.invoiceId && d.invoices.some((i) => i.id === p.invoiceId && canUploadProof(i.status)) && (
                  <button type="button" onClick={() => navigate(MEMBERSHIP_PATHS.upload(p.invoiceId!))} className="-my-2 flex min-h-11 items-center self-start whitespace-nowrap bg-transparent p-0">
                    <span className="flex h-8 items-center gap-1.5 rounded-md border border-portal-edge px-3 text-[14px] font-semibold text-white">
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#ffffff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><path d="m17 8-5-5-5 5M12 3v12" /></svg>
                      Re-upload proof
                    </span>
                  </button>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <div className="flex flex-col items-center gap-3 px-4 py-8">
          <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#a6a6a6" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><rect x="2" y="5" width="20" height="14" rx="2" /><path d="M2 10h20" /></svg>
          <p className="m-0 text-[16px] font-bold text-white">No payment history yet</p>
        </div>
      )}
    </div>
  );
}

export function MembershipHowTo() {
  const desktop = useIsPortalDesktop();
  const navigate = useNavigate();
  const { data: whatsapp } = useAdminWhatsApp();
  const waLink = whatsapp ? `https://wa.me/${String(whatsapp).replace(/\D/g, "")}` : "";
  const accounts = useBankAccounts();

  if (desktop)
    return (
      <div className="flex flex-col gap-6">
        <H1 desktop>How to purchase</H1>
        <div className="grid gap-4" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(220px,1fr))" }}>
          {howSteps(accounts).map(([t, s], i) => (
            <div key={t} className="flex flex-col gap-2.5 rounded-xl border border-portal-line bg-portal-card p-[22px]">
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-portal-sage text-[16px] font-extrabold text-portal-bg">{i + 1}</span>
              <span className="text-[18px] font-bold">{t}</span>
              <span className="text-[15px] leading-[1.5] text-portal-sub">{s}</span>
            </div>
          ))}
        </div>
        <div className="flex flex-wrap gap-2.5">
          <PButton tier="primary" onClick={() => navigate(MEMBERSHIP_PATHS.plans)} className={cn(PRIMARY_BTN, "min-h-12 px-6 text-[16px]")}>See plans</PButton>
          <PButton tier="secondary" onClick={() => navigate(MEMBERSHIP_PATHS.invoices)} className={cn(SECONDARY_BTN, "min-h-12 px-5 text-[15px]")}>My invoices</PButton>
        </div>
      </div>
    );

  const mobileSteps = [
    "Agree on a plan with the front desk. Available Plans shows every price.",
    "The academy sends you an invoice. Find it under Membership › Invoices.",
    accounts.length ? payLine(accounts) : "Transfer the invoice amount to the academy bank account. Ask the front desk for the account number.",
    "Open the invoice and upload your payment proof.",
    "Wait for the academy to verify it. Your plan starts once it is approved.",
  ];
  return (
    <div className="flex flex-col gap-5">
      <H1 desktop={false}>How to Purchase</H1>
      <div className="flex flex-col gap-3.5 rounded-xl bg-[#89a992] p-4">
        {mobileSteps.map((t, i) => (
          <div key={t} className="flex items-start gap-3">
            <span className="flex h-7 w-7 flex-none items-center justify-center rounded bg-portal-bg text-[15px] font-bold text-[#89a992]">{i + 1}</span>
            <p className="m-0 text-[16px] font-semibold leading-[1.5] text-portal-bg">{t}</p>
          </div>
        ))}
      </div>
      {waLink && (
        <a href={waLink} target="_blank" rel="noopener noreferrer" className="flex min-h-12 w-full items-center justify-center whitespace-nowrap rounded-xl border border-portal-edge bg-portal-card text-[16px] font-bold text-white no-underline hover:text-white">Contact Admin</a>
      )}
    </div>
  );
}
