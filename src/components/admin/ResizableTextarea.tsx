import { forwardRef, useCallback, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { GripHorizontal } from "lucide-react";
import { Textarea, type TextareaProps } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

/**
 * A long text box in the content editors (Homepage, Pages) that the admin can make taller
 * or shorter from a full-width bar under it - the browser's own grip is a few pixels in the
 * bottom-right corner and easy to miss. The corner still works; both change the height only,
 * because the form panel sets the width. Nothing is remembered: a box opens at its `rows`.
 *
 * Wrap the form in `group/form` and render `ResizeTip` once at its top: the tip only shows
 * when the form holds one of these boxes.
 */

/** Pixels one ArrowUp / ArrowDown moves the bar. */
const KEY_STEP = 24;

export const ResizableTextarea = forwardRef<HTMLTextAreaElement, TextareaProps>(({ className, ...props }, ref) => {
  const boxRef = useRef<HTMLTextAreaElement | null>(null);
  const [dragging, setDragging] = useState(false);

  const setRefs = useCallback(
    (node: HTMLTextAreaElement | null) => {
      boxRef.current = node;
      if (typeof ref === "function") ref(node);
      else if (ref) ref.current = node;
    },
    [ref],
  );

  // The primitive's min-height keeps a shrinking box usable.
  const setHeight = (px: number) => {
    if (boxRef.current) boxRef.current.style.height = `${Math.round(px)}px`;
  };
  const currentHeight = () => boxRef.current?.getBoundingClientRect().height ?? 0;

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || !boxRef.current) return;
    e.preventDefault();
    const bar = e.currentTarget;
    const startY = e.clientY;
    const startHeight = currentHeight();
    bar.setPointerCapture(e.pointerId);
    setDragging(true);

    const onMove = (ev: globalThis.PointerEvent) => setHeight(startHeight + ev.clientY - startY);
    const onEnd = () => {
      setDragging(false);
      bar.removeEventListener("pointermove", onMove);
      bar.removeEventListener("pointerup", onEnd);
      bar.removeEventListener("pointercancel", onEnd);
    };
    bar.addEventListener("pointermove", onMove);
    bar.addEventListener("pointerup", onEnd);
    bar.addEventListener("pointercancel", onEnd);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
    e.preventDefault();
    setHeight(currentHeight() + (e.key === "ArrowDown" ? KEY_STEP : -KEY_STEP));
  };

  return (
    <div data-resize-box>
      <Textarea ref={setRefs} className={cn("resize-y", className)} {...props} />
      <div
        role="separator"
        aria-orientation="horizontal"
        aria-label="Resize text box"
        tabIndex={0}
        title="Drag to resize"
        onPointerDown={onPointerDown}
        onKeyDown={onKeyDown}
        className="group/bar mt-0.5 flex h-4 w-full cursor-ns-resize touch-none select-none items-center justify-center rounded-lg transition-colors hover:bg-accent/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
      >
        <GripHorizontal
          className={cn(
            "h-3.5 w-3.5 transition-colors",
            dragging ? "text-accent" : "text-muted-foreground/50 group-hover/bar:text-accent",
          )}
        />
      </div>
      <p className="text-[11px] text-muted-foreground">Drag the bar or corner to resize.</p>
    </div>
  );
});
ResizableTextarea.displayName = "ResizableTextarea";

/** The one tip at the top of a content form; hidden unless the form has a resizable box. */
export function ResizeTip({ className }: { className?: string }) {
  return (
    <p className={cn("hidden text-xs text-muted-foreground group-has-[[data-resize-box]]/form:block", className)}>
      Tip: long text boxes can be made taller or shorter — drag the bar under the box, or its bottom-right corner.
    </p>
  );
}
