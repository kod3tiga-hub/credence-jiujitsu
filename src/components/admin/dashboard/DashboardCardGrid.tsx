import { useState, type DragEvent, type ReactNode } from "react";
import { ChevronDown, ChevronUp, Eye, EyeOff, GripVertical, Pencil, RotateCcw, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { KICKER_CLS } from "@/lib/typeStyles";
import {
  dashboardCardLabel,
  isChangedTodayCard,
  isTodayCard,
  isRemovableCard,
  layoutEntryWidth,
  type BuiltLayoutEntry,
  type DashboardCardWidth,
  type DashboardLayoutEntry,
  type LayoutCardId,
  type RebuiltCardId,
} from "@/lib/dashboardLayout";

/**
 * The grid is two columns below 1 100 px and four from there - the breakpoint of today's number
 * cards and two-column section. A number card is one column; a half card the full width below
 * 1 100 px and half from there; a full card the whole row.
 */
const WIDTH_CLS: Record<DashboardCardWidth, string> = {
  quarter: "col-span-1",
  half: "col-span-2",
  full: "col-span-2 min-[1100px]:col-span-4",
};

const CONTROL_CLS =
  "inline-flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:pointer-events-none disabled:opacity-30";

/** React 18 drops an unknown boolean prop; `inert=""` reaches the DOM as an attribute. */
const INERT = { inert: "" } as Record<string, string>;

/**
 * The dashboard cards in a saved order: one grid, each
 * card at its fixed width, a phone stacking the same order. In edit mode every card gets a frame
 * with drag (a computer), up/down arrows and an eye; its own buttons and links stop working so a
 * stray click cannot leave the page and lose the changes, and a hidden card stays in place,
 * faded and marked **Hidden**, so it can be shown again. A built card also gets a pencil
 * (change its choices) and a bin (remove it); today's cards can only be hidden - the six that are
 * built cards get the pencil but no bin.
 */
export default function DashboardCardGrid({
  cards,
  editing,
  renderCard,
  onToggle,
  onMove,
  onReorder,
  labelOf = (entry) => (isTodayCard(entry) ? dashboardCardLabel(entry.id) : "this card"),
  onEditBuilt,
  onRemoveBuilt,
  onRestoreToday,
  canEditBuilt = () => true,
}: {
  cards: readonly DashboardLayoutEntry[];
  editing: boolean;
  renderCard: (id: LayoutCardId, entry: DashboardLayoutEntry) => ReactNode;
  onToggle: (id: LayoutCardId) => void;
  onMove: (id: LayoutCardId, direction: "up" | "down") => void;
  onReorder: (draggedId: LayoutCardId, targetId: LayoutCardId) => void;
  /** A card's name in the controls ("Hide Activity log"); a built card is named by its measure. */
  labelOf?: (entry: DashboardLayoutEntry) => string;
  onEditBuilt?: (entry: BuiltLayoutEntry) => void;
  onRemoveBuilt?: (entry: BuiltLayoutEntry) => void;
  /** One of today's six, changed earlier, back to the standard card. */
  onRestoreToday?: (entry: BuiltLayoutEntry & { id: RebuiltCardId }) => void;
  /** The pencil only where the person may open the page of what the menu opens on. */
  canEditBuilt?: (entry: BuiltLayoutEntry) => boolean;
}) {
  const [dragged, setDragged] = useState<LayoutCardId | null>(null);
  const [over, setOver] = useState<LayoutCardId | null>(null);

  const dropProps = (id: LayoutCardId) =>
    editing
      ? {
          onDragOver: (event: DragEvent) => {
            if (!dragged) return;
            event.preventDefault();
            event.dataTransfer.dropEffect = "move";
            if (over !== id) setOver(id);
          },
          onDragLeave: () => setOver((current) => (current === id ? null : current)),
          onDrop: (event: DragEvent) => {
            event.preventDefault();
            if (dragged && dragged !== id) onReorder(dragged, id);
            setDragged(null);
            setOver(null);
          },
        }
      : {};

  return (
    <div className="grid grid-cols-2 min-[1100px]:grid-cols-4 gap-4">
      {cards.map((entry, index) => {
        const { id, hidden } = entry;
        const label = labelOf(entry);
        return (
          <div
            key={id}
            data-dashboard-card={id}
            className={cn(
              WIDTH_CLS[layoutEntryWidth(entry)],
              "relative flex flex-col",
              editing && "rounded-xl outline-dashed outline-1 outline-offset-2 outline-accent/50",
              editing && over === id && dragged !== id && "outline outline-2 outline-accent",
              dragged === id && "opacity-50",
            )}
            {...dropProps(id)}
          >
            {editing && (
              <div
                data-help="dashboard-card-controls"
                className="absolute right-2 top-2 z-10 flex items-center gap-0.5 rounded-xl border border-border bg-card/95 p-0.5 shadow-lg"
              >
                {hidden && (
                  <span className={cn(KICKER_CLS, "px-2 text-muted-foreground")}>Hidden</span>
                )}
                <button
                  type="button"
                  draggable
                  onDragStart={(event) => {
                    event.dataTransfer.effectAllowed = "move";
                    event.dataTransfer.setData("text/plain", id);
                    const frame = event.currentTarget.closest("[data-dashboard-card]");
                    if (frame) event.dataTransfer.setDragImage(frame, 24, 24);
                    setDragged(id);
                  }}
                  onDragEnd={() => {
                    setDragged(null);
                    setOver(null);
                  }}
                  aria-label={`Drag ${label}`}
                  title="Drag to move"
                  className={cn(CONTROL_CLS, "hidden cursor-grab active:cursor-grabbing lg:inline-flex")}
                >
                  <GripVertical className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => onMove(id, "up")}
                  disabled={index === 0}
                  aria-label={`Move ${label} up`}
                  title="Move up"
                  className={CONTROL_CLS}
                >
                  <ChevronUp className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => onMove(id, "down")}
                  disabled={index === cards.length - 1}
                  aria-label={`Move ${label} down`}
                  title="Move down"
                  className={CONTROL_CLS}
                >
                  <ChevronDown className="h-4 w-4" />
                </button>
                {entry.kind === "built" && onEditBuilt && canEditBuilt(entry) && (
                  <button
                    type="button"
                    onClick={() => onEditBuilt(entry)}
                    aria-label={`Change ${label}`}
                    title="Change this card"
                    className={CONTROL_CLS}
                  >
                    <Pencil className="h-4 w-4" />
                  </button>
                )}
                {isChangedTodayCard(entry) && onRestoreToday && (
                  <button
                    type="button"
                    onClick={() => onRestoreToday(entry)}
                    aria-label={`Back to the standard card (${dashboardCardLabel(entry.id)})`}
                    title="Back to the standard card"
                    className={CONTROL_CLS}
                  >
                    <RotateCcw className="h-4 w-4" />
                  </button>
                )}
                {isRemovableCard(entry) && onRemoveBuilt && (
                  <button
                    type="button"
                    onClick={() => onRemoveBuilt(entry)}
                    aria-label={`Remove ${label}`}
                    title="Remove this card"
                    className={CONTROL_CLS}
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onToggle(id)}
                  aria-label={`${hidden ? "Show" : "Hide"} ${label}`}
                  aria-pressed={hidden}
                  title={hidden ? "Show this card" : "Hide this card"}
                  className={cn(CONTROL_CLS, hidden && "text-accent")}
                >
                  {hidden ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            )}
            <div
              className={cn("flex flex-1 flex-col [&>*]:flex-1", editing && "pointer-events-none select-none", hidden && "opacity-40")}
              {...(editing ? INERT : {})}
            >
              {renderCard(id, entry)}
            </div>
          </div>
        );
      })}
    </div>
  );
}
