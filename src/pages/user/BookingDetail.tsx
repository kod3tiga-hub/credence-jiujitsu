import { useMemo, useState } from "react";
import { LOAD_SAFETY, PortalLoadFailed, PortalPageLoading } from "@/components/portal/PortalLoadState";
import { loadFailed } from "@/lib/recoveryHelp";
import { useNavigate, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { useAuthContext } from "@/contexts/AuthContext";
import { useIsPortalDesktop } from "@/hooks/usePortalLayout";
import { useFamilyBooking } from "@/hooks/useFamilyBooking";
import { fetchPortalBookings, mapPortalBookings, useCoachMap } from "@/hooks/useMemberPortal";
import { peopleKey, useSessionPeople } from "@/hooks/useSessionPeople";
import { bookingRulesFor } from "@/services/bookings/memberBookingService";
import { bookingStatusLabel, type PortalBooking } from "@/services/portal/memberTraining";
import { classLevelLabel } from "@/lib/classLevel";
import { dayEyebrow, jakartaTime, mediumDate, shortDay } from "@/lib/portalFormat";
import { cn } from "@/lib/utils";
import { StickyActionBar, PageTitle, Chip, ClassPhotoImg, PButton, PRIMARY_BTN, SECONDARY_BTN } from "@/components/portal/PortalUI";
import { CancelBookingDialog, CheckInDialog, canCancelNow, checkInOpensLine, checkInWindow } from "@/components/portal/BookingDialogs";
import { bookingLabelTone } from "@/lib/bookingStatus";
import { cancelledByLine } from "@/lib/cancelReasons";
import { PORTAL_PATHS } from "@/components/portal/portalRoutes";

/**
 * One booking: where a member checks in and cancels. The buttons follow the rules the service and
 * the database enforce - Check In only while the class runs, Cancel only more than 4 hours before
 * it starts - and stay visible, disabled, with the reason when they do not apply.
 */

const RULES = bookingRulesFor(false);

export default function BookingDetail() {
  const { id } = useParams();
  const desktop = useIsPortalDesktop();
  const navigate = useNavigate();
  const { user } = useAuthContext();
  const fam = useFamilyBooking();
  const coachMap = useCoachMap();
  const today = fam.today;
  const [checkIn, setCheckIn] = useState(false);
  const [cancel, setCancel] = useState(false);

  const q = useQuery({
    queryKey: ["member-schedule", "booking", id, today],
    enabled: !!user && !!id,
    staleTime: 0,
    queryFn: () => fetchPortalBookings((qb) => qb.eq("id", id), today),
  });
  const booking: PortalBooking | undefined = useMemo(() => (q.data ? mapPortalBookings(q.data, today, coachMap)[0] : undefined), [q.data, today, coachMap]);
  const people = useSessionPeople(booking ? [{ scheduleId: booking.scheduleId, date: booking.date }] : []);

  const queries = [q, fam.queries];
  if (loadFailed(queries))
    return <PortalLoadFailed title="Couldn't load this booking" safety={LOAD_SAFETY.bookings} page="Booking details" queries={queries} />;
  if (q.isPending || fam.isPending) return <PortalPageLoading />;
  if (!booking) {
    return (
      <div className="flex flex-col items-start gap-4">
        <p className="m-0 text-[16px] text-portal-sub">This booking could not be found.</p>
        <PButton tier="secondary" onClick={() => navigate(PORTAL_PATHS.bookings)} className={cn(SECONDARY_BTN, "min-h-11 px-5 text-[15px]")}>My Bookings</PButton>
      </div>
    );
  }

  const b = booking;
  const member = fam.family.find((m) => m.id === b.memberId);
  const forKid = member && !member.isSelf && fam.guardian ? member : null;
  const w = checkInWindow(b, today);
  const upcoming = b.status === "confirmed" && w !== "ended";
  const canCancel = canCancelNow(b);
  const statusLabel = bookingStatusLabel(b.status);
  const chipLabel = w === "done" ? (desktop ? "Checked in" : "Attended") : statusLabel;
  const chipTone = w === "done" ? "success" : bookingLabelTone(statusLabel);
  const friends = (people.get(peopleKey(b.scheduleId, b.date)) ?? []).filter((p) => p.isFriend && !p.isYou);
  const friendsLine = friends.length ? `${friends.map((f) => f.first).join(" and ")} ${friends.length === 1 ? "is" : "are"} going too` : "";
  const opens = b.date === today ? `Check-in opens ${b.start}` : `Check-in opens ${shortDay(b.date)}, ${b.start}`;
  // Who cancelled it and why: "Cancelled by the academy · Coach unavailable. <note>"
  const cancelledBy = cancelledByLine(b.cancel ?? null, user?.id);
  const cancelledText = cancelledBy
    ? `${cancelledBy}.${b.cancel?.kind === "academy" && b.cancel.note?.trim() ? ` ${b.cancel.note.trim()}` : ""}`
    : "This booking was cancelled.";
  const checkInReason =
    b.status === "cancelled" ? cancelledText
      : w === "done" ? `You checked in at ${b.checkedInAt ? jakartaTime(b.checkedInAt) : ""}.`
        : w === "ended" ? "Class has ended"
          : w === "before" ? checkInOpensLine(b, today)
            : "";
  const cancelReason =
    b.status === "cancelled" ? cancelledText
      : w === "ended" || w === "done" ? "This class has already ended."
        : !canCancel ? "Can’t cancel less than 4 hours before class"
          : "";
  const seeWho = () => navigate(`${PORTAL_PATHS.book}?date=${b.date}&session=${b.scheduleId}`);

  if (desktop) {
    const stepIdx = w === "done" ? 2 : w === "open" ? 1 : 0;
    const steps: [string, string][] = [
      ["Booked", "Your spot is confirmed"],
      ["Check-in opens", `${b.start} WIB, when your class starts`],
      ["Checked in", w === "done" && b.checkedInAt ? jakartaTime(b.checkedInAt) : "Check in while the class runs"],
      ["Class", `${b.start}–${b.end} WIB`],
    ];
    return (
      <div className="flex flex-col gap-6">
        <div className="relative min-h-[260px] overflow-hidden rounded-xl border border-portal-line bg-portal-card">
          <ClassPhotoImg src={b.image} />
          <div className="absolute inset-0 bg-[linear-gradient(90deg,#0a0a0a_0%,rgba(10,10,10,.85)_45%,rgba(10,10,10,.2)_100%)]" />
          <div className="relative flex min-h-[260px] max-w-[560px] flex-col justify-end gap-1.5 p-7">
            <span className="flex flex-wrap items-center gap-2">
              <span className="text-[13px] font-bold uppercase tracking-[.06em] text-portal-sage-lt">{dayEyebrow(b.date, today)}</span>
              {forKid && <span className="rounded-full border border-portal-edge bg-portal-chip px-2 py-0.5 text-[12px]">For {forKid.first}</span>}
              {b.movedFrom && <span className="whitespace-nowrap rounded-full border border-[rgba(251,191,36,.3)] bg-[rgba(251,191,36,.10)] px-2 py-0.5 text-[12px] text-portal-amber">Moved from {b.movedFrom}</span>}
            </span>
            <span className="flex items-baseline gap-2.5">
              <span className="text-[52px] font-extrabold leading-none">{b.start}</span>
              <span className="whitespace-nowrap text-[17px] font-semibold text-portal-light">– {b.end} WIB</span>
            </span>
            <span className="text-[26px] font-bold">{b.name}</span>
            <span className="text-[16px] text-portal-light">{[b.coach, b.room, b.level ? classLevelLabel(b.level) : ""].filter(Boolean).join(" · ")}</span>
          </div>
        </div>
        <div className="grid items-start gap-6" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,360px),1fr))" }}>
          <section className="flex flex-col gap-[18px] rounded-xl border border-portal-line bg-portal-card p-6">
            <div className="flex items-center justify-between gap-3">
              <span className="text-[20px] font-bold">Booking status</span>
              {chipLabel !== "Confirmed" && <Chip tone={chipTone}>{chipLabel}</Chip>}
            </div>
            <div className="flex flex-col">
              {steps.map(([label, sub], i) => {
                const done = b.status !== "cancelled" && i <= stepIdx;
                return (
                  <div key={label} className="flex gap-3.5">
                    <div className="flex w-3.5 flex-none flex-col items-center">
                      <span className="mt-1 h-3.5 w-3.5 flex-none rounded-full border-2" style={{ background: done ? "#8db097" : "transparent", borderColor: done ? "#8db097" : "#4d4d4d" }} />
                      <span className="mt-1 w-0 flex-1" style={{ borderLeft: `2px solid ${i === 3 ? "transparent" : done && i < stepIdx ? "#8db097" : "#333333"}` }} />
                    </div>
                    <div className="flex flex-1 flex-col gap-0.5 pb-4">
                      <span className="text-[16px] font-semibold" style={{ color: done ? "#ffffff" : "#a6a6a6" }}>{label}</span>
                      <span className="text-[14px] text-portal-sub">{sub}</span>
                    </div>
                  </div>
                );
              })}
            </div>
            {upcoming && (
              <>
                <div className="flex flex-wrap gap-2.5">
                  {w === "open" && <PButton tier="primary" onClick={() => setCheckIn(true)} className={cn(PRIMARY_BTN, "min-h-12 px-6 text-[16px]")}>Check In</PButton>}
                  {w === "before" && (
                    <span className="flex min-h-12 items-center gap-2 whitespace-nowrap rounded-xl border border-portal-edge px-4 text-[15px] text-portal-soft">
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#d9d9d9" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><rect x="4" y="11" width="16" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></svg>
                      {opens}
                    </span>
                  )}
                  <PButton tier="secondary" onClick={() => setCancel(true)} className="min-h-12 whitespace-nowrap rounded-xl border border-portal-edge bg-transparent px-5 text-[15px] font-semibold text-portal-red">Cancel booking</PButton>
                </div>
                <p className="m-0 text-[14px] text-portal-sub">{canCancel ? "You can cancel up to 4 hours before class starts." : "Cancelling closed 4 hours before class. Contact the front desk if you can’t come."}</p>
              </>
            )}
          </section>
          <div className="flex flex-col gap-6">
            <section className="flex flex-col gap-3 rounded-xl border border-portal-line bg-portal-card p-6">
              <span className="text-[20px] font-bold">About the class</span>
              {b.description && <p className="m-0 text-[16px] leading-[1.55] text-portal-soft">{b.description}</p>}
              {friendsLine && <span className="text-[15px] text-portal-sage">{friendsLine}</span>}
              {b.scheduleId && <PButton tier="secondary" onClick={seeWho} className={cn(SECONDARY_BTN, "min-h-11 self-start px-[18px] text-[15px]")}>See who’s booked</PButton>}
            </section>
            <section className="flex flex-col gap-3 rounded-xl border border-portal-line bg-portal-card p-6">
              <span className="text-[20px] font-bold">Booking information</span>
              {RULES.map((r) => (
                <div key={r} className="flex gap-3 border-t border-portal-line py-2.5">
                  <span className="mt-[9px] h-1.5 w-1.5 flex-none rounded-full bg-portal-sage" />
                  <span className="text-[15px] leading-[1.5] text-portal-soft">{r}</span>
                </div>
              ))}
            </section>
          </div>
        </div>
        <CheckInDialog booking={b} open={checkIn} onOpenChange={setCheckIn} desktop memberName={member?.name ?? ""} planName={member?.membership?.plan?.name} />
        <CancelBookingDialog booking={b} open={cancel} onOpenChange={setCancel} desktop forName={forKid?.first} onCancelled={() => navigate(PORTAL_PATHS.bookings)} />
      </div>
    );
  }

  const checkInOn = w === "open" && b.status === "confirmed";
  const cancelOn = upcoming && canCancel;
  return (
    <div className="flex flex-col gap-5">
      <div className="relative -mx-6 -mt-6 h-60 overflow-hidden bg-portal-card">
        <ClassPhotoImg src={b.image} />
        <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(180deg,rgba(10,10,10,0)_40%,rgba(10,10,10,.7)_80%,#0a0a0a_100%)]" />
      </div>
      <div className="relative -mt-7">
        <div className="flex flex-wrap items-center gap-2">
          <PageTitle desktop={false} topBar>{b.name}</PageTitle>
          {chipLabel !== "Confirmed" && <Chip tone={chipTone} shape="md" className="flex-none">{chipLabel}</Chip>}
        </div>
        <p className="m-0 mt-1.5 text-[16px] leading-[1.5] text-white">{mediumDate(b.date).replace(/ \d{4}$/, "")} · {b.start}–{b.end} WIB{forKid ? ` · for ${forKid.first}` : ""}</p>
        {b.movedFrom && <p className="m-0 mt-1 text-[14px] leading-[1.5] text-portal-amber">Time changed · was {b.movedFrom}. {forKid ? `${forKid.first} keeps` : "Your"} spot is kept.</p>}
      </div>
      {/* One hairline under every fact; "Booked by" says who, not "Booked by studio" again. */}
      <div className="flex flex-col border-t border-portal-line px-0.5">
        {([["Coach", b.coach || "—"], ["Location", b.room], ["Level", b.level ? classLevelLabel(b.level) : ""], ["Booked by", b.isManual ? "Studio" : ""]] as [string, string | null][])
          .filter(([, v]) => v)
          .map(([k, v]) => (
            <div key={k} className="flex items-center justify-between gap-3 border-b border-portal-line py-3">
              <span className="text-[16px] text-portal-sub">{k}</span>
              <span className="text-right text-[16px] font-bold text-white">{v}</span>
            </div>
          ))}
      </div>
      {/* Why a button is off stays in the page; the two buttons stay pinned above the tab bar. */}
      {(checkInReason || cancelReason) && (
        <div className="flex flex-col gap-1">
          {checkInReason && <p className="m-0 text-[14px] leading-[1.5] text-portal-sub">{checkInReason}</p>}
          {cancelReason && w !== "ended" && w !== "done" && b.status !== "cancelled" && <p className="m-0 text-[14px] leading-[1.5] text-portal-sub">{cancelReason}</p>}
        </div>
      )}
      <StickyActionBar className="grid grid-cols-2 gap-2.5">
        <button type="button" disabled={!cancelOn} onClick={() => cancelOn && setCancel(true)} className="min-h-[52px] w-full whitespace-nowrap rounded-xl border border-portal-edge bg-portal-card text-[16px] font-bold text-portal-red" style={{ opacity: cancelOn ? 1 : 0.5, cursor: cancelOn ? "pointer" : "default" }}>Cancel Booking</button>
        <button type="button" disabled={!checkInOn} onClick={() => checkInOn && setCheckIn(true)} className={cn(PRIMARY_BTN, "min-h-[52px] w-full text-[17px]")} style={{ opacity: checkInOn ? 1 : 0.5, cursor: checkInOn ? "pointer" : "default" }}>Check In</button>
      </StickyActionBar>
      <CheckInDialog booking={b} open={checkIn} onOpenChange={setCheckIn} desktop={false} memberName={member?.name ?? ""} planName={member?.membership?.plan?.name} />
      <CancelBookingDialog booking={b} open={cancel} onOpenChange={setCancel} desktop={false} forName={forKid?.first} onCancelled={() => navigate(PORTAL_PATHS.bookings)} />
    </div>
  );
}
