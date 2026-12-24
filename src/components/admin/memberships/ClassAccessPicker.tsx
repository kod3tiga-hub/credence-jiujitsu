import { Check } from "lucide-react";
import { cn } from "@/lib/utils";

interface ClassChoice {
  id: string;
  name: string;
}

/**
 * The class-access grid of the Visit package form: one button per active class, ticked = the pass may book
 * it. It looks like the Class Access dialog's grid, but a Visit Pass keeps its own list.
 */
export function ClassAccessPicker({
  classes,
  selected,
  onToggle,
}: {
  classes: ReadonlyArray<ClassChoice>;
  selected: ReadonlyArray<string>;
  onToggle: (classId: string) => void;
}) {
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      {classes.map((item) => {
        const checked = selected.includes(item.id);
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => onToggle(item.id)}
            className={cn(
              "flex min-h-10 items-center gap-2 rounded-lg border px-3 text-left text-sm transition-colors",
              checked
                ? "border-accent bg-accent/5 text-foreground"
                : "border-border text-muted-foreground hover:border-accent/50",
            )}
          >
            <span
              className={cn(
                "flex h-4 w-4 shrink-0 items-center justify-center rounded border",
                checked ? "border-accent bg-accent text-background" : "border-border",
              )}
            >
              {checked && <Check className="h-3 w-3" />}
            </span>
            <span className="truncate">{item.name}</span>
          </button>
        );
      })}
    </div>
  );
}
