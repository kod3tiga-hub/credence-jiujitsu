import { z } from "zod";

/**
 * The Special Class form. A takeover only carries details; a session of its own also
 * carries the session itself (date, time, coaches, and the class it books as).
 *
 * The database checks all of this again in save_special_class() - this is here so the
 * admin is told before the round trip.
 */

const trimmed = (max: number) => z.string().trim().max(max);

const detailsSchema = z.object({
  label: trimmed(30).min(1, "Give this a label, e.g. Class Takeover or Seminar"),
  title: trimmed(80).min(1, "Title is required"),
  coach_display: trimmed(60).optional().default(""),
  description: trimmed(600).optional().default(""),
  highlights: z.array(trimmed(80)).max(5, "At most 5 highlights").optional().default([]),
  price_label: trimmed(40).optional().default(""),
  price_note: trimmed(60).optional().default(""),
  poster_url: z.string().optional().default(""),
  // Who may book by age; the database checks it on every booking.
  age_group: z.enum(["any", "adults", "kids"]).optional().default("any"),
});

export interface SpecialClassSchemaContext {
  /** Today in Asia/Jakarta, so "past" is judged where the academy is. */
  todayYmd: string;
  nowHHMM: string;
  /** An existing special keeps its date, even a past one - it is history by then. */
  isEditing: boolean;
}

export function makeSpecialClassSchema({ todayYmd, nowHHMM, isEditing }: SpecialClassSchemaContext) {
  const sessionSchema = z
    .object({
      session_date: z.string().min(1, "Pick a date"),
      start_time: z.string().min(1, "Start time is required"),
      end_time: z.string().min(1, "End time is required"),
      // Empty = open to every account (no membership, age group or class-access check, no capacity).
      class_id: z.string().optional().default(""),
      training_format: z.string().nullable().optional().default(null),
      coach_ids: z.array(z.string()).optional().default([]),
      room: trimmed(60).optional().default(""),
    })
    .superRefine((value, ctx) => {
      if (value.end_time <= value.start_time) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["end_time"],
          message: "The end time must be later than the start time",
        });
      }
      if (isEditing) return;
      if (value.session_date < todayYmd) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["session_date"], message: "Pick today or a later date" });
      } else if (value.session_date === todayYmd && value.start_time <= nowHHMM) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["start_time"], message: "That time has already passed today" });
      }
    });

  return z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("takeover"), session_date: z.string().min(1), details: detailsSchema }),
    z.object({ kind: z.literal("session"), session: sessionSchema, details: detailsSchema }),
  ]);
}

export type SpecialClassFormValues = z.infer<ReturnType<typeof makeSpecialClassSchema>>;
export type SpecialClassDetails = z.infer<typeof detailsSchema>;
