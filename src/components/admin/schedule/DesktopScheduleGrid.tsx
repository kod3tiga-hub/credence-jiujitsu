import { Fragment, useState } from "react";
import { DragOverlay, useDraggable, useDroppable } from "@dnd-kit/core";
import { format } from "date-fns";
import { Pin, RotateCcw } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { DAYS_CONFIG, formatTime, isCancelledOnDate, makeCellId } from "./schedule-utils";
import DraggableCard from "./DraggableCard";
import DroppableCell, { type DropState } from "./DroppableCell";
import SpecialClassCard from "./SpecialClassCard";
import { canDragInWeek } from "./thisWeekMove";
import { SPECIAL_DRAG_PREFIX } from "./useThisWeekMove";
import { cardDropId } from "./chipDrop";
import AddTimeSlotControl from "./AddTimeSlotControl";
import TimeSlotEditorDialog from "./TimeSlotEditorDialog";
import TimeSlotActions from "./TimeSlotActions";
import type { SpecialCellItem } from "@/lib/specialClasses";
import { sessionTiming } from "@/lib/sessionTiming";
import type { ScheduleSlot, WeekDate } from "./scheduleTypes";

interface Props {
  weekDates: WeekDate[];
  timeSlots: string[];
  slotsMap: Map<string, ScheduleSlot[]>;
  /** Special classes per cell - each stands in for the session's own card. */
  specialByCell: Map<string, SpecialCellItem[]>;

  isWeekMode: boolean;
  todayDow: number;
  todayIso: string;
  nowTimeStr: string;

  isDragActive: boolean;
  activeSlot: ScheduleSlot | undefined;
  /** This Week: the special class card being dragged, for the drag ghost. */
  activeSpecial?: SpecialCellItem;
  /** This Week: whether a drop on this cell would be refused (shown red while over it). */
  refusesDrop?: (cellId: string) => boolean;
  /** A chip from the bar is being dragged: a card takes it, an empty cell opens Add. */
  activeChip?: { name: string; guest: boolean } | null;
  selectedIds: Set<string>;

  onSelect: (id: string, shiftKey: boolean) => void;
  onEdit: (slot: ScheduleSlot) => void;
  onDuplicate: (slot: ScheduleSlot) => void;
  onToggle: (slot: ScheduleSlot) => void;
  /** This Week: a double-click on a class card opens its bookings for that date. */
  onOpenBookings?: (slot: ScheduleSlot, dateStr: string) => void;
  onDelete: (id: string) => void;
  onAddClick: (dow: number, time: string) => void;
  onResetToTemplate: (slot: ScheduleSlot) => void;

  onEditSpecial: (item: SpecialCellItem) => void;
  onRemoveSpecial: (item: SpecialCellItem) => void;
  /** DELETE is admin-only, so a sub-admin sees no Remove on a special class. */
  canRemoveSpecial?: boolean;

  customTimeSlots: string[];
  savingTimeSlots: boolean;
  onAddCustomTime: (time: string) => Promise<boolean>;
  onEditTime: (currentTime: string, nextTime: string) => Promise<boolean>;
  onDeleteTime: (time: string) => void;
}

const toMinutes = (time: string) => {
  const [hours, minutes] = time.split(":").map(Number);
  return hours * 60 + minutes;
};

const fromMinutes = (minutes: number) => {
  const bounded = Math.max(0, Math.min(minutes, 23 * 60 + 59));
  return `${String(Math.floor(bounded / 60)).padStart(2, "0")}:${String(bounded % 60).padStart(2, "0")}`;
};

const suggestAfter = (time: string, nextTime?: string) => {
  const current = toMinutes(time);
  const next = nextTime ? toMinutes(nextTime) : null;
  if (next !== null && next - current > 1) return fromMinutes(Math.floor((current + next) / 2));
  return fromMinutes(current + 30);
};

const suggestNextTime = (timeSlots: string[]) => {
  if (timeSlots.length > 0) return suggestAfter(timeSlots[timeSlots.length - 1]);
  const now = new Date();
  const rounded = Math.ceil((now.getHours() * 60 + now.getMinutes()) / 30) * 30;
  return fromMinutes(rounded);
};

/**
 * A time row is never shorter than a card's three lines (class, coach, time). A schedule taller
 * than the frame scrolls inside it, under a sticky day header.
 */
const ROW_MIN_PX = 60;
/** A card's own minimum, so two cards in one cell grow the row instead of squashing. */
const CARD_MIN_CLS = "min-h-[3.5rem]";
/** The sticky header must be opaque, or the cards scroll visibly underneath it. */
const STICKY_HEADER_BG = {
  backgroundColor: "hsl(var(--background))",
  backgroundImage: "linear-gradient(hsl(var(--muted) / 0.3), hsl(var(--muted) / 0.3))",
};

/** Rings a card while a chip is over it. */
const CHIP_OVER_CLS = "rounded ring-2 ring-accent ring-offset-1 ring-offset-background";

/** A class card a chip can be dropped on. */
function CardDropZone({ dragId, chipDragging, children }: { dragId: string; chipDragging: boolean; children: React.ReactNode }) {
  const { isOver, setNodeRef } = useDroppable({ id: cardDropId(dragId), disabled: !chipDragging });
  return (
    <div ref={setNodeRef} className={cn("relative flex-1", CARD_MIN_CLS, chipDragging && isOver && CHIP_OVER_CLS)}>
      {children}
    </div>
  );
}

/**
 * A special class card: picked up in This Week (it moves with its session), and a chip can be
 * dropped on it (a guest or coach for that session).
 */
function DraggableSpecial({
  item, disabled, chipDragging, children,
}: { item: SpecialCellItem; disabled: boolean; chipDragging: boolean; children: React.ReactNode }) {
  const dragId = `${SPECIAL_DRAG_PREFIX}${item.row.id}`;
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: dragId, disabled });
  const drop = useDroppable({ id: cardDropId(dragId), disabled: !chipDragging });
  return (
    <div
      ref={(node) => { setNodeRef(node); drop.setNodeRef(node); }}
      {...attributes}
      {...listeners}
      className={cn(
        "flex flex-1", CARD_MIN_CLS, !disabled && "cursor-grab active:cursor-grabbing", isDragging && "opacity-20",
        chipDragging && drop.isOver && CHIP_OVER_CLS,
      )}
    >
      {children}
    </div>
  );
}

/**
 * The desktop week/template grid: sticky headers, time rows, cells, and the drag ghost. The drag
 * context is the page's, so the chip bar above can drop onto the cards.
 */
export default function DesktopScheduleGrid(props: Props) {
  const {
    weekDates, timeSlots, slotsMap, specialByCell,
    isWeekMode, todayDow, todayIso, nowTimeStr,
    isDragActive, activeSlot, activeSpecial, refusesDrop, activeChip, selectedIds,
    onSelect, onEdit, onDuplicate, onToggle, onDelete, onAddClick, onResetToTemplate, onOpenBookings,
    onEditSpecial, onRemoveSpecial, canRemoveSpecial = true,
    customTimeSlots, savingTimeSlots,
    onAddCustomTime, onEditTime, onDeleteTime,
  } = props;
  const [timeEditor, setTimeEditor] = useState<{
    mode: "add" | "edit";
    initialTime: string;
    currentTime?: string;
  } | null>(null);
  const gridHeight = isWeekMode
    ? "calc(100dvh - 330px)"
    : "calc(100dvh - 220px)";
  const headerHeight = isWeekMode ? 48 : 34;
  // Template: dropping a card on a filled cell asks REPLACE. This Week, and any chip: a filled or past
  // time is refused (a chip goes on the card itself).
  const dropStateOf = (cellId: string, hasSlots: boolean): DropState =>
    isWeekMode || chipDragging
      ? (refusesDrop?.(cellId) ? "refused" : "ok")
      : (hasSlots ? "replace" : "ok");
  const chipDragging = !!activeChip;

  return (
    <>
      <div
        data-help="schedule-grid"
        className="overflow-y-auto overflow-x-hidden rounded-lg border-2 border-border/60 bg-card/20 shadow-sm"
        style={{ height: gridHeight, minHeight: 420 }}
      >
        <div
          className="grid min-h-full w-full"
          style={{
            gridTemplateColumns: "54px repeat(7, minmax(0, 1fr))",
            gridTemplateRows: `${headerHeight}px repeat(${Math.max(timeSlots.length, 1)}, minmax(${ROW_MIN_PX}px, 1fr))`,
          }}
        >
          {/* Header row - stays in place while the time rows scroll */}
          <div className="sticky top-0 z-50 border-b-2 border-r-2 border-border/60" style={STICKY_HEADER_BG} />
          {DAYS_CONFIG.map((d) => {
            const dateInfo = weekDates.find((wd) => wd.dow === d.dow);
            const isColPast = isWeekMode && !!dateInfo && dateInfo.dateStr < todayIso;
            return (
              <div
                key={d.dow}
                style={STICKY_HEADER_BG}
                className={cn(
                  "sticky top-0 z-40 text-center font-black tracking-widest py-1.5 border-b-2 border-r border-border/60 text-xs overflow-hidden",
                  d.dow === todayDow && "text-accent border-b-accent/60",
                )}
              >
                {/* The text fades, not the cell: a see-through sticky header shows the cards under it. */}
                <div className={cn(isColPast && "opacity-40")}>
                  {d.label}
                  {isWeekMode && dateInfo && (
                    <span className="block text-[10px] leading-4 font-normal text-muted-foreground tracking-normal">
                      {format(dateInfo.date, "MMM d")}
                    </span>
                  )}
                </div>
              </div>
            );
          })}

          {timeSlots.map((time, timeIndex) => {
            const isManagedTime = customTimeSlots.includes(time);
            return (
            <Fragment key={time}>
              <div className="z-30 flex min-h-0 flex-col items-center gap-1 overflow-visible border-b border-r-2 border-border/60 bg-muted/25 pt-2">
                <span className="font-sans text-xs font-bold tabular-nums tracking-wide text-foreground/85">
                  {time}
                </span>
                <TimeSlotActions
                  time={time}
                  isManagedTime={isManagedTime}
                  isWeekMode={isWeekMode}
                  onInsert={() => setTimeEditor({
                      mode: "add",
                      initialTime: suggestAfter(time, timeSlots[timeIndex + 1]),
                    })}
                  onEdit={() => setTimeEditor({
                      mode: "edit",
                      initialTime: time,
                      currentTime: time,
                    })}
                  onDelete={() => onDeleteTime(time)}
                />
              </div>
              {DAYS_CONFIG.map((d) => {
                const cellId = makeCellId(d.dow, time);
                const cellSlots = slotsMap.get(cellId) || [];
                const cellDateStr = weekDates.find((wd) => wd.dow === d.dow)?.dateStr ?? "";
                // Read-only from the session's start - the same moment the In progress chip appears.
                const isCellPast = isWeekMode && !!cellDateStr
                  && sessionTiming(cellDateStr, time, null, todayIso, nowTimeStr) !== "upcoming";
                const timingOf = (start: string, end: string) =>
                  isWeekMode && cellDateStr ? sessionTiming(cellDateStr, formatTime(start), formatTime(end), todayIso, nowTimeStr) : undefined;
                return (
                  <DroppableCell
                    key={cellId}
                    cellId={cellId}
                    isToday={d.dow === todayDow}
                    isDragActive={isDragActive}
                    dropState={dropStateOf(cellId, cellSlots.length > 0)}
                    isPast={isCellPast}
                    hasSlots={cellSlots.length > 0 || (specialByCell.get(cellId) || []).length > 0}
                    onAddClick={() => onAddClick(d.dow, time)}
                  >
                    <div className="flex h-full min-h-0 flex-col gap-0.5">
                      {cellSlots.map((slot) => (
                        <CardDropZone key={slot.id} dragId={slot.id} chipDragging={chipDragging}>
                          <DraggableCard
                            slot={slot}
                            isSelected={selectedIds.has(slot.id)}
                            onSelect={onSelect}
                            onEdit={onEdit}
                            onDuplicate={onDuplicate}
                            onToggle={onToggle}
                            onDelete={onDelete}
                            isPast={isCellPast}
                            dragDisabled={isWeekMode && !canDragInWeek(slot, cellDateStr, todayIso, nowTimeStr)}
                            isWeekMode={isWeekMode}
                            timing={timingOf(slot.start_time, slot.end_time)}
                            onOpenBookings={isWeekMode && cellDateStr && onOpenBookings
                              ? (s) => onOpenBookings(s, cellDateStr)
                              : undefined}
                          />
                          {/* Override badge - hidden for past cells (past = read-only) */}
                          {/* A cancelled date is restored with the eye, which says what happens to its bookings. */}
                          {isWeekMode && slot.override_id && !isCellPast && !isCancelledOnDate(slot) && (
                            <div className="absolute -top-1 -right-1 flex gap-0.5">
                              <Badge
                                variant="outline"
                                className="h-4 px-1 text-[9px] bg-accent/10 text-accent border-accent/30"
                              >
                                <Pin className="w-2.5 h-2.5" />
                              </Badge>
                              <button
                                data-help="schedule-reset-slot"
                                onClick={(e) => { e.stopPropagation(); onResetToTemplate(slot); }}
                                className="h-4 w-4 flex items-center justify-center rounded bg-muted/80 hover:bg-destructive/20 text-muted-foreground hover:text-destructive transition-colors"
                                title="Reset to template"
                              >
                                <RotateCcw className="w-2.5 h-2.5" />
                              </button>
                            </div>
                          )}
                        </CardDropZone>
                      ))}
                      {/* A special class stands in for the session's own card */}
                      {(specialByCell.get(cellId) || []).map((item) => (
                        <DraggableSpecial
                          key={`special-${item.row.id}`}
                          item={item}
                          chipDragging={chipDragging}
                          disabled={!isWeekMode || !canDragInWeek(
                            { is_cancelled: false, start_time: item.startTime, end_time: item.endTime },
                            item.dateStr, todayIso, nowTimeStr,
                          )}
                        >
                          <SpecialClassCard
                            item={item}
                            onEdit={onEditSpecial}
                            onRemove={onRemoveSpecial}
                            readOnly={isCellPast}
                            canRemove={canRemoveSpecial}
                            timing={timingOf(item.startTime, item.endTime)}
                          />
                        </DraggableSpecial>
                      ))}
                    </div>
                  </DroppableCell>
                );
              })}
            </Fragment>
            );
          })}
        </div>
      </div>

      <AddTimeSlotControl
        onAdd={() => setTimeEditor({
          mode: "add",
          initialTime: suggestNextTime(timeSlots),
        })}
      />

      <TimeSlotEditorDialog
        open={timeEditor !== null}
        mode={timeEditor?.mode || "add"}
        initialTime={timeEditor?.initialTime || suggestNextTime(timeSlots)}
        saving={savingTimeSlots}
        onOpenChange={(open) => {
          if (!open) setTimeEditor(null);
        }}
        onSave={(time) => (
          timeEditor?.mode === "edit" && timeEditor.currentTime
            ? onEditTime(timeEditor.currentTime, time)
            : onAddCustomTime(time)
        )}
      />

      {/* Drag overlay - ghost preview */}
      <DragOverlay dropAnimation={{ duration: 200, easing: "ease" }}>
        {activeChip && (
          <div
            className={cn(
              "inline-flex h-7 items-center gap-1.5 rounded-full border bg-card px-2.5 text-xs font-semibold text-foreground shadow-2xl",
              activeChip.guest ? "border-dashed border-accent/70" : "border-accent/50",
            )}
          >
            {activeChip.name}
          </div>
        )}
        {activeSpecial && (
          <div className="flex h-14 w-40 rotate-1 scale-105 shadow-2xl">
            <SpecialClassCard item={activeSpecial} onEdit={() => {}} onRemove={() => {}} readOnly />
          </div>
        )}
        {!activeSpecial && activeSlot && (
          <DraggableCard
            slot={activeSlot}
            isSelected={false}
            onSelect={() => {}}
            onEdit={() => {}}
            onDuplicate={() => {}}
            onToggle={() => {}}
            onDelete={() => {}}
            overlay
          />
        )}
      </DragOverlay>
    </>
  );
}
