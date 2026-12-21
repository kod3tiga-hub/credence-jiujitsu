import { useDraggable } from "@dnd-kit/core";
import { Edit, Copy, Trash2, Eye, EyeOff, RotateCcw, Pin } from "lucide-react";
import { ScheduleSlot, formatTime, isCancelledOnDate, resolveScheduleClassType } from "./schedule-utils";
import {
  contrastTextColor,
  resolveCardColor,
  inferClassHexColors,
  tintColor,
} from "@/lib/classCardColors";
import TrainingFormatBadge from "@/components/schedule/TrainingFormatBadge";
import { cn } from "@/lib/utils";
import { actsOnOneDate, cancelledSlotBadge, deleteSlotLabel, resetsDate, toggleSlotLabel } from "./scheduleDeleteCopy";
import { SessionStatusChip } from "@/components/admin/SessionStatusChip";
import { SESSION_TIMING_LABEL, type SessionTiming } from "@/lib/sessionTiming";

interface Props {
  slot: ScheduleSlot;
  isSelected: boolean;
  onSelect: (id: string, shiftKey: boolean) => void;
  onEdit: (slot: ScheduleSlot) => void;
  onDuplicate: (slot: ScheduleSlot) => void;
  onToggle: (slot: ScheduleSlot) => void;
  onDelete: (id: string) => void;
  overlay?: boolean;
  /** When true (past cell in week mode) - drag and all actions are blocked */
  isPast?: boolean;
  /** This Week: the card is not picked up (a cancelled date - it is restored with the eye). */
  dragDisabled?: boolean;
  /** This Week: the eye cancels one date and the bin on a changed card resets that date. */
  isWeekMode?: boolean;
  /** This Week: where the session stands against the clock (In progress / Ended chip). */
  timing?: SessionTiming;
  /** This Week: a double-click opens the session's bookings. */
  onOpenBookings?: (slot: ScheduleSlot) => void;
}

export default function DraggableCard({
  slot, isSelected, onSelect, onEdit, onDuplicate, onToggle, onDelete, overlay, isPast, dragDisabled, isWeekMode = false, timing, onOpenBookings,
}: Props) {
  const oneDate = actsOnOneDate(slot, isWeekMode);
  const resets = resetsDate(slot, isWeekMode);
  // Cancelled for this date only: the one thing left to do is restore it.
  const cancelledOnDate = isWeekMode && isCancelledOnDate(slot);
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: slot.id,
    data: slot,
    disabled: overlay || !!isPast || !!dragDisabled,
  });

  const resolvedType = resolveScheduleClassType({ class_type: slot.class_type, training_format: slot.training_format });
  const fallback = inferClassHexColors(resolvedType, slot.class_name);
  const dotColor = resolveCardColor(slot.card_dot_color, fallback.dot);
  const borderColor = resolveCardColor(slot.card_border_color, fallback.border);
  const isGi = slot.training_format === "gi";
  const cardTextColor = isGi ? contrastTextColor(borderColor) : undefined;

  return (
    <div
      ref={!overlay ? setNodeRef : undefined}
      {...(!overlay ? { ...attributes, ...listeners } : {})}
      data-help="schedule-card"
      data-disabled={isPast ? "" : undefined}
      onClick={(e) => { e.stopPropagation(); onSelect(slot.id, e.shiftKey); }}
      onDoubleClick={onOpenBookings ? (e) => { e.stopPropagation(); onOpenBookings(slot); } : undefined}
      style={{
        borderColor,
        backgroundColor: isGi ? borderColor : tintColor(borderColor),
        color: cardTextColor,
      }}
      className={cn(
        "group relative flex h-full min-h-0 flex-col justify-center overflow-hidden rounded border px-1.5 py-1 transition-all text-[10px] select-none",
        isPast || dragDisabled ? "cursor-default" : "cursor-grab active:cursor-grabbing",
        slot.is_cancelled && "opacity-40",
        // Over, but it ran: dimmed less than a cancelled card, and labelled.
        !slot.is_cancelled && timing === "ended" && "opacity-60",
        isDragging && "opacity-20",
        isSelected && "ring-2 ring-accent ring-offset-1 ring-offset-background",
        overlay && "shadow-2xl rotate-1 scale-105 cursor-grabbing",
        "hover:shadow-md"
      )}
    >
      <div className="flex items-center gap-1 min-w-0">
        <div
          className="w-1.5 h-1.5 rounded-full shrink-0"
          style={{ backgroundColor: isGi ? cardTextColor : dotColor }}
        />
        <span className="font-bold truncate leading-tight min-w-0">{slot.class_name}</span>
        <TrainingFormatBadge format={slot.training_format ?? null} />
        {/* A class on one date only: a small pin, so the card keeps to three lines. */}
        {slot.specific_date && !slot.is_cancelled && (
          <span data-help="schedule-card-one-time" title="One-time" aria-label="One-time" className="inline-flex shrink-0 opacity-70">
            <Pin className="h-2.5 w-2.5" />
          </span>
        )}
        {/* In the title row so a short card never clips it. Cancelled outranks the clock. */}
        {slot.is_cancelled ? (
          <SessionStatusChip size="xs" tone="cancelled" label={cancelledSlotBadge(isCancelledOnDate(slot))} className="ml-auto" />
        ) : timing && timing !== "upcoming" ? (
          <SessionStatusChip size="xs" tone={timing === "in_progress" ? "live" : "ended"} label={SESSION_TIMING_LABEL[timing]} className="ml-auto" />
        ) : null}
      </div>
      <p
        className="truncate text-[11px] leading-tight mt-0.5"
        style={{ color: isGi ? `${cardTextColor}c7` : undefined }}
      >
        {slot.coach_names?.join(", ") || slot.coach_name}
      </p>
      <p
        className="text-[11px] leading-tight whitespace-nowrap"
        style={{ color: isGi ? `${cardTextColor}c7` : undefined }}
      >
        {formatTime(slot.start_time)} - {formatTime(slot.end_time)}
      </p>

      {/* Quick actions - hover only, hidden for past cells */}
      {!overlay && !isPast && (
        <div
          className="absolute right-1 top-1 z-20 hidden items-center gap-0.5 rounded-md border border-border/70 bg-popover/95 p-0.5 text-popover-foreground shadow-lg backdrop-blur-sm group-hover:flex"
          onClick={(e) => e.stopPropagation()}
          onDoubleClick={(e) => e.stopPropagation()}
          onPointerDown={(e) => e.stopPropagation()}
        >
          {!cancelledOnDate && (
            <>
              <button data-help="schedule-card-edit" onClick={() => onEdit(slot)} className="rounded p-1 hover:bg-muted" title="Edit">
                <Edit className="h-3.5 w-3.5" />
              </button>
              <button data-help="schedule-card-duplicate" onClick={() => onDuplicate(slot)} className="rounded p-1 hover:bg-muted" title="Duplicate">
                <Copy className="h-3.5 w-3.5" />
              </button>
            </>
          )}
          <button data-help="schedule-card-toggle" onClick={() => onToggle(slot)} className="rounded p-1 hover:bg-muted"
            title={toggleSlotLabel(!!slot.is_cancelled, oneDate)}>
            {slot.is_cancelled ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
          </button>
          {!cancelledOnDate && (
            <button data-help="schedule-card-delete" onClick={() => onDelete(slot.id)}
              className="rounded p-1 text-destructive hover:bg-destructive/20" title={deleteSlotLabel(resets)}>
              {resets ? <RotateCcw className="h-3.5 w-3.5" /> : <Trash2 className="h-3.5 w-3.5" />}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
