/**
 * What keeps a coach from being deleted. The counts come from the `coach_deletion_blockers` RPC;
 * `admin_delete_coach` enforces the same rule.
 */
export interface CoachDeletionBlockers {
  check_ins: number;
  schedule_slots: number;
  schedule_overrides: number;
  taught_bookings: number;
  bookings: number;
  memberships: number;
  payments: number;
  registrations: number;
  merch_orders: number;
  guardianships: number;
  staff: boolean;
  blocked: boolean;
  has_login: boolean;
}

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

/** One readable line per reason the coach cannot be deleted, teaching record first. */
export function describeCoachDeletionBlockers(b: CoachDeletionBlockers): string[] {
  const lines: string[] = [];
  if (b.check_ins > 0) lines.push(plural(b.check_ins, "teaching check-in", "teaching check-ins"));
  if (b.schedule_slots > 0) lines.push(plural(b.schedule_slots, "class schedule slot", "class schedule slots"));
  if (b.schedule_overrides > 0) lines.push(plural(b.schedule_overrides, "dated schedule entry", "dated schedule entries"));
  if (b.taught_bookings > 0) lines.push(plural(b.taught_bookings, "booking taught", "bookings taught"));
  if (b.bookings > 0) lines.push(plural(b.bookings, "class booking as a participant", "class bookings as a participant"));
  if (b.memberships > 0) lines.push(plural(b.memberships, "membership", "memberships"));
  if (b.payments > 0) lines.push(plural(b.payments, "payment", "payments"));
  if (b.registrations > 0) lines.push(plural(b.registrations, "registration", "registrations"));
  if (b.merch_orders > 0) lines.push(plural(b.merch_orders, "merchandise order", "merchandise orders"));
  if (b.guardianships > 0) lines.push(`Guardian of ${plural(b.guardianships, "member", "members")}`);
  if (b.staff) lines.push("The login is also a staff account");
  return lines;
}
