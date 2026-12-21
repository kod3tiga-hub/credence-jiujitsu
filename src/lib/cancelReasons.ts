/**
 * Why staff cancelled a booking.
 *
 * A staff cancel picks a reason from `booking_cancel_reasons` - or **Other**, typed text with a kind -
 * and may add a note. The kind decides what follows (migration `20261029230000_admin_cancel_reasons`):
 * **Academy decision** sends the member *Booking Cancelled by the Academy* (important, pop-up) and is
 * never late; **Member asked** sends *Booking Cancelled* ("As you asked, …", no pop-up) and is late
 * within 4 hours of the start. The booking keeps a copy of the reason's text (`cancel_reason`), its
 * kind (`cancel_kind`) and the note (`cancel_note`).
 *
 * The other cancellations have their own lists in the same table (`context`): a session
 * cancelled for a date (`session`), a slot deleted with bookings on it (`slot`), an invoice cancelled
 * (`invoice`), a payment proof denied (`payment_proof`) and a shop order (`shop_order`). Only the
 * booking list has kinds. On the payment lists Other needs at least 5 characters (`otherReasonMin`).
 */

import { z } from "zod";

export type CancelKind = "member_request" | "academy";

/** Which list a reason belongs to (`booking_cancel_reasons.context`). */
export type CancelReasonContext = "booking" | "session" | "slot" | "invoice" | "shop_order" | "payment_proof";

export const CANCEL_KINDS: readonly CancelKind[] = ["member_request", "academy"];

/** The kind in words - the same words as `booking_cancel_kind_label()` in SQL. */
export const CANCEL_KIND_LABEL: Record<CancelKind, string> = {
  member_request: "Member asked",
  academy: "Academy decision",
};

/** A row of `booking_cancel_reasons`. `kind` is set on the booking list only. */
export interface CancelReason {
  id: string;
  label: string;
  kind: CancelKind | null;
  sort_order: number;
  is_hidden: boolean;
}

/** What a reason picker sends: a listed reason, or Other (text - plus a kind on the booking list). */
export type CancelChoice = { reasonId: string } | { other: string; kind?: CancelKind };

/** The database's limits (`admin_cancel_bookings`, the table's CHECK). */
export const CANCEL_REASON_MAX = 80;
export const CANCEL_NOTE_MAX = 500;

/** Other's shortest text per list: the invoice and merch functions keep their 5 characters. */
export function otherReasonMin(context: CancelReasonContext): number {
  return context === "invoice" || context === "shop_order" || context === "payment_proof" ? 5 : 1;
}

/** The dialog's line under the reasons. */
export const MEMBER_SEES_REASON = "The member will see this reason.";
/** The schedule dialogs' line when the cancel or delete cancels bookings. */
export const MEMBERS_SEE_REASON = "Members who booked will see this reason.";
/** REPLACE SLOT comes with this slot reason picked. */
export const REPLACE_SLOT_REASON = "Schedule change";
/** Added to the late warning, as the admin notice adds it. */
export const LATE_NOT_TOLD = "The member's notice does not say late.";

export const isCancelKind = (value: unknown): value is CancelKind =>
  value === "member_request" || value === "academy";

/** The kind a choice carries, or null while nothing (or an empty Other) is picked. */
export function choiceKind(choice: CancelChoice | null, reasons: readonly CancelReason[]): CancelKind | null {
  if (!choice) return null;
  if ("reasonId" in choice) return reasons.find((r) => r.id === choice.reasonId)?.kind ?? null;
  return choice.other.trim() ? choice.kind ?? null : null;
}

/**
 * Whether a choice is complete: a listed reason, or Other with text (at least `otherReasonMin`) - and, on
 * the booking list, a kind.
 */
export function choiceReady(choice: CancelChoice | null, context: CancelReasonContext): boolean {
  if (!choice) return false;
  if ("reasonId" in choice) return true;
  const text = choice.other.trim();
  return !!text && text.length >= otherReasonMin(context) && (context !== "booking" || isCancelKind(choice.kind));
}

/** The text a choice copies onto the record (the listed reason's label, or Other's text). */
export function choiceText(choice: CancelChoice | null, reasons: readonly CancelReason[]): string | null {
  if (!choice) return null;
  if ("reasonId" in choice) return reasons.find((r) => r.id === choice.reasonId)?.label ?? null;
  return choice.other.trim() || null;
}

/** The reason arguments the cancel RPCs take (`p_reason_id`, or `p_reason` for Other, and `p_note`). */
export function reasonArgs(choice: CancelChoice | null, note = ""): { p_reason_id?: string; p_reason?: string; p_note?: string } {
  const trimmed = note.trim() || undefined;
  if (!choice) return { p_note: trimmed };
  return "reasonId" in choice
    ? { p_reason_id: choice.reasonId, p_note: trimmed }
    : { p_reason: choice.other.trim(), p_note: trimmed };
}

/**
 * A reason and its note as a screen shows them - "Package changed - A new invoice follows." - the
 * notice's text (`cancel_reason_with_note()` in SQL) except that the screen keeps the note's own full
 * stop, and a reason without a note stays as it was typed.
 */
export function reasonWithNote(reason: string | null | undefined, note: string | null | undefined): string | null {
  const r = (reason ?? "").trim();
  if (!r) return null;
  const n = (note ?? "").trim();
  return n ? `${r.replace(/\.+$/, "")} — ${n}` : r;
}

/** A list without kinds, as the picker shows it: hidden ones left out, in list order. */
export function shownReasons(reasons: readonly CancelReason[]): CancelReason[] {
  return reasons.filter((r) => !r.is_hidden).sort((a, b) => a.sort_order - b.sort_order || a.label.localeCompare(b.label));
}

/** The reasons the dialog offers: hidden ones left out, grouped Member asked → Academy decision, in list order. */
export function reasonGroups(reasons: readonly CancelReason[]): { kind: CancelKind; label: string; reasons: CancelReason[] }[] {
  const shown = shownReasons(reasons);
  return CANCEL_KINDS.map((kind) => ({ kind, label: CANCEL_KIND_LABEL[kind], reasons: shown.filter((r) => r.kind === kind) }));
}

/**
 * The line under a cancelled booking in the member portal: *Cancelled by the academy ·
 * Coach unavailable* or *Cancelled at your request*. A staff cancel has no kind: it
 * reads as the academy's when someone other than the viewer cancelled it, or it carries a reason (the
 * system cancels - session cancelled, slot deleted - write one; a member's own cancel never does).
 * The member's own cancel gets no line.
 */
export function cancelledByLine(
  cancel: { kind: string | null; reason: string | null; by: string | null } | null,
  viewerId: string | null | undefined,
): string | null {
  if (!cancel) return null;
  const reason = cancel.reason?.trim() || null;
  if (cancel.kind === "member_request") return "Cancelled at your request";
  const byAcademy =
    cancel.kind === "academy" || !!reason || (!!cancel.by && !!viewerId && cancel.by !== viewerId);
  if (!byAcademy) return null;
  return reason ? `Cancelled by the academy · ${reason}` : "Cancelled by the academy";
}

/**
 * Edit reasons (admins): every row needs text (and on the booking list a kind); no two
 * alike; one shown at least.
 */
export const cancelReasonsFormSchemaFor = (context: CancelReasonContext) => z
  .object({
    reasons: z.array(
      z.object({
        id: z.string().optional(),
        label: z.string().trim().min(1, "Type the reason.").max(CANCEL_REASON_MAX, `Keep it to ${CANCEL_REASON_MAX} characters.`),
        kind: context === "booking" ? z.enum(["member_request", "academy"]) : z.null(),
        is_hidden: z.boolean(),
      }),
    ),
  })
  .superRefine(({ reasons }, ctx) => {
    const seen = new Set<string>();
    reasons.forEach((r, i) => {
      const key = r.label.trim().toLowerCase();
      if (key && seen.has(key)) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["reasons", i, "label"], message: "This reason is already on the list." });
      seen.add(key);
    });
    if (!reasons.some((r) => !r.is_hidden)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["reasons"], message: "Keep at least one reason shown." });
    }
  });

/** The booking list's form. */
export const cancelReasonsFormSchema = cancelReasonsFormSchemaFor("booking");

export interface CancelReasonsForm {
  reasons: { id?: string; label: string; kind: CancelKind | null; is_hidden: boolean }[];
}
