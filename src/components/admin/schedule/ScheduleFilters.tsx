import { useState, type ReactNode } from "react";
import { useDraggable } from "@dnd-kit/core";
import { Plus, RotateCcw, SlidersHorizontal } from "lucide-react";
import { inferClassHexColors, resolveCardColor } from "@/lib/classCardColors";
import { cn } from "@/lib/utils";
import type { GuestCoach } from "@/services/schedule/guestCoaches";
import { chipDragId, type ChipKind } from "./chipDrop";
import type { ClassOption, CoachOption } from "./scheduleTypes";

interface Props {
  classes: ClassOption[];
  coaches: CoachOption[];
  /** This Week only: guests are for one date. */
  guests: GuestCoach[];
  hasUnassignedCoach: boolean;
  hiddenClassIds: Set<string>;
  hiddenCoachIds: Set<string>;
  hiddenGuestIds: Set<string>;
  hideUnassignedCoach: boolean;
  onToggleClass: (id: string) => void;
  onToggleCoach: (id: string) => void;
  onToggleGuest: (id: string) => void;
  onToggleUnassignedCoach: () => void;
  onReset: () => void;
  /** Desktop: a chip is also a drag source. A phone only filters. */
  dragEnabled: boolean;
  /** "+ Guest": adds a name to the guest list. Omitted where it is not offered. */
  onAddGuest?: (name: string) => Promise<boolean>;
}

const chipClassName =
  "inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full border px-2.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent";
const HIDDEN_CHIP = "border-border/30 bg-transparent text-muted-foreground/50 hover:text-muted-foreground";
const COACH_CHIP = "border-accent/35 bg-accent/10 text-foreground hover:bg-accent/15";
const ROW_LABEL = "shrink-0 w-[4.5rem] text-[10px] font-bold uppercase tracking-wider text-muted-foreground";

/**
 * A filter chip that is also a drag source: a click filters, a drag (after a few
 * pixels) sets. A grey (filtered-out) chip still drags.
 */
function Chip({
  kind, id, dragEnabled, pressed, onClick, className, children, "data-help": help,
}: {
  kind: ChipKind; id: string; dragEnabled: boolean; pressed: boolean; onClick: () => void;
  className: string; children: ReactNode; "data-help": string;
}) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: chipDragId(kind, id),
    disabled: !dragEnabled,
  });
  return (
    <button
      ref={setNodeRef}
      type="button"
      data-help={help}
      {...(dragEnabled ? { ...attributes, ...listeners } : {})}
      aria-pressed={pressed}
      onClick={onClick}
      className={cn(chipClassName, className, dragEnabled && "cursor-grab touch-none active:cursor-grabbing", isDragging && "opacity-40")}
    >
      {children}
    </button>
  );
}

/** "+ Guest": type a name, Enter adds it to the list and its chip appears. */
function AddGuestChip({ onAdd }: { onAdd: (name: string) => Promise<boolean> }) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState("");
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    const trimmed = name.trim();
    if (!trimmed) {
      setEditing(false);
      return;
    }
    setSaving(true);
    const ok = await onAdd(trimmed);
    setSaving(false);
    if (ok) {
      setName("");
      setEditing(false);
    }
  };

  if (!editing) {
    return (
      <button
        type="button"
        data-help="schedule-add-guest"
        onClick={() => setEditing(true)}
        className={cn(chipClassName, "border-dashed border-border/70 text-muted-foreground hover:border-accent/60 hover:text-foreground")}
      >
        <Plus className="h-3 w-3" />
        Guest
      </button>
    );
  }
  return (
    <input
      autoFocus
      data-help="schedule-add-guest-input"
      value={name}
      disabled={saving}
      maxLength={80}
      placeholder="Guest coach name"
      aria-label="Guest coach name"
      onChange={(e) => setName(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          void submit();
        } else if (e.key === "Escape") {
          setName("");
          setEditing(false);
        }
      }}
      onBlur={() => { if (!name.trim() && !saving) setEditing(false); }}
      className="h-7 w-40 shrink-0 rounded-full border border-dashed border-accent/60 bg-background px-2.5 text-xs font-semibold text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:ring-2 focus:ring-accent"
    />
  );
}

/**
 * Classes & coaches: one bar to filter **and** to drag a class or coach
 * onto the grid. Two fixed rows, every active class and coach (not only the scheduled ones); a long
 * row wraps onto another line, never scrolls sideways.
 */
export default function ScheduleFilters({
  classes,
  coaches,
  guests,
  hasUnassignedCoach,
  hiddenClassIds,
  hiddenCoachIds,
  hiddenGuestIds,
  hideUnassignedCoach,
  onToggleClass,
  onToggleCoach,
  onToggleGuest,
  onToggleUnassignedCoach,
  onReset,
  dragEnabled,
  onAddGuest,
}: Props) {
  const hasActiveFilters =
    hiddenClassIds.size > 0 || hiddenCoachIds.size > 0 || hiddenGuestIds.size > 0 || hideUnassignedCoach;

  if (classes.length === 0 && coaches.length === 0 && guests.length === 0 && !hasUnassignedCoach && !onAddGuest) return null;

  return (
    <div data-help="schedule-filters" className="space-y-1.5 rounded-xl border border-border/50 bg-card/30 px-2 py-1.5">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
        <span className="flex shrink-0 items-center gap-1.5 text-xs font-bold text-foreground/80">
          <SlidersHorizontal className="h-3.5 w-3.5 text-accent" />
          Classes &amp; coaches
        </span>
        <span className="text-[11px] text-muted-foreground">
          {dragEnabled ? "Click to filter · drag onto the grid" : "Tap to filter"}
        </span>
      </div>

      <div data-help="schedule-filter-classes" className="flex flex-wrap items-center gap-1.5">
        <span className={ROW_LABEL}>Classes</span>
        {classes.map((classItem) => {
          const isVisible = !hiddenClassIds.has(classItem.id);
          const fallback = inferClassHexColors(classItem.class_type, classItem.name);
          const dotColor = resolveCardColor(classItem.card_dot_color, fallback.dot);
          return (
            <Chip
              key={classItem.id}
              kind="class"
              id={classItem.id}
              dragEnabled={dragEnabled}
              data-help="schedule-filter-class"
              pressed={isVisible}
              onClick={() => onToggleClass(classItem.id)}
              className={isVisible ? "border-border/80 bg-muted/60 text-foreground hover:bg-muted" : HIDDEN_CHIP}
            >
              <span
                className={cn("h-2.5 w-2.5 rounded-full", !isVisible && "opacity-30")}
                style={{ backgroundColor: dotColor }}
              />
              {classItem.name}
            </Chip>
          );
        })}
        {hasActiveFilters && (
          <button
            type="button"
            data-help="schedule-filter-reset"
            onClick={onReset}
            className="ml-auto inline-flex h-7 shrink-0 items-center gap-1 rounded-md px-2 text-xs font-semibold text-accent hover:bg-accent/10"
          >
            <RotateCcw className="h-3 w-3" />
            Show all
          </button>
        )}
      </div>

      <div data-help="schedule-filter-coaches" className="flex flex-wrap items-center gap-1.5">
        <span className={ROW_LABEL}>Coaches</span>
        {coaches.map((coach) => {
          const isVisible = !hiddenCoachIds.has(coach.id);
          return (
            <Chip
              key={coach.id}
              kind="coach"
              id={coach.id}
              dragEnabled={dragEnabled}
              data-help="schedule-filter-coach"
              pressed={isVisible}
              onClick={() => onToggleCoach(coach.id)}
              className={isVisible ? COACH_CHIP : HIDDEN_CHIP}
            >
              {coach.full_name}
            </Chip>
          );
        })}
        {/* Filters only: removing a coach stays in Edit. */}
        {hasUnassignedCoach && (
          <button
            type="button"
            aria-pressed={!hideUnassignedCoach}
            onClick={onToggleUnassignedCoach}
            className={cn(chipClassName, !hideUnassignedCoach ? COACH_CHIP : HIDDEN_CHIP)}
          >
            Unassigned
          </button>
        )}
        {/* Dashed and labelled: dropping one announces a takeover. */}
        {guests.map((guest) => {
          const isVisible = !hiddenGuestIds.has(guest.id);
          return (
            <Chip
              key={guest.id}
              kind="guest"
              id={guest.id}
              dragEnabled={dragEnabled}
              data-help="schedule-filter-guest"
              pressed={isVisible}
              onClick={() => onToggleGuest(guest.id)}
              className={cn("border-dashed", isVisible ? "border-accent/60 bg-transparent text-foreground hover:bg-accent/10" : HIDDEN_CHIP)}
            >
              {guest.name}
              <span className="rounded-sm bg-muted/70 px-1 text-[9px] font-bold uppercase tracking-wider text-muted-foreground">
                Guest
              </span>
            </Chip>
          );
        })}
        {onAddGuest && <AddGuestChip onAdd={onAddGuest} />}
      </div>
    </div>
  );
}
