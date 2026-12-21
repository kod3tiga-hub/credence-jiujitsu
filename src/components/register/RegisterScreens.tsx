import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { Check, ChevronDown, Info, Lock } from "lucide-react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { cn } from "@/lib/utils";
import { formatIDR, todayJakartaYmd } from "@/lib/format";
import { whatsappLink } from "@/lib/whatsapp";
import { androidChromeIntent, IN_APP_BROWSER_NAME, isAndroid, type InAppBrowser } from "@/lib/inAppBrowser";
import { getMemberStage } from "@/lib/agePolicy";
import { classFitsAudience } from "@/lib/packageAudience";
import {
  PROGRAM_DROP_IN,
  PROGRAM_PRIVATE,
  REFERRAL_CHANNELS,
  REFERRAL_DETAIL_MAX,
  referralChannelOption,
  referralValue,
} from "@/lib/memberProfileFields";
import { progressGroupsFor, STAGE_TWO_FORM_PATH } from "@/lib/registrationFlow";
import { isOffline } from "@/lib/offline";
import { INSTALL_LINE } from "@/lib/installApp";
import { useInstallHow } from "@/hooks/useInstallOffer";
import { saveOwnAnswers } from "@/services/registration/registrationService";
import { ChoiceGroup, Field, TextInput } from "@/components/register/RegisterUI";
import { useAdminWhatsApp } from "@/hooks/useMembership";
import { useClasses } from "@/hooks/useContent";
import { getClassPath } from "@/lib/classPath";
import { useTimetable } from "@/hooks/usePortalWeekSessions";
import { fetchMyPackageRequests } from "@/services/memberships/packageRequestService";
import { DrawnCheck } from "@/components/portal/PortalMotion";
import { PortalAvatar } from "@/components/portal/PortalUI";
import { FIRST_CLASS_TIPS } from "@/components/register/firstClassTips";
import { beltLook } from "@/components/portal/portalTheme";
import { useSignupWelcome } from "@/hooks/useSignupWelcome";
import { hasSignupWelcome, signupWelcomeNote } from "@/lib/signupWelcome";
import { haptic } from "@/lib/portalMotion";
import { TrialWhatsAppLine } from "@/components/shared/TrialWhatsAppLine";
import { AUTH_PRIMARY_BUTTON_CLS, AUTH_SECONDARY_BUTTON_CLS } from "@/components/shared/AuthShell";

// Start

/** How the sign-up works, in three lines (the start screen). */
const HOW_IT_WORKS: [string, string][] = [
  // The page count of a "Me" sign-up, so the number never drifts from the progress indicator.
  ["Tell us about you", `${progressGroupsFor("self").length} short steps and a code we email you`],
  ["Choose your program", "The academy sends your invoice"],
  ["Sign your waiver", "Then book your first class once your membership is active"],
];

/**
 * The start screen: Sign In's layout (its logo, centred title and subtitle) over a numbered
 * "how it works" list, then Sign In's button and link styles. The shell draws the logo, the
 * back link and the photo.
 */
export function RegisterStart({ onStart, closed }: { onStart: () => void; closed: boolean }) {
  return (
    <>
      <div className="text-center space-y-2">
        <h1 className="text-3xl font-bold text-foreground">Train With Us</h1>
        <p className="text-sm text-muted-foreground">Create your member account. About 2 minutes.</p>
      </div>

      <ol className="m-0 list-none border-b border-border/50 p-0">
        {HOW_IT_WORKS.map(([label, line], i) => (
          <li key={label} className="flex items-baseline gap-4 border-t border-border/50 py-3">
            <span className="w-5 flex-none text-xs font-semibold tabular-nums text-muted-foreground">{String(i + 1).padStart(2, "0")}</span>
            <span className="flex min-w-0 flex-col">
              <span className="text-sm font-semibold text-foreground">{label}</span>
              <span className="text-xs text-muted-foreground">{line}</span>
            </span>
          </li>
        ))}
      </ol>

      <p className="flex items-center gap-2 text-xs text-muted-foreground">
        <Info aria-hidden className="h-3.5 w-3.5 flex-none" />
        Have ready: your mobile number and your email inbox.
      </p>

      {closed ? (
        <div role="status" className="space-y-1 rounded-xl border border-border/60 bg-secondary/40 p-4 text-center">
          <p className="text-sm font-semibold text-foreground">New registrations are closed at the moment.</p>
          <p className="text-sm text-muted-foreground">Please contact the academy if you'd like to train with us.</p>
        </div>
      ) : (
        <button type="button" onClick={onStart} className={AUTH_PRIMARY_BUTTON_CLS}>Get Started</button>
      )}

      {/* Exactly Sign In's "New here? Create Account" line. */}
      <p className="text-center text-sm text-muted-foreground">
        Already a member?{' '}
        <Link to="/login" className="text-accent hover:underline font-medium">Sign In</Link>
      </p>
      <TrialWhatsAppLine tone="auth" />
    </>
  );
}

// In-app browsers

/** Instead of Continue with Google inside Instagram / Facebook / WhatsApp's own browser. */
export function InAppBrowserNote({ app }: { app: InAppBrowser }) {
  const [copied, setCopied] = useState(false);
  const url = typeof window !== "undefined" ? window.location.href : "";
  const ua = typeof navigator !== "undefined" ? navigator.userAgent : "";
  const intent = isAndroid(ua) ? androidChromeIntent(url) : null;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };
  return (
    <div className="flex flex-col gap-2 rounded-xl border border-portal-edge bg-portal-card p-4 text-[14px] leading-[1.5] text-portal-soft">
      <p className="m-0 font-semibold text-white">Sign Up With Your Email</p>
      <p className="m-0">
        Google sign-in doesn't work inside {IN_APP_BROWSER_NAME[app]}'s browser. To use Google instead, open this page in your phone's own browser
        {intent ? "." : `: tap the ••• menu, then "Open in browser".`}
      </p>
      <div className="flex flex-wrap gap-x-5">
        {intent && <a href={intent} className="min-h-11 content-center font-bold text-portal-sage underline underline-offset-4">Open in Your Browser</a>}
        <button type="button" onClick={copy} className="min-h-11 font-semibold text-white underline underline-offset-4">
          {copied ? "Link Copied" : "Copy Link"}
        </button>
      </div>
    </div>
  );
}


// Finish

export interface FinishChild {
  name: string;
  /** The belt declared for the child ("white" for a first-timer). */
  belt: string;
  firstTime: boolean;
  /** The child's member id - "Choose a package" opens the plan list with them preselected. */
  memberId?: string;
  /** The package chosen on the child's page, as the last page sent it; unset = none chosen. */
  packageRequest?: "filed" | "refused" | null;
  /** Why it was not sent (the database's own sentence), for "refused". */
  packageMessage?: string | null;
}

export interface FinishInfo {
  firstName: string;
  firstTime: boolean | null;
  declaredBelt: string | null;
  program: string | null;
  /** The person's date of birth (suggested classes follow their age). */
  dateOfBirth: string | null;
  guardianOnly: boolean;
  /** The children added in this tab (empty after a refresh - the screen then rests without them). */
  children: FinishChild[];
  packageRequest: "filed" | "refused" | "none" | null;
  packageMessage: string | null;
  userId: string;
  /** The person told us their belt (`users.belt_answered_at`); until then a belt is unknown, not "first time". */
  beltAnswered: boolean;
  /** How they heard about us, when already answered (the question is then not asked again). */
  referral: string | null;
}

function useSuggestedSessions(program: string | null, dateOfBirth: string | null) {
  const today = todayJakartaYmd();
  const { byDate, isPending } = useTimetable(today, 7);
  const sessions = useMemo(() => {
    if (!program || program === PROGRAM_PRIVATE) return [];
    const stage = getMemberStage(dateOfBirth);
    const now = new Date();
    const nowMin = now.getHours() * 60 + now.getMinutes();
    const out = [];
    for (const [date, list] of [...byDate.entries()].sort(([a], [b]) => a.localeCompare(b))) {
      for (const s of list) {
        if (s.cancelled || s.isOpen || !s.classId) continue;
        if (date === today && Number(s.start.slice(0, 2)) * 60 + Number(s.start.slice(3, 5)) <= nowMin) continue;
        const fits = program === PROGRAM_DROP_IN ? classFitsAudience({ category: s.category }, stage) : s.classId === program;
        if (fits) out.push(s);
        if (out.length === 3) return out;
      }
    }
    return out;
  }, [byDate, program, dateOfBirth, today]);
  return { sessions, loading: isPending };
}

const dayLabel = (ymd: string) =>
  new Date(`${ymd}T00:00:00`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });

/**
 * Times are when each part starts. Transform and opacity only (`.reg-rise`, `.reg-belt-in` in
 * index.css); reduced motion = a 100 ms fade with no delays.
 */
const FINISH_TIMELINE = {
  belt: 150,
  haptic: 450,
  title: 600,
  word: 40,
  card: 1000,
  check: 1150,
  classes: 1300,
  classGap: 60,
  coach: 1600,
  tips: 1900,
  actions: 2000,
} as const;

const reducedMotion = () =>
  typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** `--d` for an element that may mount late (the class cards): the rest of its delay, never negative. */
function delayStyle(at: number, startedAt: number): CSSProperties {
  return { ["--d" as string]: `${Math.max(0, at - (Date.now() - startedAt))}ms` };
}

/**
 * Whether the sequence is still playing. Latched on mount (it plays once); a tap or a key -
 * anywhere - ends it, and so does the end of the timeline. Used by every part of the screen,
 * so a skip shows the whole resting state at once.
 */
function useIntroPlaying(intro: boolean): boolean {
  const [playing, setPlaying] = useState(intro);
  useEffect(() => {
    if (!playing) return;
    const stop = () => setPlaying(false);
    window.addEventListener("pointerdown", stop);
    window.addEventListener("keydown", stop);
    const t = window.setTimeout(stop, FINISH_TIMELINE.actions + 600);
    return () => {
      window.removeEventListener("pointerdown", stop);
      window.removeEventListener("keydown", stop);
      window.clearTimeout(t);
    };
  }, [playing]);
  return playing;
}

/** The belt as the hero: plain, with a gentle settle. A first-timer's is muted with a lock. */
function HeroBelt({ belt, locked, width = 232, label, delay }: { belt: string; locked: boolean; width?: number; label: string; delay: number }) {
  const l = beltLook(belt);
  const h = Math.round(width * 0.11);
  const tabW = Math.round(width * 0.17);
  return (
    <span role="img" aria-label={label} className="reg-belt-in relative inline-flex" style={{ ["--d" as string]: `${delay}ms` }}>
      <svg width={width} height={h} viewBox={`0 0 ${width} ${h}`} aria-hidden className={cn("max-w-full", locked && "opacity-45")}>
        <rect x={0.5} y={0.5} width={width - 1} height={h - 1} rx={4} fill={l.fill} stroke={l.edge} />
        {l.stripe && <rect x={0.5} y={h / 3} width={width - 1} height={h / 3} fill={l.stripe} />}
        <rect x={width - tabW - Math.round(width * 0.08)} y={0.5} width={tabW} height={h - 1} fill={l.tab} />
      </svg>
      {locked && (
        <span aria-hidden className="absolute -right-3 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full border border-portal-edge bg-portal-card text-portal-soft">
          <Lock className="h-3.5 w-3.5" />
        </span>
      )}
    </span>
  );
}

/** The words of the title rise one after another. */
function StaggeredTitle({ text, at }: { text: string; at: number }) {
  const words = text.split(" ");
  return (
    <h1 tabIndex={-1} className="m-0 text-3xl font-bold leading-[1.15] text-foreground text-balance" aria-label={text}>
      {words.map((w, i) => (
        <span key={i} aria-hidden className="reg-rise inline-block" style={{ ["--d" as string]: `${at + i * FINISH_TIMELINE.word}ms` }}>
          {w}{i < words.length - 1 ? " " : ""}
        </span>
      ))}
    </h1>
  );
}

/** A message as a sentence: ends with a full stop (the database's sentences already do). */
const sentence = (text: string) => (/[.!?]$/.test(text.trim()) ? text.trim() : `${text.trim()}.`);

const joinNames = (names: string[]) =>
  names.length <= 1 ? names[0] ?? "" : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;

// The asks on the success screen

/**
 * How did you hear about us - one tap, optional. A channel saves at once; "Other" asks for a few
 * words first. Skipped, it joins the Finish Your Profile checklist. Written to the account's own
 * `users.referral_source`.
 */
function ReferralAsk({ userId }: { userId: string }) {
  const [channel, setChannel] = useState("");
  const [detail, setDetail] = useState("");
  const [state, setState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const option = referralChannelOption(channel);

  const save = async (nextChannel: string, nextDetail: string) => {
    if (isOffline()) { setState("error"); return; }
    setState("saving");
    const r = await saveOwnAnswers(userId, { referral_source: referralValue(nextChannel, nextDetail) });
    setState(r.success ? "saved" : "error");
  };

  if (state === "saved") {
    return (
      <p role="status" className="m-0 flex items-center gap-2 rounded-xl border border-border/60 bg-portal-card p-4 text-sm text-foreground/80">
        <Check aria-hidden className="h-4 w-4 flex-none text-portal-sage" /> Thanks. That helps us reach people like you.
      </p>
    );
  }
  return (
    <section aria-labelledby="referral-ask-title" className="flex flex-col gap-3 rounded-xl border border-border/60 bg-portal-card p-4">
      <div className="flex flex-col gap-0.5">
        <h2 id="referral-ask-title" className="m-0 text-base font-semibold text-foreground">How did you hear about us?</h2>
        <span className="text-xs text-muted-foreground">Optional — one tap.</span>
      </div>
      <ChoiceGroup
        id="finish-referral"
        labelledBy="referral-ask-title"
        variant="chip"
        value={channel}
        options={REFERRAL_CHANNELS.map((c) => ({ value: c.value, label: c.label }))}
        onChange={(v) => {
          setChannel(v);
          setDetail("");
          // Every channel but "Other" needs nothing more: one tap saves it.
          if (!referralChannelOption(v)?.detailRequired) void save(v, "");
        }}
      />
      {option?.detailRequired && (
        <div className="flex flex-col gap-3">
          <Field id="finish-referral-detail" label={option.detailLabel}>
            <TextInput id="finish-referral-detail" value={detail} onChange={setDetail} maxLength={REFERRAL_DETAIL_MAX}
              placeholder={option.detailPlaceholder} onEnter={() => { if (detail.trim()) void save(channel, detail); }} />
          </Field>
          <button type="button" disabled={!detail.trim() || state === "saving"} onClick={() => void save(channel, detail)}
            className={cn(AUTH_SECONDARY_BUTTON_CLS, "w-full disabled:opacity-60")}>
            {state === "saving" ? "Saving…" : "Save"}
          </button>
        </div>
      )}
      {state === "error" && (
        <p role="alert" className="m-0 text-[14px] leading-[1.5] text-portal-red">
          We couldn't save that. You can add it later from your profile.
        </p>
      )}
    </section>
  );
}

/** The install offer, with the reason: reminders reach an installed app. Phones only. */
function InstallAsk() {
  const { show, how, sheet } = useInstallHow();
  if (!show) return null;
  return (
    <>
      <div className="flex items-center justify-between gap-4 rounded-xl border border-border/60 bg-portal-card p-4">
        <div className="flex min-w-0 flex-col gap-0.5">
          <span className="text-sm font-semibold text-foreground">{INSTALL_LINE}</span>
          <span className="text-xs leading-[1.45] text-muted-foreground">Get class reminders on your phone.</span>
        </div>
        <button type="button" onClick={how}
          className="min-h-11 flex-none rounded-xl border border-border px-4 text-sm font-semibold text-foreground transition-colors hover:bg-portal-hover">
          Install App
        </button>
      </div>
      {sheet}
    </>
  );
}

/** Stage 2 is still to do before the first check-in: the card that takes the person there. */
function NextStepCard({ guardianOnly, childName }: { guardianOnly: boolean; childName: string | null }) {
  const whose = guardianOnly ? `${childName ?? "your child"}'s` : "your";
  return (
    <section aria-labelledby="next-step-title" className="flex flex-col gap-2 rounded-xl border border-border/60 bg-portal-card p-4">
      <h2 id="next-step-title" className="m-0 text-base font-semibold text-foreground">Before Your First Class</h2>
      <p className="m-0 text-sm leading-[1.55] text-foreground/80">
        Add {whose} emergency contact and medical info so coaches can keep {guardianOnly ? "them" : "you"} safe on the mat. Check-in opens once they are in. It takes a minute.
      </p>
      <Link to={STAGE_TWO_FORM_PATH} className="min-h-11 content-center self-start text-sm font-semibold text-accent hover:underline">
        Add It Now
      </Link>
    </section>
  );
}

export function RegisterFinish({ info, homeTo, onAddChild, intro }: {
  info: FinishInfo;
  homeTo: string;
  onAddChild: (() => void) | null;
  /** Play the sequence (reached from the final save in this tab, not yet played); else rest. */
  intro: boolean;
}) {
  const { data: number } = useAdminWhatsApp();
  const { data: welcome } = useSignupWelcome();
  const requests = useQuery({
    queryKey: ["register", "my-package-requests", info.userId],
    queryFn: () => fetchMyPackageRequests(info.userId),
    staleTime: 0,
  });
  const pending = (requests.data ?? []).find((r) => r.status === "pending" && !r.beneficiaryMemberId) ?? null;
  const program = info.guardianOnly ? null : info.program;
  const { sessions: suggestions, loading: suggestionsLoading } = useSuggestedSessions(program, info.dateOfBirth);
  const expectsSuggestions = !!program && program !== PROGRAM_PRIVATE;
  const message = `Hi Credence! I just registered${info.firstName ? ` (${info.firstName})` : ""}${pending?.planName ? ` and asked for the ${pending.planName} package` : ""}.`;
  const wa = whatsappLink(number, message);
  // Only a belt the person gave counts: a new account's declared belt is "white" until it is asked.
  const experienced = info.beltAnswered && info.firstTime === false && !!info.declaredBelt;
  const firstTimer = info.beltAnswered && info.firstTime === true;
  const { data: classes = [] } = useClasses();
  const slugOf = new Map(classes.map((c) => [c.id, c.slug || c.id]));
  const programName = program === PROGRAM_DROP_IN ? "Drop-in" : program === PROGRAM_PRIVATE ? "Private class" : classes.find((c) => c.id === program)?.name ?? null;
  const [tipsOpen, setTipsOpen] = useState(false);

  const animating = useIntroPlaying(intro);
  const startedAt = useRef(Date.now());
  // Reduced motion: everything is in place at once (a 100 ms fade), the check included.
  const [checkReady, setCheckReady] = useState(() => !animating || reducedMotion());
  useEffect(() => {
    if (!animating || reducedMotion()) { setCheckReady(true); return; }
    const timers = [
      window.setTimeout(() => setCheckReady(true), FINISH_TIMELINE.check),
      window.setTimeout(() => { if (!reducedMotion()) haptic(12); }, FINISH_TIMELINE.haptic),
    ];
    return () => timers.forEach((t) => window.clearTimeout(t));
  }, [animating]);
  const at = (ms: number): CSSProperties => ({ ["--d" as string]: `${ms}ms` });

  const childNames = info.children.map((c) => c.name);
  // The children whose package the last page sent (or tried to): one line each under the card.
  const childLines = info.children.filter((c) => !!c.memberId && !!c.packageRequest);
  const title = info.guardianOnly
    ? childNames.length > 0 ? `${joinNames(childNames)} ${childNames.length > 1 ? "Are" : "Is"} Registered` : `You're All Set, ${info.firstName}`
    : `Welcome to the Mat, ${info.firstName}`;
  const subtitle = info.guardianOnly
    ? `Thanks, ${info.firstName}. We'll see ${childNames.length > 0 ? (childNames.length > 1 ? "them" : childNames[0]) : "your child"} on the mat.`
    : firstTimer
      ? "Your white belt is waiting. You'll get it after your first class."
      : "Your coaches will confirm your belt on the mat.";
  const subtitleAt = FINISH_TIMELINE.title + title.split(" ").length * FINISH_TIMELINE.word + 80;

  // Can I enter the app? Yes - and what is still to come.
  const enterLine = info.guardianOnly
    ? `Booking for ${joinNames(childNames) || "your child"} opens once the academy has verified you and their membership is active.`
    : childNames.length > 0
      ? `Booking opens once your membership is active, and for ${joinNames(childNames)} once the academy has verified you as their guardian.`
      : "Booking opens once your membership is active.";

  return (
    // `.portal`: the drawn check uses the portal's motion tokens.
    <div className={cn("portal flex flex-col gap-7", !animating && "reg-intro-done")}>
      <div className="flex flex-col items-center gap-4 text-center">
        <div className="flex min-h-[26px] flex-col items-center gap-3">
          {info.guardianOnly
            ? info.children.map((c, i) => (
              <HeroBelt key={`${c.name}-${i}`} belt={c.belt} locked={c.firstTime} width={176}
                label={c.firstTime ? `${c.name}: white belt, not earned yet` : `${c.name}: ${c.belt} belt`}
                delay={FINISH_TIMELINE.belt + i * 80} />
            ))
            : experienced
              ? <HeroBelt belt={info.declaredBelt!} locked={false} label={`${info.declaredBelt} belt`} delay={FINISH_TIMELINE.belt} />
              : firstTimer
                ? <HeroBelt belt="white" locked label="White belt, not earned yet" delay={FINISH_TIMELINE.belt} />
                : <HeroBelt belt="white" locked={false} label="White belt" delay={FINISH_TIMELINE.belt} />}
        </div>
        <StaggeredTitle text={title} at={FINISH_TIMELINE.title} />
        <p className="reg-rise m-0 text-sm leading-[1.5] text-muted-foreground" style={at(subtitleAt)}>{subtitle}</p>
      </div>

      <div className="reg-rise flex flex-col gap-3 rounded-xl border border-border/60 bg-portal-card p-4 text-sm leading-[1.55] text-foreground/80" style={at(FINISH_TIMELINE.card)}>
        {programName && (
          <div className="flex flex-col gap-0.5">
            <span className="text-[11px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">Your class</span>
            <span className="text-base font-semibold text-foreground">{programName}</span>
          </div>
        )}
        {info.packageRequest === "refused" ? (
          <p className="m-0">We couldn't send your package request{info.packageMessage ? ` (${info.packageMessage})` : ""}. You can ask for a package from Membership in the app.</p>
        ) : info.program === PROGRAM_PRIVATE && !info.guardianOnly ? (
          <p className="m-0">The academy will contact you on WhatsApp to arrange your private class.</p>
        ) : pending?.planName ? (
          <p className="m-0 flex gap-2.5">
            <span className="mt-0.5 flex h-4 w-4 flex-none text-portal-sage">{checkReady && <DrawnCheck size={16} play={animating} />}</span>
            <span>
              Request sent for <span className="font-semibold text-foreground">{pending.planName}{pending.planPrice != null ? ` (${formatIDR(pending.planPrice)})` : ""}</span>.
              The academy will send your invoice, and we'll notify you.
            </span>
          </p>
        ) : info.guardianOnly ? (childLines.length > 0 ? null : (
          <p className="m-0">
            {info.children[0]?.memberId ? (
              <Link to={`/user/membership/plans?for=${info.children[0].memberId}`} className="font-semibold text-accent hover:underline">
                Choose a package for {info.children[0].name}
              </Link>
            ) : "Choose a package for your child"}{" "}
            from Membership in the app. The academy verifies you as guardian, then sends your invoice.
          </p>
        )) : (
          <p className="m-0">Choose a package from Membership in the app and the academy will send your invoice.</p>
        )}
        {childLines.map((c) => {
          const sent = c.packageRequest === "filed"
            ? (requests.data ?? []).find((r) => r.status === "pending" && r.beneficiaryMemberId === c.memberId) ?? null
            : null;
          return c.packageRequest === "refused" ? (
            <p key={c.memberId} className="m-0">
              We couldn't send {c.name}'s package request{c.packageMessage ? `: ${sentence(c.packageMessage)}` : "."}{" "}
              <Link to={`/user/membership/plans?for=${c.memberId}`} className="font-semibold text-accent hover:underline">
                Choose a package for {c.name}
              </Link>{" "}
              from Membership in the app.
            </p>
          ) : (
            <p key={c.memberId} className="m-0 flex gap-2.5">
              <span className="mt-0.5 flex h-4 w-4 flex-none text-portal-sage">{checkReady && <DrawnCheck size={16} play={animating} />}</span>
              <span>
                {sent?.planName ? (
                  <>Request sent for <span className="font-semibold text-foreground">{sent.planName}{sent.planPrice != null ? ` (${formatIDR(sent.planPrice)})` : ""}</span> for {c.name}.</>
                ) : `${c.name}'s package request is sent.`}{" "}
                The academy verifies you as guardian, then sends your invoice.
              </span>
            </p>
          );
        })}
      </div>

      <div className="reg-rise flex flex-col gap-3" style={at(FINISH_TIMELINE.classes - 100)}>
        {!info.referral && <ReferralAsk userId={info.userId} />}
        <InstallAsk />
        <NextStepCard guardianOnly={info.guardianOnly} childName={childNames[0] ?? null} />
      </div>

      {expectsSuggestions && (suggestionsLoading || suggestions.length > 0) && (
        <section className="flex flex-col gap-3" aria-labelledby="suggested-title" aria-busy={suggestionsLoading}>
          <h2 id="suggested-title" className="reg-rise m-0 text-xl font-bold text-foreground" style={at(FINISH_TIMELINE.classes)}>Classes for You This Week</h2>
          <ul className="m-0 grid list-none gap-3 p-0">
            {suggestionsLoading
              ? [0, 1, 2].map((i) => (
                <li key={i} aria-hidden className="reg-rise relative h-[66px] overflow-hidden rounded-xl border border-border/60 bg-portal-card"
                  style={at(FINISH_TIMELINE.classes + i * FINISH_TIMELINE.classGap)}>
                  <span className="absolute bottom-0 top-0 w-[40%] animate-portal-shimmer bg-[linear-gradient(100deg,transparent,rgba(185,211,192,.10),transparent)]" />
                </li>
              ))
              : suggestions.map((s, i) => (
                <li key={s.key} className="reg-rise" style={delayStyle(FINISH_TIMELINE.classes + i * FINISH_TIMELINE.classGap, startedAt.current)}>
                  <Link to={getClassPath(slugOf.get(s.classId ?? "") ?? s.classId ?? "")}
                    className="flex min-h-[66px] items-center gap-4 rounded-xl border border-border/60 bg-portal-card px-4 py-3 transition-colors hover:border-border hover:bg-portal-hover">
                    <span className="flex w-20 flex-none flex-col">
                      <span className="text-xs text-muted-foreground">{dayLabel(s.date)}</span>
                      <span className="text-lg font-semibold tabular-nums">{s.start.slice(0, 5)}</span>
                    </span>
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="text-base font-semibold text-foreground">{s.name}</span>
                      {s.coach && <span className="text-sm text-muted-foreground">{s.coach}</span>}
                    </span>
                    <span className="flex-none text-xs text-accent">About this class</span>
                  </Link>
                </li>
              ))}
          </ul>
        </section>
      )}

      {hasSignupWelcome(welcome) && (
        <figure className="reg-rise m-0 flex items-start gap-4 rounded-xl border border-border/60 bg-portal-card p-4" style={at(FINISH_TIMELINE.coach)}>
          <PortalAvatar photo={welcome.photoUrl || null} name={welcome.name} size={56} />
          <div className="flex min-w-0 flex-col gap-1">
            <blockquote className="m-0 text-sm leading-[1.55] text-foreground/80">{signupWelcomeNote(welcome.note)}</blockquote>
            <figcaption className="text-sm">
              <span className="font-semibold text-foreground">{welcome.name}</span>
              {welcome.title && <span className="text-muted-foreground"> · {welcome.title}</span>}
            </figcaption>
          </div>
        </figure>
      )}

      <div className="reg-rise rounded-xl border border-border/60 bg-portal-card" style={at(FINISH_TIMELINE.tips)}>
        <button type="button" aria-expanded={tipsOpen} aria-controls="first-class-tips" onClick={() => setTipsOpen((o) => !o)}
          className="flex min-h-[52px] w-full items-center justify-between gap-3 px-4 text-left text-sm font-semibold text-foreground">
          Before Your First Class
          <ChevronDown className={cn("h-4 w-4 flex-none text-muted-foreground transition-transform duration-220", tipsOpen && "rotate-180")} />
        </button>
        {tipsOpen && (
          <ul id="first-class-tips" className="m-0 flex list-none flex-col gap-2.5 px-4 pb-4 pt-0">
            {FIRST_CLASS_TIPS.map((t) => (
              <li key={t} className="flex gap-2.5 text-sm leading-[1.5] text-foreground/80">
                <Check aria-hidden className="mt-0.5 h-4 w-4 flex-none text-portal-sage" />{t}
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="reg-rise flex flex-col gap-3" style={at(FINISH_TIMELINE.actions)}>
        <p className="m-0 text-center text-sm leading-[1.5] text-muted-foreground">{enterLine}</p>
        {onAddChild && (
          <button type="button" onClick={onAddChild} className={cn(AUTH_SECONDARY_BUTTON_CLS, "w-full")}>Add Another Child</button>
        )}
        {wa && (
          <a href={wa} target="_blank" rel="noopener noreferrer" className={cn(AUTH_SECONDARY_BUTTON_CLS, "w-full")}>Message the Academy</a>
        )}
      </div>
    </div>
  );
}

/**
 * The way in, as the shell's primary action (under the content from 1024 px, pinned on a
 * phone). "Home" could read as the homepage, so it names the member app and says what it is.
 */
export function OpenMemberAppAction({ homeTo, intro }: { homeTo: string; intro: boolean }) {
  const animating = useIntroPlaying(intro);
  return (
    <div className={cn("flex flex-col gap-1.5", animating && "reg-rise")} style={{ ["--d" as string]: `${FINISH_TIMELINE.actions}ms` }}>
      <Link to={homeTo} className={AUTH_PRIMARY_BUTTON_CLS}>Open My Member App</Link>
      <span className="text-center text-xs leading-[1.45] text-muted-foreground">Your bookings, membership and progress, here on the website.</span>
    </div>
  );
}
