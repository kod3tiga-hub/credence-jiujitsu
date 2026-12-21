import { useRef } from "react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "@/hooks/use-toast";
import { refusedOffline, showFailureToast } from "@/components/shared/failureToast";
import { useConfirm } from "@/components/shared/ConfirmDialogProvider";
import { failureOf } from "@/lib/failureMessage";
import { saveOneTimeClass } from "@/services/schedule/oneTimeClass";
import { saveSpecialClass } from "@/services/specialClasses/specialClassAdmin";
import { setSessionTakeover } from "@/services/schedule/guestCoaches";
import { formatTime } from "./schedule-utils";
import { fetchCancellableSessionBookingCount } from "./scheduleData";
import type { WeekChange } from "./useWeekUndoHistory";
import { UNDO_TOO_LATE, undoTooLate } from "./thisWeekMove";
import { todayJakartaYmd } from "@/lib/format";
import { jakartaNowHHMM } from "@/lib/specialClasses";
import {
  CLASS_COUNT_FAILED, COACH_CONFIRM_BUTTON, COACH_CONFIRM_TITLE, TAKEOVER_CONFIRM_BUTTON, TAKEOVER_CONFIRM_TITLE,
  TAKEOVER_REMOVED_NOTE, chipDropFailedTitle, classChangeBookedMessage, classSetToast, coachConfirmMessage,
  coachSetToast, planWeekChipDrop, takeoverConfirmMessage, takeoverToast, type DragChip,
} from "./chipDrop";
import type { MovingSession } from "./thisWeekMove";
import { restoreWeeklyDate, sessionAt, specialDetails } from "./weekSessionWrites";
import type { ScheduleOverride, ScheduleSlot } from "./scheduleTypes";

interface Params {
  /** The card under the chip, resolved as for a drag (`useThisWeekMove().resolveMoving`). */
  resolveMoving: (cardDragId: string) => MovingSession | null;
  recurringSlots: ScheduleSlot[];
  overrides: ScheduleOverride[];
  todayIso: string;
  nowTimeStr: string;
  isAdmin: boolean;
  refresh: () => Promise<void>;
  /** A saved chip drop joins the This Week undo / redo history, with its Undo toast. */
  record: (change: WeekChange) => void;
}

// `error?: never` / `undo?: never`: strictNullChecks is off, so a boolean discriminant does not narrow.
type WriteResult =
  | { ok: true; undo: (() => Promise<boolean>) | null; error?: never }
  | { ok: false; error: unknown; undo?: never };

/**
 * A coach or guest chip dropped on a This Week card: saved at once for
 * that date, with Undo, after a confirm when members are booked. The rules are `planWeekChipDrop`;
 * here the bookings are counted and the session's own save path writes:
 *
 * - weekly session → `set_session_takeover` (the coach through `save_session_override`, a guest as a
 *   Class Takeover, an academy coach removing a guest takeover - one transaction);
 * - a one-time class → `saveOneTimeClass`; a special class's own session → `save_special_class`;
 *   a legacy `added` override → `save_session_override(p_added_override_id)`.
 *
 * A class chip changes that date's class only while nobody is booked: a booking keeps
 * its own class, and its package / age were checked against the old one. The database refuses it too.
 */
export function useChipDrop({ resolveMoving, recurringSlots, overrides, todayIso, nowTimeStr, isAdmin, refresh, record }: Params) {
  const confirm = useConfirm();

  const write = async (chip: DragChip, moving: MovingSession, removeTakeover: boolean, booked: boolean): Promise<WriteResult> => {
    const { slot, dateStr: date, special } = moving;
    const start = formatTime(slot.start_time);
    const end = formatTime(slot.end_time);
    const oldCoachIds = slot.coach_ids || [];
    const undoTitle = `Couldn't undo the change of ${moving.name}`;
    const undoFailed = (error: unknown) => {
      showFailureToast({ title: undoTitle, error, unchanged: "The session keeps its new coach." });
      return false;
    };
    const isGuest = chip.kind === "guest";

    if (chip.kind === "class") {
      const sessionWith = (classId: string) => ({ ...sessionAt(slot, start, end), class_id: classId });
      const classUndoFailed = (error: unknown) => {
        showFailureToast({ title: undoTitle, error, unchanged: "The session keeps its new class." });
        return false;
      };
      if (moving.kind === "one_time") {
        const save = (classId: string) => saveOneTimeClass({
          id: slot.id, date, class_id: classId, coach_ids: oldCoachIds,
          start_time: start, end_time: end, room: slot.room || "", is_cancelled: false,
          training_format: slot.training_format ?? null,
        });
        const result = await save(chip.id);
        if (!result.success) return { ok: false, error: failureOf(result) };
        return {
          ok: true,
          undo: async () => {
            const back = await save(slot.class_id);
            return back.success ? true : classUndoFailed(failureOf(back));
          },
        };
      }
      if (moving.kind === "added") {
        const save = (classId: string) => supabase.rpc("save_session_override", {
          p_dates: [date], p_session: sessionWith(classId), p_added_override_id: slot.override_id,
        });
        const { error } = await save(chip.id);
        if (error) return { ok: false, error };
        return {
          ok: true,
          undo: async () => {
            const back = await save(slot.class_id);
            return back.error ? classUndoFailed(back.error) : true;
          },
        };
      }
      const scheduleId = slot.original_schedule_id ?? slot.id;
      const before = overrides.find((o) => o.schedule_id === scheduleId && o.override_date === date) ?? null;
      const { error } = await supabase.rpc("save_session_override", {
        p_dates: [date], p_session: sessionWith(chip.id), p_schedule_id: scheduleId,
      });
      if (error) return { ok: false, error };
      return {
        ok: true,
        undo: async () => {
          const undoError = await restoreWeeklyDate(recurringSlots, scheduleId, date, before);
          return undoError ? classUndoFailed(undoError) : true;
        },
      };
    }

    if (moving.kind === "special_session" && special) {
      const save = (coachIds: string[], coachDisplay: string | null) => saveSpecialClass({
        id: special.id,
        scheduleId: null,
        sessionDate: date,
        session: {
          class_id: slot.class_id || null, start_time: start, end_time: end,
          coach_ids: coachIds, room: slot.room || null, training_format: slot.training_format ?? null,
        },
        details: { ...specialDetails(special), coach_display: coachDisplay },
      });
      const result = isGuest ? await save(oldCoachIds, chip.name) : await save([chip.id], null);
      if (!result.success) return { ok: false, error: failureOf(result) };
      return {
        ok: true,
        undo: async () => {
          const back = await save(oldCoachIds, special.coach_display);
          return back.success ? true : undoFailed(failureOf(back));
        },
      };
    }

    if (moving.kind === "one_time") {
      const save = (coachIds: string[]) => saveOneTimeClass({
        id: slot.id, date, class_id: slot.class_id, coach_ids: coachIds,
        start_time: start, end_time: end, room: slot.room || "", is_cancelled: false,
        training_format: slot.training_format ?? null,
      });
      const result = await save([chip.id]);
      if (!result.success) return { ok: false, error: failureOf(result) };
      return {
        ok: true,
        undo: async () => {
          const back = await save(oldCoachIds);
          return back.success ? true : undoFailed(failureOf(back));
        },
      };
    }

    if (moving.kind === "added") {
      const save = (coachIds: string[]) => supabase.rpc("save_session_override", {
        p_dates: [date], p_session: sessionAt(slot, start, end, coachIds), p_added_override_id: slot.override_id,
      });
      const { error } = await save([chip.id]);
      if (error) return { ok: false, error };
      return {
        ok: true,
        undo: async () => {
          const back = await save(oldCoachIds);
          return back.error ? undoFailed(back.error) : true;
        },
      };
    }

    // A weekly session on one date.
    const scheduleId = slot.original_schedule_id ?? slot.id;

    if (isGuest) {
      const result = await setSessionTakeover({ scheduleId, date, guestName: chip.name });
      if (!result.success) return { ok: false, error: failureOf(result) };
      if (special) {
        return {
          ok: true,
          undo: async () => {
            const back = await saveSpecialClass({ id: special.id, scheduleId, sessionDate: date, details: specialDetails(special) });
            return back.success ? true : undoFailed(failureOf(back));
          },
        };
      }
      // A new takeover: Undo removes it - DELETE is admin-only, so a sub-admin gets no Undo.
      if (!isAdmin) return { ok: true, undo: null };
      return {
        ok: true,
        undo: async () => {
          const { error } = await supabase.from("special_classes").delete()
            .eq("schedule_id", scheduleId).eq("session_date", date);
          return error ? undoFailed(error) : true;
        },
      };
    }

    const before = overrides.find((o) => o.schedule_id === scheduleId && o.override_date === date) ?? null;
    const result = await setSessionTakeover({
      scheduleId, date, session: sessionAt(slot, start, end, [chip.id]), remove: removeTakeover,
    });
    if (!result.success) return { ok: false, error: failureOf(result) };
    // Putting a removed takeover back would announce it to every member again: no Undo.
    if (removeTakeover) return { ok: true, undo: null };
    return {
      ok: true,
      undo: async () => {
        const undoError = await restoreWeeklyDate(recurringSlots, scheduleId, date, before, booked);
        return undoError ? undoFailed(undoError) : true;
      },
    };
  };

  /**
   * A chip dropped on a This Week card. Returns whether something was saved. Redo
   * drops it again through here, with the same refusals and confirms.
   */
  const dropOnCard = async (chip: DragChip, cardDragId: string): Promise<boolean> => {
    const moving = resolveMoving(cardDragId);
    if (!moving) return false;
    const plan = planWeekChipDrop(chip, moving, { todayIso, nowHHMM: nowTimeStr, isAdmin });
    if (plan.kind === "none" || plan.kind === "stage_coach" || plan.kind === "stage_class" || plan.kind === "add") return false;
    if (plan.kind === "refused") {
      toast({ title: plan.message, tone: "info" });
      return false;
    }

    const failTitle = chipDropFailedTitle(moving.name);
    if (refusedOffline(failTitle)) return false;
    const scheduleId = moving.kind === "added" ? null : moving.slot.original_schedule_id ?? moving.slot.id;

    // A class changes only while nobody is booked on the session (counted as the cancel paths count).
    if (plan.kind === "class") {
      const booked = scheduleId ? await fetchCancellableSessionBookingCount(scheduleId, [moving.dateStr]) : 0;
      if (booked !== 0) {
        toast({ title: booked === null ? CLASS_COUNT_FAILED : classChangeBookedMessage(booked), tone: "info" });
        return false;
      }
    }

    // A booked session is confirmed first: a new coach is told to its members, a new takeover to every member.
    const asks = plan.kind === "coach" || (plan.kind === "guest" && plan.newTakeover);
    const count = asks && scheduleId ? await fetchCancellableSessionBookingCount(scheduleId, [moving.dateStr]) : 0;
    if (count !== 0) {
      const ok = await confirm(plan.kind === "coach"
        ? { title: COACH_CONFIRM_TITLE, description: coachConfirmMessage(count), confirmLabel: COACH_CONFIRM_BUTTON }
        : { title: TAKEOVER_CONFIRM_TITLE, description: takeoverConfirmMessage(count), confirmLabel: TAKEOVER_CONFIRM_BUTTON });
      if (!ok) return false;
      if (refusedOffline(failTitle)) return false;
    }

    const removeTakeover = plan.kind === "coach" && plan.removeTakeover;
    const result = await write(chip, moving, removeTakeover, count !== 0);
    await refresh();
    if (!result.ok) {
      showFailureToast({ title: failTitle, error: result.error, unchanged: "Nothing was changed." });
      return false;
    }

    const dow = moving.slot.day_of_week;
    const time = formatTime(moving.slot.start_time);
    const title = chip.kind === "guest"
      ? takeoverToast(chip.name, moving.name, dow, time)
      : chip.kind === "class"
        ? classSetToast(chip.name, moving.name, dow, time)
        : coachSetToast(chip.name, moving.name, dow, time);
    if (!result.undo) {
      toast({ title, description: removeTakeover ? TAKEOVER_REMOVED_NOTE : undefined });
      return true;
    }
    const undo = result.undo;
    const times = [{ date: moving.dateStr, start: time }];
    record({
      title,
      undo: async () => {
        if (refusedOffline(`Couldn't undo the change of ${moving.name}`)) return false;
        if (undoTooLate(times, todayJakartaYmd(), jakartaNowHHMM())) {
          toast({ title: "Not undone", description: UNDO_TOO_LATE, tone: "info" });
          return false;
        }
        const done = await undo();
        await refresh();
        return done;
      },
      // The page as it is at redo time, not as it was at this drop.
      replay: () => latestDropOnCard.current(chip, cardDragId),
    });
    return true;
  };
  const latestDropOnCard = useRef(dropOnCard);
  latestDropOnCard.current = dropOnCard;

  return { dropOnCard };
}
