import { useDroppable } from "@dnd-kit/core";
import { Plus } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * What a drop here would do, shown while a card is over the cell: `replace` = the
 * template's REPLACE question; `refused` = This Week refuses it (a live session at that
 * time, or a time already behind us).
 */
export type DropState = "ok" | "replace" | "refused";

interface Props {
  cellId: string;
  isToday: boolean;
  isDragActive: boolean;
  dropState?: DropState;
  isPast?: boolean;
  children: React.ReactNode;
  hasSlots: boolean;
  onAddClick: () => void;
}

export default function DroppableCell({ cellId, isToday, isDragActive, dropState, isPast, children, hasSlots, onAddClick }: Props) {
  const state = dropState ?? (hasSlots ? "replace" : "ok");
  const { isOver, setNodeRef } = useDroppable({ id: cellId });

  return (
    <div
      ref={setNodeRef}
      className={cn(
        "min-h-0 min-w-0 overflow-visible border-b border-r border-border/50 p-0.5 transition-colors relative group/cell",
        isToday ? "bg-accent/10" : "bg-background/70",
        // A past cell's cards carry their own In progress / Ended / Cancelled look, so only an
        // empty one is faded - fading the whole cell would make a started class look cancelled.
        isPast && !hasSlots && "opacity-40",
        isDragActive && isOver && state === "ok" && "bg-green-500/10 border-green-500/50 shadow-inner",
        isDragActive && isOver && state === "replace" && "bg-orange-500/10 border-orange-500/50 shadow-inner",
        isDragActive && isOver && state === "refused" && "bg-destructive/10 border-destructive/50 shadow-inner cursor-not-allowed",
        isDragActive && !isOver && "border-dashed border-border/40",
      )}
    >
      {children}
      {!hasSlots && !isDragActive && !isPast && (
        <button
          data-help="schedule-cell-add"
          onClick={onAddClick}
          className="absolute inset-0 flex items-center justify-center opacity-0 group-hover/cell:opacity-100 transition-opacity"
        >
          <Plus className="w-5 h-5 text-muted-foreground/40 hover:text-accent transition-colors" />
        </button>
      )}
    </div>
  );
}
