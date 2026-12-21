/**
 * What an admin is told when deleting schedule slots cancels bookings.
 *
 * Deleting a `class_schedule` row - one slot, selected slots, a time row, a slot replaced by a
 * drag, or a whole class - cancels every confirmed booking on it whose session has not started yet
 * and notifies its member (trg_cancel_bookings_on_schedule_delete).
 *
 * `count` is the number from count_cancellable_schedule_bookings; `null` means it could not be
 * read, so the wording stays true without a number.
 */

const plural = (count: number, one: string, many: string) => (count === 1 ? one : many);

/** DELETE SCHEDULE - the warning under "Delete <class> (<time>)?". */
export function deleteScheduleBookingNotice(count: number | null): string {
  if (count === null) {
    return "Any upcoming bookings for this class will be cancelled and the members notified.";
  }
  return count === 1
    ? "1 upcoming booking exists for this class. It will be cancelled and the member notified."
    : `${count} upcoming bookings exist for this class. They will be cancelled and the members notified.`;
}

/** DELETE SLOTS - the confirm description for a bulk delete. */
export function deleteSlotsDescription(slotCount: number): string {
  return `Delete ${slotCount} selected slots? Their upcoming bookings will be cancelled and the members notified.`;
}

/** DELETE CLASS - the confirm description in Class List. */
export const DELETE_CLASS_DESCRIPTION =
  "Delete this class? Its schedule slots are deleted with it, and their upcoming bookings are cancelled and the members notified. Past bookings and coach check-ins are kept.";

/** DELETE TIME SLOT - the warning when the row holds classes. */
export function deleteTimeSlotBookingNotice(count: number | null): string {
  if (count === null) {
    return "Any upcoming bookings in this row will be cancelled and the members notified.";
  }
  return count === 1
    ? "1 upcoming booking in this row will be cancelled and the member notified."
    : `${count} upcoming bookings in this row will be cancelled and the members notified.`;
}

/** REPLACE SLOT? - appended to the move explanation. */
export function replaceSlotBookingNotice(replacedCount: number): string {
  return `When you save, the upcoming bookings of the replaced ${plural(replacedCount, "class", "classes")} will be cancelled and the members notified.`;
}

// REMOVE SPECIAL CLASS
// A special class is removed in one of two ways, and the difference matters to the
// members who booked: a takeover only stops reading differently, while a session of
// its own is deleted and its bookings are cancelled like any other slot.

export const removeSpecialTakeoverTitle = "REMOVE SPECIAL CLASS";
export const removeSpecialSessionTitle = "DELETE SPECIAL CLASS SESSION";

/** A takeover: the regular class comes back and nothing is cancelled. */
export function removeSpecialTakeoverNotice(className: string): string {
  return `${className} runs as usual on that date again. No booking is cancelled.`;
}

/** A session of its own: the slot itself goes, so its bookings go with it. */
export function removeSpecialSessionNotice(count: number | null): string {
  if (count === null) {
    return "This session is deleted. Any upcoming bookings for it will be cancelled and the members notified.";
  }
  if (count === 0) return "This session is deleted. It has no bookings.";
  return count === 1
    ? "This session is deleted. Its 1 upcoming booking will be cancelled and the member notified."
    : `This session is deleted. Its ${count} upcoming bookings will be cancelled and the members notified.`;
}

/**
 * Toast description after a delete that cancelled bookings. A delete that
 * cancelled any booking offers no Undo: restoring the slot would not restore
 * the bookings, and their members have already been told.
 */
export function cancelledBookingsToast(count: number | null): string {
  if (count === null) return "Any upcoming bookings were cancelled and the members notified.";
  return `${count} upcoming ${plural(count, "booking", "bookings")} cancelled and the ${plural(count, "member", "members")} notified.`;
}

// ONE VOCABULARY: CANCEL · DEACTIVATE · DELETE  Cancel = one date (This Week's eye, a one-time
// class, Bookings → This date only). Deactivate = every week, and it can be switched back on (the
// template's eye). Delete = permanent (the bin). Reset this date = undo one week's change (the bin
// on a This Week card that carries an override).

/** The eye acts on one date in This Week, and on a one-time class in either mode. */
export const actsOnOneDate = (slot: { specific_date?: string | null }, isWeekMode: boolean) =>
  isWeekMode || !!slot.specific_date;

/** The eye button's label. */
export function toggleSlotLabel(isCancelled: boolean, oneDate: boolean): string {
  if (oneDate) return isCancelled ? "Restore this date" : "Cancel this date";
  return isCancelled ? "Activate" : "Deactivate";
}

/** The badge on a switched-off card. */
export const cancelledSlotBadge = (oneDate: boolean) => (oneDate ? "Cancelled" : "Inactive");

/** The bin: a This Week card changed for that week only resets the date; anything else is deleted. */
export const resetsDate = (slot: { override_id?: string | null }, isWeekMode: boolean) =>
  isWeekMode && !!slot.override_id;
export const deleteSlotLabel = (resets: boolean) => (resets ? "Reset this date" : "Delete");

export const resetDateTitle = "RESET THIS DATE";
export const RESET_DATE_BUTTON = "Reset";
export function resetDateToast(className: string, date: string): string {
  return `${className} reset to the weekly schedule for ${date}`;
}

/** Bookings → the red calendar: one button for both choices. */
export const CANCEL_OR_DELETE_CLASS_LABEL = "Cancel or delete class";
export const deleteScheduleTitle = "DELETE SCHEDULE";

// CANCEL A SESSION FOR ONE DATE  Cancelling a session for a date (This Week → eye, Bookings → red
// calendar → This date only, Active unchecked on an override, a one-date class switched off)
// cancels that date's upcoming bookings and notifies the members
// (trg_cancel_bookings_on_override_cancel / _on_one_time_cancel).

export const cancelSessionTitle = "CANCEL THIS DATE";

// RESTORE A CANCELLED DATE  A date cancelled in This Week stays on the grid as a faded *Cancelled*
// card; **Restore this date** removes the cancellation. The bookings it cancelled are not brought
// back (the members were told), so every restore says so.

export const restoreSessionTitle = "RESTORE THIS DATE";
export const RESTORE_DATE_BUTTON = "Restore this date";
export const RESTORE_OR_DELETE_CLASS_LABEL = "Restore or delete class";
export const RESTORE_BOOKINGS_NOTICE =
  "Bookings cancelled for this date stay cancelled. Members book again themselves.";
export const PAST_DATE_READ_ONLY = "This session has already started, so it can no longer be changed.";
export const CANCEL_DATE_BUTTON = "Cancel this date";
export const DELETE_EVERY_WEEK_BUTTON = "Delete every week";

/** The warning before a session is cancelled for some dates. */
export function cancelSessionBookingNotice(count: number | null, dateCount = 1): string {
  const where = dateCount === 1 ? "on this date" : "on these dates";
  if (count === null) {
    return `Any upcoming bookings ${where} will be cancelled and the members notified.`;
  }
  if (count === 0) return `No one has booked this class ${where}.`;
  return count === 1
    ? `1 upcoming booking ${where} will be cancelled and the member notified.`
    : `${count} upcoming bookings ${where} will be cancelled and the members notified.`;
}

// WHY
// Cancelling a date always asks a reason from the session list; a delete that cancels
// bookings asks one from the slot list. The member's notice and My Bookings show it.

/** CANCEL THIS DATE - the question above the reasons. */
export function cancelSessionReasonPrompt(dateCount = 1): string {
  return dateCount === 1 ? "Why is the class cancelled on this date?" : "Why is the class cancelled on these dates?";
}

/** REPLACE CLASS - the class already at that time is cancelled on its date. */
export function replaceClassDescription(summary: string, conflictCount: number): string {
  return `This time is already occupied:\n\n${summary}\n\nReplace the existing class? It is cancelled on ${conflictCount === 1 ? "that date" : "those dates"}, and its upcoming bookings are cancelled and the members notified.`;
}
