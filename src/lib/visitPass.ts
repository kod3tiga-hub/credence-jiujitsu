/**
 * How the admin screens word a Visit Pass. Staff count in **credits** (only the admin side says credits). One rule for the Packages page, Grant, Record payment,
 * Member Detail, Members list and Book Members, so the same pass never reads two ways.
 */

import { formatDate } from "@/lib/format";
import { estimatedEndDate } from "@/lib/invoiceStatus";
import { isVisitPass } from "@/lib/membershipStatus";

/** The part of a plan that says what a Visit Pass gives: its credits and how long it stays valid. */
export interface VisitPassTerms {
  plan_type?: string | null;
  booking_limit?: number | null;
  duration_days?: number | null;
  duration_months?: number | null;
}

export const creditsText = (n: number): string => `${n} ${n === 1 ? "credit" : "credits"}`;

/** "30 days", "1 month", or "No end date" - validity is days OR months, never both; none = unlimited. */
export function validityText(plan: VisitPassTerms): string {
  if (plan.duration_days) return `${plan.duration_days} ${plan.duration_days === 1 ? "day" : "days"}`;
  if (plan.duration_months) return `${plan.duration_months} ${plan.duration_months === 1 ? "month" : "months"}`;
  return "No end date";
}

/** "2 credits · 30 days" - a pass as the package list and the pickers name it. */
export function visitPassTermsText(plan: VisitPassTerms): string {
  return `${creditsText(plan.booking_limit ?? 1)} · ${validityText(plan)}`;
}

/**
 * What a grant or a desk payment gives, said to the admin afterwards: "2 credits · valid until Dec 2, 2026".
 * The end date is the one `plan_end_date()` will write (start + the plan's validity). Null for a package
 * counted by time, which says nothing new.
 */
export function visitPassResultLine(plan: VisitPassTerms, startYmd: string): string | null {
  if (!isVisitPass(plan)) return null;
  const credits = creditsText(plan.booking_limit ?? 1);
  const end = estimatedEndDate(startYmd, plan.plan_type, plan.duration_months, plan.duration_days);
  return end ? `${credits} · valid until ${formatDate(end)}` : `${credits} · no end date`;
}

/** A package a member holds, as the member screens list it. */
export interface HeldPackage {
  name?: string | null;
  plan_type?: string | null;
  bookings_remaining?: number | null;
  end_date?: string | null;
}

/** "2 credits left · until Dec 2, 2026" for a Visit Pass, "until Dec 5, 2026" for a monthly one (no name). */
export function heldPackageDetail(held: HeldPackage): string {
  const until = held.end_date ? `until ${formatDate(held.end_date)}` : null;
  if (!isVisitPass(held)) return until ?? "no end date";
  const left = `${creditsText(held.bookings_remaining ?? 0)} left`;
  return until ? `${left} · ${until}` : `${left} · no end date`;
}

/** "Open Mat Pass · 2 credits left · until Dec 2, 2026". */
export function heldPackageText(held: HeldPackage): string {
  return `${held.name || "Package"} · ${heldPackageDetail(held)}`;
}

/** "All classes", "Open Mat", "Open Mat, Gi Class" or "3 classes" - the classes a package opens. */
export function classesText(classAccess: unknown, classes: ReadonlyArray<{ id: string; name: string }>): string {
  const ids = Array.isArray(classAccess) ? classAccess.map(String) : [];
  if (ids.length === 0) return "All classes";
  const names = ids.map((id) => classes.find((c) => c.id === id)?.name).filter((name): name is string => Boolean(name));
  if (names.length === 0) return `${ids.length} ${ids.length === 1 ? "class" : "classes"}`;
  return names.length <= 2 ? names.join(", ") : `${names.length} classes`;
}
