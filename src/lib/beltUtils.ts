import { ADULT_MIN_AGE, getAgeFromDob, getAgeOnDate, isChild } from "@/lib/agePolicy";

// The belts, in rank order. The bar is a lengthwise stripe through the middle of the belt. Adults:
// White, Blue, Purple, Brown, Black.
//
// The stored key of a bar belt is `<colour>_<bar>` (`grey_white` = Grey/White). A solid kids colour
// (`grey`, `yellow`, `orange`, `green`) is the solid IBJJF belt - Grey stays Grey, not Grey/White.
export type BeltColor =
  | 'white'
  | 'grey_white' | 'grey' | 'grey_black'
  | 'yellow_white' | 'yellow' | 'yellow_black'
  | 'orange_white' | 'orange' | 'orange_black'
  | 'green_white' | 'green' | 'green_black'
  | 'blue' | 'purple' | 'brown' | 'black';

/** Backward-compat alias */
export type BeltKey = BeltColor;

/** The nine plain colours a bar belt is a variant of - a competition division is one of these. */
export type BeltBase =
  | 'white' | 'grey' | 'yellow' | 'orange' | 'green'
  | 'blue' | 'purple' | 'brown' | 'black';

export type BeltBar = 'white' | 'black';

interface BeltMeta {
  label: string;
  base: BeltBase;
  /** The lengthwise middle stripe of an IBJJF kids bar belt; null on a solid belt. */
  bar: BeltBar | null;
  /** Youngest age (whole years) that may wear it: IBJJF for the kids belts, 16 for adults. */
  minAge: number;
  kids: boolean;
  adult: boolean;
}

const kidsBelt = (base: BeltBase, bar: BeltBar | null, minAge: number): BeltMeta => ({
  label: bar ? `${base.charAt(0).toUpperCase()}${base.slice(1)}/${bar.charAt(0).toUpperCase()}${bar.slice(1)}` : `${base.charAt(0).toUpperCase()}${base.slice(1)}`,
  base, bar, minAge, kids: true, adult: false,
});
const adultBelt = (base: BeltBase): BeltMeta => ({
  label: `${base.charAt(0).toUpperCase()}${base.slice(1)}`,
  base, bar: null, minAge: ADULT_MIN_AGE, kids: false, adult: true,
});

/** Everything the app knows about a belt, in rank order. The one definition - never a new colour map. */
export const BELT_META: Record<BeltColor, BeltMeta> = {
  // White is both the first kids belt and the first adult belt; anyone may start on it.
  white:        { ...kidsBelt('white', null, 0), adult: true },
  grey_white:   kidsBelt('grey', 'white', 4),
  grey:         kidsBelt('grey', null, 4),
  grey_black:   kidsBelt('grey', 'black', 4),
  yellow_white: kidsBelt('yellow', 'white', 7),
  yellow:       kidsBelt('yellow', null, 7),
  yellow_black: kidsBelt('yellow', 'black', 7),
  orange_white: kidsBelt('orange', 'white', 10),
  orange:       kidsBelt('orange', null, 10),
  orange_black: kidsBelt('orange', 'black', 10),
  green_white:  kidsBelt('green', 'white', 13),
  green:        kidsBelt('green', null, 13),
  green_black:  kidsBelt('green', 'black', 13),
  blue:         adultBelt('blue'),
  purple:       adultBelt('purple'),
  brown:        adultBelt('brown'),
  black:        adultBelt('black'),
};

/** All belts in rank order - use for filter dropdowns and sorting. */
export const BELT_COLOR_ORDER = Object.keys(BELT_META) as BeltColor[];

/** The nine plain colours in rank order - competition divisions, the Reports "by colour" views. */
export const BELT_BASE_ORDER: BeltBase[] = [
  'white', 'grey', 'yellow', 'orange', 'green', 'blue', 'purple', 'brown', 'black',
];

/** The 13 IBJJF kids belts, White first. */
export const KIDS_BELT_COLORS: BeltColor[] = BELT_COLOR_ORDER.filter((c) => BELT_META[c].kids);
/** The adult belts. White is both a kids and an adult belt. */
export const ADULT_BELT_COLORS: BeltColor[] = BELT_COLOR_ORDER.filter((c) => BELT_META[c].adult);

export const isBeltColor = (value: string): value is BeltColor => value in BELT_META;

// Colours

const BASE_HEX: Record<BeltBase, string> = {
  white:  '#FFFFFF',
  grey:   '#9E9E9E',
  yellow: '#FDD835',
  orange: '#FB8C00',
  green:  '#43A047',
  blue:   '#2E5C8A',
  purple: '#6B3FA0',
  brown:  '#6B4423',
  black:  '#1a1a1a',
};

const BASE_BADGE: Record<BeltBase, string> = {
  white:  'bg-white/20 text-white',
  grey:   'bg-gray-400/20 text-gray-300',
  yellow: 'bg-yellow-400/20 text-yellow-300',
  orange: 'bg-orange-400/20 text-orange-300',
  green:  'bg-green-500/20 text-green-400',
  blue:   'bg-blue-500/20 text-blue-400',
  purple: 'bg-purple-500/20 text-purple-400',
  brown:  'bg-amber-700/20 text-amber-600',
  black:  'bg-zinc-500/20 text-zinc-300',
};

/** The colour of a belt: a bar belt has its plain colour's hex (the bar is drawn on top - `beltBackground`). */
export const BELT_HEX = Object.fromEntries(
  BELT_COLOR_ORDER.map((c) => [c, BASE_HEX[BELT_META[c].base]]),
) as Record<BeltColor, string>;

export const BELT_BADGE = Object.fromEntries(
  BELT_COLOR_ORDER.map((c) => [c, BASE_BADGE[BELT_META[c].base]]),
) as Record<BeltColor, string>;

/** The CSS background of the small dot beside a belt's name in a table: the belt (a bar belt with its stripe), grey for none. */
export function beltDotBackground(belt: string | null | undefined): string {
  const b = (belt ?? '').trim().toLowerCase();
  if (!b || b === 'no_belt' || b.includes('no belt')) return '#6b7280';
  return beltBackground(normalizeBelt(belt));
}

/** The colour of the lengthwise stripe on a bar belt. */
export const BELT_BAR_HEX: Record<BeltBar, string> = { white: '#FFFFFF', black: '#111111' };

/** The plain colour of a belt: Grey/White, Grey and Grey/Black are all Grey. */
export function beltBase(color: BeltColor): BeltBase {
  return BELT_META[color].base;
}

/** The bar of a belt, or null on a solid one. */
export function beltBar(color: BeltColor): BeltBar | null {
  return BELT_META[color].bar;
}

/**
 * A CSS `background` for a belt: its colour, with the lengthwise middle stripe on a bar belt.
 * `hexes` lets a surface with its own palette (the portal's `DESIGN_BELT_HEX`) draw the same
 * belt in its own colours; the stripe stays white / black.
 */
export function beltBackground(
  color: BeltColor,
  hexes: Record<BeltColor, string> = BELT_HEX,
): string {
  const fill = hexes[color];
  const bar = BELT_META[color].bar;
  if (!bar) return fill;
  const stripe = BELT_BAR_HEX[bar];
  return `linear-gradient(to bottom, ${fill} 0 33%, ${stripe} 33% 67%, ${fill} 67% 100%)`;
}

// Select option helpers

/** "Grey/White", "Blue" - the belt's own name, no "Belt". */
export function beltName(color: BeltColor): string {
  return BELT_META[color].label;
}

export const BELT_COLOR_OPTIONS = BELT_COLOR_ORDER.map((c) => ({
  value: c,
  label: beltName(c),
}));

export const BELT_STRIPE_OPTIONS = [
  { value: 0, label: 'No Stripes' },
  { value: 1, label: '1 Stripe' },
  { value: 2, label: '2 Stripes' },
  { value: 3, label: '3 Stripes' },
  { value: 4, label: '4 Stripes' },
];

// Normalization

/** Bar belts first, white last: "grey_white" must read as Grey/White, never as the White it contains. */
const MATCH_ORDER: BeltColor[] = [
  ...BELT_COLOR_ORDER.filter((c) => BELT_META[c].bar),
  ...BELT_COLOR_ORDER.filter((c) => !BELT_META[c].bar && c !== 'white'),
  'white',
];

export function normalizeBelt(belt: string | null | undefined): BeltKey {
  // "Grey/White", "grey-white", "grey white belt" → "grey_white"
  const b = (belt ?? '').toLowerCase().trim().replace(/[\s/-]+/g, '_').replace(/_belt$/, '');
  if (isBeltColor(b)) return b;
  for (const k of MATCH_ORDER) {
    if (b.startsWith(k + '_')) return k;
  }
  // fallback: partial match
  for (const k of MATCH_ORDER) {
    if (b.includes(k)) return k;
  }
  return 'white';
}

/**
 * The belt a free-text cell names ("Grey/White", "grey - black", "gray", "Blue belt"), or null.
 * A bar belt is read before the colour it contains, White last.
 */
export function findBeltInText(text: string | null | undefined): BeltColor | null {
  const s = (text ?? '').toLowerCase().replace(/\bgray\b/g, 'grey').replace(/[\s/-]+/g, '_');
  return MATCH_ORDER.find((k) => s.includes(k)) ?? null;
}

/** Human-readable label from separate DB columns */
export function beltDisplayLabel(
  beltRank: string | null | undefined,
  stripes?: number | null,
): string {
  if (!beltRank) return 'No Belt';
  const colorLabel = beltName(normalizeBelt(beltRank));
  const s = stripes ?? 0;
  return s > 0
    ? `${colorLabel} Belt · ${s} ${s === 1 ? 'Stripe' : 'Stripes'}`
    : `${colorLabel} Belt`;
}

/** Compact label for table cells: "White · 2" or "White" for 0 stripes */
export function beltCompactLabel(
  beltRank: string | null | undefined,
  stripes?: number | null,
): string {
  if (!beltRank) return 'No belt';
  const colorLabel = beltName(normalizeBelt(beltRank));
  const s = stripes ?? 0;
  return s > 0 ? `${colorLabel} · ${s}` : colorLabel;
}

// Promotion helper

/** Numeric rank for sorting (lower = lower rank) */
export function beltSortKey(
  beltRank: string | null | undefined,
  stripes: number | null | undefined,
): number {
  const colorIdx = BELT_COLOR_ORDER.indexOf(normalizeBelt(beltRank));
  return colorIdx * 5 + (stripes ?? 0);
}

export type BeltChangeKind = 'same' | 'promotion' | 'correction';

/**
 * What saving `to` over `from` means: a higher belt is a
 * promotion (one history row, one notification, however many steps it jumps), a lower belt
 * is a correction (no history row, no notification), the same belt changes nothing.
 *
 * A kids belt to an adult White belt is a promotion: at 16 a child leaves the kids system, and
 * White comes first in the order only because it is both systems' first belt.
 */
export function beltChangeKind(
  from: { belt_rank: string | null | undefined; belt_stripes: number | null | undefined },
  to: { belt_rank: string | null | undefined; belt_stripes: number | null | undefined },
): BeltChangeKind {
  const a = beltSortKey(from.belt_rank, from.belt_stripes);
  const b = beltSortKey(to.belt_rank, to.belt_stripes);
  if (b === a) return 'same';
  if (isKidsOnlyBelt(normalizeBelt(from.belt_rank)) && normalizeBelt(to.belt_rank) === 'white') return 'promotion';
  return b > a ? 'promotion' : 'correction';
}

// Belts and age (IBJJF)

/** A kids belt that is not White: only for under 16. */
export function isKidsOnlyBelt(color: BeltColor): boolean {
  return BELT_META[color].kids && !BELT_META[color].adult;
}

/** The youngest age that may wear the belt (whole years): Grey 4, Yellow 7, Orange 10, Green 13, adult belts 16. */
export function beltMinAge(color: BeltColor): number {
  return BELT_META[color].minAge;
}

/** Whether a belt fits a person of this age: no adult belt under 16, the IBJJF minimum for each kids belt, no kids belt from 16. */
export function beltFitsAge(color: BeltColor, age: number): boolean {
  const m = BELT_META[color];
  if (color === 'white') return true;
  if (age < m.minAge) return false;
  return !(m.kids && age >= ADULT_MIN_AGE);
}

/**
 * The reason a belt does not fit a person, in the words the database uses (the trigger on
 * `users` / `members` raises the same sentence), or
 * null when it fits. `isChildMember` is for a child with no date of birth on file: their
 * belt cannot be checked, so only White is allowed until it is filled.
 */
export function beltFitRefusal(
  belt: string | null | undefined,
  dateOfBirth: string | null | undefined,
  opts: { name?: string | null; isChildMember?: boolean; onYmd?: string } = {},
): string | null {
  const color = normalizeBelt(belt);
  if (color === 'white') return null;
  const who = (opts.name || '').trim() || 'This person';
  const age = opts.onYmd ? getAgeOnDate(dateOfBirth, opts.onYmd) : getAgeFromDob(dateOfBirth);
  if (age === null) {
    return opts.isChildMember ? `Add the date of birth of ${who} first: a belt is checked against age.` : null;
  }
  const m = BELT_META[color];
  if (m.kids && age >= ADULT_MIN_AGE) {
    return `${who} is ${age}. Kids belts are for under ${ADULT_MIN_AGE}: choose an adult belt.`;
  }
  if (m.adult && age < ADULT_MIN_AGE) {
    return `${who} is ${age}. Blue, Purple, Brown and Black belts start at age ${ADULT_MIN_AGE}.`;
  }
  if (age < m.minAge) {
    const family = m.base.charAt(0).toUpperCase() + m.base.slice(1);
    return `${who} is ${age}. ${family} belts start at age ${m.minAge}.`;
  }
  return null;
}

// Division-aware belts (kids vs adults)

export type BeltDivision = 'kids' | 'adult';

/**
 * Belt division for a member. Kids program (under the adult cutoff) uses the kids belt set;
 * everyone else uses adult belts. A known birth date decides it.
 */
export function beltDivisionForMemberType(
  memberType: string | null | undefined,
  dateOfBirth?: string | null,
): BeltDivision {
  if (getAgeFromDob(dateOfBirth) !== null) return beltDivisionForAge(dateOfBirth);
  return (memberType || '').toLowerCase() === 'child' ? 'kids' : 'adult';
}

/** Belt division for an account, by age (agePolicy): a known minor under ADULT_MIN_AGE
 *  trains in the kids division; everyone else - unknown age included - in the adult one. */
export function beltDivisionForAge(dateOfBirth: string | null | undefined): BeltDivision {
  return isChild(dateOfBirth) ? 'kids' : 'adult';
}

/** The belt colors valid for a division, in rank order. */
export function beltColorsForDivision(division: BeltDivision): BeltColor[] {
  return division === 'kids' ? KIDS_BELT_COLORS : ADULT_BELT_COLORS;
}

/**
 * The belts a picker offers one person: their division's belts that fit their age (no adult belt
 * under 16, the IBJJF minimum age of each kids belt). A child with no date of birth is offered
 * White only until it is filled. Pass `keep` to keep the belt they hold in the list.
 */
export function beltColorsForPerson(
  person: { dateOfBirth?: string | null; memberType?: string | null },
  keep?: string | null,
): BeltColor[] {
  const division = beltDivisionForMemberType(person.memberType, person.dateOfBirth);
  const age = getAgeFromDob(person.dateOfBirth);
  const fits = beltColorsForDivision(division).filter((c) =>
    age === null ? (division === 'kids' ? c === 'white' : true) : beltFitsAge(c, age),
  );
  const held = keep ? normalizeBelt(keep) : null;
  return held && !fits.includes(held) ? BELT_COLOR_ORDER.filter((c) => c === held || fits.includes(c)) : fits;
}

/** Select options (value/label) for a list of belts. */
export function beltOptions(colors: BeltColor[]) {
  return colors.map((c) => ({ value: c, label: beltName(c) }));
}

/** Select options (value/label) for a division's belts. */
export function beltColorOptionsForDivision(division: BeltDivision) {
  return beltOptions(beltColorsForDivision(division));
}

/**
 * Next belt within a SINGLE division - kids never cross into adult belts (Green/Black is the top
 * kids belt; the jump to adult happens at age transition, not via auto-promotion). Advances stripes
 * first, then the next belt; null at the top. With `age`, the next kids belt must also fit it (a
 * 6-year-old on Grey/Black has no next belt until 7); the promotion picker still offers every belt
 * that fits.
 *
 * This is the only "next belt" rule.
 */
export function getNextBeltRankInDivision(
  beltRank: string | null | undefined,
  stripes: number | null | undefined,
  division: BeltDivision,
  age?: number | null,
): { belt_rank: BeltColor; belt_stripes: number } | null {
  const colors = beltColorsForDivision(division);
  const color = normalizeBelt(beltRank);
  const s = stripes ?? 0;
  const idx = colors.indexOf(color);
  // A kids belt still held past the adult cutoff (a 16-year-old's green): the next
  // adult belt is blue. Treating it as white would demote them.
  if (idx === -1 && division === 'adult' && isKidsOnlyBelt(color)) {
    return { belt_rank: 'blue', belt_stripes: 0 };
  }
  const safeIdx = idx === -1 ? 0 : idx; // belt not in this division → treat as white
  if (s < 4) return { belt_rank: colors[safeIdx], belt_stripes: s + 1 };
  if (safeIdx >= colors.length - 1) return null; // top of the division
  const next = colors[safeIdx + 1];
  if (age != null && !beltFitsAge(next, age)) return null; // too young for the next belt yet
  return { belt_rank: next, belt_stripes: 0 };
}
