import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Navigate, useLocation, useNavigate, useParams } from "react-router-dom";
import { Helmet } from "react-helmet-async";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuthContext } from "@/contexts/AuthContext";
import { useClasses, useMembershipPlans } from "@/hooks/useContent";
import { useSiteOptions } from "@/hooks/useSiteOptions";
import { useIsPortalDesktop } from "@/hooks/usePortalLayout";
import { toast } from "@/hooks/use-toast";
import { getMemberAudience } from "@/lib/agePolicy";
import { todayJakartaYmd } from "@/lib/format";
import { addDaysYmd } from "@/lib/portalFormat";
import { homePathFor } from "@/lib/homePath";
import { isExistingAccount } from "@/lib/existingAccount";
import { isGoogleIdentityConfigured } from "@/lib/googleIdentity";
import { currentInAppBrowser } from "@/lib/inAppBrowser";
import { CAPTCHA_FAILED_MESSAGE } from "@/lib/turnstile";
import { isNetworkAuthError, SIGN_UP_OFFLINE_MESSAGE, signUpFailureMessage } from "@/lib/authErrorMessages";
import { useWaiverDocument } from "@/hooks/useWaiverDocument";
import { signatureMark, signatureReady } from "@/lib/signatureDraft";
import { signWaiver } from "@/services/registration/waiverService";
import { isOffline, offlineMessage } from "@/lib/offline";
import {
  ACCOUNT_NOT_CREATED,
  ACCOUNT_UNCLEAR,
  ANSWERS_KEPT,
  EARLIER_PAGES_SAVED,
  finalSaveOfflineText,
  FINISH_HELP,
  registerHelp,
} from "@/lib/registrationRecovery";
import { REGISTRATIONS_CLOSED_MESSAGE } from "@/lib/siteOptions";
import { PHONE_TAKEN_MESSAGE } from "@/lib/phoneNumber";
import { isGuardianOnlyAccount, parseSignupFor, signupIncludesChild, type SignupFor } from "@/lib/familyPolicy";
import { isFreeTrial, isVisitPass } from "@/lib/membershipStatus";
import { buyVisitPass } from "@/services/memberships/visitPassService";
import {
  PROGRAM_DROP_IN,
  packagesForProgram,
  studioProfileFromRow,
  type StudioProfileForm,
} from "@/lib/memberProfileFields";
import { isExemptFromRegistration, rememberedChildPlans, SIGNUP_FLOW_VERSION } from "@/lib/registrationCompletion";
import {
  canOpenStep,
  CHILD_STEPS,
  clearSignupDraft,
  desktopGroupsFor,
  isStepId,
  neighbourStep,
  progressGroupsFor,
  readSignupDraft,
  resumeStep,
  screenSteps,
  stepDone,
  writeSignupDraft,
  type RegistrationState,
  type StepId,
} from "@/lib/registrationFlow";
import {
  dobFromParts,
  EMPTY_CHILD_FORM,
  EMPTY_REGISTER_FORM,
  medicalChoiceFrom,
  partsFromDob,
  stepErrors,
  underAgeBlock,
  type ChildForm,
  type Errors,
  type RegisterForm,
} from "@/lib/registrationValidation";
import {
  completeRegistration,
  fetchRegistrationExtras,
  isEmailRegistered,
  registerChild,
  requestSignupChildPackage,
  saveOwnAnswers,
  type SaveResult,
} from "@/services/registration/registrationService";
import { GoogleIcon, GoogleSignInButton, GOOGLE_BUTTON_CLS } from "@/components/shared/GoogleSignInButton";
import type { AuthPhotoCaptionText } from "@/components/shared/AuthShell";
import { PortalMotionProvider } from "@/components/portal/PortalMotion";
import { BeltLoader } from "@/components/portal/BeltLoader";
import { AcademyHelpLine } from "@/components/shared/AcademyHelpLine";
import { fetchMyPackageRequests } from "@/services/memberships/packageRequestService";
import { fetchScheduleOverrides, fetchScheduleSlots, fetchSpecialLookup, LIVE_KEY } from "@/services/schedule/publicSchedule";
import { FIRST_CLASS_TIPS } from "@/components/register/firstClassTips";
import { fetchSignupWelcome, SIGNUP_WELCOME_QUERY_KEY } from "@/hooks/useSignupWelcome";
import {
  ContinueButton,
  LegalDocViewer,
  RegisterLayoutProvider,
  RegisterShell,
  type ProgressSegment,
  SaveStatus,
  StepMotion,
  type LegalDoc,
  type SaveState,
} from "@/components/register/RegisterUI";
import { StepBody, STEP_LABEL, type StepProps } from "@/components/register/RegisterSteps";
import { InAppBrowserNote, OpenMemberAppAction, RegisterFinish, RegisterStart, type FinishChild, type FinishInfo } from "@/components/register/RegisterScreens";

/**
 * The member sign-up. One question per screen on a phone,
 * grouped pages on a laptop (registrationFlow.ts), each step at its own URL so Back and
 * refresh behave. The account is created on the second step; every later step saves to the
 * server as it is left, and a person who comes back - on any device - resumes at the first
 * unanswered step. The welcome, the staff "New Member" alert and the package request go out
 * only when the registration is finished (complete_registration).
 */

const GOOGLE_FLAG = "credence_google_signup_flow";

/** Supabase allows a new email about once a minute. */
const RESEND_COOLDOWN_SECONDS = 60;

/** The longest one final sign-up task (sign the waiver, finish, the invoice) may take before it counts as failed. */
const FINAL_TASK_TIMEOUT_MS = 45_000;

/** Each page of the sign-up, named by what it asks (the progress segments' accessible labels). */
const GROUP_LABEL: Partial<Record<StepId, string>> = {
  who: "Who's signing up",
  account: "Your account",
  code: "Email code",
  contact: "Contact",
  program: "Program",
  "child-about": "Your child",
  "child-program": "Their program",
  waiver: "Waiver",
};

/**
 * The photo caption of each sign-up page (desktop), under Sign In's "Credence Jiu Jitsu"
 * kicker. Keyed by the first step of a page.
 */
const START_CAPTION: AuthPhotoCaptionText = { headline: "Every Black Belt Was Once a White Belt", line: "Your journey starts here." };
const DONE_CAPTION: AuthPhotoCaptionText = { headline: "Welcome to the Team", line: "See you on the mat." };
const STEP_CAPTION: Partial<Record<StepId, AuthPhotoCaptionText>> = {
  who: { headline: "Everyone Starts Somewhere", line: "Tell us who'll be training with us." },
  account: { headline: "Your Training in One Place", line: "Book classes and follow your progress." },
  code: { headline: "Check Your Inbox", line: "One code and your account is confirmed." },
  contact: { headline: "So We Can Reach You", line: "We only use this for your membership." },
  program: { headline: "Find Your Class", line: "The academy will send your invoice." },
  "child-about": { headline: "Training Starts Young", line: "Tell us about the child who'll be training." },
  "child-program": { headline: "Find Their Class", line: "Kids classes are grouped by age." },
  waiver: { headline: "One Last Step", line: "Sign once and you're in." },
};

const firstNameOf = (name: string | null | undefined) => (name || "").trim().split(/\s+/)[0] || "";

export default function Register() {
  const { step: stepParam } = useParams<{ step?: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const desktop = useIsPortalDesktop();
  const {
    user, profile, isAdmin, isModerator, isCoach, loading, authResolved,
    signUp, isUnconfirmedOwnAccount, verifySignupCode, resendSignupCode, signInWithGoogle, signInWithGoogleIdToken, updateSignupMetadata, refreshProfile, signOut,
  } = useAuthContext();
  const { data: siteOptions } = useSiteOptions();
  const { data: classes = [] } = useClasses();
  const { data: plans = [] } = useMembershipPlans();
  const today = todayJakartaYmd();
  const inApp = useMemo(() => currentInAppBrowser(), []);
  const returnTo = new URLSearchParams(location.search).get("returnTo");
  const homeTo = returnTo && returnTo.startsWith("/") && !returnTo.startsWith("//") ? returnTo : "/dashboard";

  const extrasQ = useQuery({
    queryKey: ["register", "extras", user?.id],
    queryFn: () => fetchRegistrationExtras(user!.id),
    enabled: !!user?.id,
    staleTime: 0,
  });
  const extras = extrasQ.data;

  const [form, setForm] = useState<RegisterForm>(() => {
    const d = readSignupDraft();
    // "Get pass" on Pricing carries a Visit Pass here: the class step opens on Visit with it chosen.
    const pass = new URLSearchParams(window.location.search).get("pass") || d.pass || "";
    if (pass && pass !== d.pass) writeSignupDraft({ pass });
    const program = new URLSearchParams(window.location.search).get("program") || d.program || (pass ? PROGRAM_DROP_IN : "");
    if (program && program !== d.program) writeSignupDraft({ program });
    // Sign In's "Create Account" skips the start screen; remember it so Back returns to Sign In.
    const fromSignIn = (location.state as { from?: string } | null)?.from === "signin";
    if (fromSignIn !== (d.origin === "signin")) writeSignupDraft({ origin: fromSignIn ? "signin" : undefined });
    return {
      ...EMPTY_REGISTER_FORM,
      signupFor: d.signupFor ?? "",
      dob: partsFromDob(d.dateOfBirth),
      gender: d.gender ?? "",
      fullName: d.fullName ?? "",
      email: d.email ?? "",
      studio: { ...EMPTY_REGISTER_FORM.studio, program_interest: program },
      planId: pass,
    };
  });
  // A pass carried from Pricing is also the child's first choice: it counts only when the child's
  // class page offers it (a kids pass for a child), never as the parent's own package.
  const [child, setChildState] = useState<ChildForm>(() => ({ ...EMPTY_CHILD_FORM, planId: readSignupDraft().pass ?? "" }));
  const dirty = useRef(false);
  const set = useCallback((patch: Partial<RegisterForm>) => { dirty.current = true; setForm((f) => ({ ...f, ...patch })); }, []);
  const setStudio = useCallback((patch: Partial<StudioProfileForm>) => { dirty.current = true; setForm((f) => ({ ...f, studio: { ...f.studio, ...patch } })); }, []);
  const setChild = useCallback((patch: Partial<ChildForm>) => { dirty.current = true; setChildState((c) => ({ ...c, ...patch })); }, []);
  const setChildStudio = useCallback((patch: Partial<StudioProfileForm>) => { dirty.current = true; setChildState((c) => ({ ...c, studio: { ...c.studio, ...patch } })); }, []);

  // Seed once from what the account already holds, so a returning person sees their answers.
  const seeded = useRef(false);
  useEffect(() => {
    if (seeded.current || !user || !profile || !extras) return;
    seeded.current = true;
    const meta = user.user_metadata ?? {};
    const fromRow = studioProfileFromRow(profile);
    const medical = medicalChoiceFrom(extras.medicalNotes);
    setForm((f) => ({
      ...f,
      signupFor: parseSignupFor(meta.signup_for) ?? f.signupFor,
      dob: profile.date_of_birth ? partsFromDob(profile.date_of_birth) : f.dob,
      fullName: profile.full_name || f.fullName,
      email: user.email || f.email,
      phone: profile.phone || "",
      gender: profile.gender || "",
      studio: { ...fromRow, program_interest: fromRow.program_interest || f.studio.program_interest },
      firstTime: profile.declared_belt ? profile.first_time_bjj : null,
      belt: profile.declared_belt && !profile.first_time_bjj ? profile.declared_belt : profile.declared_belt ? "white" : "",
      experience: profile.experience_level && profile.experience_level !== "beginner" ? profile.experience_level : "",
      planId: typeof meta.requested_plan_id === "string" ? meta.requested_plan_id : f.planId,
      ecName: profile.emergency_contact_name || "",
      ecPhone: profile.emergency_contact_phone || "",
      medicalChoice: medical.choice,
      medicalText: medical.text,
    }));
  }, [user, profile, extras]);

  const signupFor: SignupFor | null = parseSignupFor(user?.user_metadata?.signup_for) ?? (form.signupFor || null);
  const completed = !!user?.user_metadata?.registration_completed_at;
  /** Everyone this sign-up covers has signed the current waiver already (a retry, or a resumed sign-up). */
  const waiverAlreadySigned = !!extras && extras.covered.length > 0 && extras.unsigned.length === 0;
  const exempt = !!user && isExemptFromRegistration({ appMetadata: user.app_metadata, isAdmin, isModerator, isCoach });

  const state: RegistrationState = {
    signedIn: !!user,
    signupFor,
    dateOfBirth: user ? profile?.date_of_birth ?? null : dobFromParts(form.dob),
    gender: form.gender || null,
    profile: user ? (profile as RegistrationState["profile"]) : null,
    medicalNotes: extras?.medicalNotes ?? null,
    agreed: !!extras?.agreed,
    // Older accounts have no stamp: their agreement counts as their completion.
    completed: completed || (!!user && Number(user.user_metadata?.signup_flow) !== SIGNUP_FLOW_VERSION && !!extras?.agreed),
    childCount: extras?.childCount ?? null,
    unsignedCount: extras ? extras.unsigned.length : null,
  };
  const ready = authResolved && !loading && (!user || (!!profile && !!extras));
  const resume = ready ? resumeStep(state) : null;
  const step: StepId | null = stepParam && isStepId(stepParam) ? stepParam : null;
  const pageSteps = step ? screenSteps(step, signupFor, desktop) : [];
  const audienceDob = dobFromParts(form.dob);
  const packageChoices = useMemo(
    () => packagesForProgram(plans, form.studio.program_interest, getMemberAudience(audienceDob)),
    [plans, form.studio.program_interest, audienceDob],
  );
  const childDob = dobFromParts(child.dob);
  // The child's own packages: their age and the class picked on their page.
  const childPackageChoices = useMemo(
    () => packagesForProgram(plans, child.studio.program_interest, getMemberAudience(childDob)),
    [plans, child.studio.program_interest, childDob],
  );

  // Leaving with unsaved answers
  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (!dirty.current) return;
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, []);

  // Back from Google
  const googleHandled = useRef(false);
  useEffect(() => {
    if (!user || googleHandled.current || !authResolved || loading) return;
    let flagged = false;
    try { flagged = window.sessionStorage.getItem(GOOGLE_FLAG) === "1"; } catch { /* storage unavailable */ }
    if (!flagged) return;
    googleHandled.current = true;
    try { window.sessionStorage.removeItem(GOOGLE_FLAG); } catch { /* storage unavailable */ }
    if (isExistingAccount(user)) {
      // Google linked to an account that already holds this email: a sign-in, not a sign-up.
      toast({ title: "Welcome back", description: "This email already has an account — you're signed in to it." });
      navigate(homePathFor({ isAdmin, isModerator, isCoach }), { replace: true });
      return;
    }
    const d = readSignupDraft();
    void (async () => {
      await updateSignupMetadata({ signup_flow: SIGNUP_FLOW_VERSION, signup_for: d.signupFor ?? "self" });
      if (d.dateOfBirth || d.gender) await saveOwnAnswers(user.id, { ...(d.dateOfBirth ? { date_of_birth: d.dateOfBirth } : {}), ...(d.gender ? { gender: d.gender } : {}) });
      await refreshProfile();
      await queryClient.invalidateQueries({ queryKey: ["register", "extras", user.id] });
      navigate("/register", { replace: true });
    })();
  }, [user, authResolved, loading, isAdmin, isModerator, isCoach, navigate, updateSignupMetadata, refreshProfile, queryClient]);

  const [errors, setErrors] = useState<Errors>({});
  const [save, setSave] = useState<SaveState>({ kind: "idle" });
  const [emailTaken, setEmailTaken] = useState(false);
  // The email code: where it was sent (kept in the draft, so a refresh keeps the screen),
  // the wait before another can be sent, and the note under the buttons.
  // Sign In sends an unconfirmed account here with a new code already sent (`codeResent`, `codeNote`).
  const arrivedWith = location.state as { codeResent?: boolean; codeNote?: string; codeFor?: string } | null;
  const [codeFor, setCodeFor] = useState<string | null>(() => readSignupDraft().codeSentTo ?? arrivedWith?.codeFor ?? null);
  const [resendIn, setResendIn] = useState(() => (arrivedWith?.codeResent ? RESEND_COOLDOWN_SECONDS : 0));
  const [resending, setResending] = useState(false);
  const [resendNote, setResendNote] = useState<string | null>(() => arrivedWith?.codeNote ?? null);
  const signUpHadSession = useRef(false);
  const lastCodeTried = useRef("");
  // The SHA-256 of the waiver text on screen, reported by the waiver page (null until computed).
  const [waiverHash, setWaiverHash] = useState<string | null>(null);
  const [doc, setDoc] = useState<LegalDoc | null>(null);
  const [finish, setFinish] = useState<{ packageRequest: FinishInfo["packageRequest"]; message: string | null; children: FinishChild[] }>({
    packageRequest: null, message: null, children: [],
  });
  const dir: 1 | -1 = (location.state as { dir?: number } | null)?.dir === -1 ? -1 : 1;
  // "Saved" confirms the step that was just left, then steps aside.
  useEffect(() => {
    if (save.kind !== "saved") return;
    const t = window.setTimeout(() => setSave({ kind: "idle" }), 2500);
    return () => window.clearTimeout(t);
  }, [save.kind]);
  useEffect(() => {
    if (resendIn <= 0) return;
    const t = window.setTimeout(() => setResendIn((s) => s - 1), 1000);
    return () => window.clearTimeout(t);
  }, [resendIn]);

  const markCompleted = async (planId: string | null, program: string | null): Promise<SaveResult> => {
    const res = await completeRegistration(planId, program);
    if (!res.success) return res;
    const stamp = await updateSignupMetadata({ registration_completed_at: new Date().toISOString(), signup_flow: SIGNUP_FLOW_VERSION });
    if (stamp.error) return { success: false, error: stamp.error };
    // A retry after a lost reply finds the request already there: it was sent.
    const alreadyAsked = res.packageRequest === "refused" && /already asked/i.test(res.message ?? "");
    setFinish((f) => ({ ...f, packageRequest: alreadyAsked ? "filed" : res.packageRequest, message: alreadyAsked ? null : res.message }));
    clearSignupDraft();
    return { success: true };
  };

  // The final save: the belt (BeltLoader)
  // The page that finishes the registration runs its saves as a list of REAL tasks; each one
  // that finishes adds a stripe. A failure stops on its stripe; Retry resumes from that task.
  // A failed task says what didn't happen (`fail`, or the sentence `run` returns) and what is
  // already saved (`saved`) - error-recovery. No `fail` = never fails (the prefetch).
  type TaskResult = null | "failed" | { fail: string };
  type FinalTask = { label: string; fail: string; saved: string; run: () => Promise<TaskResult> };
  const [finalRun, setFinalRun] = useState<{ done: number; failed: string | null } | null>(null);
  const finalTasks = useRef<FinalTask[]>([]);
  /** The success intro plays only when the screen is reached from the final save in this tab
   *  (a refresh, Back/Forward or a later visit shows the resting state). */
  const [intro, setIntro] = useState(false);
  const [creatingAccount, setCreatingAccount] = useState(false);
  /** The invoice made for a Visit Pass bought with the sign-up; the finish lands on its payment page. */
  const passInvoice = useRef<string | null>(null);

  /** Warms what the success screen shows (this week's classes, the package request); never blocks. */
  const prefetchSuccess = async (): Promise<null> => {
    const to = addDaysYmd(today, 6);
    try {
      await Promise.all([
        queryClient.prefetchQuery({ queryKey: [...LIVE_KEY, "slots"], queryFn: fetchScheduleSlots, staleTime: 30_000 }),
        queryClient.prefetchQuery({ queryKey: [...LIVE_KEY, "overrides", today, to], queryFn: () => fetchScheduleOverrides(today, to), staleTime: 30_000 }),
        queryClient.prefetchQuery({ queryKey: [...LIVE_KEY, "special-classes", today, to], queryFn: () => fetchSpecialLookup(today, to), staleTime: 30_000 }),
        queryClient.prefetchQuery({ queryKey: SIGNUP_WELCOME_QUERY_KEY, queryFn: fetchSignupWelcome, staleTime: 60_000 }),
        user ? queryClient.prefetchQuery({ queryKey: ["register", "my-package-requests", user.id], queryFn: () => fetchMyPackageRequests(user.id), staleTime: 0 }) : Promise.resolve(),
      ]);
    } catch {
      // The success screen falls back to See the Schedule.
    }
    return null;
  };
  const prefetchTask = (label: string): FinalTask => ({ label, fail: "", saved: "", run: prefetchSuccess });

  /**
   * The page that finishes the sign-up: the waiver. Two real tasks - sign, then finish (the package
   * request, the welcome) - and the warm-up of the success screen. Each is safe to repeat: a sign task
   * first asks the database who still has no signature, so a lost answer never signs twice; the
   * request is filed once. A child added later (Add Another Child) is only signed for, not re-finished.
   */
  const buildFinalTasks = (): FinalTask[] => {
    const taskResult = (r: SaveResult): TaskResult => (r.success ? null : "failed");
    const tasks: FinalTask[] = [];
    tasks.push({
      label: "Signing your waiver",
      fail: "We couldn't confirm your signature was saved.",
      saved: "Your details are saved.",
      run: async () => {
        if (!user) return "failed";
        // Who still has no signature - read fresh, so a retry after a lost answer signs nobody twice.
        const fresh = await fetchRegistrationExtras(user.id).catch(() => null);
        if (!fresh) return "failed";
        if (fresh.unsigned.length === 0) return null;
        if (!signatureReady(form.signature) || !waiverHash) return { fail: "We couldn't read your signature. Sign again." };
        const r = await signWaiver({
          memberIds: fresh.unsigned.map((m) => m.id),
          mark: await signatureMark(form.signature),
          signerName: profile?.full_name || form.fullName,
          textHash: waiverHash,
        });
        return r.success ? null : { fail: r.error };
      },
    });
    // A public Visit Pass chosen for the person themselves is bought, not requested: the invoice is
    // made right after the waiver. A pass for a child, or any other package, stays a request the
    // academy invoices. "My child" has no package of its own: a pass carried from Pricing belongs
    // to the child (below), and filed for the parent's account it was refused for the other age
    // group.
    const ownPlanId = signupFor === "child" ? "" : form.planId;
    const chosen = plans.find((p) => p.id === ownPlanId);
    const buysPass = signupFor !== "child" && !!chosen && isVisitPass(chosen) && !isFreeTrial(chosen) && packageChoices.some((p) => p.id === chosen.id);
    passInvoice.current = null;
    if (!completed) {
      const sendsRequest = (!!ownPlanId && !buysPass) || (signupFor !== "child" && form.studio.program_interest === "private");
      tasks.push({
        label: sendsRequest ? "Sending your package request" : "Finishing your registration",
        fail: sendsRequest ? "We couldn't confirm your package request was sent." : "We couldn't confirm your registration was finished.",
        saved: "Your details and signature are saved.",
        run: async () => taskResult(await markCompleted(buysPass ? null : ownPlanId || null, form.studio.program_interest || null)),
      });
    }
    // Each child's package, filed as that child's own request. The database files it once, so a
    // retry, or Add Another Child finishing a later child, never asks twice.
    for (const [memberId, planId] of Object.entries(rememberedChildPlans(user?.user_metadata) ?? {})) {
      const name = finish.children.find((c) => c.memberId === memberId)?.name
        || firstNameOf(extras?.covered.find((m) => m.id === memberId)?.name ?? "")
        || "your child";
      const whose = name === "your child" ? "your child's" : `${name}'s`;
      tasks.push({
        label: `Sending ${whose} package request`,
        fail: `We couldn't confirm ${whose} package request was sent.`,
        saved: "Your registration is saved.",
        run: async () => {
          const r = await requestSignupChildPackage(memberId, planId);
          if (r.success === false) return { fail: r.error };
          setFinish((f) => ({
            ...f,
            children: f.children.map((c) => (c.memberId === memberId
              ? { ...c, packageRequest: r.packageRequest, packageMessage: r.message }
              : c)),
          }));
          return null;
        },
      });
    }
    if (buysPass && chosen) {
      tasks.push({
        label: "Creating your invoice",
        fail: "We couldn't create your invoice.",
        saved: "Your registration is finished.",
        // Safe to repeat: asking again returns the invoice already open for this pass.
        run: async () => {
          const r = await buyVisitPass({ planId: chosen.id });
          if (r.success === false) return { fail: r.error };
          passInvoice.current = r.invoiceId;
          return null;
        },
      });
    }
    tasks.push(prefetchTask("Finding classes for you"));
    return tasks;
  };

  /**
   * One final task, never left waiting: a task that throws, or has no answer within
   * FINAL_TASK_TIMEOUT_MS, is a failed task (its stripe shows the failure and Try Again). The
   * warm-up (no `fail`) never fails: the finish simply goes on without it.
   */
  const runTask = async (task: FinalTask): Promise<TaskResult> => {
    let timer: number | undefined;
    try {
      return await Promise.race([
        task.run(),
        new Promise<never>((_, reject) => {
          timer = window.setTimeout(() => reject(new Error(`"${task.label}" had no answer in time`)), FINAL_TASK_TIMEOUT_MS);
        }),
      ]);
    } catch (error) {
      console.error("Final sign-up task failed:", error);
      return task.fail ? "failed" : null;
    } finally {
      window.clearTimeout(timer);
    }
  };

  /** Runs the final tasks from `from` (0 = a fresh run, else a retry of the failed one). */
  const runFinal = async (from: number) => {
    if (from === 0) finalTasks.current = buildFinalTasks();
    const tasks = finalTasks.current;
    const startedAt = Date.now();
    setFinalRun({ done: from, failed: null });
    for (let i = from; i < tasks.length; i += 1) {
      const task = tasks[i];
      // Offline: refused before sending; the answers stay and Try Again resumes here.
      if (task.fail && isOffline()) {
        setFinalRun({ done: i, failed: finalSaveOfflineText(task.saved) });
        return;
      }
      const result = await runTask(task);
      if (result) {
        setFinalRun({ done: i, failed: `${typeof result === "object" ? result.fail : task.fail} ${task.saved} Try again.` });
        return;
      }
      setFinalRun({ done: i + 1, failed: null });
    }
    // Never a flash: the belt stays at least ~700 ms, then holds a beat on its last stripe.
    const elapsed = Date.now() - startedAt;
    await new Promise((r) => window.setTimeout(r, Math.max(0, 700 - elapsed) + 150));
    dirty.current = false;
    if (user) {
      await refreshProfile();
      await queryClient.invalidateQueries({ queryKey: ["register", "extras", user.id] });
    }
    // A pass bought with the sign-up lands on its payment page.
    if (passInvoice.current) {
      navigate(`/user/membership/invoices/${passInvoice.current}`, { replace: true });
      return;
    }
    setIntro(true);
    // `finalRun` is cleared once "done" is on screen (below): clearing it here would show the
    // step page for a frame before the navigation lands.
    goTo("done", 1);
  };

  // The success intro belongs to the arrival on "done"; anywhere else it is spent.
  useEffect(() => {
    if (step !== "done") setIntro(false);
    else setFinalRun(null);
  }, [step]);

  /** Saves one step's answers. Returns an error message, or null. */
  const saveStep = async (s: StepId): Promise<string | null> => {
    const uid = user?.id;
    const ok = (r: SaveResult) => (r.success ? null : r.error);
    switch (s) {
      case "who": {
        const dob = dobFromParts(form.dob)!;
        if (!uid) { writeSignupDraft({ signupFor: form.signupFor || undefined, dateOfBirth: dob, gender: form.gender || undefined }); return null; }
        if (form.signupFor && form.signupFor !== user?.user_metadata?.signup_for) {
          const r = await updateSignupMetadata({ signup_for: form.signupFor, signup_flow: SIGNUP_FLOW_VERSION });
          if (r.error) return r.error;
        }
        const changed: { date_of_birth?: string; gender?: string } = {};
        if (dob !== profile?.date_of_birth) changed.date_of_birth = dob;
        if (form.gender && form.gender !== profile?.gender) changed.gender = form.gender;
        return Object.keys(changed).length > 0 ? ok(await saveOwnAnswers(uid, changed)) : null;
      }
      case "account": {
        if (uid) return ok(await saveOwnAnswers(uid, { full_name: form.fullName }));
        writeSignupDraft({ fullName: form.fullName.trim(), email: form.email.trim() });
        const taken = await isEmailRegistered(form.email);
        if (taken === true) return continueExistingAccount();
        const { error, hasSession } = await signUp(form.email.trim(), form.password, form.fullName.trim(), {
          date_of_birth: dobFromParts(form.dob) ?? undefined,
          gender: form.gender || undefined,
          signup_for: form.signupFor || "self",
          signup_flow: SIGNUP_FLOW_VERSION,
        });
        if (error) {
          // The answer was lost: the account may exist. Look before saying anything -
          // if it does, the email-taken box offers Sign In with the password just chosen.
          if (isNetworkAuthError(error)) {
            const landed = await isEmailRegistered(form.email);
            if (landed === true) return continueExistingAccount();
            return landed === false ? ACCOUNT_NOT_CREATED : ACCOUNT_UNCLEAR;
          }
          const lower = (error.message || "").toLowerCase();
          if (lower.includes("already registered")) return continueExistingAccount();
          if (lower.includes("invalid") && lower.includes("email")) { setErrors({ email: "Please use a real email address — test and example addresses aren't accepted." }); return "Check your email address."; }
          if (lower.includes("password")) { setErrors({ password: "Choose a different password — that one wasn't accepted." }); return "Choose a different password."; }
          if (error.message.includes(REGISTRATIONS_CLOSED_MESSAGE)) return REGISTRATIONS_CLOSED_MESSAGE;
          if (lower.includes("under 18")) return "Members under 18 are registered by a parent or guardian.";
          return error.message === CAPTCHA_FAILED_MESSAGE ? error.message : signUpFailureMessage({ message: error.message });
        }
        // Email confirmation is on: the account exists but waits for the 6-digit code.
        signUpHadSession.current = hasSession;
        if (!hasSession) {
          const sentTo = form.email.trim();
          writeSignupDraft({ codeSentTo: sentTo });
          setCodeFor(sentTo);
          setResendIn(RESEND_COOLDOWN_SECONDS);
          setResendNote(null);
          set({ code: "" });
        }
        return null;
      }
      case "contact": {
        const r = await saveOwnAnswers(uid!, { phone: form.phone });
        // Another account has this number (unique): shown on the field itself.
        if (!r.success && r.error === PHONE_TAKEN_MESSAGE) {
          setErrors({ phone: PHONE_TAKEN_MESSAGE });
          window.setTimeout(() => document.getElementById("phone")?.focus(), 0);
        }
        return ok(r);
      }
      case "program": {
        const r = await saveOwnAnswers(uid!, { program_interest: form.studio.program_interest || null });
        if (!r.success) return r.error;
        const m = await updateSignupMetadata({ requested_plan_id: form.planId || null });
        return m.error;
      }
      case "child-program":
        // The child and the pending guardian link are created here, so the waiver on the next page can cover them.
        return addChildNow();
      default:
        // `child-about` stays on the screen until `child-program` is left; the waiver is the final save.
        return null;
    }
  };

  /**
   * The email already has an account. If it is this person's own unconfirmed account, the right
   * password gets `email_not_confirmed` from Supabase: a new code is sent and the code screen opens.
   * A wrong password, or a right one on a confirmed account (an admin's, autofilled on a shared
   * device), only gets the email-taken box: Create Account never signs anyone in and reveals nothing
   * about an address without its password. Returns the account step's message, or null.
   */
  const continueExistingAccount = async (): Promise<string | null> => {
    const email = form.email.trim();
    if (!(await isUnconfirmedOwnAccount(email, form.password))) {
      setEmailTaken(true);
      return "This email already has an account.";
    }
    const resent = await resendSignupCode(email);
    writeSignupDraft({ codeSentTo: email });
    setCodeFor(email);
    setResendIn(resent.error ? 0 : RESEND_COOLDOWN_SECONDS);
    setResendNote(resent.error ? resent.error.message : "A new code is on its way.");
    set({ code: "" });
    signUpHadSession.current = false;
    return null;
  };

  /** Creates the child (never twice: `registerChild`) and saves their class. Returns a message, or null. */
  const addChildNow = async (): Promise<string | null> => {
    const name = firstNameOf(child.fullName) || "your child";
    const r = await registerChild({
      fullName: child.fullName,
      dateOfBirth: dobFromParts(child.dob)!,
      gender: child.gender,
      programInterest: child.studio.program_interest,
    });
    if (!r.success) {
      if (r.error === "unclear") return `We couldn't tell whether ${name} was added. Try Again checks first, so ${name} is never added twice.`;
      return r.error === "add-failed" ? `We couldn't add ${name}.` : `We couldn't confirm ${name}'s class was saved.`;
    }
    // The child's package is remembered on the account, so it is filed at the end even after a
    // refresh or on another device: child member id → plan id. Only a package their page offers.
    const planId = childPackageChoices.some((p) => p.id === child.planId) ? child.planId : null;
    const remembered = { ...(rememberedChildPlans(user?.user_metadata) ?? {}) };
    if (planId) remembered[r.memberId] = planId;
    else delete remembered[r.memberId];
    if ((rememberedChildPlans(user?.user_metadata) ?? {})[r.memberId] !== (planId ?? undefined)) {
      const m = await updateSignupMetadata({ signup_child_plans: remembered });
      if (m.error) return `We couldn't save ${name}'s package choice. Try Again keeps ${name} added once.`;
    }
    // "Not told yet" is a plain white belt: the belt is asked after three classes.
    setFinish((f) => ({
      ...f,
      children: [...f.children.filter((c) => c.memberId !== r.memberId), { name: firstNameOf(child.fullName), belt: "white", firstTime: false, memberId: r.memberId }],
    }));
    await queryClient.invalidateQueries({ queryKey: ["my-family"] });
    return null;
  };

  const runSave = async () => {
    // What a failure says is saved, and the WhatsApp message (src/lib/registrationRecovery.ts).
    const saved = user ? EARLIER_PAGES_SAVED : ANSWERS_KEPT;
    const group = step ? desktopGroupsFor(signupFor).find((g) => g.includes(step)) : undefined;
    const help = registerHelp(!!user, group ? GROUP_LABEL[group[0]] ?? STEP_LABEL[group[0]] : null);
    // Offline: refused before sending - only a page that sends. A guest's "who" answers
    // only go to this tab, and the child's first page stays on screen until their class page adds them.
    const sends = pageSteps.some((s) => s === "account" || (!!user && s !== "child-about"));
    if (isOffline() && sends) {
      setSave({ kind: "error", message: user ? offlineMessage("page") : SIGN_UP_OFFLINE_MESSAGE, saved, help });
      return false;
    }
    setSave({ kind: "saving" });
    for (const s of pageSteps) {
      const err = await saveStep(s);
      if (err) {
        if (err.startsWith("This email already") || err === PHONE_TAKEN_MESSAGE) setSave({ kind: "idle" });
        else setSave({ kind: "error", message: err, saved, help });
        return false;
      }
    }
    dirty.current = false;
    if (user) {
      await refreshProfile();
      await queryClient.invalidateQueries({ queryKey: ["register", "extras", user.id] });
    }
    setSave({ kind: "saved" });
    return true;
  };

  const goTo = (target: StepId, d: 1 | -1) => {
    setErrors({});
    setEmailTaken(false);
    navigate(`/register/${target}${location.search}`, { state: { dir: d } });
  };

  const submit = async () => {
    if (save.kind === "saving" || finalRun || !step) return;
    const ctx = {
      today, packageCount: packageChoices.length, packageIds: packageChoices.map((p) => p.id),
      childPackageIds: childPackageChoices.map((p) => p.id), signedIn: !!user, waiverSigned: waiverAlreadySigned,
    };
    const errs: Errors = {};
    for (const s of pageSteps) Object.assign(errs, stepErrors(s, form, child, ctx));
    if (step === "who" && underAgeBlock(form.signupFor, form.dob)) return;
    setErrors(errs);
    if (Object.keys(errs).length > 0) {
      const first = Object.keys(errs)[0];
      // Focus the first field the step marks invalid (after the errors render). Never fail
      // silently: when no field on this screen shows the error, it is shown by the button.
      window.setTimeout(() => {
        const field = document.getElementById(first) ?? document.querySelector<HTMLElement>("main [aria-invalid=\"true\"], [aria-invalid=\"true\"]");
        if (field) { field.scrollIntoView({ block: "center" }); field.focus(); }
        else setSave({ kind: "error", message: errs[first] });
      }, 0);
      return;
    }
    // The email code: checked on its own, then the session starts and the page moves on by itself.
    if (step === "code" && !user) {
      void verifyCode();
      return;
    }
    // The waiver ends the sign-up: it runs as the belt (BeltLoader) - sign, then finish.
    if (pageSteps.includes("waiver")) {
      if (!waiverAlreadySigned && !waiverHash) {
        setSave({ kind: "error", message: "The waiver is still loading. Try again in a moment.", saved: EARLIER_PAGES_SAVED, help: registerHelp(!!user, GROUP_LABEL.waiver ?? null) });
        return;
      }
      void runFinal(0);
      return;
    }
    const creating = step === "account" && !user;
    if (creating) setCreatingAccount(true);
    const saved = await runSave();
    if (!saved) { setCreatingAccount(false); return; }
    // Who the sign-up is for may have just been answered: the next step follows that choice.
    let next = neighbourStep(pageSteps, (form.signupFor || signupFor) as SignupFor, 1);
    // A Google account (or one that started a session at once) has nothing to confirm.
    if (next === "code" && (user || signUpHadSession.current)) next = "contact";
    if (next) goTo(next, 1);
    setCreatingAccount(false);
  };

  /** The 6 digits from the email: a right code starts the session; the page then follows the resume rule. */
  const verifyCode = async () => {
    if (!codeFor) return;
    const help = registerHelp(false, GROUP_LABEL.code ?? null);
    setSave({ kind: "saving" });
    const { error } = await verifySignupCode(codeFor, form.code);
    if (error) {
      setSave({ kind: "error", message: error.message, saved: ANSWERS_KEPT, help });
      return;
    }
    dirty.current = false;
    writeSignupDraft({ codeSentTo: undefined });
    setSave({ kind: "saved" });
  };

  /** A new code for the same address; one a minute. */
  const resendCode = async () => {
    if (!codeFor || resendIn > 0 || resending) return;
    setResending(true);
    setResendNote(null);
    const { error } = await resendSignupCode(codeFor);
    setResending(false);
    if (error) { setResendNote(error.message); return; }
    setResendNote("A new code is on its way.");
    setResendIn(RESEND_COOLDOWN_SECONDS);
  };

  /** Back to the account page to fix the address: the old account was never confirmed, so nothing is lost. */
  const changeEmail = () => {
    writeSignupDraft({ codeSentTo: undefined });
    setCodeFor(null);
    setSave({ kind: "idle" });
    set({ code: "", password: "" });
    goTo("account", -1);
  };

  // Six digits typed or pasted: check them at once (once per value).
  useEffect(() => {
    if (step !== "code" || user || !codeFor) return;
    if (/^\d{6}$/.test(form.code) && form.code !== lastCodeTried.current && save.kind !== "saving") {
      lastCodeTried.current = form.code;
      void verifyCode();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form.code, step, user, codeFor]);

  const back = () => {
    if (!step) return;
    let prev = neighbourStep(pageSteps, signupFor, -1);
    // A signed-in person has no code screen to go back to.
    if (prev === "code" && user) prev = "account";
    if (prev) goTo(prev, -1);
    // The first question: back to where the sign-up was opened from (Sign In, or the start screen).
    else navigate(readSignupDraft().origin === "signin" ? "/login" : "/register", { state: { dir: -1 } });
  };

  // Google
  const startGoogle = () => {
    writeSignupDraft({ signupFor: form.signupFor || undefined, dateOfBirth: dobFromParts(form.dob) ?? undefined, gender: form.gender || undefined });
    try { window.sessionStorage.setItem(GOOGLE_FLAG, "1"); } catch { /* storage unavailable */ }
  };
  // After a failed Google sign-up the way to help stays under the button.
  const [googleFailedOnce, setGoogleFailedOnce] = useState(false);
  const googleFailed = () => {
    try { window.sessionStorage.removeItem(GOOGLE_FLAG); } catch { /* storage unavailable */ }
    setGoogleFailedOnce(true);
    toast({ title: "Google sign-up didn't work", description: "Please try again, or sign up with your email.", variant: "destructive" });
  };
  // The Supabase redirect: when no client ID is set, or the browser blocked the popup.
  const googleRedirect = async () => {
    startGoogle();
    const redirect = `${window.location.origin}/register/account`;
    const result = await signInWithGoogle(redirect, true);
    if (result.error) googleFailed();
  };
  const googleSlot = inApp ? (
    <InAppBrowserNote app={inApp} />
  ) : (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-3 text-[13px] text-portal-dim"><span className="h-px flex-1 bg-portal-line" />or<span className="h-px flex-1 bg-portal-line" /></div>
      {isGoogleIdentityConfigured() ? (
        <GoogleSignInButton
          onCredential={async (credential, nonce) => {
            startGoogle();
            const { error } = await signInWithGoogleIdToken(credential, nonce, true);
            if (error) googleFailed();
          }}
          onError={googleFailed}
          onBlocked={googleRedirect}
        />
      ) : (
        <button type="button" className={GOOGLE_BUTTON_CLS} onClick={googleRedirect}>
          <GoogleIcon /> Continue with Google
        </button>
      )}
      {googleFailedOnce && <AcademyHelpLine tone="portal" lead="Still stuck?" help={registerHelp(false, "Your account")} />}
    </div>
  );

  const shell = (content: React.ReactNode) => (
    <PortalMotionProvider>
      <RegisterLayoutProvider value={desktop}>
        <Helmet><title>Join Credence | Credence Jiu Jitsu</title><meta name="robots" content="noindex" /></Helmet>
        {content}
        <LegalDocViewer doc={doc} onClose={() => setDoc(null)} />
      </RegisterLayoutProvider>
    </PortalMotionProvider>
  );

  if (!authResolved || loading || (user && !ready)) {
    // Either the account was just created, or a returning person signed in and is being resumed.
    const returning = user && !creatingAccount ? firstNameOf(user.user_metadata?.full_name as string | undefined) : "";
    return shell(
      <div className="portal flex min-h-[100svh] items-center justify-center bg-background px-5">
        <div className="w-full max-w-sm">
          <BeltLoader
            belt={null}
            size="compact"
            total={1}
            done={0}
            label={creatingAccount ? "Creating your account" : returning ? "Picking up where you left off" : "Loading"}
            heading={returning ? <p className="m-0 text-xl font-semibold text-foreground">Welcome back, {returning}</p> : undefined}
          />
        </div>
      </div>,
    );
  }
  if (exempt) return <Navigate to={homePathFor({ isAdmin, isModerator, isCoach })} replace />;

  const registrationsClosed = siteOptions?.allowRegistrations === false && !user;

  // /register: the start screen for a guest, the first unanswered step for an account.
  if (!stepParam) {
    if (user) {
      if (resume === "done" && state.completed && !finish.packageRequest && finish.children.length === 0) return <Navigate to={homeTo} replace />;
      return <Navigate to={`/register/${resume}${location.search}`} replace />;
    }
    const toHome = () => navigate("/");
    const start = <RegisterStart closed={registrationsClosed} onStart={() => goTo("who", 1)} />;
    return shell(
      <RegisterShell desktop={desktop} onBack={toHome} backLabel="Back to Home" caption={START_CAPTION} logo>
        {start}
      </RegisterShell>,
    );
  }
  if (!step) return <Navigate to="/register" replace />;
  if (registrationsClosed) return <Navigate to="/register" replace />;
  // A guest who was sent a code waits on the code screen; a signed-in person has nothing to confirm.
  const guestAtCode = !user && step === "code" && !!codeFor;
  if (user && step === "code") return <Navigate to={`/register/${resume}${location.search}`} replace />;
  // A child is created when the class page is left, so the second child page is reachable while the
  // first page's answers (kept on this page) are valid - never by typing a later URL.
  const childIndex = CHILD_STEPS.indexOf(step);
  if (childIndex > 0) {
    const ctx = { today, packageCount: 0 };
    const earlierValid = CHILD_STEPS.slice(0, childIndex).every((s) => Object.keys(stepErrors(s, form, child, ctx)).length === 0);
    if (!canOpenStep("child-about", state) || !earlierValid) return <Navigate to={`/register/child-about${location.search}`} replace />;
  } else if (!guestAtCode && !canOpenStep(step, state)) {
    return <Navigate to={`/register/${resume}${location.search}`} replace />;
  }
  // A signed-in person never goes back to account creation; a guest never past it.
  if (!user && step !== "who" && step !== "account" && !guestAtCode) return <Navigate to="/register/who" replace />;

  const guardianOnly = isGuardianOnlyAccount({ signupFor, childCount: extras?.childCount ?? null });

  // Finished
  if (step === "done") {
    const info: FinishInfo = {
      firstName: firstNameOf(profile?.full_name || form.fullName),
      firstTime: profile?.first_time_bjj ?? form.firstTime,
      declaredBelt: profile?.declared_belt ?? null,
      program: profile?.program_interest ?? null,
      dateOfBirth: profile?.date_of_birth ?? null,
      guardianOnly,
      children: finish.children,
      packageRequest: finish.packageRequest,
      packageMessage: finish.message,
      userId: user!.id,
      beltAnswered: !!profile?.belt_answered_at,
      referral: profile?.referral_source ?? null,
    };
    const addChild = signupIncludesChild(signupFor)
      ? () => { setChildState(EMPTY_CHILD_FORM); goTo("child-about", 1); }
      : null;
    return shell(
      <RegisterShell desktop={desktop} onBack={null} caption={DONE_CAPTION} logo photoZoom={intro} columnKey="done"
        actions={<OpenMemberAppAction homeTo={homeTo} intro={intro} />}>
        <RegisterFinish info={info} homeTo={homeTo} onAddChild={addChild} intro={intro} />
      </RegisterShell>,
    );
  }

  // The final save
  if (finalRun) {
    const tasks = finalTasks.current;
    const current = tasks[Math.min(finalRun.done, tasks.length - 1)];
    // The belt is not asked at sign-up: white until the person has told us theirs.
    const loaderBelt = signupFor === "child" ? null : profile?.belt_answered_at ? (profile.declared_belt ?? "white") : "white";
    return shell(
      // With the logo, like the success screen that follows: the swap moves nothing.
      <RegisterShell desktop={desktop} onBack={null} caption={STEP_CAPTION[pageSteps[0]] ?? DONE_CAPTION} logo columnKey="final">
        <div className="portal flex min-h-[280px] items-center">
          <BeltLoader
            belt={loaderBelt}
            total={tasks.length}
            done={finalRun.done}
            label={current?.label ?? "Finishing"}
            failed={finalRun.failed ? {
              message: finalRun.failed,
              onRetry: () => void runFinal(finalRun.done),
              help: <AcademyHelpLine tone="portal" lead="Still stuck?" help={FINISH_HELP} className="text-center" />,
            } : null}
            tips={FIRST_CLASS_TIPS}
          />
        </div>
      </RegisterShell>,
    );
  }

  // A step page
  // An error shown after Continue goes away as soon as its field is fixed (and keeps its wording
  // up to date while it is not).
  const liveErrors: Errors = {};
  if (Object.keys(errors).length > 0) {
    const now: Errors = {};
    for (const s of pageSteps) {
      Object.assign(now, stepErrors(s, form, child, {
        today, packageCount: packageChoices.length, packageIds: packageChoices.map((p) => p.id),
        childPackageIds: childPackageChoices.map((p) => p.id), signedIn: !!user, waiverSigned: waiverAlreadySigned,
      }));
    }
    for (const key of Object.keys(errors)) if (now[key]) liveErrors[key] = now[key];
    // Server answers (email taken, password refused, phone taken) are not form rules: they stay until the next try.
    for (const key of ["email", "password"]) if (errors[key] && !now[key] && step === "account" && save.kind !== "saved") liveErrors[key] = errors[key];
    if (errors.phone && !now.phone && pageSteps.includes("contact") && save.kind !== "saved") liveErrors.phone = errors.phone;
  }

  const props: StepProps = {
    first: true,
    form, set, setStudio, child, setChild, setChildStudio,
    errors: liveErrors,
    signedIn: !!user,
    signedInEmail: user?.email ?? null,
    classes,
    packageChoices,
    childPackageChoices,
    autoAdvance: () => window.setTimeout(() => void submit(), 180),
    openDoc: setDoc,
    parentContact: { name: profile?.full_name || form.fullName, phone: profile?.phone || form.phone },
    googleSlot,
    emailTaken,
    onRegisterAsParent: () => { set({ signupFor: "child", dob: { day: "", month: "", year: "" } }); window.setTimeout(() => document.getElementById("dob")?.focus(), 0); },
    underAge: step === "who" && underAgeBlock(form.signupFor, form.dob),
    submit: () => void submit(),
    codeStep: { email: codeFor ?? "", resendIn, resending, resendNote, onResend: () => void resendCode(), onChangeEmail: changeEmail },
    waiverStep: {
      signerName: profile?.full_name || form.fullName,
      forNames: (extras?.unsigned ?? []).filter((m) => !m.self).map((m) => m.name).filter(Boolean),
      alreadySigned: waiverAlreadySigned,
      loading: !extras,
    },
  };

  // The email code is part of the account page: its progress segment stays "current" there.
  const segmentStep: StepId = step === "code" ? "account" : step;
  const segments: ProgressSegment[] = progressGroupsFor(signupFor).map((g) => ({
    key: g[0],
    label: GROUP_LABEL[g[0]] ?? STEP_LABEL[g[0]],
    state: g.includes(segmentStep) ? "current" : g.every((s) => stepDone(s, state)) && canOpenStep(g[0], state) ? "done" : "todo",
  }));

  const label = step === "account" && !user
    ? "Create Account"
    : step === "code"
      ? "Confirm Code"
      : step === "child-program"
        ? `Add ${firstNameOf(child.fullName) || "My Child"}`
        : step === "waiver"
          ? "Sign and Finish"
          : "Continue";
  const busyLabel = step === "account" && !user
    ? "Creating your account…"
    : step === "code"
      ? "Checking your code…"
      : step === "child-program"
        ? "Adding your child…"
        : "Saving…";

  // An unfinished registration can be left and picked up later, on any device.
  const signOutLater = user && !completed ? (
    <button type="button" onClick={async () => { navigate("/", { replace: true }); await signOut(); }}
      className="self-start text-xs text-muted-foreground hover:text-accent hover:underline">
      Sign Out and Finish Later
    </button>
  ) : null;

  const body = (
    <StepMotion stepKey={pageSteps.join("+")} dir={dir}>
      {/* A real form, so Enter in any field continues (the visible button sits outside it). */}
      <form noValidate className="contents" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        {pageSteps.map((s, i) => <StepBody key={s} step={s} p={{ ...props, first: i === 0 }} />)}
        <button type="submit" tabIndex={-1} aria-hidden className="sr-only">Continue</button>
      </form>
      {/* Reads the waiver text on screen and reports its fingerprint; only this page needs it. */}
      {step === "waiver" && !waiverAlreadySigned && <WaiverHashReporter onHash={setWaiverHash} />}
    </StepMotion>
  );

  return shell(
    <RegisterShell
      desktop={desktop}
      caption={STEP_CAPTION[pageSteps[0]] ?? STEP_CAPTION[screenSteps(pageSteps[0], signupFor, true)[0]] ?? START_CAPTION}
      progress={{ segments, onJump: (key) => goTo(key as StepId, -1) }}
      onBack={back}
      backLabel={step === "who" && !user && readSignupDraft().origin === "signin" ? "Back to Sign In" : "Back"}
      actions={(
        <ContinueButton busy={save.kind === "saving"} busyLabel={busyLabel} label={label} onClick={() => void submit()}
          disabled={props.underAge} />
      )}
      status={<SaveStatus state={save} onRetry={() => void submit()} />}
      footnote={signOutLater}
    >
      {body}
    </RegisterShell>,
  );
}

/** The SHA-256 of the waiver text this page shows (`useWaiverDocument`), reported up once computed. */
function WaiverHashReporter({ onHash }: { onHash: (hash: string | null) => void }) {
  const { textHash } = useWaiverDocument();
  useEffect(() => { onHash(textHash); }, [textHash, onHash]);
  return null;
}
