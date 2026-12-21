import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { useAuthContext } from "@/contexts/AuthContext";
import { useMemberContext } from "@/contexts/MemberContext";
import { checkInFormFor } from "@/lib/trainingGate";
import { completePath, firstNameOf, whoseOf } from "@/lib/profileChecklist";
import { CompleteItemForm } from "@/components/portal/CompleteForms";
import { CANCEL_CUTOFF_HOURS, cancelBookingForMember, checkInBookingForMember, type BookingResult } from "@/services/bookings/memberBookingService";
import type { PortalBooking } from "@/services/portal/memberTraining";
import { toast } from "@/hooks/use-toast";
import { jakartaTime, nowJakartaMinutes, relativeDay, shortDay, toMinutes } from "@/lib/portalFormat";
import { todayJakartaYmd } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Kicker, PButton, PortalDialog, PortalSheetDialog, PRIMARY_BTN, SECONDARY_BTN, Spinner } from "@/components/portal/PortalUI";
import { DrawnCheck, useHeldValue } from "@/components/portal/PortalMotion";
import { CancelFailureBox } from "@/components/portal/BookingRecovery";
import { useBookingPackage } from "@/hooks/useBookingPackage";
import { cancelVisitLine } from "@/lib/visitPassMember";

/**
 * Check In and Cancel Booking in the portal design, desktop and phone. The rules live in
 * `memberBookingService` (and the database): check-in only while the class runs, cancel only
 * more than 4 hours before it starts.
 */

export const bookingStart = (b: Pick<PortalBooking, "date" | "start">) => new Date(`${b.date}T${b.start}:00+07:00`);
export const bookingEnd = (b: Pick<PortalBooking, "date" | "end">) => new Date(`${b.date}T${b.end}:00+07:00`);

/** More than the cutoff before the start - the same test the service and the database make. */
export const canCancelNow = (b: Pick<PortalBooking, "date" | "start" | "status">) =>
  b.status === "confirmed" && (bookingStart(b).getTime() - Date.now()) / 3_600_000 > CANCEL_CUTOFF_HOURS;

export type CheckInWindow = "before" | "open" | "done" | "ended";

export function checkInWindow(b: Pick<PortalBooking, "date" | "start" | "end" | "status" | "checkedInAt">, today = todayJakartaYmd(), now = nowJakartaMinutes()): CheckInWindow {
  if (b.status === "attended" || b.status === "checked_in") return "done";
  if (b.date < today || (b.date === today && now >= toMinutes(b.end))) return "ended";
  if (b.date === today && now >= toMinutes(b.start)) return "open";
  return "before";
}

/** "Check-in opens at 18:30" (+ " tomorrow" / " on Wed 24 Sep"). */
export function checkInOpensLine(b: Pick<PortalBooking, "date" | "start">, today = todayJakartaYmd()): string {
  const rel = relativeDay(b.date, today);
  return `Check-in opens at ${b.start}${rel === "Today" ? "" : rel === "Tomorrow" ? " tomorrow" : ` on ${shortDay(b.date)}`}`;
}

export function useBookingActions() {
  const { user } = useAuthContext();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["member-dashboard"] });
    void queryClient.invalidateQueries({ queryKey: ["member-schedule"] });
    void queryClient.invalidateQueries({ queryKey: ["member-book-schedule"] });
    void queryClient.invalidateQueries({ queryKey: ["user-membership"] });
    void queryClient.invalidateQueries({ queryKey: ["public-schedule"] });
  };

  /**
   * `message` null = no success toast (the phone dialog shows its own "Checked in" state). `onRefusal` gets
   * the database's words when the check-in gate refused (waiver, emergency contact, medical info) and returns true when it shows them itself, in place, instead of the error toast.
   */
  const checkIn = async (b: PortalBooking, message: string | null, onRefusal?: (error: string) => boolean): Promise<boolean> => {
    if (!user) return false;
    setBusy(true);
    const result = await checkInBookingForMember({ bookingId: b.id, actorId: user.id, classStart: bookingStart(b), classEnd: bookingEnd(b) });
    setBusy(false);
    if (!result.success) {
      if (onRefusal?.(result.error)) return false;
      toast({ title: "Error", description: result.error, variant: "destructive" });
      return false;
    }
    if (message) toast({ title: message });
    refresh();
    return true;
  };

  /** A failure comes back for the dialog to keep on screen, not as a toast. */
  const cancel = async (b: PortalBooking, message: string): Promise<BookingResult | null> => {
    if (!user) return null;
    setBusy(true);
    const result = await cancelBookingForMember({ bookingId: b.id, classStart: bookingStart(b) });
    setBusy(false);
    refresh(); // a failure re-reads too: an unclear one may have landed, a refused one may be stale
    if (!result.success) return result;
    toast({ title: message });
    return result;
  };

  return { busy, checkIn, cancel };
}

export const DANGER_BTN = "min-h-12 whitespace-nowrap rounded-xl border border-[rgba(239,68,68,.4)] bg-[rgba(239,68,68,.12)] px-6 text-[15px] font-bold text-portal-red";

/**
 * The check-in gate said something is missing: the sentence, and the way to fix it right here -
 * the emergency / medical form in place (*Complete now*), or the signature page for the waiver.
 */
function CheckInRefusal({ message, form, onSaved, onClose }: { message: string; form: "waiver" | "safety"; onSaved: () => void; onClose: () => void }) {
  const navigate = useNavigate();
  const { activeMember } = useMemberContext();
  const isChild = activeMember?.relation === "child";
  if (!activeMember) return <p className="m-0 text-[16px] leading-[1.5] text-portal-sub">{message}</p>;
  return (
    <div className="flex flex-col gap-4">
      <p className="m-0 text-[16px] leading-[1.5] text-white">{message}</p>
      {form === "waiver" ? (
        <PButton tier="primary" onClick={() => { onClose(); navigate(completePath("waiver", activeMember.id, isChild)); }} className={cn(PRIMARY_BTN, "min-h-12 px-6 text-[15px]")}>Sign Now</PButton>
      ) : (
        <>
          <span className="text-[14px] font-bold uppercase tracking-[.06em] text-portal-sage">Complete now</span>
          <CompleteItemForm item="safety" memberId={activeMember.id} isChild={isChild} whose={whoseOf(isChild ? firstNameOf(activeMember.full_name) : null)} onDone={onSaved} />
        </>
      )}
    </div>
  );
}

export function CheckInDialog({ booking, open, onOpenChange, desktop, memberName, planName }: {
  booking: PortalBooking | null;
  open: boolean;
  onOpenChange: (o: boolean) => void;
  desktop: boolean;
  memberName: string;
  planName?: string | null;
}) {
  const { busy, checkIn } = useBookingActions();
  // Keep the booking on screen while the dialog animates out (its caller may clear it on close).
  const held = useHeldValue(booking);
  // Phone: a recorded check-in shows itself (drawn check) for a moment before the sheet closes;
  // a tap closes it at once. The booking page underneath is already updated.
  const [done, setDone] = useState<string | null>(null);
  // The gate refused the check-in for a missing waiver / emergency contact / medical info: shown in place.
  const [refusal, setRefusal] = useState<{ message: string; form: "waiver" | "safety" } | null>(null);
  const closeTimer = useRef<number>();
  useEffect(() => {
    if (open) {
      setDone(null);
      setRefusal(null);
    }
    return () => window.clearTimeout(closeTimer.current);
  }, [open]);
  if (!held) return null;
  const b = held;
  const nowT = jakartaTime(new Date().toISOString());
  const late = nowJakartaMinutes() > toMinutes(b.start) + 10;
  const confirm = async () => {
    // Phone: the dialog itself says "Checked in · time", so no toast on top of it.
    const ok = await checkIn(b, desktop ? `Checked in at ${nowT} for ${b.name}. Have a good class.` : null, (error) => {
      const form = checkInFormFor(error);
      if (!form) return false;
      setRefusal({ message: error, form });
      return true;
    });
    if (!ok) return;
    if (desktop) return onOpenChange(false);
    setDone(nowT);
    closeTimer.current = window.setTimeout(() => onOpenChange(false), 1000);
  };
  if (desktop)
    return (
      <PortalDialog open={open} onOpenChange={onOpenChange} width={460} label="Check In" className="gap-4">
        <div className="flex flex-col gap-1">
          <Kicker>Check In</Kicker>
          <span className="text-[26px] font-bold">{b.name}</span>
          <span className="text-[15px] text-portal-sub">Today · {b.start}–{b.end} WIB{b.coach ? ` · ${b.coach}` : ""}</span>
        </div>
        <div className="flex flex-col gap-2 rounded-xl bg-portal-raised p-4">
          <div className="flex justify-between gap-3"><span className="text-[15px] text-portal-sub">Checking in as</span><span className="text-[15px] font-semibold">{memberName}</span></div>
          <div className="flex justify-between gap-3"><span className="text-[15px] text-portal-sub">Time</span><span className="text-[15px] font-semibold">{nowT} · {late ? "Late" : "On time"}</span></div>
          {planName && <div className="flex justify-between gap-3"><span className="text-[15px] text-portal-sub">Uses</span><span className="text-[15px] font-semibold">{planName}</span></div>}
        </div>
        {refusal ? (
          <CheckInRefusal message={refusal.message} form={refusal.form} onClose={() => onOpenChange(false)} onSaved={() => { setRefusal(null); void confirm(); }} />
        ) : (
          <p className="m-0 text-[14px] leading-[1.5] text-portal-sub">Check in when you arrive at the academy. The coach sees you on the class list.</p>
        )}
        <div className="flex justify-end gap-2.5">
          <PButton tier="secondary" onClick={() => onOpenChange(false)} className={cn(SECONDARY_BTN, "min-h-12 px-5 text-[15px]")}>Not yet</PButton>
          {!refusal && <PButton tier="primary" disabled={busy} onClick={confirm} className={cn(PRIMARY_BTN, "min-h-12 px-6 text-[15px]")}>Confirm Check In</PButton>}
        </div>
      </PortalDialog>
    );
  return (
    <PortalSheetDialog
      open={open}
      onOpenChange={onOpenChange}
      label="Check In"
      actions={
        done ? (
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            aria-live="polite"
            className="portal-success-in col-span-2 flex min-h-[52px] items-center justify-center gap-2.5 rounded-xl bg-portal-sage text-[16px] font-bold text-portal-bg"
          >
            <DrawnCheck ring size={24} strokeWidth={2.25} />
            Checked in · {done}
          </button>
        ) : (
          <>
            <PButton tier="secondary" onClick={() => onOpenChange(false)} className={cn("min-h-[52px] whitespace-nowrap rounded-xl border border-portal-edge bg-portal-card text-[16px] font-bold text-white", refusal && "col-span-2")}>Not Yet</PButton>
            {!refusal && <PButton tier="primary" disabled={busy} aria-busy={busy} onClick={confirm} className={cn(PRIMARY_BTN, "min-h-[52px] text-[16px]")}>{busy ? <><Spinner />Checking in…</> : "Confirm Check-In"}</PButton>}
          </>
        )
      }
    >
      <div className="mb-2.5 text-[24px] font-semibold leading-[1.2]">Check In</div>
      <p className="m-0 mb-1 text-[16px] leading-[1.5] text-portal-sub">You are checking in to:</p>
      <p className="m-0 text-[16px] font-semibold leading-[1.5] text-white">
        {b.name}
        <br />
        {relativeDay(b.date)} · {b.start} – {b.end} WIB
      </p>
      {refusal && (
        <div className="mt-4">
          <CheckInRefusal message={refusal.message} form={refusal.form} onClose={() => onOpenChange(false)} onSaved={() => { setRefusal(null); void confirm(); }} />
        </div>
      )}
    </PortalSheetDialog>
  );
}

export function CancelBookingDialog({ booking, open, onOpenChange, desktop, forName, onCancelled }: {
  booking: PortalBooking | null;
  open: boolean;
  onOpenChange: (o: boolean) => void;
  desktop: boolean;
  /** "Dimas" when a guardian cancels a child's booking. */
  forName?: string | null;
  onCancelled?: () => void;
}) {
  const { busy, cancel } = useBookingActions();
  const held = useHeldValue(booking);
  // Which package the booking used decides what cancelling does to the visit.
  const { data: usedPackage } = useBookingPackage(held?.id, open);
  // A cancel that failed stays in the dialog with Try again; a fresh open starts clean.
  const [failure, setFailure] = useState<{ error: string; unclear: boolean } | null>(null);
  useEffect(() => {
    if (open) setFailure(null);
  }, [open]);
  if (!held) return null;
  const b = held;
  const blocked = !canCancelNow(b);
  // "Your visit comes back…" while cancelling is open; "…keeps your visit used" once it has closed.
  const visitLine = cancelVisitLine(usedPackage, blocked, CANCEL_CUTOFF_HOURS);
  const when = `${relativeDay(b.date) === "Today" ? `Today · ${shortDay(b.date)}` : shortDay(b.date)} · ${b.start}–${b.end} WIB`;
  const confirm = async () => {
    const result = await cancel(b, desktop ? "Booking cancelled." : "Booking cancelled. Your place has been released.");
    if (!result) return;
    if (!result.success) return setFailure({ error: result.error, unclear: !!result.unclear });
    setFailure(null);
    onOpenChange(false);
    onCancelled?.();
  };
  const failureBox = failure && (
    <CancelFailureBox error={failure.error} unclear={failure.unclear} forName={forName} classTitle={b.name} date={b.date} onRetry={confirm} />
  );
  if (desktop)
    return (
      <PortalDialog open={open} onOpenChange={onOpenChange} width={440} label="Cancel booking">
        <span className="text-[24px] font-bold">{blocked ? "Cancelling has closed" : "Cancel this booking?"}</span>
        <p className="m-0 text-[16px] leading-[1.5] text-portal-sub">
          {blocked
            ? `${b.name} starts at ${b.start}. Bookings can be cancelled up to ${CANCEL_CUTOFF_HOURS} hours before class. Contact the front desk if you can’t come.`
            : `${b.name} · ${when}${forName ? ` for ${forName}` : ""}. Your spot goes to the next member.`}
        </p>
        {visitLine && <p className="m-0 text-[15px] leading-[1.5] text-portal-sage">{visitLine}</p>}
        {!blocked && failureBox}
        {blocked ? (
          <div className="mt-1 flex justify-end">
            <PButton tier="primary" onClick={() => onOpenChange(false)} className={cn(PRIMARY_BTN, "min-h-12 px-6 text-[15px]")}>OK</PButton>
          </div>
        ) : (
          <div className="mt-1 flex justify-end gap-2.5">
            <PButton tier="secondary" onClick={() => onOpenChange(false)} className={cn(SECONDARY_BTN, "min-h-12 px-5 text-[15px]")}>Keep booking</PButton>
            <PButton tier="secondary" disabled={busy} onClick={confirm} className={DANGER_BTN}>Cancel booking</PButton>
          </div>
        )}
      </PortalDialog>
    );
  return (
    <PortalSheetDialog
      open={open}
      onOpenChange={onOpenChange}
      label="Cancel Booking"
      actions={
        <>
          <PButton tier="secondary" onClick={() => onOpenChange(false)} className="min-h-[52px] whitespace-nowrap rounded-xl border border-portal-edge bg-portal-card text-[16px] font-bold text-white">Keep Booking</PButton>
          <PButton tier="primary" disabled={busy || blocked} onClick={confirm} className="min-h-[52px] whitespace-nowrap rounded-xl bg-portal-danger text-[16px] font-bold text-portal-bg disabled:opacity-50">Cancel Booking</PButton>
        </>
      }
    >
      <div className="mb-2.5 text-[24px] font-semibold leading-[1.2]">Cancel Booking</div>
      <p className="m-0 mb-1 text-[16px] leading-[1.5] text-portal-sub">You are cancelling:</p>
      <p className="m-0 mb-2.5 text-[16px] font-semibold leading-[1.5] text-white">
        {b.name}
        <br />
        {shortDay(b.date)} · {b.start}–{b.end}{forName ? ` · for ${forName}` : ""}
      </p>
      <p className="m-0 text-[14px] leading-[1.5] text-portal-sub">Cancelling closes {CANCEL_CUTOFF_HOURS} hours before the class starts. After that the place is kept for you.</p>
      {visitLine && <p className="m-0 mt-2 text-[14px] leading-[1.5] text-portal-sage">{visitLine}</p>}
      {failureBox && <div className="mt-4">{failureBox}</div>}
    </PortalSheetDialog>
  );
}
