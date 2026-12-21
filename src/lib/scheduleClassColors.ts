export type ScheduleClassColor = {
  label: string;
  dotClass: string;
  borderClass: string;
  /** Tinted bg + border + hover used for filled cells/swatches (homepage schedule). */
  cellClass: string;
};

const FALLBACK_COLOR: ScheduleClassColor = {
  label: "Class",
  dotClass: "bg-muted-foreground",
  borderClass: "border-muted-foreground",
  cellClass: "bg-muted/40 border-border hover:bg-muted/60",
};

const CLASS_TYPE_COLORS: Record<string, ScheduleClassColor> = {
  adult_gi: {
    label: "Adults Gi",
    dotClass: "bg-accent",
    borderClass: "border-accent",
    cellClass: "bg-accent/20 border-accent/40 hover:bg-accent/30",
  },
  adult_nogi: {
    label: "Adults No-Gi",
    dotClass: "bg-primary",
    borderClass: "border-primary",
    cellClass: "bg-primary/10 border-primary/30 hover:bg-primary/20",
  },
  kids_gi: {
    label: "Kids Gi",
    dotClass: "bg-blue-500",
    borderClass: "border-blue-500",
    cellClass: "bg-blue-500/20 border-blue-500/40 hover:bg-blue-500/30",
  },
  kids_nogi: {
    label: "Kids No-Gi",
    dotClass: "bg-purple-500",
    borderClass: "border-purple-500",
    cellClass: "bg-purple-500/20 border-purple-500/40 hover:bg-purple-500/30",
  },
  open_mat: {
    label: "Open Mat",
    dotClass: "bg-amber-500",
    borderClass: "border-amber-500",
    cellClass: "bg-amber-500/20 border-amber-500/40 hover:bg-amber-500/30",
  },
  private: {
    label: "Private Class",
    dotClass: "bg-rose-500",
    borderClass: "border-rose-500",
    cellClass: "bg-rose-500/20 border-rose-500/40 hover:bg-rose-500/30",
  },
  community: {
    label: "Community Open Mat",
    dotClass: "bg-teal-500",
    borderClass: "border-teal-500",
    cellClass: "bg-teal-500/20 border-teal-500/40 hover:bg-teal-500/30",
  },
  special: {
    label: "Special Class",
    dotClass: "bg-orange-500",
    borderClass: "border-orange-500",
    cellClass: "bg-orange-500/20 border-orange-500/40 hover:bg-orange-500/30",
  },
};

const CLASS_TYPE_ALIASES: Record<string, string> = {
  adults_gi: "adult_gi",
  adults_nogi: "adult_nogi",
  adults_no_gi: "adult_nogi",
  kids: "kids_gi",
  kids_gi: "kids_gi",
  kids_nogi: "kids_nogi",
  kids_no_gi: "kids_nogi",
  gi: "adult_gi",
  nogi: "adult_nogi",
  no_gi: "adult_nogi",
  open_mat: "open_mat",
  private_class: "private",
  community_open_mat: "community",
};

export const SCHEDULE_LEGEND_CLASS_TYPES = [
  "adult_gi",
  "adult_nogi",
  "kids_gi",
  "kids_nogi",
  "open_mat",
  "private",
  "community",
  "special",
] as const;

const normalizeClassType = (value: string) => value.toLowerCase().trim().replace(/[\s-]+/g, "_");

const resolveClassTypeKey = (classType: string) => {
  const normalized = normalizeClassType(classType);
  return CLASS_TYPE_ALIASES[normalized] || normalized;
};

/** Resolve a raw class_type string to its canonical legend key (e.g. "Adults No-Gi" → "adult_nogi"). */
export const resolveScheduleClassTypeKey = resolveClassTypeKey;

export const getScheduleClassColor = (classType: string): ScheduleClassColor => {
  const key = resolveClassTypeKey(classType);
  return CLASS_TYPE_COLORS[key] || FALLBACK_COLOR;
};

/** Gi/No-Gi format chosen at the schedule-slot (or override) level. */
export type TrainingFormat = "gi" | "nogi" | "mixed" | null;

/** Class-type keys whose color is fixed regardless of training format. */
const FORMAT_AGNOSTIC_KEYS = new Set(["private", "open_mat", "community", "special"]);

/**
 * Resolve the color/legend key from the program's class_type/category combined with
 * the schedule slot's training_format. This lets a single class (e.g. "Adults BJJ")
 * render as Gi or No-Gi depending on the slot, feeding the existing color map's
 * `adult_gi` / `adult_nogi` / `kids_gi` / `kids_nogi` keys.
 *
 * When `training_format` is null/mixed (or the program is format-agnostic like
 * open_mat/private/community), it falls back to the legacy class_type resolution.
 */
export const resolveScheduleClassType = (input: {
  class_type?: string | null;
  category?: string | null;
  training_format?: TrainingFormat;
}): string => {
  const baseKey = resolveClassTypeKey(input.class_type || "");
  const fmt = input.training_format;

  if ((fmt === "gi" || fmt === "nogi") && !FORMAT_AGNOSTIC_KEYS.has(baseKey)) {
    const category = (input.category || "").toLowerCase().trim();
    const ct = (input.class_type || "").toLowerCase();
    const isKids =
      category === "kids" || baseKey.startsWith("kids") || ct.includes("kid");
    return `${isKids ? "kids" : "adult"}_${fmt}`;
  }

  return baseKey;
};

/**
 * The `class_type` a program should carry, derived from the Category the admin actually
 * sets in the Class Manager.
 *
 * `class_type` is a legacy column the Class form never shows. Left at its default
 * `adult_gi`, Open Mat would take the Adults-Gi colour and `isKidsClassType()` would read
 * Toddlers/Teens/Girls Class as adult programs, so it is derived from `category`.
 *
 * The Gi/No-Gi half is deliberately `_gi` here: format is a schedule-slot property, and
 * `resolveScheduleClassType()` swaps the suffix per slot.
 */
export const classTypeForCategory = (category?: string | null): string => {
  const c = (category || "").toLowerCase().trim();
  if (c === "open") return "open_mat";
  if (c === "kids") return "kids_gi";
  return "adult_gi";
};

/** Short display label for a training format (null/mixed → no label). */
export const trainingFormatLabel = (fmt: TrainingFormat): string | null => {
  if (fmt === "gi") return "Gi";
  if (fmt === "nogi") return "No-Gi";
  if (fmt === "mixed") return "Mixed";
  return null;
};

/**
 * Infer a training format from a legacy `class_type` string - the client mirror
 * of the SQL `fn_training_format_from_class_type`. Used to seed the schedule form
 * when a slot predates the `training_format` column. nogi is checked before gi.
 */
export const inferTrainingFormat = (classType?: string | null): TrainingFormat => {
  const v = (classType || "").toLowerCase();
  if (!v) return null;
  if (v.includes("nogi") || v.includes("no_gi") || v.includes("no-gi")) return "nogi";
  if (v.includes("gi") || v.includes("kid")) return "gi";
  return null;
};
