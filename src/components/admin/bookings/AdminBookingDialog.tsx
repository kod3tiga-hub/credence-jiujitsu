import { useEffect, useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Check, Loader2, Search } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { CoachChip } from "@/components/shared/CoachChip";
import { BeltNotSetMark } from "@/components/shared/BeltNotSetMark";
import { RecoveryBox } from "@/components/shared/RecoveryBox";
import { SlowConnectionLine } from "@/components/shared/SlowConnectionLine";
import { AdminLoading } from "@/components/admin/AdminLoadState";
import { StatusChip } from "@/components/shared/StatusChip";
import { toast } from "@/hooks/use-toast";
import { failureOf } from "@/lib/failureMessage";
import { ADMIN_BOOKING_REFUSAL_LABEL } from "@/lib/adminBookingEligibility";
import { addDays, formatYmd, parseYmd, todayJakartaYmd } from "@/lib/format";
import { FORM_INPUT_CLS } from "@/lib/formStyles";
import { isOffline, offlineMessage } from "@/lib/offline";
import { refetchFailed } from "@/lib/recoveryHelp";
import { SESSION_TIMING_LABEL, sessionTiming } from "@/lib/sessionTiming";
import { jakartaNowHHMM } from "@/lib/specialClasses";
import { STATUS_TONE_TEXT, statusToneColor } from "@/lib/statusTone";
import { cn } from "@/lib/utils";
import { adminBookMembers, SERVER_ADMIN_BOOKING_MESSAGES, type RecurringBookingResult } from "@/services/bookings/bookingService";
import { invalidateFamilyViews } from "@/services/members/familyViews";
import {
  bookingPlan,
  bookingSummary,
  classMark,
  payingPackageLine,
  classRefusalDetail,
  memberRows,
  sessionDateLabel,
  sessionDateParts,
} from "@/components/admin/bookings/adminBookingModel";
import { useAdminBookingData, type DialogSlot, type PersonView } from "@/components/admin/bookings/useAdminBookingData";

/**
 * Book Members - the one admin booking dialog. Dashboard
 * (New Booking), Bookings (Book Members) and Member Detail (Family → Book class) all open it;
 * what the entry point already knows is filled in: nothing, the class and date, or the member.
 *
 * Two panels under a 14-day strip of real dates: classes on the left, members on the right,
 * picked in either order (a class first filters the members, a member first marks the classes
 * they cannot take). The member list starts with only the people who can be booked; a typed
 * name also shows the others, greyed with the reason. Confirm books everyone picked -
 * accounts and child members, once or weekly - through `admin_book_sessions`, which checks
 * every person and date again. After a booking the dialog stays open: the picks clear, the
 * booked rows show ✓. Over capacity the button becomes *Book anyway* (admin override).
 */

export interface AdminBookingDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The session date, `YYYY-MM-DD` (default: today in Jakarta). */
  initialDate?: string;
  /** The slot to pick on open (Bookings → Book Members). */
  initialScheduleId?: string;
  /** The person to pick on open (Member Detail): an account (`users.id`) or a child (`members.id`). */
  initialMember?: { kind: "account" | "child"; id: string };
  /** After every successful booking - the page refreshes its own lists. */
  onBooked?: () => void;
}

const STRIP_DAYS = 14;
const SAFETY = "Nothing was booked.";

const initials = (name: string) => name.split(/\s+/).filter(Boolean).map((p) => p[0]).slice(0, 2).join("").toUpperCase() || "?";

/** The toast after Confirm: what was booked and, in one line, what was skipped and why. */
function resultMessage(r: RecurringBookingResult, weeks: number, notBooked: number): { title: string; description: string } {
  const reasons = [
    r.total_duplicate && `${r.total_duplicate} already booked`,
    r.total_full && `${r.total_full} class full`,
    r.total_no_package && `${r.total_no_package} no package`,
    r.total_not_in_package && `${r.total_not_in_package} not in package`,
    r.total_class_fit && `${r.total_class_fit} class doesn't fit`,
    r.total_guardian && `${r.total_guardian} guardian not verified`,
    notBooked && `${notBooked} not sent`,
  ].filter(Boolean);
  const made = `${r.total_created} booking${r.total_created === 1 ? "" : "s"} created${weeks > 1 ? ` across ${weeks} weeks` : ""}.`;
  return {
    title: r.total_created === 0 ? "Nothing booked" : r.total_created === 1 ? "Booking created" : "Bookings created",
    description: reasons.length ? `${made} Skipped: ${reasons.join(", ")}.` : made,
  };
}

export default function AdminBookingDialog({
  open, onOpenChange, initialDate, initialScheduleId, initialMember, onBooked,
}: AdminBookingDialogProps) {
  const qc = useQueryClient();
  const today = todayJakartaYmd();
  const initialKey = initialMember ? `${initialMember.kind === "child" ? "m" : "u"}:${initialMember.id}` : null;

  // The strip: 14 days from today - or from the date the entry point opened on, when that is outside.
  const stripStart = initialDate && (initialDate < today || initialDate > formatYmd(addDays(parseYmd(today), STRIP_DAYS - 1))) ? initialDate : today;
  const days = useMemo(
    () => Array.from({ length: STRIP_DAYS }, (_, i) => formatYmd(addDays(parseYmd(stripStart), i))),
    [stripStart],
  );

  const [date, setDate] = useState(initialDate ?? today);
  const [scheduleId, setScheduleId] = useState<string | null>(initialScheduleId ?? null);
  const [picked, setPicked] = useState<Set<string>>(() => new Set(initialKey ? [initialKey] : []));
  const [search, setSearch] = useState("");
  const [weekly, setWeekly] = useState(false);
  const [weeks, setWeeks] = useState(4);
  const [submitting, setSubmitting] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  // Every open starts from what the entry point knows.
  useEffect(() => {
    if (!open) return;
    setDate(initialDate ?? today);
    setScheduleId(initialScheduleId ?? null);
    setPicked(new Set(initialKey ? [initialKey] : []));
    setSearch("");
    setWeekly(false);
    setWeeks(4);
    setFailure(null);
    if (initialScheduleId) {
      const t = window.setTimeout(() => searchRef.current?.focus(), 80);
      return () => window.clearTimeout(t);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialDate, initialScheduleId, initialKey]);

  const { people, slots, bookedKeys, peopleQuery, classesQuery } = useAdminBookingData({ open, date, today });

  const slot = slots.find((s) => s.scheduleId === scheduleId) ?? null;
  const pickedPeople = useMemo(() => people.filter((p) => picked.has(p.key)), [people, picked]);
  const { rows, hiddenCount } = useMemo(
    () => memberRows({ people, slot, date, today, search, bookedKeys, pickedKeys: picked }),
    [people, slot, date, today, search, bookedKeys, picked],
  );
  const plan = useMemo(
    () => (slot && pickedPeople.length ? bookingPlan({ slot, date, today, picked: pickedPeople, weekly, weeks, bookedKeys }) : null),
    [slot, date, today, pickedPeople, weekly, weeks, bookedKeys],
  );
  const summary = bookingSummary({ slot, date, pickedCount: pickedPeople.length, plan });
  const bookCount = plan ? plan.userIds.length + plan.memberIds.length : 0;
  const overCapacity = !!slot && slot.capacity !== null && slot.bookedCount + bookCount > slot.capacity;
  const canWeekly = !!slot && !slot.oneTime;
  const nowHHMM = jakartaNowHHMM();
  // A session is read-only from its start.
  const slotStarted = !!slot && sessionTiming(date, slot.startTime, slot.endTime, today, nowHHMM) !== "upcoming";

  const pickDate = (d: string) => {
    if (d === date) return;
    setDate(d);
    // Another day lists other classes; the people stay picked.
    setScheduleId(null);
    setFailure(null);
  };

  const togglePerson = (key: string) => {
    setFailure(null);
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const selectable = rows.filter((r) => !r.refusal && !r.booked);
  const allSelected = selectable.length > 0 && selectable.every((r) => picked.has(r.person.key));
  const toggleAll = () =>
    setPicked((prev) => {
      const next = new Set(prev);
      selectable.forEach((r) => (allSelected ? next.delete(r.person.key) : next.add(r.person.key)));
      return next;
    });

  const confirm = async () => {
    if (!slot || slotStarted || !plan || bookCount === 0 || submitting) return;
    // Offline: refuse, never queue.
    if (isOffline()) {
      setFailure(new Error(offlineMessage("booking")));
      return;
    }
    setSubmitting(true);
    setFailure(null);
    const result = await adminBookMembers({
      schedule_id: slot.scheduleId,
      start_date: date,
      week_count: plan.dates.length,
      user_ids: plan.userIds,
      member_ids: plan.memberIds,
      capacity_override: overCapacity,
    });
    setSubmitting(false);
    if ("error" in result) {
      // The sentence is the service's (a refusal, or "may have been made" for a lost answer); the raw error rides along for Copy details.
      setFailure(failureOf(result));
      return;
    }
    const { title, description } = resultMessage(result.data, plan.dates.length, plan.skipped.length);
    // Nothing booked is not an error: everyone picked was skipped, and the toast says why.
    toast({ title, description, ...(result.data.total_created === 0 ? { tone: "info" as const } : {}) });
    if (result.data.total_created > 0) {
      // Stay open for the next one: the picks clear, the booked rows turn ✓.
      setPicked(new Set());
      setSearch("");
      void qc.invalidateQueries({ queryKey: ["admin", "book-members"] });
      if (plan.memberIds.length) invalidateFamilyViews(qc);
      onBooked?.();
    }
  };

  const loadingClasses = classesQuery.isPending;
  const loadingPeople = peopleQuery.isPending;

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v && submitting) return; onOpenChange(v); }}>
      <DialogContent className="max-w-5xl w-full h-[92vh] max-h-[880px] flex flex-col rounded-3xl sm:rounded-3xl p-0 gap-0 overflow-hidden">
        <DialogHeader className="px-6 pt-6 pb-3 shrink-0 text-left">
          <DialogTitle className="text-2xl font-black tracking-wider">
            <span className="text-muted-foreground/50">BOOK</span>{" "}<span className="text-foreground">MEMBERS</span>
          </DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground">
            Pick a date, a class and who to book, in any order.
          </DialogDescription>
        </DialogHeader>

        {/* Date strip: real dates, today first. */}
        <div data-help="book-dates" className="flex gap-1.5 overflow-x-auto scrollbar-hide px-6 pb-3 shrink-0">
          {days.map((d) => {
            const p = sessionDateParts(d);
            const selected = d === date;
            return (
              <button
                key={d}
                type="button"
                data-help="book-date"
                onClick={() => pickDate(d)}
                aria-pressed={selected}
                className={cn(
                  // The chips share the strip's width (no gap at the end on a wide screen); below 56 px each it scrolls.
                  "flex-1 basis-0 shrink-0 flex flex-col items-center min-w-[56px] px-3 py-2 rounded-xl border transition-colors",
                  selected ? "bg-accent text-background border-accent" : "bg-card border-border hover:border-accent/50 text-foreground",
                )}
              >
                <span className="text-[10px] font-medium leading-none">{d === today ? "Today" : p.weekday}</span>
                <span className="text-sm font-bold leading-none mt-1">{p.day}</span>
                <span className="text-[9px] opacity-60 mt-0.5">{p.month}</span>
              </button>
            );
          })}
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto md:overflow-hidden md:grid md:grid-cols-[5fr_6fr] border-t border-border/60">
          {/*  Classes  */}
          <section data-help="book-classes" className="flex flex-col gap-3 px-4 sm:px-5 py-4 md:overflow-y-auto md:min-h-0">
            <p className="text-[10px] font-semibold tracking-widest text-muted-foreground/70 uppercase flex justify-between">
              <span>Classes · {sessionDateLabel(date)}</span>
              {!loadingClasses && !classesQuery.isError && <span>{slots.length}</span>}
            </p>
            {classesQuery.isError ? (
              <RecoveryBox
                surface="admin"
                title="Couldn't load the classes"
                safety={SAFETY}
                error={classesQuery.error}
                onRetry={() => refetchFailed(classesQuery)}
              />
            ) : loadingClasses ? (
              <div className="space-y-2">
                {[1, 2, 3].map((i) => <div key={i} className="h-16 rounded-xl bg-muted/30 animate-pulse" />)}
                <SlowConnectionLine surface="admin" onRetry={() => classesQuery.refetch()} />
              </div>
            ) : slots.length === 0 ? (
              <p className="text-sm text-muted-foreground py-6 text-center">No classes on {sessionDateLabel(date)}.</p>
            ) : (
              <div className="flex flex-col gap-2">
                {slots.map((s) => (
                  <ClassRow
                    key={s.scheduleId}
                    slot={s}
                    selected={s.scheduleId === scheduleId}
                    mark={classMark(s, pickedPeople, date, today)}
                    timing={sessionTiming(date, s.startTime, s.endTime, today, nowHHMM)}
                    onPick={() => { setFailure(null); setScheduleId((cur) => (cur === s.scheduleId ? null : s.scheduleId)); }}
                  />
                ))}
              </div>
            )}
          </section>

          {/*  Members  */}
          <section className="flex flex-col gap-3 px-4 sm:px-5 py-4 md:overflow-y-auto md:min-h-0 border-t md:border-t-0 md:border-l border-border/60">
            <div className="flex items-center justify-between gap-3">
              <p className="text-[10px] font-semibold tracking-widest text-muted-foreground/70 uppercase">
                Members{pickedPeople.length ? ` · ${pickedPeople.length} selected` : ""}
              </p>
              {slot && selectable.length > 1 && (
                <label className="flex items-center gap-2 cursor-pointer select-none text-xs text-muted-foreground">
                  <Checkbox checked={allSelected} onCheckedChange={toggleAll} />
                  Select all ({selectable.length})
                </label>
              )}
            </div>
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground pointer-events-none z-10" />
              <Input
                ref={searchRef}
                data-help="book-search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search name, email, phone or guardian"
                autoComplete="off"
                className={cn(FORM_INPUT_CLS, "pl-9 h-9 text-sm")}
              />
            </div>

            <div data-help="book-member-list" className="flex flex-col gap-2">
              {peopleQuery.isError ? (
                <RecoveryBox
                  surface="admin"
                  title="Couldn't load the members"
                  safety={SAFETY}
                  error={peopleQuery.error}
                  onRetry={() => refetchFailed(peopleQuery)}
                />
              ) : loadingPeople ? (
                <AdminLoading preset="rows" count={4} slow className="py-2" />
              ) : rows.length === 0 ? (
                <p className="text-sm text-muted-foreground py-6 text-center">
                  {search ? "No one by that name." : "No one can be booked into this class."}
                </p>
              ) : (
                rows.map((r) => (
                  <MemberRow
                    key={r.person.key}
                    person={r.person as PersonView}
                    selected={picked.has(r.person.key)}
                    refusal={r.refusal ? ADMIN_BOOKING_REFUSAL_LABEL[r.refusal] : null}
                    refusalDetail={
                      r.refusal === "class_not_for_them" && slot
                        // The class's own sentence: "Girls Class is for girls aged 6–15."
                        ? classRefusalDetail(r.person, slot, date) ?? SERVER_ADMIN_BOOKING_MESSAGES[r.refusal]
                        : r.refusal ? SERVER_ADMIN_BOOKING_MESSAGES[r.refusal] : undefined
                    }
                    booked={r.booked}
                    paysWith={!r.refusal && !r.booked && slot ? payingPackageLine(r.person, slot, date, today) : null}
                    onToggle={() => togglePerson(r.person.key)}
                  />
                ))
              )}
              {!search && hiddenCount > 0 && !peopleQuery.isError && !loadingPeople && (
                <p className="text-xs text-muted-foreground px-1">
                  {hiddenCount} more can't be booked{slot ? " into this class" : ""}. Type a name to see why.
                </p>
              )}
            </div>
          </section>
        </div>

        {failure != null && (
          <div className="px-6 pt-3 shrink-0">
            <RecoveryBox surface="admin" kind="action" title="Couldn't book" safety={failure instanceof Error ? failure.message : SAFETY} error={failure} onRetry={confirm} />
          </div>
        )}

        <DialogFooter className="px-6 py-4 border-t border-border/60 shrink-0 flex flex-col sm:flex-row sm:items-center gap-3 sm:space-x-0">
          <div className="flex-1 min-w-0 text-sm" aria-live="polite">
            <p className={cn("truncate", bookCount ? "font-semibold text-foreground" : "text-muted-foreground")}>{summary.headline}</p>
            {summary.notes.map((n) => <p key={n} className="text-xs text-muted-foreground truncate" title={n}>{n}</p>)}
            {overCapacity && (
              <p className={cn("text-xs", STATUS_TONE_TEXT.error)}>
                Over capacity ({slot!.bookedCount + bookCount}/{slot!.capacity}). Admin booking can still go ahead.
              </p>
            )}
            {plan && plan.dates.length > 1 && slot?.capacity != null && !overCapacity && (
              <p className="text-xs text-muted-foreground">A later week that is already full is skipped; the result says how many.</p>
            )}
          </div>
          {canWeekly && (
            <div data-help="book-repeat" className="flex items-center gap-2 text-sm shrink-0">
              <span>Repeat weekly</span>
              <Switch checked={weekly} onCheckedChange={setWeekly} aria-label="Repeat weekly" />
              {weekly && (
                <>
                  <button type="button" aria-label="Fewer weeks" disabled={weeks <= 2} onClick={() => setWeeks((n) => Math.max(2, n - 1))}
                    className="rounded-xl bg-card border border-border w-7 h-7 flex items-center justify-center font-semibold hover:border-accent/50 transition-colors disabled:opacity-30 disabled:pointer-events-none">–</button>
                  <span className="w-5 text-center font-semibold tabular-nums">{weeks}</span>
                  <button type="button" aria-label="More weeks" disabled={weeks >= 12} onClick={() => setWeeks((n) => Math.min(12, n + 1))}
                    className="rounded-xl bg-card border border-border w-7 h-7 flex items-center justify-center font-semibold hover:border-accent/50 transition-colors disabled:opacity-30 disabled:pointer-events-none">+</button>
                  <span className="text-muted-foreground">weeks</span>
                </>
              )}
            </div>
          )}
          <div className="flex gap-2 shrink-0 sm:ml-auto">
            <button
              type="button"
              onClick={() => onOpenChange(false)}
              disabled={submitting}
              className="rounded-xl bg-card border border-border px-4 py-2 text-sm font-semibold text-foreground hover:border-accent/50 transition-colors disabled:opacity-50 disabled:pointer-events-none"
            >
              Close
            </button>
            <button
              type="button"
              data-help="book-confirm"
              onClick={confirm}
              disabled={!slot || slotStarted || bookCount === 0 || submitting}
              className="rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-background hover:bg-accent/90 transition-colors flex items-center justify-center gap-2 min-w-[140px] disabled:opacity-50 disabled:pointer-events-none"
            >
              {submitting ? (
                <><Loader2 className="w-4 h-4 animate-spin" />Booking…</>
              ) : overCapacity ? (
                "Book anyway"
              ) : (
                `Confirm${bookCount ? ` (${bookCount}${plan && plan.dates.length > 1 ? ` × ${plan.dates.length}w` : ""})` : ""}`
              )}
            </button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** A class row: the schedule colour as a bar, name + time large, coach and seats small. */
function ClassRow({
  slot, selected, mark, timing, onPick,
}: {
  slot: DialogSlot;
  selected: boolean;
  mark: ReturnType<typeof classMark>;
  timing: ReturnType<typeof sessionTiming>;
  onPick: () => void;
}) {
  const unlimited = slot.capacity === null;
  const full = !unlimited && slot.bookedCount >= slot.capacity!;
  // Started or over: kept in the list, never bookable (the Bookings page offers no booking either).
  const started = timing !== "upcoming";
  const blocked = started || mark.state === "none";
  const side = started
    ? SESSION_TIMING_LABEL[timing]
    : mark.label ?? (full ? "Full" : unlimited ? `${slot.bookedCount} booked` : `${slot.capacity! - slot.bookedCount} left`);
  return (
    <button
      type="button"
      data-help="book-class"
      onClick={onPick}
      disabled={blocked && !selected}
      aria-pressed={selected}
      className={cn(
        "w-full flex items-stretch gap-3 rounded-xl border py-4 pr-4 text-left transition-colors",
        selected ? "border-accent/50 bg-accent/10" : "border-transparent hover:bg-muted/30",
        blocked && "opacity-50 cursor-not-allowed hover:bg-transparent",
      )}
    >
      <span className={cn("w-1 shrink-0 rounded-r", slot.colorClass)} aria-hidden />
      <span className="flex-1 min-w-0 flex flex-col gap-1">
        <span className="text-[15px] font-bold leading-tight">
          <span className="tabular-nums">{slot.startTime}</span>{" "}{slot.className}
        </span>
        <span className="text-xs text-muted-foreground flex flex-wrap gap-x-3">
          <span className="truncate">{slot.coachName}</span>
          <span className="tabular-nums">{slot.startTime}–{slot.endTime}</span>
          <span className="tabular-nums">{unlimited ? "No limit" : `${slot.bookedCount}/${slot.capacity}`}</span>
          {slot.oneTime && <span>One date only</span>}
        </span>
        {!unlimited && (
          <span className="mt-1 h-[3px] rounded-full bg-muted overflow-hidden" aria-hidden>
            <span
              className="block h-full"
              style={{
                width: `${Math.min(100, (slot.bookedCount / slot.capacity!) * 100)}%`,
                background: full ? statusToneColor("error") : "hsl(var(--muted-foreground))",
              }}
            />
          </span>
        )}
      </span>
      <span className={cn("self-center text-[11px] font-semibold whitespace-nowrap text-muted-foreground", full && !started && !mark.label && STATUS_TONE_TEXT.error)}>
        {side}
      </span>
    </button>
  );
}

/** A member row: checkbox, avatar, name, one grey line, the reason when not bookable. */
function MemberRow({
  person, selected, refusal, refusalDetail, booked, paysWith, onToggle,
}: {
  person: PersonView;
  selected: boolean;
  refusal: string | null;
  /** The longer reason, shown on hover. */
  refusalDetail?: string;
  booked: boolean;
  /** Which package this booking will use ("Uses 1 credit from Open Mat Pass · 2 credits left"); null when none is picked. */
  paysWith: string | null;
  onToggle: () => void;
}) {
  const inactive = booked || (!!refusal && !selected);
  return (
    <button
      type="button"
      data-help="book-member"
      onClick={onToggle}
      disabled={inactive}
      aria-pressed={selected}
      className={cn(
        "w-full flex items-center gap-3 rounded-xl border p-4 text-left transition-colors",
        selected ? "border-accent/50 bg-accent/10" : "border-transparent hover:bg-muted/30",
        inactive && "cursor-default hover:bg-transparent",
      )}
    >
      <span
        className={cn(
          "w-4 h-4 shrink-0 rounded border flex items-center justify-center",
          selected ? "bg-accent border-accent text-background" : "border-muted-foreground",
          inactive && "invisible",
        )}
        aria-hidden
      >
        {selected && <Check className="w-3 h-3" strokeWidth={3} />}
      </span>
      <span className={cn("w-8 h-8 shrink-0 rounded-full bg-muted flex items-center justify-center text-xs font-bold", inactive && !booked && "opacity-50")}>
        {initials(person.name)}
      </span>
      <span className="flex-1 min-w-0">
        <span className={cn("flex items-center gap-1.5 min-w-0", inactive && !booked && "opacity-50")}>
          <span data-help-private className="text-sm font-semibold truncate">{person.name}</span>
          {person.isActiveCoach && <CoachChip />}
          {!person.isActiveCoach && <BeltNotSetMark userId={person.kind === "account" ? person.id : null} memberId={person.kind === "child" ? person.id : null} />}
        </span>
        <span data-help-private className="block text-xs text-muted-foreground truncate">{person.line}</span>
        {paysWith && (
          <span data-help="book-member-pays" className="block text-xs text-foreground/80 truncate" title={paysWith}>{paysWith}</span>
        )}
      </span>
      {booked ? (
        <StatusChip tone="success" className="shrink-0">Booked ✓</StatusChip>
      ) : refusal ? (
        <span className="shrink-0 text-xs font-semibold text-muted-foreground" title={refusalDetail}>{refusal}</span>
      ) : null}
    </button>
  );
}
