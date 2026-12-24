import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { Crop } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { PButton, PortalDialog, PRIMARY_BTN, SECONDARY_BTN, TYPE } from "@/components/portal/PortalUI";
import { FAILURE_NEXT_SAME_FILE, showFailureToast } from "@/components/shared/failureToast";
import { toast } from "@/hooks/use-toast";
import { ownWords } from "@/lib/failureMessage";
import { cn } from "@/lib/utils";
import { SEGMENTED_GROUP_CLS, SEGMENTED_ITEM_CLS } from "@/lib/formStyles";
import {
  IMAGE_SPECS,
  resolveCropAspect,
  type CropAspect,
  type CropPreset,
  type PhotoKind,
  type PhotoShape,
} from "@/lib/imageSpecs";
import {
  initialFrame,
  minFrameSize,
  moveFrame,
  nudgeFrame,
  resizeFrame,
  toScreen,
  type ArrowKey,
  type Handle,
  type Rect,
  type Size,
} from "@/lib/cropGeometry";
import {
  cropOutputSize,
  exportCrop,
  isSmallForFrame,
  PHOTO_FILE_MESSAGES,
  readPhoto,
  type ExportOptions,
  type OutputLimits,
  type Photo,
} from "@/lib/photoFile";

/**
 * The one photo cropper. The stage and its handles look the same everywhere; the dialog and its
 * buttons follow the surface (`admin` native buttons, `portal` `PButton`s). The frame lives in the
 * photo's own pixels (`cropGeometry.ts`), so a screen resize or rotation only changes the scale.
 */
export interface ImageCropperModalProps {
  open: boolean;
  /** The photo to crop. A new file (after **Change photo**) is read again, keeping the kind. */
  file: File | null;
  /** The photo kind: its locked ratio, round overlay and output size (`IMAGE_SPECS`). */
  spec?: PhotoKind;
  /** An explicit aspect wins over the kind. */
  aspect?: CropAspect;
  /** Replaces the picker's list when the ratio is not locked. */
  presets?: readonly CropPreset[];
  /** Overrides the kind's shape; `round` is only an overlay, the file stays square. */
  shape?: PhotoShape;
  /** Override the kind's output size; without a kind the export is 1080 wide. */
  maxOutputWidth?: number;
  maxOutputHeight?: number;
  outputType?: ExportOptions["outputType"];
  quality?: number;
  surface?: "admin" | "portal";
  /** Esc, Cancel, or the close button. Nothing is returned. */
  onCancel: () => void;
  /** The cropped file. The dialog shows busy until this settles; the caller shows its own upload failure. */
  onConfirm: (file: File) => Promise<void> | void;
  /** Shown as **Change photo**: the caller opens its file picker again (it owns the checks). */
  onChangePhoto?: () => void;
}

const HANDLES: Handle[] = ["nw", "n", "ne", "e", "se", "s", "sw", "w"];

/** A side handle's hit area runs the whole edge; a corner's is a 40 px square on the corner. */
const HANDLE_HIT: Record<Handle, string> = {
  nw: "-left-5 -top-5 h-10 w-10 cursor-nwse-resize",
  ne: "-right-5 -top-5 h-10 w-10 cursor-nesw-resize",
  se: "-bottom-5 -right-5 h-10 w-10 cursor-nwse-resize",
  sw: "-bottom-5 -left-5 h-10 w-10 cursor-nesw-resize",
  n: "-top-5 left-5 right-5 h-10 cursor-ns-resize",
  s: "-bottom-5 left-5 right-5 h-10 cursor-ns-resize",
  e: "-right-5 bottom-5 top-5 w-10 cursor-ew-resize",
  w: "-left-5 bottom-5 top-5 w-10 cursor-ew-resize",
};

/** What is drawn inside each hit area: a small square on a corner, a short bar on a side. */
const HANDLE_MARK: Record<Handle, string> = {
  nw: "h-3 w-3",
  ne: "h-3 w-3",
  se: "h-3 w-3",
  sw: "h-3 w-3",
  n: "h-1 w-6",
  s: "h-1 w-6",
  e: "h-6 w-1",
  w: "h-6 w-1",
};

/** An arrow key moves or resizes the frame by this many screen pixels. */
const KEY_STEP_PX = 10;

/** Around the shown photo, so the outer half of an edge handle stays on the stage. */
const STAGE_GUTTER_PX = 20;

const ARROW_KEYS = new Set<string>(["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"]);

const DEFAULT_LIMITS: OutputLimits = { maxOutputWidth: 1080 };

/** The portal's footer buttons are the design's 52 px tall action row. */
const PORTAL_BTN_SIZE = "min-h-[52px] text-[16px]";

type Drag = { handle: Handle | null; start: Rect; x: number; y: number };

export function ImageCropperModal({
  open,
  file,
  spec,
  aspect,
  presets,
  shape,
  maxOutputWidth,
  maxOutputHeight,
  outputType,
  quality,
  surface = "admin",
  onCancel,
  onConfirm,
  onChangePhoto,
}: ImageCropperModalProps) {
  const resolved = resolveCropAspect({ aspect, spec, presets });
  const photoSpec = spec ? IMAGE_SPECS[spec] : null;
  const round = (shape ?? photoSpec?.shape) === "round";
  const kindLimits: OutputLimits = photoSpec ?? DEFAULT_LIMITS;
  const limits: OutputLimits = {
    maxOutputWidth: maxOutputWidth ?? kindLimits.maxOutputWidth,
    maxOutputHeight: maxOutputHeight ?? kindLimits.maxOutputHeight,
  };

  const [photo, setPhoto] = useState<Photo | null>(null);
  const [readError, setReadError] = useState<string | null>(null);
  const [pickedRatio, setPickedRatio] = useState<number | null>(resolved.mode === "fixed" ? null : resolved.defaultRatio);
  const [frame, setFrame] = useState<Rect | null>(null);
  const [busy, setBusy] = useState(false);

  // A locked ratio follows its prop; a picked one is the person's choice.
  const activeRatio = resolved.mode === "fixed" ? resolved.ratio : pickedRatio;

  // Read the photo, and free it when it is replaced or the cropper goes away.
  useEffect(() => {
    if (!open || !file) return;
    let alive = true;
    let read: Photo | null = null;
    setPhoto(null);
    setFrame(null);
    setReadError(null);
    void readPhoto(file).then((result) => {
      if (result.success === false) {
        if (alive) setReadError(result.error);
        return;
      }
      if (!alive) return result.photo.close();
      read = result.photo;
      setPhoto(result.photo);
      setFrame(initialFrame(result.photo, activeRatio));
    });
    return () => {
      alive = false;
      read?.close();
    };
    // The ratio is read once per photo; picking another one re-frames below, not re-reads.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, file]);

  const cancel = () => {
    if (!busy) onCancel();
  };

  const save = async () => {
    if (!photo || !frame || !file || busy) return;
    setBusy(true);
    try {
      let cropped: File;
      try {
        cropped = await exportCrop(photo, frame, { ...limits, fileName: file.name, outputType, quality });
      } catch (error) {
        // A member never sees Copy details.
        if (surface === "portal") {
          toast({ title: "Error", description: ownWords(error) ?? PHOTO_FILE_MESSAGES.exportFailed, variant: "destructive" });
        } else {
          showFailureToast({ title: "Couldn't crop the photo", error, next: FAILURE_NEXT_SAME_FILE });
        }
        return;
      }
      await onConfirm(cropped);
    } finally {
      setBusy(false);
    }
  };

  const pickRatio = (next: number | null) => {
    setPickedRatio(next);
    // Free keeps the frame where it is; a shape starts again as the largest frame of it.
    if (photo && next != null) setFrame(initialFrame(photo, next));
  };

  const output = frame ? cropOutputSize(frame, limits) : null;
  const small = frame ? isSmallForFrame(frame, limits) : false;
  const chosenCls = surface === "portal" ? "bg-portal-sage text-portal-bg" : "bg-accent text-background";

  const stage = (
    <div className="flex min-h-0 flex-col gap-3">
      {resolved.mode === "select" && (
        <div role="radiogroup" aria-label="Shape" className={cn(SEGMENTED_GROUP_CLS, "h-auto min-h-10 flex-wrap self-start py-1")}>
          {resolved.presets.map((preset) => {
            const chosen = preset.ratio === activeRatio;
            return (
              <button
                key={preset.label}
                type="button"
                role="radio"
                aria-checked={chosen}
                disabled={busy}
                onClick={() => pickRatio(preset.ratio)}
                className={cn(SEGMENTED_ITEM_CLS, chosen ? chosenCls : "text-muted-foreground hover:text-foreground")}
              >
                {preset.label}
              </button>
            );
          })}
        </div>
      )}
      <CropStage
        photo={photo}
        frame={frame}
        ratio={activeRatio}
        round={round}
        error={readError}
        disabled={busy}
        onFrame={setFrame}
      />
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-xs text-white/70">
        <span aria-live="polite">{output ? `${output.width} × ${output.height} px` : " "}</span>
        {small && <span>This photo is small and may look blurry.</span>}
      </div>
    </div>
  );

  const ready = !!photo && !!frame;

  if (surface === "portal") {
    return (
      <PortalDialog
        open={open}
        onOpenChange={(next) => !next && cancel()}
        width={640}
        label="Crop photo"
        className="gap-4 p-5"
      >
        <div className="flex flex-col gap-1">
          <span className={TYPE.section}>Crop photo</span>
          <span className={cn(TYPE.secondary, "text-portal-sub")}>Drag the frame or its handles to choose what to keep.</span>
        </div>
        {stage}
        <div className={cn("grid gap-2", onChangePhoto ? "grid-cols-3" : "grid-cols-2")}>
          <PButton tier="secondary" disabled={busy} onClick={cancel} className={cn(SECONDARY_BTN, PORTAL_BTN_SIZE)}>
            Cancel
          </PButton>
          {onChangePhoto && (
            <PButton tier="secondary" disabled={busy} onClick={onChangePhoto} className={cn(SECONDARY_BTN, PORTAL_BTN_SIZE)}>
              Change photo
            </PButton>
          )}
          <PButton tier="primary" disabled={busy || !ready} onClick={save} className={cn(PRIMARY_BTN, PORTAL_BTN_SIZE)}>
            {busy ? "Saving…" : "Crop & save"}
          </PButton>
        </div>
      </PortalDialog>
    );
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !next && cancel()}>
      <DialogContent className="max-w-3xl w-full flex flex-col rounded-3xl sm:rounded-3xl p-0 gap-0 max-h-[90vh] overflow-hidden">
        <DialogHeader className="px-6 pt-6 pb-4 shrink-0">
          <DialogTitle className="text-2xl font-black tracking-wider">
            <span className="text-muted-foreground/50">CROP</span> <span className="text-foreground">PHOTO</span>
          </DialogTitle>
          <DialogDescription>Drag the frame or its handles to choose what to keep.</DialogDescription>
        </DialogHeader>
        <div className="flex-1 overflow-y-auto px-6 py-5">{stage}</div>
        <DialogFooter className="px-6 py-4 border-t border-border/60 shrink-0 flex flex-row flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            onClick={cancel}
            disabled={busy}
            className="rounded-xl bg-card border border-border px-4 py-2 text-sm font-semibold text-foreground hover:border-accent/50 transition-colors disabled:opacity-50 disabled:pointer-events-none"
          >
            Cancel
          </button>
          {onChangePhoto && (
            <button
              type="button"
              onClick={onChangePhoto}
              disabled={busy}
              className="rounded-xl bg-card border border-border px-4 py-2 text-sm font-semibold text-foreground hover:bg-white hover:text-black hover:border-white transition-colors disabled:opacity-50 disabled:pointer-events-none"
            >
              Change photo
            </button>
          )}
          <button
            type="button"
            onClick={save}
            disabled={busy || !ready}
            className="rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-background hover:bg-accent/90 transition-colors flex items-center gap-2 disabled:opacity-50 disabled:pointer-events-none"
          >
            <Crop className="w-4 h-4" /> {busy ? "Saving…" : "Crop & save"}
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * The dark stage: the whole photo letterboxed, everything outside the frame dimmed, a
 * rule-of-thirds grid inside it, and the frame with its 8 handles on top.
 */
function CropStage({
  photo,
  frame,
  ratio,
  round,
  error,
  disabled,
  onFrame,
}: {
  photo: Photo | null;
  frame: Rect | null;
  ratio: number | null;
  round: boolean;
  error: string | null;
  disabled: boolean;
  onFrame: (frame: Rect) => void;
}) {
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drag = useRef<Drag | null>(null);
  const [room, setRoom] = useState<Size>({ width: 0, height: 0 });

  // The stage's free room; the photo's scale follows it on a resize or a rotation.
  useLayoutEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const measure = () =>
      setRoom({
        width: Math.max(0, el.clientWidth - 2 * STAGE_GUTTER_PX),
        height: Math.max(0, el.clientHeight - 2 * STAGE_GUTTER_PX),
      });
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const scale = photo && room.width && room.height ? Math.min(room.width / photo.width, room.height / photo.height) : 0;
  const shown = photo ? { width: photo.width * scale, height: photo.height * scale } : { width: 0, height: 0 };

  // Paint the photo at the shown size, sharp on a high-density screen.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !photo || !scale) return;
    const density = window.devicePixelRatio || 1;
    canvas.width = Math.round(shown.width * density);
    canvas.height = Math.round(shown.height * density);
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(photo.source, 0, 0, canvas.width, canvas.height);
  }, [photo, scale, shown.width, shown.height]);

  // Free the canvas's memory when the stage goes away (Safari counts every live canvas).
  useEffect(() => {
    const canvas = canvasRef.current;
    return () => {
      if (!canvas) return;
      canvas.width = 0;
      canvas.height = 0;
    };
  }, []);

  const rules = photo ? { ratio, min: minFrameSize(photo), bounds: photo as Size } : null;

  const startDrag = (handle: Handle | null) => (e: PointerEvent<HTMLElement>) => {
    if (!frame || disabled || e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    drag.current = { handle, start: frame, x: e.clientX, y: e.clientY };
  };

  const onPointerMove = (e: PointerEvent<HTMLElement>) => {
    const active = drag.current;
    if (!active || !rules || !scale) return;
    // From the start of the drag, so a clamp at an edge never loses ground.
    const delta = { dx: (e.clientX - active.x) / scale, dy: (e.clientY - active.y) / scale };
    onFrame(active.handle ? resizeFrame(active.start, active.handle, delta, rules) : moveFrame(active.start, delta, rules.bounds));
  };

  const endDrag = () => {
    drag.current = null;
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (!frame || !rules || disabled || !ARROW_KEYS.has(e.key)) return;
    e.preventDefault();
    // The step is 10 screen pixels, in the photo's own pixels; before the stage is measured, 10.
    const step = KEY_STEP_PX / (scale || 1);
    onFrame(nudgeFrame(frame, e.key as ArrowKey, e.shiftKey, { ...rules, step }));
  };

  const box = frame && scale ? toScreen(frame, scale) : null;
  const radius = round ? "rounded-full" : "";

  return (
    <div
      ref={stageRef}
      className="relative flex h-[52vh] max-h-[560px] min-h-[240px] w-full select-none items-center justify-center overflow-hidden rounded-xl bg-black"
    >
      {error && (
        <p role="alert" className="max-w-xs px-6 text-center text-sm text-white/80">
          {error}
        </p>
      )}
      {photo && frame && (
        <div className="relative" style={{ width: shown.width, height: shown.height }}>
          <canvas ref={canvasRef} aria-hidden className="absolute inset-0 h-full w-full" />
          {/* Dim everything outside the frame, clipped to the photo. */}
          <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
            {box && (
              <div
                className={cn("absolute border border-white/90 shadow-[0_0_0_9999px_rgba(0,0,0,0.6)]", radius)}
                style={{ left: box.x, top: box.y, width: box.width, height: box.height }}
              >
                <div className="absolute inset-y-0 left-1/3 w-px bg-white/40" />
                <div className="absolute inset-y-0 left-2/3 w-px bg-white/40" />
                <div className="absolute inset-x-0 top-1/3 h-px bg-white/40" />
                <div className="absolute inset-x-0 top-2/3 h-px bg-white/40" />
              </div>
            )}
          </div>
          <div
            role="group"
            aria-label="Crop frame"
            aria-roledescription="crop frame"
            aria-description="Drag to move it, or drag a handle to resize it. Arrow keys move it; Shift and an arrow key resize it."
            tabIndex={0}
            onPointerDown={startDrag(null)}
            onPointerMove={onPointerMove}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
            onKeyDown={onKeyDown}
            className="absolute cursor-move touch-none outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-black"
            style={box ? { left: box.x, top: box.y, width: box.width, height: box.height } : { inset: 0 }}
          >
            {HANDLES.map((handle) => (
              <span
                key={handle}
                aria-hidden
                data-handle={handle}
                // Move and up bubble to the frame, which follows the drag for every handle.
                onPointerDown={startDrag(handle)}
                className={cn("absolute flex touch-none items-center justify-center", HANDLE_HIT[handle])}
              >
                <span className={cn("bg-white shadow-[0_0_0_1px_rgba(0,0,0,0.5)]", HANDLE_MARK[handle])} />
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
