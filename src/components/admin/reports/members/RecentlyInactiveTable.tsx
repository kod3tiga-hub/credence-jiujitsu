import { StatusChip } from "@/components/shared/StatusChip";
import type { StatusTone } from "@/lib/statusTone";
import { beltDotBackground } from "@/lib/beltUtils";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import ReportCardTitle from "@/components/admin/reports/ReportCardTitle";
import { RECORD_ROW_CLS, RecordRowLink, useRecordPathResolver } from "@/components/admin/RecordLink";
import { FROM_REPORT_STATE } from "@/lib/recordLinks";
import { cn } from "@/lib/utils";
import WhatsAppButton from "@/components/admin/reports/WhatsAppButton";
import { followUpMessage } from "@/lib/whatsapp";

type RecentlyInactiveRow = {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  /** Set for a child: the guardian the phone belongs to. */
  guardianName?: string | null;
  belt: string;
  endDate: string | null;
  statusLabel: string;
  statusTone: StatusTone;
  inactiveSinceDays: number | null;
};

type RecentlyInactiveTableProps = {
  rows: RecentlyInactiveRow[];
  /** When provided, the title opens the full list (preview mode). */
  onShowMore?: () => void;
  formatDate: (value: string | null) => string;
};


export default function RecentlyInactiveTable({ rows, onShowMore, formatDate }: RecentlyInactiveTableProps) {
  const pathOf = useRecordPathResolver();
  return (
    <div data-help="report-inactive-table" className="bg-card rounded-xl overflow-hidden">
      <div className="flex items-center justify-between gap-2 px-5 py-4 border-b border-white/[0.06]">
        <ReportCardTitle className="text-base font-black tracking-wide text-foreground" data-help="report-inactive-more" onShowMore={onShowMore}>RECENTLY INACTIVE / EXPIRED</ReportCardTitle>
        <div className="flex items-center gap-3">
          <span className="text-xs text-muted-foreground">Status no longer active</span>
        </div>
      </div>

      {rows.length > 0 ? (
          <div
            className="overflow-x-auto
              [&::-webkit-scrollbar]:h-1.5
              [&::-webkit-scrollbar-track]:bg-transparent
              [&::-webkit-scrollbar-thumb]:bg-sage/40
              [&::-webkit-scrollbar-thumb]:rounded-full
              [&::-webkit-scrollbar-thumb]:hover:bg-sage/70"
            style={{ scrollbarWidth: "thin", scrollbarColor: "hsl(var(--sage) / 0.4) transparent" }}
          >
            <table className="w-full min-w-[880px]">
              <thead className="bg-muted/50 sticky top-0 z-10">
                <tr className="border-b border-accent/20">
                  <th className="text-left p-3 font-black text-xs whitespace-nowrap">Member</th>
                  <th className="text-left p-3 font-black text-xs whitespace-nowrap">Contact</th>
                  <th className="text-left p-3 font-black text-xs whitespace-nowrap">Belt</th>
                  <th className="text-left p-3 font-black text-xs whitespace-nowrap">Last end date</th>
                  <th className="text-left p-3 font-black text-xs whitespace-nowrap">Status</th>
                  <th className="text-right p-3 font-black text-xs whitespace-nowrap">Inactive since</th>
                  <th className="text-left p-3 font-black text-xs whitespace-nowrap">Follow up</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((item) => (
                  <Tooltip key={`inactive-member-${item.id}`} delayDuration={400}>
                    <TooltipTrigger asChild>
                      <tr data-help="report-inactive-row" className={cn("border-b border-accent/10", pathOf({ type: "member", id: item.id }) && RECORD_ROW_CLS)}>
                        <td data-help-private className="p-3">
                          <p className="text-sm font-bold truncate max-w-[160px]">
                            <RecordRowLink to={{ type: "member", id: item.id }} state={FROM_REPORT_STATE}>{item.name}</RecordRowLink>
                          </p>
                          <p className="text-[11px] text-muted-foreground/50 font-mono">{item.id.slice(0, 8)}</p>
                        </td>
                        <td data-help-private className="p-3">
                          <div className="text-xs leading-5">
                            <p className="truncate max-w-[180px]">{item.email || "—"}</p>
                            <p className="text-muted-foreground">{item.phone || "—"}</p>
                          </div>
                        </td>
                        <td className="p-3 whitespace-nowrap">
                          <span className="inline-flex items-center gap-2 text-sm text-muted-foreground">
                            <span className="w-2.5 h-2.5 rounded-full border border-white/20 shrink-0" style={{ background: beltDotBackground(item.belt) }} />
                            {item.belt}
                          </span>
                        </td>
                        <td className="p-3 text-sm text-muted-foreground whitespace-nowrap tabular-nums">{formatDate(item.endDate)}</td>
                        <td className="p-3 whitespace-nowrap">
                          <StatusChip tone={item.statusTone} className="px-2 text-[10px] font-bold tracking-wide">
                            {item.statusLabel}
                          </StatusChip>
                        </td>
                        <td className="p-3 text-sm text-right text-muted-foreground whitespace-nowrap tabular-nums">
                          {item.inactiveSinceDays != null ? `${item.inactiveSinceDays.toLocaleString("id-ID")} days` : "—"}
                        </td>
                        <td className="p-3">
                          <WhatsAppButton
                            phone={item.phone}
                            message={followUpMessage("winBack", { name: item.name, guardianName: item.guardianName })}
                            contactLabel={item.guardianName ? `Message the guardian, ${item.guardianName}` : `Message ${item.name}`}
                          />
                        </td>
                      </tr>
                    </TooltipTrigger>
                    <TooltipContent side="bottom">Click to open member profile</TooltipContent>
                  </Tooltip>
                ))}
              </tbody>
            </table>
          </div>
      ) : (
        <p className="text-sm text-muted-foreground px-5 py-8">No recently inactive or expired members in this filtered set.</p>
      )}
    </div>
  );
}
