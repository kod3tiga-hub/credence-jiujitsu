import { useEffect, useRef, useState, type ReactNode } from "react";
import { isFreeTrial, isVisitPass } from "@/lib/membershipStatus";
import { visitPassOfferLine } from "@/lib/visitPassMember";
import { prefersReducedMotion } from "@/lib/portalMotion";
import { Link } from "react-router-dom";
import { ArrowUpRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { getClassPath } from "@/lib/classPath";
import { formatIDR } from "@/lib/format";
import { getMemberStage } from "@/lib/agePolicy";
import { ADULT_BELT_COLORS, beltName } from "@/lib/beltUtils";
import { CHILD_CONSENT_LABEL, CONSENT_TYPES, GUARDIAN_AGREEMENT_TEXT, REQUIRED_CONSENT_TYPES, UNDER_18_SIGNUP_MESSAGE, type ConsentType } from "@/lib/familyPolicy";
import { classesInPlan, type AudienceClass } from "@/lib/packageAudience";
import {
  BELT_LEVEL_NONE,
  beltLevelOptions,
  fittingBeltLevel,
  PROGRAM_DROP_IN,
  PROGRAM_PRIVATE,
  programOptions,
  REFERRAL_CHANNELS,
  REFERRAL_DETAIL_MAX,
  referralChannelOption,
  RESIDENCE_AREAS,
  RESIDENCE_OTHER,
  type PackagePlan,
  type StudioProfileForm,
} from "@/lib/memberProfileFields";
import { dobFromParts, type ChildForm, type Errors, type RegisterForm } from "@/lib/registrationValidation";
import type { StepId } from "@/lib/registrationFlow";
import { ClassPhotoImg, PortalSelect } from "@/components/portal/PortalUI";
import { AUTH_INPUT_CLS } from "@/components/shared/AuthShell";
import {
  AgreementCheckbox,
  ChoiceGroup,
  DobInput,
  Field,
  PasswordInput,
  PhoneInput,
  StepTitle,
  SubTitle,
  TextArea,
  TextInput,
  useRegisterDesktop,
  type LegalDoc,
} from "@/components/register/RegisterUI";
import { RECOMMENDED_FIRST_TIMER_PLAN_ID, REGISTER_COPY } from "@/components/register/registerCopy";
import { WaiverSigner } from "@/components/register/SignaturePad";
import { BeltSwatch, MiniBelt } from "@/components/shared/BeltPictures";
import { BeltAgeGuide } from "@/components/shared/BeltAgeGuide";

/** What every step screen gets from the page (src/pages/Register.tsx). */
export interface StepProps {
  /** The first step on this page: its title is the page's h1. */
  first: boolean;
  form: RegisterForm;
  set: (patch: Partial<RegisterForm>) => void;
  setStudio: (patch: Partial<StudioProfileForm>) => void;
  child: ChildForm;
  setChild: (patch: Partial<ChildForm>) => void;
  setChildStudio: (patch: Partial<StudioProfileForm>) => void;
  errors: Errors;
  signedIn: boolean;
  signedInEmail: string | null;
  classes: (AudienceClass & { description?: string | null; image_url?: string | null; slug?: string | null })[];
  packageChoices: PackagePlan[];
  /** The packages offered for the child's age and chosen class (the child's class page). */
  childPackageChoices: PackagePlan[];
  /** Move on after a tap (phone only; never after a key press). */
  autoAdvance: () => void;
  openDoc: (doc: LegalDoc) => void;
  /** The parent's own name and number, for "Use my details" on the child's emergency contact. */
  parentContact: { name: string; phone: string };
  /** Continue with Google (null in an in-app browser), and the note shown instead. */
  googleSlot: ReactNode;
  emailTaken: boolean;
  onRegisterAsParent: () => void;
  underAge: boolean;
  submit: () => void;
  /** The code screen: where the code went, and its Resend Code / Change Email actions. */
  codeStep: {
    email: string;
    resendIn: number;
    resending: boolean;
    resendNote: string | null;
    onResend: () => void;
    onChangeEmail: () => void;
  };
  /** The waiver screen: who it covers besides the signer (names), whether it is already signed, the signer's name. */
  waiverStep: { signerName: string; forNames: string[]; alreadySigned: boolean; loading: boolean };
}

/**
 * A block that scrolls itself into view once, when it appears after a choice (not on every
 * keystroke) - so it never opens hidden behind the phone's pinned button.
 */
function Revealed({ className, children, alert, scroll = true }: { className?: string; children: ReactNode; alert?: boolean; scroll?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (scroll) ref.current?.scrollIntoView({ block: "center", behavior: prefersReducedMotion() ? "auto" : "smooth" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return <div ref={ref} role={alert ? "alert" : undefined} className={className}>{children}</div>;
}

const Title = ({ first, children, sub }: { first: boolean; children: ReactNode; sub?: ReactNode }) =>
  first ? <StepTitle sub={sub}>{children}</StepTitle> : <SubTitle sub={sub}>{children}</SubTitle>;

/** Where someone lives: one dropdown of the studio's area list, or "Not on the list" + a text field. */
export function AreaPicker({ label = "Where do you live?", studio, setStudio, errors, errorKeys }: {
  label?: string;
  studio: StudioProfileForm;
  setStudio: (p: Partial<StudioProfileForm>) => void;
  errors: Errors;
  errorKeys: { area: string; other: string };
}) {
  // The ids are the error keys, so a failed check focuses the right field.
  const id = errorKeys.area;
  const otherId = errorKeys.other;
  const error = errors[errorKeys.area];
  return (
    <div className="flex flex-col gap-3">
      <Field id={id} label={label} error={error}>
        <PortalSelect
          id={id}
          value={studio.residence_area}
          onChange={(v) => setStudio({ residence_area: v, residence_other: v === RESIDENCE_OTHER ? studio.residence_other : "" })}
          placeholder="Choose your area"
          className={cn(AUTH_INPUT_CLS, error && "border-portal-danger")}
          options={[
            ...RESIDENCE_AREAS.map((a) => ({ value: a.value, label: a.value })),
            { value: RESIDENCE_OTHER, label: "Not on the list — I'll type it" },
          ]}
        />
      </Field>
      {studio.residence_area === RESIDENCE_OTHER && (
        <Field id={otherId} label="Your area" error={errors[errorKeys.other]}>
          <TextInput id={otherId} value={studio.residence_other} onChange={(v) => setStudio({ residence_other: v })}
            autoComplete="address-level2" placeholder="Type your area" error={errors[errorKeys.other]} />
        </Field>
      )}
    </div>
  );
}

export function ReferralPicker({ idPrefix, studio, setStudio, errors, keys }: {
  idPrefix: string; studio: StudioProfileForm; setStudio: (p: Partial<StudioProfileForm>) => void; errors: Errors;
  keys: { source: string; detail: string };
}) {
  const option = referralChannelOption(studio.referral_source);
  return (
    <div className="flex flex-col gap-4">
      <ChoiceGroup
        id={`${idPrefix}-referral`}
        labelledBy={`${idPrefix}-referral-title`}
        variant="chip"
        value={studio.referral_source}
        error={errors[keys.source]}
        options={REFERRAL_CHANNELS.map((c) => ({ value: c.value, label: c.label }))}
        onChange={(v) => setStudio({ referral_source: v, referral_detail: v === studio.referral_source ? studio.referral_detail : "" })}
      />
      {option && (
        <Field id={`${idPrefix}-referral-detail`} label={option.detailLabel} optional={!option.detailRequired} error={errors[keys.detail]}>
          <TextInput id={`${idPrefix}-referral-detail`} value={studio.referral_detail} onChange={(v) => setStudio({ referral_detail: v })}
            placeholder={option.detailPlaceholder.replace(/ \(optional\)$/, "")} maxLength={REFERRAL_DETAIL_MAX} error={errors[keys.detail]} />
        </Field>
      )}
    </div>
  );
}

/**
 * The packages offered for one person's age and class, one tap each (the "program" page for the
 * account holder, the child's class page for a child). Hidden when nothing is offered.
 */
function PackageChoices({ idPrefix, choices, classes, value, error, firstTime, scroll, onChange, note, title = "Choose a package" }: {
  idPrefix: string;
  choices: PackagePlan[];
  classes: StepProps["classes"];
  value: string;
  error?: string;
  firstTime: boolean | null;
  scroll: boolean;
  onChange: (planId: string) => void;
  note: (plan: PackagePlan | null) => string;
  title?: string;
}) {
  if (choices.length === 0) return null;
  const plan = choices.find((x) => x.id === value) ?? null;
  const titleId = idPrefix === "me" ? "plan-title" : `${idPrefix}-plan-title`;
  return (
    <Revealed scroll={scroll} className="flex flex-col gap-3">
      <span id={titleId} className="text-[15px] font-semibold text-white">{title}</span>
      <ChoiceGroup id={idPrefix === "me" ? "planId" : `${idPrefix}PlanId`} labelledBy={titleId} value={value} error={error}
        options={choices.map((pl) => ({
          value: pl.id,
          label: (
            <span className="flex flex-wrap items-baseline justify-between gap-x-3">
              <span>{pl.name}</span>
              <span className="tabular-nums text-portal-soft">{formatIDR(pl.price)}</span>
            </span>
          ),
          ariaLabel: `${pl.name}, ${formatIDR(pl.price)}`,
          description: isVisitPass(pl)
            ? visitPassOfferLine(pl, classes)
            : pl.id === RECOMMENDED_FIRST_TIMER_PLAN_ID && firstTime ? "Recommended for first-timers" : undefined,
        }))}
        onChange={onChange} />
      {plan && (
        <p className="m-0 text-[14px] leading-[1.5] text-portal-sub">
          Classes included: <span className="text-portal-soft">{classesInPlan(plan, classes).map((c) => c.name).join(" · ") || "—"}</span>
        </p>
      )}
      <p className="m-0 text-[14px] leading-[1.5] text-portal-sub">{note(plan)}</p>
    </Revealed>
  );
}
/** A class card's leading picture: the class photo, never for a kids class (no identifiable children). */
function ProgramThumb({ cls }: { cls?: { category?: string | null; image_url?: string | null } }) {
  const photo = cls && cls.category !== "kids" ? cls.image_url : null;
  return (
    <span aria-hidden className="relative h-14 w-14 flex-none overflow-hidden rounded-lg bg-portal-raised">
      <ClassPhotoImg src={photo} className="bw-soft" />
    </span>
  );
}

function ProgramPicker({ idPrefix, value, onChange, classes, audienceDob, errors, errorKey }: {
  idPrefix: string; value: string; onChange: (v: string) => void;
  classes: StepProps["classes"]; audienceDob: string | null; errors: Errors; errorKey: string;
}) {
  const options = programOptions(classes, getMemberStage(audienceDob), value);
  const byId = new Map(classes.map((c) => [c.id, c]));
  return (
    <ChoiceGroup
      id={`${idPrefix}-program`}
      labelledBy={`${idPrefix}-program-title`}
      value={value}
      error={errors[errorKey]}
      options={options.map((o) => {
        const cls = byId.get(o.value);
        const description = o.value === PROGRAM_DROP_IN
          ? "Come for a single class and pay per visit."
          : o.value === PROGRAM_PRIVATE
            ? "One-to-one with a coach. We'll arrange it with you on WhatsApp."
            : cls?.description || null;
        // A real class has a page: open it in a new tab so the form stays as it is.
        const footer = cls ? (
          <a href={getClassPath(cls.slug || cls.id)} target="_blank" rel="noopener noreferrer"
            className="inline-flex min-h-8 items-center gap-1 text-xs font-medium text-accent hover:underline">
            About this class <ArrowUpRight aria-hidden className="h-3.5 w-3.5" />
            <span className="sr-only"> (opens in a new tab)</span>
          </a>
        ) : undefined;
        return { value: o.value, label: o.label, description, lead: <ProgramThumb cls={cls} />, footer };
      })}
      onChange={(v) => onChange(v)}
    />
  );
}

export function StepBody({ step, p }: { step: StepId; p: StepProps }) {
  const { form, set, setStudio, child, setChild, setChildStudio, errors: e } = p;
  const desktop = useRegisterDesktop();

  switch (step) {
    case "who":
      return (
        <>
          <Title first={p.first} sub="Members under 18 are registered by a parent or guardian.">
            <span id="who-title">Who's Signing Up?</span>
          </Title>
          <ChoiceGroup
            id="who"
            labelledBy="who-title"
            value={form.signupFor}
            error={e.signupFor}
            options={[
              { value: "self", label: "Me", description: "I'll train at Credence." },
              { value: "child", label: "My child", description: "I'm a parent or guardian registering my child." },
              { value: "self_and_child", label: "Me and my child", description: "We'll both train." },
            ]}
            onChange={(v) => set({ signupFor: v as RegisterForm["signupFor"] })}
          />
          <DobInput
            id="dob"
            legend={form.signupFor === "child" ? "Your date of birth (the parent or guardian)" : "Your date of birth"}
            value={form.dob}
            onChange={(dob) => set({ dob })}
            error={e.dob}
          />
          <div className="flex flex-col gap-2">
            <span id="gender-title" className="text-[15px] font-semibold text-white">{form.signupFor === "child" ? "Your gender (the parent or guardian)" : "Your gender"}</span>
            <ChoiceGroup id="gender" labelledBy="gender-title" variant="card" columns={2} value={form.gender} error={e.gender}
              options={[{ value: "male", label: "Male" }, { value: "female", label: "Female" }]}
              onChange={(v) => set({ gender: v })} />
          </div>
          {p.underAge && (
            <Revealed alert className="flex flex-col gap-3 rounded-xl border border-portal-amber/40 bg-portal-amber/10 p-4">
              <p className="m-0 text-[16px] font-semibold text-white">Members under 18 are registered by a parent or guardian.</p>
              <p className="m-0 text-[15px] leading-[1.5] text-portal-soft">
                {form.signupFor === "child"
                  ? "The parent or guardian signing up needs to be 18 or older. Ask them to fill this in with their own date of birth."
                  : UNDER_18_SIGNUP_MESSAGE}
              </p>
              {form.signupFor !== "child" && (
                <button type="button" onClick={p.onRegisterAsParent} className="min-h-11 self-start rounded-xl border border-portal-edge px-4 text-[15px] font-semibold text-white">
                  I'm the Parent — Register My Child
                </button>
              )}
            </Revealed>
          )}
        </>
      );

    case "account":
      if (p.signedIn) {
        return (
          <>
            <Title first={p.first} sub={<>Signed in as <span className="font-semibold text-white">{p.signedInEmail}</span>.</>}>Your Account</Title>
            <Field id="fullName" label="Full name" error={e.fullName}>
              <TextInput id="fullName" value={form.fullName} onChange={(v) => set({ fullName: v })} autoComplete="name" error={e.fullName} onEnter={p.submit} />
            </Field>
          </>
        );
      }
      return (
        <>
          <Title first={p.first} sub="You'll use this to sign in, book classes and see your progress.">Create Your Account</Title>
          <Field id="fullName" label="Full name" hint="As it should appear on your membership." error={e.fullName}>
            <TextInput id="fullName" value={form.fullName} onChange={(v) => set({ fullName: v })} autoComplete="name" hasHint error={e.fullName} />
          </Field>
          <Field id="email" label="Email" error={e.email}>
            <TextInput id="email" type="email" inputMode="email" autoComplete="email" placeholder="name@example.com"
              value={form.email} onChange={(v) => set({ email: v })} error={e.email} />
          </Field>
          {p.emailTaken && (
            <div role="alert" className="flex flex-col gap-2 rounded-xl border border-portal-edge bg-portal-card p-4 text-[15px] leading-[1.5] text-portal-soft">
              <p className="m-0 font-semibold text-white">This email already has an account.</p>
              <p className="m-0">Sign in to continue your registration — your answers so far are saved.</p>
              <div className="flex flex-wrap gap-x-5 gap-y-1">
                <Link to="/login?returnTo=%2Fregister" className="min-h-11 content-center font-bold text-portal-sage underline underline-offset-4">Sign In</Link>
                <Link to="/reset-password" state={{ email: form.email.trim() }} className="min-h-11 content-center font-semibold text-white underline underline-offset-4">Forgot your password? Reset It</Link>
              </div>
            </div>
          )}
          <Field id="password" label="Password" error={e.password}>
            <PasswordInput id="password" value={form.password} onChange={(v) => set({ password: v })} error={e.password} onEnter={p.submit} />
          </Field>
          {p.googleSlot}
        </>
      );

    case "code": {
      const c = p.codeStep;
      return (
        <>
          <Title first={p.first} sub={<>We sent a 6-digit code to <span className="break-all font-semibold text-white">{c.email}</span>. It can take a minute to arrive. Check your spam folder too.</>}>
            Enter the Code We Sent
          </Title>
          <Field id="code" label="6-digit code" error={e.code}>
            <TextInput id="code" value={form.code} onChange={(v) => set({ code: v.replace(/\D/g, "").slice(0, 6) })}
              inputMode="numeric" autoComplete="one-time-code" placeholder="123456" error={e.code} onEnter={p.submit} />
          </Field>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
            <button type="button" onClick={c.onResend} disabled={c.resendIn > 0 || c.resending}
              className="min-h-11 text-[15px] font-semibold text-portal-sage underline underline-offset-4 disabled:cursor-not-allowed disabled:no-underline disabled:opacity-60">
              {c.resending ? "Sending…" : c.resendIn > 0 ? `Resend Code (${c.resendIn}s)` : "Resend Code"}
            </button>
            <button type="button" onClick={c.onChangeEmail} className="min-h-11 text-[15px] font-semibold text-white underline underline-offset-4">
              Change Email
            </button>
          </div>
          {c.resendNote && <p role="status" className="m-0 text-[14px] leading-[1.5] text-portal-soft">{c.resendNote}</p>}
        </>
      );
    }

    case "contact":
      return (
        <>
          <Title first={p.first} sub="We'll message you about classes and payments.">How Can We Reach You?</Title>
          <Field id="phone" label="Mobile number" hint="Example: 0812 3456 7890" error={e.phone}>
            <PhoneInput id="phone" value={form.phone} onChange={(v) => set({ phone: v })} error={e.phone} hasHint />
          </Field>
        </>
      );

    case "waiver": {
      const w = p.waiverStep;
      return (
        <>
          <Title first={p.first} sub={w.alreadySigned
            ? "Your waiver is signed. One tap finishes your registration."
            : "Read the summary, then sign. Ask the front desk if you need help."}>
            Sign Your Waiver
          </Title>
          {w.alreadySigned ? (
            <p role="status" className="m-0 rounded-xl bg-portal-raised px-4 py-3 text-[15px] leading-[1.5] text-portal-soft">
              You've already signed the current waiver. You don't need to sign again.
            </p>
          ) : (
            <WaiverSigner
              idPrefix="waiver"
              agreed={form.agree}
              onAgreedChange={(agree) => set({ agree })}
              signature={form.signature}
              onSignatureChange={(signature) => set({ signature })}
              signerName={w.signerName}
              forNames={w.forNames}
              errors={{ agree: e.agree, signature: e.signature }}
            />
          )}
        </>
      );
    }

    // After sign-up: kept for the forms

    case "about": {
      const trains = form.signupFor !== "child";
      return (
        <>
          <Title first={p.first} sub={trains ? REGISTER_COPY.weightHeightWhy : undefined}>About You</Title>
          <span id="gender-title" className="sr-only">Gender</span>
          <div className="flex flex-col gap-2">
            <span className="text-[15px] font-semibold text-white" aria-hidden>Gender</span>
            <ChoiceGroup id="gender" labelledBy="gender-title" variant="card" columns={2} value={form.gender} error={e.gender}
              options={[{ value: "male", label: "Male" }, { value: "female", label: "Female" }]}
              onChange={(v) => set({ gender: v })} />
          </div>
          {trains && (
            <div className="grid grid-cols-2 gap-3">
              <Field id="weight_kg" label="Weight" error={e.weight_kg}>
                <TextInput id="weight_kg" inputMode="decimal" suffix="kg" placeholder="68" value={form.studio.weight_kg}
                  onChange={(v) => setStudio({ weight_kg: v })} error={e.weight_kg} />
              </Field>
              <Field id="height_cm" label="Height" error={e.height_cm}>
                <TextInput id="height_cm" inputMode="decimal" suffix="cm" placeholder="170" value={form.studio.height_cm}
                  onChange={(v) => setStudio({ height_cm: v })} error={e.height_cm} onEnter={p.submit} />
              </Field>
            </div>
          )}
        </>
      );
    }

    case "bjj": {
      const belt = form.belt || "white";
      return (
        <>
          <Title first={p.first}><span id="bjj-title">Have You Trained BJJ Before?</span></Title>
          <ChoiceGroup
            id="firstTime"
            labelledBy="bjj-title"
            value={form.firstTime === null ? "" : form.firstTime ? "first" : "trained"}
            error={e.firstTime}
            options={[
              { value: "first", label: "First time", description: "No experience yet. That's how everyone starts." },
              { value: "trained", label: "I've trained before" },
            ]}
            onChange={(v, via) => {
              set({ firstTime: v === "first", belt: v === "first" ? "white" : form.belt === "white" && form.firstTime ? "" : form.belt });
              if (v === "first" && via === "pointer" && !desktop) p.autoAdvance();
            }}
          />
          {form.firstTime === false && (
            <>
              <div className="flex flex-col gap-3">
                <div className="flex items-center justify-between gap-3">
                  <span id="belt-title" className="text-[15px] font-semibold text-white">Your belt</span>
                  {form.belt && <MiniBelt belt={belt} label={`${belt} belt`} />}
                </div>
                <ChoiceGroup id="belt" labelledBy="belt-title" variant="tile" columns={3} value={form.belt} error={e.belt}
                  options={ADULT_BELT_COLORS.map((b) => ({ value: b, label: beltName(b), lead: <BeltSwatch belt={b} /> }))}
                  onChange={(v) => set({ belt: v })} />
                <p className="m-0 text-[13px] text-portal-dim">Your coaches will confirm your rank and stripes on the mat.</p>
              </div>
              <div className="flex flex-col gap-2">
                <span id="exp-title" className="text-[15px] font-semibold text-white">How long have you trained? <span className="font-normal text-portal-dim">(optional)</span></span>
                <ChoiceGroup id="experience" labelledBy="exp-title" variant="chip" value={form.experience}
                  options={[
                    { value: "some_experience", label: "Less than 1 year" },
                    { value: "intermediate", label: "1–3 years" },
                    { value: "advanced", label: "More than 3 years" },
                  ]}
                  onChange={(v) => set({ experience: v === form.experience ? "" : v })} />
              </div>
              <Field id="previous_academy" label="Previous academy" optional error={e.previous_academy}>
                <TextInput id="previous_academy" value={form.studio.previous_academy} onChange={(v) => setStudio({ previous_academy: v })}
                  maxLength={120} error={e.previous_academy} />
              </Field>
            </>
          )}
        </>
      );
    }

    case "program": {
      return (
        <>
          <Title first={p.first}><span id="me-program-title">What Would You Like to Train?</span></Title>
          <ProgramPicker idPrefix="me" value={form.studio.program_interest} classes={p.classes} audienceDob={dobFromParts(form.dob)}
            errors={e} errorKey="program_interest"
            onChange={(v) => { setStudio({ program_interest: v }); if (v !== form.studio.program_interest) set({ planId: "" }); }} />
          <PackageChoices idPrefix="me" choices={p.packageChoices} classes={p.classes} value={form.planId} error={e.planId}
            firstTime={form.firstTime} scroll={!desktop && !form.planId} onChange={(v) => set({ planId: v })}
            note={(plan) => plan && isVisitPass(plan) && !isFreeTrial(plan)
              ? "You get your invoice right after you sign the waiver. Pay it in the app to start your pass. Nothing is charged now."
              : "The academy confirms your package and sends the invoice in the app. Nothing is charged now."} />
        </>
      );
    }

    case "referral":
      return (
        <>
          <Title first={p.first}><span id="me-referral-title">How Did You Hear About Us?</span></Title>
          <ReferralPicker idPrefix="me" studio={form.studio} setStudio={setStudio} errors={e} keys={{ source: "referral_source", detail: "referral_detail" }} />
        </>
      );

    case "safety":
      return (
        <>
          <Title first={p.first} sub="Coaches use this to keep you safe on the mat.">Who Should We Call If You Get Hurt?</Title>
          <Field id="ecName" label="Their name" error={e.ecName}>
            <TextInput id="ecName" value={form.ecName} onChange={(v) => set({ ecName: v })} autoComplete="off" placeholder="e.g. Ani Wijaya" maxLength={100} error={e.ecName} />
          </Field>
          <Field id="ecPhone" label="Their mobile number" hint="Example: 0812 3456 7890" error={e.ecPhone}>
            <PhoneInput id="ecPhone" value={form.ecPhone} onChange={(v) => set({ ecPhone: v })} error={e.ecPhone} hasHint />
          </Field>
          <div className="flex flex-col gap-3">
            <span id="medical-title" className="text-[15px] font-semibold text-white">Any medical conditions or allergies?</span>
            <ChoiceGroup id="medical" labelledBy="medical-title" value={form.medicalChoice} error={e.medical}
              options={[
                { value: "none", label: "I have no medical conditions or allergies" },
                { value: "share", label: "I have something to share" },
              ]}
              onChange={(v) => set({ medicalChoice: v as RegisterForm["medicalChoice"] })} />
            {form.medicalChoice === "share" && (
              <Field id="medicalText" label="What should coaches know?" error={e.medicalText}>
                <TextArea id="medicalText" value={form.medicalText} onChange={(v) => set({ medicalText: v })}
                  placeholder="e.g. asthma, a knee injury, a peanut allergy" error={e.medicalText} />
              </Field>
            )}
            <p className="m-0 text-[13px] leading-[1.5] text-portal-dim">Only the academy's admins and the coaches of a class you book can see this. It's never shown to other members.</p>
          </div>
        </>
      );

    case "agreement":
      return (
        <>
          <Title first={p.first} sub="Please read and agree before your first class.">One Last Thing</Title>
          <AgreementCheckbox id="agree" checked={form.agree} onChange={(v) => set({ agree: v })} error={e.agree}>
            I agree to the Membership Terms and Conditions, including the Rules of Membership and the Waiver &amp; Release of Liability, and to the Privacy Policy.
          </AgreementCheckbox>
          <div className="flex flex-wrap gap-x-5 gap-y-1">
            <button type="button" onClick={() => p.openDoc("terms")} className="min-h-11 text-[15px] font-semibold text-portal-sage underline underline-offset-4">Read the Membership Terms</button>
            <button type="button" onClick={() => p.openDoc("privacy")} className="min-h-11 text-[15px] font-semibold text-portal-sage underline underline-offset-4">Read the Privacy Policy</button>
          </div>
        </>
      );

    // The child

    case "child-about":
      return (
        <>
          <Title first={p.first} sub="You'll manage their bookings from your account.">About Your Child</Title>
          <Field id="childName" label="Your child's full name" error={e.childName}>
            <TextInput id="childName" value={child.fullName} onChange={(v) => setChild({ fullName: v })} autoComplete="off" maxLength={100} error={e.childName} />
          </Field>
          <DobInput id="childDob" kind="child" legend="Your child's date of birth" value={child.dob} onChange={(dob) => setChild({ dob, beltLevel: fittingBeltLevel(child.beltLevel, dobFromParts(dob), "") })} error={e.childDob} />
          <div className="flex flex-col gap-2">
            <span id="child-gender-title" className="text-[15px] font-semibold text-white">Gender</span>
            <ChoiceGroup id="childGender" labelledBy="child-gender-title" columns={2} value={child.gender} error={e.childGender}
              options={[{ value: "male", label: "Male" }, { value: "female", label: "Female" }]}
              onChange={(v) => setChild({ gender: v })} />
          </div>
        </>
      );

    case "child-body":
      return (
        <>
          <Title first={p.first} sub={REGISTER_COPY.childWeightHeightWhy}>Your Child's Height and Weight</Title>
          <div className="grid grid-cols-2 gap-3">
            <Field id="childWeight" label="Weight" error={e.childWeight}>
              <TextInput id="childWeight" inputMode="decimal" suffix="kg" placeholder="30" value={child.studio.weight_kg}
                onChange={(v) => setChildStudio({ weight_kg: v })} error={e.childWeight} />
            </Field>
            <Field id="childHeight" label="Height" error={e.childHeight}>
              <TextInput id="childHeight" inputMode="decimal" suffix="cm" placeholder="130" value={child.studio.height_cm}
                onChange={(v) => setChildStudio({ height_cm: v })} error={e.childHeight} onEnter={p.submit} />
            </Field>
          </div>
        </>
      );

    case "child-bjj": {
      const options = beltLevelOptions(dobFromParts(child.dob));
      return (
        <>
          <Title first={p.first}><span id="child-bjj-title">Has Your Child Trained BJJ Before?</span></Title>
          <ChoiceGroup id="childBelt" labelledBy="child-bjj-title" columns={2} value={child.beltLevel} error={e.childBelt}
            options={options.map((o) => ({
              value: o.value,
              label: o.value === BELT_LEVEL_NONE ? "First time" : `${o.label} belt`,
              lead: o.value === BELT_LEVEL_NONE ? undefined : <BeltSwatch belt={o.value} />,
            }))}
            onChange={(v) => setChild({ beltLevel: v })} />
          <BeltAgeGuide dateOfBirth={dobFromParts(child.dob)} />
          {child.beltLevel && child.beltLevel !== BELT_LEVEL_NONE && (
            <Field id="childPrevious" label="Previous academy" optional error={e.childPrevious}>
              <TextInput id="childPrevious" value={child.studio.previous_academy} onChange={(v) => setChildStudio({ previous_academy: v })} maxLength={120} error={e.childPrevious} />
            </Field>
          )}
        </>
      );
    }

    case "child-school":
      return (
        <>
          <Title first={p.first}>Your Child's School and Area</Title>
          <Field id="childInstitution" label="School" error={e.childInstitution}>
            <TextInput id="childInstitution" value={child.studio.institution} onChange={(v) => setChildStudio({ institution: v })}
              placeholder="Your child's school" maxLength={120} error={e.childInstitution} />
          </Field>
          <AreaPicker label="Where does your child live?" studio={child.studio} setStudio={setChildStudio} errors={e} errorKeys={{ area: "childArea", other: "childAreaOther" }} />
        </>
      );

    case "child-program":
      return (
        <>
          <Title first={p.first}><span id="child-program-title">What Will Your Child Train?</span></Title>
          <ProgramPicker idPrefix="child" value={child.studio.program_interest} classes={p.classes} audienceDob={dobFromParts(child.dob)}
            errors={e} errorKey="childProgram"
            onChange={(v) => { setChildStudio({ program_interest: v }); if (v !== child.studio.program_interest) setChild({ planId: "" }); }} />
          {/* The child's own package: filed as the child's request when the sign-up finishes. */}
          <PackageChoices idPrefix="child" choices={p.childPackageChoices} classes={p.classes} value={child.planId} error={e.childPlan}
            firstTime={null} scroll={!desktop && !child.planId} onChange={(v) => setChild({ planId: v })}
            title="Choose a package for your child"
            note={() => "Nothing is charged now: the invoice comes in the app."} />
          <p className="m-0 text-[14px] leading-[1.5] text-portal-sub">
            The academy verifies you as guardian before you can book classes for your child. You sign the waiver on the next page.
          </p>
        </>
      );

    case "child-safety":
      return (
        <>
          <Title first={p.first} sub="Coaches use this to keep your child safe on the mat.">Who Should We Call If Your Child Gets Hurt?</Title>
          {(p.parentContact.name || p.parentContact.phone) && (
            <button type="button" onClick={() => setChild({ ecName: p.parentContact.name, ecPhone: p.parentContact.phone })}
              className="min-h-11 self-start rounded-xl border border-portal-edge px-4 text-[15px] font-semibold text-white">
              Use My Details
            </button>
          )}
          <Field id="childEcName" label="Their name" error={e.childEcName}>
            <TextInput id="childEcName" value={child.ecName} onChange={(v) => setChild({ ecName: v })} autoComplete="off" maxLength={100} error={e.childEcName} />
          </Field>
          <Field id="childEcPhone" label="Their mobile number" hint="Example: 0812 3456 7890" error={e.childEcPhone}>
            <PhoneInput id="childEcPhone" value={child.ecPhone} onChange={(v) => setChild({ ecPhone: v })} error={e.childEcPhone} hasHint />
          </Field>
          <div className="flex flex-col gap-3">
            <span id="child-medical-title" className="text-[15px] font-semibold text-white">Any medical conditions or allergies?</span>
            <ChoiceGroup id="childMedical" labelledBy="child-medical-title" value={child.medicalChoice} error={e.childMedical}
              options={[{ value: "none", label: "No medical conditions or allergies" }, { value: "share", label: "There's something to share" }]}
              onChange={(v) => setChild({ medicalChoice: v as ChildForm["medicalChoice"] })} />
            {child.medicalChoice === "share" && (
              <Field id="childMedicalText" label="What should coaches know?" error={e.childMedicalText}>
                <TextArea id="childMedicalText" value={child.medicalText} onChange={(v) => setChild({ medicalText: v })} error={e.childMedicalText} />
              </Field>
            )}
          </div>
          <Field id="childSupport" label="Anything that helps your child feel comfortable?" optional
            hint="Sensory, developmental, learning or medical considerations. Kept confidential, coaches only.">
            <TextArea id="childSupport" value={child.support} onChange={(v) => setChild({ support: v })} />
          </Field>
        </>
      );

    case "child-consent":
      return (
        <>
          <Title first={p.first} sub="These are the same choices as on the Family page. You can change the optional ones later.">Your Child's Consents</Title>
          <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
            <legend className="mb-2 p-0 text-[15px] font-semibold text-white">Consents</legend>
            {CONSENT_TYPES.map((t) => {
              const required = REQUIRED_CONSENT_TYPES.includes(t);
              const on = required || child.consents.includes(t);
              const id = `consent-${t}`;
              return (
                <div key={t} className="flex items-start gap-3 rounded-xl border border-portal-edge bg-portal-card p-4">
                  <input id={id} type="checkbox" checked={on} disabled={required}
                    onChange={(ev) => setChild({ consents: ev.target.checked ? [...child.consents, t] : child.consents.filter((x) => x !== t) })}
                    className="mt-0.5 h-6 w-6 flex-none accent-[#8db097]" />
                  <label htmlFor={id} className="flex flex-col gap-0.5">
                    <span className="text-[15px] font-semibold text-white">{CHILD_CONSENT_LABEL[t as ConsentType][0]}</span>
                    <span className="text-[14px] leading-[1.5] text-portal-sub">{CHILD_CONSENT_LABEL[t as ConsentType][1]}</span>
                  </label>
                </div>
              );
            })}
          </fieldset>
          <AgreementCheckbox id="childAgree" checked={child.agree} onChange={(v) => setChild({ agree: v })} error={e.childAgree}>
            {GUARDIAN_AGREEMENT_TEXT}
          </AgreementCheckbox>
          <div className="flex flex-wrap gap-x-5">
            <button type="button" onClick={() => p.openDoc("terms")} className="min-h-11 text-[15px] font-semibold text-portal-sage underline underline-offset-4">Read the Membership Terms</button>
          </div>
          <p className={cn("m-0 rounded-xl bg-portal-raised px-4 py-3 text-[14px] leading-[1.5] text-portal-soft")}>
            The academy verifies you as guardian before you can book classes for your child.
          </p>
        </>
      );

    default:
      return null;
  }
}

/** The short label of each step in the desktop step list. */
export const STEP_LABEL: Record<StepId, string> = {
  who: "Who's signing up",
  account: "Your account",
  code: "Email code",
  contact: "Contact",
  waiver: "Waiver",
  about: "About you",
  bjj: "Your BJJ",
  program: "Program",
  referral: "How you heard about us",
  safety: "Safety",
  agreement: "Agreement",
  "child-about": "Your child",
  "child-body": "Your child's size",
  "child-bjj": "Your child's BJJ",
  "child-school": "School and area",
  "child-program": "Your child's program",
  "child-safety": "Your child's safety",
  "child-consent": "Consents",
  done: "You're in",
};
