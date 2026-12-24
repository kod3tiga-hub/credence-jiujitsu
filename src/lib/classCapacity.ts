/**
 * Class capacity limits - one switch in Admin → Class List. A new gym has few members, so the admin can turn
 * every class's Max Capacity off at once and back on without editing each class.
 *
 * Off means every class books as capacity 0, which the whole app already reads as
 * unlimited. The database does the same through public.effective_class_capacity,
 * so a booking the page allows is never refused for
 * capacity by the server, and the other way round.
 */

/** The `site_settings` row that holds the switch ('true' / 'false'). */
export const CLASS_CAPACITY_LIMITS_KEY = "class_capacity_limits";

/** Anything but an explicit "false" keeps limits on - the safe default, as in the database. */
export const parseCapacityLimits = (value: unknown): boolean =>
  String(value ?? "").trim().toLowerCase() !== "false";

/**
 * The capacity a booking is held to: the class's own while limits are on, 0 (unlimited)
 * while they are off. Mirrors public.effective_class_capacity().
 */
export const effectiveCapacity = (capacity: number | null | undefined, limitsOn: boolean): number =>
  limitsOn ? capacity ?? 0 : 0;
