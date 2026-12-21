/**
 *  Tailwind carries the fixed greys as
 * `portal-*`; this module holds the values that are chosen at runtime (a belt's colour, a
 * status tone, a session's class kind).
 */

import {
  BELT_BAR_HEX,
  BELT_COLOR_ORDER,
  beltBackground,
  beltBar,
  beltBase,
  beltName as beltColorName,
  normalizeBelt,
  type BeltBase,
  type BeltColor,
} from "@/lib/beltUtils";

export const ACCENT = "#8db097";

export interface Tone {
  c: string;
  bg: string;
  bd: string;
}

/**
 * Colours of a portal tag that is **not** a status (`Tag` in `PortalUI.tsx`): a class format,
 * an audience, a count, "You teach". A status takes its tone from `src/lib/statusTone.ts`
 * through `Chip` / `StatusChip` - colour = who acts next - and sage is never one.
 */
export const TAG_TONE: Record<"plain" | "accent", Tone> = {
  plain: { c: "#d9d9d9", bg: "rgba(255,255,255,.06)", bd: "rgba(255,255,255,.12)" },
  accent: { c: ACCENT, bg: "rgba(141,176,151,.10)", bd: "rgba(141,176,151,.30)" },
};

/**
 * Belt colours for rings, belt bars and journey swatches. A belt colour is rank, never status:
 * black is drawn black (with a light outline on the dark canvas, see `beltLook`), never grey,
 * which would read the same as "no belt".
 */
const DESIGN_BASE_HEX: Record<BeltBase, string> = {
  white: "#e5e5e5",
  grey: "#9e9e9e",
  yellow: "#d4b43c",
  orange: "#d9822b",
  green: "#4f8a4f",
  blue: "#3b6fb0",
  purple: "#7c5cb0",
  brown: "#7a5230",
  black: "#141414",
};

/** A bar belt (Grey/White …) is its plain colour here; the lengthwise stripe is added by `beltLook().background`. */
export const DESIGN_BELT_HEX = Object.fromEntries(
  BELT_COLOR_ORDER.map((c) => [c, DESIGN_BASE_HEX[beltBase(c)]]),
) as Record<BeltColor, string>;

/** The ring colour of a black belt; `PortalAvatar` adds a light hairline outside it. */
export const BLACK_BELT_RING = DESIGN_BELT_HEX.black;
/** No belt recorded: no ring at all, so it can never pass for a black belt. */
export const NO_BELT_RING = "transparent";
/** The outline that keeps black visible on the portal's near-black surfaces. */
export const BLACK_BELT_EDGE = "#8a8a8a";
/** The red bar of a black belt, where the stripes go. */
export const BLACK_BELT_TAB = "#b3261e";

/** Ring colour for a person's avatar (`NO_BELT_RING` without a belt). */
export function beltRingColor(belt: string | null | undefined): string {
  return belt ? DESIGN_BELT_HEX[normalizeBelt(belt)] : NO_BELT_RING;
}

export interface BeltLook {
  /** Fill of a bar or swatch. */
  fill: string;
  /** Its border: the light outline for black, a dashed grey for no belt, else the fill. */
  edge: string;
  /** The stripe bar: red on a black belt, black on every other. */
  tab: string;
  dashed: boolean;
  /** Colour of the lengthwise middle stripe of an IBJJF kids bar belt (Grey/White …); null on a solid belt. */
  stripe: string | null;
  /** `fill` with that stripe as a CSS background - for a div; an SVG draws `stripe` itself. */
  background: string;
}

/** How a belt is drawn as a bar or swatch - the one place that knows black and "none". */
export function beltLook(belt: string | null | undefined): BeltLook {
  if (!belt) return { fill: "transparent", edge: "#5c5c5c", tab: "#111111", dashed: true, stripe: null, background: "transparent" };
  const c = normalizeBelt(belt);
  if (c === "black") {
    return { fill: BLACK_BELT_RING, edge: BLACK_BELT_EDGE, tab: BLACK_BELT_TAB, dashed: false, stripe: null, background: BLACK_BELT_RING };
  }
  const bar = beltBar(c);
  return {
    fill: DESIGN_BELT_HEX[c],
    edge: DESIGN_BELT_HEX[c],
    tab: "#111111",
    dashed: false,
    stripe: bar ? BELT_BAR_HEX[bar] : null,
    background: beltBackground(c, DESIGN_BELT_HEX),
  };
}

/** Inline style for a belt swatch (journey dots, the belt chip next to a belt name). */
export function beltSwatchStyle(belt: string | null | undefined): { background: string; border: string } {
  const l = beltLook(belt);
  return { background: l.background, border: `1px ${l.dashed ? "dashed" : "solid"} ${l.edge}` };
}

/**
 * The avatar ring as a box-shadow: the belt colour, plus a light hairline outside a black
 * belt. `undefined` when there is no belt (no ring).
 */
export function beltRingShadow(ring: string | null | undefined, width = 2): string | undefined {
  if (!ring || ring === NO_BELT_RING) return undefined;
  if (ring === BLACK_BELT_RING) return `0 0 0 ${width}px ${ring}, 0 0 0 ${width + 1}px ${BLACK_BELT_EDGE}`;
  return `0 0 0 ${width}px ${ring}`;
}

/** "White Belt" - the belt alone. */
export function beltName(belt: string | null | undefined): string {
  if (!belt) return "No Belt Yet";
  return `${beltColorName(normalizeBelt(belt))} Belt`;
}

/** "White Belt · 2 Stripes" (stripes omitted at zero). */
export function beltWithStripes(belt: string | null | undefined, stripes: number | null | undefined): string {
  if (!belt) return "No Belt Yet";
  const s = stripes ?? 0;
  return s > 0 ? `${beltName(belt)} · ${s} ${s === 1 ? "Stripe" : "Stripes"}` : beltName(belt);
}

/**
 * Another member's belt as their privacy allows: the profile RPCs send `null` when the belt
 * is hidden from the viewer (users always have a belt), `undefined` while it is loading.
 */
export function sharedBelt(belt: string | null | undefined, stripes: number | null | undefined): string {
  if (belt === null) return "Belt hidden";
  return belt ? beltWithStripes(belt, stripes) : "";
}

export type ClassPhoto = "gi" | "nogi" | "kids" | "openmat";

/**
 * A session's class kind - Gi, No-Gi, Kids or Open Mat - for the filters and labels. The
 * design picks by class name; the app has the real category (`classes.category`) and the
 * slot's Gi/No-Gi format, so those win, and the name is only the fallback for an open
 * special class with no class behind it. (The photo itself is the class's own image.)
 */
export function classPhotoFor(input: {
  category?: string | null;
  trainingFormat?: string | null;
  name?: string | null;
}): ClassPhoto {
  const category = (input.category || "").toLowerCase();
  const name = input.name || "";
  if (category === "kids" || /\bkids?\b/i.test(name)) return "kids";
  if (category === "open" || /open mat|party/i.test(name)) return "openmat";
  const format = (input.trainingFormat || "").toLowerCase();
  if (format === "nogi" || format === "no-gi" || /no-?gi|leg ?lock/i.test(name)) return "nogi";
  return "gi";
}

/** The design's glow on a special class card. */
export const SPECIAL_GLOW = "0 0 0 1px rgba(141,176,151,.6), 0 12px 40px rgba(141,176,151,.18)";
export const CARD_SHADOW = "0 8px 24px rgba(0,0,0,.4)";
export const SPECIAL_CARD_SHADOW =
  "0 8px 24px rgba(0,0,0,.4), 0 0 0 1px rgba(141,176,151,.5), 0 10px 32px rgba(141,176,151,.14)";

/** Initials for an avatar with no photo: "Rina Hartono" → "RH". */
export function initialsOf(name: string | null | undefined): string {
  return (name || "?")
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

export function firstNameOf(name: string | null | undefined): string {
  return (name || "").trim().split(/\s+/)[0] || "";
}
