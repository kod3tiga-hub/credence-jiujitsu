import { Fragment } from "react";
import type { LogEntry } from "./logUtils";
import { getActionColor, getSourceLabel, subjectTarget, getBeltActionColor, parseDetailsObject, getObjectRecord, actionLabel } from "./logUtils";
import { ActorBy } from "./ActorBy";
import { RecordLink } from "@/components/admin/RecordLink";
import { useAccountRecordTarget } from "@/hooks/useAccountRecordTarget";
import { PaymentProofThumbnail } from "@/components/admin/memberships/PaymentProofThumbnail";
import { ProofMiniThumb } from "@/components/admin/memberships/ProofMiniThumb";
import { FORM_LABEL_CLS } from "@/lib/formStyles";
import { cn } from "@/lib/utils";

interface LogRowProps {
  log: LogEntry;
  isExpanded: boolean;
  onToggle: () => void;
  showPaymentProof?: boolean;
  hideUserColumn?: boolean;
  hideIpColumn?: boolean;
}

export default function LogRow({
  log,
  isExpanded,
  onToggle,
  showPaymentProof = false,
  hideUserColumn = false,
  hideIpColumn = false,
}: LogRowProps) {
  const accountTarget = useAccountRecordTarget();
  const baseColCount =
    (showPaymentProof ? 1 : 0) + (hideUserColumn ? 0 : 1) + (hideIpColumn ? 0 : 1) + 5;

  const promotionActions = new Set(["member_promoted", "member_promoted_bulk", "promotion"]);
  const actionBadgeColor = (() => {
    if (promotionActions.has(log.action)) {
      const detailsObj = parseDetailsObject(log.details);
      const afterObj = getObjectRecord(detailsObj?.after ?? null);
      const belt = typeof afterObj?.belt_rank === "string" ? afterObj.belt_rank : "";
      if (belt) return getBeltActionColor(belt);
    }
    return getActionColor(log.action);
  })();

  return (
    <Fragment>
      <tr
        data-help="logs-row"
        className="border-b border-accent/10 hover:bg-muted/20 cursor-pointer"
        onClick={onToggle}
      >
        <td className="p-3 text-xs text-muted-foreground whitespace-nowrap">
          {new Date(log.created_at).toLocaleString()}
        </td>
        <td className="p-3 text-xs">
          <span data-help="logs-source" className="px-2 py-0.5 rounded-full border bg-muted/30 border-border/50 text-muted-foreground text-[10px] font-semibold uppercase tracking-wide">
            {getSourceLabel(log.source)}
          </span>
        </td>
        {!hideUserColumn && (
          <td data-help-private className="p-3 text-sm font-semibold">
            {/* The name opens its page; a click elsewhere on the row still opens the entry. */}
            <RecordLink to={subjectTarget(log.subject, accountTarget)}>{log.user_name}</RecordLink>
          </td>
        )}
        <td data-help="logs-by" className="p-3 text-sm">
          <ActorBy actor={log.actor} />
        </td>
        <td className="p-3">
          <span data-help="logs-action" className={`text-[10px] px-2 py-0.5 rounded-full border font-semibold uppercase tracking-wide ${actionBadgeColor}`}>
            {actionLabel(log)}
          </span>
        </td>
        {/* Long text is cut here and shown whole in the opened row. */}
        <td data-help-private className="p-3 text-sm text-muted-foreground max-w-[320px] break-words">
          <span className="line-clamp-3">{log.message}</span>
        </td>
        {showPaymentProof && (
          <td className="p-3 text-xs text-muted-foreground">
            {log.payment_proof_url ? (
              <ProofMiniThumb value={log.payment_proof_url} />
            ) : (
              "—"
            )}
          </td>
        )}
        {!hideIpColumn && (
          <td className="p-3 text-xs text-muted-foreground">{log.ip_address || "—"}</td>
        )}
      </tr>

      {isExpanded && (
        <tr className="border-b border-accent/10 bg-muted/10">
          <td colSpan={baseColCount} className="p-0">
            <div data-help="logs-details" className="ml-8 mr-3 my-3 rounded-xl border border-border/60 bg-card overflow-hidden">
              <div className="grid gap-0 lg:grid-cols-12">
                <div
                  className={
                    showPaymentProof && log.payment_proof_url
                      ? "lg:col-span-8 space-y-0 divide-y divide-border/40"
                      : "lg:col-span-12 space-y-0 divide-y divide-border/40"
                  }
                >
                  {/* Summary */}
                  <div className="p-4">
                    <p className={cn(FORM_LABEL_CLS, "mb-1.5")}>Summary</p>
                    <p data-help-private className="text-sm text-foreground">{log.message || "—"}</p>
                    <p className="mt-2 flex items-center gap-1.5 text-xs text-muted-foreground">
                      By <ActorBy actor={log.actor} />
                    </p>
                    {/* The record it is about (an invoice, a merch order, a session); plain text when it cannot be opened. */}
                    {log.record && (
                      <p data-help="logs-record" className="mt-1 text-xs text-muted-foreground">
                        About:{" "}
                        <RecordLink to={log.record.target} className="font-semibold text-foreground">{log.record.label}</RecordLink>
                      </p>
                    )}
                  </div>

                  {/* Changes table */}
                  <div data-help="logs-changes" data-help-private>
                    <div className="px-4 py-2.5 bg-muted/30">
                      <p className={FORM_LABEL_CLS}>Changes</p>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-sm min-w-[540px]">
                        <thead className="bg-muted/50">
                          <tr className="border-b border-accent/20">
                            <th className="text-left px-4 py-2 text-xs font-black">Field</th>
                            <th className="text-left px-4 py-2 text-xs font-black">Before</th>
                            <th className="text-left px-4 py-2 text-xs font-black">After</th>
                          </tr>
                        </thead>
                        <tbody>
                          {log.changeRows.length > 0 ? (
                            log.changeRows.map((row, idx) => (
                              <tr key={`${log.id}-change-${idx}`} className="border-b border-accent/10 hover:bg-muted/20">
                                <td className="px-4 py-2 text-xs font-medium text-foreground whitespace-nowrap">
                                  {row.field}
                                </td>
                                <td className="px-4 py-2 text-xs text-muted-foreground whitespace-pre-wrap [overflow-wrap:anywhere]">
                                  {row.before || "—"}
                                </td>
                                <td className="px-4 py-2 text-xs text-emerald-500 whitespace-pre-wrap [overflow-wrap:anywhere]">
                                  {row.after || "—"}
                                </td>
                              </tr>
                            ))
                          ) : (
                            <tr>
                              <td colSpan={3} className="px-4 py-3 text-xs text-muted-foreground">
                                No field-level changes recorded for this activity.
                              </td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>

                {showPaymentProof && log.payment_proof_url && (
                  <div className="lg:col-span-4 border-l border-border/40 p-4">
                    <p className={cn(FORM_LABEL_CLS, "mb-2")}>
                      Payment Proof
                    </p>
                    <PaymentProofThumbnail
                      url={log.payment_proof_url}
                      alt="Payment proof"
                      className="border-border/50 bg-muted/20"
                      imageClassName="h-auto object-cover"
                      pdfFrameClassName="h-80"
                    />
                  </div>
                )}
              </div>
            </div>
          </td>
        </tr>
      )}
    </Fragment>
  );
}
