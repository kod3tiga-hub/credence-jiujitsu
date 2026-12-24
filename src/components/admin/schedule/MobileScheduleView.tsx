import {
  Accordion, AccordionContent, AccordionItem, AccordionTrigger,
} from "@/components/ui/accordion";
import { ScheduleSlot, DAYS_CONFIG, formatTime, isCancelledOnDate, resolveScheduleClassType } from "./schedule-utils";
import {
  contrastTextColor,
  resolveCardColor,
  inferClassHexColors,
  tintColor,
} from "@/lib/classCardColors";
import TrainingFormatBadge from "@/components/schedule/TrainingFormatBadge";
import SpecialClassCard from "./SpecialClassCard";
import { Edit, Copy, Trash2, Eye, EyeOff, RotateCcw } from "lucide-react";
import { cn } from "@/lib/utils";
import { actsOnOneDate, cancelledSlotBadge, deleteSlotLabel, resetsDate, toggleSlotLabel } from "./scheduleDeleteCopy";
import type { SpecialCellItem } from "@/lib/specialClasses";
import { SessionStatusChip } from "@/components/admin/SessionStatusChip";
import { SESSION_TIMING_LABEL, sessionTiming } from "@/lib/sessionTiming";

interface Props {
  slots: ScheduleSlot[];
  /** Special classes of the viewed week - one card per day, in time order. */
  specials?: SpecialCellItem[];
  onEdit: (slot: ScheduleSlot) => void;
  onDuplicate: (slot: ScheduleSlot) => void;
  onToggle: (slot: ScheduleSlot) => void;
  onDelete: (id: string) => void;
  onEditSpecial?: (item: SpecialCellItem) => void;
  onRemoveSpecial?: (item: SpecialCellItem) => void;
  /** DELETE is admin-only, so a sub-admin sees no Remove on a special class. */
  canRemoveSpecial?: boolean;
  /** This Week: the eye cancels one date and the bin on a changed card resets that date. */
  isWeekMode?: boolean;
  /** This Week: the viewed week's dates and the clock, for the In progress / Ended chip. */
  weekDates?: { dow: number; dateStr: string }[];
  todayIso?: string;
  nowTimeStr?: string;
}

export default function MobileScheduleView({
  slots, specials = [], onEdit, onDuplicate, onToggle, onDelete, onEditSpecial, onRemoveSpecial,
  canRemoveSpecial = true, isWeekMode = false, weekDates = [], todayIso = "", nowTimeStr = "",
}: Props) {
  const timingOf = (dow: number, start: string, end: string) => {
    const dateStr = weekDates.find((wd) => wd.dow === dow)?.dateStr;
    return isWeekMode && dateStr && todayIso
      ? sessionTiming(dateStr, formatTime(start), formatTime(end), todayIso, nowTimeStr)
      : undefined;
  };
  return (
    <Accordion data-help="schedule-mobile-days" type="multiple" defaultValue={DAYS_CONFIG.map(d => String(d.dow))} className="space-y-2">
      {DAYS_CONFIG.map(({ dow, full }) => {
        const daySlots = slots
          .filter(s => s.day_of_week === dow)
          .sort((a, b) => a.start_time.localeCompare(b.start_time));
        const daySpecials = specials
          .filter(item => item.dow === dow)
          .sort((a, b) => a.startTime.localeCompare(b.startTime));

        return (
          <AccordionItem key={dow} value={String(dow)} className="border border-border/30 rounded-lg overflow-hidden">
            <AccordionTrigger className="px-4 py-3 hover:no-underline">
              <div className="flex items-center gap-3">
                <span className="font-black tracking-wider text-accent text-sm">{full.toUpperCase()}</span>
                <span className="text-xs text-muted-foreground bg-muted/50 px-2 py-0.5 rounded-full">
                  {daySlots.length + daySpecials.length}
                </span>
              </div>
            </AccordionTrigger>
            <AccordionContent className="px-4 pb-3 space-y-2">
              {daySpecials.map(item => (
                <SpecialClassCard
                  key={`special-${item.row.id}`}
                  item={item}
                  onEdit={() => onEditSpecial?.(item)}
                  onRemove={() => onRemoveSpecial?.(item)}
                  readOnly={item.isPast || (timingOf(item.dow, item.startTime, item.endTime) ?? "upcoming") !== "upcoming" || !onEditSpecial}
                  canRemove={canRemoveSpecial && !!onRemoveSpecial}
                  variant="row"
                  timing={timingOf(item.dow, item.startTime, item.endTime)}
                />
              ))}
              {daySlots.length === 0 && daySpecials.length === 0 ? (
                <p className="text-sm text-muted-foreground italic">No classes scheduled</p>
              ) : (
                daySlots.map(slot => {
                  const resolvedType = resolveScheduleClassType({ class_type: slot.class_type, training_format: slot.training_format });
                  const fallback = inferClassHexColors(resolvedType, slot.class_name);
                  const dotColor = resolveCardColor(slot.card_dot_color, fallback.dot);
                  const borderColor = resolveCardColor(slot.card_border_color, fallback.border);
                  const isGi = slot.training_format === "gi";
                  const cardTextColor = isGi ? contrastTextColor(borderColor) : undefined;
                  const timing = timingOf(slot.day_of_week, slot.start_time, slot.end_time);
                  // Read-only from the session's start, as on the desktop grid.
                  const started = !!timing && timing !== "upcoming";
                  return (
                    <div
                      key={slot.id}
                      data-help="schedule-mobile-card"
                      style={{
                        borderColor,
                        backgroundColor: isGi ? borderColor : tintColor(borderColor),
                        color: cardTextColor,
                      }}
                      className={cn(
                        "rounded-md border p-3",
                        slot.is_cancelled && "opacity-40",
                        !slot.is_cancelled && timing === "ended" && "opacity-60",
                      )}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <div
                              className="w-2 h-2 rounded-full shrink-0"
                              style={{ backgroundColor: isGi ? cardTextColor : dotColor }}
                            />
                            <span className="font-bold text-sm truncate">{slot.class_name}</span>
                            <TrainingFormatBadge format={slot.training_format ?? null} />
                            {slot.specific_date && !slot.is_cancelled && (
                              <span className="text-[10px] font-bold uppercase shrink-0 opacity-70">One-time</span>
                            )}
                            {slot.is_cancelled ? (
                              <SessionStatusChip tone="cancelled" label={cancelledSlotBadge(isCancelledOnDate(slot))} />
                            ) : started ? (
                              <SessionStatusChip tone={timing === "in_progress" ? "live" : "ended"} label={SESSION_TIMING_LABEL[timing]} />
                            ) : null}
                          </div>
                          <p
                            className="text-xs mt-1"
                            style={{ color: isGi ? `${cardTextColor}c7` : undefined }}
                          >
                            {slot.coach_names?.join(", ") || slot.coach_name} • {formatTime(slot.start_time)} – {formatTime(slot.end_time)}
                          </p>
                        </div>
                        {/* A started class is read-only, as on the desktop grid. */}
                        {!started && (
                          <div className="flex gap-0.5 shrink-0">
                            {/* Cancelled for this date only: the one thing left to do is restore it. */}
                            {!(isWeekMode && isCancelledOnDate(slot)) && (
                              <>
                                <button data-help="schedule-mobile-edit" onClick={() => onEdit(slot)} className="p-1.5 hover:bg-background/50 rounded">
                                  <Edit className="w-3.5 h-3.5" />
                                </button>
                                <button onClick={() => onDuplicate(slot)} className="p-1.5 hover:bg-background/50 rounded">
                                  <Copy className="w-3.5 h-3.5" />
                                </button>
                              </>
                            )}
                            <button data-help="schedule-mobile-toggle" onClick={() => onToggle(slot)} className="p-1.5 hover:bg-background/50 rounded"
                              title={toggleSlotLabel(!!slot.is_cancelled, actsOnOneDate(slot, isWeekMode))}>
                              {slot.is_cancelled ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                            </button>
                            {!(isWeekMode && isCancelledOnDate(slot)) && (
                              <button data-help="schedule-mobile-delete" onClick={() => onDelete(slot.id)} className="p-1.5 hover:bg-destructive/20 rounded text-destructive"
                                title={deleteSlotLabel(resetsDate(slot, isWeekMode))}>
                                {resetsDate(slot, isWeekMode) ? <RotateCcw className="w-3.5 h-3.5" /> : <Trash2 className="w-3.5 h-3.5" />}
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </AccordionContent>
          </AccordionItem>
        );
      })}
    </Accordion>
  );
}
