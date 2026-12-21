import { useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "@/hooks/use-toast";
import { refusedOffline, showFailureToast } from "@/components/shared/failureToast";
import { useConfirm } from "@/components/shared/ConfirmDialogProvider";
import { failureOf } from "@/lib/failureMessage";
import { saveOneTimeClass } from "@/services/schedule/oneTimeClass";
import { invalidateSpecialClassViews, saveSpecialClass } from "@/services/specialClasses/specialClassAdmin";
import type { SpecialCellItem, SpecialClassRow } from "@/lib/specialClasses";
import { formatTime, parseCellId } from "./schedule-utils";
import { fetchCancellableSessionBookingCount } from "./scheduleData";
import { deleteScheduleSlots } from "@/services/schedule/scheduleCancel";
import type { WeekChange } from "./useWeekUndoHistory";
import { todayJakartaYmd } from "@/lib/format";
import { jakartaNowHHMM } from "@/lib/specialClasses";
import { restoreWeeklyDate as restoreWeeklyDateOf, sessionAt, specialDetails } from "./weekSessionWrites";
import {
  MOVE_CONFIRM_BUTTON, MOVE_CONFIRM_TITLE, MOVE_COUNT_FAILED, MOVE_UNDONE_REASON, bookedOtherDayMessage, moveConfirmMessage,
  UNDO_TOO_LATE, moveFailedTitle, movedToast, occupantsOf, planThisWeekMove, undoRefusedMessage, undoTooLate,
  type MovingSession, type Occupant,
} from "./thisWeekMove";
import type { ScheduleOverride, ScheduleSlot, WeekDate } from "./scheduleTypes";

/** A special class card's drag id - a class card's is the slot id. */
export const SPECIAL_DRAG_PREFIX = "special-";

interface Params {
  /** Every session of the viewed week (not filtered): a hidden one still holds its time. */
  slots: ScheduleSlot[];
  recurringSlots: ScheduleSlot[];
  overrides: ScheduleOverride[];
  specialClasses: SpecialClassRow[];
  /** The special class cards of the viewed week, by cell. */
  specialByCell: Map<string, SpecialCellItem[]>;
  weekDates: WeekDate[];
  todayIso: string;
  nowTimeStr: string;
  /** A saved move joins the This Week undo / redo history, with its Undo toast. */
  record: (change: WeekChange) => void;
}

// `error?: never` / `undo?: never`: strictNullChecks is off, so a boolean discriminant does not narrow.
type WriteResult =
  | { ok: true; undo: (() => Promise<boolean>) | null; error?: never }
  | { ok: false; error: unknown; undo?: never };

/**
 * This Week drag and drop: the drop is saved at once, for that
 * date only, with an Undo toast - no Save bar. The rules are `planThisWeekMove`; here the
 * bookings are counted (the rule the cancel paths use) and the session's own save path writes:
 *
 * - weekly slot, same day → `save_session_override` for that date (a takeover follows: it is
 *   keyed by slot + date);
 * - weekly slot, another day → one `save_session_override` call that cancels the old date
 *   (its REPLACE path) and adds the session as a one-time class on the new date, so it stays
 *   one session in one transaction;
 * - a one-time class → `saveOneTimeClass`; a special class's own session → `save_special_class`.
 */
export function useThisWeekMove({
  slots, recurringSlots, overrides, specialClasses, specialByCell, weekDates, todayIso, nowTimeStr, record,
}: Params) {
  const queryClient = useQueryClient();
  const confirm = useConfirm();

  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ["admin", "schedule-overrides"] });
    // The admin one-time/special keys, Bookings, the public schedule and the announcements.
    invalidateSpecialClassViews(queryClient);
  };

  const dateOfDow = (dow: number) => weekDates.find((d) => d.dow === dow)?.dateStr ?? "";

  const specialItems = () => Array.from(specialByCell.values()).flat();

  /** What the dragged card is. */
  const resolveMoving = (activeId: string): MovingSession | null => {
    if (activeId.startsWith(SPECIAL_DRAG_PREFIX)) {
      const rowId = activeId.slice(SPECIAL_DRAG_PREFIX.length);
      const item = specialItems().find((entry) => entry.row.id === rowId);
      const slot = item && slots.find((entry) => entry.id === item.slot.id);
      if (!item || !slot) return null;
      return {
        kind: item.kind === "session" ? "special_session" : "weekly",
        slot,
        dateStr: item.dateStr,
        special: item.row,
        name: item.row.title,
      };
    }
    const slot = slots.find((entry) => entry.id === activeId);
    if (!slot) return null;
    const dateStr = slot.specific_date || dateOfDow(slot.day_of_week);
    const scheduleId = slot.original_schedule_id ?? slot.id;
    const special = specialClasses.find((row) => row.schedule_id === scheduleId && row.session_date === dateStr) ?? null;
    const kind = slot.specific_date
      ? (special ? "special_session" : "one_time")
      : slot.override_type === "added" ? "added" : "weekly";
    return { kind, slot, dateStr, special, name: special?.title || slot.class_name };
  };

  /** The live sessions at a cell - a special class card is named by its title. */
  const occupantsAt = (cellId: string): Occupant[] =>
    occupantsOf(slots, cellId, new Map(specialItems().map((item) => [item.slot.id, item.row.title])));

  /** The session id bookings are counted on. A legacy `added` override is not bookable. */
  const bookingScheduleId = (moving: MovingSession) =>
    moving.kind === "added" ? null : moving.slot.original_schedule_id ?? moving.slot.id;

  const countBookings = (scheduleId: string | null, date: string) =>
    scheduleId ? fetchCancellableSessionBookingCount(scheduleId, [date]) : Promise.resolve(0);

  const restoreWeeklyDate = (scheduleId: string, date: string, before: ScheduleOverride | null, booked = false) =>
    restoreWeeklyDateOf(recurringSlots, scheduleId, date, before, booked);

  /** Undo of a move to another day: refused once someone has booked the new date. */
  const refuseUndoIfBooked = async (scheduleId: string, date: string): Promise<boolean> => {
    const count = await countBookings(scheduleId, date);
    if (count === 0) return false;
    toast({ title: "Not undone", description: undoRefusedMessage(count), tone: "info" });
    return true;
  };

  const write = async (
    moving: MovingSession,
    plan: Extract<ReturnType<typeof planThisWeekMove>, { kind: "move" }>,
    /** Members are booked (or the count could not be read): they are told each new time. */
    booked: boolean,
  ): Promise<WriteResult> => {
    const { slot } = moving;
    const fromStart = formatTime(slot.start_time);
    const fromEnd = formatTime(slot.end_time);
    const { toDate, toStart, toEnd, fromDate, sameDay } = plan;
    const undoTitle = `Couldn't undo the move of ${moving.name}`;

    if (moving.kind === "one_time") {
      const save = (date: string, start: string, end: string) => saveOneTimeClass({
        id: slot.id, date, class_id: slot.class_id, coach_ids: slot.coach_ids || [],
        start_time: start, end_time: end, room: slot.room || "", is_cancelled: false,
        training_format: slot.training_format ?? null,
      });
      const result = await save(toDate, toStart, toEnd);
      if (!result.success) return { ok: false, error: failureOf(result) };
      return {
        ok: true,
        undo: async () => {
          if (!sameDay && (await refuseUndoIfBooked(slot.id, toDate))) return false;
          const back = await save(fromDate, fromStart, fromEnd);
          if (!back.success) {
            showFailureToast({ title: undoTitle, error: failureOf(back), unchanged: "The class stays where you dropped it." });
            return false;
          }
          return true;
        },
      };
    }

    if (moving.kind === "special_session" && moving.special) {
      const special = moving.special;
      const save = (date: string, start: string, end: string) => saveSpecialClass({
        id: special.id,
        scheduleId: null,
        sessionDate: date,
        session: {
          class_id: slot.class_id || null,
          start_time: start,
          end_time: end,
          coach_ids: slot.coach_ids || [],
          room: slot.room || null,
          training_format: slot.training_format ?? null,
        },
        details: specialDetails(special),
      });
      const result = await save(toDate, toStart, toEnd);
      if (!result.success) return { ok: false, error: failureOf(result) };
      return {
        ok: true,
        undo: async () => {
          if (!sameDay && (await refuseUndoIfBooked(slot.id, toDate))) return false;
          const back = await save(fromDate, fromStart, fromEnd);
          if (!back.success) {
            showFailureToast({ title: undoTitle, error: failureOf(back), unchanged: "The class stays where you dropped it." });
            return false;
          }
          return true;
        },
      };
    }

    if (moving.kind === "added") {
      const save = (date: string, start: string, end: string) => supabase.rpc("save_session_override", {
        p_dates: [date], p_session: sessionAt(slot, start, end), p_added_override_id: slot.override_id,
      });
      const { error } = await save(toDate, toStart, toEnd);
      if (error) return { ok: false, error };
      return {
        ok: true,
        undo: async () => {
          const back = await save(fromDate, fromStart, fromEnd);
          if (back.error) {
            showFailureToast({ title: undoTitle, error: back.error, unchanged: "The class stays where you dropped it." });
            return false;
          }
          return true;
        },
      };
    }

    // A weekly slot on one date.
    const scheduleId = slot.original_schedule_id ?? slot.id;
    const before = overrides.find((o) => o.schedule_id === scheduleId && o.override_date === fromDate) ?? null;

    if (sameDay) {
      const { error } = await supabase.rpc("save_session_override", {
        p_dates: [toDate], p_session: sessionAt(slot, toStart, toEnd), p_schedule_id: scheduleId,
      });
      if (error) return { ok: false, error };
      return {
        ok: true,
        undo: async () => {
          const undoError = await restoreWeeklyDate(scheduleId, fromDate, before, booked);
          if (undoError) {
            showFailureToast({ title: undoTitle, error: undoError, unchanged: "The class keeps its new time." });
            return false;
          }
          return true;
        },
      };
    }

    // Another day: cancel the old date and add the session on the new one, in one transaction.
    // p_move: the old date is recorded as "Moved to another day" - nobody is booked, so nothing
    // is asked.
    const { error } = await supabase.rpc("save_session_override", {
      p_dates: [toDate],
      p_session: sessionAt(slot, toStart, toEnd),
      p_replace: [before ? { date: fromDate, override_id: before.id } : { date: fromDate, schedule_id: scheduleId }],
      p_move: true,
    });
    if (error) return { ok: false, error };

    // The new one-time class (the database allows one live one-time class per minute and date).
    const { data: added } = await supabase
      .from("class_schedule").select("id")
      .eq("specific_date", toDate).eq("start_time", toStart).eq("is_cancelled", false)
      .order("created_at", { ascending: false })
      .limit(1);
    const addedId = added?.[0]?.id as string | undefined;
    // Saved, but the new row could not be read back: no Undo rather than a wrong one.
    if (!addedId) return { ok: true, undo: null };

    return {
      ok: true,
      undo: async () => {
        if (await refuseUndoIfBooked(addedId, toDate)) return false;
        const removed = await deleteScheduleSlots([addedId]);
        let undoError: unknown = removed.error;
        // A sub-admin cannot delete: the class on the new day is switched off instead (with the
        // reason a switched-off one-date class needs).
        if (!undoError && !removed.data) {
          ({ error: undoError } = await supabase
            .from("class_schedule")
            .update({ is_cancelled: true, cancellation_reason: MOVE_UNDONE_REASON })
            .eq("id", addedId));
        }
        if (!undoError) undoError = await restoreWeeklyDate(scheduleId, fromDate, before);
        if (undoError) {
          showFailureToast({ title: undoTitle, error: undoError, next: "Reload the schedule and check both days." });
          return false;
        }
        return true;
      },
    };
  };

  /** Whether a drop would be refused, before any booking is counted (the cell turns red). */
  const refusesDrop = (activeId: string, cellId: string): boolean => {
    const target = parseCellId(cellId);
    const moving = resolveMoving(activeId);
    if (!target || !moving) return false;
    const dateStr = dateOfDow(target.dow);
    if (!dateStr) return true;
    return planThisWeekMove(moving, { ...target, dateStr }, occupantsAt(cellId), todayIso, nowTimeStr).kind === "refused";
  };

  /**
   * A card dropped on a cell in This Week. Returns whether it was saved. Redo drops it
   * again through here, so a redo meets the same refusals and confirms as the first drop.
   */
  const moveOnDrop = async (activeId: string, overId: string): Promise<boolean> => {
    const target = parseCellId(overId);
    const moving = resolveMoving(activeId);
    if (!target || !moving) return false;
    const dateStr = dateOfDow(target.dow);
    if (!dateStr) return false;

    const plan = planThisWeekMove(moving, { ...target, dateStr }, occupantsAt(overId), todayIso, nowTimeStr);
    if (plan.kind === "none") return false;
    if (plan.kind === "refused") {
      toast({ title: plan.message, tone: "info" });
      return false;
    }

    const failTitle = moveFailedTitle(moving.name);
    if (refusedOffline(failTitle)) return false;

    // Another day only without live bookings; a new time for booked members is confirmed.
    const count = await countBookings(bookingScheduleId(moving), plan.fromDate);
    if (!plan.sameDay) {
      if (count === null) {
        toast({ title: MOVE_COUNT_FAILED, tone: "info" });
        return false;
      }
      if (count > 0) {
        toast({ title: bookedOtherDayMessage(count), tone: "info" });
        return false;
      }
    } else if (count !== 0) {
      const ok = await confirm({
        title: MOVE_CONFIRM_TITLE,
        description: moveConfirmMessage(count),
        confirmLabel: MOVE_CONFIRM_BUTTON,
      });
      if (!ok) return false;
    }
    if (refusedOffline(failTitle)) return false;

    const result = await write(moving, plan, count !== 0);
    if (!result.ok) {
      showFailureToast({ title: failTitle, error: result.error, unchanged: "Nothing was changed." });
      await refresh();
      return false;
    }
    await refresh();

    const title = movedToast(moving.name, plan.toDow, plan.toStart);
    if (!result.undo) {
      toast({ title });
      return true;
    }
    const undo = result.undo;
    const times = [
      { date: plan.fromDate, start: formatTime(moving.slot.start_time) },
      { date: plan.toDate, start: plan.toStart },
    ];
    record({
      title,
      undo: async () => {
        if (refusedOffline(`Couldn't undo the move of ${moving.name}`)) return false;
        if (undoTooLate(times, todayJakartaYmd(), jakartaNowHHMM())) {
          toast({ title: "Not undone", description: UNDO_TOO_LATE, tone: "info" });
          return false;
        }
        const done = await undo();
        await refresh();
        return done;
      },
      // The page as it is at redo time, not as it was at this drop.
      replay: () => latestMoveOnDrop.current(activeId, overId),
    });
    return true;
  };
  const latestMoveOnDrop = useRef(moveOnDrop);
  latestMoveOnDrop.current = moveOnDrop;

  return { moveOnDrop, refusesDrop, resolveMoving, occupantsAt };
}
