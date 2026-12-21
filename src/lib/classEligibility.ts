/**
 * Who can join a class. A class carries its own age range and gender
 * rule - `classes.min_age`, `classes.max_age`, `classes.gender_rule`, set in Class Manager - and
 * that, never the class name or its category, decides who may book it.
 *
 * `classFitProblem` is the client mirror of the database's `booking_class_fit_problem`
 * (migration `20261031170000`), the one rule behind a member's booking, a guardian's booking for a
 * child, a coach booking themself and staff's Book Members.
 *
 *   - age is read on the class date (not today), the same in the portal and the admin panel;
 *   - a person with no birth date is refused a class with an upper age, and a child member also one
 *     with only a lower age (an own account is 18+ by policy, so it passes an adult class);
 *   - under 4 fits no class that has an age limit; a class with no limit (Open Mat) takes every age;
 *   - a person with no gender recorded is refused a Girls- or Boys-only class.
 */
import { ADULT_MIN_AGE, TODDLER_MIN_AGE, getAgeOnDate } from "@/lib/agePolicy";

export type ClassGenderRule = "all" | "female" | "male";

/** A class's "who can join" settings (`classes.min_age`, `max_age`, `gender_rule`). */
export interface ClassJoinRule {
  name: string;
  minAge: number | null;
  maxAge: number | null;
  genderRule: ClassGenderRule;
}

/** The person booking, as the database reads them (`users` first, then `members`). */
export interface ClassJoinPerson {
  dateOfBirth: string | null | undefined;
  /** `male` / `female`, or null when none is recorded. */
  gender: string | null | undefined;
  /** A child member (no own login): named in the message, and refused with no birth date. */
  isChild?: boolean;
  /** The child's first name ("Rafi is 7."); an account reads "You are 7.". */
  firstName?: string | null;
}

/** The raw `classes` columns a page selects: `min_age, max_age, gender_rule`. */
export interface ClassJoinColumns {
  name?: string | null;
  min_age?: number | null;
  max_age?: number | null;
  gender_rule?: string | null;
}

export const parseGenderRule = (value: string | null | undefined): ClassGenderRule =>
  value === "female" || value === "male" ? value : "all";

/** The rule of a `classes` row, or null for a session with no class (an open special class). */
export function classJoinRuleOf(row: ClassJoinColumns | null | undefined): ClassJoinRule | null {
  if (!row) return null;
  return {
    name: row.name || "This class",
    minAge: row.min_age ?? null,
    maxAge: row.max_age ?? null,
    genderRule: parseGenderRule(row.gender_rule),
  };
}

/** True when the class limits anyone by age or gender. */
export const hasJoinLimit = (rule: Pick<ClassJoinRule, "minAge" | "maxAge" | "genderRule">): boolean =>
  rule.minAge != null || rule.maxAge != null || rule.genderRule !== "all";

const ageSpan = (min: number | null, max: number | null): string | null => {
  if (min != null && max != null) return min === max ? String(min) : `${min}–${max}`;
  if (min != null) return `${min} and over`;
  if (max != null) return `up to ${max}`;
  return null;
};

/** "girls aged 6–15", "ages 4–5", "ages 16 and over", "boys"; null when the class has no limit. */
export function classJoinPhrase(rule: Pick<ClassJoinRule, "minAge" | "maxAge" | "genderRule">): string | null {
  const who = rule.genderRule === "female" ? "girls" : rule.genderRule === "male" ? "boys" : null;
  const span = ageSpan(rule.minAge, rule.maxAge);
  if (who && span) return `${who} aged ${span}`;
  if (who) return who;
  if (span) return `${rule.minAge != null && rule.minAge === rule.maxAge ? "age" : "ages"} ${span}`;
  return null;
}

/**
 * What a class card, the class page and the booking sheet show: "Ages 6–15 · Girls only", "Ages 16 and
 * over". Null when the class has no limit, so nothing is drawn for Open Mat.
 */
export function classJoinLabel(rule: Pick<ClassJoinRule, "minAge" | "maxAge" | "genderRule"> | null | undefined): string | null {
  if (!rule || !hasJoinLimit(rule)) return null;
  const span = ageSpan(rule.minAge, rule.maxAge);
  const age = span ? `${rule.minAge != null && rule.minAge === rule.maxAge ? "Age" : "Ages"} ${span}` : null;
  const gender = rule.genderRule === "female" ? "Girls only" : rule.genderRule === "male" ? "Boys only" : null;
  return [age, gender].filter(Boolean).join(" · ");
}

export interface ClassFit {
  /** The database's sentence. */
  message: string;
  /** True when the only thing missing is a birth date or a gender ("Add … first."): the person may fit once it is filled in. */
  needsDetail: boolean;
  /** For `needsDetail`: just the ask ("Add Rafi's date of birth first."), for a line under a name. */
  hint?: string;
}

/**
 * Why this person may not book the class on that day, in the database's words - null when they may.
 * `date` is the class date, `YYYY-MM-DD`. `needsDetail` tells a refusal that a filled-in profile fixes
 * ("Add Rafi's date of birth first.") from one that is final ("Rafi is 7.").
 */
export function classFitCheck(rule: ClassJoinRule | null | undefined, person: ClassJoinPerson, date: string): ClassFit | null {
  if (!rule || !hasJoinLimit(rule)) return null;
  const phrase = classJoinPhrase(rule);
  const child = !!person.isChild;
  const first = child ? (person.firstName || "").trim().split(/\s+/)[0] || null : null;
  const possessive = (what: string) => (first ? `${first}'s ${what}` : child ? `their ${what}` : `your ${what}`);
  const age = getAgeOnDate(person.dateOfBirth, date);

  // Under 4 fits no class with a limit of any kind; a missing birth date only matters for an age limit.
  if (rule.minAge != null || rule.maxAge != null || age !== null) {
    if (age === null) {
      if (rule.maxAge != null || child) {
        const hint = `Add ${possessive("date of birth")} first.`;
        return { message: `${rule.name} is for ${phrase}. ${hint}`, needsDetail: true, hint };
      }
    } else if (age < Math.max(rule.minAge ?? 0, TODDLER_MIN_AGE) || (rule.maxAge != null && age > rule.maxAge)) {
      const subject = child ? (first ? `${first} is` : "They are") : "You are";
      return { message: `${rule.name} is for ${phrase}. ${subject} ${age}.`, needsDetail: false };
    }
  }

  if (rule.genderRule !== "all") {
    if (!person.gender) {
      const hint = `Add ${possessive("gender")} first.`;
      return { message: `${rule.name} is for ${phrase}. ${hint}`, needsDetail: true, hint };
    }
    if (person.gender !== rule.genderRule) return { message: `${rule.name} is for ${phrase}.`, needsDetail: false };
  }
  return null;
}

/** The sentence alone: null when the person may book the class on that day. */
export const classFitProblem = (rule: ClassJoinRule | null | undefined, person: ClassJoinPerson, date: string): string | null =>
  classFitCheck(rule, person, date)?.message ?? null;

/** A class's refusal sentence is built from its settings: "<name> is for …". The database raises it as a rule message. */
export const isClassFitMessage = (message: string | null | undefined): boolean =>
  /^.+ is for (girls|boys|ages? ).*\.( .+)?$/.test(String(message || ""));

// A special class's age group
// `special_classes.age_group`: any (no limit of its own), adults (16+), kids (4–15). The database's
// `booking_special_fit_problem` checks it after the class's own rule, with the same sentences
// ("Guard Seminar is for ages 16 and over. Rafi is 7."), named after the special class's title.

export type SpecialAgeGroup = "any" | "adults" | "kids";

export const SPECIAL_AGE_GROUPS: ReadonlyArray<{ value: SpecialAgeGroup; label: string }> = [
  { value: "adults", label: `Adults (${ADULT_MIN_AGE}+)` },
  { value: "kids", label: `Kids (${TODDLER_MIN_AGE}–${ADULT_MIN_AGE - 1})` },
  { value: "any", label: "Any age" },
];

export const parseSpecialAgeGroup = (value: string | null | undefined): SpecialAgeGroup =>
  value === "adults" || value === "kids" ? value : "any";

/** The special class's age group as a rule, or null for "any". */
export function specialAgeRule(title: string | null | undefined, group: string | null | undefined): ClassJoinRule | null {
  const g = parseSpecialAgeGroup(group);
  if (g === "any") return null;
  return {
    name: (title || "").trim() || "This special class",
    minAge: g === "adults" ? ADULT_MIN_AGE : TODDLER_MIN_AGE,
    maxAge: g === "kids" ? ADULT_MIN_AGE - 1 : null,
    genderRule: "all",
  };
}

/** The class's rule first, then the special class's - the order the database checks them in. */
export function sessionFitCheck(
  rules: ReadonlyArray<ClassJoinRule | null | undefined>,
  person: ClassJoinPerson,
  date: string,
): ClassFit | null {
  for (const rule of rules) {
    const fit = classFitCheck(rule, person, date);
    if (fit) return fit;
  }
  return null;
}

/** One rule for a label: the narrowest ages of both, the class's gender rule. Null when neither limits anyone. */
export function combinedJoinRule(
  classRule: ClassJoinRule | null | undefined,
  specialRule: ClassJoinRule | null | undefined,
): ClassJoinRule | null {
  if (!specialRule) return classRule ?? null;
  if (!classRule) return specialRule;
  const max = (a: number | null, b: number | null) => (a == null ? b : b == null ? a : Math.max(a, b));
  const min = (a: number | null, b: number | null) => (a == null ? b : b == null ? a : Math.min(a, b));
  return {
    name: specialRule.name,
    minAge: max(classRule.minAge, specialRule.minAge),
    maxAge: min(classRule.maxAge, specialRule.maxAge),
    genderRule: classRule.genderRule,
  };
}
