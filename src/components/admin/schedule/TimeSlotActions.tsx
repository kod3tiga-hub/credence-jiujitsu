import { useState } from "react";
import { MoreHorizontal, Pencil, Plus, Trash2 } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

interface Props {
  time: string;
  isManagedTime: boolean;
  isWeekMode: boolean;
  onInsert: () => void;
  onEdit: () => void;
  onDelete: () => void;
}

export default function TimeSlotActions({
  time,
  isManagedTime,
  isWeekMode,
  onInsert,
  onEdit,
  onDelete,
}: Props) {
  const [open, setOpen] = useState(false);

  const run = (action: () => void) => {
    setOpen(false);
    action();
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          data-help="schedule-time-actions"
          className={cn(
            "flex h-6 w-8 items-center justify-center rounded-md border border-transparent",
            "text-muted-foreground/70 transition-colors hover:border-border hover:bg-background hover:text-foreground",
            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
            open && "border-border bg-background text-foreground",
          )}
          aria-label={`Manage ${time} time slot`}
          title={`Manage ${time} time slot`}
        >
          <MoreHorizontal className="h-4 w-4" />
        </button>
      </PopoverTrigger>
      <PopoverContent side="right" align="start" sideOffset={8} className="w-56 p-1.5">
        <div className="px-2 py-1.5">
          <p className="font-sans text-xs font-bold tabular-nums text-foreground">{time}</p>
          <p className="text-[10px] text-muted-foreground">Manage this schedule row</p>
        </div>
        <div className="my-1 h-px bg-border/60" />
        <button
          type="button"
          data-help="schedule-time-insert"
          onClick={() => run(onInsert)}
          className="flex w-full items-center gap-2.5 rounded-md px-2 py-2 text-left text-xs hover:bg-accent/10"
        >
          <Plus className="h-4 w-4 text-accent" />
          <span>
            <span className="block font-semibold text-foreground">Insert after</span>
            <span className="block text-[10px] text-muted-foreground">Add a row between times</span>
          </span>
        </button>
        <button
          type="button"
          disabled={isWeekMode}
          data-help="schedule-time-edit"
          onClick={() => run(onEdit)}
          className="flex w-full items-center gap-2.5 rounded-md px-2 py-2 text-left text-xs hover:bg-accent/10 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Pencil className="h-4 w-4 text-muted-foreground" />
          <span>
            <span className="block font-semibold text-foreground">Edit time</span>
            <span className="block text-[10px] text-muted-foreground">
              {isManagedTime ? "Rename this row" : "Move all classes in this row"}
            </span>
          </span>
        </button>
        <button
          type="button"
          disabled={isWeekMode}
          data-help="schedule-time-delete"
          onClick={() => run(onDelete)}
          className="flex w-full items-center gap-2.5 rounded-md px-2 py-2 text-left text-xs hover:bg-destructive/10 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Trash2 className="h-4 w-4 text-destructive" />
          <span>
            <span className="block font-semibold text-destructive">Delete time slot</span>
            <span className="block text-[10px] text-muted-foreground">
              {isManagedTime ? "Remove this row" : "Deletes classes after confirmation"}
            </span>
          </span>
        </button>
        {isWeekMode && (
          <p className="px-2 py-1.5 text-[10px] text-muted-foreground">
            Switch to Every Week to edit or delete rows.
          </p>
        )}
      </PopoverContent>
    </Popover>
  );
}
