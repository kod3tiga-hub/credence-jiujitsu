import { createContext, forwardRef, useContext, useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { Eye, EyeOff, X } from "lucide-react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { cn } from "@/lib/utils";
import { LEGAL_DOC_SECTION, useLegalSections, type LegalDoc } from "@/hooks/useWaiverDocument";
import { RichText } from "@/components/shared/RichText";
import { PasswordRequirements } from "@/components/shared/PasswordRequirements";
import { DrawnCheck } from "@/components/portal/PortalMotion";
import { AcademyHelpLine } from "@/components/shared/AcademyHelpLine";
import type { AcademyHelpContext } from "@/lib/recoveryHelp";
import { PortalIcon, PortalPhoneInput, PortalSelect } from "@/components/portal/PortalUI";
import ThemedDatePicker from "@/components/ui/themed-date-picker";
import { birthDatePickerProps } from "@/lib/datePickerRanges";
import { dobFromParts, partsFromDob, type DobParts } from "@/lib/registrationValidation";
import {
  AuthShell,
  AUTH_INPUT_CLS,
  AUTH_PRIMARY_BUTTON_CLS,
  AUTH_SECONDARY_BUTTON_CLS,
  type AuthPhotoCaptionText,
} from "@/components/shared/AuthShell";

/**
 * The member sign-up's building blocks (src/pages/Register.tsx). The page is Sign In's own shell
 * (`AuthShell`): the same split, photo, scrim, caption, column and back link, so moving between
 * Sign In, the start screen and the steps moves nothing but the form. Below 1024 px one question
 * per screen with the button pinned above the keyboard; from 1024 px the short screens share a
 * page. Fields and buttons use Sign In's classes (`AUTH_*`).
 */

const DesktopContext = createContext(false);
export const RegisterLayoutProvider = DesktopContext.Provider;
export const useRegisterDesktop = () => useContext(DesktopContext);

/** Every field box: Sign In's input. */
const FIELD_CLS = AUTH_INPUT_CLS;
/** A box holding more than an input (a suffix, the eye button, +62): the same look, no padding. */
const FIELD_BOX_CLS = cn(AUTH_INPUT_CLS, "flex items-stretch overflow-hidden p-0 focus-within:border-portal-sage");

// Progress

export interface ProgressSegment {
  key: string;
  /** What the step asks ("Your account") - for the accessible label. */
  label: string;
  state: "done" | "current" | "todo";
}

/**
 * The step indicator above the title: one segment per page of the sign-up (the desktop
 * grouping, so a phone shows the same "Step 3 of 6" for both its screens of that page).
 * Finished and current segments are sage; a finished one opens that step again.
 */
export function SegmentedProgress({ segments, onJump }: { segments: ProgressSegment[]; onJump: (key: string) => void }) {
  const current = Math.max(0, segments.findIndex((s) => s.state === "current"));
  const total = segments.length;
  return (
    <div className="flex flex-col gap-2.5">
      <ol className="m-0 flex list-none gap-[3px] p-0" aria-label="Registration progress">
        {segments.map((s, i) => {
          const bar = cn("block h-[3px] w-full rounded-full", s.state === "todo" ? "bg-portal-edge" : "bg-portal-sage");
          return (
            <li key={s.key} className="flex-1" aria-current={s.state === "current" ? "step" : undefined}>
              {s.state === "done" ? (
                <button
                  type="button"
                  onClick={() => onJump(s.key)}
                  aria-label={`Step ${i + 1} of ${total}: ${s.label}, done. Go back to this step`}
                  className="group block w-full py-2 -my-2 outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-portal-sage"
                >
                  <span className={cn(bar, "transition-opacity group-hover:opacity-70")} />
                </button>
              ) : (
                <span className={bar} aria-label={`Step ${i + 1} of ${total}: ${s.label}${s.state === "current" ? ", current" : ""}`} />
              )}
            </li>
          );
        })}
      </ol>
      <p className="m-0 text-[11px] font-semibold uppercase tracking-[0.2em] text-muted-foreground" aria-hidden>
        Step {current + 1} of {total}
      </p>
    </div>
  );
}

// The page around each screen

/** How far the on-screen keyboard covers the bottom of the layout viewport (iOS visual viewport). */
function useKeyboardInset(): number {
  const [inset, setInset] = useState(0);
  useEffect(() => {
    const vv = typeof window !== "undefined" ? window.visualViewport : null;
    if (!vv) return;
    const update = () => setInset(Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop)));
    update();
    vv.addEventListener("resize", update);
    vv.addEventListener("scroll", update);
    return () => {
      vv.removeEventListener("resize", update);
      vv.removeEventListener("scroll", update);
    };
  }, []);
  return inset;
}

/**
 * A sign-up screen in Sign In's shell. `actions` is the primary button: under the form from
 * 1024 px, pinned to the bottom (above the keyboard) on a phone. `logo` is for the start screen
 * only - the steps show their progress where Sign In shows its logo.
 */
export function RegisterShell({
  desktop,
  onBack,
  backLabel = "Back",
  caption,
  logo = false,
  progress,
  actions,
  status,
  footnote,
  photoZoom = false,
  columnKey,
  children,
}: {
  desktop: boolean;
  onBack: (() => void) | null;
  /** Where Back goes, as the link says it ("Back to Home", "Back to Sign In", "Back"). */
  backLabel?: string;
  caption: AuthPhotoCaptionText;
  logo?: boolean;
  progress?: { segments: ProgressSegment[]; onJump: (key: string) => void } | null;
  actions?: ReactNode;
  /** "Saving…" / "Saved" / an error with Retry, next to the actions. */
  status?: ReactNode;
  /** A quiet link under the button ("Sign Out and Finish Later"); in the page on a phone. */
  footnote?: ReactNode;
  /** The success sequence: the photo eases in over 8 s (desktop). */
  photoZoom?: boolean;
  /** See AuthShell's `columnKey`. */
  columnKey?: string;
  children: ReactNode;
}) {
  const inset = useKeyboardInset();
  return (
    <AuthShell backLink={onBack ? { label: backLabel, onClick: onBack } : null} logo={logo} compactLogo caption={caption} photoZoom={photoZoom} columnKey={columnKey}>
      {/* A tall step page starts at the top of the column: keep it clear of the back link. */}
      {/* With the logo (the start screen) the column is centred like Sign In's; Sign In's form under
          its logo is 487 px tall, so the start content keeps that height and the logo, title and
          button sit exactly where Sign In's do (measured at 1024–1440 px). */}
      <div className={cn("space-y-6", logo ? "lg:min-h-[487px]" : "lg:pt-8")}>
        {progress && <SegmentedProgress segments={progress.segments} onJump={progress.onJump} />}
        {children}
        {actions && desktop && (
          <div className="flex flex-col gap-3">
            {actions}
            {status}
          </div>
        )}
        {footnote}
      </div>
      {actions && !desktop && (
        <>
          <div aria-hidden className="h-24" />
          <div
            className="fixed inset-x-0 z-30 flex flex-col gap-2 border-t border-border/50 bg-background/95 px-5 pt-3 backdrop-blur-sm"
            style={{ bottom: inset, paddingBottom: inset > 0 ? 12 : "max(16px, env(safe-area-inset-bottom))" }}
          >
            <div className="mx-auto flex w-full max-w-sm flex-col gap-2">
              {actions}
              {status}
            </div>
          </div>
        </>
      )}
    </AuthShell>
  );
}

/**
 * The step title, phrased as a question - Sign In's title size, left-aligned. Focus moves here
 * when a step opens so a screen reader announces the new step.
 */
export function StepTitle({ children, sub, autoFocus = true }: { children: ReactNode; sub?: ReactNode; autoFocus?: boolean }) {
  const ref = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (autoFocus) ref.current?.focus({ preventScroll: false });
  }, [autoFocus]);
  return (
    <div className="space-y-2">
      <h1 ref={ref} tabIndex={-1} className="m-0 text-3xl font-bold leading-[1.15] text-foreground outline-none text-balance">
        {children}
      </h1>
      {sub && <p className="m-0 text-sm leading-[1.5] text-muted-foreground">{sub}</p>}
    </div>
  );
}

/** A second question on a grouped desktop page (the first is the StepTitle). */
export function SubTitle({ children, sub }: { children: ReactNode; sub?: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5 border-t border-border/50 pt-6">
      <h2 className="m-0 text-xl font-bold leading-[1.25] text-foreground">{children}</h2>
      {sub && <p className="m-0 text-sm leading-[1.5] text-muted-foreground">{sub}</p>}
    </div>
  );
}

/**
 * The step body. Choice cards and the step slide use the portal's motion tokens, so this one
 * block carries `.portal` (the buttons around it are Sign In's and stay outside).
 */
export function StepMotion({ stepKey, dir, children }: { stepKey: string; dir: 1 | -1; children: ReactNode }) {
  return (
    <div className="portal">
      <div key={stepKey} className={cn("flex flex-col gap-6", dir === 1 ? "reg-step-fwd" : "reg-step-back")}>
        {children}
      </div>
    </div>
  );
}

// Fields

export function errorId(id: string) {
  return `${id}-error`;
}

/** Label above, the control, an example/hint, and the error next to it (announced). */
export function Field({ id, label, hint, error, optional, children }: {
  id: string;
  label: ReactNode;
  hint?: ReactNode;
  error?: string | null;
  optional?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={id} className="text-[15px] font-semibold text-white">
        {label}
        {optional && <span className="font-normal text-portal-dim"> (optional)</span>}
      </label>
      {children}
      {hint && !error && <p id={`${id}-hint`} className="m-0 text-[13px] leading-[1.5] text-portal-dim">{hint}</p>}
      {error && (
        <p id={errorId(id)} role="alert" className="m-0 text-[14px] leading-[1.5] text-portal-red">
          {error}
        </p>
      )}
    </div>
  );
}

const describedBy = (id: string, error?: string | null, hint?: boolean) =>
  error ? errorId(id) : hint ? `${id}-hint` : undefined;

export const TextInput = forwardRef<HTMLInputElement, {
  id: string;
  value: string;
  onChange: (value: string) => void;
  error?: string | null;
  hasHint?: boolean;
  type?: "text" | "email";
  inputMode?: "text" | "email" | "decimal" | "numeric";
  autoComplete?: string;
  placeholder?: string;
  suffix?: string;
  maxLength?: number;
  disabled?: boolean;
  onEnter?: () => void;
}>(function TextInput({ id, value, onChange, error, hasHint, type = "text", inputMode, autoComplete, placeholder, suffix, maxLength, disabled, onEnter }, ref) {
  const input = (
    <input
      ref={ref}
      id={id}
      name={id}
      type={type}
      inputMode={inputMode}
      autoComplete={autoComplete}
      placeholder={placeholder}
      maxLength={maxLength}
      disabled={disabled}
      value={value}
      aria-invalid={!!error || undefined}
      aria-describedby={describedBy(id, error, hasHint)}
      onChange={(e) => onChange(e.target.value)}
      onKeyDown={(e) => { if (e.key === "Enter" && onEnter) { e.preventDefault(); onEnter(); } }}
      className={cn(suffix ? "min-w-0 flex-1 bg-transparent px-3.5 text-[16px] text-white outline-none" : FIELD_CLS, !suffix && error && "border-portal-danger")}
    />
  );
  if (!suffix) return input;
  return (
    <div className={cn(FIELD_BOX_CLS, error && "border-portal-danger")}>
      {input}
      <span aria-hidden className="flex flex-none items-center border-l border-portal-edge px-3.5 text-[15px] font-semibold text-portal-sub">{suffix}</span>
    </div>
  );
});

export function PhoneInput({ id, value, onChange, error, hasHint }: { id: string; value: string; onChange: (v: string) => void; error?: string | null; hasHint?: boolean }) {
  return (
    <div aria-describedby={describedBy(id, error, hasHint)}>
      <PortalPhoneInput id={id} value={value} onChange={onChange} className={FIELD_CLS} placeholder="812 3456 7890" invalid={!!error} />
    </div>
  );
}

export function TextArea({ id, value, onChange, error, placeholder, maxLength = 1000 }: {
  id: string; value: string; onChange: (v: string) => void; error?: string | null; placeholder?: string; maxLength?: number;
}) {
  return (
    <textarea
      id={id}
      name={id}
      rows={3}
      maxLength={maxLength}
      value={value}
      placeholder={placeholder}
      aria-invalid={!!error || undefined}
      aria-describedby={error ? errorId(id) : undefined}
      onChange={(e) => onChange(e.target.value)}
      className={cn(FIELD_CLS, "min-h-[104px] resize-y max-lg:h-auto", error && "border-portal-danger")}
    />
  );
}

export function PasswordInput({ id, value, onChange, error, onEnter }: { id: string; value: string; onChange: (v: string) => void; error?: string | null; onEnter?: () => void }) {
  const [shown, setShown] = useState(false);
  return (
    <div className="flex flex-col gap-2">
      <div className={cn(FIELD_BOX_CLS, error && "border-portal-danger")}>
        <input
          id={id}
          name="new-password"
          type={shown ? "text" : "password"}
          autoComplete="new-password"
          value={value}
          aria-invalid={!!error || undefined}
          aria-describedby={cn(`${id}-rules`, error && errorId(id))}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && onEnter) { e.preventDefault(); onEnter(); } }}
          className="min-w-0 flex-1 bg-transparent px-3.5 text-[16px] text-white outline-none"
        />
        <button
          type="button"
          onClick={() => setShown((s) => !s)}
          aria-pressed={shown}
          aria-label={shown ? "Hide password" : "Show password"}
          className="flex w-12 flex-none items-center justify-center text-portal-sub hover:text-white"
        >
          {shown ? <EyeOff size={18} /> : <Eye size={18} />}
        </button>
      </div>
      <div id={`${id}-rules`}>
        <PasswordRequirements password={value} className="text-[13px] [&_li]:text-[13px]" />
      </div>
    </div>
  );
}

// Date of birth

/**
 * The app's date picker (`ThemedDatePicker`) inside the sign-up's
 * `Field`. The form still keeps the date as day / month / year parts (drafts, `dobError`,
 * `underAgeBlock`), so the picker converts on the way in and out. Birth-date range and the
 * year it opens on come from `birthDatePickerProps`.
 */
export function DobInput({ id, value, onChange, error, legend, kind = "adult" }: {
  id: string; value: DobParts; onChange: (v: DobParts) => void; error?: string | null; legend: string; kind?: "adult" | "child";
}) {
  return (
    <Field id={id} label={legend} error={error}>
      <ThemedDatePicker
        {...birthDatePickerProps(kind)}
        id={id}
        value={dobFromParts(value) ?? ""}
        onChange={(v) => onChange(partsFromDob(v))}
        allowClear={false}
        invalid={!!error}
        className={cn(FIELD_CLS, "h-auto", error && "border-portal-danger")}
      />
    </Field>
  );
}

// One choice from a few: cards or chips (a radio group)

export interface ChoiceOption {
  value: string;
  label: ReactNode;
  description?: ReactNode;
  /** Anything drawn before the label (a belt swatch, a photo). */
  lead?: ReactNode;
  /** Plain text for the accessible name when `label` is not text. */
  ariaLabel?: string;
  /** A link under the card ("About this class") - outside the radio, so it never selects it. */
  footer?: ReactNode;
}

/**
 * Radio group: arrow keys move and select, Space/Enter select. `onChange` says how the choice
 * was made - a tap may move the step on by itself (phone), a key press never does.
 */
export function ChoiceGroup({ id, labelledBy, value, options, onChange, variant = "card", columns = 1, error }: {
  id: string;
  labelledBy: string;
  value: string;
  options: ChoiceOption[];
  onChange: (value: string, via: "pointer" | "keyboard") => void;
  variant?: "card" | "chip" | "tile";
  columns?: 1 | 2 | 3;
  error?: string | null;
}) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const selected = options.findIndex((o) => o.value === value);
  const move = (from: number, delta: number) => {
    const next = (from + delta + options.length) % options.length;
    refs.current[next]?.focus();
    onChange(options[next].value, "keyboard");
  };
  const onKey = (e: KeyboardEvent<HTMLButtonElement>, i: number) => {
    if (e.key === "ArrowDown" || e.key === "ArrowRight") { e.preventDefault(); move(i, 1); }
    else if (e.key === "ArrowUp" || e.key === "ArrowLeft") { e.preventDefault(); move(i, -1); }
  };
  return (
    <div className="flex flex-col gap-2">
      <div
        id={id}
        role="radiogroup"
        aria-labelledby={labelledBy}
        aria-invalid={!!error || undefined}
        aria-describedby={error ? errorId(id) : undefined}
        className={cn(
          variant === "chip" ? "flex flex-wrap gap-2" : "grid gap-3",
          variant !== "chip" && columns === 2 && "grid-cols-2",
          variant !== "chip" && columns === 3 && "grid-cols-3",
        )}
      >
        {options.map((o, i) => {
          const on = o.value === value;
          const card = (
            <button
              key={o.footer ? undefined : o.value}
              ref={(el) => { refs.current[i] = el; }}
              type="button"
              role="radio"
              aria-checked={on}
              aria-label={o.ariaLabel}
              tabIndex={on || (selected < 0 && i === 0) ? 0 : -1}
              onKeyDown={(e) => onKey(e, i)}
              onClick={(e) => onChange(o.value, e.detail === 0 ? "keyboard" : "pointer")}
              className={cn(
                "text-left outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-portal-sage",
                variant === "chip"
                  ? cn("min-h-11 rounded-full border px-4 text-[15px] font-semibold",
                      on ? "border-portal-sage bg-portal-sage/15 text-white" : "border-portal-edge bg-portal-card text-portal-soft hover:border-portal-edge-hi")
                  : cn("flex min-h-[60px] items-center gap-3 rounded-xl border px-4 py-3",
                      variant === "tile" && "flex-col items-start justify-between",
                      on ? "border-portal-sage bg-portal-sage/[.12]" : "border-portal-edge bg-portal-card hover:border-portal-edge-hi hover:bg-portal-hover"),
              )}
            >
              {o.lead}
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className={cn(variant === "chip" ? "" : "text-[16px] font-semibold text-white")}>{o.label}</span>
                {o.description && <span className="text-[14px] leading-[1.45] text-portal-sub">{o.description}</span>}
              </span>
              {variant !== "chip" && (
                <span
                  aria-hidden
                  className={cn("flex h-6 w-6 flex-none items-center justify-center rounded-full border-2", variant === "tile" && "hidden",
                    on ? "border-portal-sage bg-portal-sage text-portal-bg" : "border-portal-faint")}
                >
                  {on && <PortalIcon name="check" size={14} />}
                </span>
              )}
            </button>
          );
          if (!o.footer) return card;
          return (
            <div key={o.value} className="flex flex-col gap-1.5">
              {card}
              <div className="flex justify-end px-1">{o.footer}</div>
            </div>
          );
        })}
      </div>
      {error && <p id={errorId(id)} role="alert" className="m-0 text-[14px] leading-[1.5] text-portal-red">{error}</p>}
    </div>
  );
}

// Belts

// The agreement: a real, labelled checkbox

export function AgreementCheckbox({ id, checked, onChange, error, children }: {
  id: string; checked: boolean; onChange: (v: boolean) => void; error?: string | null; children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-2">
      <div className={cn("flex items-start gap-3 rounded-xl border bg-portal-card p-4", error ? "border-portal-danger" : "border-portal-edge")}>
        <span className="relative mt-0.5 flex h-6 w-6 flex-none">
          <input
            id={id}
            type="checkbox"
            checked={checked}
            onChange={(e) => onChange(e.target.checked)}
            aria-invalid={!!error || undefined}
            aria-describedby={error ? errorId(id) : undefined}
            className="peer h-6 w-6 cursor-pointer appearance-none rounded-md border-2 border-portal-faint bg-transparent checked:border-portal-sage checked:bg-portal-sage focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-portal-sage"
          />
          <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="#0a0a0a" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" className="pointer-events-none absolute inset-1 opacity-0 peer-checked:opacity-100">
            <path d="M20 6 9 17l-5-5" />
          </svg>
        </span>
        <label htmlFor={id} className="cursor-pointer text-[15px] leading-[1.55] text-portal-soft">{children}</label>
      </div>
      {error && <p id={errorId(id)} role="alert" className="m-0 text-[14px] leading-[1.5] text-portal-red">{error}</p>}
    </div>
  );
}

// Legal documents, read without leaving the form

// The documents and their text come from useWaiverDocument, shared with the signed waiver.
export type { LegalDoc };

const sectionId = (doc: LegalDoc, i: number) => `legal-${doc}-${i}`;

/**
 * Membership Terms / Privacy Policy, read without leaving the form:
 * a centred window on every screen size - a fixed header with the title and an X, a "Jump to a
 * section" list, the text scrolling under it, and Close at the bottom. Escape and the backdrop
 * close it too (Radix).
 */
export function LegalDocViewer({ doc, onClose }: { doc: LegalDoc | null; onClose: () => void }) {
  const [held, setHeld] = useState<LegalDoc>("terms");
  useEffect(() => { if (doc) setHeld(doc); }, [doc]);
  const { sections, isLoading } = useLegalSections(held);
  const bodyRef = useRef<HTMLDivElement>(null);
  const title = LEGAL_DOC_SECTION[held].title;
  const jumpTo = (value: string) => {
    const el = document.getElementById(value);
    const body = bodyRef.current;
    if (!el || !body) return;
    // After the list has closed (its scroll lock is released then), measured against the scrolling
    // body itself so the header above it never offsets the jump.
    window.setTimeout(() => {
      body.scrollTo({ top: body.scrollTop + el.getBoundingClientRect().top - body.getBoundingClientRect().top - 16, behavior: "smooth" });
    }, 60);
  };
  return (
    <DialogPrimitive.Root open={!!doc} onOpenChange={(o) => !o && onClose()}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-[70] bg-black/75 backdrop-blur-[2px]" />
        <DialogPrimitive.Content
          aria-describedby={undefined}
          className="fixed inset-0 z-[70] m-auto flex h-[min(85svh,820px)] w-[min(720px,calc(100%-32px))] flex-col overflow-hidden rounded-2xl border border-border/60 bg-background text-foreground shadow-[0_24px_80px_rgba(0,0,0,.6)] outline-none"
        >
          {/* Fixed header: the title, the X, and the section list. */}
          <div className="flex flex-col gap-4 border-b border-border/50 px-5 pb-4 pt-5 sm:px-7 sm:pt-6">
            <div className="flex items-start justify-between gap-4">
              <DialogPrimitive.Title className="m-0 text-xl font-bold leading-tight sm:text-2xl">{title}</DialogPrimitive.Title>
              <DialogPrimitive.Close
                aria-label="Close"
                className="-mr-2 -mt-1 flex h-11 w-11 flex-none items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-white/5 hover:text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
              >
                <X size={20} aria-hidden />
              </DialogPrimitive.Close>
            </div>
            {sections.length > 1 && (
              <PortalSelect
                ariaLabel="Jump to a section"
                value=""
                placeholder="Jump to a section"
                onChange={jumpTo}
                className={AUTH_INPUT_CLS}
                options={sections.map((s, i) => ({ value: sectionId(held, i), label: s.heading }))}
              />
            )}
          </div>

          {/* The text scrolls under the header. */}
          <div ref={bodyRef} className="relative flex-1 overflow-y-auto px-5 py-5 sm:px-7">
            {isLoading ? (
              <p className="text-sm text-muted-foreground">Loading…</p>
            ) : (
              <div className="flex flex-col gap-6 text-[15px] leading-[1.65] text-foreground/80">
                {sections.map((s, i) => (
                  <section key={i} id={sectionId(held, i)} className="flex flex-col gap-2 scroll-mt-4">
                    <h3 className="m-0 text-base font-bold text-foreground">{s.heading}</h3>
                    <RichText html={s.content} />
                  </section>
                ))}
              </div>
            )}
          </div>

          {/* Close at the bottom too. */}
          <div className="border-t border-border/50 px-5 py-4 sm:px-7">
            <DialogPrimitive.Close className={cn(AUTH_SECONDARY_BUTTON_CLS, "w-full")}>Close</DialogPrimitive.Close>
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

// Saving state

export type SaveState =
  | { kind: "idle" }
  | { kind: "saving" }
  | { kind: "saved" }
  | {
      kind: "error";
      message: string;
      /** What is already saved (`src/lib/registrationRecovery.ts`) - set when the server refused or failed a save, not for a form rule the page checks itself. */
      saved?: string;
      /** WhatsApp the academy: shown for a failed save. */
      help?: AcademyHelpContext;
    };

export function SaveStatus({ state, onRetry }: { state: SaveState; onRetry: () => void }) {
  const live = (
    <p aria-live="polite" className="m-0 min-h-5 text-center text-[13px] text-portal-dim">
      {state.kind === "saving" && "Saving…"}
      {state.kind === "saved" && (
        <span className="portal inline-flex items-center gap-1.5 text-portal-sage"><DrawnCheck size={14} /> Saved</span>
      )}
    </p>
  );
  if (state.kind !== "error") return live;
  return (
    <div role="alert" className="flex flex-col gap-1 rounded-xl border border-portal-danger/40 bg-portal-danger/10 px-4 py-3 text-[14px] leading-[1.45] text-portal-light">
      <div className="flex items-center justify-between gap-3">
        <span>
          {state.message}
          {state.saved && <> {state.saved}</>}
        </span>
        <button type="button" onClick={onRetry} className="min-h-11 flex-none px-2 font-bold text-white underline underline-offset-4">Try Again</button>
      </div>
      {state.help && <AcademyHelpLine tone="portal" lead="Still stuck?" help={state.help} />}
    </div>
  );
}

/** The primary button of a step: full width on the phone, progress text while it works. */
export function ContinueButton({ busy, busyLabel, label, onClick, disabled }: { busy: boolean; busyLabel: string; label: string; onClick: () => void; disabled?: boolean }) {
  // Sign In's button, exactly (AUTH_PRIMARY_BUTTON_CLS).
  return (
    <button type="button" onClick={onClick} disabled={busy || disabled} aria-busy={busy || undefined} className={AUTH_PRIMARY_BUTTON_CLS}>
      {busy ? busyLabel : label}
    </button>
  );
}

/** A field id generator stable per mount (useId has colons, which CSS selectors dislike). */
export function useFieldId(prefix: string): string {
  const raw = useId();
  return `${prefix}-${raw.replace(/[^a-zA-Z0-9]/g, "")}`;
}
