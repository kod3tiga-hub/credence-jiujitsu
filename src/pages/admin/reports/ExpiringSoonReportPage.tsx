import { useMemo } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { AdminLoadFailed, AdminSlowLine, REPORT_LOAD_SAFETY } from "@/components/admin/AdminLoadState";
import { loadFailed } from "@/lib/recoveryHelp";
import { ArrowLeft } from "lucide-react";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { todayJakartaYmd } from "@/lib/format";
import ExportButton from "@/components/shared/ExportButton";
import { downloadReport, reportFileName, REPORT_FILE_FORMATS, type ReportFileFormat } from "@/lib/reportExport";
import { endingSoonTable } from "@/components/admin/reports/members/membersReportExport";
import { SEGMENTED_GROUP_CLS, SEGMENTED_ITEM_CLS } from "@/lib/formStyles";
import { cn } from "@/lib/utils";
import ExpiringSoonTable from "@/components/admin/reports/members/ExpiringSoonTable";
import { MEMBERS_REPORT_QUERY, fetchMembersReportData } from "@/components/admin/reports/members/membersReportData";
import { formatDate } from "@/components/admin/reports/members/membersReportAnalytics";
import { ENDING_WINDOWS, endingRangeFromSearch, membersEndingRows } from "@/components/admin/reports/members/membersEnding";

export default function ExpiringSoonReportPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const todayYmd = todayJakartaYmd();
  // The window the Members tab was showing arrives as ?window=14; Ask sends any period as
  // ?from=…&to=… (membersEnding.ts). A period that is not one of the windows leaves none selected.
  const { range, windowDays } = useMemo(() => endingRangeFromSearch(searchParams, todayYmd), [searchParams, todayYmd]);
  const rangeLabel =
    range.from === range.to ? `on ${formatDate(range.from)}` : `between ${formatDate(range.from)} and ${formatDate(range.to)}`;

  const membersQuery = useQuery({ ...MEMBERS_REPORT_QUERY, queryFn: fetchMembersReportData });
  // `isPending`: offline a first load is paused, not fetching, and must still read as loading.
  const { data, isPending: isLoading } = membersQuery;

  const rows = useMemo(() => (data ? membersEndingRows(data, range, todayYmd) : []), [data, range, todayYmd]);

  const handleExport = (fmt: ReportFileFormat) => {
    const period = windowDays ? { from: todayYmd, to: todayYmd } : range;
    return downloadReport(
      {
        title: "Memberships Ending Soon",
        period,
        filters: [windowDays ? { label: "Ending within", value: `${windowDays} days` } : { label: "Ending", value: rangeLabel }],
        kpis: [{ label: windowDays ? `Ending in ${windowDays} days` : "Ending in this period", value: rows.length, type: "int" }],
        tables: [endingSoonTable(rows, windowDays, rangeLabel)],
      },
      fmt,
      reportFileName(windowDays ? `ending-soon-${windowDays}d` : "ending-soon", period, fmt),
    );
  };

  return (
    <div className="space-y-4">
      <AdminPageHeader
        title="EXPIRING SOON"
        category={["REPORTS", "MEMBER"]}
        subtitle={
          windowDays
            ? `Active memberships ending in the next ${windowDays} days — message each member to offer a renewal.`
            : `${range.from < todayYmd ? "Memberships that end or ended" : "Active memberships ending"} ${rangeLabel} — message each member to offer a renewal.`
        }
        actions={
          <>
          <Tooltip delayDuration={0}>
            <TooltipTrigger asChild>
              <button
                type="button"
                onClick={() => navigate("/admin/reports?tab=members")}
                className="rounded-xl bg-card border border-border p-2 hover:border-accent/50 transition-colors"
                aria-label="Back to reports"
                data-help="report-expiring-back"
              >
                <ArrowLeft className="w-4 h-4 text-foreground" />
              </button>
            </TooltipTrigger>
            <TooltipContent side="bottom">Back to reports</TooltipContent>
          </Tooltip>
          <span data-help="report-expiring-export" className="inline-flex">
            <ExportButton formats={REPORT_FILE_FORMATS} onExport={handleExport} disabled={rows.length === 0} />
          </span>
          </>
        }
      />

      {/* A failed read is the recovery box, never an empty list. */}
      {loadFailed(membersQuery) ? (
        <AdminLoadFailed title="Couldn't load the members" queries={[membersQuery]} safety={REPORT_LOAD_SAFETY} />
      ) : isLoading ? (
        <div className="space-y-3">
          <div className="h-80 rounded-xl bg-muted/30 animate-pulse" />
          <AdminSlowLine />
        </div>
      ) : (
        <ExpiringSoonTable
          rows={rows}
          formatDate={formatDate}
          windowDays={windowDays}
          rangeLabel={rangeLabel}
          headerControl={
            <div className="flex items-center gap-3">
            {!windowDays && <span className="text-xs text-muted-foreground">{rangeLabel}</span>}
            <div data-help="report-expiring-window" className={SEGMENTED_GROUP_CLS} role="group" aria-label="Ending within">
              {ENDING_WINDOWS.map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setSearchParams({ window: String(d) }, { replace: true })}
                  className={cn(SEGMENTED_ITEM_CLS, windowDays === d ? "bg-accent text-background" : "text-muted-foreground hover:text-foreground")}
                >
                  {d}d
                </button>
              ))}
            </div>
            </div>
          }
        />
      )}
    </div>
  );
}
