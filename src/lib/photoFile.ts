/**
 * Reading, checking and exporting a photo for the cropper. No UI: the cropper and `ImageUploadField` call these.
 *
 * `convertToWebP` (`imageUtils.ts`) is used only for session photos.
 */
import type { Rect, Size } from "@/lib/cropGeometry";
import type { ImageSpec } from "@/lib/imageSpecs";

/** The words people see. One place, so the cropper and the upload field say the same thing. */
export const PHOTO_FILE_MESSAGES = {
  notImage: "Choose a photo (JPG, PNG or WEBP).",
  wrongType: "Use a JPG, PNG or WEBP photo.",
  tooLarge: "This photo is larger than 20 MB. Choose a smaller one.",
  unreadable: "This photo couldn't be read. Try another one, or take a screenshot of it.",
  exportFailed: "The cropped photo couldn't be made. Try again, or choose another photo.",
  storedUnavailable: "The saved photo couldn't be opened. Choose it again from your device.",
} as const;

/** What a check or a read answers: the value, or a sentence for people. */
type PhotoResult<T = object> = ({ success: true } & T) | { success: false; error: string };

/** The largest original accepted. */
export const MAX_PHOTO_BYTES = 20 * 1024 * 1024;

const IMAGE_EXTENSIONS: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  heic: "image/heic",
  heif: "image/heif",
  gif: "image/gif",
  svg: "image/svg+xml",
};

/** GIF loses its animation and SVG can carry script. */
const REFUSED_TYPES = new Set(["image/gif", "image/svg+xml"]);

/** Types that say nothing about the file: some phones, HEIC on Windows, some Android pickers. */
const UNKNOWN_TYPES = new Set(["", "application/octet-stream"]);

/** The file's type, or the one its extension names when the browser does not know it. */
function photoType(file: File): string {
  const type = file.type.toLowerCase();
  if (!UNKNOWN_TYPES.has(type)) return type;
  const extension = file.name.split(".").pop()?.toLowerCase() ?? "";
  return IMAGE_EXTENSIONS[extension] ?? "";
}

/**
 * Refuses a file that is not a photo, a GIF or SVG, or an original over 20 MB. A photo the
 * browser cannot decode (HEIC on a desktop browser) passes here and is refused by `readPhoto`.
 */
export function checkPhotoFile(file: File): PhotoResult {
  const type = photoType(file);
  if (!type.startsWith("image/")) return { success: false, error: PHOTO_FILE_MESSAGES.notImage };
  if (REFUSED_TYPES.has(type)) return { success: false, error: PHOTO_FILE_MESSAGES.wrongType };
  if (file.size > MAX_PHOTO_BYTES) return { success: false, error: PHOTO_FILE_MESSAGES.tooLarge };
  return { success: true };
}

/** A decoded photo, upright, at its full resolution. Call `close()` when the cropper is done with it. */
export interface Photo extends Size {
  source: CanvasImageSource;
  close: () => void;
}

/**
 * Decodes a photo the right way up (a phone's EXIF orientation is honoured, so it is not
 * sideways). Where `createImageBitmap` or its `imageOrientation` option is missing, an
 * `<img>` decodes it instead - browsers turn an `<img>` upright by themselves.
 */
export async function readPhoto(file: File): Promise<PhotoResult<{ photo: Photo }>> {
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
      return { success: true, photo: { source: bitmap, width: bitmap.width, height: bitmap.height, close: () => bitmap.close() } };
    } catch {
      // An older browser refuses the option, or the photo cannot be decoded: the <img> tells which.
    }
  }
  const image = await decodeWithImg(file);
  if (!image) return { success: false, error: PHOTO_FILE_MESSAGES.unreadable };
  // Dropping the source lets the browser free the decoded photo now, not when the page is left.
  const close = () => image.removeAttribute("src");
  return { success: true, photo: { source: image, width: image.naturalWidth, height: image.naturalHeight, close } };
}

function decodeWithImg(file: File): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const objectUrl = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      image.onload = image.onerror = null;
      URL.revokeObjectURL(objectUrl);
      resolve(image.naturalWidth > 0 && image.naturalHeight > 0 ? image : null);
    };
    image.onerror = () => {
      image.onload = image.onerror = null;
      URL.revokeObjectURL(objectUrl);
      resolve(null);
    };
    image.src = objectUrl;
  });
}

/** The largest file a photo kind may be: `IMAGE_SPECS` entries fit this. */
export type OutputLimits = Pick<ImageSpec, "maxOutputWidth" | "maxOutputHeight">;

/**
 * The exported file's size for a crop: shrunk to fit the limits, never enlarged, in whole
 * pixels. Each side is rounded on its own, so the ratio is kept to within a pixel.
 */
export function cropOutputSize(crop: Size, { maxOutputWidth, maxOutputHeight = Infinity }: OutputLimits): Size {
  const scale = Math.min(1, maxOutputWidth / crop.width, maxOutputHeight / crop.height);
  return {
    width: Math.max(1, Math.min(maxOutputWidth, Math.round(crop.width * scale))),
    height: Math.max(1, Math.min(maxOutputHeight, Math.round(crop.height * scale))),
  };
}

export interface ExportOptions extends OutputLimits {
  /** The original's name; the file is saved as `<name>.webp` (the storage contract). */
  fileName: string;
  outputType?: "image/webp" | "image/jpeg" | "image/png";
  /** Upload quality, the same as `convertToWebP`'s 0.85. */
  quality?: number;
}

const EXTENSION_OF: Record<NonNullable<ExportOptions["outputType"]>, string> = {
  "image/webp": "webp",
  "image/jpeg": "jpg",
  "image/png": "png",
};

/**
 * Draws `frame` (photo px) from the full-resolution photo onto a canvas, shrunk to the kind's
 * maximum and never enlarged, and returns it as a file. Throws a sentence for people.
 */
export async function exportCrop(
  photo: Photo,
  frame: Rect,
  { fileName, maxOutputWidth, maxOutputHeight, outputType = "image/webp", quality = 0.85 }: ExportOptions,
): Promise<File> {
  const output = cropOutputSize(frame, { maxOutputWidth, maxOutputHeight });
  const canvas = document.createElement("canvas");
  canvas.width = output.width;
  canvas.height = output.height;
  try {
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error(PHOTO_FILE_MESSAGES.exportFailed);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(photo.source, frame.x, frame.y, frame.width, frame.height, 0, 0, output.width, output.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, outputType, quality));
    if (!blob) throw new Error(PHOTO_FILE_MESSAGES.exportFailed);
    const name = `${fileName.replace(/\.[^.]+$/, "")}.${EXTENSION_OF[outputType]}`;
    return new File([blob], name, { type: blob.type || outputType });
  } finally {
    // Frees the canvas's memory now; Safari counts every live canvas against a small budget.
    canvas.width = 0;
    canvas.height = 0;
  }
}

/**
 * True when the crop is smaller than the file its kind is saved at, so it would be shown
 * larger than it is: "This photo is small and may look blurry.". A crop that reaches
 * the maximum on any capped side (a tall Gallery photo at 1400 high) is not small.
 */
export function isSmallForFrame(frame: Size, { maxOutputWidth, maxOutputHeight = Infinity }: OutputLimits): boolean {
  return Math.round(frame.width) < maxOutputWidth && Math.round(frame.height) < maxOutputHeight;
}

/**
 * The photo stored now, as a file, for **Crop again** (originals are not kept).
 * Supabase public storage allows CORS, so the canvas it is drawn on is not tainted. Not taken
 * from the HTTP cache: a copy an `<img>` cached without CORS headers would be refused.
 */
export async function photoFromUrl(url: string): Promise<PhotoResult<{ file: File }>> {
  try {
    const response = await fetch(url, { cache: "no-store" });
    if (!response.ok) return { success: false, error: PHOTO_FILE_MESSAGES.storedUnavailable };
    const blob = await response.blob();
    const name = decodeURIComponent(new URL(url).pathname.split("/").pop() || "photo");
    return { success: true, file: new File([blob], name, { type: blob.type }) };
  } catch {
    return { success: false, error: PHOTO_FILE_MESSAGES.storedUnavailable };
  }
}
