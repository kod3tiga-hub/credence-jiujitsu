import { useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { AdminLoadFailed, AdminSlowLine, REPORT_LOAD_SAFETY } from "@/components/admin/AdminLoadState";
import { loadFailed } from "@/lib/recoveryHelp";
import { ArrowLeft } from "lucide-react";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { todayJakartaYmd } from "@/lib/format";
import ExportButton from "@/components/shared/ExportButton";
import { downloadReport, reportFileName, REPORT_FILE_FORMATS, type ReportFileFormat } from "@/lib/reportExport";
import { inactiveTable } from "@/components/admin/reports/members/membersReportExport";
import RecentlyInactiveTable from "@/components/admin/reports/members/RecentlyInactiveTable";
import { MEMBERS_REPORT_QUERY, fetchMembersReportData } from "@/components/admin/reports/members/membersReportData";
import { formatDate } from "@/components/admin/reports/members/membersReportAnalytics";
import {
  buildLatestMembershipByUser,
  buildMemberById,
  buildRecentlyInactiveRows,
  type MembershipRow,
  type MemberRow,
} from "@/components/admin/reports/members/membersReportSelectors";

const EMPTY_MEMBERS: MemberRow[] = [];
const EMPTY_MEMBERSHIPS: MembershipRow[] = [];

export default function RecentlyInactiveReportPage() {
  const navigate = useNavigate();

  const membersQuery = useQuery({ ...MEMBERS_REPORT_QUERY, queryFn: fetchMembersReportData });
  // `isPending`: offline a first load is paused, not fetching, and must still read as loading.
  const { data, isPending: isLoading } = membersQuery;

  const members = data?.members ?? EMPTY_MEMBERS;
  const memberships = data?.memberships ?? EMPTY_MEMBERSHIPS;
  const todayYmd = todayJakartaYmd();

  const latestMembershipByUser = useMemo(() => buildLatestMembershipByUser(memberships), [memberships]);
  const memberById = useMemo(() => buildMemberById(members), [members]);
  const allMemberIds = useMemo(() => new Set(members.map((m) => m.id)), [members]);

  const rows = useMemo(
    () => buildRecentlyInactiveRows(members, latestMembershipByUser, allMemberIds, memberById, todayYmd, Number.MAX_SAFE_INTEGER),
    [members, latestMembershipByUser, allMemberIds, memberById, todayYmd],
  );

  const handleExport = (fmt: ReportFileFormat) => {
    const period = { from: todayYmd, to: todayYmd };
    return downloadReport(
      {
        title: "Inactive or Expired Members",
        period,
        kpis: [{ label: "Members without an active membership", value: rows.length, type: "int" }],
        tables: [inactiveTable(rows)],
      },
      fmt,
      reportFileName("inactive-members", period, fmt),
    );
  };

  return (
    <div className="space-y-4">
      <AdminPageHeader
        title="RECENTLY INACTIVE / EXPIRED"
        category={["REPORTS", "MEMBER"]}
        subtitle="Members whose membership has lapsed or who have no active plan."
        actions={
          <>
          <Tooltip delayDuration={0}>
            <TooltipTrigger asChild>
              <button
                type="button"
                onClick={() => navigate("/admin/reports?tab=members")}
                className="rounded-xl bg-card border border-border p-2 hover:border-accent/50 transition-colors"
                aria-label="Back to reports"
                data-help="report-inactive-back"
              >
                <ArrowLeft className="w-4 h-4 text-foreground" />
              </button>
            </TooltipTrigger>
            <TooltipContent side="bottom">Back to reports</TooltipContent>
          </Tooltip>
          <span data-help="report-inactive-export" className="inline-flex">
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
        <RecentlyInactiveTable
          rows={rows}
          formatDate={formatDate}
        />
      )}
    </div>
  );
}
