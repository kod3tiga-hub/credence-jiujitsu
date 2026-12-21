import { useEffect, useRef } from "react";
import { Info } from "lucide-react";
import { RecoveryBox } from "@/components/shared/RecoveryBox";
import { invoiceStatusMeta, type InvoiceStatus } from "@/lib/invoiceStatus";
import type { PaymentActionFailureResult } from "@/services/memberships/memberMembershipsService";

export type PaymentActionKind = "record" | "verify" | "deny";

/** Added to the success toast when the answer was lost but reading again showed it had landed. */
export const RECOVERED_NOTE = "The connection was slow, but it went through.";

/** A success toast's description, with `RECOVERED_NOTE` after it when `recovered`. */
export const withRecoveredNote = (description: string | undefined, recovered: boolean): string | undefined =>
  recovered ? (description ? `${description} ${RECOVERED_NOTE}` : RECOVERED_NOTE) : description;

const NOT_DONE_TITLE: Record<PaymentActionKind, string> = {
  record: "The payment wasn't recorded",
  verify: "The payment wasn't verified",
  deny: "The proof wasn't declined",
};
const UNKNOWN_TITLE: Record<PaymentActionKind, string> = {
  record: "Couldn't confirm the payment",
  verify: "Couldn't confirm the verification",
  deny: "Couldn't confirm the decline",
};

function notDoneFact(kind: PaymentActionKind, invoiceStatus?: InvoiceStatus): string {
  if (kind === "verify") return "Nothing changed — the proof is still waiting and no membership was activated.";
  if (kind === "deny") return "Nothing changed — the proof is still waiting and the member wasn't told anything. Your reason is kept.";
  return invoiceStatus
    ? `Nothing was saved — the invoice is still ${invoiceStatusMeta(invoiceStatus).label}. What you entered is kept.`
    : "Nothing was saved — no payment or membership was recorded. What you entered is kept.";
}

/** Decided before this attempt arrived; `now` is the payment status (Verify/Deny) or the invoice status (Record). */
function closedMessage(kind: PaymentActionKind, now: string | null): { title: string; body: string } {
  if (kind === "record") {
    if (now === "paid") return { title: "This invoice is already paid", body: "It was paid while this was open — nothing more was recorded." };
    if (now === "waiting_verification")
      return { title: "The member just sent a proof", body: "A proof arrived while this was open — check it instead. Nothing was recorded here." };
    if (now === "cancelled") return { title: "This invoice was cancelled", body: "It was cancelled while this was open — nothing was recorded." };
    return { title: "This invoice can't be paid here any more", body: "Nothing was recorded." };
  }
  if (now === "completed")
    return { title: "This payment is already verified", body: "It was verified while this was open — the membership is active. Nothing more was changed." };
  if (now === "rejected")
    return { title: "This proof was already declined", body: "It was declined while this was open — no membership was activated. Nothing more was changed." };
  return { title: "This proof is no longer waiting", body: "It was handled while this was open. Nothing more was changed." };
}

/**
 * The words for a failed Record Payment, Verify or Deny. Each says what
 * happened and whether anything was recorded - "nothing was saved" only when the database was
 * read again and said so.
 */
export function paymentActionMessage(kind: PaymentActionKind, result: PaymentActionFailureResult): { title: string; body: string } {
  if (result.status === "closed") return closedMessage(kind, result.now);
  if (result.status === "unknown")
    return {
      title: UNKNOWN_TITLE[kind],
      body: `The connection dropped before the answer came back, so it isn't known yet whether it went through. ${
        kind === "record" ? "Try again checks first — it won't record the payment twice." : "Try again is safe — a proof can only be decided once."
      }`,
    };
  const fact = notDoneFact(kind, result.invoiceStatus);
  return { title: NOT_DONE_TITLE[kind], body: result.reason ? `${result.reason} ${fact}` : fact };
}

/**
 * A failed payment action's message, kept inside its dialog until the next attempt:
 * `RecoveryBox` with Try again and Copy details for the developer, or - when it was decided before
 * this attempt arrived - a plain notice, since trying again has nothing left to do.
 */
export function PaymentActionFailure({
  kind,
  result,
  onRetry,
}: {
  kind: PaymentActionKind;
  result: PaymentActionFailureResult;
  onRetry: () => unknown;
}) {
  const ref = useRef<HTMLDivElement>(null);
  // The dialog body scrolls; the message must not sit unseen below the fold.
  useEffect(() => {
    ref.current?.scrollIntoView?.({ block: "nearest" });
  }, [result]);

  const { title, body } = paymentActionMessage(kind, result);
  return (
    <div ref={ref}>
      {result.status === "closed" ? (
        <div role="status" className="flex gap-3 rounded-xl border border-border bg-card p-4 text-foreground">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-muted">
            <Info className="h-4 w-4 text-foreground/70" aria-hidden />
          </span>
          <div className="space-y-1">
            <p className="text-sm font-bold">{title}</p>
            <p className="text-sm leading-relaxed text-foreground/70">{body}</p>
          </div>
        </div>
      ) : (
        <RecoveryBox surface="admin" kind="action" title={title} safety={body} onRetry={onRetry} error={result.error} />
      )}
    </div>
  );
}
