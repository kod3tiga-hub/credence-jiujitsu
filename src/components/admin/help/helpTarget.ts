/**
 * Finding a part of the page by its `data-help` value - shared by the walkthrough
 * (`AdminGuide`) and the one-time flash that opens a Guide at its part (`HelpPartFlash`).
 */

/** Where the red box sits around an element, in viewport pixels. */
export interface Spot {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Room between the element and the red box. */
const PAD = 6;

/**
 * **Parts the viewer hid**: a page keeps them mounted inside an
 * element carrying `HIDDEN_PARTS_ATTR`, listing in `HIDDEN_ANCHORS_ATTR` every anchor those parts
 * can draw (a list that is empty today included) and in `HIDDEN_LINE_ATTR` what to say. A
 * walkthrough step over one of them then says it was hidden, instead of "not on the screen".
 */
export const HIDDEN_PARTS_ATTR = "data-help-hidden-parts";
export const HIDDEN_ANCHORS_ATTR = "data-help-hidden-anchors";
export const HIDDEN_LINE_ATTR = "data-help-hidden-line";

const insideHiddenPart = (el: Element) => !!el.closest(`[${HIDDEN_PARTS_ATTR}]`);

/** The page's line for a step over `data-help="<key>"` when the viewer hid that part; else null. */
export function hiddenPartLine(key: string): string | null {
  for (const box of Array.from(document.querySelectorAll<HTMLElement>(`[${HIDDEN_PARTS_ATTR}]`))) {
    const listed = (box.getAttribute(HIDDEN_ANCHORS_ATTR) ?? "").split(/\s+/).includes(key);
    if (listed || box.querySelector(`[data-help="${key}"]`)) {
      return box.getAttribute(HIDDEN_LINE_ATTR) || "You hid this part of the page.";
    }
  }
  return null;
}

/** The first visible element with `data-help="<key>"`, preferring one the admin can use. */
export function findHelpTarget(key: string): HTMLElement | null {
  const visible = Array.from(document.querySelectorAll<HTMLElement>(`[data-help="${key}"]`)).filter((el) => {
    if (insideHiddenPart(el)) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  });
  // Prefer one the admin can actually use (a row whose check-in is open over a greyed-out one).
  const usable = visible.find((el) => !(el as HTMLButtonElement).disabled && !el.hasAttribute("data-disabled"));
  return usable ?? visible[0] ?? null;
}

/** The red box's place around `el` right now. */
export function spotAround(el: HTMLElement): Spot {
  const r = el.getBoundingClientRect();
  return { x: r.left - PAD, y: r.top - PAD, w: r.width + PAD * 2, h: r.height + PAD * 2 };
}

/**
 * Scrolls `el` to the middle of the screen unless it already sits clear of the edges - a glide,
 * or a jump under reduced motion.
 */
export function bringIntoView(el: HTMLElement) {
  const r = el.getBoundingClientRect();
  if (r.top >= 80 && r.bottom <= window.innerHeight - 80) return;
  const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  el.scrollIntoView({ block: "center", behavior: reduced ? "auto" : "smooth" });
}

export const sameSpot = (a: Spot | null, b: Spot) => !!a && a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h;
