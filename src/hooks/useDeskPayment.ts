import { useCallback, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  nextDeskPaymentAttempt,
  recordDeskPayment,
  type DeskPaymentAttempt,
  type DeskPaymentInput,
  type PaymentActionFailureResult,
} from "@/services/memberships/memberMembershipsService";
import { invalidatePaymentViews } from "@/services/memberships/paymentViews";

/**
 * Record Payment from an admin screen. Remembers each member's (and
 * invoice's) last unsettled attempt for as long as the screen is open - closing and reopening the
 * dialog included - so the next try checks that proof first and never records the payment twice.
 * Refreshes the payment views after every outcome and holds the failure the dialog shows.
 */
export function useDeskPayment() {
  const queryClient = useQueryClient();
  const attempts = useRef(new Map<string, DeskPaymentAttempt>());
  const [failure, setFailure] = useState<PaymentActionFailureResult | null>(null);

  const record = useCallback(
    async (input: DeskPaymentInput) => {
      const key = `${input.userId}:${input.invoiceId ?? ""}`;
      const previous = attempts.current.get(key) ?? null;
      setFailure(null);
      const result = await recordDeskPayment(input, previous);
      const next = nextDeskPaymentAttempt(previous, result, input.proofFile);
      if (next) attempts.current.set(key, next);
      else attempts.current.delete(key);
      invalidatePaymentViews(queryClient);
      if (result.status !== "done") setFailure(result);
      return result;
    },
    [queryClient],
  );
  const clearFailure = useCallback(() => setFailure(null), []);

  return { record, failure, clearFailure };
}
