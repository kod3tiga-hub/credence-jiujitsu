import { useState, useMemo, useEffect, useCallback, useRef } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { canAccessAdminPath } from "@/lib/adminAccess";
import { useQueryClient } from "@tanstack/react-query";
import { DndContext, type DragEndEvent, type DragStartEvent } from "@dnd-kit/core";
import { useIsMobile } from "@/hooks/use-mobile";
import { startOfWeek, addWeeks, format } from "date-fns";
import { toast } from "@/hooks/use-toast";
import { refusedOffline, showFailureToast } from "@/components/shared/failureToast";
import {
  mergeWithOverrides, formatTime, getTodayDow, parseCellId, makeCellId, getDuration, addMinutes,
  sessionBookingsPath,
} from "@/components/admin/schedule/schedule-utils";
import {
  computeWeekDates, computeTimeSlots, buildSlotsMap,
} from "@/components/admin/schedule/scheduleSelectors";
import {
  buildSpecialCells, jakartaNowHHMM, nextSessionDate, parseSpecialDeepLink,
  type SpecialCellItem,
} from "@/lib/specialClasses";
import { useAuthContext } from "@/contexts/AuthContext";
import { parseYmd, todayJakartaYmd } from "@/lib/format";
import type {
  ScheduleMode,
  ScheduleSlot,
} from "@/components/admin/schedule/scheduleTypes";

import { useCustomTimeSlots } from "@/components/admin/schedule/useCustomTimeSlots";
import { useScheduleManagerData } from "@/components/admin/schedule/useScheduleManagerData";
import { useScheduleDialogs } from "@/components/admin/schedule/useScheduleDialogs";
import { useScheduleActions } from "@/components/admin/schedule/useScheduleActions";
import { fetchCancellableBookingCount } from "@/components/admin/schedule/scheduleData";
import { cancelledBookingsToast } from "@/components/admin/schedule/scheduleDeleteCopy";
import {
  applyPendingMoves,
  usePendingScheduleMoves,
} from "@/components/admin/schedule/usePendingScheduleMoves";
import { SPECIAL_DRAG_PREFIX, useThisWeekMove } from "@/components/admin/schedule/useThisWeekMove";
import { useChipDrop } from "@/components/admin/schedule/useChipDrop";
import { useWeekUndoHistory } from "@/components/admin/schedule/useWeekUndoHistory";
import { isDialogOpen, isTypingTarget, undoKeyAction } from "@/components/admin/schedule/scheduleUndoKeys";
import {
  CLASS_COUNT_FAILED, parseCardDropId, parseChipId, planTemplateChipDrop, planTemplateEmptySlotDrop,
  planWeekEmptySlotDrop, slotClassChangeBookedMessage, type ChipDropPlan, type ChipKind, type DragChip,
} from "@/components/admin/schedule/chipDrop";
import { scheduleCollision, useScheduleSensors } from "@/components/admin/schedule/scheduleDnd";
import {
  GUEST_COACHES_KEY, addGuestCoach, findGuestByName, useGuestCoaches,
} from "@/services/schedule/guestCoaches";
import { invalidateSpecialClassViews } from "@/services/specialClasses/specialClassAdmin";
import { failureOf } from "@/lib/failureMessage";
import {
  useConfirmDiscardUnsavedSchedule,
  useUnsavedScheduleGuard,
} from "@/components/admin/schedule/useUnsavedScheduleGuard";

import ScheduleManagerHeader from "@/components/admin/schedule/ScheduleManagerHeader";
import ScheduleWeekControls from "@/components/admin/schedule/ScheduleWeekControls";
import ScheduleFilters from "@/components/admin/schedule/ScheduleFilters";
import DesktopScheduleGrid from "@/components/admin/schedule/DesktopScheduleGrid";
import ScheduleConfirmDialogs from "@/components/admin/schedule/ScheduleConfirmDialogs";
import HiddenSpecialClassesNotice from "@/components/admin/schedule/HiddenSpecialClassesNotice";
import { canChooseSpecialFor, useSpecialClassEntry } from "@/components/admin/schedule/useSpecialClassEntry";
import ScheduleManagerSkeleton from "@/components/admin/schedule/ScheduleManagerSkeleton";
import MobileScheduleView from "@/components/admin/schedule/MobileScheduleView";
import { useNowTick } from "@/hooks/useNowTick";
import BulkActionBar from "@/components/admin/schedule/BulkActionBar";
import ScheduleFormDialog from "@/components/admin/schedule/ScheduleFormDialog";
import PendingMovesBar from "@/components/admin/schedule/PendingMovesBar";
import SavedChangesDialog from "@/components/admin/schedule/SavedChangesDialog";
import TimeSlotDeleteDialog from "@/components/admin/schedule/TimeSlotDeleteDialog";
import type { ReasonAnswer } from "@/components/admin/cancelReasons/useReasonPrompt";
import { deleteScheduleSlots } from "@/services/schedule/scheduleCancel";
import { buildScheduleReport, scheduleReportFileName } from "@/components/admin/schedule/scheduleExport";
import { downloadReport, type ReportFileFormat } from "@/lib/reportExport";
import { AdminLoadFailed, AdminSlowLine } from "@/components/admin/AdminLoadState";
import { loadFailed } from "@/lib/recoveryHelp";

interface ReplaceConfirm {
  movingSlot: ScheduleSlot;
  replacedSlots: ScheduleSlot[];
  targetDow: number;
  targetTime: string;
  targetEndTime: string;
}

interface TimeSlotDeleteConfirm {
  time: string;
  slots: ScheduleSlot[];
  /** Bookings the delete will cancel; null = still counting. */
  bookingCount: number | null;
  countFailed?: boolean;
}

export default function ScheduleManager() {
  // Opens in This Week: that is where day-to-day changes are made.
  const [mode, setMode] = useState<ScheduleMode>("week");
  const [weekStart, setWeekStart] = useState(() => startOfWeek(new Date(), { weekStartsOn: 1 }));
  const [activeId, setActiveId] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [replaceConfirm, setReplaceConfirm] = useState<ReplaceConfirm | null>(null);
  const [savedChanges, setSavedChanges] = useState<string[]>([]);
  const [savedDialogOpen, setSavedDialogOpen] = useState(false);
  const [hiddenClassIds, setHiddenClassIds] = useState<Set<string>>(new Set());
  const [hiddenCoachIds, setHiddenCoachIds] = useState<Set<string>>(new Set());
  const [hiddenGuestIds, setHiddenGuestIds] = useState<Set<string>>(new Set());
  const [hideUnassignedCoach, setHideUnassignedCoach] = useState(false);
  const [timeSlotDeleteConfirm, setTimeSlotDeleteConfirm] = useState<TimeSlotDeleteConfirm | null>(null);
  const [deletingTimeSlot, setDeletingTimeSlot] = useState(false);
  const queryClient = useQueryClient();

  // The 7-day grid needs real width: below `lg` the mobile day view is the usable one.
  const isMobile = useIsMobile(1024);
  const todayDow = getTodayDow();
  // Ticks so a card's In progress / Ended chip (and its read-only lock) follows the clock.
  const now = useNowTick();
  const todayIso = format(now, "yyyy-MM-dd");
  const nowTimeStr = format(now, "HH:mm");
  const isWeekMode = mode === "week";

  const weekDates = useMemo(() => computeWeekDates(weekStart), [weekStart]);

  const {
    customTimeSlots,
    savingTimeSlots,
    addCustomTime,
    updateCustomTime,
    removeCustomTime,
  } = useCustomTimeSlots();
  const {
    recurringSlots, setRecurringSlots, classes, coaches, loading, overrides,
    oneTimeSlots, specialClasses, fetchSchedule, initialLoad, weekQueries,
  } = useScheduleManagerData({ mode, weekStart, weekDates });
  const dialogs = useScheduleDialogs();
  const pendingMoves = usePendingScheduleMoves({ fetchSchedule });
  const { isAdmin, isModerator, managedAdminPermissions } = useAuthContext();
  // Guest coaches: chips in This Week, and the name a takeover card is filtered by.
  const guestQuery = useGuestCoaches();
  const guests = useMemo(() => guestQuery.data ?? [], [guestQuery.data]);
  const dndSensors = useScheduleSensors();
  useUnsavedScheduleGuard(pendingMoves.hasPending);
  const confirmDiscardUnsavedSchedule = useConfirmDiscardUnsavedSchedule();

  // One-time sessions (special classes of their own) exist on one date, so they join
  // the week view and never the template.
  const weekSlots = useMemo(
    () => (isWeekMode ? mergeWithOverrides(recurringSlots, overrides, weekDates) : []),
    [isWeekMode, recurringSlots, overrides, weekDates],
  );

  const slots = useMemo(
    () => (
      isWeekMode
        ? [...weekSlots, ...oneTimeSlots]
        : applyPendingMoves(recurringSlots, pendingMoves.pending)
    ),
    [isWeekMode, weekSlots, oneTimeSlots, recurringSlots, pendingMoves.pending],
  );

  // Every active class and coach, not only the scheduled ones: the bar is also where a class or
  // coach is dragged from. One no longer active but still on a card stays listed.
  const filterClasses = useMemo(() => {
    const classMap = new Map(classes.map((classItem) => [classItem.id, classItem]));
    slots.forEach((slot) => {
      // An open special class has no class to filter by.
      if (!slot.class_id || classMap.has(slot.class_id)) return;
      classMap.set(slot.class_id, {
        id: slot.class_id,
        name: slot.class_name,
        class_type: slot.class_type,
        category: null,
        card_dot_color: slot.card_dot_color ?? null,
        card_border_color: slot.card_border_color ?? null,
      });
    });
    return Array.from(classMap.values());
  }, [classes, slots]);

  const filterCoaches = useMemo(() => {
    const coachMap = new Map(coaches.map((coach) => [coach.id, coach]));
    slots.forEach((slot) => {
      (slot.coach_ids || []).forEach((coachId, index) => {
        if (coachMap.has(coachId)) return;
        coachMap.set(coachId, {
          id: coachId,
          full_name: slot.coach_names?.[index] || slot.coach_name || "Unknown coach",
        });
      });
    });
    return Array.from(coachMap.values());
  }, [coaches, slots]);

  const hasUnassignedCoach = useMemo(
    () => slots.some((slot) => (slot.coach_ids || []).length === 0),
    [slots],
  );

  const slotMatchesFilters = useCallback((slot: ScheduleSlot) => {
    if (hiddenClassIds.has(slot.class_id)) return false;
    const coachIds = slot.coach_ids || [];
    if (coachIds.length === 0) return !hideUnassignedCoach;
    return coachIds.some((coachId) => !hiddenCoachIds.has(coachId));
  }, [hiddenClassIds, hiddenCoachIds, hideUnassignedCoach]);

  const visibleSlots = useMemo(
    () => slots.filter(slotMatchesFilters),
    [slots, slotMatchesFilters],
  );

  const isDragActive = activeId !== null;
  const activeSlot = useMemo(() => slots.find((s) => s.id === activeId), [slots, activeId]);

  const specialCells = useMemo(
    () => (
      isWeekMode
        ? buildSpecialCells({ weekDates, weekSlots, oneTimeSlots, specials: specialClasses, todayYmd: todayIso })
        : { byCell: new Map<string, SpecialCellItem[]>(), coveredSlotIds: new Set<string>(), hidden: [] }
    ),
    [isWeekMode, weekDates, weekSlots, oneTimeSlots, specialClasses, todayIso],
  );

  const activeSpecial = useMemo(
    () => (activeId?.startsWith(SPECIAL_DRAG_PREFIX)
      ? Array.from(specialCells.byCell.values()).flat().find((item) => `${SPECIAL_DRAG_PREFIX}${item.row.id}` === activeId)
      : undefined),
    [activeId, specialCells],
  );

  // This Week: the saved drags and chip drops since the page opened, for Ctrl+Z / Ctrl+Y.
  const weekHistory = useWeekUndoHistory();
  const clearWeekHistory = weekHistory.clear;
  // A new week clears it: the history belongs to the week on screen.
  useEffect(() => clearWeekHistory(), [weekStart, clearWeekHistory]);

  // This Week drag: saved at once for that date, with Undo.
  const weekMove = useThisWeekMove({
    slots, recurringSlots, overrides, specialClasses,
    specialByCell: specialCells.byCell,
    weekDates, todayIso, nowTimeStr,
    record: weekHistory.record,
  });

  // A special class follows the class/coach filters through the session it sits on. One taught by
  // a listed guest follows that guest's chip instead of the session's coaches.
  const specialMatchesFilters = useCallback((item: SpecialCellItem) => {
    const guest = findGuestByName(guests, item.row.coach_display);
    if (!guest) return slotMatchesFilters(item.slot as ScheduleSlot);
    return !hiddenClassIds.has((item.slot as ScheduleSlot).class_id) && !hiddenGuestIds.has(guest.id);
  }, [guests, slotMatchesFilters, hiddenClassIds, hiddenGuestIds]);

  const specialByCell = useMemo(() => {
    const filtered = new Map<string, SpecialCellItem[]>();
    specialCells.byCell.forEach((items, cellId) => {
      const kept = items.filter(specialMatchesFilters);
      if (kept.length > 0) filtered.set(cellId, kept);
    });
    return filtered;
  }, [specialCells, specialMatchesFilters]);

  const visibleSpecials = useMemo(
    () => Array.from(specialByCell.values()).flat(),
    [specialByCell],
  );

  // The session's own card would duplicate the special card standing in for it.
  const gridSlots = useMemo(
    () => visibleSlots.filter((slot) => !specialCells.coveredSlotIds.has(slot.id)),
    [visibleSlots, specialCells],
  );

  const timeSlots = useMemo(
    () => computeTimeSlots(gridSlots, customTimeSlots, specialByCell),
    [gridSlots, customTimeSlots, specialByCell],
  );
  const slotsMap = useMemo(() => buildSlotsMap(slots), [slots]);
  const visibleSlotsMap = useMemo(() => buildSlotsMap(gridSlots), [gridSlots]);

  useEffect(() => {
    const visibleIds = new Set(visibleSlots.map((slot) => slot.id));
    setSelectedIds((current) => {
      const next = new Set(Array.from(current).filter((id) => visibleIds.has(id)));
      return next.size === current.size ? current : next;
    });
  }, [visibleSlots]);

  const actions = useScheduleActions({
    recurringSlots, setRecurringSlots, classes, coaches, overrides,
    specialClasses, oneTimeSlots, fetchSchedule,
    slots, isWeekMode, weekDates, todayIso, nowTimeStr,
    selectedIds, setSelectedIds, dialogs,
  });

  // Chip bar as drag source
  const chipDrop = useChipDrop({
    resolveMoving: weekMove.resolveMoving,
    recurringSlots, overrides, todayIso, nowTimeStr, isAdmin,
    refresh: async () => {
      await queryClient.invalidateQueries({ queryKey: ["admin", "schedule-overrides"] });
      invalidateSpecialClassViews(queryClient);
    },
    record: weekHistory.record,
  });

  const chipOf = (kind: ChipKind, id: string): DragChip | null => {
    const name = kind === "class"
      ? filterClasses.find((item) => item.id === id)?.name
      : kind === "coach"
        ? filterCoaches.find((item) => item.id === id)?.full_name
        : guests.find((item) => item.id === id)?.name;
    return name ? { kind, id, name } : null;
  };

  /** A grey (filtered-out) chip that was dropped is shown again, so its card does not vanish. */
  const revealChip = (chip: DragChip) => {
    const show = (current: Set<string>) => {
      if (!current.has(chip.id)) return current;
      const next = new Set(current);
      next.delete(chip.id);
      return next;
    };
    if (chip.kind === "class") setHiddenClassIds(show);
    else if (chip.kind === "coach") setHiddenCoachIds(show);
    else setHiddenGuestIds(show);
  };

  /** A chip over a cell (not a card): an empty slot opens Add, unless the drop is refused. */
  const planChipOnCell = (chip: DragChip, cellId: string): ChipDropPlan => {
    const target = parseCellId(cellId);
    if (!target) return { kind: "none" };
    if (!isWeekMode) {
      const occupants = (slotsMap.get(cellId) || []).map((slot) => ({ id: slot.id, name: slot.class_name }));
      return planTemplateEmptySlotDrop(chip, target.time, occupants);
    }
    const dateStr = weekDates.find((wd) => wd.dow === target.dow)?.dateStr;
    if (!dateStr) return { kind: "none" };
    return planWeekEmptySlotDrop({ ...target, dateStr }, weekMove.occupantsAt(cellId), todayIso, nowTimeStr);
  };

  /** The Add form, with the slot and the chip filled in. Nothing is saved until Save. */
  const openAddFromChip = (chip: DragChip, cellId: string) => {
    const plan = planChipOnCell(chip, cellId);
    if (plan.kind === "refused") {
      toast({ title: plan.message, tone: "info" });
      return;
    }
    if (plan.kind !== "add") return;
    const target = parseCellId(cellId)!;
    // The chip is shown again so the new card does not vanish behind a filter.
    revealChip(chip);
    actions.openAddDialog(target.dow, target.time, false,
      chip.kind === "class" ? { class_id: chip.id }
        : chip.kind === "coach" ? { coach_ids: [chip.id] }
          : { guest_coach: chip.name });
  };

  const handleChipDrop = async (chip: DragChip, overId: string) => {
    const cardId = parseCardDropId(overId);
    if (!cardId) {
      openAddFromChip(chip, overId);
      return;
    }
    if (isWeekMode) {
      if (await chipDrop.dropOnCard(chip, cardId)) revealChip(chip);
      return;
    }
    const slot = slots.find((item) => item.id === cardId);
    const dbSlot = recurringSlots.find((item) => item.id === cardId);
    if (!slot || !dbSlot) return;
    const plan = planTemplateChipDrop(chip, slot);
    if (plan.kind === "refused") {
      toast({ title: plan.message, tone: "info" });
      return;
    }
    if (plan.kind === "stage_class") {
      // A slot with an upcoming live booking keeps its class (the database refuses it too).
      const booked = await fetchCancellableBookingCount([dbSlot.id]);
      if (booked !== 0) {
        toast({ title: booked === null ? CLASS_COUNT_FAILED : slotClassChangeBookedMessage(booked), tone: "info" });
        return;
      }
      const cls = filterClasses.find((item) => item.id === chip.id);
      if (!cls) return;
      pendingMoves.stageClass(dbSlot, {
        class_id: cls.id, class_name: cls.name, class_type: cls.class_type,
        card_dot_color: cls.card_dot_color, card_border_color: cls.card_border_color,
      });
      revealChip(chip);
      return;
    }
    if (plan.kind !== "stage_coach") return;
    pendingMoves.stageCoach(dbSlot, [chip.id], [chip.name]);
    revealChip(chip);
  };

  /** "+ Guest": a name already on the list is only shown again. */
  const handleAddGuest = async (name: string) => {
    const existing = findGuestByName(guests, name);
    if (existing) {
      revealChip({ kind: "guest", id: existing.id, name: existing.name });
      return true;
    }
    if (refusedOffline("Couldn't add the guest coach")) return false;
    const result = await addGuestCoach(name);
    if (!result.success) {
      showFailureToast({ title: "Couldn't add the guest coach", error: failureOf(result), unchanged: "Nothing was saved." });
      return false;
    }
    await queryClient.invalidateQueries({ queryKey: GUEST_COACHES_KEY });
    return true;
  };

  const activeChipRef = activeId ? parseChipId(activeId) : null;
  const activeChipItem = activeChipRef ? chipOf(activeChipRef.kind, activeChipRef.id) : null;
  const activeChip = activeChipItem ? { name: activeChipItem.name, guest: activeChipItem.kind === "guest" } : null;

  const navigate = useNavigate();

  // This Week: a double-click on a class card opens Bookings on that date with the class
  // selected - only for a viewer who may open Bookings.
  const canOpenBookings = canAccessAdminPath("/admin/bookings", { isModerator, permissions: managedAdminPermissions });
  const openSessionBookings = async (slot: ScheduleSlot, dateStr: string) => {
    const path = sessionBookingsPath(slot, dateStr);
    if (!path) return;
    if (!(await confirmDiscardUnsavedSchedule(pendingMoves.hasPending))) return;
    navigate(path);
  };
  const {
    specials, openSpecialById: loadSpecial, chooseSpecial, requestRemoveSpecial,
    dialogs: specialDialogs,
  } = useSpecialClassEntry({
    fetchSchedule,
    classes,
    coaches,
    canRemove: isAdmin,
    todayIso,
    findSlot: (scheduleId) => slots.find((item) => (item.original_schedule_id ?? item.id) === scheduleId),
    onEditSession: actions.openEditDialog,
  });
  const [searchParams, setSearchParams] = useSearchParams();
  const handledSpecialParam = useRef<string | null>(null);

  const openSpecialById = useCallback(async (id: string, jumpToWeek = false) => {
    await loadSpecial(id, jumpToWeek
      ? (sessionDate) => {
          setMode("week");
          setWeekStart(startOfWeek(parseYmd(sessionDate), { weekStartsOn: 1 }));
        }
      : undefined);
  }, [loadSpecial]);

  /**
   * "Special Class" in the class list. From an empty cell it makes a session of its own;
   * from an existing card in This Week it takes that session over on that date.
   */
  const handleChooseSpecial = () => {
    const form = dialogs.formData;
    if (!form) return;
    const editedSlot = dialogs.editingSlotId
      ? slots.find((slot) => slot.id === dialogs.editingSlotId)
      : null;

    dialogs.setDialogOpen(false);
    dialogs.setFormData(null);
    chooseSpecial({ form, editedSlot, isWeekMode, weekDates, specialClasses });
  };

  /** The date the open form is editing, and whether it is already behind us. */
  const formDateIsPast = useMemo(() => {
    if (!isWeekMode || !dialogs.formData) return false;
    const dateStr = weekDates.find((wd) => wd.dow === dialogs.formData!.day_of_week)?.dateStr ?? "";
    if (!dateStr) return false;
    if (dateStr < todayIso) return true;
    if (dateStr > todayIso) return false;
    return dialogs.formData!.start_time < nowTimeStr;
  }, [isWeekMode, dialogs.formData, weekDates, todayIso, nowTimeStr]);

  const canChooseSpecial = useMemo(
    () => canChooseSpecialFor({ formDateIsPast, editingSlotId: dialogs.editingSlotId, isWeekMode, slots }),
    [formDateIsPast, dialogs.editingSlotId, isWeekMode, slots],
  );

  // `?special=<id>` opens that special class's form; `?special=new` opens a blank one.
  // The content editor links here instead of editing a special class of its own.
  useEffect(() => {
    if (loading) return;
    const link = parseSpecialDeepLink(searchParams);
    if (!link) return;
    const token = link.kind === "new" ? "new" : link.id;
    if (handledSpecialParam.current === token) return;
    handledSpecialParam.current = token;

    const next = new URLSearchParams(searchParams);
    next.delete("special");
    setSearchParams(next, { replace: true });

    if (link.kind === "new") {
      setMode("week");
      specials.openForm({
        kind: "session",
        sessionDate: nextSessionDate(todayDow, "18:00", todayJakartaYmd(), jakartaNowHHMM()),
        session: { class_id: "", start_time: "18:00", end_time: "19:30", coach_ids: [], room: "", training_format: null },
      });
      return;
    }
    void openSpecialById(link.id, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, searchParams]);

  const handleModeChange = async (nextMode: ScheduleMode) => {
    if (nextMode === mode) return;
    if (!(await confirmDiscardUnsavedSchedule(pendingMoves.hasPending))) return;
    pendingMoves.discard();
    setMode(nextMode);
  };

  const handleWeekChange = async (nextWeek: Date) => {
    if (!(await confirmDiscardUnsavedSchedule(pendingMoves.hasPending))) return;
    pendingMoves.discard();
    setWeekStart(nextWeek);
  };

  const handleDragStart = (event: DragStartEvent) => {
    setActiveId(String(event.active.id));
  };

  const stageMove = (
    movingSlotId: string,
    targetDow: number,
    targetTime: string,
    targetEndTime: string,
    replacements: typeof recurringSlots = [],
    reason: ReasonAnswer | null = null,
  ) => {
    const dbSlot = recurringSlots.find((slot) => slot.id === movingSlotId);
    if (!dbSlot) return;
    pendingMoves.stageMove(dbSlot, targetDow, targetTime, targetEndTime, replacements, reason);
  };

  const handleDragEnd = (event: DragEndEvent) => {
    setActiveId(null);
    const { active, over } = event;
    const chipRef = parseChipId(String(active.id));
    if (chipRef) {
      const chip = chipOf(chipRef.kind, chipRef.id);
      if (chip && over) void handleChipDrop(chip, String(over.id));
      return;
    }
    if (isWeekMode) {
      if (over) void weekMove.moveOnDrop(String(active.id), String(over.id));
      return;
    }

    if (!over) return;
    const parsed = parseCellId(String(over.id));
    if (!parsed) return;

    const movingSlotId = String(active.id);
    const visibleSlot = slots.find((slot) => slot.id === movingSlotId);
    const dbSlot = recurringSlots.find((slot) => slot.id === movingSlotId);
    if (!visibleSlot || !dbSlot) return;

    const currentCell = makeCellId(visibleSlot.day_of_week, formatTime(visibleSlot.start_time));
    if (currentCell === String(over.id)) return;

    const duration = getDuration(formatTime(dbSlot.start_time), formatTime(dbSlot.end_time));
    const targetEndTime = addMinutes(parsed.time, duration);
    const occupiedVisibleSlots = (slotsMap.get(String(over.id)) || [])
      .filter((slot) => slot.id !== movingSlotId);

    if (occupiedVisibleSlots.length > 0) {
      const replacementIds = new Set(occupiedVisibleSlots.map((slot) => slot.id));
      const replacementDbSlots = recurringSlots.filter((slot) => replacementIds.has(slot.id));
      setReplaceConfirm({
        movingSlot: dbSlot,
        replacedSlots: replacementDbSlots,
        targetDow: parsed.dow,
        targetTime: parsed.time,
        targetEndTime,
      });
      return;
    }

    stageMove(movingSlotId, parsed.dow, parsed.time, targetEndTime);
  };

  const handleConfirmReplace = (reason: ReasonAnswer) => {
    if (!replaceConfirm) return;
    stageMove(
      replaceConfirm.movingSlot.id,
      replaceConfirm.targetDow,
      replaceConfirm.targetTime,
      replaceConfirm.targetEndTime,
      replaceConfirm.replacedSlots,
      reason,
    );
    setReplaceConfirm(null);
  };

  const handleSavePending = async () => {
    const replacedAny = pendingMoves.moves.some((move) => move.replacedSlots.length > 0);
    const summary = await pendingMoves.save();
    if (!summary) return;
    // A replaced slot was deleted, so its upcoming bookings were cancelled.
    if (replacedAny) void queryClient.invalidateQueries({ queryKey: ["admin", "bookings"] });
    setSavedChanges(summary);
    setSavedDialogOpen(true);
  };

  const handleEditTimeSlot = async (currentTime: string, nextTime: string) => {
    if (currentTime === nextTime) return true;
    if (isWeekMode) {
      toast({ title: "Switch to Every Week to edit time rows", tone: "info" });
      return false;
    }

    const rowSlots = slots.filter((slot) => formatTime(slot.start_time) === currentTime);
    const rowIds = new Set(rowSlots.map((slot) => slot.id));
    const affectedDays = new Set(rowSlots.map((slot) => slot.day_of_week));
    const conflicts = slots.filter(
      (slot) => (
        affectedDays.has(slot.day_of_week)
        && formatTime(slot.start_time) === nextTime
        && !rowIds.has(slot.id)
      ),
    );
    if (conflicts.length > 0) {
      toast({ title: "Error", description: `${nextTime} already contains ${conflicts.length} class${conflicts.length === 1 ? "" : "es"}`, variant: "destructive" });
      return false;
    }

    // One undo step for the whole row.
    pendingMoves.stageMoves(rowSlots.flatMap((visibleSlot) => {
      const dbSlot = recurringSlots.find((slot) => slot.id === visibleSlot.id);
      if (!dbSlot) return [];
      const duration = getDuration(formatTime(dbSlot.start_time), formatTime(dbSlot.end_time));
      return [{ dbSlot, toDow: dbSlot.day_of_week, toStart: nextTime, toEnd: addMinutes(nextTime, duration) }];
    }));

    if (customTimeSlots.includes(currentTime)) {
      const updated = await updateCustomTime(currentTime, nextTime);
      if (!updated) return false;
    }
    toast({
      title: rowSlots.length > 0
        ? `${rowSlots.length} class${rowSlots.length === 1 ? "" : "es"} staged at ${nextTime}`
        : `Time slot changed to ${nextTime}`,
    });
    return true;
  };

  const handleRequestDeleteTimeSlot = async (time: string) => {
    if (isWeekMode) {
      toast({ title: "Switch to Every Week to delete time rows", tone: "info" });
      return;
    }
    if (pendingMoves.hasPending) {
      toast({ title: "Save or discard pending moves before deleting a time slot", tone: "info" });
      return;
    }

    const rowSlots = recurringSlots.filter((slot) => formatTime(slot.start_time) === time);
    setTimeSlotDeleteConfirm({ time, slots: rowSlots, bookingCount: rowSlots.length ? null : 0 });
    if (rowSlots.length === 0) return;

    const count = await fetchCancellableBookingCount(rowSlots.map((slot) => slot.id));
    setTimeSlotDeleteConfirm((current) => (
      current?.time === time ? { ...current, bookingCount: count ?? 0, countFailed: count === null } : current
    ));
  };

  /** `reason`: why, when the row's classes hold upcoming bookings. */
  const handleConfirmDeleteTimeSlot = async (reason: ReasonAnswer | null) => {
    if (!timeSlotDeleteConfirm) return;
    const { time, slots: rowSlots } = timeSlotDeleteConfirm;
    if (refusedOffline(`Couldn't delete the ${time} row`)) return;
    setDeletingTimeSlot(true);

    let cancelled: number | null = 0;
    if (rowSlots.length > 0) {
      const rowIds = rowSlots.map((slot) => slot.id);
      // Counted right before the delete: the database cancels exactly these.
      cancelled = await fetchCancellableBookingCount(rowIds);
      const { error } = await deleteScheduleSlots(rowIds, reason);
      if (error) {
        showFailureToast({ title: `Couldn't delete the ${time} row`, error, unchanged: "Its classes are still on the schedule." });
        setDeletingTimeSlot(false);
        return;
      }
      await fetchSchedule();
    }
    if (customTimeSlots.includes(time)) await removeCustomTime(time);

    setDeletingTimeSlot(false);
    setTimeSlotDeleteConfirm(null);
    if (cancelled === 0) {
      toast({ title: `${time} time slot deleted` });
    } else {
      toast({ title: `${time} time slot deleted`, description: cancelledBookingsToast(cancelled) });
      void queryClient.invalidateQueries({ queryKey: ["admin", "bookings"] });
    }
  };

  // Undo / redo
  // Every Week steps through the unsaved list; This Week undoes saved changes. The
  // phone view has no dragging, so it has nothing to undo.
  const undoEnabled = !isMobile;
  const canUndo = undoEnabled && (isWeekMode ? weekHistory.canUndo : pendingMoves.canUndo && !pendingMoves.saving);
  const canRedo = undoEnabled && (isWeekMode ? weekHistory.canRedo : pendingMoves.canRedo && !pendingMoves.saving);
  const handleUndo = () => {
    if (!canUndo) return;
    if (isWeekMode) void weekHistory.undo();
    else pendingMoves.undo();
  };
  const handleRedo = () => {
    if (!canRedo) return;
    if (isWeekMode) void weekHistory.redo();
    else pendingMoves.redo();
  };
  const undoKeys = useRef({ handleUndo, handleRedo, dragging: false });
  undoKeys.current = { handleUndo, handleRedo, dragging: activeId !== null };
  useEffect(() => {
    if (!undoEnabled) return;
    const onKey = (event: KeyboardEvent) => {
      const action = undoKeyAction(event);
      if (!action) return;
      // typing keeps the field's own undo, and an open dialog keeps the keys.
      if (isTypingTarget(event.target) || isDialogOpen() || undoKeys.current.dragging) return;
      event.preventDefault();
      if (action === "undo") undoKeys.current.handleUndo();
      else undoKeys.current.handleRedo();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [undoEnabled]);

  /** Downloads what is on screen: the template or this week, with the filters applied. */
  const handleExport = async (exportFormat: ReportFileFormat) => {
    const weekForExport = isWeekMode ? weekDates : null;
    const report = buildScheduleReport({ slots: gridSlots, specials: visibleSpecials, weekDates: weekForExport }, exportFormat);
    if (report.tables[0].rows.length === 0) {
      toast({ title: "Nothing to download", description: "No classes match the current view.", tone: "info" });
      return;
    }
    // ExportButton shows the spinner and the failure toast while this promise runs.
    await downloadReport(report, exportFormat, scheduleReportFileName(weekForExport, exportFormat));
  };

  // A failed first load is the recovery box, never an empty grid.
  if (loadFailed(initialLoad)) {
    return <AdminLoadFailed title="Couldn't load the schedule" queries={[initialLoad]} />;
  }
  if (loading) {
    return (
      <div className="space-y-3">
        <ScheduleManagerSkeleton />
        <AdminSlowLine />
      </div>
    );
  }
  // The week's changes, one-time sessions and special classes: without them the grid would show
  // the plain template as if this week had no changes - and a save could be made over it.
  const weekFailed = isWeekMode && loadFailed(weekQueries);

  return (
    <div className="space-y-3">
      <ScheduleManagerHeader
        isMobile={isMobile}
        isWeekMode={isWeekMode}
        mode={mode}
        onModeChange={handleModeChange}
        onAdd={() => actions.openAddDialog(isWeekMode ? todayDow : 1, "18:00", isWeekMode)}
        onExport={handleExport}
        undo={undoEnabled ? { canUndo, canRedo, onUndo: handleUndo, onRedo: handleRedo } : undefined}
      />

      {isWeekMode && (
        <ScheduleWeekControls
          weekStart={weekStart}
          onPrevWeek={() => handleWeekChange(addWeeks(weekStart, -1))}
          onNextWeek={() => handleWeekChange(addWeeks(weekStart, 1))}
          onWeekSelect={handleWeekChange}
          overridesCount={overrides.length}
          onResetWeek={actions.handleResetWeekToTemplate}
          // The phone list has no double-click, so the hint is for the desktop grid only.
          canOpenBookings={canOpenBookings && !isMobile}
        />
      )}

      {/* One drag context for the chip bar and the grid: a chip is dropped on a card. */}
      <DndContext sensors={dndSensors} collisionDetection={scheduleCollision} onDragStart={handleDragStart} onDragEnd={handleDragEnd}>
      <ScheduleFilters
        classes={filterClasses}
        coaches={filterCoaches}
        guests={isWeekMode ? guests : []}
        hasUnassignedCoach={hasUnassignedCoach}
        hiddenClassIds={hiddenClassIds}
        hiddenCoachIds={hiddenCoachIds}
        hiddenGuestIds={hiddenGuestIds}
        hideUnassignedCoach={hideUnassignedCoach}
        onToggleClass={(id) => setHiddenClassIds((current) => {
          const next = new Set(current);
          if (next.has(id)) next.delete(id);
          else next.add(id);
          return next;
        })}
        onToggleCoach={(id) => setHiddenCoachIds((current) => {
          const next = new Set(current);
          if (next.has(id)) next.delete(id);
          else next.add(id);
          return next;
        })}
        onToggleGuest={(id) => setHiddenGuestIds((current) => {
          const next = new Set(current);
          if (next.has(id)) next.delete(id);
          else next.add(id);
          return next;
        })}
        onToggleUnassignedCoach={() => setHideUnassignedCoach((current) => !current)}
        onReset={() => {
          setHiddenClassIds(new Set());
          setHiddenCoachIds(new Set());
          setHiddenGuestIds(new Set());
          setHideUnassignedCoach(false);
        }}
        dragEnabled={!isMobile}
        onAddGuest={isWeekMode && !isMobile ? handleAddGuest : undefined}
      />

      <PendingMovesBar
        summaries={pendingMoves.summaries}
        moveCount={pendingMoves.moves.length}
        saving={pendingMoves.saving}
        onSave={handleSavePending}
        onDiscard={pendingMoves.discard}
      />

      {isWeekMode && (
        <HiddenSpecialClassesNotice
          rows={specialCells.hidden}
          onEdit={(row) => void openSpecialById(row.id)}
          onRemove={(row) => requestRemoveSpecial(row, null)}
          canRemove={isAdmin}
        />
      )}

      {weekFailed ? (
        <AdminLoadFailed title="Couldn't load this week's schedule" queries={weekQueries} />
      ) : isMobile ? (
        <MobileScheduleView
          slots={gridSlots}
          specials={visibleSpecials}
          onEdit={actions.openEditDialog}
          onDuplicate={actions.handleDuplicate}
          onToggle={actions.handleToggle}
          onDelete={actions.handleDelete}
          onEditSpecial={(item) => void openSpecialById(item.row.id)}
          onRemoveSpecial={(item) => requestRemoveSpecial(item.row, item.slot as ScheduleSlot)}
          canRemoveSpecial={isAdmin}
          isWeekMode={isWeekMode}
          weekDates={weekDates}
          todayIso={todayIso}
          nowTimeStr={nowTimeStr}
        />
      ) : (
        <DesktopScheduleGrid
          weekDates={weekDates}
          timeSlots={timeSlots}
          slotsMap={visibleSlotsMap}
          specialByCell={specialByCell}
          isWeekMode={isWeekMode}
          todayDow={todayDow}
          todayIso={todayIso}
          nowTimeStr={nowTimeStr}
          isDragActive={isDragActive}
          activeSlot={activeSlot}
          activeSpecial={activeSpecial}
          refusesDrop={
            activeChipItem
              ? (cellId) => planChipOnCell(activeChipItem, cellId).kind === "refused"
              : isWeekMode && activeId ? (cellId) => weekMove.refusesDrop(activeId, cellId) : undefined
          }
          activeChip={activeChip}
          selectedIds={selectedIds}
          onSelect={actions.handleSelect}
          onEdit={actions.openEditDialog}
          onDuplicate={actions.handleDuplicate}
          onToggle={actions.handleToggle}
          onDelete={actions.handleDelete}
          onAddClick={actions.openAddDialog}
          onResetToTemplate={actions.handleResetToTemplate}
          onOpenBookings={canOpenBookings ? openSessionBookings : undefined}
          onEditSpecial={(item) => void openSpecialById(item.row.id)}
          onRemoveSpecial={(item) => requestRemoveSpecial(item.row, item.slot as ScheduleSlot)}
          canRemoveSpecial={isAdmin}
          customTimeSlots={customTimeSlots}
          savingTimeSlots={savingTimeSlots}
          onAddCustomTime={addCustomTime}
          onEditTime={handleEditTimeSlot}
          onDeleteTime={handleRequestDeleteTimeSlot}
        />
      )}
      </DndContext>

      <ScheduleFormDialog
        open={dialogs.dialogOpen}
        onOpenChange={dialogs.setDialogOpen}
        formData={dialogs.formData}
        setFormData={dialogs.setFormData}
        classes={classes.map((c) => ({ id: c.id, name: c.name }))}
        coaches={coaches}
        onSave={actions.handleSave}
        isWeekMode={isWeekMode}
        overrideDurationWeeks={dialogs.overrideDurationWeeks}
        onOverrideDurationChange={dialogs.setOverrideDurationWeeks}
        isPastDate={formDateIsPast}
        bookingCount={dialogs.editBookingCount}
        onChooseSpecial={canChooseSpecial ? handleChooseSpecial : undefined}
        scopeDate={
          dialogs.formData?.specific_date
          ?? (isWeekMode ? weekDates.find((wd) => wd.dow === dialogs.formData?.day_of_week)?.dateStr : undefined)
        }
      />

      <ScheduleConfirmDialogs
        deleteConfirm={dialogs.deleteConfirm}
        setDeleteConfirm={dialogs.setDeleteConfirm}
        executeDelete={actions.executeDelete}
        replaceConfirm={replaceConfirm}
        onCancelReplace={() => setReplaceConfirm(null)}
        onConfirmReplace={handleConfirmReplace}
      />

      <SavedChangesDialog
        open={savedDialogOpen}
        onOpenChange={setSavedDialogOpen}
        changes={savedChanges}
      />

      <TimeSlotDeleteDialog
        open={timeSlotDeleteConfirm !== null}
        time={timeSlotDeleteConfirm?.time || ""}
        classCount={timeSlotDeleteConfirm?.slots.length || 0}
        bookingCount={timeSlotDeleteConfirm?.bookingCount ?? null}
        countFailed={timeSlotDeleteConfirm?.countFailed ?? false}
        deleting={deletingTimeSlot}
        onOpenChange={(open) => {
          if (!open && !deletingTimeSlot) setTimeSlotDeleteConfirm(null);
        }}
        onConfirm={handleConfirmDeleteTimeSlot}
      />

      {/* Special class form + remove */}
      {specialDialogs}

      {/* Why a date is cancelled or slots deleted */}
      {actions.reasonPrompt}

      <BulkActionBar
        count={selectedIds.size}
        onActivate={actions.handleBulkActivate}
        onDeactivate={actions.handleBulkDeactivate}
        onDelete={actions.handleBulkDelete}
        onClear={() => setSelectedIds(new Set())}
      />
    </div>
  );
}
