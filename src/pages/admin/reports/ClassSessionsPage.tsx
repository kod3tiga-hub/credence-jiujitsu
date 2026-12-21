import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, ChevronsDownUp, ChevronsUpDown } from "lucide-react";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { ReportDateRangeFilter } from "@/components/admin/reports/ReportDateRangeFilter";
import { AdminLoadFailed, AdminSlowLine, REPORT_LOAD_SAFETY } from "@/components/admin/AdminLoadState";
import { loadFailed } from "@/lib/recoveryHelp";
import ExportButton from "@/components/shared/ExportButton";
import DataPaginationControls from "@/components/shared/DataPaginationControls";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { StatusChip } from "@/components/shared/StatusChip";
import { notCheckedInMeta } from "@/lib/bookingStatus";
import { PhotoLightbox, type LightboxPhoto } from "@/components/shared/PhotoLightbox";
import { useAuthContext } from "@/contexts/AuthContext";
import { canAccessAdminPath } from "@/lib/adminAccess";
import { recordPath } from "@/lib/recordLinks";
import { sessionPhotoViewerTitle } from "@/lib/sessionPhotoRules";
import { useSessionPhotoCounts, useSessionPhotos, useSessionPhotoUrls } from "@/hooks/useSessionPhotos";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { classLevelLabel } from "@/lib/classLevel";
import { downloadReport, formatReportPeriod, reportFileName, REPORT_FILE_FORMATS, type ReportFileFormat } from "@/lib/reportExport";
import { comparisonPeriod } from "@/lib/reportPeriod";
import { StatBar } from "@/components/admin/StatBar";
import ReportDelta from "@/components/admin/reports/ReportDelta";
import { buildPerSessionReportDocument, classFilterList, classKpis, photoCountsBySession } from "@/components/admin/reports/classes/classReportExport";
import { fetchClassSessionAttendees } from "@/components/admin/reports/classes/classSessionAttendees";
import { useReportDateRange } from "@/hooks/useReportDateRange";
import PerSessionTableView from "@/components/admin/reports/classes/PerSessionTableView";
import { FORM_SELECT_TRIGGER_CLS } from "@/lib/formStyles";
import {
  fetchClassSessions,
  filterClassSessions,
  isEmptySession,
  listedSessions,
  parseSessionStatus,
  SESSION_STATUS_OPTIONS,
  SESSION_URL_PARAM,
  sessionRowTarget,
  sortClassSessions,
  STATUS_URL_PARAM,
  type SessionRow,
  type SessionSortCol,
  type SessionSortDir,
  type SessionStatusFilter,
} from "@/components/admin/reports/classes/classSessionsData";
import { todayJakartaYmd } from "@/lib/format";

const DEFAULT_ROWS_PER_PAGE = 50;
/** Session photos are read under the Bookings grant (`can_view_session_photos`). */
const BOOKINGS_PATH = "/admin/bookings";

export default function ClassSessionsPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { rangePreset, setRangePreset, customFrom, setCustomFrom, customTo, setCustomTo, dateRange } = useReportDateRange();

  const today   = todayJakartaYmd();
  const fromDate = dateRange.from || "2020-01-01";
  const toDate   = dateRange.to   || today;
  // What the period is compared with, the same rule as the Reports tabs; none for All Time.
  const comparison = useMemo(() => comparisonPeriod(rangePreset, dateRange), [rangePreset, dateRange]);

  // Seed from the Class/Coach/Level filters the Per Session Report title (ClassesTab) carries over -
  // read once on mount, same pattern as the date-range params above.
  const [filterClass, setFilterClass] = useState(() => searchParams.get("class") || "all");
  const [filterCoach, setFilterCoach] = useState(() => searchParams.get("coach") || "all");
  const [filterLevel, setFilterLevel] = useState(() => searchParams.get("level") || "all");
  const [sortCol, setSortCol]         = useState<SessionSortCol>("date");
  const [sortDir, setSortDir]         = useState<SessionSortDir>("asc");
  const [page, setPage]               = useState(1);
  const [rowsPerPage, setRowsPerPage] = useState(DEFAULT_ROWS_PER_PAGE);
  // Class recap: sessions nobody attended are hidden unless asked for.
  const [showEmpty, setShowEmpty]     = useState(false);
  // Status filter: seeded from `?status=` - the daily check-in alert opens Needs check-in.
  const [status, setStatus]           = useState<SessionStatusFilter>(() => parseSessionStatus(searchParams.get(STATUS_URL_PARAM)));
  // The Dashboard sessions card names the session to open: `session=<SessionRow.key>`, read once.
  const [expandedKeys, setExpandedKeys] = useState<ReadonlySet<string>>(() => {
    const opened = searchParams.get(SESSION_URL_PARAM);
    return new Set(opened ? [opened] : []);
  });
  const [photoSession, setPhotoSession] = useState<SessionRow | null>(null);
  const [photoIndex, setPhotoIndex]   = useState(0);

  // Skip the reset on first mount so the seeded filters above survive - only a
  // user-driven date range change afterwards should clear them.
  const didMountRef = useRef(false);
  useEffect(() => {
    if (!didMountRef.current) {
      didMountRef.current = true;
      return;
    }
    setFilterClass("all");
    setFilterCoach("all");
    setFilterLevel("all");
    setPage(1);
  }, [fromDate, toDate]);

  useEffect(() => { setPage(1); }, [filterClass, filterCoach, filterLevel, sortCol, sortDir, showEmpty, status]);

  const sessionsQuery = useQuery({
    queryKey: ["admin", "class-sessions", fromDate, toDate],
    queryFn: () => fetchClassSessions(fromDate, toDate),
    staleTime: 60_000,
  });
  // `isPending`: offline a first load is paused, not fetching, and must still read as loading.
  const { data: allSessions = [], isPending: isLoading } = sessionsQuery;

  const rostersQuery = useQuery({
    queryKey: ["admin", "class-session-attendees", fromDate, toDate],
    queryFn: () => fetchClassSessionAttendees(fromDate, toDate),
    staleTime: 60_000,
  });
  const { data: rosters } = rostersQuery;

  // The comparison period's sessions, for the ▲▼ under each figure (same key as the Classes tab).
  const { data: previousAll = null } = useQuery({
    queryKey: ["admin", "class-sessions", comparison?.from, comparison?.to],
    queryFn: () => fetchClassSessions(comparison!.from, comparison!.to),
    enabled: !!comparison,
    staleTime: 60_000,
  });

  // A moderator without the Bookings grant reads no session photos - hide the column, not show "-".
  const { isModerator, managedAdminPermissions } = useAuthContext();
  const canSeePhotos = canAccessAdminPath(BOOKINGS_PATH, { isModerator, permissions: managedAdminPermissions });
  const photosQuery = useSessionPhotoCounts(canSeePhotos ? fromDate : null, canSeePhotos ? toDate : null);
  const rawPhotoCounts = photosQuery.data;
  // null = no Photos column; undefined = still loading (the cells show "…" and Export waits), so
  // counts not read yet are never shown or written as "no photos".
  const photoCounts = useMemo(
    () => (!canSeePhotos ? null : rawPhotoCounts ? photoCountsBySession(allSessions, rawPhotoCounts) : undefined),
    [canSeePhotos, allSessions, rawPhotoCounts],
  );

  // A failed read is shown with Try again, never as an empty period - the photo counts too,
  // or a failed read would show and export every session as unphotographed.
  // A refresh that fails after a load keeps the table (`loadFailed`).
  const pageQueries = [sessionsQuery, rostersQuery, ...(canSeePhotos ? [photosQuery] : [])];
  const pageFailed = loadFailed(pageQueries);

  const classOptions = useMemo(() => [...new Set(allSessions.map((s) => s.className))].sort(), [allSessions]);
  const coachOptions = useMemo(() => [...new Set(allSessions.flatMap((s) => s.coachNames))].sort(), [allSessions]);
  const levelOptions = useMemo(
    () => [...new Set(allSessions.map((s) => s.skillLevel).filter(Boolean))].sort(),
    [allSessions],
  );

  // Every session the Class / Coach / Level filters keep - the KPIs and the By Class table count these.
  const matchedSessions = useMemo(() => {
    const rows = filterClassSessions(allSessions, { filterClass, filterCoach, filterLevel });
    return sortClassSessions(rows, sortCol, sortDir);
  }, [allSessions, filterClass, filterCoach, filterLevel, sortCol, sortDir]);
  const emptyCount = useMemo(() => matchedSessions.filter(isEmptySession).length, [matchedSessions]);
  const previousSessions = useMemo(
    () => (comparison && previousAll ? filterClassSessions(previousAll, { filterClass, filterCoach, filterLevel }) : null),
    [comparison, previousAll, filterClass, filterCoach, filterLevel],
  );
  const curKpis = useMemo(() => classKpis(matchedSessions), [matchedSessions]);
  const prevKpis = useMemo(() => (previousSessions ? classKpis(previousSessions) : null), [previousSessions]);
  // Bookings of ended sessions nobody has checked in or marked absent yet - always listed.
  const notCheckedInCount = useMemo(() => matchedSessions.reduce((n, s) => n + s.notCheckedIn, 0), [matchedSessions]);
  // What the table (and the Sessions / Attendance tables of the file) list.
  const filteredSessions = useMemo(
    () => listedSessions(matchedSessions, status, showEmpty),
    [matchedSessions, status, showEmpty],
  );

  // The photo viewer: the session's photos, opened at the first one once their links are ready.
  const { data: sessionPhotos = [] } = useSessionPhotos(
    photoSession ? { scheduleId: photoSession.scheduleId, date: photoSession.bookingDate } : null,
    !!photoSession,
  );
  const shownPhotos = useMemo(() => sessionPhotos.filter((p) => !p.storage_removed_at), [sessionPhotos]);
  const { data: photoUrls = {} } = useSessionPhotoUrls(photoSession ? shownPhotos.map((p) => p.storage_path) : []);
  const lightboxPhotos = useMemo<LightboxPhoto[]>(() => {
    if (!photoSession) return [];
    const title = sessionPhotoViewerTitle(photoSession.className, photoSession.bookingDate, photoSession.startTime);
    return shownPhotos
      .filter((p) => photoUrls[p.storage_path])
      .map((p) => ({ key: p.id, src: photoUrls[p.storage_path], alt: `${photoSession.className} session photo`, title, description: p.caption }));
  }, [photoSession, shownPhotos, photoUrls]);
  const openPhotos = (row: SessionRow) => { setPhotoIndex(0); setPhotoSession(row); };
  // Bookings = do, Reports = read: check-ins are done in Bookings, so the "not checked in"
  // chip opens the earliest session still waiting there.
  const canOpenBookings = canSeePhotos;
  const firstWaiting = useMemo(
    () => [...matchedSessions]
      .filter((s) => s.notCheckedIn > 0)
      .sort((a, b) => a.bookingDate.localeCompare(b.bookingDate) || a.startTime.localeCompare(b.startTime))[0] ?? null,
    [matchedSessions],
  );

  // Expand all opens every listed session, on every page; a row click still toggles one row.
  const allExpanded = filteredSessions.length > 0 && filteredSessions.every((s) => expandedKeys.has(s.key));
  const toggleAll = () => setExpandedKeys(allExpanded ? new Set() : new Set(filteredSessions.map((s) => s.key)));
  const toggleRow = (row: SessionRow) =>
    setExpandedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(row.key)) next.delete(row.key);
      else next.add(row.key);
      return next;
    });

  const totalPages = Math.max(1, Math.ceil(filteredSessions.length / rowsPerPage));
  const safePage   = Math.min(page, totalPages);
  const pagedRows  = filteredSessions.slice((safePage - 1) * rowsPerPage, safePage * rowsPerPage);

  const handleSort = (col: SessionSortCol) => {
    if (sortCol === col) setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    else { setSortCol(col); setSortDir("asc"); }
  };

  // KPI drill-down: a tile sets the Status filter to the sessions behind its number; a
  // second click on the same tile goes back to the default list. Sessions lists every session.
  const allListed = status === "all" && showEmpty;
  const drillTo = (target: SessionStatusFilter) => {
    if (status === target) { setStatus("all"); return; }
    setStatus(target);
  };
  const toggleAllSessions = () => {
    if (allListed) { setShowEmpty(false); return; }
    setStatus("all");
    setShowEmpty(true);
  };
  const tileHint = (on: boolean, what: string) => (on ? "Click to show the default list again" : `Click to list ${what}`);

  const hasFilters = filterClass !== "all" || filterCoach !== "all" || filterLevel !== "all" || status !== "all";
  const emptyHidden = !filteredSessions.some(isEmptySession);
  const handleExport = (fmt: ReportFileFormat) => {
    if (!rosters || photoCounts === undefined) return;
    const period = { from: fromDate, to: toDate };
    return downloadReport(
      buildPerSessionReportDocument({
        sessions: matchedSessions,
        previousSessions,
        period,
        comparedWith: comparison,
        filters: classFilterList({ filterClass, filterCoach, filterLevel, status }),
        showEmpty,
        status,
        attendees: rosters.attended,
        photoCounts,
      }),
      fmt,
      reportFileName("per-session-report", period, fmt),
    );
  };

  return (
    <div className="space-y-4">
      <AdminPageHeader
        title="PER SESSION REPORT"
        category={["REPORTS", "CLASS"]}
        subtitle="Every class session in the selected period — attendance, no-shows, and capacity."
        actions={
          <>
            <Tooltip delayDuration={0}>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  onClick={() => navigate("/admin/reports?tab=classes")}
                  className="rounded-xl bg-card border border-border p-2 hover:border-accent/50 transition-colors"
                  aria-label="Back to reports"
                  data-help="report-sessions-back"
                >
                  <ArrowLeft className="w-4 h-4 text-foreground" />
                </button>
              </TooltipTrigger>
              <TooltipContent side="bottom">Back to reports</TooltipContent>
            </Tooltip>
            <span data-help="report-sessions-export" className="inline-flex">
              <ExportButton formats={REPORT_FILE_FORMATS} onExport={handleExport} disabled={pageFailed || matchedSessions.length === 0 || !rosters || photoCounts === undefined} />
            </span>
          </>
        }
      />

      <div data-help="report-sessions-range">
      <ReportDateRangeFilter
        rangePreset={rangePreset}
        onRangePresetChange={setRangePreset}
        customFrom={customFrom}
        customTo={customTo}
        onCustomFromChange={setCustomFrom}
        onCustomToChange={setCustomTo}
        resolvedFrom={fromDate}
        resolvedTo={toDate}
        onReset={() => { setRangePreset("month"); setCustomFrom(""); setCustomTo(""); }}
      />
      {comparison && (
        <p data-help="report-sessions-comparison" className="mt-2 text-xs text-muted-foreground">
          <span className="text-accent">▲▼</span> vs <span className="text-foreground/80">{formatReportPeriod(comparison)}</span>
          <span className="text-muted-foreground/60"> · {comparison.label}</span>
        </p>
      )}
      </div>

      <div data-help="report-sessions-filters" className="flex items-center gap-2 overflow-x-auto">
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

        <Select value={status} onValueChange={(v) => setStatus(parseSessionStatus(v))}>
          <SelectTrigger
            data-help="report-sessions-status"
            className={cn(
              FORM_SELECT_TRIGGER_CLS, "h-9 min-w-[150px] text-xs",
              status !== "all" && "border-accent bg-accent/5",
            )}
          >
            <SelectValue placeholder="All statuses" />
          </SelectTrigger>
          <SelectContent>
            {SESSION_STATUS_OPTIONS.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
          </SelectContent>
        </Select>

        {hasFilters && (
          <button
            type="button"
            onClick={() => { setFilterClass("all"); setFilterCoach("all"); setFilterLevel("all"); setStatus("all"); }}
            className="rounded-xl bg-card border border-border px-3 py-2 text-xs font-semibold text-muted-foreground hover:border-accent/50 hover:text-foreground transition-colors"
          >
            Clear
          </button>
        )}
      </div>

      {/* Figures for every session the filters keep, compared with the previous period; a
          tile click lists the sessions behind it. */}
      {!isLoading && !pageFailed && (
        <div data-help="report-sessions-kpis">
          <StatBar stats={[
            { label: "SESSIONS", value: curKpis.sessions.toLocaleString("id-ID"),
              trend: <ReportDelta current={curKpis.sessions} previous={prevKpis?.sessions} />,
              onClick: toggleAllSessions, isFiltered: allListed, title: tileHint(allListed, "every session, the empty ones included") },
            { label: "BOOKINGS", value: curKpis.bookings.toLocaleString("id-ID"),
              trend: <ReportDelta current={curKpis.bookings} previous={prevKpis?.bookings} />,
              onClick: () => drillTo("booked"), isFiltered: status === "booked", title: tileHint(status === "booked", "the sessions with bookings") },
            { label: "ATTENDED", value: curKpis.attended.toLocaleString("id-ID"), tone: "success",
              trend: <ReportDelta current={curKpis.attended} previous={prevKpis?.attended} />,
              onClick: () => drillTo("attended"), isFiltered: status === "attended", title: tileHint(status === "attended", "the sessions someone attended") },
            { label: "ATTENDANCE RATE", value: `${curKpis.attendanceRate.toFixed(1)}%`,
              trend: <ReportDelta current={curKpis.attendanceRate} previous={prevKpis?.attendanceRate} /> },
            { label: "NO-SHOWS", value: curKpis.noShow.toLocaleString("id-ID"), tone: "error",
              trend: <ReportDelta current={curKpis.noShow} previous={prevKpis?.noShow} lowerIsBetter />,
              onClick: () => drillTo("no_shows"), isFiltered: status === "no_shows", title: tileHint(status === "no_shows", "the sessions with no-shows") },
          ]} />
        </div>
      )}

      <div data-help="report-sessions-table" className="bg-card rounded-xl overflow-hidden">
        <div className="flex items-center justify-between gap-2 px-5 py-4 border-b border-white/[0.06]">
          <h2 className="text-sm sm:text-base font-black tracking-wide text-accent">PER SESSION REPORT</h2>
          <div className="flex flex-wrap items-center justify-end gap-x-4 gap-y-2">
            {!pageFailed && (
              <span className="text-xs text-muted-foreground">
                {filteredSessions.length} sessions
                {emptyCount > 0 && ` · ${emptyCount} with no attendance${emptyHidden ? " (hidden)" : ""}`}
              </span>
            )}
            {notCheckedInCount > 0 && (
              <span data-help="report-sessions-not-checked-in">
                {canOpenBookings && firstWaiting ? (
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Link to={recordPath(sessionRowTarget(firstWaiting))} className="rounded-xl transition-opacity hover:opacity-80">
                        <StatusChip tone={notCheckedInMeta(notCheckedInCount).tone}>{notCheckedInMeta(notCheckedInCount).label}</StatusChip>
                      </Link>
                    </TooltipTrigger>
                    <TooltipContent>Check them in or mark them absent in Bookings</TooltipContent>
                  </Tooltip>
                ) : (
                  <StatusChip tone={notCheckedInMeta(notCheckedInCount).tone}>{notCheckedInMeta(notCheckedInCount).label}</StatusChip>
                )}
              </span>
            )}
            {filteredSessions.length > 0 && (
              <button
                type="button"
                data-help="report-sessions-expand-all"
                onClick={toggleAll}
                aria-pressed={allExpanded}
                className="inline-flex items-center gap-1.5 rounded-xl bg-card border border-border px-3 py-2 text-xs font-semibold text-muted-foreground hover:border-accent/50 hover:text-foreground transition-colors"
              >
                {allExpanded
                  ? <><ChevronsDownUp className="h-3.5 w-3.5" /> Collapse all</>
                  : <><ChevronsUpDown className="h-3.5 w-3.5" /> Expand all</>}
              </button>
            )}
            {/* A chosen status lists exactly its sessions, so the switch only acts on All statuses. */}
            <label
              data-help="report-sessions-empty"
              className={cn(
                "flex items-center gap-2 text-xs font-semibold text-muted-foreground",
                status === "all" ? "cursor-pointer" : "cursor-not-allowed opacity-50",
              )}
            >
              <Switch checked={showEmpty} onCheckedChange={setShowEmpty} disabled={status !== "all"} aria-label="Show empty sessions" />
              Show empty sessions
            </label>
          </div>
        </div>

        {pageFailed ? (
          <AdminLoadFailed title="Couldn't load the sessions" queries={pageQueries} safety={REPORT_LOAD_SAFETY} className="m-4" />
        ) : isLoading ? (
          <div className="p-5 space-y-2">
            {[1, 2, 3, 4, 5].map((i) => <div key={i} className="h-10 rounded-lg bg-muted/30 animate-pulse" />)}
            <AdminSlowLine />
          </div>
        ) : filteredSessions.length === 0 ? (
          <div className="space-y-3 px-5 py-8">
            <p className="text-sm text-muted-foreground">
              {matchedSessions.length === 0
                ? "No sessions found for the selected filters."
                : status === "needs_check_in"
                  ? "Every booking in this period is checked in, marked absent or cancelled: nothing is waiting."
                  : status !== "all"
                    ? `No session in this period matches “${SESSION_STATUS_OPTIONS.find((o) => o.value === status)?.label}”. Choose All statuses to see the rest.`
                    : "No one attended a session in this period, and no booking is waiting to be checked in. Turn on Show empty sessions to list them."}
            </p>
            {canOpenBookings && (
              <p className="text-sm text-muted-foreground">
                Attendance is recorded in Bookings: a member appears here once checked in there.{" "}
                <button type="button" onClick={() => navigate("/admin/bookings")} className="font-semibold text-accent hover:underline">
                  Open Bookings
                </button>
              </p>
            )}
          </div>
        ) : (
          <>
            <PerSessionTableView
              rows={pagedRows}
              sortCol={sortCol}
              sortDir={sortDir}
              onSort={handleSort}
              detail={{
                attendees: rosters?.attended,
                notCheckedIn: rosters?.notCheckedIn,
                photoCounts,
                expandedKeys,
                onToggle: toggleRow,
                onOpenPhotos: openPhotos,
              }}
            />
            <div data-help="report-sessions-pages" className="px-5 pb-4 border-t border-white/[0.06] pt-2">
              <DataPaginationControls
                totalItems={filteredSessions.length}
                currentPage={safePage}
                totalPages={totalPages}
                rowsPerPage={rowsPerPage}
                onRowsPerPageChange={(r) => { setRowsPerPage(r); setPage(1); }}
                onPageChange={setPage}
                itemLabel="sessions"
              />
            </div>
          </>
        )}
      </div>

      <PhotoLightbox
        photos={lightboxPhotos}
        index={photoSession && lightboxPhotos.length > 0 ? Math.min(photoIndex, lightboxPhotos.length - 1) : null}
        onChange={(i) => (i === null ? setPhotoSession(null) : setPhotoIndex(i))}
      />
    </div>
  );
}
