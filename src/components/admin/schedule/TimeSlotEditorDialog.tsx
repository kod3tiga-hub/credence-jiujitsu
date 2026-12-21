import { useEffect, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import ThemedTimePicker from "@/components/ui/themed-time-picker";

interface Props {
  open: boolean;
  mode: "add" | "edit";
  initialTime: string;
  saving: boolean;
  onOpenChange: (open: boolean) => void;
  onSave: (time: string) => Promise<boolean>;
}

export default function TimeSlotEditorDialog({
  open,
  mode,
  initialTime,
  saving,
  onOpenChange,
  onSave,
}: Props) {
  const [time, setTime] = useState(initialTime);

  useEffect(() => {
    if (open) setTime(initialTime);
  }, [initialTime, open]);

  const handleSave = async () => {
    if (!time) return;
    if (await onSave(time)) onOpenChange(false);
  };

  const verb = mode === "edit" ? "EDIT" : "INSERT";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-sm w-full flex flex-col rounded-3xl sm:rounded-3xl p-0 gap-0 max-h-[90vh] overflow-hidden">
        <DialogHeader className="px-6 pt-6 pb-4 shrink-0">
          <DialogTitle className="text-2xl font-black tracking-wider">
            <span className="text-muted-foreground/50">{verb}</span>{" "}
            <span className="text-foreground">TIME SLOT</span>
          </DialogTitle>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-4">
          <p className="text-xs text-muted-foreground">Rows are ordered automatically by time.</p>
          <ThemedTimePicker
            data-help="schedule-time-input"
            value={time}
            onChange={setTime}
            aria-label="Time"
            className="h-11"
            inputClassName="font-sans text-base"
            autoFocus
          />
        </div>

        <DialogFooter className="px-6 py-4 border-t border-border/60 shrink-0 flex flex-row items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            className="rounded-xl bg-card border border-border px-4 py-2 text-sm font-semibold text-foreground hover:border-accent/50 transition-colors"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!time || saving}
            data-help="schedule-time-save"
            onClick={handleSave}
            className="rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-background hover:bg-accent/90 transition-colors disabled:opacity-50 disabled:pointer-events-none"
          >
            {saving ? "Saving..." : mode === "edit" ? "Save" : "Insert"}
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
