import { useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { FORM_SELECT_TRIGGER_CLS } from "@/lib/formStyles";
import { cn } from "@/lib/utils";
import { REFERRAL_CHANNELS } from "@/lib/memberProfileFields";
import { useQuery } from "@tanstack/react-query";
import { AdminLoadFailed, AdminSlowLine, REPORT_LOAD_SAFETY } from "@/components/admin/AdminLoadState";
import { loadFailed } from "@/lib/recoveryHelp";
import { ArrowLeft } from "lucide-react";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { todayJakartaYmd } from "@/lib/format";
import ExportButton from "@/components/shared/ExportButton";
import { ReportDateRangeFilter } from "@/components/admin/reports/ReportDateRangeFilter";
import { useReportDateRange } from "@/hooks/useReportDateRange";
import { downloadReport, reportFileName, REPORT_FILE_FORMATS, type ReportFileFormat } from "@/lib/reportExport";
import { newMembersTable } from "@/components/admin/reports/members/membersReportExport";
import RecentNewMembersTable from "@/components/admin/reports/members/RecentNewMembersTable";
import { MEMBERS_REPORT_QUERY, fetchMembersReportData } from "@/components/admin/reports/members/membersReportData";
import { formatDate } from "@/components/admin/reports/members/membersReportAnalytics";
import {
  buildLatestMembershipByUser,
  buildRecentNewMembersRows,
  NO_REFERRAL,
  membersFromChannel,
  membersJoinedIn,
  referralChannelLabel,
  type MembershipRow,
  type MemberRow,
} from "@/components/admin/reports/members/membersReportSelectors";

const EMPTY_MEMBERS: MemberRow[] = [];
const EMPTY_MEMBERSHIPS: MembershipRow[] = [];

export default function RecentNewMembersReportPage() {
  const navigate = useNavigate();
  const { rangePreset, setRangePreset, customFrom, setCustomFrom, customTo, setCustomTo, dateRange } = useReportDateRange();
  // How they found us (`?referral=`): a dashboard card's bar by channel opens the page on it.
  const [searchParams] = useSearchParams();
  const [channel, setChannel] = useState(() => searchParams.get("referral") || "all");

  const membersQuery = useQuery({ ...MEMBERS_REPORT_QUERY, queryFn: fetchMembersReportData });
  // `isPending`: offline a first load is paused, not fetching, and must still read as loading.
  const { data, isPending: isLoading } = membersQuery;

  const members = data?.members ?? EMPTY_MEMBERS;
  const memberships = data?.memberships ?? EMPTY_MEMBERSHIPS;
  const todayYmd = todayJakartaYmd();

  // Members who joined in the selected range (by member-since date, like the Members tab).
  // Ask's "new members" counts with the same rule (membersJoinedIn).
  const joinedInRange = useMemo(() => membersFromChannel(membersJoinedIn(members, dateRange), channel), [members, dateRange, channel]);

  const latestMembershipByUser = useMemo(() => buildLatestMembershipByUser(memberships), [memberships]);

  const rows = useMemo(
    () => buildRecentNewMembersRows(joinedInRange, latestMembershipByUser, todayYmd, Number.MAX_SAFE_INTEGER),
    [joinedInRange, latestMembershipByUser, todayYmd],
  );

  const handleExport = (fmt: ReportFileFormat) => {
    const period = { from: dateRange.from, to: dateRange.to };
    return downloadReport(
      {
        title: "New Members",
        period,
        kpis: [{ label: "New members", value: rows.length, type: "int" }],
        filters: channel === "all" ? [] : [{ label: "How they found us", value: referralChannelLabel(channel) }],
        tables: [newMembersTable(rows)],
      },
      fmt,
      reportFileName("new-members", period, fmt),
    );
  };

  return (
    <div className="space-y-4">
      <AdminPageHeader
        title="RECENT NEW MEMBERS"
        category={["REPORTS", "MEMBER"]}
        subtitle="Members who joined in the selected period, newest first."
        actions={
          <>
          <Tooltip delayDuration={0}>
            <TooltipTrigger asChild>
              <button
                type="button"
                onClick={() => navigate("/admin/reports?tab=members")}
                className="rounded-xl bg-card border border-border p-2 hover:border-accent/50 transition-colors"
                aria-label="Back to reports"
                data-help="report-recent-new-back"
              >
                <ArrowLeft className="w-4 h-4 text-foreground" />
              </button>
            </TooltipTrigger>
            <TooltipContent side="bottom">Back to reports</TooltipContent>
          </Tooltip>
          <span data-help="report-recent-new-export" className="inline-flex">
            <ExportButton formats={REPORT_FILE_FORMATS} onExport={handleExport} disabled={rows.length === 0} />
          </span>
          </>
        }
      />

      <div data-help="report-recent-new-range">
        <ReportDateRangeFilter
          rangePreset={rangePreset}
          onRangePresetChange={setRangePreset}
          customFrom={customFrom}
          customTo={customTo}
          onCustomFromChange={setCustomFrom}
          onCustomToChange={setCustomTo}
          resolvedFrom={dateRange.from || ""}
          resolvedTo={dateRange.to || ""}
          onReset={() => { setRangePreset("month"); setCustomFrom(""); setCustomTo(""); }}
        />
      </div>

      <div data-help="report-recent-new-referral" className="flex flex-wrap items-center gap-2">
        <Select value={channel} onValueChange={setChannel}>
          <SelectTrigger className={cn(FORM_SELECT_TRIGGER_CLS, "h-9 w-[220px] text-xs", channel !== "all" && "border-accent bg-accent/5")}>
            <SelectValue placeholder="How they found us" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">How they found us: all</SelectItem>
            {REFERRAL_CHANNELS.map((c) => (
              <SelectItem key={c.value} value={c.value}>{c.label}</SelectItem>
            ))}
            <SelectItem value={NO_REFERRAL}>{referralChannelLabel(NO_REFERRAL)}</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* A failed read is the recovery box, never an empty list. */}
      {loadFailed(membersQuery) ? (
        <AdminLoadFailed title="Couldn't load the members" queries={[membersQuery]} safety={REPORT_LOAD_SAFETY} />
      ) : isLoading ? (
        <div className="space-y-3">
          <div className="h-80 rounded-xl bg-muted/30 animate-pulse" />
          <AdminSlowLine />
        </div>
      ) : (
        <RecentNewMembersTable
          rows={rows}
          totalFilteredMembers={joinedInRange.length}
          formatDate={formatDate}
        />
      )}
    </div>
  );
}
