/**
 * Frame geometry for the photo cropper.
 *
 * Pure functions, no React and no DOM. Every rectangle is in the photo's **own pixels**,
 * so a screen resize or rotation only changes the scale and the frame stays on the same
 * part of the photo. `ratio` is width ÷ height; `null` is Free.
 */

export interface Size {
  width: number;
  height: number;
}

export interface Rect extends Size {
  x: number;
  y: number;
}

/** A pointer movement in photo pixels. */
export interface Delta {
  dx: number;
  dy: number;
}

/** The 8 handles: 4 corners and the 4 sides. */
export type Handle = "n" | "s" | "e" | "w" | "ne" | "nw" | "se" | "sw";

export interface ResizeRules {
  /** Locked ratio (width ÷ height), or `null` for Free. */
  ratio: number | null;
  /** Shortest allowed side, from `minFrameSize()`. */
  min: number;
  bounds: Size;
}

type LockedRules = ResizeRules & { ratio: number };

const clamp = (value: number, low: number, high: number) => Math.min(Math.max(value, low), high);

/** No frame side may be shorter than this, in photo pixels. */
const MIN_FRAME_PX = 64;

/** The minimum frame side for this photo: 64 px, or the photo's short side when smaller. */
export function minFrameSize(bounds: Size): number {
  return Math.min(MIN_FRAME_PX, bounds.width, bounds.height);
}

/** The largest frame of `ratio`, centred; a Free frame starts as the whole photo. */
export function initialFrame(bounds: Size, ratio: number | null): Rect {
  if (ratio == null) return { x: 0, y: 0, width: bounds.width, height: bounds.height };
  const width = Math.min(bounds.width, bounds.height * ratio);
  const height = width / ratio;
  return { x: (bounds.width - width) / 2, y: (bounds.height - height) / 2, width, height };
}

/** Moves the frame by `delta`, kept inside the photo. */
export function moveFrame(frame: Rect, delta: Delta, bounds: Size): Rect {
  return {
    ...frame,
    x: clamp(frame.x + delta.dx, 0, Math.max(0, bounds.width - frame.width)),
    y: clamp(frame.y + delta.dy, 0, Math.max(0, bounds.height - frame.height)),
  };
}

/** Which way a handle pulls on one axis: +1 = right/down, −1 = left/up, 0 = not at all. */
type Pull = -1 | 0 | 1;

function pullOf(handle: Handle): { x: Pull; y: Pull } {
  return {
    x: handle.includes("e") ? 1 : handle.includes("w") ? -1 : 0,
    y: handle.includes("s") ? 1 : handle.includes("n") ? -1 : 0,
  };
}

/**
 * On each axis a locked frame grows away from a pinned point: the opposite edge when that
 * axis is pulled, its centre when it is not. `room` is how large it may grow from there
 * inside `limit`; `place` is where it then starts.
 */
const AXIS: Record<Pull, {
  pin: (start: number, size: number) => number;
  room: (pin: number, limit: number) => number;
  place: (pin: number, size: number) => number;
}> = {
  1: { pin: (start) => start, room: (pin, limit) => limit - pin, place: (pin) => pin },
  "-1": { pin: (start, size) => start + size, room: (pin) => pin, place: (pin, size) => pin - size },
  0: {
    pin: (start, size) => start + size / 2,
    room: (pin, limit) => 2 * Math.min(pin, limit - pin),
    place: (pin, size) => pin - size / 2,
  },
};

/**
 * A locked frame's width: as `wanted`, but small enough to fit the room and with its short
 * side at least `min` - unless the photo has no room for that (the fit always wins).
 */
function lockedWidth(wanted: number, { ratio, min }: LockedRules, roomWidth: number, roomHeight: number): number {
  const max = Math.min(roomWidth, roomHeight * ratio);
  return clamp(wanted, Math.min(Math.max(min, min * ratio), max), max);
}

/**
 * Resizes `frame` by dragging `handle` by `delta` (photo pixels, measured from the start
 * of the drag, so pass the frame as it was when the drag began). Free: the dragged edges
 * follow the pointer. Locked: a corner drag anchors on the opposite corner, a side drag
 * keeps the centre on the other axis. The frame always stays inside the photo and above `min`.
 */
export function resizeFrame(frame: Rect, handle: Handle, delta: Delta, rules: ResizeRules): Rect {
  if (rules.ratio != null) return resizeLocked(frame, handle, delta, rules as LockedRules);
  const { bounds, min } = rules;
  const pull = pullOf(handle);
  const minW = Math.min(min, bounds.width);
  const minH = Math.min(min, bounds.height);
  let left = frame.x;
  let top = frame.y;
  let right = frame.x + frame.width;
  let bottom = frame.y + frame.height;
  if (pull.x === -1) left = clamp(left + delta.dx, 0, right - minW);
  if (pull.x === 1) right = clamp(right + delta.dx, left + minW, bounds.width);
  if (pull.y === -1) top = clamp(top + delta.dy, 0, bottom - minH);
  if (pull.y === 1) bottom = clamp(bottom + delta.dy, top + minH, bounds.height);
  return { x: left, y: top, width: right - left, height: bottom - top };
}

function resizeLocked(frame: Rect, handle: Handle, delta: Delta, rules: LockedRules): Rect {
  const { ratio, bounds } = rules;
  const pull = pullOf(handle);
  const axisX = AXIS[pull.x];
  const axisY = AXIS[pull.y];
  const pinX = axisX.pin(frame.x, frame.width);
  const pinY = axisY.pin(frame.y, frame.height);
  const growX = pull.x * delta.dx;
  const growY = pull.y * delta.dy;
  // A side follows the pointer straight; a corner follows it along the frame's diagonal
  // (the pointer's movement projected onto (ratio, 1)), so pulling inward always shrinks.
  const grow = !pull.y ? growX : !pull.x ? growY * ratio : ((growX * ratio + growY) * ratio) / (ratio * ratio + 1);
  const width = lockedWidth(frame.width + grow, rules, axisX.room(pinX, bounds.width), axisY.room(pinY, bounds.height));
  const height = width / ratio;
  return { x: axisX.place(pinX, width), y: axisY.place(pinY, height), width, height };
}

export type ArrowKey = "ArrowUp" | "ArrowDown" | "ArrowLeft" | "ArrowRight";

const ARROWS: Record<ArrowKey, Delta> = {
  ArrowUp: { dx: 0, dy: -1 },
  ArrowDown: { dx: 0, dy: 1 },
  ArrowLeft: { dx: -1, dy: 0 },
  ArrowRight: { dx: 1, dy: 0 },
};

/**
 * Keyboard control: an arrow moves the frame by `step` photo pixels.
 * With Shift it resizes instead - right/down grow it, left/up shrink it - around the
 * frame's centre, sliding back inside the photo at an edge, so the key always does
 * something while the photo has room. A locked ratio is kept.
 */
export function nudgeFrame(frame: Rect, key: ArrowKey, shift: boolean, rules: ResizeRules & { step: number }): Rect {
  const { dx, dy } = ARROWS[key];
  const { bounds, min, ratio, step } = rules;
  if (!shift) return moveFrame(frame, { dx: dx * step, dy: dy * step }, bounds);
  const grow = (dx || dy) * step;
  let width: number;
  let height: number;
  if (ratio != null) {
    width = lockedWidth(frame.width + (dx ? grow : grow * ratio), rules as LockedRules, bounds.width, bounds.height);
    height = width / ratio;
  } else {
    width = dx ? clamp(frame.width + grow, Math.min(min, bounds.width), bounds.width) : frame.width;
    height = dy ? clamp(frame.height + grow, Math.min(min, bounds.height), bounds.height) : frame.height;
  }
  const centred = { x: frame.x + (frame.width - width) / 2, y: frame.y + (frame.height - height) / 2, width, height };
  return moveFrame(centred, { dx: 0, dy: 0 }, bounds);
}

/** Photo pixels → screen pixels; `scale` is the shown photo's width ÷ its own width. */
export function toScreen(rect: Rect, scale: number): Rect {
  return { x: rect.x * scale, y: rect.y * scale, width: rect.width * scale, height: rect.height * scale };
}

/** Screen pixels → photo pixels; the inverse of `toScreen()`. */
export function toPhoto(rect: Rect, scale: number): Rect {
  return { x: rect.x / scale, y: rect.y / scale, width: rect.width / scale, height: rect.height / scale };
}
