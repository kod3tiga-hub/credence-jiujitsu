import { cn } from "@/lib/utils";
import { CalendarDays, LayoutGrid } from "lucide-react";

type ViewMode = "daily" | "weekly";

interface ViewToggleProps {
  view: ViewMode;
  onChange: (view: ViewMode) => void;
}

export default function ViewToggle({ view, onChange }: ViewToggleProps) {
  return (
    <div className="inline-flex bg-secondary rounded-xl border border-border p-1 gap-0.5">
      <button
        onClick={() => onChange("daily")}
        className={cn(
          "flex items-center gap-1.5 px-4 py-2 text-sm font-medium rounded-lg transition-all duration-200",
          view === "daily"
            ? "bg-foreground text-background"
            : "text-muted-foreground hover:text-foreground"
        )}
      >
        <CalendarDays className="w-4 h-4" />
        Daily
      </button>
      <button
        onClick={() => onChange("weekly")}
        className={cn(
          "flex items-center gap-1.5 px-4 py-2 text-sm font-medium rounded-lg transition-all duration-200",
          view === "weekly"
            ? "bg-foreground text-background"
            : "text-muted-foreground hover:text-foreground"
        )}
      >
        <LayoutGrid className="w-4 h-4" />
        Weekly
      </button>
    </div>
  );
}
