import { z } from "zod";

/**
 * The Visit package form of the Packages page: name, price (Rp0 allowed),
 * credits 1–20, validity (a number of days, or unlimited), the classes it opens, Adults or Kids, and
 * whether it is shown on Pricing or only given by staff. The database repeats every limit;
 *this tells the admin before the round trip.
 */

export const VISIT_CREDITS_MIN = 1;
export const VISIT_CREDITS_MAX = 20;
export const VISIT_DAYS_MAX = 365;

/** What the inputs hold: numbers stay text while the admin types, so an empty box is not a 0. */
export interface VisitPackageForm {
  name: string;
  description: string;
  price: string;
  credits: string;
  validity: "days" | "unlimited";
  days: string;
  /** Class ids the pass opens; none ticked = every class of its audience. */
  classIds: string[];
  audience: "adult" | "kids";
  saleChannel: "public" | "admin_only";
  isActive: boolean;
}

export const emptyVisitPackageForm = (): VisitPackageForm => ({
  name: "",
  description: "",
  price: "",
  credits: "1",
  validity: "days",
  days: "30",
  classIds: [],
  audience: "adult",
  saleChannel: "public",
  isActive: true,
});

const number = (what: string) =>
  z.number({ invalid_type_error: `Enter ${what}`, required_error: `Enter ${what}` }).int(`${what} must be a whole number`);

export const visitPackageSchema = z
  .object({
    name: z.string().trim().min(1, "Give the package a name").max(60, "Keep the name under 60 characters"),
    description: z.string().trim().max(300, "Keep the description under 300 characters"),
    price: number("a price").min(0, "The price can't be below Rp0"),
    credits: number("the credits").min(VISIT_CREDITS_MIN, `Give it at least ${VISIT_CREDITS_MIN} credit`).max(VISIT_CREDITS_MAX, `At most ${VISIT_CREDITS_MAX} credits`),
    validity: z.enum(["days", "unlimited"]),
    days: z.number().nullable(),
    classIds: z.array(z.string()),
    audience: z.enum(["adult", "kids"]),
    saleChannel: z.enum(["public", "admin_only"]),
    isActive: z.boolean(),
  })
  .superRefine((value, ctx) => {
    if (value.validity === "days") {
      const days = value.days;
      if (days == null || !Number.isInteger(days) || days < 1 || days > VISIT_DAYS_MAX) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["days"], message: `Enter 1 to ${VISIT_DAYS_MAX} days, or choose Unlimited` });
      }
    }
    // A Rp0 pass is a free trial (`is_free_trial_plan()`); nobody pays an invoice of Rp0.
    if (value.price === 0 && value.saleChannel === "public") {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["saleChannel"], message: "A free (Rp0) pass is given by staff — choose Admin only" });
    }
  });

export type VisitPackageValues = z.infer<typeof visitPackageSchema>;
export type VisitPackageErrors = Partial<Record<keyof VisitPackageForm, string>>;

const asNumber = (text: string): number => (text.trim() === "" ? Number.NaN : Number(text));

/** Checks the form; on a problem, one message per field (the first one). */
export function validateVisitPackage(
  form: VisitPackageForm,
): { ok: true; values: VisitPackageValues } | { ok: false; errors: VisitPackageErrors } {
  const parsed = visitPackageSchema.safeParse({
    ...form,
    price: asNumber(form.price),
    credits: asNumber(form.credits),
    days: form.validity === "days" ? asNumber(form.days) : null,
  });
  if (parsed.success) return { ok: true, values: parsed.data };
  const errors: VisitPackageErrors = {};
  for (const issue of parsed.error.issues) {
    const field = issue.path[0] as keyof VisitPackageForm | undefined;
    if (field && !errors[field]) errors[field] = issue.message;
  }
  return { ok: false, errors };
}

/** The part of a `membership_plans` row the form reads. */
export interface VisitPackagePlan {
  name: string;
  description: string | null;
  price: number;
  booking_limit: number | null;
  duration_days: number | null;
  class_access: unknown;
  target_audience: string | null;
  sale_channel: string | null;
  is_active: boolean;
}

const idsOf = (value: unknown): string[] =>
  Array.isArray(value) ? value.map((item) => String(item)) : [];

/** Opens an existing Visit Pass in the form. */
export function visitPackageFormFromPlan(plan: VisitPackagePlan): VisitPackageForm {
  return {
    name: plan.name,
    description: plan.description ?? "",
    price: String(plan.price ?? 0),
    credits: String(plan.booking_limit ?? 1),
    validity: plan.duration_days ? "days" : "unlimited",
    days: plan.duration_days ? String(plan.duration_days) : "30",
    classIds: idsOf(plan.class_access),
    audience: (plan.target_audience || "adult").toLowerCase() === "kids" ? "kids" : "adult",
    saleChannel: plan.sale_channel === "admin_only" ? "admin_only" : "public",
    isActive: plan.is_active,
  };
}

/**
 * The `membership_plans` columns a save writes. A Visit Pass is `plan_type 'visit_pass'` with its credits in
 * `booking_limit`; validity is days OR months, never both (a CHECK), and none of them = unlimited. Adults
 * keep their access track (a new pass: All Levels), kids have none.
 */
export function visitPackageRow(values: VisitPackageValues, accessTrack: string | null = "all-levels") {
  return {
    name: values.name,
    description: values.description || null,
    price: values.price,
    plan_type: "visit_pass",
    booking_limit: values.credits,
    duration_days: values.validity === "days" ? values.days : null,
    duration_months: null,
    class_access: values.classIds,
    target_audience: values.audience,
    access_track: values.audience === "kids" ? null : accessTrack || "all-levels",
    sale_channel: values.saleChannel,
    is_active: values.isActive,
  };
}
