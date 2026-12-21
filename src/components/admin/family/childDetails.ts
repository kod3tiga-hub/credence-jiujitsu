import {
  BELT_LEVEL_NONE, beltLevelPayload, EMPTY_STUDIO_PROFILE, medicalNotesError,
  studioProfileErrors, studioProfileFromRow, studioProfilePayload, type StudioProfileForm, type StudioProfileRow,
} from "@/lib/memberProfileFields";

/**
 * A child's part of the studio's registration form, shared by the admin Add Child and Edit Member
 * dialogs: training details, the Belt Level a guardian declares (Add Child only - Edit Member sets
 * the real belt), emergency contact, medical notes and the confidential comfort note.
 */
export interface ChildDetailsValue extends StudioProfileForm {
  belt_level: string;
  emergency_contact_name: string;
  emergency_contact_phone: string;
  medical_notes: string;
  support_notes: string;
}

export const EMPTY_CHILD_DETAILS: ChildDetailsValue = {
  ...EMPTY_STUDIO_PROFILE,
  belt_level: BELT_LEVEL_NONE,
  emergency_contact_name: "",
  emergency_contact_phone: "",
  medical_notes: "",
  support_notes: "",
};

export function childDetailsFromRow(row: (StudioProfileRow & {
  emergency_contact_name?: string | null; emergency_contact_phone?: string | null;
  medical_notes?: string | null; support_notes?: string | null;
}) | null | undefined): ChildDetailsValue {
  return {
    ...studioProfileFromRow(row),
    belt_level: BELT_LEVEL_NONE,
    emergency_contact_name: row?.emergency_contact_name ?? "",
    emergency_contact_phone: row?.emergency_contact_phone ?? "",
    medical_notes: row?.medical_notes ?? "",
    support_notes: row?.support_notes ?? "",
  };
}

/** First problem with the values, or null. A new child must have the full studio form. */
export function childDetailsError(v: ChildDetailsValue, opts: { isNew: boolean }): string | null {
  const studio = Object.values(studioProfileErrors(v, { required: opts.isNew, askProgram: opts.isNew }))[0];
  if (studio) return studio;
  if (opts.isNew && (!v.emergency_contact_name.trim() || !v.emergency_contact_phone.trim())) {
    return "Enter an emergency contact name and number";
  }
  return medicalNotesError(v.medical_notes, opts.isNew);
}

/** The update_member_details / complete_child_registration keys. */
export function childDetailsPayload(v: ChildDetailsValue, opts: { withBelt: boolean }) {
  return {
    ...studioProfilePayload({ ...v, previous_academy: opts.withBelt && v.belt_level === BELT_LEVEL_NONE ? "" : v.previous_academy }),
    ...(opts.withBelt ? beltLevelPayload(v.belt_level) : {}),
    emergency_contact_name: v.emergency_contact_name.trim() || null,
    emergency_contact_phone: v.emergency_contact_phone.trim() || null,
    medical_notes: v.medical_notes.trim() || null,
    support_notes: v.support_notes.trim() || null,
  };
}

