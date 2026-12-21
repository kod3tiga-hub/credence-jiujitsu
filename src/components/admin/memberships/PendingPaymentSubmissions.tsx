import { StatusChip } from "@/components/shared/StatusChip";
import { RecordLink } from "@/components/admin/RecordLink";
import { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle, FileText, Inbox, Loader2, Maximize2, XCircle } from "lucide-react";
import { PaymentActionFailure, withRecoveredNote } from "@/components/admin/memberships/PaymentActionFailure";
import { PaymentProofThumbnail } from "@/components/admin/memberships/PaymentProofThumbnail";
import { ImageLightbox } from "@/components/shared/ImageLightbox";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import CancelReasonPicker from "@/components/admin/cancelReasons/CancelReasonPicker";
import { useReasonPick } from "@/components/admin/cancelReasons/useReasonPrompt";
import { useAuthContext } from "@/contexts/AuthContext";
import { toast } from "@/hooks/use-toast";
import { formatIDR, parseYmd } from "@/lib/format";
import { isPdfUrl } from "@/lib/paymentProof";
import { paymentMethodLabel } from "@/lib/paymentStatus";
import { MEMBER_SEES_REASON } from "@/lib/cancelReasons";
import {
  denyPaymentProof,
  fetchPendingPaymentSubmissions,
  verifyPaymentProof,
  type PaymentActionFailureResult,
  type PendingPaymentSubmission,
} from "@/services/memberships/memberMembershipsService";
import { PAYMENT_VIEW_QUERY, invalidatePaymentViews } from "@/services/memberships/paymentViews";
import { AdminLoadFailed, AdminSlowLine } from "@/components/admin/AdminLoadState";
import { loadFailed } from "@/lib/recoveryHelp";

const formatTransferDate = (value: string | null) =>
  value
    ? parseYmd(value.slice(0, 10)).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })
    : "—";

const NO_SUBMISSIONS: PendingPaymentSubmission[] = [];
const UTILITY_BTN_CLS = "rounded-xl bg-card border border-border p-2 hover:border-accent/50 transition-colors";

interface PendingPaymentSubmissionsProps {
  /** Called after a verify/deny so the payment ledger refreshes too. */
  onProcessed?: () => void;
}

export default function PendingPaymentSubmissions({ onProcessed }: PendingPaymentSubmissionsProps) {
  const { user, isAdmin } = useAuthContext();
  const queryClient = useQueryClient();
  const [pendingAction, setPendingAction] = useState<
    { type: "verify" | "reject"; submission: PendingPaymentSubmission } | null
  >(null);
  const [isProcessing, setIsProcessing] = useState(false);
  // A failed Verify / Deny stays in the dialog until the next attempt (error recovery).
  const [failure, setFailure] = useState<PaymentActionFailureResult | null>(null);
  const [lightboxSrc, setLightboxSrc] = useState<string | null>(null);

  const submissionsQuery = useQuery({
    queryKey: ["admin", "pending-payment-submissions"],
    queryFn: fetchPendingPaymentSubmissions,
    ...PAYMENT_VIEW_QUERY,
  });
  // `isPending`: offline a first load is paused, not fetching, and must still read as loading.
  const { data: submissions = NO_SUBMISSIONS, isPending: isLoading, refetch } = submissionsQuery;

  // A denial always tells the member why: a reason from the payment-proof list,
  // picked afresh for each proof.
  const denyReason = useReasonPick(
    "payment_proof",
    pendingAction ? `${pendingAction.type}:${pendingAction.submission.id}` : null,
    true,
    pendingAction?.type === "reject",
  );

  const closeDialog = () => {
    setPendingAction(null);
    setFailure(null);
  };

  const handleConfirm = async () => {
    if (!pendingAction || !user?.id) return;
    const { type, submission } = pendingAction;
    setIsProcessing(true);
    setFailure(null);
    try {
      const { choice, note } = denyReason.answer();
      // After an unknown outcome, offline must not claim nothing changed.
      const unresolved = failure?.status === "unknown";
      const result =
        type === "verify"
          ? await verifyPaymentProof({ paymentId: submission.id, unresolved })
          : await denyPaymentProof({ paymentId: submission.id, choice, note, unresolved });
      // Every outcome may have changed something: the list and the payment views read again -
      // not awaited, since a refetch waits for the connection to come back while offline.
      void refetch();
      invalidatePaymentViews(queryClient);
      onProcessed?.();
      if (result.status !== "done") {
        setFailure(result);
        return;
      }
      toast(
        type === "verify"
          ? {
              title: "Payment verified",
              description: withRecoveredNote(
                `The ${result.planName || submission.plan_name || "selected"} membership for ${submission.child_name || submission.member_name} is now active.`,
                result.recovered,
              ),
            }
          : { title: "Submission declined", description: withRecoveredNote(`${submission.member_name} has been notified.`, result.recovered) },
      );
      closeDialog();
    } finally {
      setIsProcessing(false);
    }
  };

  // The dialog keeps showing the last submission while it fades out; cleared at once, it would
  // flash "DECLINE PAYMENT … from undefined" after Verify & Activate.
  const lastAction = useRef(pendingAction);
  if (pendingAction) lastAction.current = pendingAction;
  const shown = pendingAction ?? lastAction.current;

  // A failed load is the recovery box, never "nothing waiting".
  if (loadFailed(submissionsQuery)) {
    return <AdminLoadFailed title="Couldn't load the proofs waiting for verification" queries={[submissionsQuery]} />;
  }
  if (isLoading) {
    return (
      <div className="space-y-3">
        <div className="h-24 animate-pulse rounded-xl bg-muted/30" />
        <AdminSlowLine />
      </div>
    );
  }

  const action = shown?.submission;
  const reasonValid = denyReason.ready;

  return (
    <div data-help="payments-pending" className="rounded-xl bg-muted/30 p-4">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="text-xs font-black tracking-[0.12em] text-foreground">
          WAITING FOR VERIFICATION
          {submissions.length > 0 && (
            <StatusChip tone="warning" className="ml-2 px-2 text-[11px] tracking-normal">
              {submissions.length}
            </StatusChip>
          )}
        </h2>
      </div>

      {submissions.length === 0 ? (
        <div className="flex items-center gap-2 py-4 text-sm text-muted-foreground">
          <Inbox className="h-4 w-4" aria-hidden="true" />
          No payment proofs are waiting for verification.
        </div>
      ) : (
        <div className="space-y-2">
          {submissions.map((s) => (
            <div
              key={s.id}
              data-help="payments-pending-item"
              className="flex flex-col gap-3 rounded-xl border border-border bg-card p-3 lg:flex-row lg:items-center lg:justify-between"
            >
              <div className="min-w-0">
                <p data-help-private className="truncate text-sm font-semibold text-foreground">
                  {s.child_name
                    ? <>For <RecordLink to={{ type: "member", id: s.child_member_id }}>{s.child_name}</RecordLink></>
                    : <RecordLink to={{ type: "member", id: s.user_id }}>{s.member_name}</RecordLink>}
                  {s.child_name && (
                    <span className="font-normal text-muted-foreground">
                      {" · paid by "}<RecordLink to={{ type: "member", id: s.user_id }}>{s.member_name}</RecordLink>
                    </span>
                  )}
                </p>
                <p className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                  {s.invoice_number && <span className="font-semibold text-foreground/80">{s.invoice_number}</span>}
                  {s.previous_denials > 0 && (
                    <StatusChip tone="warning" className="px-2 text-[11px]">
                      Re-uploaded
                    </StatusChip>
                  )}
                </p>
                <p className="text-xs text-muted-foreground">
                  {s.plan_name || "No package selected"} · {formatIDR(s.amount)} ·{" "}
                  {paymentMethodLabel(s.payment_method)} · Transferred {formatTransferDate(s.payment_date)}
                </p>
                {s.notes && <p className="mt-1 text-xs text-foreground/70">{s.notes}</p>}
              </div>

              <div className="flex shrink-0 items-center gap-2">
                {s.payment_proof_url && (
                  <button
                    type="button"
                    onClick={() => setLightboxSrc(s.payment_proof_url)}
                    data-help="payments-view-proof"
                    className={UTILITY_BTN_CLS}
                    aria-label={`View ${s.member_name}'s payment proof${isPdfUrl(s.payment_proof_url) ? " (PDF)" : ""} full screen`}
                  >
                    {isPdfUrl(s.payment_proof_url) ? (
                      <FileText className="h-4 w-4 text-foreground" />
                    ) : (
                      <Maximize2 className="h-4 w-4 text-foreground" />
                    )}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setPendingAction({ type: "reject", submission: s })}
                  data-help="payments-deny"
                  className="flex items-center gap-1.5 rounded-xl border border-destructive/50 bg-card px-3 py-2 text-xs font-semibold text-destructive transition-colors hover:border-destructive hover:bg-destructive hover:text-destructive-foreground"
                >
                  <XCircle className="h-3.5 w-3.5" /> Decline
                </button>
                <button
                  type="button"
                  onClick={() => setPendingAction({ type: "verify", submission: s })}
                  data-help="payments-verify"
                  className="flex items-center gap-1.5 rounded-xl bg-accent px-3 py-2 text-xs font-semibold text-background transition-colors hover:bg-accent/90"
                >
                  <CheckCircle className="h-3.5 w-3.5" /> Verify
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <AlertDialog open={!!pendingAction} onOpenChange={(open) => !open && !isProcessing && closeDialog()}>
        <AlertDialogContent className="max-h-[90vh] max-w-lg overflow-y-auto rounded-3xl sm:rounded-3xl">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-xl font-black tracking-wider">
              <span className="text-muted-foreground/50">
                {shown?.type === "verify" ? "VERIFY" : "DECLINE"}
              </span>{" "}
              <span className="text-foreground">PAYMENT</span>
            </AlertDialogTitle>
            <AlertDialogDescription data-help-private className="text-sm text-foreground/70">
              {shown?.type === "verify"
                ? `Verify the ${formatIDR(action?.amount || 0)} payment from ${action?.member_name}? The ${action?.plan_name || "selected"} membership will be activated immediately${action?.child_name ? ` for ${action.child_name}` : ""}.`
                : `Decline the payment proof from ${action?.member_name}? No membership will be activated and the member receives your reason in a notification.`}
            </AlertDialogDescription>
          </AlertDialogHeader>

          {action?.payment_proof_url && (
            <PaymentProofThumbnail
              url={action.payment_proof_url}
              alt={`Payment proof from ${action.member_name}`}
              onOpenImage={setLightboxSrc}
              imageClassName="max-h-56"
              pdfFrameClassName="h-72"
            />
          )}

          {shown?.type === "reject" && failure?.status !== "closed" && (
            <div className="space-y-4">
              <CancelReasonPicker
                context="payment_proof"
                value={denyReason.pick}
                onChange={denyReason.setPick}
                isAdmin={isAdmin}
                memberLine={MEMBER_SEES_REASON}
                helpPrefix="payments-deny"
                noteId="deny-reason-note"
              />
            </div>
          )}

          {failure && shown && (
            <PaymentActionFailure kind={shown.type === "verify" ? "verify" : "deny"} result={failure} onRetry={handleConfirm} />
          )}

          <AlertDialogFooter className="flex flex-row items-center justify-end gap-2 sm:space-x-0">
            <button
              type="button"
              onClick={closeDialog}
              disabled={isProcessing}
              className="rounded-xl border border-border bg-card px-4 py-2 text-sm font-semibold text-foreground transition-colors hover:border-accent/50 disabled:pointer-events-none disabled:opacity-50"
            >
              {failure?.status === "closed" ? "Close" : "Cancel"}
            </button>
            {failure?.status !== "closed" && (
              <button
                type="button"
                onClick={() => void handleConfirm()}
                data-help="payments-confirm"
                disabled={isProcessing || (shown?.type === "reject" && !reasonValid)}
                className={
                  shown?.type === "verify"
                    ? "flex items-center gap-2 rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-background transition-colors hover:bg-accent/90 disabled:pointer-events-none disabled:opacity-50"
                    : "flex items-center gap-2 rounded-xl bg-destructive px-4 py-2 text-sm font-semibold text-destructive-foreground transition-colors hover:bg-destructive/90 disabled:pointer-events-none disabled:opacity-50"
                }
              >
                {isProcessing && <Loader2 className="h-4 w-4 animate-spin" />}
                {shown?.type === "verify" ? "Verify & Activate" : "Decline Submission"}
              </button>
            )}
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <ImageLightbox
        src={lightboxSrc}
        alt="Payment proof"
        open={!!lightboxSrc}
        onOpenChange={(open) => { if (!open) setLightboxSrc(null); }}
      />
    </div>
  );
}
