import { useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { showFailureToast } from "@/components/shared/failureToast";
import { refuseWhileOffline } from "@/lib/offline";
import { replacedSlotReason, type CancelReasonInput } from "@/services/schedule/scheduleCancel";
import { formatTime, DAYS_CONFIG } from "./schedule-utils";
import type { ScheduleSlot } from "./scheduleTypes";

export interface ReplacedSlot {
  slotId: string;
  className: string;
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  /** Why it is deleted (REPLACE SLOT) - the members it cancels read it. */
  reason?: CancelReasonInput | null;
  restoreRow: {
    id: string;
    class_id: string;
    coach_id: string | null;
    extra_coach_ids: string[];
    day_of_week: number;
    start_time: string;
    end_time: string;
    room: string | null;
    is_cancelled: boolean;
    is_recurring: boolean;
    training_format: string | null;
  };
}

export interface PendingMove {
  slotId: string;
  className: string;
  fromDow: number;
  fromStart: string;
  fromEnd: string;
  toDow: number;
  toStart: string;
  toEnd: string;
  replacedSlots: ReplacedSlot[];
  /** A coach chip dropped on the slot: its coaches become these. Unset = unchanged. */
  toCoachIds?: string[] | null;
  toCoachNames?: string[];
  /** A class chip dropped on the slot: its class becomes this one. Unset = unchanged. */
  toClass?: PendingClass | null;
}

/** The class fields a card shows, for a staged class change. */
export interface PendingClass {
  class_id: string;
  class_name: string;
  class_type: string;
  card_dot_color?: string | null;
  card_border_color?: string | null;
}

/** Anything still to save on the slot: a new place, a replaced slot, a coach or a class. */
const hasChange = (m: PendingMove) =>
  isRepositioned(m) || m.replacedSlots.length > 0 || !!m.toCoachIds || !!m.toClass;

const dayLabel = (dow: number) => DAYS_CONFIG.find((d) => d.dow === dow)?.label ?? "";

const isRepositioned = (m: Pick<PendingMove, "fromDow" | "fromStart" | "toDow" | "toStart">) =>
  m.fromDow !== m.toDow || m.fromStart !== m.toStart;

export const pendingMoveLabel = (m: PendingMove) => {
  const where = isRepositioned(m)
    ? `${dayLabel(m.fromDow)} ${m.fromStart} -> ${dayLabel(m.toDow)} ${m.toStart}`
    : `${dayLabel(m.toDow)} ${m.toStart}`;
  const coach = m.toCoachIds ? `, coach -> ${(m.toCoachNames ?? []).join(" · ") || "none"}` : "";
  const cls = m.toClass ? `, class -> ${m.toClass.class_name}` : "";
  return `${m.className}: ${where}${cls}${coach}`;
};

export const pendingMoveSummary = (m: PendingMove): string[] => [
  pendingMoveLabel(m),
  ...m.replacedSlots.map(
    (slot) => `Replaced ${slot.className} at ${dayLabel(slot.dayOfWeek)} ${slot.startTime}`,
  ),
];

/** Overlay staged drag moves on top of the DB-truth slots (non-destructive). */
export const applyPendingMoves = (
  slots: ScheduleSlot[],
  pending: Map<string, PendingMove>,
): ScheduleSlot[] => {
  if (pending.size === 0) return slots;
  const replacedIds = new Set(
    Array.from(pending.values()).flatMap((move) => move.replacedSlots.map((slot) => slot.slotId)),
  );
  return slots
    .filter((slot) => !replacedIds.has(slot.id))
    .map((slot) => {
      const move = pending.get(slot.id);
      if (!move) return slot;
      const moved = {
        ...slot,
        day_of_week: move.toDow,
        start_time: `${move.toStart}:00`,
        end_time: `${move.toEnd}:00`,
      };
      const withClass = move.toClass ? { ...moved, ...move.toClass } : moved;
      if (!move.toCoachIds) return withClass;
      const names = move.toCoachNames ?? [];
      return {
        ...withClass,
        coach_id: move.toCoachIds[0] ?? null,
        coach_ids: move.toCoachIds,
        coach_names: names,
        coach_name: names.join(" · "),
      };
    });
};

/**
 * The pending list after one more drop (pure). `dbSlot` is the slot
 * as saved. A move that ends where the slot is saved leaves the list - back to where it was
 * is no change; a slot it had replaced is no longer replaced, because
 * only moves in the list replace anything.
 */
export function stagePendingMove(
  prev: Map<string, PendingMove>,
  dbSlot: ScheduleSlot,
  toDow: number,
  toStart: string,
  toEnd: string,
  replacedSlots: ScheduleSlot[] = [],
  reason: CancelReasonInput | null = null,
): Map<string, PendingMove> {
  const next = new Map(prev);
  const fromDow = dbSlot.day_of_week;
  const fromStart = formatTime(dbSlot.start_time);
  const fromEnd = formatTime(dbSlot.end_time);
  // A coach or class staged earlier stays with the slot wherever it goes.
  const staged = prev.get(dbSlot.id);
  const toCoachIds = staged?.toCoachIds ?? null;
  const toClass = staged?.toClass ?? null;
  if (fromDow === toDow && fromStart === toStart && replacedSlots.length === 0 && !toCoachIds && !toClass) {
    next.delete(dbSlot.id);
    return next;
  }
  replacedSlots.forEach((slot) => next.delete(slot.id));
  next.set(dbSlot.id, {
    slotId: dbSlot.id, className: dbSlot.class_name,
    fromDow, fromStart, fromEnd, toDow, toStart, toEnd,
    toCoachIds, toCoachNames: toCoachIds ? staged?.toCoachNames : undefined, toClass,
    replacedSlots: replacedSlots.map((slot) => ({
      slotId: slot.id,
      className: slot.class_name,
      dayOfWeek: slot.day_of_week,
      startTime: formatTime(slot.start_time),
      endTime: formatTime(slot.end_time),
      reason,
      restoreRow: {
        id: slot.id,
        class_id: slot.class_id,
        coach_id: slot.coach_id,
        extra_coach_ids: (slot.coach_ids || []).slice(1),
        day_of_week: slot.day_of_week,
        start_time: slot.start_time,
        end_time: slot.end_time,
        room: slot.room,
        is_cancelled: slot.is_cancelled,
        is_recurring: slot.is_recurring,
        training_format: slot.training_format ?? null,
      },
    })),
  });
  return next;
}

/**
 * The pending list after a coach chip is dropped on a slot (Every Week). The slot
 * keeps any staged move; back to its saved coaches = no coach change, and a slot left with no
 * change at all leaves the list.
 */
export function stagePendingCoach(
  prev: Map<string, PendingMove>,
  dbSlot: ScheduleSlot,
  coachIds: string[],
  coachNames: string[],
): Map<string, PendingMove> {
  const next = new Map(prev);
  const saved = dbSlot.coach_ids || [];
  const sameAsSaved = saved.length === coachIds.length && saved.every((id, i) => id === coachIds[i]);
  const fromStart = formatTime(dbSlot.start_time);
  const fromEnd = formatTime(dbSlot.end_time);
  const base: PendingMove = prev.get(dbSlot.id) ?? {
    slotId: dbSlot.id, className: dbSlot.class_name,
    fromDow: dbSlot.day_of_week, fromStart, fromEnd,
    toDow: dbSlot.day_of_week, toStart: fromStart, toEnd: fromEnd,
    replacedSlots: [],
  };
  const move: PendingMove = {
    ...base,
    toCoachIds: sameAsSaved ? null : coachIds,
    toCoachNames: sameAsSaved ? undefined : coachNames,
  };
  if (!hasChange(move)) {
    next.delete(dbSlot.id);
    return next;
  }
  next.set(dbSlot.id, move);
  return next;
}

/**
 * The pending list after a class chip is dropped on a slot (Every Week). Back to the
 * saved class = no class change; a slot left with no change leaves the list.
 */
export function stagePendingClass(prev: Map<string, PendingMove>, dbSlot: ScheduleSlot, cls: PendingClass): Map<string, PendingMove> {
  const next = new Map(prev);
  const fromStart = formatTime(dbSlot.start_time);
  const fromEnd = formatTime(dbSlot.end_time);
  const base: PendingMove = prev.get(dbSlot.id) ?? {
    slotId: dbSlot.id, className: dbSlot.class_name,
    fromDow: dbSlot.day_of_week, fromStart, fromEnd,
    toDow: dbSlot.day_of_week, toStart: fromStart, toEnd: fromEnd,
    replacedSlots: [],
  };
  const move: PendingMove = { ...base, toClass: cls.class_id === dbSlot.class_id ? null : cls };
  if (!hasChange(move)) {
    next.delete(dbSlot.id);
    return next;
  }
  next.set(dbSlot.id, move);
  return next;
}

/**
 * The unsaved list with its undo / redo history (Every Week): each drop that
 * changes the list is one step; Undo and Redo only move through the list, nothing is written
 * until Save, and Save or Discard clear the history.
 */
export interface PendingHistory {
  present: Map<string, PendingMove>;
  past: Map<string, PendingMove>[];
  future: Map<string, PendingMove>[];
}

export const emptyPendingHistory = (): PendingHistory => ({ present: new Map(), past: [], future: [] });

const samePending = (a: Map<string, PendingMove>, b: Map<string, PendingMove>) =>
  a.size === b.size
  && Array.from(a.entries()).every(([id, move]) => b.has(id) && JSON.stringify(move) === JSON.stringify(b.get(id)));

/** One more step; a drop that changes nothing (back on its own place twice) adds none. */
export function pushPendingStep(history: PendingHistory, next: Map<string, PendingMove>): PendingHistory {
  if (samePending(history.present, next)) return history;
  return { present: next, past: [...history.past, history.present], future: [] };
}

export function undoPendingStep(history: PendingHistory): PendingHistory {
  if (history.past.length === 0) return history;
  const previous = history.past[history.past.length - 1];
  return { present: previous, past: history.past.slice(0, -1), future: [history.present, ...history.future] };
}

export function redoPendingStep(history: PendingHistory): PendingHistory {
  if (history.future.length === 0) return history;
  const [next, ...rest] = history.future;
  return { present: next, past: [...history.past, history.present], future: rest };
}

interface Params {
  /** Re-fetch the recurring template after a successful save. */
  fetchSchedule: () => Promise<void>;
}

/**
 * Stages drag/drop moves locally instead of writing each one immediately.
 * Moves are kept as a separate overlay (see applyPendingMoves) so other
 * immediate actions that re-fetch the schedule don't clobber unsaved moves.
 */
export function usePendingScheduleMoves({ fetchSchedule }: Params) {
  const [history, setHistory] = useState<PendingHistory>(emptyPendingHistory);
  const pending = history.present;
  const [saving, setSaving] = useState(false);

  /** One undo step from the list as it is now. */
  const setPending = (change: (prev: Map<string, PendingMove>) => Map<string, PendingMove>) => {
    setHistory((current) => pushPendingStep(current, change(current.present)));
  };

  const stageMove = (
    dbSlot: ScheduleSlot,
    toDow: number,
    toStart: string,
    toEnd: string,
    replacedSlots: ScheduleSlot[] = [],
    reason: CancelReasonInput | null = null,
  ) => {
    setPending((prev) => stagePendingMove(prev, dbSlot, toDow, toStart, toEnd, replacedSlots, reason));
  };

  const stageCoach = (dbSlot: ScheduleSlot, coachIds: string[], coachNames: string[]) => {
    setPending((prev) => stagePendingCoach(prev, dbSlot, coachIds, coachNames));
  };

  const stageClass = (dbSlot: ScheduleSlot, cls: PendingClass) => {
    setPending((prev) => stagePendingClass(prev, dbSlot, cls));
  };

  /**
   * Several drops as one step: an edited time row stages each of its classes, and one Undo puts
   * the whole row back.
   */
  const stageMoves = (
    moves: { dbSlot: ScheduleSlot; toDow: number; toStart: string; toEnd: string }[],
  ) => {
    setPending((prev) => moves.reduce(
      (list, move) => stagePendingMove(list, move.dbSlot, move.toDow, move.toStart, move.toEnd),
      prev,
    ));
  };

  const undo = () => setHistory(undoPendingStep);
  const redo = () => setHistory(redoPendingStep);

  const discard = () => setHistory(emptyPendingHistory());

  const save = async (): Promise<string[] | null> => {
    const moves = Array.from(pending.values());
    if (moves.length === 0) return null;
    const replacedSlots = Array.from(
      new Map(
        moves.flatMap((move) => move.replacedSlots).map((slot) => [slot.slotId, slot]),
      ).values(),
    );
    setSaving(true);
    try {
      refuseWhileOffline("change");
      // One transaction: a failure rolls back every move and every replaced-slot delete,
      // including the booking cancellations and notifications that delete would have
      // triggered. Re-inserting deleted slots afterwards could not undo those.
      const { error } = await supabase.rpc("save_schedule_moves", {
        p_moves: moves.map((m) => ({
          id: m.slotId,
          day_of_week: m.toDow,
          start_time: m.toStart,
          end_time: m.toEnd,
          ...(m.toCoachIds ? { coach_ids: m.toCoachIds } : {}),
          ...(m.toClass ? { class_id: m.toClass.class_id } : {}),
        })),
        p_deletes: replacedSlots.map((slot) => ({ id: slot.slotId, ...replacedSlotReason(slot.reason) })),
      });
      if (error) throw error;
      await fetchSchedule();
      setHistory(emptyPendingHistory());
      return moves.flatMap(pendingMoveSummary);
    } catch (e) {
      console.error(e);
      await fetchSchedule();
      showFailureToast({ title: "Couldn't save the schedule changes", error: e, unchanged: "Nothing was saved; your pending changes are still on the grid." });
      return null;
    } finally {
      setSaving(false);
    }
  };

  const summaries = useMemo(
    () => Array.from(pending.values()).flatMap(pendingMoveSummary),
    [pending],
  );

  return {
    pending,
    moves: Array.from(pending.values()),
    summaries,
    hasPending: pending.size > 0,
    saving,
    stageMove,
    stageCoach,
    stageClass,
    stageMoves,
    discard,
    save,
    canUndo: history.past.length > 0,
    canRedo: history.future.length > 0,
    undo,
    redo,
  };
}
