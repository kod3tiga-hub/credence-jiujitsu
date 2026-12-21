import React, { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { downloadReport, reportFileName, type ReportFileFormat } from "@/lib/reportExport";
import { classLevelLabel } from "@/lib/classLevel";
import { cn } from "@/lib/utils";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Star, TrendingDown, Clock, AlertTriangle, Trophy } from "lucide-react";
import { StatBar } from "@/components/admin/StatBar";
import ReportHighlightCard from "@/components/admin/reports/ReportHighlightCard";
import PerSessionTableView from "@/components/admin/reports/classes/PerSessionTableView";
import ReportCardTitle from "@/components/admin/reports/ReportCardTitle";
import ReportDelta from "@/components/admin/reports/ReportDelta";
import ReportInsightsCard from "@/components/admin/reports/ReportInsightsCard";
import { AdminLoadFailed, AdminSlowLine, REPORT_LOAD_SAFETY } from "@/components/admin/AdminLoadState";
import { loadFailed } from "@/lib/recoveryHelp";
import { toast } from "@/hooks/use-toast";
import { ReportSection, ReportSectionNav } from "@/components/admin/reports/ReportSection";
import { classInsights } from "@/components/admin/reports/reportInsights";
import { classKpis } from "@/components/admin/reports/classes/classReportExport";
import { classTabDocument } from "@/components/admin/reports/classes/classTabDocument";
import { REPORT_FILE_SLUG } from "@/lib/reportTabs";
import {
  fetchClassSessions,
  filterClassSessions,
  sortClassSessions,
  formatSessionTime,
  type SessionRow,
  type SessionSortCol as SortCol,
  type SessionSortDir as SortDir,
} from "@/components/admin/reports/classes/classSessionsData";
import type { ComparisonPeriod, RegisterExportFn } from "../AdminReports";
import type { ReportDateRange } from "@/types/report";
import { FORM_SELECT_TRIGGER_CLS } from "@/lib/formStyles";
import { todayJakartaYmd } from "@/lib/format";

const PREVIEW_LIMIT = 5;

interface Props {
  onRegisterExport: RegisterExportFn;
  dateRange: ReportDateRange;
  comparison: ComparisonPeriod | null;
}

export default function ClassesTab({ onRegisterExport, dateRange, comparison }: Props) {
  const navigate = useNavigate();
  const fromDate = dateRange.from || "2020-01-01";
  const toDate   = dateRange.to   || todayJakartaYmd();

  const [filterClass, setFilterClass] = useState("all");
  const [filterCoach, setFilterCoach] = useState("all");
  const [filterLevel, setFilterLevel] = useState("all");
  const [sortCol, setSortCol]         = useState<SortCol>("date");
  const [sortDir, setSortDir]         = useState<SortDir>("asc");

  useEffect(() => {
    setFilterClass("all");
    setFilterCoach("all");
    setFilterLevel("all");
  }, [fromDate, toDate]);

  const sessionsQuery = useQuery({
    queryKey: ["admin", "class-sessions", fromDate, toDate],
    queryFn: () => fetchClassSessions(fromDate, toDate),
    staleTime: 60_000,
  });
  // `isPending`: offline a first load is paused, not fetching, and must still read as loading.
  const { data: allSessions = [], isPending: isLoading, isError } = sessionsQuery;

  // Same filters over the comparison period, for the ▲▼ under each figure.
  const { data: previousAll = null } = useQuery({
    queryKey: ["admin", "class-sessions", comparison?.from, comparison?.to],
    queryFn: () => fetchClassSessions(comparison!.from, comparison!.to),
    enabled: !!comparison,
    staleTime: 60_000,
  });

  const classOptions = useMemo(() => [...new Set(allSessions.map((s) => s.className))].sort(), [allSessions]);
  const coachOptions = useMemo(() => [...new Set(allSessions.flatMap((s) => s.coachNames))].sort(), [allSessions]);
  const levelOptions = useMemo(
    () => [...new Set(allSessions.map((s) => s.skillLevel).filter(Boolean))].sort(),
    [allSessions],
  );

  const filteredSessions = useMemo(() => {
    const rows = filterClassSessions(allSessions, { filterClass, filterCoach, filterLevel });
    return sortClassSessions(rows, sortCol, sortDir);
  }, [allSessions, filterClass, filterCoach, filterLevel, sortCol, sortDir]);

  const kpis = useMemo(() => {
    const n             = filteredSessions.length;
    const totalBookings = filteredSessions.reduce((s, r) => s + r.booked,    0);
    const attended      = filteredSessions.reduce((s, r) => s + r.attended,  0);
    const noShow        = filteredSessions.reduce((s, r) => s + r.noShow,    0);
    const avgAtt        = n > 0 ? totalBookings / n : 0;
    const avgCapPct     = n > 0 ? filteredSessions.reduce((s, r) => s + r.capPct, 0) / n : 0;

    // Per-class aggregates
    const byClass: Record<string, { total: number; sessions: number; noShow: number }> = {};
    for (const s of filteredSessions) {
      if (!byClass[s.className]) byClass[s.className] = { total: 0, sessions: 0, noShow: 0 };
      byClass[s.className].total    += s.booked;
      byClass[s.className].sessions += 1;
      byClass[s.className].noShow   += s.noShow;
    }
    const classSummaries = Object.entries(byClass).map(([name, d]) => ({
      name,
      totalBookings: d.total,
      sessions: d.sessions,
      avgBookings: d.sessions > 0 ? d.total / d.sessions : 0,
      noShowRate:  d.total    > 0 ? (d.noShow / d.total) * 100 : 0,
    }));
    const highestBookedClass = [...classSummaries].sort((a, b) => b.totalBookings - a.totalBookings)[0] ?? null;
    const byPopularity  = [...classSummaries].sort((a, b) => b.avgBookings - a.avgBookings);
    const mostPopular   = byPopularity[0] ?? null;
    const leastPopular  = byPopularity.length > 1 ? byPopularity[byPopularity.length - 1] : null;
    const highestNS     = [...classSummaries].sort((a, b) => b.noShowRate - a.noShowRate)[0] ?? null;

    // Best time slot
    const byTime: Record<string, { total: number; sessions: number }> = {};
    for (const s of filteredSessions) {
      const t = formatSessionTime(s.startTime);
      if (!byTime[t]) byTime[t] = { total: 0, sessions: 0 };
      byTime[t].total    += s.booked;
      byTime[t].sessions += 1;
    }
    const bestSlot = Object.entries(byTime)
      .map(([time, d]) => ({ time, avg: d.sessions > 0 ? d.total / d.sessions : 0 }))
      .sort((a, b) => b.avg - a.avg)[0] ?? null;

    // Coach load - count every coach on the session (primary + extras)
    const byCoach: Record<string, number> = {};
    for (const s of filteredSessions)
      for (const name of s.coachNames) byCoach[name] = (byCoach[name] ?? 0) + 1;
    const coachLoad = Object.entries(byCoach)
      .map(([name, sessions]) => ({ name, sessions }))
      .sort((a, b) => b.sessions - a.sessions);
    const topCoach = coachLoad[0] ?? null;

    return { n, totalBookings, attended, noShow, avgAtt, avgCapPct, highestBookedClass, mostPopular, leastPopular, highestNS, bestSlot, topCoach, coachLoad };
  }, [filteredSessions]);

  const previousSessions = useMemo(
    () => (comparison && previousAll ? filterClassSessions(previousAll, { filterClass, filterCoach, filterLevel }) : null),
    [comparison, previousAll, filterClass, filterCoach, filterLevel],
  );
  const prevKpis = useMemo(() => (previousSessions ? classKpis(previousSessions) : null), [previousSessions]);
  const curKpis = useMemo(() => classKpis(filteredSessions), [filteredSessions]);
  const insights = useMemo(
    () => classInsights(filteredSessions, previousSessions, comparison?.label),
    [filteredSessions, previousSessions, comparison?.label],
  );

  const previewRows = useMemo(() => filteredSessions.slice(0, PREVIEW_LIMIT), [filteredSessions]);

  const handleSort = (col: SortCol) => {
    if (sortCol === col) setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    else { setSortCol(col); setSortDir("asc"); }
  };

  // Carry the active date window AND the active Class/Coach/Level filters to the
  // full-list page via URL params, so the card title opens it pre-filtered to match.
  const rangeQuery = useMemo(() => {
    const params = new URLSearchParams();
    if (dateRange.from && dateRange.to) {
      params.set("reportRange", "custom");
      params.set("reportFrom", dateRange.from);
      params.set("reportTo", dateRange.to);
    }
    if (filterClass !== "all") params.set("class", filterClass);
    if (filterCoach !== "all") params.set("coach", filterCoach);
    if (filterLevel !== "all") params.set("level", filterLevel);
    const qs = params.toString();
    return qs ? `?${qs}` : "";
  }, [dateRange.from, dateRange.to, filterClass, filterCoach, filterLevel]);
  // Opened by the card title.
  const openSessionsList = () => navigate(`/admin/reports/classes/sessions${rangeQuery}`);

  const exportRef   = useRef<(fmt: ReportFileFormat) => Promise<void>>(async () => {});
  exportRef.current = async (fmt) => {
    // A failed load would download a file of zeros.
    if (isError) {
      toast({ title: "Couldn't download yet", description: "The class figures didn't load. Press Try again, then download.", variant: "destructive" });
      return;
    }
    const period = { from: fromDate, to: toDate };
    return downloadReport(
      classTabDocument({
        all: allSessions,
        previousAll,
        period,
        comparison,
        options: { filterClass, filterCoach, filterLevel, sortCol, sortDir },
      }),
      fmt,
      reportFileName(REPORT_FILE_SLUG.classes, period, fmt),
    );
  };
  useEffect(() => { onRegisterExport((fmt) => exportRef.current(fmt)); }, [onRegisterExport]);

  if (isLoading) {
    return (
      <div className="space-y-4 pt-4">
        <div className="flex gap-2">
          {([160, 160, 140] as const).map((w, i) => (
            <div key={i} className="h-9 rounded-xl bg-card animate-pulse" style={{ width: w }} />
          ))}
        </div>
        <div className="h-[76px] rounded-xl bg-card animate-pulse" />
        <div className="h-[68px] rounded-xl bg-card animate-pulse" />
        <div className="h-16 rounded-xl bg-card animate-pulse" />
        <div className="h-96 rounded-xl bg-card animate-pulse" />
        <AdminSlowLine />
      </div>
    );
  }

  // A failed read is the recovery box, never a period of zeros. A
  // refresh that fails after a load keeps the figures on screen (`loadFailed`).
  if (loadFailed(sessionsQuery)) {
    return (
      <div className="pt-4">
        <AdminLoadFailed title="Couldn't load the class figures" queries={[sessionsQuery]} safety={REPORT_LOAD_SAFETY} />
      </div>
    );
  }

  const hasFilters = filterClass !== "all" || filterCoach !== "all" || filterLevel !== "all";

  return (
    <div className="space-y-8 pt-2">
      <div data-help="reports-classes-filters" className="flex items-center gap-2 overflow-x-auto">
        <Select value={filterClass} onValueChange={setFilterClass}>
          <SelectTrigger className={cn(
            FORM_SELECT_TRIGGER_CLS, "h-9 min-w-[160px] text-xs",
            filterClass !== "all" && "border-accent bg-accent/5",
          )}>
            <SelectValue placeholder="All classes" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All sessions</SelectItem>
            {classOptions.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}
          </SelectContent>
        </Select>

        <Select value={filterCoach} onValueChange={setFilterCoach}>
          <SelectTrigger className={cn(
            FORM_SELECT_TRIGGER_CLS, "h-9 min-w-[160px] text-xs",
            filterCoach !== "all" && "border-accent bg-accent/5",
          )}>
            <SelectValue placeholder="All coaches" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All coaches</SelectItem>
            {coachOptions.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}
          </SelectContent>
        </Select>

        {levelOptions.length > 0 && (
          <Select value={filterLevel} onValueChange={setFilterLevel}>
            <SelectTrigger className={cn(
              FORM_SELECT_TRIGGER_CLS, "h-9 min-w-[140px] text-xs",
              filterLevel !== "all" && "border-accent bg-accent/5",
            )}>
              <SelectValue placeholder="All levels" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All levels</SelectItem>
              {levelOptions.map((l) => <SelectItem key={l} value={l}>{classLevelLabel(l)}</SelectItem>)}
            </SelectContent>
          </Select>
        )}

        {hasFilters && (
          <button
            type="button"
            onClick={() => { setFilterClass("all"); setFilterCoach("all"); setFilterLevel("all"); }}
            className="rounded-xl bg-card border border-border px-3 py-2 text-xs font-semibold text-muted-foreground hover:border-accent/50 hover:text-foreground transition-colors"
          >
            Clear
          </button>
        )}

        {hasFilters && (
          <span className="text-xs text-muted-foreground/50">
            {filteredSessions.length} of {allSessions.length} sessions
          </span>
        )}
      </div>

      <ReportSection tab="classes" id="summary">
        <div data-help="reports-classes-insights-text">
          <ReportInsightsCard insights={insights} />
        </div>

        {/*  KPI row 1 - totals (system design StatBar)  */}
        <div data-help="reports-classes-kpis">
        <StatBar stats={[
          { label: "TOTAL SESSIONS", value: kpis.n.toLocaleString("id-ID"),
            trend: <ReportDelta current={curKpis.sessions} previous={prevKpis?.sessions} /> },
          { label: "TOTAL BOOKINGS", value: kpis.totalBookings.toLocaleString("id-ID"),
            trend: <ReportDelta current={curKpis.bookings} previous={prevKpis?.bookings} /> },
          { label: "ATTENDED",       value: kpis.attended.toLocaleString("id-ID"),       tone: "success",
            trend: <ReportDelta current={curKpis.attended} previous={prevKpis?.attended} /> },
          { label: "NO-SHOWS",       value: kpis.noShow.toLocaleString("id-ID"),         tone: "error",
            trend: <ReportDelta current={curKpis.noShow} previous={prevKpis?.noShow} lowerIsBetter /> },
          { label: "AVG BOOKINGS/SESSION", value: kpis.avgAtt.toFixed(1),
            trend: <ReportDelta current={curKpis.avgBookings} previous={prevKpis?.avgBookings} /> },
          {
            label: "AVG CAPACITY %",
            // Only sessions with a capacity count - an unlimited class has no "full" to measure against.
            value: `${curKpis.avgCapPct.toFixed(1)}%`,
            tone: curKpis.avgCapPct >= 75 ? "success" : curKpis.avgCapPct >= 50 ? "warning" : "error",
            grade: true,
            trend: <ReportDelta current={curKpis.avgCapPct} previous={prevKpis?.avgCapPct} />,
          },
          {
            label: "EMPTY SESSIONS",
            value: curKpis.emptySessions.toLocaleString("id-ID"),
            tone: "warning",
            trend: <ReportDelta current={curKpis.emptySessions} previous={prevKpis?.emptySessions} lowerIsBetter />,
          },
        ]} />
        </div>
      </ReportSection>

      <ReportSection tab="classes" id="highlights">
        <div data-help="reports-classes-highlight">
        <ReportHighlightCard
          eyebrow="Highest Booked Class"
          title={kpis.highestBookedClass?.name ?? ""}
          metric={kpis.highestBookedClass?.totalBookings.toLocaleString("id-ID") ?? "0"}
          metricLabel="Bookings"
          badge="Class Report"
          description={
            kpis.highestBookedClass
              ? `${kpis.highestBookedClass.sessions.toLocaleString("id-ID")} sessions · ${kpis.highestBookedClass.avgBookings.toFixed(1)} average bookings`
              : undefined
          }
          emptyTitle="No booked classes yet"
          emptyDescription="No class bookings were found in the selected period."
        />
        </div>

        {/*  KPI row 2 - insights (system design StatBar)  */}
        <div data-help="reports-classes-insights">
        <StatBar stats={([
          { Icon: Star,          label: "MOST POPULAR",    value: kpis.mostPopular?.name  ?? "—", sub: kpis.mostPopular  ? `${kpis.mostPopular.avgBookings.toFixed(1)} avg`  : undefined },
          { Icon: TrendingDown,  label: "LEAST POPULAR",   value: kpis.leastPopular?.name ?? "—", sub: kpis.leastPopular ? `${kpis.leastPopular.avgBookings.toFixed(1)} avg` : undefined },
          { Icon: Clock,         label: "BEST TIME SLOT",  value: kpis.bestSlot?.time     ?? "—", sub: kpis.bestSlot     ? `${kpis.bestSlot.avg.toFixed(1)} avg`             : undefined },
          { Icon: AlertTriangle, label: "HIGHEST NO-SHOW", value: kpis.highestNS?.name    ?? "—", sub: kpis.highestNS    ? `${kpis.highestNS.noShowRate.toFixed(0)}%`         : undefined },
          { Icon: Trophy,        label: "TOP COACH LOAD",  value: kpis.topCoach?.name     ?? "—", sub: kpis.topCoach     ? `${kpis.topCoach.sessions} classes`                : undefined },
        ] as { Icon: React.FC<{ className?: string }>; label: string; value: string; sub?: string }[]).map(({ Icon, label, value, sub }) => ({
          label: (
            <span className="inline-flex items-center gap-1.5">
              <Icon className="w-3 h-3 text-muted-foreground/40 shrink-0" />{label}
            </span>
          ),
          value,
          valueClass: "!text-base !shrink !min-w-0 truncate",
          sublabel: sub,
        }))} />
        </div>
      </ReportSection>

      <ReportSection tab="classes" id="lists">
        {/*  Per-class report table (preview - full list on its own page)  */}
        <div data-help="reports-classes-sessions" className="bg-card rounded-xl overflow-hidden">
          <div className="flex items-center justify-between gap-2 px-5 py-4 border-b border-white/[0.06]">
            <ReportCardTitle className="text-sm sm:text-base font-black tracking-wide text-accent" data-help="reports-classes-more" onShowMore={openSessionsList}>PER SESSION REPORT</ReportCardTitle>
            <div className="flex items-center gap-3">
              <span className="text-xs text-muted-foreground">{filteredSessions.length} sessions</span>
            </div>
          </div>

          {filteredSessions.length === 0 ? (
            <p className="text-sm text-muted-foreground px-5 py-8">
              No sessions found for the selected filters.
            </p>
          ) : (
            <PerSessionTableView
              rows={previewRows}
              sortCol={sortCol}
              sortDir={sortDir}
              onSort={handleSort}
            />
          )}
        </div>
      </ReportSection>
    </div>
  );
}
