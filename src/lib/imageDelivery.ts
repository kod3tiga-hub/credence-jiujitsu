type ImageDeliveryOptions = {
  width?: number;
  /** Scale by height instead (a logo, whose box is set by its height). Use with `resize: "contain"`. */
  height?: number;
  quality?: number;
  format?: "origin" | "webp" | "avif";
  /**
   * "contain" scales the whole picture down to `width`. Without it Supabase keeps the original
   * height and crops the sides ("cover"), which cut the start of every line off a Google review
   * screenshot.
   */
  resize?: "cover" | "contain";
};

/** A 1×1 transparent GIF: the `<source>` that keeps a hidden copy of a photo from downloading. */
export const BLANK_PIXEL = "data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==";

const SUPABASE_OBJECT_PUBLIC_MARKER = "/storage/v1/object/public/";
const SUPABASE_RENDER_PUBLIC_MARKER = "/storage/v1/render/image/public/";
const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL as string | undefined;

function isSupabaseStorageUrl(url: string): boolean {
  return (
    url.includes(SUPABASE_OBJECT_PUBLIC_MARKER) ||
    url.includes(SUPABASE_RENDER_PUBLIC_MARKER)
  );
}

function hasTransformationRequest(options: ImageDeliveryOptions): boolean {
  const { width, height, quality, format } = options;
  if (width && width > 0) return true;
  if (height && height > 0) return true;
  if (typeof quality === "number" && quality > 0) return true;
  if (format && format !== "origin") return true;
  return false;
}

function appendTransformParams(parsed: URL, options: ImageDeliveryOptions): URL {
  const { width, height, quality = 78, format = "webp", resize } = options;
  if (width && width > 0) parsed.searchParams.set("width", String(width));
  if (height && height > 0) parsed.searchParams.set("height", String(height));
  if (resize) parsed.searchParams.set("resize", resize);
  if (quality > 0) parsed.searchParams.set("quality", String(quality));
  if (format !== "origin") parsed.searchParams.set("format", format);
  return parsed;
}

/** Supabase's transform cannot read SVG; an SVG upload is already small, so it goes out as is. */
function isSvg(url: string): boolean {
  return /\.svg(?:[?#]|$)/i.test(url);
}

export function getOptimizedImageUrl(url: string, options: ImageDeliveryOptions = {}): string {
  if (!url || !isSupabaseStorageUrl(url) || isSvg(url)) return url;
  if (!hasTransformationRequest(options)) return url;

  // Route through Supabase's image transformation endpoint (render/image/public) so the CDN
  // serves a resized / re-encoded image (e.g. a ~28 KB WebP instead of a ~900 KB PNG) instead
  // of the untouched original. Uploads are stored as object/public URLs, so rewrite the marker.
  // If the transform ever fails (e.g. the API is disabled on a fork), every caller already
  // falls back to the untouched original via getImageFallbackUrl() in its <img onError> handler.
  const renderUrl = url.includes(SUPABASE_OBJECT_PUBLIC_MARKER)
    ? url.replace(SUPABASE_OBJECT_PUBLIC_MARKER, SUPABASE_RENDER_PUBLIC_MARKER)
    : url;

  const normalizedUrl = renderUrl.trim();

  try {
    const parsed = new URL(normalizedUrl);
    return appendTransformParams(parsed, options).toString();
  } catch {
    if (!normalizedUrl.startsWith("/")) return normalizedUrl;
    if (!SUPABASE_URL) return normalizedUrl;

    try {
      const parsed = new URL(normalizedUrl, SUPABASE_URL);
      return appendTransformParams(parsed, options).toString();
    } catch {
      return normalizedUrl;
    }
  }
}

/**
 * Ready-made widths for `responsiveImage`, each about 2× the largest size the photo is
 * shown at. Pick the set that matches where the photo sits.
 */
export const IMAGE_WIDTHS = {
  /** Logos and small marks shown up to ~130 px. */
  logo: [96, 160, 256],
  /** Cards and portraits shown up to ~450 px wide (class, coach, special class, news). */
  card: [320, 480, 640, 828],
  /** Half-screen photos shown up to ~950 px wide (community, location, about, gallery tile). */
  half: [480, 768, 1080, 1440],
  /** Full-width backgrounds and page heroes. */
  full: [640, 960, 1280, 1920, 2400],
} as const;

export type ResponsiveImageProps = { src: string; srcSet?: string; sizes?: string };

type ResponsiveImageOptions = Omit<ImageDeliveryOptions, "width" | "height"> & {
  widths: readonly number[];
  /** The CSS width the photo is shown at, e.g. "(min-width: 1024px) 25vw, 90vw". */
  sizes: string;
};

/**
 * `src` + `srcSet` + `sizes` for a Supabase photo, so the browser downloads the size it
 * shows instead of the original upload. Spread onto an `<img>` and pair it with
 * `onError={(e) => showOriginalImage(e.currentTarget, url)}`. A picture outside Supabase
 * storage (a bundled asset, an outside link) or an SVG comes back as a plain `src`.
 */
export function responsiveImage(url: string, options: ResponsiveImageOptions): ResponsiveImageProps {
  const { widths, sizes, resize = "contain", ...delivery } = options;
  if (!url || !isSupabaseStorageUrl(url) || isSvg(url) || widths.length === 0) return { src: url };
  // "contain" keeps the whole picture: with only a width, Supabase's default ("cover") keeps the
  // original height and cuts the sides off (a 500×500 logo at width 128 came back 128×500). Widths
  // above the original return the original.
  const variant = (width: number) => getOptimizedImageUrl(url, { ...delivery, width, resize });
  return {
    // Only browsers without srcset read `src`; the largest width keeps them sharp.
    src: variant(widths[widths.length - 1]),
    srcSet: widths.map((w) => `${variant(w)} ${w}w`).join(", "),
    sizes,
  };
}

/**
 * `src` + `srcSet` for a logo whose box is set by its height: 1×, 2× and 3× that height,
 * width following the logo's own shape. Same `onError` pairing as above.
 */
export function logoImage(url: string, displayHeight: number, quality = 90): ResponsiveImageProps {
  if (!url || !isSupabaseStorageUrl(url) || isSvg(url) || !(displayHeight > 0)) return { src: url };
  const variant = (x: number) =>
    getOptimizedImageUrl(url, { height: Math.round(displayHeight * x), resize: "contain", quality });
  return { src: variant(2), srcSet: [1, 2, 3].map((x) => `${variant(x)} ${x}x`).join(", ") };
}

/**
 * The header logo's CMS size (`logo_width` × `logo_height`) as `<img>` width/height, so the
 * box has the logo's shape before the file arrives; undefined until both are set.
 */
export function logoBoxSize(
  header: { logo_width?: unknown; logo_height?: unknown } | null | undefined,
): { width: number; height: number } | undefined {
  const width = Number(header?.logo_width) || 0;
  const height = Number(header?.logo_height) || 0;
  return width > 0 && height > 0 ? { width, height } : undefined;
}

/**
 * A picture's pixel size, read by loading it (e.g. a screenshot just uploaded, to store with
 * it); null when it cannot be read.
 */
export function readImageSize(url: string): Promise<{ width: number; height: number } | null> {
  return new Promise((resolve) => {
    if (!url || typeof Image === "undefined") return resolve(null);
    const img = new Image();
    img.onload = () => resolve(img.naturalWidth > 0 && img.naturalHeight > 0 ? { width: img.naturalWidth, height: img.naturalHeight } : null);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

/**
 * The `onError` fallback for a transformed photo: drops `srcset`/`sizes` (which would win
 * over a new `src`) and shows the untouched original. Runs once per element.
 */
export function showOriginalImage(img: HTMLImageElement, originalUrl: string): void {
  if (img.dataset.fallbackApplied === "true") return;
  img.dataset.fallbackApplied = "true";
  img.removeAttribute("srcset");
  img.removeAttribute("sizes");
  img.src = getImageFallbackUrl(originalUrl);
}

export function getImageFallbackUrl(url: string): string {
  if (!url) return url;
  if (!url.includes(SUPABASE_RENDER_PUBLIC_MARKER)) return url;

  const raw = url.replace(SUPABASE_RENDER_PUBLIC_MARKER, SUPABASE_OBJECT_PUBLIC_MARKER);

  try {
    const parsed = new URL(raw);
    parsed.searchParams.delete("width");
    parsed.searchParams.delete("height");
    parsed.searchParams.delete("quality");
    parsed.searchParams.delete("format");
    parsed.searchParams.delete("resize");
    return parsed.toString();
  } catch {
    return raw
      .replace(/([?&])width=[^&]*/g, "")
      .replace(/([?&])height=[^&]*/g, "")
      .replace(/([?&])quality=[^&]*/g, "")
      .replace(/([?&])format=[^&]*/g, "")
      .replace(/([?&])resize=[^&]*/g, "")
      .replace(/[?&]$/, "");
  }
}