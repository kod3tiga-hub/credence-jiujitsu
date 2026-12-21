import { Save, RotateCcw, Loader2, AlertTriangle } from "lucide-react";
interface Props {
  summaries: string[];
  moveCount: number;
  saving: boolean;
  onSave: () => void;
  onDiscard: () => void;
}

/** Sticky "unsaved drag moves" bar with a summary of pending changes + Save / Discard. */
export default function PendingMovesBar({ summaries, moveCount, saving, onSave, onDiscard }: Props) {
  if (moveCount === 0) return null;
  return (
    <div
      data-unsaved-schedule="true"
      data-help="schedule-pending-bar"
      className="rounded-lg border border-amber-500/40 bg-amber-500/5 px-4 py-3 space-y-2"
    >
      <div className="flex items-center gap-2 flex-wrap">
        <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
        <span className="text-sm font-semibold text-amber-600">
          {moveCount} unsaved move{moveCount === 1 ? "" : "s"}
        </span>
        <span className="text-xs text-muted-foreground">Drag changes are not saved until you click Save.</span>
        <div className="ml-auto flex items-center gap-2">
          <button
            type="button"
            data-help="schedule-pending-discard"
            onClick={onDiscard}
            disabled={saving}
            className="rounded-xl bg-card border border-border px-3 py-1.5 text-xs font-semibold text-foreground hover:bg-white hover:text-black hover:border-white transition-colors disabled:opacity-50 disabled:pointer-events-none flex items-center gap-1.5"
          >
            <RotateCcw className="w-3.5 h-3.5" /> Discard
          </button>
          <button
            type="button"
            data-help="schedule-pending-save"
            onClick={onSave}
            disabled={saving}
            className="rounded-xl bg-accent px-4 py-1.5 text-xs font-semibold text-background hover:bg-accent/90 transition-colors disabled:opacity-50 disabled:pointer-events-none flex items-center gap-1.5"
          >
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
            Save
          </button>
        </div>
      </div>
      <ul className="text-xs text-muted-foreground space-y-0.5 pl-6">
        {summaries.map((summary, index) => (
          <li key={`${summary}-${index}`}>- {summary}</li>
        ))}
      </ul>
    </div>
  );
}
