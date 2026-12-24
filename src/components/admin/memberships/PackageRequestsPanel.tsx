import { StatusChip } from "@/components/shared/StatusChip";
import { cn } from "@/lib/utils";
import { RecordLink } from "@/components/admin/RecordLink";
import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { usePackageRequestsToUpdate } from "@/hooks/usePackageRequests";
import { Inbox, Loader2 } from "lucide-react";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/hooks/use-toast";
import { useClasses } from "@/hooks/useContent";
import { formatIDR, parseYmd } from "@/lib/format";
import { FORM_LABEL_CLS, FORM_TEXTAREA_CLS, SEGMENTED_GROUP_CLS, SEGMENTED_ITEM_CLS } from "@/lib/formStyles";
import { INVOICE_REASON_MIN, invoiceStatusMeta } from "@/lib/invoiceStatus";
import { MEMBER_SEES_REASON } from "@/lib/cancelReasons";
import { programLabel } from "@/lib/memberProfileFields";
import {
  packageRequestStatusMeta, PACKAGE_REQUEST_UPDATE_STATUSES, type PackageRequestUpdateStatus,
} from "@/lib/packageRequestStatus";
import { STATUS_TONE_NOTE_CLASS } from "@/lib/statusTone";
import {
  canDeclinePackageRequest, cancelPackageRequest, declinePackageRequest, fetchPackageRequestContext,
  packageRequestSourceLabel, type PackageRequest,
} from "@/services/memberships/packageRequestService";
import { invalidatePaymentViews } from "@/services/memberships/paymentViews";
import { useDecideGuardianLink } from "@/hooks/useMemberAttention";
import { canAccessAdminPath } from "@/lib/adminAccess";
import { verifyGuardianConfirm } from "@/lib/guardianLinkStatus";
import { useAuthContext } from "@/contexts/AuthContext";
import { useConfirm } from "@/components/shared/ConfirmDialogProvider";
import CancelReasonPicker from "@/components/admin/cancelReasons/CancelReasonPicker";
import { useReasonPick } from "@/components/admin/cancelReasons/useReasonPrompt";
import PackageRequestInvoiceDialog from "@/components/admin/memberships/PackageRequestInvoiceDialog";

/**
 * Admin → Payments → Package requests: the packages members chose on the registration form or asked
 * for in the portal. **Create Invoice** turns one into an ordinary Unpaid invoice (the member is
 * told, as for any invoice). A Private Class request has no package - follow it up on WhatsApp,
 * then invoice a package or decline it.
 *
 * **Update Status**: **Declined** only while the request is Pending (no invoice yet), or
 * **Cancelled**, which cancels the request's Unpaid / Declined invoice too - hence the panel also
 * lists Approved requests whose invoice is still open.
 *
 * An invoice for a child needs the guardian link verified first (invoice_validate_target): such a
 * row offers **Verify & create invoice** to anyone with the Members grant, and keeps Create Invoice
 * disabled for everyone else. Rejecting a link needs a reason, so it happens on the guardian's
 * Member Detail → Family tab.
 */

const MEMBERS_PATH = "/admin/members";

const day = (iso: string) => parseYmd(iso.slice(0, 10)).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

const askedFor = (r: PackageRequest, classes: Parameters<typeof programLabel>[1]) =>
  r.planName ?? (r.program === "private" ? "Private Class" : programLabel(r.program, classes));

const STATUS_BTN_CLS =
  "rounded-xl border border-border bg-card px-3 py-1.5 text-xs font-semibold text-foreground hover:border-accent/50 whitespace-nowrap transition-colors";

/**
 * `focusId` (`?request=<id>`, Member Detail's Needs attention strip):
 * that request's row is marked and scrolled into view once the list has loaded.
 */
export default function PackageRequestsPanel({ highlight, focusId }: { highlight?: boolean; focusId?: string | null }) {
  const { data: requests = [], isLoading } = usePackageRequestsToUpdate();
  const { data: classes = [] } = useClasses();
  const [approving, setApproving] = useState<PackageRequest | null>(null);
  const [updating, setUpdating] = useState<PackageRequest | null>(null);
  const { isModerator, managedAdminPermissions } = useAuthContext();
  const canVerify = canAccessAdminPath(MEMBERS_PATH, { isModerator, permissions: managedAdminPermissions });
  // Refreshes the payment views (this panel's guardian status) and the family views itself.
  const decide = useDecideGuardianLink();
  const confirm = useConfirm();
  const verifyingLinkId = decide.isPending ? decide.variables?.relationshipId ?? null : null;
  const ids = requests.map((r) => r.id);
  const { data: context = {} } = useQuery({
    queryKey: ["admin", "package-requests", "context", ids.join(",")],
    enabled: ids.length > 0,
    staleTime: 0,
    queryFn: () => fetchPackageRequestContext(ids),
  });

  const verifyAndInvoice = async (request: PackageRequest, relationshipId: string) => {
    const yes = await confirm(verifyGuardianConfirm(request.memberName, request.childName ?? "the child", request));
    if (!yes) return;
    decide.mutate({ relationshipId, status: "verified" }, { onSuccess: () => setApproving(request) });
  };

  const focusLoaded = !!focusId && requests.some((r) => r.id === focusId);
  useEffect(() => {
    if (!focusLoaded) return;
    document.querySelector(`[data-request-id="${focusId}"]`)?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [focusLoaded, focusId]);


  if (isLoading || (requests.length === 0 && !highlight)) return null;

  return (
    <div data-help="invoices-requests" className="rounded-xl bg-muted/30 p-4 space-y-3">
      <div className="flex items-center gap-2">
        <Inbox className="h-4 w-4 text-accent" />
        <p className="text-sm font-black tracking-wider">PACKAGE REQUESTS</p>
        <span className="rounded-full bg-accent/10 px-2 py-0.5 text-xs font-semibold text-accent">{requests.length}</span>
      </div>
      {requests.length === 0 ? (
        <p className="text-sm text-muted-foreground">No package requests waiting.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[900px]">
            <thead className="bg-muted/50">
              <tr className="border-b border-accent/20">
                <th className="text-left p-3 font-black text-xs">Member</th>
                <th className="text-left p-3 font-black text-xs">Asked for</th>
                <th className="text-left p-3 font-black text-xs">From</th>
                <th className="text-left p-3 font-black text-xs">Status</th>
                <th className="text-left p-3 font-black text-xs">Date</th>
                <th className="text-right p-3 font-black text-xs">Actions</th>
              </tr>
            </thead>
            <tbody>
              {requests.map((r) => {
                const ctx = context[r.id];
                const pending = r.status === "pending";
                const guardian = pending && r.beneficiaryMemberId ? ctx?.guardianStatus ?? null : null;
                const waiting = guardian === "pending";
                const rejected = guardian === "rejected";
                const status = packageRequestStatusMeta(r.status);
                return (
                <tr
                  key={r.id}
                  data-request-id={r.id}
                  aria-current={r.id === focusId ? "true" : undefined}
                  className={cn(
                    "border-b border-accent/10 hover:bg-muted/20 align-top",
                    r.id === focusId && "bg-accent/10 shadow-[inset_3px_0_0_hsl(var(--accent))]",
                  )}
                >
                  <td className="p-3 text-sm">
                    <p data-help-private className="font-semibold text-foreground">
                      <RecordLink to={{ type: "member", id: r.userId }}>{r.memberName}</RecordLink>
                    </p>
                    {r.childName && (
                      <p className="text-xs text-muted-foreground">
                        for <RecordLink to={{ type: "member", id: r.beneficiaryMemberId }}>{r.childName}</RecordLink>
                      </p>
                    )}
                    {waiting && (
                      <StatusChip tone="warning" className="mt-1 px-2 text-[11px]">
                        Guardian not verified
                      </StatusChip>
                    )}
                    {rejected && (
                      <StatusChip tone="error" className="mt-1 px-2 text-[11px]">
                        Guardian rejected
                      </StatusChip>
                    )}
                    {r.memberPhone && <p data-help-private className="text-xs text-muted-foreground">{r.memberPhone}</p>}
                  </td>
                  <td className="p-3 text-sm text-muted-foreground">
                    <p className="text-foreground">{askedFor(r, classes)}</p>
                    {r.planPrice != null && <p className="text-xs">{formatIDR(r.planPrice)}</p>}
                    {r.note && <p className="text-xs italic">“{r.note}”</p>}
                  </td>
                  <td className="p-3 text-sm text-muted-foreground">{packageRequestSourceLabel(r.source)}</td>
                  <td className="p-3 text-sm">
                    <StatusChip tone={status.tone} className="px-2 text-[11px]">{status.label}</StatusChip>
                    {r.invoiceNumber && (
                      <p className="mt-1 text-xs text-muted-foreground whitespace-nowrap">
                        {r.invoiceNumber} · {invoiceStatusMeta(r.invoiceStatus).label}
                      </p>
                    )}
                  </td>
                  <td className="p-3 text-sm text-muted-foreground whitespace-nowrap">{day(r.createdAt)}</td>
                  <td className="p-3 text-right">
                    <div className="flex flex-wrap justify-end gap-2">
                      {pending && (waiting && canVerify && ctx?.guardianLinkId ? (
                        <button type="button" data-help="invoices-request-verify-invoice" disabled={decide.isPending} onClick={() => verifyAndInvoice(r, ctx.guardianLinkId!)}
                          className="rounded-xl bg-accent px-3 py-1.5 text-xs font-semibold text-background hover:bg-accent/90 whitespace-nowrap disabled:opacity-50 disabled:pointer-events-none flex items-center gap-1.5">
                          {verifyingLinkId === ctx.guardianLinkId && <Loader2 className="h-3 w-3 animate-spin" />} Verify &amp; create invoice
                        </button>
                      ) : !rejected && (
                        <button type="button" data-help="invoices-request-approve" disabled={waiting} onClick={() => setApproving(r)}
                          className="rounded-xl bg-accent px-3 py-1.5 text-xs font-semibold text-background hover:bg-accent/90 whitespace-nowrap disabled:opacity-40 disabled:pointer-events-none">
                          Create Invoice
                        </button>
                      ))}
                      <button type="button" data-help="invoices-request-status" onClick={() => setUpdating(r)} className={STATUS_BTN_CLS}>
                        Update Status
                      </button>
                    </div>
                    {waiting && (
                      <p className="mt-1.5 text-xs text-muted-foreground">
                        {canVerify
                          ? `Verifies ${r.memberName} as ${r.childName ?? "the child"}’s guardian, then opens the invoice.`
                          : `${r.memberName} must be verified as guardian first — ask an admin with Members access.`}
                      </p>
                    )}
                  </td>
                </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <PackageRequestInvoiceDialog request={approving} beneficiaryDob={approving ? context[approving.id]?.beneficiaryDob : null} onClose={() => setApproving(null)} />
      <UpdateStatusDialog request={updating} classes={classes} onClose={() => setUpdating(null)} />
    </div>
  );
}

const STATUS_CHOICE_LABEL: Record<PackageRequestUpdateStatus, string> = { declined: "Declined", cancelled: "Cancelled" };

/**
 * **Update Request Status** - one dialog for both outcomes: **Declined**
 * asks the decline reason the member reads (at least 5 characters), and is offered only before an
 * invoice exists; **Cancelled** asks a reason from the invoice list or Other, plus a note, and says
 * which invoice goes with it.
 */
export function UpdateStatusDialog({ request, classes, onClose }: {
  request: PackageRequest | null;
  classes: Parameters<typeof programLabel>[1];
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const { isAdmin } = useAuthContext();
  const [status, setStatus] = useState<PackageRequestUpdateStatus | null>(null);
  const [declineReason, setDeclineReason] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const reasonPick = useReasonPick("invoice", `${request?.id}:${status}`, true, !!request && status === "cancelled");
  useEffect(() => { if (request) { setStatus(null); setDeclineReason(""); setError(""); } }, [request]);

  const declinable = !!request && canDeclinePackageRequest(request);
  const ready = status === "declined" ? declineReason.trim().length > 0 : status === "cancelled" ? reasonPick.ready : false;

  const submit = async () => {
    if (!request || !status) return;
    if (status === "declined" && declineReason.trim().length < INVOICE_REASON_MIN) {
      return setError(`Give a reason of at least ${INVOICE_REASON_MIN} characters.`);
    }
    setSaving(true);
    let result: Awaited<ReturnType<typeof declinePackageRequest>>;
    if (status === "declined") {
      result = await declinePackageRequest(request.id, declineReason);
    } else {
      const { choice, note } = reasonPick.answer();
      result = choice ? await cancelPackageRequest(request.id, choice, note) : { success: false, error: "Pick a reason." };
    }
    setSaving(false);
    if (result.success === false) return setError(result.error);
    toast({
      title: status === "declined" ? "Request declined" : "Request cancelled",
      description: status === "cancelled" && request.invoiceNumber
        ? `Invoice ${request.invoiceNumber} was cancelled too. The member has been told why.`
        : "The member has been told why.",
    });
    invalidatePaymentViews(queryClient);
    onClose();
  };

  return (
    <Dialog open={!!request} onOpenChange={(o) => !o && !saving && onClose()}>
      <DialogContent className="max-w-md w-full flex flex-col rounded-3xl sm:rounded-3xl p-0 gap-0 max-h-[90vh] overflow-hidden">
        <DialogHeader className="px-6 pt-6 pb-4 shrink-0">
          <DialogTitle className="text-2xl font-black tracking-wider">
            <span className="text-muted-foreground/50">UPDATE</span> <span className="text-foreground">REQUEST STATUS</span>
          </DialogTitle>
        </DialogHeader>
        {request && (
          <div className="flex-1 overflow-y-auto px-6 pb-5 space-y-5">
            <div className="space-y-1 text-sm">
              <p className="font-semibold text-foreground">
                {request.memberName}{request.childName ? ` for ${request.childName}` : ""}
              </p>
              <p className="text-muted-foreground">
                {askedFor(request, classes)} · {packageRequestStatusMeta(request.status).label}
                {request.invoiceNumber ? ` · ${request.invoiceNumber}` : ""}
              </p>
            </div>

            <div className="space-y-1.5">
              <Label className={FORM_LABEL_CLS}>New status</Label>
              <div className={cn(SEGMENTED_GROUP_CLS, "w-full")} role="group" aria-label="New status" data-help="invoices-request-status-choice">
                {PACKAGE_REQUEST_UPDATE_STATUSES.map((s) => {
                  const off = s === "declined" && !declinable;
                  return (
                    <button
                      key={s}
                      type="button"
                      aria-pressed={status === s}
                      disabled={off || saving}
                      onClick={() => { setStatus(s); setError(""); }}
                      className={cn(SEGMENTED_ITEM_CLS, "flex-1",
                        status === s ? "bg-accent text-background" : "text-muted-foreground hover:text-foreground",
                        off && "opacity-40 pointer-events-none")}
                    >
                      {STATUS_CHOICE_LABEL[s]}
                    </button>
                  );
                })}
              </div>
              {!declinable && (
                <p className="text-[11px] text-muted-foreground">A request that already has an invoice is cancelled, not declined.</p>
              )}
            </div>

            {status === "declined" && (
              <div className="space-y-1.5" data-help="invoices-request-decline-reason">
                <Label htmlFor="request-decline-reason" className={FORM_LABEL_CLS}>Decline reason (shown to the member)</Label>
                <Textarea id="request-decline-reason" className={FORM_TEXTAREA_CLS} rows={3} value={declineReason} onChange={(e) => setDeclineReason(e.target.value)}
                  placeholder="e.g. Arranged with you on WhatsApp — a Private Class is booked directly with the coach" />
              </div>
            )}

            {status === "cancelled" && (
              <div className="space-y-3">
                {request.invoiceNumber && (
                  <p className={STATUS_TONE_NOTE_CLASS.warning}>
                    Invoice {request.invoiceNumber} ({invoiceStatusMeta(request.invoiceStatus).label}) is cancelled with it.
                  </p>
                )}
                <CancelReasonPicker
                  context="invoice"
                  value={reasonPick.pick}
                  onChange={reasonPick.setPick}
                  isAdmin={isAdmin}
                  memberLine={MEMBER_SEES_REASON}
                  helpPrefix="invoices-request-cancel"
                  noteId="request-cancel-note"
                />
              </div>
            )}

            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          </div>
        )}
        <DialogFooter className="flex shrink-0 flex-row items-center justify-end gap-2 border-t border-border/60 px-6 py-4">
          <button type="button" onClick={onClose} disabled={saving} className="rounded-xl bg-card border border-border px-4 py-2 text-sm font-semibold text-foreground hover:border-accent/50 transition-colors">Close</button>
          <button type="button" data-help="invoices-request-status-confirm" onClick={submit} disabled={saving || !ready}
            className="rounded-xl bg-destructive px-4 py-2 text-sm font-semibold text-destructive-foreground hover:bg-destructive/90 transition-colors flex items-center gap-2 disabled:opacity-50 disabled:pointer-events-none">
            {saving && <Loader2 className="h-4 w-4 animate-spin" />} Update Status
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
