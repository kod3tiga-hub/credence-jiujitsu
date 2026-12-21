import { lazy, Suspense, useCallback, useMemo, useRef } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient, useIsFetching } from "@tanstack/react-query";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { AdminPageTabs } from "@/components/admin/AdminPageTabs";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { ReportDateRangeFilter } from "@/components/admin/reports/ReportDateRangeFilter";
import { supabase } from "@/integrations/supabase/client";
import { todayJakartaYmd } from "@/lib/format";
import { cn } from "@/lib/utils";
import { RefreshCw } from "lucide-react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import ExportButton from "@/components/shared/ExportButton";
import { useReportDateRange } from "@/hooks/useReportDateRange";
import { comparisonPeriod, type ComparisonPeriod } from "@/lib/reportPeriod";
import { formatReportPeriod, REPORT_FILE_FORMATS, type ReportFileFormat } from "@/lib/reportExport";
import type { ReportDateRange, ReportRangePreset } from "@/types/report";
import { parseReportTab, REPORT_TAB_LIST, type ReportTab } from "@/lib/reportTabs";

const OverviewTab = lazy(() => import("./tabs/OverviewTab"));
const MembersTab = lazy(() => import("./tabs/MembersTab"));
const ClassesTab = lazy(() => import("./tabs/ClassesTab"));
const CoachTab   = lazy(() => import("./tabs/CoachTab"));
const RevenueTab = lazy(() => import("./tabs/RevenueTab"));

// Stable export-fn registration - tabs write here, header reads from here
export type RegisterExportFn = (fn: (fmt: ReportFileFormat) => void | Promise<void>) => void;

export type { ReportDateRange, ReportRangePreset, ComparisonPeriod };

// Every query a tab reads, so Refresh and its spinner cover the whole tab.
const queryKeysByTab: Record<ReportTab, readonly (readonly unknown[])[]> = {
  overview: [
    ["admin", "members-report"], ["admin", "members-engagement"], ["admin", "revenue-data"],
    ["admin", "pending-payments"], ["admin", "class-sessions"],
  ],
  classes: [["admin", "class-sessions"]],
  members: [["admin", "members-report"], ["admin", "members-engagement"]],
  revenue: [["admin", "revenue-data"], ["admin", "pending-payments"]],
  coach:   [["admin", "coach-reports"], ["admin", "coach-attendance-report"]],
};
const keyMatches = (queryKey: readonly unknown[], prefixes: readonly (readonly unknown[])[]) =>
  prefixes.some((prefix) => prefix.every((part, i) => queryKey[i] === part));

// Help anchors per tab, written out in full.
const TAB_HELP: Record<ReportTab, { help: string }> = {
  overview: { help: "reports-tab-overview" },
  classes: { help: "reports-tab-classes" },
  members: { help: "reports-tab-members" },
  revenue: { help: "reports-tab-revenue" },
  coach: { help: "reports-tab-coach" },
};

function TabSkeleton() {
  return (
    <div className="space-y-6 pt-4">
      <div className="h-14 rounded-xl bg-muted/30 animate-pulse" />
      <div className="h-32 rounded-xl bg-muted/30 animate-pulse" />
      <div className="h-72 rounded-xl bg-muted/30 animate-pulse" />
    </div>
  );
}

export default function AdminReports() {
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = parseReportTab(searchParams.get("tab"));
  const queryClient = useQueryClient();

  // Shared date range state - owned here, passed to all tabs
  const {
    rangePreset,
    setRangePreset,
    customFrom,
    setCustomFrom,
    customTo,
    setCustomTo,
    dateRange,
  } = useReportDateRange();

  // Fetch earliest booking once - bounds the "All Time" range instead of hardcoding a far-past date
  const { data: firstBookingDate } = useQuery({
    queryKey: ["admin", "first-booking-date"],
    queryFn: async () => {
      const { data } = await supabase
        .from("bookings")
        .select("booking_date")
        .not("booking_date", "is", null)
        .order("booking_date", { ascending: true })
        .limit(1)
        .maybeSingle();
      return (data?.booking_date as string | null) ?? null;
    },
    staleTime: Infinity,
    gcTime: Infinity,
  });

  // When "All Time" is selected, replace the null from/to with real bounds
  const effectiveDateRange = useMemo((): ReportDateRange => {
    if (rangePreset === "all") {
      return { from: firstBookingDate ?? null, to: todayJakartaYmd() };
    }
    return dateRange;
  }, [rangePreset, firstBookingDate, dateRange]);

  // What this period is compared with (same days last month for "This Month", etc.)
  const comparison = useMemo(
    () => comparisonPeriod(rangePreset, effectiveDateRange),
    [rangePreset, effectiveDateRange],
  );

  // Each tab writes its export function here once on mount
  const exportFnsRef = useRef<Partial<Record<ReportTab, (fmt: ReportFileFormat) => void | Promise<void>>>>({});
  const makeRegisterExport = useCallback((tab: ReportTab): RegisterExportFn =>
    (fn) => { exportFnsRef.current[tab] = fn; },
  []);

  // Reactive fetching state for the active tab
  const isFetchingCount = useIsFetching({ predicate: (q) => keyMatches(q.queryKey, queryKeysByTab[activeTab]) });
  const isRefreshing = isFetchingCount > 0;

  const handleRefresh = () => {
    queryClient.invalidateQueries({ predicate: (q) => keyMatches(q.queryKey, queryKeysByTab[activeTab]) });
  };

  const setTab = (tab: ReportTab) => {
    setSearchParams(prev => {
      const next = new URLSearchParams(prev);
      next.set("tab", tab);
      return next;
    }, { replace: true });
  };

  const actions = (
    <>
      <Tooltip delayDuration={0}>
        <TooltipTrigger asChild>
          <button
            type="button"
            data-help="reports-refresh"
            onClick={handleRefresh}
            disabled={isRefreshing}
            className="rounded-xl bg-card border border-border p-2 hover:border-accent/50 transition-colors disabled:opacity-50 disabled:pointer-events-none"
            aria-label="Refresh"
          >
            <RefreshCw className={cn("w-4 h-4 text-foreground", isRefreshing && "animate-spin")} />
          </button>
        </TooltipTrigger>
        <TooltipContent side="bottom">Refresh</TooltipContent>
      </Tooltip>

      <span data-help="reports-export" className="inline-flex">
        <ExportButton
          formats={REPORT_FILE_FORMATS}
          ariaLabel="Download report"
          onExport={(fmt) => exportFnsRef.current[activeTab]?.(fmt)}
        />
      </span>
    </>
  );

  return (
    <div className="space-y-4">
      <AdminPageHeader
        title={REPORT_TAB_LIST.find((t) => t.value === activeTab)!.heading}
        category="REPORTS"
        subtitle="How the academy is doing against the previous period, and who to contact today."
        actions={actions}
      />

      {/* Navigation and period on their own row, under the title, apart from Help/Refresh/Download.
          From lg the row sticks to the top, so the period you are reading stays in view on a long tab. */}
      <div className="z-20 -mx-4 px-4 sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8 bg-background/95 backdrop-blur-sm lg:sticky lg:top-0">
        <AdminPageTabs
          aria-label="Reports"
          data-help="reports-tabs"
          breakpoint="none"
          value={activeTab}
          onValueChange={setTab}
          items={REPORT_TAB_LIST.map(({ value, label }) => ({ value, label, help: TAB_HELP[value].help }))}
        />

        <div data-help="reports-date-range" className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
          <ReportDateRangeFilter
            rangePreset={rangePreset}
            onRangePresetChange={setRangePreset}
            customFrom={customFrom}
            customTo={customTo}
            onCustomFromChange={setCustomFrom}
            onCustomToChange={setCustomTo}
            resolvedFrom={effectiveDateRange.from || ""}
            resolvedTo={effectiveDateRange.to || ""}
            onReset={() => {
              setRangePreset("month");
              setCustomFrom("");
              setCustomTo("");
            }}
          />
          {comparison && (
            <p data-help="reports-comparison" className="text-xs text-muted-foreground">
              <span className="text-accent">▲▼</span> vs <span className="text-foreground/80">{formatReportPeriod(comparison)}</span>
              <span className="text-muted-foreground/60"> · {comparison.label}</span>
            </p>
          )}
        </div>
      </div>

      <Tabs value={activeTab}>
        <TabsContent value="overview" forceMount hidden={activeTab !== "overview"}>
          <Suspense fallback={<TabSkeleton />}>
            <OverviewTab onRegisterExport={makeRegisterExport("overview")} dateRange={effectiveDateRange} comparison={comparison} />
          </Suspense>
        </TabsContent>
        <TabsContent value="classes" forceMount hidden={activeTab !== "classes"}>
          <Suspense fallback={<TabSkeleton />}>
            <ClassesTab onRegisterExport={makeRegisterExport("classes")} dateRange={effectiveDateRange} comparison={comparison} />
          </Suspense>
        </TabsContent>
        <TabsContent value="members" forceMount hidden={activeTab !== "members"}>
          <Suspense fallback={<TabSkeleton />}>
            <MembersTab onRegisterExport={makeRegisterExport("members")} dateRange={effectiveDateRange} comparison={comparison} rangePreset={rangePreset} />
          </Suspense>
        </TabsContent>
        <TabsContent value="coach" forceMount hidden={activeTab !== "coach"}>
          <Suspense fallback={<TabSkeleton />}>
            <CoachTab onRegisterExport={makeRegisterExport("coach")} dateRange={effectiveDateRange} comparison={comparison} />
          </Suspense>
        </TabsContent>
        <TabsContent value="revenue" forceMount hidden={activeTab !== "revenue"}>
          <Suspense fallback={<TabSkeleton />}>
            <RevenueTab onRegisterExport={makeRegisterExport("revenue")} dateRange={effectiveDateRange} comparison={comparison} />
          </Suspense>
        </TabsContent>
      </Tabs>
    </div>
  );
}
