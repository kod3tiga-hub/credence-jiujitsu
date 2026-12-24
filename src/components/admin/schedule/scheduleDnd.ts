import {
  KeyboardSensor, PointerSensor, pointerWithin, useSensor, useSensors, type CollisionDetection,
} from "@dnd-kit/core";
import { CARD_DROP_PREFIX, CHIP_PREFIX } from "./chipDrop";

/** How far the pointer must move before a press becomes a drag. */
export const DRAG_START_DISTANCE_PX = 6;

/**
 * The page's one drag context covers the chip bar and the grid: a chip and a card share it. A drag
 * starts only once the pointer has moved a few pixels; without that every press starts a drag, and a
 * double-click lands on the drag ghost instead of opening Bookings. The same distance lets a chip be
 * clicked to filter and dragged to set.
 */
export function useScheduleSensors() {
  return useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: DRAG_START_DISTANCE_PX } }),
    useSensor(KeyboardSensor),
  );
}

/**
 * A card is dragged onto a cell; a chip onto a card. Both are under the pointer at once (the card
 * sits in its cell), so a chip prefers the card and a card never sees the card targets.
 */
export const scheduleCollision: CollisionDetection = (args) => {
  const hits = pointerWithin(args);
  const isCard = (id: unknown) => String(id).startsWith(CARD_DROP_PREFIX);
  if (!String(args.active.id).startsWith(CHIP_PREFIX)) return hits.filter((hit) => !isCard(hit.id));
  const cards = hits.filter((hit) => isCard(hit.id));
  return cards.length > 0 ? cards : hits;
};
