import { useId, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { ADULT_MIN_AGE, getAgeFromDob } from "@/lib/agePolicy";
import { ADULT_BELT_COLORS, BELT_META, KIDS_BELT_COLORS, beltFitsAge, beltName, type BeltBase, type BeltColor } from "@/lib/beltUtils";
import { BELT_LEVEL_NONE, beltLevelOptions } from "@/lib/memberProfileFields";
import { BeltSwatch, MiniBelt } from "@/components/shared/BeltPictures";

/**
 * Why a child's Belt level list holds only some belts: the IBJJF kids
 * system lets a belt be worn only from its minimum age (`BELT_META` in beltUtils.ts - the one
 * definition, the same ages the database checks with `belt_fit_refusal`), and a child with no date
 * of birth is offered White only. Under every child Belt level field: one line with the rule (or, with
 * no date of birth, the line asking for it first) and a belt guide with pictures that opens on tap.
 */

/** A group of belts in the guide: White, each kids colour with its three belts, then the adult belts. */
export interface BeltGuideRow {
  key: string;
  label: string;
  /** The ages that may wear it, as shown. */
  ages: string;
  belts: BeltColor[];
}

const KIDS_BASES: BeltBase[] = ["grey", "yellow", "orange", "green"];
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** The guide's rows, built from `BELT_META` so the ages can never drift from the rule. */
export const BELT_GUIDE_ROWS: BeltGuideRow[] = [
  { key: "white", label: "White", ages: "Any age", belts: ["white"] },
  ...KIDS_BASES.map((base) => {
    const belts = KIDS_BELT_COLORS.filter((c) => BELT_META[c].base === base);
    return { key: base, label: capital(base), ages: `Age ${BELT_META[belts[0]].minAge}–${ADULT_MIN_AGE - 1}`, belts };
  }),
  {
    key: "adult",
    label: ADULT_BELT_COLORS.filter((c) => c !== "white").map((c) => beltName(c)).join(", "),
    ages: `Age ${ADULT_MIN_AGE}+`,
    belts: ADULT_BELT_COLORS.filter((c) => c !== "white"),
  },
];

export const BELT_DOB_FIRST = "Fill in the date of birth first to see the belts that fit.";

/** The one line under the field: the rule, or - with no date of birth - what to do first. */
export function beltAgeRuleLine(dateOfBirth: string | null | undefined): string {
  if (getAgeFromDob(dateOfBirth) === null) return BELT_DOB_FIRST;
  const kids = KIDS_BASES.map((base) => {
    const first = KIDS_BELT_COLORS.find((c) => BELT_META[c].base === base)!;
    return `${capital(base)} from ${BELT_META[first].minAge}`;
  });
  return `Belts follow age (IBJJF): ${kids.join(", ")}; from ${ADULT_MIN_AGE}, adult belts.`;
}

/** The child Belt level options with each belt's picture beside its name ("No Experience" has none). */
export function beltLevelChoices(dateOfBirth: string | null | undefined): { value: string; label: string; lead?: ReactNode }[] {
  return beltLevelOptions(dateOfBirth).map((o) => (o.value === BELT_LEVEL_NONE ? o : { ...o, lead: <BeltSwatch belt={o.value} /> }));
}

const TONE = {
  portal: {
    line: "m-0 text-[13px] leading-[1.5] text-portal-sub",
    toggle: "min-h-11 self-start text-[14px] font-semibold text-portal-sage underline underline-offset-4",
    panel: "flex flex-col gap-3 rounded-xl border border-portal-edge bg-portal-card p-4",
    label: "text-[14px] font-semibold text-white",
    ages: "text-[13px] text-portal-sub",
  },
  admin: {
    line: "m-0 text-xs leading-relaxed text-muted-foreground",
    toggle: "self-start text-xs font-semibold text-accent underline underline-offset-4",
    panel: "flex flex-col gap-3 rounded-lg border border-border bg-muted/30 p-3",
    label: "text-sm font-semibold text-foreground",
    ages: "text-xs text-muted-foreground",
  },
} as const;

export function BeltAgeGuide({ dateOfBirth, tone = "portal", className }: {
  dateOfBirth: string | null | undefined;
  /** `portal` = the member side and the sign-up (dark); `admin` = the admin panel. */
  tone?: keyof typeof TONE;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const t = TONE[tone];
  const age = getAgeFromDob(dateOfBirth);
  return (
    <div className={cn("flex flex-col gap-1", className)}>
      <p className={t.line}>{beltAgeRuleLine(dateOfBirth)}</p>
      <button type="button" className={t.toggle} aria-expanded={open} aria-controls={panelId} onClick={() => setOpen((o) => !o)}>
        {open ? "Hide the belt guide" : "See the belt guide"}
      </button>
      {open && (
        <div id={panelId} className={t.panel}>
          <p className={t.ages}>
            {age === null
              ? `${BELT_DOB_FIRST} Until then only White can be chosen.`
              : `At ${age}, the belts in full colour can be chosen. The coaches confirm the belt on the mat.`}
          </p>
          <ul className="m-0 flex list-none flex-col gap-3 p-0">
            {BELT_GUIDE_ROWS.map((row) => (
              <li key={row.key} className="flex flex-col gap-1.5">
                <span className="flex flex-wrap items-baseline justify-between gap-x-3">
                  <span className={t.label}>{row.label}</span>
                  <span className={t.ages}>{row.ages}</span>
                </span>
                <span className="flex flex-wrap gap-2">
                  {row.belts.map((b) => {
                    const fits = age === null ? b === "white" : beltFitsAge(b, age);
                    return (
                      <MiniBelt key={b} belt={b} muted={!fits} className="w-16"
                        label={`${beltName(b)} belt${fits ? "" : age === null ? ", needs a date of birth" : `, not for age ${age}`}`} />
                    );
                  })}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
