/**
 * Photo kinds and the ratio rule.
 *
 * The cropper and the component that shows the photo read the same entry, so the
 * crop and its frame cannot drift apart.
 */

/** One option of the ratio picker. `ratio` is width ÷ height; `null` is Free. */
export interface CropPreset {
  label: string;
  ratio: number | null;
}

export type FixedCropAspect = { mode: "fixed"; ratio: number; label?: string };

/** What the cropper does with the frame: a locked ratio, or a picker. */
export type CropAspect = FixedCropAspect | { mode: "select"; presets?: CropPreset[]; defaultRatio?: number | null };

/** The picker shown when no ratio is fixed (rule 3 of `resolveCropAspect`). */
export const DEFAULT_CROP_PRESETS: readonly CropPreset[] = [
  { label: "Free", ratio: null },
  { label: "1:1", ratio: 1 },
  { label: "4:3", ratio: 4 / 3 },
  { label: "3:4", ratio: 3 / 4 },
  { label: "16:9", ratio: 16 / 9 },
  { label: "3:2", ratio: 3 / 2 },
  { label: "2:3", ratio: 2 / 3 },
];

/** `round` is only an overlay in the cropper and a circle in the frame; the file stays square. */
export type PhotoShape = "rect" | "round";

export interface ImageSpec {
  /** The main frame's shape; `null` = no fixed frame, the person picks. */
  aspect: { w: number; h: number } | null;
  shape: PhotoShape;
  /** The exported file is shrunk to at most this size. */
  maxOutputWidth: number;
  /** Set where the upload caps the longest side, so a tall crop is not larger. */
  maxOutputHeight?: number;
}

const rect = (w: number, h: number, maxOutputWidth = 1080): ImageSpec => ({ aspect: { w, h }, shape: "rect", maxOutputWidth });
const picker = (maxOutputWidth = 1080, maxOutputHeight?: number): ImageSpec => ({
  aspect: null,
  shape: "rect",
  maxOutputWidth,
  ...(maxOutputHeight ? { maxOutputHeight } : {}),
});

/**
 * Every photo kind, keyed by name. The ratios follow the desktop frames; secondary frames
 * (phone, tablet, admin card) trim a little.
 */
export const IMAGE_SPECS = {
  /** Portal avatar, sign-up welcome photo. */
  avatar: { aspect: { w: 1, h: 1 }, shape: "round", maxOutputWidth: 800 },
  /** `Coaches.tsx`, `CoachesPage`, both `CoachesMobile`, the coach cards on `ClassDetail` (1:1 below md, 15:13 on the admin cards). */
  coachPhoto: rect(3, 4),
  /** Public coach detail hero. Cropped 16:5 but shown full-bleed. */
  coachHero: rect(16, 5),
  /** `PageHero`. */
  pageHero: rect(16, 5),
  /** `Classes.tsx`, `CardArrangeGrid`, the admin preview in `ClassesList` (3:4 on the phone homepage, `ClassesMobile`). */
  classCard: rect(4, 5),
  /** `ClassDetail.tsx` header, the admin preview in `ClassesList`. */
  classHeader: rect(16, 9),
  /** Special class poster: `SpecialClasses.tsx`, `SpecialClassesMobile`, `BookClass` (4:5 everywhere). */
  poster: rect(4, 5),
  /** `Merch.tsx`, `MerchStore`, `ShopProduct`, `MerchMobile`. */
  product: rect(1, 1, 1200),
  // Elastic frames: the frame follows the window, so each is locked to the shape measured
  // in the running app.
  /** `Hero.tsx`, full window: 1440 × 900 is 16:10, a real browser window ≈ 1.85, 1920 × 1080 16:9. */
  homeHeroDesktop: rect(16, 9),
  /** `HeroMobile.tsx`, `100svh`: the page area between a phone browser's bars (the screen is 9:19.5). */
  homeHeroMobile: rect(9, 16),
  /** Homepage closing band, `CTASection.tsx`: 1440 × 760. */
  homeCta: rect(19, 10),
  /** Interior pages' closing band, `PageCtaBand`: 1440 × 560. */
  pageCta: rect(18, 7),
  /** `LocationSection.tsx` card when there is no map: 659 × 560 at 1440. */
  location: rect(6, 5),
  /** Homepage Work With Us teaser photo, `WorkWithUs.tsx` (4:3 on phones, `WorkWithUsMobile`). */
  homeWorkWithUs: rect(4, 5),
  /** Member cover on the desktop profile, 848 × 280 at 1440 (the phone's is 390 × 300, trimmed). */
  cover: rect(3, 1, 1400),

  // No fixed frame: the person picks the shape, Free by default.
  logo: picker(),
  gallery: picker(1400, 1400),
  testimonial: picker(1200),
  pageImage: picker(),
} satisfies Record<string, ImageSpec>;

export type PhotoKind = keyof typeof IMAGE_SPECS;

/**
 * The main frame of each kind the site shows in a fixed frame, as a Tailwind class.
 */
export const FRAME_CLS = {
  coachPhoto: "aspect-[3/4]",
  pageHero: "aspect-[16/5]",
  classCard: "aspect-[4/5]",
  classHeader: "aspect-[16/9]",
  product: "aspect-square",
  poster: "aspect-[4/5]",
  homeWorkWithUs: "aspect-[4/5]",
} satisfies Partial<Record<PhotoKind, string>>;

/** The same frames from `md` up, for a card that shows a secondary frame on smaller screens. */
export const FRAME_CLS_MD = {
  coachPhoto: "md:aspect-[3/4]",
} satisfies Partial<Record<PhotoKind, string>>;

export interface ResolveCropAspectInput {
  /** An explicit aspect wins over everything (rule 1). */
  aspect?: CropAspect;
  /** The photo kind's name (a key of `IMAGE_SPECS`); its frame gives a locked ratio (rule 2). */
  spec?: PhotoKind;
  /** Replaces the picker's list (rule 3). */
  presets?: readonly CropPreset[];
}

/** The rule's answer: a locked ratio never carries a picker; a picker always has its list and default. */
export type ResolvedCropAspect = FixedCropAspect | { mode: "select"; presets: CropPreset[]; defaultRatio: number | null };

/**
 * The ratio rule: 1. an explicit `aspect` wins; 2. otherwise a photo
 * kind with a frame gives a locked ratio; 3. otherwise the picker, Free by default.
 */
export function resolveCropAspect({ aspect, spec, presets = DEFAULT_CROP_PRESETS }: ResolveCropAspectInput): ResolvedCropAspect {
  if (aspect?.mode === "fixed") return aspect;
  if (!aspect) {
    const frame = spec ? IMAGE_SPECS[spec].aspect : null;
    if (frame) return { mode: "fixed", ratio: frame.w / frame.h, label: `${frame.w}:${frame.h}` };
  }
  return { mode: "select", presets: [...(aspect?.presets ?? presets)], defaultRatio: aspect?.defaultRatio ?? null };
}
