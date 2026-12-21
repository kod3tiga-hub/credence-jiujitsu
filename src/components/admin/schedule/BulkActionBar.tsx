import { CheckCircle, XCircle, Trash2, X } from "lucide-react";

interface Props {
  count: number;
  onActivate: () => void;
  onDeactivate: () => void;
  onDelete: () => void;
  onClear: () => void;
}

export default function BulkActionBar({ count, onActivate, onDeactivate, onDelete, onClear }: Props) {
  if (count === 0) return null;

  return (
    <div data-help="schedule-bulk-bar" className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 bg-popover border-2 border-accent/40 rounded-xl shadow-2xl px-5 py-3 flex items-center gap-3 animate-in slide-in-from-bottom-4 fade-in">
      <span className="text-sm font-bold text-foreground">{count} selected</span>
      <div className="w-px h-6 bg-border" />
      <button
        type="button"
        onClick={onActivate}
        className="rounded-xl bg-card border border-border px-3 py-1.5 text-xs font-semibold text-foreground hover:bg-white hover:text-black hover:border-white transition-colors flex items-center gap-1.5"
      >
        <CheckCircle className="w-3.5 h-3.5" /> Activate
      </button>
      <button
        type="button"
        onClick={onDeactivate}
        className="rounded-xl bg-card border border-border px-3 py-1.5 text-xs font-semibold text-foreground hover:bg-white hover:text-black hover:border-white transition-colors flex items-center gap-1.5"
      >
        <XCircle className="w-3.5 h-3.5" /> Deactivate
      </button>
      <button
        type="button"
        onClick={onDelete}
        className="rounded-xl bg-card border border-destructive/50 px-3 py-1.5 text-xs font-semibold text-destructive hover:bg-destructive hover:text-destructive-foreground hover:border-destructive transition-colors flex items-center gap-1.5"
      >
        <Trash2 className="w-3.5 h-3.5" /> Delete
      </button>
      <button
        type="button"
        onClick={onClear}
        className="p-1.5 hover:bg-muted/30 rounded-lg transition-colors ml-1"
        aria-label="Clear selection"
      >
        <X className="w-4 h-4 text-muted-foreground" />
      </button>
    </div>
  );
}
