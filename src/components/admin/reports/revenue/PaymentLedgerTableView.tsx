import { cn } from "@/lib/utils";
import { formatIDR } from "@/lib/format";
import type { PaymentLedger } from "./paymentLedgerData";
import { paymentStatusMeta } from "@/lib/paymentStatus";
import { StatusChip } from "@/components/shared/StatusChip";
import { RECORD_ROW_CLS, RecordRowLink, useRecordPathResolver } from "@/components/admin/RecordLink";
import {
  isMerchPayment,
  ledgerRecordTarget,
  methodLabel,
  paymentItemLabel,
  resolveTransactionType,
  TRANSACTION_TYPE_LABELS,
  type TransactionType,
} from "./revenueReportSelectors";

const TYPE_CHIP: Record<TransactionType, string> = {
  standard: "bg-muted text-muted-foreground",
  unknown_package: "bg-white/[0.04] text-muted-foreground/60",
  merch: "bg-muted text-muted-foreground",
};

interface Props {
  rows: PaymentLedger[];
  /** Payment ids whose proof was edited after upload - drives the "Edited" proof chip. */
  proofEditedIds?: Set<string>;
  /** Compact preview: drops the email subline, Proof and Status columns. */
  compact?: boolean;
}

/** Each row opens its record (`ledgerRecordTarget()`): the merch order, else the member who paid. */
export default function PaymentLedgerTableView({ rows, proofEditedIds, compact = false }: Props) {
  const colCount = compact ? 6 : 8;
  const pathOf = useRecordPathResolver();

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[900px]">
        <thead className="bg-muted/50 sticky top-0 z-10">
          <tr className="border-b border-accent/20">
            <th className="text-left p-3 font-black text-xs">Member</th>
            <th className="text-left p-3 font-black text-xs">Package</th>
            <th className="text-left p-3 font-black text-xs">Type</th>
            <th className="text-right p-3 font-black text-xs">Amount</th>
            <th className="text-left p-3 font-black text-xs">Method</th>
            <th className="text-left p-3 font-black text-xs">Date</th>
            {!compact && <th className="text-left p-3 font-black text-xs">Proof</th>}
            {!compact && <th className="text-left p-3 font-black text-xs">Status</th>}
          </tr>
        </thead>
        <tbody>
          {rows.map((p) => {
            const txType = resolveTransactionType(p);
            const proofEdited = proofEditedIds?.has(p.id);
            const hasProof = Boolean(p.payment_proof_url);
            const target = ledgerRecordTarget(p);
            return (
              <tr
                key={p.id}
                className={cn("border-b border-accent/10 hover:bg-muted/20", pathOf(target) && RECORD_ROW_CLS)}
              >
                <td data-help-private className="p-3">
                  <p className="font-semibold text-sm">
                    <RecordRowLink to={target}>{p.user?.full_name || "Unknown"}</RecordRowLink>
                  </p>
                  {!compact && <p className="text-xs text-muted-foreground">{p.user?.email || "—"}</p>}
                </td>
                <td className="p-3">
                  <span className="text-xs px-2 py-0.5 rounded-lg bg-accent/10 text-accent whitespace-nowrap">{paymentItemLabel(p)}</span>
                </td>
                <td className="p-3">
                  <span className={cn("text-xs px-2 py-0.5 rounded-lg whitespace-nowrap", TYPE_CHIP[txType])}>
                    {TRANSACTION_TYPE_LABELS[txType]}
                  </span>
                </td>
                <td className="p-3 text-sm font-bold text-accent text-right tabular-nums">{formatIDR(p.amount)}</td>
                <td className="p-3 text-sm capitalize text-muted-foreground whitespace-nowrap">{methodLabel(p.payment_method || "unknown")}</td>
                <td className="p-3 text-xs text-muted-foreground whitespace-nowrap">
                  {new Date(p.paid_at || p.created_at).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}
                </td>
                {!compact && (
                  <td className="p-3">
                    {/* A merch proof is checked in the order inbox, not here. */}
                    {isMerchPayment(p) ? (
                      <span className="text-xs text-muted-foreground/50">—</span>
                    ) : proofEdited ? (
                      <StatusChip tone="warning">Edited</StatusChip>
                    ) : hasProof ? (
                      <StatusChip tone="success">Proof</StatusChip>
                    ) : (
                      <StatusChip tone="error">Missing</StatusChip>
                    )}
                  </td>
                )}
                {!compact && (
                  <td className="p-3">
                    {/* The house labels (Completed / Waiting for Verification / Denied), never the raw value. */}
                    <StatusChip tone={paymentStatusMeta(p.status).tone}>{paymentStatusMeta(p.status).label}</StatusChip>
                  </td>
                )}
              </tr>
            );
          })}
          {rows.length === 0 && (
            <tr>
              <td colSpan={colCount} className="text-center py-10 text-sm text-muted-foreground">No payments found for the selected filters.</td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
