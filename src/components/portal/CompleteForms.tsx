import { useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useAuthContext } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { refuseWhileOffline, failureText } from "@/lib/offline";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { sanitizeText } from "@/lib/sanitize";
import { isPhoneTakenError, localPhoneDigits, PHONE_TAKEN_MESSAGE } from "@/lib/phoneNumber";
import { ADULT_BELT_COLORS, beltName } from "@/lib/beltUtils";
import { CHILD_CONSENT_LABEL } from "@/lib/familyPolicy";
import {
  BELT_LEVEL_NONE, EMPTY_STUDIO_PROFILE, MEDICAL_NONE, REFERRAL_CHANNELS, RESIDENCE_AREAS, RESIDENCE_OTHER,
  beltLevelPayload, medicalNotesError, studioProfileErrors, studioProfileFromRow, studioProfilePayload,
  type StudioProfileForm,
} from "@/lib/memberProfileFields";
import { CHECKLIST_KEYS, type ChecklistKey } from "@/lib/profileChecklist";
import { useChildConsents, useChildProfile, useOwnHealth, useOwnProfile, useSaveMemberDetails, useSaveOwnProfile } from "@/hooks/usePortalProfile";
import { PButton, PHONE_FIELD, PRIMARY_BTN, PortalPhoneInput, PortalLoading, SelectField, Spinner, Switch, type PickerOption } from "@/components/portal/PortalUI";
import { WaiverSignForm } from "@/components/portal/WaiverSignForm";
import { BeltAgeGuide, beltLevelChoices } from "@/components/shared/BeltAgeGuide";

/**
 * The one-field forms behind Ready to train and Finish Your Profile: `safety` (emergency contact + medical) and `bjj` (belt and experience) are what a first check-in
 * and the 3rd class need; the rest are optional. The same component is a page (`/user/complete/:item`),
 * and sits inside the check-in sheet when a check-in is refused. It saves through the paths Profile
 * already uses - an adult's own `users` row (`useSaveOwnProfile`), a child's or anyone's `members` row
 * (`update_member_details`) - and tells its caller when it is done.
 */

const LABEL = "text-[14px] font-bold text-white";
const ERROR = "m-0 text-[14px] leading-[1.5] text-portal-danger";

const EXPERIENCE: PickerOption[] = [
  { value: "some_experience", label: "Less than 1 year" },
  { value: "intermediate", label: "1–3 years" },
  { value: "advanced", label: "More than 3 years" },
];

const ADULT_BELT_OPTIONS: PickerOption[] = [
  { value: BELT_LEVEL_NONE, label: "No Experience" },
  ...ADULT_BELT_COLORS.map((c) => ({ value: c, label: beltName(c) })),
];

const AREA_OPTIONS: PickerOption[] = [
  ...RESIDENCE_AREAS.map((a) => ({ value: a.value, label: a.value })),
  { value: RESIDENCE_OTHER, label: "Other" },
];
const REFERRAL_OPTIONS: PickerOption[] = REFERRAL_CHANNELS.map((c) => ({ value: c.value, label: c.label }));

export interface CompleteFormProps {
  item: ChecklistKey;
  /** The person's members row (a child's, or the account holder's own). */
  memberId: string;
  isChild: boolean;
  /** "your" or "Aisha's". */
  whose: string;
  /** A child's full name (the waiver is signed on their behalf). */
  memberName?: string;
  /** Called after the answer was saved. */
  onDone: () => void;
}

/** Where a form saves: the account's own row for an adult, the members row for a child. */
function useItemSaver(memberId: string, isChild: boolean) {
  const queryClient = useQueryClient();
  const saveOwn = useSaveOwnProfile();
  const saveDetails = useSaveMemberDetails();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /** Runs a save; true when it landed. A refusal is shown on the form, never as a raw message. */
  const run = async (write: (api: { own: typeof saveOwn; details: (d: Record<string, string | number | boolean | null>) => Promise<void> }) => Promise<void>): Promise<boolean> => {
    setBusy(true);
    setError(null);
    try {
      await write({ own: saveOwn, details: (d) => saveDetails(memberId, d) });
      void queryClient.invalidateQueries({ queryKey: ["member-dashboard"] });
      void queryClient.invalidateQueries({ queryKey: ["member-profile"] });
      void queryClient.invalidateQueries({ queryKey: ["my-family"] });
      void queryClient.invalidateQueries({ queryKey: ["managed-members"] });
      return true;
    } catch (e) {
      if (isPhoneTakenError(e as { code?: string; message?: string })) setError(PHONE_TAKEN_MESSAGE);
      else setError(failureText(e, "Your answer wasn't saved. Check your connection and try again."));
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, setError, run, isChild };
}

function SaveButton({ busy, children = "Save" }: { busy: boolean; children?: ReactNode }) {
  return (
    <PButton type="submit" tier="primary" disabled={busy} aria-busy={busy} className={cn(PRIMARY_BTN, "min-h-[52px] w-full text-[17px]")}>
      {busy ? <><Spinner />Saving…</> : children}
    </PButton>
  );
}

function Field({ label, children, error }: { label: string; children: ReactNode; error?: string | null }) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className={LABEL}>{label}</span>
      {children}
      {error && <p data-err="" className={ERROR}>{error}</p>}
    </div>
  );
}

// Emergency contact + medical (stage 2, before the first check-in)

function SafetyForm({ memberId, isChild, whose, onDone }: Omit<CompleteFormProps, "item">) {
  const { profile } = useAuthContext();
  const own = useOwnProfile();
  const child = useChildProfile(isChild ? memberId : null);
  const health = useOwnHealth();
  const row = isChild ? child.data : own.data;
  const saver = useItemSaver(memberId, isChild);
  const [name, setName] = useState(row?.emergency_contact_name ?? "");
  const [phone, setPhone] = useState(row?.emergency_contact_phone ?? "");
  const [medical, setMedical] = useState((isChild ? child.data?.medical_notes : health.data?.medical_notes) ?? "");
  const [errors, setErrors] = useState<{ name?: string; phone?: string; medical?: string }>({});
  const p = profile as { full_name?: string | null; phone?: string | null } | null;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const next: typeof errors = {};
    if (name.trim().length < 2) next.name = "Enter the contact's name.";
    const digits = localPhoneDigits(phone);
    if (digits.length < 8 || digits.length > 13) next.phone = "Enter a phone number we can call.";
    const medicalError = medicalNotesError(medical);
    if (medicalError) next.medical = `Fill this in, or tap “I have none”.`;
    setErrors(next);
    if (Object.keys(next).length) return;
    const ok = await saver.run(async ({ own: saveOwn, details }) => {
      if (isChild) {
        await details({ emergency_contact_name: sanitizeText(name.trim()), emergency_contact_phone: phone, medical_notes: sanitizeText(medical.trim()) });
      } else {
        await saveOwn({ emergency_contact_name: name, emergency_contact_phone: phone });
        await details({ medical_notes: sanitizeText(medical.trim()) });
      }
    });
    if (ok) {
      toast({ title: "Saved. Thank you." });
      onDone();
    }
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-5" noValidate>
      <p className="m-0 text-[16px] leading-[1.5] text-portal-sub">
        If {isChild ? whose.replace(/'s$/, "") : "you"} {isChild ? "gets" : "get"} hurt, the coach calls this person. Add {whose} health notes too, so the coach knows what to watch for.
      </p>
      {isChild && p?.full_name && (
        <button type="button" className="min-h-11 self-start text-[15px] font-semibold text-portal-sage underline-offset-4 hover:underline"
          onClick={() => { setName(p.full_name ?? ""); setPhone(p.phone ?? ""); }}>
          Use My Details
        </button>
      )}
      <Field label="Emergency contact name" error={errors.name}>
        <input aria-label="Emergency contact name" value={name} maxLength={100} onChange={(e) => setName(e.target.value)} placeholder="Name" className={PHONE_FIELD} />
      </Field>
      <Field label="Emergency contact phone" error={errors.phone}>
        <PortalPhoneInput value={phone} onChange={setPhone} className={PHONE_FIELD} invalid={!!errors.phone} />
      </Field>
      <Field label="Medical conditions or allergies" error={errors.medical}>
        <textarea aria-label="Medical conditions or allergies" rows={4} value={medical} onChange={(e) => setMedical(e.target.value)} placeholder="Anything the coach should know" className={cn(PHONE_FIELD, "resize-y py-3")} />
        <button type="button" className="min-h-11 self-start text-[15px] font-semibold text-portal-sage underline-offset-4 hover:underline" onClick={() => setMedical(MEDICAL_NONE)}>
          I have none
        </button>
      </Field>
      {saver.error && <p data-err="" className={ERROR}>{saver.error}</p>}
      <SaveButton busy={saver.busy} />
    </form>
  );
}

// Belt and experience (after the grace of classes)

function BjjForm({ memberId, isChild, whose, onDone }: Omit<CompleteFormProps, "item">) {
  const own = useOwnProfile();
  const child = useChildProfile(isChild ? memberId : null);
  const dob = (isChild ? child.data?.date_of_birth : own.data?.date_of_birth) ?? null;
  const options = isChild ? beltLevelChoices(dob) : ADULT_BELT_OPTIONS;
  const saver = useItemSaver(memberId, isChild);
  const [level, setLevel] = useState("");
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!level) return setError("Choose a belt level, or No Experience.");
    setError(null);
    const payload = beltLevelPayload(level);
    const ok = await saver.run(async ({ own: saveOwn, details }) => {
      if (isChild) await details(payload);
      else await saveOwn(payload);
    });
    if (ok) {
      toast({ title: "Saved. Thank you." });
      onDone();
    }
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-5" noValidate>
      <p className="m-0 text-[16px] leading-[1.5] text-portal-sub">
        Pick {whose} belt, or No Experience. The coach confirms stripes in class.
      </p>
      <SelectField label="Belt level" placeholder="Choose one" options={options} value={level} onChange={(v) => { setLevel(v); setError(null); }} />
      {/* A child's list follows their age: the rule and the belts drawn. */}
      {isChild && <BeltAgeGuide dateOfBirth={dob} />}
      {(error || saver.error) && <p data-err="" className={ERROR}>{error ?? saver.error}</p>}
      <SaveButton busy={saver.busy} />
    </form>
  );
}

// Optional studio fields

type StudioItem = "weight" | "height" | "residence" | "school" | "academy" | "referral";

const STUDIO_COLUMNS: Record<StudioItem, (keyof StudioProfileForm)[]> = {
  weight: ["weight_kg"],
  height: ["height_cm"],
  residence: ["residence_area", "residence_other"],
  school: ["institution"],
  academy: ["previous_academy"],
  referral: ["referral_source", "referral_detail"],
};

function StudioForm({ item, memberId, isChild, onDone }: Omit<CompleteFormProps, "whose"> & { item: StudioItem }) {
  const own = useOwnProfile();
  const child = useChildProfile(isChild ? memberId : null);
  const [form, setForm] = useState<StudioProfileForm>(() => studioProfileFromRow(isChild ? child.data : own.data));
  const saver = useItemSaver(memberId, isChild);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const set = (patch: Partial<StudioProfileForm>) => setForm((f) => ({ ...f, ...patch }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const all = studioProfileErrors({ ...EMPTY_STUDIO_PROFILE, ...form }, { required: false });
    const mine = Object.fromEntries(Object.entries(all).filter(([k]) => (STUDIO_COLUMNS[item] as string[]).includes(k)));
    // Left empty: nothing to save, nothing to complain about.
    const emptyAnswer = STUDIO_COLUMNS[item].every((k) => !String(form[k] ?? "").trim());
    if (emptyAnswer) return setErrors({ [STUDIO_COLUMNS[item][0]]: "Add an answer to save." });
    setErrors(mine);
    if (Object.keys(mine).length) return;
    const payload = studioProfilePayload(form);
    const column = item === "weight" ? "weight_kg" : item === "height" ? "height_cm" : item === "residence" ? "residence_area" : item === "school" ? "institution" : item === "academy" ? "previous_academy" : "referral_source";
    const value = payload[column as keyof typeof payload] as string | number | null;
    const ok = await saver.run(async ({ own: saveOwn, details }) => {
      if (isChild) await details({ [column]: value });
      else await saveOwn({ [column]: value } as never);
    });
    if (ok) {
      toast({ title: "Saved. Thank you." });
      onDone();
    }
  };

  const text = (key: keyof StudioProfileForm, label: string, extra: { inputMode?: "decimal" | "text"; placeholder?: string } = {}) => (
    <Field label={label} error={errors[key]}>
      <input aria-label={label} value={form[key]} inputMode={extra.inputMode} placeholder={extra.placeholder} onChange={(e) => set({ [key]: e.target.value } as Partial<StudioProfileForm>)} className={PHONE_FIELD} />
    </Field>
  );

  return (
    <form onSubmit={submit} className="flex flex-col gap-5" noValidate>
      {item === "weight" && text("weight_kg", "Weight (kg)", { inputMode: "decimal", placeholder: "e.g. 67.5" })}
      {item === "height" && text("height_cm", "Height (cm)", { inputMode: "decimal", placeholder: "e.g. 172" })}
      {item === "school" && text("institution", isChild ? "School" : "School or workplace")}
      {item === "academy" && text("previous_academy", "Previous academy")}
      {item === "residence" && (
        <>
          <SelectField label="Area of residence" placeholder="Choose one" options={AREA_OPTIONS} value={form.residence_area} onChange={(v) => set({ residence_area: v })} />
          {form.residence_area === RESIDENCE_OTHER && text("residence_other", "Area of residence")}
          {errors.residence_area && <p data-err="" className={ERROR}>{errors.residence_area}</p>}
        </>
      )}
      {item === "referral" && (
        <>
          <SelectField label="How did you hear about us?" placeholder="Choose one" options={REFERRAL_OPTIONS} value={form.referral_source} onChange={(v) => set({ referral_source: v })} />
          {form.referral_source && text("referral_detail", "Details (optional)")}
          {errors.referral_source && <p data-err="" className={ERROR}>{errors.referral_source}</p>}
        </>
      )}
      {saver.error && <p data-err="" className={ERROR}>{saver.error}</p>}
      <SaveButton busy={saver.busy} />
    </form>
  );
}

// How long trained (adult)

function TrainedForm({ memberId, isChild, onDone }: Omit<CompleteFormProps, "item" | "whose">) {
  const saver = useItemSaver(memberId, isChild);
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!value) return setError("Choose one to save.");
    const ok = await saver.run(async ({ own: saveOwn }) => saveOwn({ experience_level: value }));
    if (ok) {
      toast({ title: "Saved. Thank you." });
      onDone();
    }
  };
  return (
    <form onSubmit={submit} className="flex flex-col gap-5" noValidate>
      <SelectField label="How long have you trained?" placeholder="Choose one" options={EXPERIENCE} value={value} onChange={(v) => { setValue(v); setError(null); }} />
      {(error || saver.error) && <p data-err="" className={ERROR}>{error ?? saver.error}</p>}
      <SaveButton busy={saver.busy} />
    </form>
  );
}

// A child's comfort note (coach-only)

function ComfortForm({ memberId, isChild, whose, onDone }: Omit<CompleteFormProps, "item">) {
  const child = useChildProfile(isChild ? memberId : null);
  const saver = useItemSaver(memberId, isChild);
  const [note, setNote] = useState(child.data?.support_notes ?? "");
  const [error, setError] = useState<string | null>(null);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!note.trim()) return setError("Add a note to save.");
    if (note.trim().length > 1000) return setError("Keep it under 1000 characters.");
    const ok = await saver.run(async ({ details }) => details({ support_notes: sanitizeText(note.trim()) }));
    if (ok) {
      toast({ title: "Saved. Thank you." });
      onDone();
    }
  };
  return (
    <form onSubmit={submit} className="flex flex-col gap-5" noValidate>
      <p className="m-0 text-[16px] leading-[1.5] text-portal-sub">Anything that helps {whose.replace(/'s$/, "")} feel comfortable on the mat. Only the coaches see this.</p>
      <textarea aria-label="What helps them feel comfortable" rows={4} value={note} onChange={(e) => { setNote(e.target.value); setError(null); }} className={cn(PHONE_FIELD, "resize-y py-3")} />
      {(error || saver.error) && <p data-err="" className={ERROR}>{error ?? saver.error}</p>}
      <SaveButton busy={saver.busy} />
    </form>
  );
}

// A child's photo / recognition / marketing choices

const OPTIONAL_CONSENTS = ["photo", "public_recognition", "marketing"] as const;

function ConsentsForm({ memberId, isChild, onDone }: Omit<CompleteFormProps, "item" | "whose">) {
  const consents = useChildConsents([memberId]);
  const saver = useItemSaver(memberId, isChild);
  const [on, setOn] = useState<Record<string, boolean>>(() => Object.fromEntries(OPTIONAL_CONSENTS.map((t) => [t, (consents.data ?? []).some((c) => c.consent_type === t && !c.withdrawn_at)])));
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await saver.run(async () => {
      for (const type of OPTIONAL_CONSENTS) {
        refuseWhileOffline("change");
        const { error } = await supabase.rpc("set_child_consent", { p_member_id: memberId, p_type: type, p_allow: !!on[type] });
        if (error) throw error;
      }
    });
    if (ok) {
      toast({ title: "Saved. Thank you." });
      onDone();
    }
  };
  return (
    <form onSubmit={submit} className="flex flex-col gap-5" noValidate>
      <p className="m-0 text-[16px] leading-[1.5] text-portal-sub">Choose what the academy may do. You can change these any time on Family.</p>
      <div className="flex flex-col gap-4">
        {OPTIONAL_CONSENTS.map((t) => (
          <div key={t} className="flex items-center justify-between gap-4">
            <span className="flex min-w-0 flex-col gap-0.5">
              <span className="text-[16px] font-semibold text-white">{CHILD_CONSENT_LABEL[t][0]}</span>
              <span className="text-[14px] text-portal-sub">{CHILD_CONSENT_LABEL[t][1]}</span>
            </span>
            <Switch on={!!on[t]} label={CHILD_CONSENT_LABEL[t][0]} onToggle={() => setOn((s) => ({ ...s, [t]: !s[t] }))} />
          </div>
        ))}
      </div>
      {saver.error && <p data-err="" className={ERROR}>{saver.error}</p>}
      <SaveButton busy={saver.busy} />
    </form>
  );
}

// The switch

export const isCompleteKey = (v: unknown): v is ChecklistKey => (CHECKLIST_KEYS as readonly unknown[]).includes(v);

/**
 * The form for one checklist item. The forms seed their fields once, so this waits for what they read:
 * the person's row, an adult's medical notes, a child's consents. A load that failed says so (a form
 * opened on defaults and saved would overwrite the real answer).
 */
export function CompleteItemForm(props: CompleteFormProps) {
  const { item, memberId, isChild } = props;
  const own = useOwnProfile();
  const child = useChildProfile(isChild ? memberId : null);
  const health = useOwnHealth();
  const consents = useChildConsents(item === "consents" && isChild ? [memberId] : []);
  const needed = [
    item === "waiver" ? null : isChild ? child : own,
    item === "safety" && !isChild ? health : null,
    item === "consents" && isChild ? consents : null,
  ].filter((q): q is NonNullable<typeof q> => q !== null);
  if (needed.some((q) => q.isError)) {
    return (
      <div className="flex flex-col gap-3">
        <p data-err="" className={ERROR}>We couldn't load this form. Check your connection and try again.</p>
        <PButton tier="secondary" onClick={() => needed.forEach((q) => void q.refetch())} className="min-h-12 self-start px-5 text-[15px]">Try again</PButton>
      </div>
    );
  }
  if (needed.some((q) => q.isPending)) return <PortalLoading />;
  switch (item) {
    case "waiver": return <WaiverSignForm memberId={memberId} isChild={isChild} memberName={props.memberName} onDone={props.onDone} />;
    case "safety": return <SafetyForm memberId={memberId} isChild={isChild} whose={props.whose} onDone={props.onDone} />;
    case "bjj": return <BjjForm memberId={memberId} isChild={isChild} whose={props.whose} onDone={props.onDone} />;
    case "trained": return <TrainedForm memberId={memberId} isChild={isChild} onDone={props.onDone} />;
    case "comfort": return <ComfortForm memberId={memberId} isChild={isChild} whose={props.whose} onDone={props.onDone} />;
    case "consents": return <ConsentsForm memberId={memberId} isChild={isChild} onDone={props.onDone} />;
    default: return <StudioForm item={item} memberId={memberId} isChild={isChild} onDone={props.onDone} />;
  }
}
