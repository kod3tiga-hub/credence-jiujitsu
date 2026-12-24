/**
 * Which photo kind a page-content field holds.
 *
 * Admin → Pages crops each field with `pagePhotoKind`. The homepage's
 * editor names its kinds field by field; `HOMEPAGE_PHOTO_FIELDS` lists the ones with a fixed frame.
 */
import type { PhotoKind } from "@/lib/imageSpecs";
import { PAGE_FIELD_META } from "@/lib/pageFieldMeta";

// Content keys that should be edited with an image picker instead of a text input.
function isImageKey(key: string): boolean {
  const k = key.toLowerCase();
  return k.includes("image") || k.endsWith("photo") || k.endsWith("photo_url");
}

// Hero / banner / background images are displayed as a wide full-width header
// (see PageHero), so they are cropped to its frame, not a free shape.
function isHeroImageKey(key: string): boolean {
  const k = key.toLowerCase();
  return k.includes("background") || k.includes("hero") || k.includes("header") || k.includes("banner") || k.includes("cover");
}

/**
 * The photo kind Admin → Pages crops a section field to, or `null` when the field is not a
 * photo. Fields come from `PAGE_FIELD_META`; a saved key it does not know is guessed from its name.
 */
export function pagePhotoKind(slug: string, sectionKey: string, key: string): PhotoKind | null {
  const meta = PAGE_FIELD_META[`${slug}.${sectionKey}`]?.fields.find(([k]) => k === key)?.[1];
  if (meta ? meta.kind !== "image" : !isImageKey(key)) return null;
  return sectionKey === "cta" ? "pageCta" : isHeroImageKey(key) ? "pageHero" : "pageImage";
}

/** One homepage photo shown in a fixed frame: its `page_content` section and key, as HomepageEditor saves it. */
export interface HomepagePhotoField {
  section: string;
  key: string;
  /** Read when `key` is empty - the section shows it in the same frame. */
  fallbackKey?: string;
  kind: PhotoKind;
}

/** The homepage photos with a fixed frame (the others are picked Free). */
export const HOMEPAGE_PHOTO_FIELDS: readonly HomepagePhotoField[] = [
  { section: "hero", key: "background_image_url", kind: "homeHeroDesktop" },
  { section: "hero", key: "mobile_background_image_url", kind: "homeHeroMobile" },
  { section: "cta", key: "background_image_url", kind: "homeCta" },
  { section: "location", key: "location_image_url", fallbackKey: "image_url", kind: "location" },
  { section: "work_with_us", key: "image_url", kind: "homeWorkWithUs" },
];
