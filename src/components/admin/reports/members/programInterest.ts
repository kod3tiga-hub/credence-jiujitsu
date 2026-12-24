/**
 * SIGNED UP FOR vs TRAINS IN (Members report) - what members chose for "Which class are you
 * registering for?" (`program_interest`) against what they actually book.
 *
 * Per answer: how many members, how many have booked any class, how many have booked the class they
 * chose (a class answer only), and the class this group most often trains in - each member counts
 * for their own most-booked class. A wide gap between "chose" and "booked it" means the timetable
 * or the level does not fit what people came for. Pure.
 */
import { PROGRAM_DROP_IN, PROGRAM_PRIVATE } from "@/lib/memberProfileFields";
import { UNKNOWN_KEY } from "./memberBreakdown";

export interface ProgramRow {
  /** A class id, `drop_in`, `private`, or UNKNOWN_KEY. */
  key: string;
  label: string;
  members: number;
  bookedAny: number;
  bookedAnyRate: number | null;
  /** Booked the class they chose; null for Drop-in, Private and Not answered. */
  bookedChosen: number | null;
  bookedChosenRate: number | null;
  /** The class most of this group trains in most, and how many members that is. */
  mostlyIn: { classId: string; label: string; members: number } | null;
}

export interface ProgramMember {
  id: string;
  program_interest?: string | null;
}

const rate = (part: number, whole: number) => (whole > 0 ? (part / whole) * 100 : null);

/** The class a member booked most (ties: the first in `byClass` order). */
export function topClassOf(counts: ReadonlyMap<string, number> | undefined): string | null {
  let best: string | null = null;
  let most = 0;
  counts?.forEach((n, id) => {
    if (n > most) { best = id; most = n; }
  });
  return best;
}

export function programInterestRows(
  members: ReadonlyArray<ProgramMember>,
  bookings: { booked: ReadonlySet<string>; byClass: ReadonlyMap<string, ReadonlyMap<string, number>> },
  labelOf: (program: string) => string,
): ProgramRow[] {
  type Acc = { members: number; bookedAny: number; bookedChosen: number; tops: Map<string, number> };
  const groups = new Map<string, Acc>();
  for (const m of members) {
    const key = m.program_interest || UNKNOWN_KEY;
    const acc = groups.get(key) ?? { members: 0, bookedAny: 0, bookedChosen: 0, tops: new Map() };
    acc.members += 1;
    if (bookings.booked.has(m.id)) acc.bookedAny += 1;
    const counts = bookings.byClass.get(m.id);
    if (counts?.has(key)) acc.bookedChosen += 1;
    const top = topClassOf(counts);
    if (top) acc.tops.set(top, (acc.tops.get(top) ?? 0) + 1);
    groups.set(key, acc);
  }

  const isClass = (k: string) => k !== UNKNOWN_KEY && k !== PROGRAM_DROP_IN && k !== PROGRAM_PRIVATE;
  return [...groups.entries()]
    .map(([key, a]): ProgramRow => {
      const topId = topClassOf(a.tops);
      return {
        key,
        label: labelOf(key),
        members: a.members,
        bookedAny: a.bookedAny,
        bookedAnyRate: rate(a.bookedAny, a.members),
        bookedChosen: isClass(key) ? a.bookedChosen : null,
        bookedChosenRate: isClass(key) ? rate(a.bookedChosen, a.members) : null,
        mostlyIn: topId ? { classId: topId, label: labelOf(topId), members: a.tops.get(topId) ?? 0 } : null,
      };
    })
    .sort((a, b) =>
      Number(a.key === UNKNOWN_KEY) - Number(b.key === UNKNOWN_KEY)
      || b.members - a.members
      || a.label.localeCompare(b.label));
}

/**
 * "6 members registered for All Level, but only 2 have booked it - 3 mostly train in Beginner."
 * Spoken for the biggest class answer of at least `minMembers` whose take-up is under half.
 */
export function programInterestInsight(rows: ReadonlyArray<ProgramRow>, minMembers = 4): string | null {
  const gap = rows.find((r) => r.bookedChosen != null && r.members >= minMembers && (r.bookedChosenRate ?? 0) < 50);
  if (!gap) return null;
  const elsewhere = gap.mostlyIn && gap.mostlyIn.classId !== gap.key ? ` — ${gap.mostlyIn.members} mostly train in ${gap.mostlyIn.label}` : "";
  return `${gap.members} members registered for ${gap.label}, but only ${gap.bookedChosen} ${gap.bookedChosen === 1 ? "has" : "have"} booked it${elsewhere}.`;
}
