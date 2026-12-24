import { useEffect, useRef, useState, type ChangeEvent, type DragEvent, type ReactNode } from "react";
import { ImageCropperModal, type ImageCropperModalProps } from "@/components/shared/ImageCropperModal";
import { toast } from "@/hooks/use-toast";
import { checkPhotoFile, photoFromUrl } from "@/lib/photoFile";

/** What the caller's own trigger gets. */
export interface ImageUploadFieldRenderProps {
  /** Opens the device's photo picker. Call it from a click. */
  open: () => void;
  /** Opens the camera where the device has one (`camera`); otherwise the photo picker. */
  openCamera: () => void;
  /** Opens the cropper on the stored photo, `value` (originals are not kept). */
  cropAgain: () => void;
  /** Spread on the trigger so a photo can be dropped on it. */
  dragProps: {
    onDragEnter: (e: DragEvent) => void;
    onDragOver: (e: DragEvent) => void;
    onDragLeave: (e: DragEvent) => void;
    onDrop: (e: DragEvent) => void;
  };
  /** A file is being dragged over the trigger: highlight it. */
  dragging: boolean;
  /** Fetching the stored photo, cropping, or waiting for the caller's upload. */
  busy: boolean;
}

/** The cropper's own settings pass straight through, so the two cannot drift apart. */
type CropperSettings = Pick<
  ImageCropperModalProps,
  "spec" | "aspect" | "presets" | "shape" | "maxOutputWidth" | "maxOutputHeight" | "outputType" | "quality" | "surface"
>;

export interface ImageUploadFieldProps extends CropperSettings {
  /** The stored photo's URL, for **Crop again**. */
  value?: string | null;
  /**
   * The cropped photo. Upload it here with your own bucket, path and failure toast; the
   * cropper shows busy until this settles, and stays open if it throws so nothing is lost.
   * With `multiple` and no `onChangeMany`, it is called once per photo, in order.
   */
  onChange?: (file: File) => Promise<void> | void;
  /** With `multiple`: every photo cropped from one pick, in order, handed back together. */
  onChangeMany?: (files: File[]) => Promise<void> | void;
  disabled?: boolean;
  /** Adds a camera input (`openCamera`): `true` or `"user"` is the front camera, `"environment"` the back one. */
  camera?: boolean | "user" | "environment";
  /** Picks several photos and crops them one after another. */
  multiple?: boolean;
  /** At most this many photos from one pick (merch's five-photo limit). */
  maxFiles?: number;
  children: (field: ImageUploadFieldRenderProps) => ReactNode;
}

/** GIF and SVG are left out of the picker too; `checkPhotoFile` refuses them when dropped. */
const ACCEPT = "image/jpeg,image/png,image/webp";

/**
 * Picks a photo (library, camera, drag & drop, or the stored one again), checks it, crops it
 * in `ImageCropperModal`, and hands back the file. Every photo
 * `<input type="file">` for display lives here.
 */
export function ImageUploadField({
  value,
  onChange,
  onChangeMany,
  disabled = false,
  camera,
  multiple = false,
  maxFiles,
  children,
  ...cropper
}: ImageUploadFieldProps) {
  const libraryInput = useRef<HTMLInputElement>(null);
  const cameraInput = useRef<HTMLInputElement>(null);
  /** The photos waiting to be cropped; the first is in the cropper. */
  const [queue, setQueue] = useState<File[]>([]);
  /** The queue's photos cropped so far, handed back together when it ends. */
  const cropped = useRef<File[]>([]);
  /** Set by **Change photo**: the next pick replaces the photo in the cropper instead of starting a queue. */
  const replacing = useRef(false);
  const [fetching, setFetching] = useState(false);
  /** Handing back a queue's photos after Cancel on its last one closed the cropper. */
  const [delivering, setDelivering] = useState(false);
  const [dragging, setDragging] = useState(false);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const busy = fetching || delivering || queue.length > 0;
  const ready = !disabled && !busy;

  /** Every photo goes through the checks first; a refusal is a form-rule toast, never thrown. */
  const passChecks = (files: File[]) =>
    files.filter((file) => {
      const check = checkPhotoFile(file);
      if (check.success === false) toast({ title: "Error", description: check.error, variant: "destructive" });
      return check.success;
    });

  const startQueue = (files: File[]) => {
    cropped.current = [];
    setQueue(multiple ? files.slice(0, maxFiles ?? files.length) : files.slice(0, 1));
  };

  const queuePicked = (files: File[]) => {
    const photos = passChecks(files);
    if (photos.length === 0) return;
    if (replacing.current && queue.length > 0) {
      // Change photo: the same place in the queue, the same kind.
      setQueue([photos[0], ...queue.slice(1)]);
      return;
    }
    startQueue(photos);
  };

  const onInput = (e: ChangeEvent<HTMLInputElement>) => {
    queuePicked(Array.from(e.target.files ?? []));
    replacing.current = false;
    // The same file can be picked again after a Cancel.
    e.target.value = "";
  };

  const open = () => {
    if (ready) libraryInput.current?.click();
  };

  const openCamera = () => {
    if (ready) (cameraInput.current ?? libraryInput.current)?.click();
  };

  const changePhoto = () => {
    replacing.current = true;
    libraryInput.current?.click();
  };

  const cropAgain = async () => {
    if (!ready || !value) return;
    setFetching(true);
    const stored = await photoFromUrl(value);
    if (!mounted.current) return;
    setFetching(false);
    if (stored.success === false) {
      toast({ title: "Couldn't open the saved photo", description: stored.error, variant: "destructive" });
      return;
    }
    // A logo stored as SVG before is refused here, not by a failed decode.
    const photos = passChecks([stored.file]);
    if (photos.length > 0) startQueue(photos);
  };

  const dragProps: ImageUploadFieldRenderProps["dragProps"] = {
    onDragEnter: (e) => {
      e.preventDefault();
      if (ready) setDragging(true);
    },
    onDragOver: (e) => {
      // Without this the browser opens the dropped photo in the tab.
      e.preventDefault();
    },
    onDragLeave: (e) => {
      // Moving onto a child of the trigger is not leaving it.
      if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
      setDragging(false);
    },
    onDrop: (e) => {
      e.preventDefault();
      setDragging(false);
      if (ready) queuePicked(Array.from(e.dataTransfer?.files ?? []));
    },
  };

  /** Hands back `files` - never once the field is gone (the caller may have moved on). */
  const deliver = async (files: File[]) => {
    if (!mounted.current || files.length === 0) return;
    if (onChangeMany) return onChangeMany(files);
    for (const file of files) await onChange?.(file);
  };

  const finish = () => {
    cropped.current = [];
    if (mounted.current) setQueue([]);
  };

  /** Moves the cropper to the next photo; false at the queue's last one. */
  const advance = () => {
    if (queue.length <= 1) return false;
    setQueue(queue.slice(1));
    return true;
  };

  /** Crop & save: the next photo in the queue, or, at its end, everything cropped goes to the caller. */
  const confirm = async (file: File) => {
    cropped.current = [...cropped.current, file];
    if (advance()) return;
    try {
      await deliver(cropped.current);
    } catch {
      // The caller showed its own upload failure; the cropper stays on this photo to try again.
      cropped.current = cropped.current.slice(0, -1);
      return;
    }
    finish();
  };

  /** Cancel drops only the photo in the cropper; the ones cropped before it still go to the caller. */
  const cancel = async () => {
    if (advance()) return;
    const earlier = cropped.current;
    finish();
    if (earlier.length === 0) return;
    setDelivering(true);
    try {
      await deliver(earlier);
    } catch {
      // The caller showed its own upload failure; the cropper is already closed.
    } finally {
      if (mounted.current) setDelivering(false);
    }
  };

  return (
    <>
      <input ref={libraryInput} type="file" accept={ACCEPT} multiple={multiple} disabled={disabled} className="hidden" onChange={onInput} />
      {camera && (
        <input
          ref={cameraInput}
          type="file"
          accept={ACCEPT}
          capture={camera === "environment" ? "environment" : "user"}
          disabled={disabled}
          className="hidden"
          onChange={onInput}
        />
      )}
      {children({ open, openCamera, cropAgain: () => void cropAgain(), dragProps, dragging, busy })}
      <ImageCropperModal
        {...cropper}
        open={queue.length > 0}
        file={queue[0] ?? null}
        onCancel={() => void cancel()}
        onConfirm={confirm}
        onChangePhoto={changePhoto}
      />
    </>
  );
}
