import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";

interface Props {
  onAdd: () => void;
}

/** Opens the shared time-slot editor; the suggested time is computed by the grid. */
export default function AddTimeSlotControl({ onAdd }: Props) {
  return (
    <Button size="sm" variant="ghost" data-help="schedule-add-time" onClick={onAdd}>
      <Plus className="w-4 h-4 mr-1" /> Add Time Slot
    </Button>
  );
}
