import { useState } from "react";
import { audienceForDob } from "@/lib/packageAudience";
import { useAddChild, useOwnProfile } from "@/hooks/usePortalProfile";
import { CHILD_CONSENT_LABEL, CONSENT_TYPES, GUARDIAN_AGREEMENT_TEXT, REQUIRED_CONSENT_TYPES } from "@/lib/familyPolicy";
import { useClasses } from "@/hooks/useContent";
import {
  BELT_LEVEL_NONE, beltLevelPayload, EMPTY_STUDIO_PROFILE, fittingBeltLevel, MEDICAL_NONE, medicalNotesError, programOptions,
  REFERRAL_CHANNELS, referralChannelOption, RESIDENCE_AREAS, RESIDENCE_OTHER,
  studioProfileErrors, studioProfilePayload, type StudioProfileForm,
} from "@/lib/memberProfileFields";
import { birthDatePickerProps } from "@/lib/datePickerRanges";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import {
  PortalFullSheet, DateField, DESKTOP_FIELD, PButton, PHONE_FIELD, PortalDialog, PortalPhoneInput, PortalSelect, PRIMARY_BTN, READ_ONLY_FIELD,
} from "@/components/portal/PortalUI";
import { GuardianContactToggle, useGuardianContact } from "@/components/portal/GuardianContactToggle";
import { BeltAgeGuide, beltLevelChoices } from "@/components/shared/BeltAgeGuide";

/**
 * Add Child (`add_child_as_guardian` + `complete_child_registration`): the studio's registration
 * form for a child, filled by the parent. The guardian link starts pending - the academy verifies
 * the parent before it books or invoices the child. Used by Family and by the plan page's "Who is
 * this for?", which preselects the new child through `onAdded`.
 */

const CONSENT_LABEL = CHILD_CONSENT_LABEL;

export function AddChildDialog({ open, onOpenChange, desktop, onAdded }: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  desktop: boolean;
  /** Called with the new child's member id once they are added. */
  onAdded?: (memberId: string) => void;
}) {
  const add = useAddChild();
  const [name, setName] = useState("");
  const [dob, setDob] = useState("");
  const [gender, setGender] = useState("");
  const [consents, setConsents] = useState<string[]>([...REQUIRED_CONSENT_TYPES]);
  // The rest of the studio's registration form (memberProfileFields.ts).
  const [studio, setStudio] = useState<StudioProfileForm>(EMPTY_STUDIO_PROFILE);
  const [beltLevel, setBeltLevel] = useState(BELT_LEVEL_NONE);
  const [ecName, setEcName] = useState("");
  const [ecPhone, setEcPhone] = useState("");
  const { data: guardian } = useOwnProfile();
  const guardianContact = useGuardianContact({
    guardian, name: ecName, phone: ecPhone, start: "off",
    setContact: (n, p) => { setEcName(n); setEcPhone(p); },
  });
  const [medical, setMedical] = useState("");
  const [support, setSupport] = useState("");
  const [agree, setAgree] = useState(false);
  const { data: classes = [] } = useClasses();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const setStudioField = (k: keyof StudioProfileForm) => (e: React.ChangeEvent<HTMLInputElement>) => setStudio((p) => ({ ...p, [k]: e.target.value }));
  const reset = () => {
    setName(""); setDob(""); setGender(""); setConsents([...REQUIRED_CONSENT_TYPES]); setError("");
    setStudio(EMPTY_STUDIO_PROFILE); setBeltLevel(BELT_LEVEL_NONE); setEcName(""); setEcPhone(""); setMedical(""); setSupport(""); setAgree(false);
    guardianContact.reset();
  };
  const close = (o: boolean) => { if (busy) return; if (!o) reset(); onOpenChange(o); };
  // A belt level the new date of birth does not allow goes back to "No Experience".
  const changeDob = (next: string) => { setDob(next); setBeltLevel((b) => fittingBeltLevel(b, next || null, BELT_LEVEL_NONE)); };

  const submit = async () => {
    if (name.trim().length < 2) return setError("Enter your child’s full name.");
    if (!dob) return setError("Enter your child’s date of birth.");
    if (!gender) return setError("Choose your child’s gender.");
    const studioError = Object.values(studioProfileErrors(studio, { required: true, askProgram: true }))[0];
    if (studioError) return setError(studioError);
    if (!ecName.trim() || !ecPhone.trim()) return setError("Enter an emergency contact name and number.");
    const medicalError = medicalNotesError(medical);
    if (medicalError) return setError(medicalError);
    if (!agree) return setError("Please agree to the Membership Terms and the waiver for your child.");
    setBusy(true);
    try {
      const memberId = await add({
        fullName: name, dateOfBirth: dob, gender, consents,
        details: {
          ...studioProfilePayload({ ...studio, previous_academy: beltLevel === BELT_LEVEL_NONE ? "" : studio.previous_academy }),
          ...beltLevelPayload(beltLevel),
          emergency_contact_name: ecName.trim(),
          emergency_contact_phone: ecPhone.trim(),
          medical_notes: medical.trim(),
          support_notes: support.trim() || null,
        },
        acceptTerms: true,
      });
      toast({ title: `${name.trim()} added. The academy will verify you as guardian.` });
      reset();
      onOpenChange(false);
      if (memberId) onAdded?.(memberId);
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : "Could not add your child. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  const field = desktop ? DESKTOP_FIELD : cn(PHONE_FIELD, "min-h-[52px]");
  const label = "text-[14px] font-bold text-white";
  const input = (id: string, text: string, value: string, onChange: (e: React.ChangeEvent<HTMLInputElement>) => void, placeholder = "", inputMode?: "decimal" | "tel") => (
    <div className="flex flex-col gap-1.5">
      <label className={label} htmlFor={id}>{text}</label>
      <input id={id} type="text" inputMode={inputMode} value={value} onChange={onChange} placeholder={placeholder} className={field} />
    </div>
  );
  const area = (id: string, text: string, value: string, set: (v: string) => void, placeholder: string) => (
    <div className="flex flex-col gap-1.5">
      <label className={label} htmlFor={id}>{text}</label>
      <textarea id={id} rows={3} maxLength={1000} value={value} onChange={(e) => set(e.target.value)} placeholder={placeholder} className={cn(field, "min-h-[88px] resize-y py-3")} />
    </div>
  );
  const header = (
    <div className="flex items-center justify-between gap-3">
      <span className={cn("font-semibold text-white", desktop ? "text-[24px] font-bold" : "text-[24px]")}>Add Child</span>
      <button type="button" onClick={() => close(false)} className="min-h-11 border-0 bg-transparent px-1 text-[16px] font-bold text-portal-sage">Cancel</button>
    </div>
  );
  // Each field once; the phone stacks them, desktop lays them out in two-column sections.
  const nameField = (
    <div className="flex flex-col gap-1.5">
      <label className={label} htmlFor="ac-name">Child’s full name</label>
      <input id="ac-name" type="text" value={name} onChange={(e) => setName(e.target.value)} placeholder="As on their ID or birth certificate" className={field} />
    </div>
  );
  const dobField = (
    <DateField {...birthDatePickerProps("child")} label="Date of birth" value={dob} onChange={changeDob} allowClear={false} field={field} labelClassName={label} />
  );
  const genderField = (
    <div className="flex flex-col gap-1.5">
      <span className={label}>Gender</span>
      <div className="grid grid-cols-2 gap-2">
        {[["female", "Female"], ["male", "Male"]].map(([v, l]) => {
          const on = gender === v;
          return (
            <button key={v} type="button" onClick={() => setGender(on ? "" : v)} className="min-h-12 rounded-xl border px-4 text-left text-[16px] font-semibold text-white" style={{ background: on ? "rgba(141,176,151,.12)" : "transparent", borderColor: on ? "#8db097" : "#333333" }}>
              {l}
            </button>
          );
        })}
      </div>
    </div>
  );
  const bodyFields = (
    <div className="grid grid-cols-2 gap-3">
      {input("ac-weight", "Weight (kg)", studio.weight_kg, setStudioField("weight_kg"), "e.g. 25", "decimal")}
      {input("ac-height", "Height (cm)", studio.height_cm, setStudioField("height_cm"), "e.g. 120", "decimal")}
    </div>
  );
  const schoolField = input("ac-school", "School", studio.institution, setStudioField("institution"), "The school your child attends");
  const areaField = (
    <div className="flex flex-col gap-1.5">
      <span className={label}>Area of residence</span>
      <PortalSelect ariaLabel="Area of residence" value={studio.residence_area} onChange={(v) => setStudio((p) => ({ ...p, residence_area: v }))} className={field}
        options={[{ value: "", label: "Choose an area" }, ...RESIDENCE_AREAS.map((a) => ({ value: a.value, label: a.value })), { value: RESIDENCE_OTHER, label: "Other" }]} />
    </div>
  );
  const areaOtherField = studio.residence_area === RESIDENCE_OTHER && input("ac-area", "Your area", studio.residence_other, setStudioField("residence_other"), "Type the area");
  const beltField = (
    <div className="flex flex-col gap-1.5">
      <span className={label}>Belt level</span>
      <PortalSelect ariaLabel="Belt level" value={beltLevel} onChange={setBeltLevel} className={field}
        options={beltLevelChoices(dob || null)} />
      {/* Why the list follows the child's age, with the belts drawn. */}
      <BeltAgeGuide dateOfBirth={dob || null} />
    </div>
  );
  const prevAcademyField = beltLevel !== BELT_LEVEL_NONE && input("ac-prev", "Previous academy / gym", studio.previous_academy, setStudioField("previous_academy"), "If any");
  const referralField = (
    <div className="flex flex-col gap-1.5">
      <span className={label}>How did you hear about us?</span>
      <PortalSelect ariaLabel="How did you hear about us?" value={studio.referral_source} onChange={(v) => setStudio((p) => ({ ...p, referral_source: v }))} className={field}
        options={[{ value: "", label: "Choose one" }, ...REFERRAL_CHANNELS.map((c) => ({ value: c.value, label: c.label }))]} />
    </div>
  );
  const referralOption = referralChannelOption(studio.referral_source);
  const referralDetailField = referralOption && input("ac-ref", referralOption.detailLabel, studio.referral_detail, setStudioField("referral_detail"), referralOption.detailPlaceholder);
  const classField = (
    <div className="flex flex-col gap-1.5">
      <span className={label}>Which class is your child registering for?</span>
      <PortalSelect ariaLabel="Class" value={studio.program_interest} onChange={(v) => setStudio((p) => ({ ...p, program_interest: v }))} className={field}
        options={[{ value: "", label: "Choose a class" }, ...programOptions(classes, audienceForDob(dob).audience)]} />
    </div>
  );
  // Ticked: the guardian's own name and number, read-only (GuardianContactToggle).
  const ecLocked = guardianContact.ticked;
  const ecToggle = <GuardianContactToggle contact={guardianContact} />;
  const ecNameField = (
    <div className="flex flex-col gap-1.5">
      <label className={label} htmlFor="ac-ec-name">Emergency contact name</label>
      <input id="ac-ec-name" type="text" value={ecName} readOnly={ecLocked} onChange={(e) => setEcName(e.target.value)} placeholder="Who should we call?" className={cn(field, ecLocked && READ_ONLY_FIELD)} />
    </div>
  );
  const ecPhoneField = (
    <div className="flex flex-col gap-1.5">
      <label className={label} htmlFor="ac-ec-phone">Emergency contact number</label>
      <PortalPhoneInput id="ac-ec-phone" value={ecPhone} onChange={setEcPhone} readOnly={ecLocked} className={field} />
    </div>
  );
  const medicalField = area("ac-medical", "Medical conditions / allergies", medical, setMedical, `If none, write "${MEDICAL_NONE}"`);
  const supportField = area("ac-support", "Anything that helps your child feel comfortable? (optional)", support, setSupport, "Sensory, developmental, learning or medical considerations — kept confidential, coaches only");
  const consentCards = CONSENT_TYPES.map((t) => {
    const req = REQUIRED_CONSENT_TYPES.includes(t);
    const on = req || consents.includes(t);
    return (
      <button
        key={t}
        type="button"
        role="checkbox"
        aria-checked={on}
        onClick={() => !req && setConsents((c) => (c.includes(t) ? c.filter((x) => x !== t) : [...c, t]))}
        className="flex min-h-[52px] w-full items-start gap-3 rounded-xl border border-portal-edge bg-portal-bg px-4 py-3 text-left"
        style={{ cursor: req ? "default" : "pointer" }}
      >
        <span className="flex h-[22px] w-[22px] flex-none items-center justify-center rounded-md border-2" style={{ borderColor: on ? "#8db097" : "#4d4d4d", background: on ? "#8db097" : "transparent" }}>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#0a0a0a" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" style={{ opacity: on ? 1 : 0 }} aria-hidden><path d="M20 6 9 17l-5-5" /></svg>
        </span>
        <span className="flex flex-1 flex-col gap-0.5">
          <span className="text-[15px] font-semibold text-white">{CONSENT_LABEL[t][0]}</span>
          <span className="text-[13px] leading-[1.5] text-portal-sub">{CONSENT_LABEL[t][1]}</span>
        </span>
      </button>
    );
  });
  const agreeBox = (
    <button
      type="button"
      role="checkbox"
      aria-checked={agree}
      onClick={() => setAgree((a) => !a)}
      className="flex min-h-[52px] w-full items-start gap-3 rounded-xl border border-portal-edge bg-portal-bg px-4 py-3 text-left"
    >
      <span className="flex h-[22px] w-[22px] flex-none items-center justify-center rounded-md border-2" style={{ borderColor: agree ? "#8db097" : "#4d4d4d", background: agree ? "#8db097" : "transparent" }}>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#0a0a0a" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" style={{ opacity: agree ? 1 : 0 }} aria-hidden><path d="M20 6 9 17l-5-5" /></svg>
      </span>
      <span className="text-[14px] leading-[1.5] text-portal-soft">
        {GUARDIAN_AGREEMENT_TEXT}
      </span>
    </button>
  );
  const verifyNote = "The academy will verify you as guardian before you can book classes for your child.";
  const sectionTitle = "text-[13px] font-bold uppercase tracking-[.06em] text-portal-sub";

  const form = (
    <>
      {nameField}
      {dobField}
      {genderField}
      {bodyFields}
      {schoolField}
      {areaField}
      {areaOtherField}
      {beltField}
      {prevAcademyField}
      {referralField}
      {referralDetailField}
      {classField}
      <span className={cn(sectionTitle, "mt-1")}>Emergency &amp; medical</span>
      {ecToggle}
      {ecNameField}
      {ecPhoneField}
      {medicalField}
      {supportField}
      <div className="flex flex-col gap-2">
        <span className={label}>Consents</span>
        {consentCards}
      </div>
      {agreeBox}
      <p className="m-0 rounded-xl bg-portal-raised px-4 py-3 text-[14px] leading-[1.5] text-portal-soft">{verifyNote}</p>
    </>
  );

  // Desktop: two columns per section. A field that appears on an answer stays under the field that
  // asked for it (a column stack), so nothing jumps into the other column.
  const section = (title: string, children: React.ReactNode, className = "") => (
    <section className="flex flex-col gap-4">
      <h3 className={cn(sectionTitle, "m-0")}>{title}</h3>
      <div className={cn("grid grid-cols-2 gap-x-6 gap-y-4", className)}>{children}</div>
    </section>
  );
  const stack = (...children: React.ReactNode[]) => <div className="flex flex-col gap-4">{children}</div>;
  const desktopForm = (
    <>
      {section("Your child", (
        <>
          {nameField}
          {dobField}
          {genderField}
          {bodyFields}
          {stack(schoolField)}
          {stack(areaField, areaOtherField)}
        </>
      ))}
      {section("Training", (
        <>
          {stack(classField, referralField, referralDetailField)}
          {stack(beltField, prevAcademyField)}
        </>
      ))}
      {section("Emergency & medical", (
        <>
          <div className="col-span-2">{ecToggle}</div>
          {ecNameField}
          {ecPhoneField}
          {medicalField}
          {supportField}
        </>
      ), "items-end")}
      <section className="flex flex-col gap-4">
        <h3 className={cn(sectionTitle, "m-0")}>Consents</h3>
        <div className="grid grid-cols-2 gap-3">{consentCards}</div>
        {agreeBox}
      </section>
    </>
  );
  const errorLine = error && <p role="alert" className="m-0 text-[14px] leading-[1.5] text-portal-danger">{error}</p>;
  const addButton = <PButton tier="primary" disabled={busy} onClick={submit} className={cn(PRIMARY_BTN, desktop ? "min-h-12 flex-none px-6 text-[16px]" : "min-h-[52px] w-full text-[17px]")}>{busy ? "Adding…" : "Add Child"}</PButton>;

  if (desktop)
    return (
      <PortalDialog open={open} onOpenChange={close} width={960} label="Add child" className="gap-0 overflow-hidden p-0">
        <div className="flex-none border-b border-portal-line px-8 pb-4 pt-6">{header}</div>
        <div className="flex min-h-0 flex-1 flex-col gap-7 overflow-y-auto px-8 py-6">{desktopForm}</div>
        <div className="flex flex-none flex-col gap-3 border-t border-portal-line px-8 py-4">
          {errorLine}
          <div className="flex items-center justify-between gap-6">
            <p className="m-0 text-[14px] leading-[1.5] text-portal-soft">{verifyNote}</p>
            {addButton}
          </div>
        </div>
      </PortalDialog>
    );
  // About twenty fields: a full-screen sheet with Add Child pinned at the bottom, not a centred pop-up.
  return (
    <PortalFullSheet open={open} onOpenChange={close} label="Add child" header={header} footer={<>{errorLine}{addButton}</>}>
      {form}
    </PortalFullSheet>
  );
}
