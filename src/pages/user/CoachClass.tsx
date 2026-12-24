import { useState } from "react";
import { LOAD_SAFETY, PortalLoadFailed, PortalPageLoading } from "@/components/portal/PortalLoadState";
import { loadFailed } from "@/lib/recoveryHelp";
import { Navigate, useSearchParams } from "react-router-dom";
import { useIsPortalDesktop } from "@/hooks/usePortalLayout";
import { teachingOf, useClock, useCoachAttendance, useCoachDates, useCoachTimetable } from "@/hooks/useCoachPortal";
import { teachingState } from "@/services/portal/coachTeaching";
import { mediumDate } from "@/lib/portalFormat";
import { cn } from "@/lib/utils";
import { PButton, PRIMARY_BTN, StickyActionBar } from "@/components/portal/PortalUI";
import { CheckInDialog, CheckOutDialog, ClassDetailBody, DoneBar, WaitBar, opensAt } from "@/components/portal/CoachParts";
import { COACH_PATHS } from "@/components/portal/CoachShell";

/**
 * One class for the coach on the phone: who teaches it, its level and description, and who is
 * booked (`coach_session_roster`). On desktop the same detail opens as a drawer on the Schedule
 * page, so this route hands over to it.
 *
 * Today's own session keeps Check In / Check Out pinned at the bottom (the same dialogs and RPCs as
 * the Coach tab), so the coach never scrolls past the roster to act.
 */
export default function CoachClass() {
  const desktop = useIsPortalDesktop();
  const [params] = useSearchParams();
  const date = params.get("date") ?? "";
  const session = params.get("session") ?? "";
  const { today, from14 } = useCoachDates();
  const now = useClock();
  const { byDate, isPending, coachId, queries: timetableQueries } = useCoachTimetable(date || today, 1);
  const attendanceQ = useCoachAttendance(from14);
  const { data: attendance = [], isPending: attPending } = attendanceQ;
  // Without the attendance a taught class would offer Check In again.
  const queries = [timetableQueries, attendanceQ];
  const [ciOpen, setCiOpen] = useState(false);
  const [coOpen, setCoOpen] = useState(false);
  if (!date || !session) return <Navigate to={COACH_PATHS.schedule} replace />;
  if (desktop) return <Navigate to={COACH_PATHS.schedule} replace state={{ date, session }} />;
  if (loadFailed(queries))
    return <PortalLoadFailed title="Couldn't load this class" safety={LOAD_SAFETY.coach} page="Class details" queries={queries} />;
  if (isPending || attPending) return <PortalPageLoading />;
  const s = (byDate.get(date) ?? []).find((x) => x.scheduleId === session);
  if (!s) return <Navigate to={COACH_PATHS.schedule} replace />;
  const mine = !!coachId && s.coachIds.includes(coachId);
  const teachesToday = mine && date === today;
  const att = attendance.find((a) => a.schedule_id === s.scheduleId && a.session_date === date);
  const kind = teachesToday ? teachingState(teachingOf(s), att, today, now).kind : null;
  const action =
    kind === "open" ? <PButton tier="primary" onClick={() => setCiOpen(true)} className={cn(PRIMARY_BTN, "min-h-[52px] w-full text-[17px]")}>Check In</PButton>
      : kind === "in" ? <PButton tier="primary" onClick={() => setCoOpen(true)} className={cn(PRIMARY_BTN, "min-h-[52px] w-full text-[17px]")}>Check Out</PButton>
        : kind === "before" ? <WaitBar opensAt={opensAt(s)} />
          : kind === "done" ? <DoneBar />
            : null;
  return (
    <div className="flex flex-col gap-6 animate-portal-in">
      <ClassDetailBody s={s} mine={mine} desktop={false} limit={8} when={`${date === today ? "Today · " : ""}${mediumDate(date)} · ${s.start}\u2060–\u2060${s.end}\u00a0WIB`} />
      {action && <StickyActionBar>{action}</StickyActionBar>}
      <CheckInDialog session={ciOpen ? teachingOf(s) : null} open={ciOpen} onOpenChange={setCiOpen} desktop={false} nowMin={now} />
      <CheckOutDialog session={coOpen ? teachingOf(s) : null} attendance={att ?? null} open={coOpen} onOpenChange={setCoOpen} desktop={false} nowMin={now} />
    </div>
  );
}
