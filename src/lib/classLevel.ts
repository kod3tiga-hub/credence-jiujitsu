// Single source of truth for class "level" (stored in classes.skill_level).
// Values are kept lowercase/kebab in the DB; labels are the human-facing form.

export const CLASS_LEVELS = [
  { value: "beginner", label: "Beginner" },
  { value: "all-levels", label: "All Levels" },
  { value: "intermediate", label: "Intermediate" },
  { value: "advanced", label: "Advanced" },
] as const;

export type ClassLevelValue = (typeof CLASS_LEVELS)[number]["value"];

/** Default applied when a class has no level set. */
export const DEFAULT_CLASS_LEVEL: ClassLevelValue = "all-levels";

/**
 * Human-facing label for a stored skill_level value.
 * Falls back to title-casing unknown values (so legacy data still reads well).
 */
export function classLevelLabel(level?: string | null): string {
  if (!level) return "All Levels";
  const known = CLASS_LEVELS.find((l) => l.value === level.toLowerCase());
  if (known) return known.label;
  return level
    .replace(/[-_]+/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .trim();
}

/**
 * Colours of a package's level tag in the Membership manager - Beginner amber, any other level
 * sage. A level is a kind of package, not a status, so it does not take a status tone.
 */
export function classLevelTagClass(level?: string | null): string {
  return level === "beginner" ? "bg-amber-500/15 text-amber-500" : "bg-accent/15 text-accent";
}
