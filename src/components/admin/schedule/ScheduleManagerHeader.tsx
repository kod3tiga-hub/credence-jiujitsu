import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { Calendar, Pin, Redo2, Undo2 } from "lucide-react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { SEGMENTED_GROUP_CLS, SEGMENTED_ITEM_CLS } from "@/lib/formStyles";
import ExportButton from "@/components/shared/ExportButton";
import { REPORT_FILE_FORMATS, type ReportFileFormat } from "@/lib/reportExport";
import type { ScheduleMode } from "./scheduleTypes";
import { undoShortcutLabels } from "./scheduleUndoKeys";

/** Undo / Redo: Every Week steps through the unsaved list, This Week through saved changes. */
export interface ScheduleUndoControls {
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
}

interface Props {
  isMobile: boolean;
  isWeekMode: boolean;
  mode: ScheduleMode;
  onModeChange: (mode: ScheduleMode) => void;
  onAdd: () => void;
  /** Downloads the schedule currently on screen (mode, week and filters). */
  onExport: (format: ReportFileFormat) => void | Promise<void>;
  /** Unset on the phone view, which has no dragging to undo. */
  undo?: ScheduleUndoControls;
}

/** An icon utility like Download, with its shortcut shown on hover. */
function UndoButton({ label, shortcut, disabled, onClick, children }: {
  label: string;
  shortcut: string;
  disabled: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <Tooltip delayDuration={0}>
      <TooltipTrigger asChild>
        {/* The span keeps the hint on a disabled button, which gets no pointer events. */}
        <span className="inline-flex">
          <button
            type="button"
            aria-label={`${label} (${shortcut})`}
            aria-keyshortcuts={shortcut.replace("⌘", "Meta+").replace("⇧", "Shift+")}
            disabled={disabled}
            onClick={onClick}
            className="rounded-xl bg-card border border-border p-2 hover:border-accent/50 transition-colors disabled:opacity-50 disabled:pointer-events-none"
          >
            {children}
          </button>
        </span>
      </TooltipTrigger>
      <TooltipContent side="bottom">{label} · {shortcut}</TooltipContent>
    </Tooltip>
  );
}

export default function ScheduleManagerHeader({ isMobile, isWeekMode, mode, onModeChange, onAdd, onExport, undo }: Props) {
  const shortcuts = undoShortcutLabels();
  return (
    <AdminPageHeader
      title="SCHEDULE MANAGER"
      subtitle={
        isMobile
          ? "Tap actions to manage"
          : isWeekMode
          ? "Changes here are for one date only · Drag a class to move it, or a chip to set a class or coach"
          : "Changes here repeat every week · Drag to move, then Save · Shift+click to multi-select"
      }
      actions={
        <>
          <div data-help="schedule-modes" className={cn(SEGMENTED_GROUP_CLS, "w-full sm:w-auto")}>
            {/* This Week first: the page opens there. The words match Bookings. */}
            <button
              type="button"
              data-help="schedule-mode-week"
              onClick={() => onModeChange("week")}
              className={cn(
                SEGMENTED_ITEM_CLS,
                "flex-1 sm:flex-none",
                mode === "week"
                  ? "bg-accent text-background"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              <Pin className="w-4 h-4" />This Week
            </button>
            <button
              type="button"
              data-help="schedule-mode-template"
              onClick={() => onModeChange("template")}
              className={cn(
                SEGMENTED_ITEM_CLS,
                "flex-1 sm:flex-none",
                mode === "template"
                  ? "bg-accent text-background"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              <Calendar className="w-4 h-4" />Every Week
            </button>
          </div>
          {undo && (
            <>
              <span data-help="schedule-undo" className="inline-flex">
                <UndoButton label="Undo" shortcut={shortcuts.undo} disabled={!undo.canUndo} onClick={undo.onUndo}>
                  <Undo2 className="w-4 h-4 text-foreground" />
                </UndoButton>
              </span>
              <span data-help="schedule-redo" className="inline-flex">
                <UndoButton label="Redo" shortcut={shortcuts.redo} disabled={!undo.canRedo} onClick={undo.onRedo}>
                  <Redo2 className="w-4 h-4 text-foreground" />
                </UndoButton>
              </span>
            </>
          )}
          <span data-help="schedule-download" className="inline-flex">
            <ExportButton formats={REPORT_FILE_FORMATS} onExport={onExport} ariaLabel="Download schedule" />
          </span>
          <button
            type="button"
            data-help="schedule-add"
            className="rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-background hover:bg-accent/90 transition-colors flex items-center gap-2 whitespace-nowrap"
            onClick={onAdd}
          >
            <span className="text-xl leading-none">+</span>{isWeekMode ? "Add Override" : "Add Schedule"}
          </button>
        </>
      }
    />
  );
}
