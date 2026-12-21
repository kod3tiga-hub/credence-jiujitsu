import { Fragment } from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight, Camera, ChevronDown, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { classLevelLabel } from "@/lib/classLevel";
import { jakartaTime } from "@/lib/portalFormat";
import { AUDIENCE_TAG_CLASS } from "@/lib/tagStyles";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { SortIcon } from "@/components/shared/SortIcon";
import { StatusChip } from "@/components/shared/StatusChip";
import { CoachChip } from "@/components/shared/CoachChip";
import { RECORD_ROW_CLS, RecordLink, RecordRowLink, useRecordPathResolver } from "@/components/admin/RecordLink";
import { useCoachIdByAccount } from "@/hooks/useCoachIdLookup";
import type { RecordTarget } from "@/lib/recordLinks";
import { beltText } from "@/components/admin/reports/members/memberAttendanceData";
import { notCheckedInMeta } from "@/lib/bookingStatus";
import {
  formatSessionDate,
  formatSessionTime,
  sessionRowTarget,
  type SessionRow,
  type SessionSortCol,
  type SessionSortDir,
} from "./classSessionsData";
import { NO_ATTENDANCE, type SessionAttendee } from "./classSessionAttendees";

const COLUMNS: { col: SessionSortCol; label: string; right: boolean }[] = [
  { col: "date",      label: "Date",    right: false },
  { col: "time",      label: "Time",    right: false },
  { col: "class",     label: "Class",   right: false },
  { col: "level",     label: "Level",   right: false },
  { col: "coach",     label: "Coach",   right: false },
  { col: "cap",       label: "Cap",     right: true  },
  { col: "booked",    label: "Booked",  right: true  },
  { col: "attended",  label: "Att.",    right: true  },
  { col: "noshow",    label: "No-show", right: true  },
  { col: "cancelled", label: "Canc.",   right: true  },
  { col: "attPct",    label: "Att %",   right: true  },
  { col: "capPct",    label: "Cap %",   right: true  },
];
/** In the recap (`detail`) Members and Photos sit right after Coach, so a laptop shows them without a sideways scroll. */
const LEAD_COLUMNS = COLUMNS.slice(0, 5);

/** An attendee's own page: a member or child → Member Detail, a coach who trained → Coach Detail. */
const attendeeTarget = (a: SessionAttendee, coachIdOf: (userId: string) => string | null): RecordTarget =>
  a.kind === "coach" ? { type: "coach", id: coachIdOf(a.id) } : { type: "member", id: a.id };
const TAIL_COLUMNS = COLUMNS.slice(5);

/** The class recap on the full Per Session page: who attended, photos, expandable rows. */
export interface SessionDetailProps {
  /** Who attended each session (`SessionRow.key`); undefined while loading. */
  attendees: Map<string, SessionAttendee[]> | undefined;
  /** Whose booking is still waiting to be checked in (`SessionRow.key`); listed only for `row.notCheckedIn > 0`. */
  notCheckedIn: Map<string, SessionAttendee[]> | undefined;
  /** Photos per session (`SessionRow.key`); null hides the column (the viewer cannot read session photos), undefined while loading. */
  photoCounts: Map<string, number> | null | undefined;
  /** Open rows (`SessionRow.key`); Expand all puts every listed session in it. */
  expandedKeys: ReadonlySet<string>;
  onToggle: (row: SessionRow) => void;
  onOpenPhotos: (row: SessionRow) => void;
}

interface Props {
  rows: SessionRow[];
  sortCol: SessionSortCol;
  sortDir: SessionSortDir;
  onSort: (col: SessionSortCol) => void;
  /** Without it (the Classes tab preview) each row is a link to its session in Bookings; with it a row click expands the row. */
  detail?: SessionDetailProps;
}

/**
 * People in an expanded row: name, Kids tag or `CoachChip`, belt and - for attendees - check-in time.
 * Attendees flow in columns; the not-checked-in list is one name per line (`vertical`), a to-do list.
 */
function PeopleList({ people, showCheckIn, vertical = false }: { people: SessionAttendee[]; showCheckIn: boolean; vertical?: boolean }) {
  const coachIdOf = useCoachIdByAccount();
  return (
    <ul
      data-help-private
      className={vertical ? "max-w-md space-y-2" : "grid grid-cols-1 gap-x-6 gap-y-2 sm:grid-cols-2 lg:grid-cols-3"}
    >
      {people.map((a) => (
        <li key={`${a.kind}-${a.id}`} className="flex items-center justify-between gap-3 text-sm">
          <span className="flex min-w-0 items-center gap-1.5">
            <RecordLink to={attendeeTarget(a, coachIdOf)} className="truncate font-semibold text-foreground">{a.name}</RecordLink>
            {a.kind === "child" && (
              <span className={cn("shrink-0 rounded border px-1.5 py-0.5 text-[10px] font-semibold", AUDIENCE_TAG_CLASS.kids)}>Kids</span>
            )}
            {a.kind === "coach" && <CoachChip />}
          </span>
          <span className="flex shrink-0 items-center gap-3 text-xs text-muted-foreground">
            <span>{beltText(a.beltRank, a.beltStripes)}</span>
            {showCheckIn && <span className="tabular-nums">{a.checkedInAt ? jakartaTime(a.checkedInAt) : "—"}</span>}
          </span>
        </li>
      ))}
    </ul>
  );
}

export default function PerSessionTableView({ rows, sortCol, sortDir, onSort, detail }: Props) {
  const coachIdOf = useCoachIdByAccount();
  const pathOf = useRecordPathResolver();
  const showPhotos = !!detail && detail.photoCounts !== null;
  const colCount = COLUMNS.length + (detail ? 2 : 0) + (showPhotos ? 1 : 0);
  const header = ({ col, label, right }: (typeof COLUMNS)[number]) => (
    <th
      key={col}
      onClick={() => onSort(col)}
      className={cn(
        "p-3 font-black text-xs cursor-pointer select-none hover:text-foreground whitespace-nowrap transition-colors",
        right ? "text-right" : "text-left",
      )}
    >
      <span className="inline-flex items-center">
        {label}
        <SortIcon col={col} sortCol={sortCol} sortDir={sortDir} />
      </span>
    </th>
  );
  return (
    <div className="overflow-x-auto">
      <table className={cn("w-full", !detail ? "min-w-[940px]" : showPhotos ? "min-w-[1360px]" : "min-w-[1290px]")}>
        <thead className="bg-muted/50 sticky top-0 z-10">
          <tr className="border-b border-accent/20">
            {detail && <th className="w-8 p-3" aria-label="Expand" />}
            {(detail ? LEAD_COLUMNS : COLUMNS).map(header)}
            {detail && <th className="p-3 font-black text-xs text-left whitespace-nowrap">Members</th>}
            {showPhotos && <th className="p-3 font-black text-xs text-right whitespace-nowrap">Photos</th>}
            {detail && TAIL_COLUMNS.map(header)}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const attColor = row.attended === 0
              ? "text-muted-foreground/40"
              : row.attPct >= 80 ? "text-accent"
              : row.attPct >= 50 ? "text-amber-400"
              : "text-red-400";
            const nsColor = row.noShow === 0
              ? "text-muted-foreground/40"
              : row.noShow > 3 ? "text-red-400"
              : "text-amber-400";
            const capColor = row.capPct >= 80
              ? "text-accent"
              : row.capPct >= 50 ? "text-amber-400"
              : "text-muted-foreground";
            const attendees = detail?.attendees;
            const list = attendees?.get(row.key) ?? [];
            const waitingList = detail?.notCheckedIn?.get(row.key) ?? [];
            const waiting = row.notCheckedIn > 0 ? notCheckedInMeta(row.notCheckedIn) : null;
            const photos = detail?.photoCounts?.get(row.key) ?? 0;
            const open = !!detail?.expandedKeys.has(row.key);
            const bookingsPath = pathOf(sessionRowTarget(row));
            const tr = (
                <tr
                  data-help="report-sessions-row"
                  onClick={detail ? () => detail.onToggle(row) : undefined}
                  aria-expanded={detail ? open : undefined}
                  className={cn(
                    "border-b border-accent/10 hover:bg-muted/20",
                    detail ? "cursor-pointer" : bookingsPath && RECORD_ROW_CLS,
                    open && "bg-muted/20",
                  )}
                >
                  {detail && (
                    <td className="p-3 text-muted-foreground">
                      {open ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                    </td>
                  )}
                  <td className="p-3 text-sm text-muted-foreground whitespace-nowrap">
                    {/* The preview row is one link to the session; the coach names above it keep their own. */}
                    {detail ? formatSessionDate(row.bookingDate) : <RecordRowLink to={sessionRowTarget(row)}>{formatSessionDate(row.bookingDate)}</RecordRowLink>}
                  </td>
                  <td className="p-3 text-sm text-muted-foreground tabular-nums">
                    {formatSessionTime(row.startTime)}
                  </td>
                  <td className="p-3 text-sm font-bold whitespace-nowrap">{row.className}</td>
                  <td className={cn("p-3 text-sm text-muted-foreground", detail && "whitespace-nowrap")}>{row.skillLevel ? classLevelLabel(row.skillLevel) : "—"}</td>
                  <td className="p-3 text-sm text-muted-foreground whitespace-nowrap">
                    {row.coachNames.map((name, i) => (
                      <Fragment key={`${name}-${i}`}>
                        {i > 0 && " · "}
                        {/* The ids line up with the names unless a coach is unknown; then the name stays plain text. */}
                        <RecordLink to={{ type: "coach", id: row.coachIds.length === row.coachNames.length ? row.coachIds[i] : null }}>{name}</RecordLink>
                      </Fragment>
                    ))}
                  </td>
                  {detail && (
                    <td data-help-private className="p-3 text-sm text-muted-foreground min-w-[220px] leading-snug">
                      {row.attended === 0
                        ? !waiting && <StatusChip tone={NO_ATTENDANCE.tone}>{NO_ATTENDANCE.label}</StatusChip>
                        : attendees ? list.map((a, i) => (
                          <Fragment key={`${a.kind}-${a.id}`}>
                            {i > 0 && ", "}
                            <RecordLink to={attendeeTarget(a, coachIdOf)}>{a.name}</RecordLink>
                          </Fragment>
                        )) : "…"}
                      {waiting && (
                        <span className={cn("block", row.attended > 0 && "mt-1.5")}>
                          <StatusChip tone={waiting.tone}>{waiting.label}</StatusChip>
                        </span>
                      )}
                    </td>
                  )}
                  {showPhotos && (
                    <td className="p-3 text-sm text-right">
                      {detail?.photoCounts === undefined ? (
                        <span className="text-muted-foreground">…</span>
                      ) : photos > 0 ? (
                        <button
                          type="button"
                          data-help="report-sessions-photos"
                          onClick={(e) => { e.stopPropagation(); detail?.onOpenPhotos(row); }}
                          aria-label={`View ${photos} photo${photos === 1 ? "" : "s"}`}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-border px-2 py-1 font-bold tabular-nums text-foreground transition-colors hover:border-accent/50"
                        >
                          <Camera className="h-3.5 w-3.5 text-muted-foreground" /> {photos}
                        </button>
                      ) : (
                        <span className="text-muted-foreground/40">—</span>
                      )}
                    </td>
                  )}
                  <td className="p-3 text-sm text-right text-muted-foreground tabular-nums">
                    {row.capacity || "—"}
                  </td>
                  <td className="p-3 text-sm text-right font-bold tabular-nums">{row.booked}</td>
                  <td className={cn("p-3 text-sm text-right font-bold tabular-nums", attColor)}>
                    {row.attended}
                  </td>
                  <td className={cn("p-3 text-sm text-right font-bold tabular-nums", nsColor)}>
                    {row.noShow}
                  </td>
                  <td className="p-3 text-sm text-right text-muted-foreground tabular-nums">
                    {row.cancelled || "—"}
                  </td>
                  <td className="p-3 text-sm text-right font-bold tabular-nums">
                    {row.booked > 0 ? `${row.attPct.toFixed(1)}%` : "—"}
                  </td>
                  <td className={cn("p-3 text-sm text-right font-bold tabular-nums", capColor)}>
                    {row.capacity > 0 ? `${row.capPct.toFixed(1)}%` : "—"}
                  </td>
                </tr>
            );
            if (!detail) {
              return (
                <Tooltip key={row.key} delayDuration={400}>
                  <TooltipTrigger asChild>{tr}</TooltipTrigger>
                  <TooltipContent side="bottom">Click to see it in booking page</TooltipContent>
                </Tooltip>
              );
            }
            return (
              <Fragment key={row.key}>
                {tr}
                {open && (
                  <tr className="border-b border-accent/10 bg-muted/10">
                    <td colSpan={colCount} className="px-5 py-4">
                      <div data-help="report-sessions-attendees" className="space-y-3">
                        {!attendees ? (
                          <p className="text-sm text-muted-foreground">Loading…</p>
                        ) : list.length === 0 ? (
                          <p className="text-sm text-muted-foreground">No one attended this session.</p>
                        ) : (
                          <PeopleList people={list} showCheckIn />
                        )}
                        {waiting && attendees && (
                          <div data-help="report-sessions-waiting" className="space-y-2 border-t border-white/[0.06] pt-3">
                            <div className="flex flex-wrap items-center gap-2">
                              <StatusChip tone={waiting.tone}>{waiting.label}</StatusChip>
                              <span className="text-xs text-muted-foreground">Check them in or mark them absent in Bookings.</span>
                            </div>
                            {waitingList.length > 0 && <PeopleList people={waitingList} showCheckIn={false} vertical />}
                          </div>
                        )}
                        {/* A real link to the session; hidden for a viewer who cannot open Bookings. */}
                        {bookingsPath && (
                          <Link
                            to={bookingsPath}
                            data-help="report-sessions-open-bookings"
                            className="inline-flex items-center gap-2 rounded-xl border border-border bg-card px-3 py-2 text-xs font-semibold text-foreground transition-colors hover:border-accent/50"
                          >
                            <ArrowUpRight className="h-3.5 w-3.5" /> Open in Bookings
                          </Link>
                        )}
                      </div>
                    </td>
                  </tr>
                )}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
