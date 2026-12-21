import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, CalendarCheck, Download, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { StatusChip } from "@/components/shared/StatusChip";
import { cn } from "@/lib/utils";
import { todayJakartaYmd } from "@/lib/format";
import { nowJakartaMinutes } from "@/lib/portalFormat";
import { notCheckedInMeta } from "@/lib/bookingStatus";
import {
  fetchClassSessions,
  formatSessionDate,
  formatSessionTime,
  perSessionReportPresetUrl,
  perSessionReportUrl,
} from "@/components/admin/reports/classes/classSessionsData";
import { AdminLoadFailed, AdminSlowLine } from "@/components/admin/AdminLoadState";
import { loadFailed } from "@/lib/recoveryHelp";
import { downloadLastMonthRecap, lastMonthRecapPeriods } from "@/components/admin/reports/classes/lastMonthRecap";
import { formatReportPeriod } from "@/lib/reportExport";
import { useAuthContext } from "@/contexts/AuthContext";
import { canAccessAdminPath } from "@/lib/adminAccess";
import { showFailureToast } from "@/components/shared/failureToast";
import { RECENT_SESSION_PRESET, RECENT_SESSION_ROWS, recentSessionRows, recentSessionsRange } from "@/components/admin/dashboard/recentSessions";

/**
 * The last 7 days of class sessions, counts only. Names are
 * read on the Per Session Report: the card and the "Full report" link share its query key, so
 * the report opens from cache. The title also holds the monthly recap download: fixed here rather
 * than in Quick Actions, which an admin can remove.
 */
export default function RecentSessionsCard({ cardClassName }: { cardClassName: string }) {
  const navigate = useNavigate();
  const today = todayJakartaYmd();
  const { from, to } = recentSessionsRange(today);

  // `isPending`: offline a first load is paused, not fetching, and must still read as loading.
  const sessionsQuery = useQuery({
    queryKey: ["admin", "class-sessions", from, to],
    queryFn: () => fetchClassSessions(from, to),
    staleTime: 60_000,
  });
  const { data: sessions = [], isPending: isLoading } = sessionsQuery;
  const rows = useMemo(() => recentSessionRows(sessions, today, nowJakartaMinutes()), [sessions, today]);

  // Last month's Per Session Report as Excel. The Photos count needs the Bookings grant, like the page.
  const queryClient = useQueryClient();
  const { isModerator, managedAdminPermissions } = useAuthContext();
  const withPhotos = canAccessAdminPath("/admin/bookings", { isModerator, permissions: managedAdminPermissions });
  const [downloading, setDownloading] = useState(false);
  const recapPeriod = formatReportPeriod(lastMonthRecapPeriods(today).period);
  const downloadRecap = async () => {
    setDownloading(true);
    try {
      await downloadLastMonthRecap(queryClient, today, withPhotos);
    } catch (error) {
      showFailureToast({ title: "Couldn't download last month's recap", error });
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div data-help="dashboard-sessions" className={cn(cardClassName, "p-4")}>
      <div className="flex items-start justify-between gap-2 mb-1">
        <h2 className="pt-1.5 text-sm sm:text-base font-black tracking-wide text-accent">RECENT SESSIONS</h2>
        {/* Two buttons in a narrow card: compact padding, and they wrap rather than clip. */}
        <div className="-mr-2 flex flex-wrap items-center justify-end">
        <Tooltip delayDuration={300}>
          <TooltipTrigger asChild>
            <Button size="sm" variant="ghost" data-help="dashboard-sessions-recap" disabled={downloading}
              aria-label={`Download last month's recap (${recapPeriod})`}
              className="h-8 px-2 text-xs text-muted-foreground hover:text-accent hover:bg-transparent transition-colors"
              onClick={() => void downloadRecap()}>
              {downloading
                ? <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" />
                : <Download className="w-3.5 h-3.5 mr-1" />}
              Last month
            </Button>
          </TooltipTrigger>
          <TooltipContent side="bottom">Download last month's recap ({recapPeriod}) as Excel</TooltipContent>
        </Tooltip>
        <Tooltip delayDuration={300}>
          <TooltipTrigger asChild>
            <Button size="sm" variant="ghost" data-help="dashboard-sessions-report" className="h-8 px-2 text-xs text-muted-foreground hover:text-accent hover:bg-transparent transition-colors"
              onClick={() => navigate(perSessionReportPresetUrl(RECENT_SESSION_PRESET))}>
              Full report <ArrowRight className="w-3.5 h-3.5 ml-1" />
            </Button>
          </TooltipTrigger>
          <TooltipContent side="bottom">Open these 7 days in the Per Session Report</TooltipContent>
        </Tooltip>
        </div>
      </div>
      <p className="text-xs mb-3 text-muted-foreground">Last 7 days</p>
      {loadFailed(sessionsQuery) ? (
        <AdminLoadFailed title="Couldn't load the sessions" queries={[sessionsQuery]} />
      ) : isLoading ? (
        <div className="space-y-2">
          {[1, 2, 3].map((i) => <div key={i} className="h-11 rounded-lg bg-muted/30 animate-pulse" />)}
          <AdminSlowLine />
        </div>
      ) : rows.length === 0 ? (
        <div className="text-center py-10">
          <CalendarCheck className="w-10 h-10 mx-auto mb-2 opacity-20 text-muted-foreground" />
          <p className="text-sm text-muted-foreground">No attended sessions in the last 7 days</p>
        </div>
      ) : (
        <div data-help="dashboard-sessions-list" className="space-y-1">
          {rows.slice(0, RECENT_SESSION_ROWS).map((s) => {
            const pending = s.notCheckedIn > 0 ? notCheckedInMeta(s.notCheckedIn) : null;
            return (
              <Tooltip key={s.key} delayDuration={300}>
                <TooltipTrigger asChild>
                  {/* A real link: Ctrl-click opens the session's report row in a new tab. */}
                  <Link
                    to={perSessionReportUrl(s.bookingDate, s.bookingDate, s.key)}
                    data-help="dashboard-sessions-row"
                    className="flex items-center gap-3 px-2.5 rounded-lg hover:bg-muted/20 transition-colors min-h-[44px] cursor-pointer">
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-semibold truncate">{s.className}</p>
                      <p className="text-[11px] truncate text-muted-foreground">
                        {formatSessionDate(s.bookingDate)} · {formatSessionTime(s.startTime)} · {s.coachNames.join(", ")}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-sm font-semibold tabular-nums">
                        {s.attended}<span className="text-muted-foreground">/{s.booked}</span>
                      </p>
                      {pending ? (
                        <StatusChip tone={pending.tone} className="px-1.5 text-[10px]">{pending.label}</StatusChip>
                      ) : (
                        <p className="text-[10px] text-muted-foreground">attended</p>
                      )}
                    </div>
                  </Link>
                </TooltipTrigger>
                <TooltipContent side="bottom">Open this session in the Per Session Report</TooltipContent>
              </Tooltip>
            );
          })}
          {rows.length > RECENT_SESSION_ROWS && (
            <p className="text-center text-xs pt-1 text-muted-foreground">
              +{rows.length - RECENT_SESSION_ROWS} more
            </p>
          )}
        </div>
      )}
    </div>
  );
}
