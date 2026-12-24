import { useState } from "react";
import { FRAME_CLS } from "@/lib/imageSpecs";
import { ArrowLeft, ArrowRight, GripVertical, Minus, Plus, RotateCcw, Rows3 } from "lucide-react";
import { cn } from "@/lib/utils";
import { FORM_LABEL_CLS } from "@/lib/formStyles";
import {
  chunkByRowLayout,
  evenRowLayout,
  formatRowLayout,
  maxRowCards,
  maxRowsFor,
  minRowsFor,
  moveInArray,
  rowGridTracks,
  rowLeadTracks,
  resolveRowLayout,
  shiftRowCard,
  type CardRowLayout,
} from "@/lib/cardRowLayout";

export type ArrangeItem = {
  id: string;
  label: string;
  image?: string | null;
  meta?: string | null;
};

type CardArrangeGridProps = {
  label?: string;
  items: ArrangeItem[];
  /** Stored shape; it is rebalanced to `items.length` before anything renders. */
  layout: CardRowLayout | null;
  fallbackCols: number;
  onReorder: (ids: string[]) => void;
  onLayoutChange: (layout: CardRowLayout | null) => void;
  emptyHint?: string;
};

/**
 * Visual arranger for a homepage card section: drag the cards to reorder them
 * and set how many cards sit on each row. The row counts always add up to the
 * number of cards that actually exist - moving a card to another row takes one
 * from its neighbour rather than inventing an empty slot.
 *
 * Dragging here and dragging in the live preview drive the same state.
 */
export default function CardArrangeGrid({
  label = "Card Layout",
  items,
  layout,
  fallbackCols,
  onReorder,
  onLayoutChange,
  emptyHint = "Pick items in Homepage Selection below to arrange them here.",
}: CardArrangeGridProps) {
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);

  const ids = items.map((item) => item.id);
  const total = items.length;
  const effectiveLayout = resolveRowLayout(layout, total);
  const rows = chunkByRowLayout(items, effectiveLayout, fallbackCols);
  const rowCount = effectiveLayout ? effectiveLayout.length : rows.length;
  // Mirrors the public grid: uniform card width, short rows centred.
  const widestRow = maxRowCards(rows);
  const trackCount = rowGridTracks(widestRow);
  const minRows = minRowsFor(total);
  const maxRows = maxRowsFor(total);

  const commitMove = (fromId: string, toIndex: number) => {
    const fromIndex = ids.indexOf(fromId);
    if (fromIndex < 0) return;
    const next = moveInArray(ids, fromIndex, toIndex);
    if (next !== ids) onReorder(next);
  };

  const nudge = (index: number, delta: number) => {
    const target = index + delta;
    if (target < 0 || target >= ids.length) return;
    onReorder(moveInArray(ids, index, target));
  };

  const setRowCount = (next: number) => {
    const clamped = Math.max(minRows, Math.min(maxRows, next));
    onLayoutChange(evenRowLayout(total, clamped));
  };

  const shiftRow = (rowIndex: number, delta: 1 | -1) => {
    const base = effectiveLayout ?? rows.map((row) => row.cols);
    const next = shiftRowCard(base, rowIndex, delta);
    if (next) onLayoutChange(next);
  };

  const canShift = (rowIndex: number, delta: 1 | -1) => {
    const base = effectiveLayout ?? rows.map((row) => row.cols);
    return shiftRowCard(base, rowIndex, delta) !== null;
  };

  let slotCursor = 0;

  return (
    <div data-help="homepage-arrange" className="space-y-3 rounded-xl border border-border bg-card/40 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className={FORM_LABEL_CLS}>{label}</p>
          <p className="text-[11px] text-muted-foreground/70">
            Drag a card here or straight in the preview to reorder. Row counts always add up to the
            cards you have.
          </p>
        </div>
        <span className="font-mono text-[11px] text-muted-foreground/60">
          {total} card{total === 1 ? "" : "s"} · {formatRowLayout(effectiveLayout)}
        </span>
      </div>

      {total > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <div data-help="homepage-arrange-rows" className="inline-flex items-center gap-1 rounded-xl bg-card border border-border px-2 py-1">
            <Rows3 className="w-3.5 h-3.5 text-muted-foreground/70" />
            <span className="text-[11px] font-semibold text-muted-foreground">Rows</span>
            <button
              type="button"
              onClick={() => setRowCount(rowCount - 1)}
              disabled={rowCount <= minRows}
              className="ml-1 rounded-lg border border-border p-1 hover:border-accent/50 transition-colors disabled:opacity-40 disabled:pointer-events-none"
              aria-label="Fewer rows"
            >
              <Minus className="w-3 h-3" />
            </button>
            <span className="w-4 text-center font-mono text-[11px] font-bold text-foreground">{rowCount}</span>
            <button
              type="button"
              onClick={() => setRowCount(rowCount + 1)}
              disabled={rowCount >= maxRows}
              className="rounded-lg border border-border p-1 hover:border-accent/50 transition-colors disabled:opacity-40 disabled:pointer-events-none"
              aria-label="More rows"
            >
              <Plus className="w-3 h-3" />
            </button>
          </div>

          {layout ? (
            <button
              type="button"
              onClick={() => onLayoutChange(null)}
              className="inline-flex items-center gap-1 rounded-full border border-border bg-card px-2.5 py-1 text-[11px] font-semibold text-muted-foreground hover:border-accent/50 hover:text-foreground transition-colors"
            >
              <RotateCcw className="w-3 h-3" />Auto ({fallbackCols} per row)
            </button>
          ) : (
            <span className="text-[11px] text-muted-foreground/60">
              Auto — {fallbackCols} per row. Change Rows to set a custom split.
            </span>
          )}
        </div>
      )}

      {total === 0 ? (
        <p className="rounded-lg border border-dashed border-border/70 bg-muted/20 px-3 py-6 text-center text-xs text-muted-foreground">
          {emptyHint}
        </p>
      ) : (
        <div className="space-y-3">
          {rows.map((row, rowIndex) => {
            const rowStart = slotCursor;
            slotCursor += row.items.length;

            return (
              <div key={`row-${rowIndex}`} className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-muted-foreground/60">
                    Row {rowIndex + 1} · {row.cols} card{row.cols === 1 ? "" : "s"}
                  </span>
                  {rows.length > 1 && (
                    <div data-help="homepage-arrange-row-count" className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => shiftRow(rowIndex, -1)}
                        disabled={!canShift(rowIndex, -1)}
                        className="rounded-lg bg-card border border-border p-1 hover:border-accent/50 transition-colors disabled:opacity-40 disabled:pointer-events-none"
                        aria-label={`Move a card off row ${rowIndex + 1}`}
                        title="Push one card to the next row"
                      >
                        <Minus className="w-3 h-3" />
                      </button>
                      <span className="w-4 text-center font-mono text-[11px] font-bold text-foreground">{row.cols}</span>
                      <button
                        type="button"
                        onClick={() => shiftRow(rowIndex, 1)}
                        disabled={!canShift(rowIndex, 1)}
                        className="rounded-lg bg-card border border-border p-1 hover:border-accent/50 transition-colors disabled:opacity-40 disabled:pointer-events-none"
                        aria-label={`Pull a card onto row ${rowIndex + 1}`}
                        title="Pull one card from the next row"
                      >
                        <Plus className="w-3 h-3" />
                      </button>
                    </div>
                  )}
                </div>

                <div
                  className="grid gap-2"
                  style={{ gridTemplateColumns: `repeat(${trackCount}, minmax(0, 1fr))` }}
                >
                  {rowLeadTracks(row.items.length, widestRow) > 0 && (
                    <div
                      aria-hidden="true"
                      style={{ gridColumn: `span ${rowLeadTracks(row.items.length, widestRow)}` }}
                    />
                  )}
                  {row.items.map((item, indexInRow) => {
                    const index = rowStart + indexInRow;
                    const isDragging = draggingId === item.id;
                    const isOver = dragOverId === item.id && draggingId !== null && draggingId !== item.id;

                    return (
                      <div
                        key={item.id}
                        data-help="homepage-arrange-card"
                        draggable
                        onDragStart={() => setDraggingId(item.id)}
                        onDragEnter={(e) => {
                          e.preventDefault();
                          setDragOverId(item.id);
                        }}
                        onDragOver={(e) => e.preventDefault()}
                        onDrop={(e) => {
                          e.preventDefault();
                          if (draggingId) commitMove(draggingId, index);
                          setDraggingId(null);
                          setDragOverId(null);
                        }}
                        onDragEnd={() => {
                          setDraggingId(null);
                          setDragOverId(null);
                        }}
                        style={{ gridColumn: "span 2 / span 2" }}
                        className={cn(
                          "group relative overflow-hidden rounded-lg border bg-black cursor-grab active:cursor-grabbing transition-colors",
                          FRAME_CLS.classCard,
                          isOver ? "border-accent border-dashed" : "border-border",
                          isDragging && "opacity-40",
                        )}
                        title={`${item.label} — drag to reorder`}
                      >
                        {item.image ? (
                          <img
                            src={item.image}
                            alt=""
                            className="absolute inset-0 h-full w-full object-cover opacity-80"
                            loading="lazy"
                          />
                        ) : (
                          <div className="absolute inset-0 flex items-center justify-center bg-muted/40">
                            <span className="text-2xl font-black text-accent/30 select-none">
                              {item.label.slice(0, 2).toUpperCase()}
                            </span>
                          </div>
                        )}
                        <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/25 to-black/10" />

                        <span className="absolute left-1.5 top-1.5 rounded bg-black/60 px-1 py-0.5 font-mono text-[9px] font-bold text-white">
                          {String(index + 1).padStart(2, "0")}
                        </span>
                        <GripVertical className="absolute right-1.5 top-1.5 w-3.5 h-3.5 text-white/50 group-hover:text-white transition-colors" />

                        <div className="absolute inset-x-1.5 bottom-1.5">
                          <p className="truncate text-[10px] font-bold uppercase leading-tight tracking-wide text-white">
                            {item.label}
                          </p>
                          {item.meta ? (
                            <p className="truncate text-[9px] text-white/60">{item.meta}</p>
                          ) : null}
                        </div>

                        {/* Fallback for pointers/browsers where dragging is awkward */}
                        <div className="absolute inset-x-0 top-1/2 -translate-y-1/2 flex items-center justify-between px-1 opacity-0 group-hover:opacity-100 transition-opacity">
                          <button
                            type="button"
                            onClick={() => nudge(index, -1)}
                            disabled={index === 0}
                            className="rounded bg-black/70 p-1 text-white hover:bg-accent hover:text-background transition-colors disabled:opacity-0 disabled:pointer-events-none"
                            aria-label={`Move ${item.label} earlier`}
                          >
                            <ArrowLeft className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => nudge(index, 1)}
                            disabled={index === ids.length - 1}
                            className="rounded bg-black/70 p-1 text-white hover:bg-accent hover:text-background transition-colors disabled:opacity-0 disabled:pointer-events-none"
                            aria-label={`Move ${item.label} later`}
                          >
                            <ArrowRight className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
