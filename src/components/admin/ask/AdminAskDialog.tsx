import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { ChevronRight, Play, Search } from "lucide-react";
import { useAuthContext } from "@/contexts/AuthContext";
import { useShowHelpTools } from "@/hooks/useShowHelpTools";
import { canAccessAdminPath } from "@/lib/adminAccess";
import { cn } from "@/lib/utils";
import { FORM_INPUT_CLS, FORM_LABEL_CLS } from "@/lib/formStyles";
import { formatIDR, todayJakartaYmd } from "@/lib/format";
import { Input } from "@/components/ui/input";
import { STAT_VALUE_CLS, statValueToneClass } from "@/components/admin/StatBar";
import { isSameTabClick } from "@/components/admin/RecordLink";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ADMIN_HELP_PAGES, helpForPath } from "@/components/admin/help/adminHelpRegistry";
import { helpPartUrl, helpWalkthroughUrl } from "@/components/admin/help/helpRequest";
import { askExamples, askGuideIndex, matchGuides, nearestGuides, type AskGuide } from "@/components/admin/ask/askGuides";
import { logUnansweredQuestion } from "@/components/admin/ask/askLog";
import { askReplyFor, waitingOnAcademy, type AskReply, type HeldReading, type QuickAnswer } from "@/components/admin/ask/quickAnswers";
import { formatMeasure } from "@/components/admin/measures/measures";
import type { AskCarry, AskFollowUp } from "@/components/admin/ask/askReading";
import type { AskMember, AskMemberChoice, AskMemberReply } from "@/components/admin/ask/askMembers";
import { askMemberDirectoryKey, askStaffAndCoachesKey, fetchAskMemberDirectory, fetchAskStaffAndCoaches } from "@/components/admin/ask/askMemberDirectory";
import { WHY_KIND_WORDS, whyCheckResult, type AskWhyReply, type WhyCarry, type WhyCheckTarget, type WhyRuleLine } from "@/components/admin/ask/askWhyCheck";
import { askScheduleKey, fetchAskSchedule, runWhyCheck, whyCheckKey } from "@/components/admin/ask/askWhyCheckData";
import { geminiMayRead, readWithGemini, type AskGeminiSession } from "@/components/admin/ask/askGemini";
import { createAskMasker } from "@/components/admin/ask/askMasking";
import type { AskReportReply } from "@/components/admin/ask/askReportDownload";
import { memberDayLines, type AskMemberDayReply, type MemberDayTarget } from "@/components/admin/ask/askMemberDay";
import { fetchMemberDay, memberDayKey } from "@/components/admin/ask/askMemberDayData";
import { loadReportTabDocument } from "@/components/admin/reports/reportTabDocument";
import { downloadReport, reportFileName, type ReportFileFormat } from "@/lib/reportExport";
import { REPORT_FILE_SLUG } from "@/lib/reportTabs";
import { showFailureToast } from "@/components/shared/failureToast";

/** Enough to scan; a longer list means the question needs another word. */
const LIMIT = 25;
/** The open page's Guides in an empty box: a start, the Help panel holds the rest. */
const ON_PAGE_LIMIT = 6;

/** A failed directory load: nobody to name. */
const NO_MEMBERS: AskMember[] = [];
/** A failed timetable load: no session to pick. */
const NO_SCHEDULE = { slots: [], overrides: [] };

/** The outlined accent button that opens a page: Open <page>, Show me how. */
const OPEN_BTN_CLS =
  "flex items-center gap-1.5 rounded-xl border border-accent/60 px-3 py-1.5 text-xs font-semibold text-accent transition-colors hover:bg-accent/10";

/** A choice to tap: a Try asking example, an answer to Ask's question back, a follow-up period. */
const CHIP_CLS =
  "rounded-full border border-border px-3 py-1.5 text-sm text-foreground transition-colors hover:border-accent/50";

/** One message kept in **Asked so far**: what the admin asked, and what it was read with. */
interface AskTurn {
  id: number;
  /** What the history shows: the typed question, or a follow-up button's label. */
  asked: string;
  /** What is read: the typed question, or the button's dates. */
  text: string;
  choices: Record<string, string>;
  /** The question before it, for a slot-only follow-up. */
  carry: AskCarry | null;
  /** The Why check before it, for a follow-up with only a new day or time. */
  whyCarry: WhyCarry | null;
  /** The plain question Gemini read the typed one as, shown under it. */
  readAs?: string;
}

/**
 * The **Ask** box. The admin types in Indonesian or English (askSynonyms.ts) and gets the matching
 * Guides of every page they may open, plus a **Quick answer** for a number question, counted by the
 * page's own rule (quickAnswers.ts), the way to one member's card for a name plus a card word
 * (askMembers.ts), or a **Why check** that runs the database's booking rules (askWhyCheck.ts).
 * Anything ambiguous (a period, which member) is asked back with buttons, never guessed, and every
 * reply is written in advance. Nothing about a person is answered in the box, and the member
 * directory is loaded only for a viewer who may open Members.
 *
 * Follow-ups ("kalau minggu depan?") reuse the last question (`AskReply.carry`); the history lives in
 * this component's state only, never stored. On Enter an admin's question goes to Gemini first,
 * masked (askMasking.ts); Gemini only picks a catalogue entry, which becomes the plain question the
 * patterns read. Gemini is not asked per keystroke, to spare the free quota; without it the patterns
 * answer (**mode sederhana**). Unanswered questions are logged once settled, never while typing (askLog.ts).
 */
export default function AdminAskDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { isModerator, managedAdminPermissions } = useAuthContext();
  // Show me how needs the walkthroughs, which Show help tools hides.
  const helpTools = useShowHelpTools() === true;
  const index = useMemo(
    () => askGuideIndex(ADMIN_HELP_PAGES, { isModerator, permissions: managedAdminPermissions }),
    [isModerator, managedAdminPermissions],
  );
  const pagePath = helpForPath(pathname)?.path;
  const onPage = useMemo(() => index.filter((g) => g.pagePath === pagePath), [index, pagePath]);
  const examples = useMemo(() => askExamples(index), [index]);
  const waiting = useMemo(
    () => waitingOnAcademy({ isModerator, permissions: managedAdminPermissions }),
    [isModerator, managedAdminPermissions],
  );

  const [typed, setTypedOnly] = useState("");
  // The admin's answers to Ask's own questions, for the question as typed now.
  const [choices, setChoices] = useState<Record<string, string>>({});
  // Gemini's reading put in the box: what the admin typed, and the question it was read as.
  const [readAs, setReadAs] = useState<{ asked: string; text: string } | null>(null);
  // The question Gemini is reading now, and the one answered in mode sederhana.
  const [geminiBusy, setGeminiBusy] = useState<string | null>(null);
  const [simpleFor, setSimpleFor] = useState<string | null>(null);
  // A question put in the box forgets the answers given to the last one.
  const putInBox = (text: string) => {
    setTypedOnly(text);
    setChoices({});
  };
  // A new question typed (or the box cleared): Gemini's last reading goes too.
  const setTyped = (text: string) => {
    putInBox(text);
    setReadAs(null);
    setSimpleFor(null);
  };
  // Gemini answers later: by then the box may have changed or closed, so the latest is read here.
  const typedNow = useRef(typed);
  typedNow.current = typed;
  const openNow = useRef(open);
  openNow.current = open;
  // This opening's masker and masked questions: gone when the box closes.
  const gemini = useRef<AskGeminiSession | null>(null);
  // Asked so far: this opening's questions only, never stored.
  const [turns, setTurns] = useState<AskTurn[]>([]);
  const nextTurnId = useRef(0);
  useEffect(() => {
    if (!open) {
      setTyped("");
      setTurns([]);
      setGeminiBusy(null);
      gemini.current = null;
    }
  }, [open]);
  // "Today" in Jakarta, fixed while the box is open.
  const today = useMemo(() => todayJakartaYmd(), [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const viewer = useMemo(() => ({ isModerator, permissions: managedAdminPermissions }), [isModerator, managedAdminPermissions]);
  // The people a question may name, with their packages only for an admin (a moderator cannot
  // read them). A failed load names nobody rather than wait forever.
  const directory = useQuery({
    queryKey: askMemberDirectoryKey(!isModerator),
    queryFn: () => fetchAskMemberDirectory(!isModerator),
    enabled: open && canAccessAdminPath("/admin/members", viewer),
    staleTime: 5 * 60_000,
  });
  const members = directory.isError ? NO_MEMBERS : directory.data ?? null;
  // The sessions a Why check picks from; a failed load finds none rather than wait forever.
  const timetable = useQuery({
    queryKey: askScheduleKey,
    queryFn: fetchAskSchedule,
    enabled: open && canAccessAdminPath("/admin/members", viewer),
    staleTime: 5 * 60_000,
  });
  const schedule = timetable.isError ? NO_SCHEDULE : timetable.data ?? null;
  // Staff and coach accounts, named only by the not-in-Members-List Why check; a failed load names none.
  const nonMembers = useQuery({
    queryKey: askStaffAndCoachesKey,
    queryFn: fetchAskStaffAndCoaches,
    enabled: open && canAccessAdminPath("/admin/members", viewer),
    staleTime: 5 * 60_000,
  });
  const staffAndCoaches = nonMembers.isError ? NO_MEMBERS : nonMembers.data ?? null;
  const turnReplies = useMemo(
    () =>
      turns.map((turn) =>
        askReplyFor(turn.text, viewer, {
          today,
          choices: turn.choices,
          carry: turn.carry,
          whyCarry: turn.whyCarry,
          members,
          schedule,
          staffAndCoaches,
        }),
      ),
    [turns, viewer, today, members, schedule, staffAndCoaches],
  );
  const lastCarry = turnReplies.at(-1)?.carry ?? null;
  const lastWhyCarry = turnReplies.at(-1)?.whyCarry ?? null;
  const guides = useMemo(() => matchGuides(index, typed, { pagePath }), [index, typed, pagePath]);
  const reply = useMemo(
    () => askReplyFor(typed, viewer, { today, choices, carry: lastCarry, whyCarry: lastWhyCarry, members, schedule, staffAndCoaches }),
    [typed, viewer, today, choices, lastCarry, lastWhyCarry, members, schedule, staffAndCoaches],
  );
  const { answers: quick, held, member, memberPending, why, report, day } = reply;
  const asked = typed.trim().length > 0;
  const unanswered = asked && guides.length === 0 && quick.length === 0 && !held && !member && !memberPending && !why && !report && !day;
  const nearest = useMemo(
    () => (unanswered ? nearestGuides(index, typed, { pagePath }) : []),
    [unanswered, index, typed, pagePath],
  );

  // Each unanswered question is logged once per opening of the box.
  const logged = useRef(new Set<string>());
  useEffect(() => {
    if (open) logged.current = new Set();
  }, [open]);
  const logIfUnanswered = () => {
    // Gemini's reading in the box is logged as the admin typed it.
    const question = readAs && readAs.text === typed ? readAs.asked : typed.trim();
    if (!unanswered || logged.current.has(question)) return;
    logged.current.add(question);
    // The route (`/admin/members/:id`), never a member's id.
    logUnansweredQuestion(question, pagePath ?? pathname);
  };

  const close = () => {
    logIfUnanswered();
    onOpenChange(false);
  };
  const go = (url: string) => {
    close();
    navigate(url);
  };
  // Enter opens the first Guide or the one member; every result is also a real link (`AskLink`).
  const openGuide = (guide: AskGuide) => go(guide.part ? helpPartUrl(guide.pagePath, guide.part) : guide.pagePath);
  const showMeHow = helpTools ? (guide: AskGuide) => go(helpWalkthroughUrl(guide.pagePath, guide.topicId)) : undefined;
  const openMember = (choice: AskMemberChoice) => go(helpPartUrl(choice.url, choice.part));
  const choose = (id: string, value: string) => setChoices((picked) => ({ ...picked, [id]: value }));

  const newTurn = (fields: Omit<AskTurn, "id">): AskTurn => ({ id: nextTurnId.current++, ...fields });
  // The typed question, answered: it moves into Asked so far.
  const typedTurn = () =>
    readAs && readAs.text === typed
      ? newTurn({ asked: readAs.asked, text: typed, choices, carry: null, whyCarry: null, readAs: readAs.text })
      : newTurn({ asked: typed.trim(), text: typed, choices, carry: lastCarry, whyCarry: lastWhyCarry });
  // Adds to Asked so far; when the typed question is among them, the box clears for a follow-up.
  const addTurns = (added: AskTurn[], clearBox: boolean) => {
    setTurns((history) => [...history, ...added]);
    if (clearBox) setTyped("");
  };
  // A follow-up button asks its question with the carry of the answer it sits under.
  const askFollowUp = (followUp: AskFollowUp, carry: AskCarry | null, fromTyped: boolean) =>
    addTurns([...(fromTyped ? [typedTurn()] : []), newTurn({ asked: followUp.label, text: followUp.text, choices: {}, carry, whyCarry: null })], fromTyped);

  // Keeps the history's last answer in view.
  const scroller = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = scroller.current;
    if (el && turns.length) el.scrollTop = el.scrollHeight;
  }, [turns.length]);

  // Gemini: admins only, and only once the names it must not see are loaded.
  const geminiAllowed = !isModerator && geminiMayRead();
  const geminiReady = geminiAllowed && directory.isSuccess && nonMembers.isSuccess;
  const sessionFor = (): AskGeminiSession => {
    gemini.current ??= { masker: createAskMasker([...(members ?? []), ...(staffAndCoaches ?? [])], { today }), turns: [] };
    return gemini.current;
  };

  // Enter without Gemini (the backup): the patterns' own answer, the first Guide, or logged.
  const enterWithoutGemini = () => {
    // One member opens straight there; several wait for the admin to pick one.
    if (member) {
      if (member.choices.length === 1) openMember(member.choices[0]);
    } else if (why) {
      // A Why check that ran moves into Asked so far, for "kalau jumat?"; one still asking waits.
      if (why.check) addTurns([typedTurn()], true);
    } else if (report) {
      // A report ready to download moves into Asked so far; one still asking which report or date waits.
      if (!report.held) addTurns([typedTurn()], true);
    } else if (day) {
      // A member's day that was read moves into Asked so far; one still asking which member or day waits.
      if (day.target) addTurns([typedTurn()], true);
    } else if (quick[0]) addTurns([typedTurn()], true);
    // A question Ask asked back waits for its answer.
    else if (held) return;
    else if (guides[0]) openGuide(guides[0]);
    else logIfUnanswered();
  };

  const askGemini = async (question: string) => {
    setGeminiBusy(question);
    const outcome = await readWithGemini(sessionFor(), question, today);
    setGeminiBusy(null);
    // The admin typed on or closed the box meanwhile: this reading is not wanted any more.
    if (!openNow.current || typedNow.current.trim() !== question) return;
    if (outcome.kind === "simple") setSimpleFor(question);
    if (outcome.kind !== "plan") return enterWithoutGemini();
    if ("guideWords" in outcome) {
      putInBox(outcome.guideWords);
      setReadAs({ asked: question, text: outcome.guideWords });
      return;
    }
    const text = outcome.question;
    const read = askReplyFor(text, viewer, { today, members, schedule, staffAndCoaches });
    if (read.answers.length > 0 || read.why?.check || (read.report && !read.report.held) || read.day?.target) {
      // A whole answer goes straight into Asked so far, with what it was read as.
      addTurns([newTurn({ asked: question, text, choices: {}, carry: null, whyCarry: null, readAs: text })], true);
    } else if (read.member?.choices.length === 1) {
      openMember(read.member.choices[0]);
    } else {
      // Still asking back (a period, which member): the reading waits in the box for the admin.
      putInBox(text);
      setReadAs({ asked: question, text });
    }
  };

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    // Waiting: on the names (a question may name a member), on Gemini, or on the admin's pick of a
    // button Ask asked back with (by the patterns or by Gemini).
    const waitingOnPick = (held && !!held.choice) || (!!why && !why.check && !!why.choice) || (!!member && member.choices.length > 1) || (!!report && !!report.choice) || (!!day && !!day.choice);
    if (memberPending || geminiBusy || waitingOnPick) return;
    // Gemini first, on every question but its own reading put back in the box.
    if (geminiAllowed && asked && !(readAs && readAs.text === typed)) {
      if (geminiReady) void askGemini(typed.trim());
      else {
        // The names could not be loaded, so the question cannot be masked: it is never sent.
        setSimpleFor(typed.trim());
        enterWithoutGemini();
      }
    } else enterWithoutGemini();
  };
  const readingNow = !!geminiBusy && geminiBusy === typed.trim();
  const readAsShown = !!readAs && readAs.text === typed;
  const simpleShown = !!simpleFor && simpleFor === typed.trim();

  return (
    <Dialog open={open} onOpenChange={(next) => (next ? onOpenChange(true) : close())}>
      <DialogContent
        className={cn(
          "flex w-full flex-col gap-0 overflow-hidden p-0",
          // Phone and tablet: the whole screen, input at the bottom.
          "max-lg:left-0 max-lg:top-0 max-lg:h-[100dvh] max-lg:max-w-none max-lg:translate-x-0 max-lg:translate-y-0 rounded-none sm:rounded-none",
          "lg:h-[min(680px,85vh)] lg:max-w-2xl lg:rounded-3xl",
        )}
      >
        <DialogHeader className="shrink-0 px-6 pb-4 pt-6 text-left">
          <DialogTitle className="text-2xl font-black tracking-wider">
            <span className="text-muted-foreground/50">ASK</span> <span className="text-foreground">A QUESTION</span>
          </DialogTitle>
          <DialogDescription className="text-xs leading-snug text-muted-foreground">
            Type what you want to do, in English or Indonesian. Every answer is a written guide from a page you can open.
          </DialogDescription>
        </DialogHeader>

        <div ref={scroller} className="flex-1 space-y-6 overflow-y-auto border-t border-border/60 px-6 py-4" aria-live="polite">
          {turns.length > 0 && (
            <section aria-label="Asked so far">
              <ol className="space-y-2">
                {turns.map((entry, i) => (
                  <TurnItem
                    key={entry.id}
                    turn={entry}
                    reply={turnReplies[i]}
                    onFollow={close}
                    onFollowUp={(followUp) => askFollowUp(followUp, turnReplies[i].carry, false)}
                    viewer={viewer}
                    today={today}
                  />
                ))}
              </ol>
            </section>
          )}
          {(readingNow || readAsShown || simpleShown) && (
            <GeminiLine reading={readingNow} readAs={readAsShown ? readAs : null} simple={simpleShown} />
          )}
          {!asked ? (
            // After a question, the empty box is for a follow-up: the starting lists step aside.
            turns.length > 0 ? null : (
            <>
              {onPage.length > 0 && (
                <GuideList
                  label="On this page"
                  guides={onPage.slice(0, ON_PAGE_LIMIT)}
                  onFollow={close}
                  onShowMeHow={showMeHow}
                  footer={onPage.length > ON_PAGE_LIMIT ? `${onPage.length - ON_PAGE_LIMIT} more on this page. Type a word to find one.` : undefined}
                />
              )}
              {waiting.length > 0 && (
                <section aria-label="Waiting on the academy">
                  <p className={cn(FORM_LABEL_CLS, "mb-1 block border-b border-border/60 pb-2")}>Waiting on the academy</p>
                  <ul>
                    {waiting.map((answer) => (
                      <WaitingRow key={answer.key} answer={answer} onFollow={close} />
                    ))}
                  </ul>
                </section>
              )}
              <section aria-label="Try asking">
                <p className={cn(FORM_LABEL_CLS, "mb-3 block border-b border-border/60 pb-2")}>Try asking</p>
                <ul className="flex flex-wrap gap-2">
                  {examples.map((example) => (
                    <li key={example}>
                      <button
                        type="button"
                        onClick={() => setTyped(example)}
                        className={CHIP_CLS}
                      >
                        {example}
                      </button>
                    </li>
                  ))}
                </ul>
                <p className="pt-3 text-xs text-muted-foreground">
                  To find a member or a class by name, press <kbd className="font-semibold text-foreground">Ctrl K</kbd>.
                </p>
              </section>
            </>
            )
          ) : unanswered ? (
            <>
              <section aria-label="Not answered yet" className="space-y-2">
                <p className="text-sm font-semibold text-foreground">Ask can’t answer “{typed.trim()}” yet.</p>
                <p className="text-sm text-muted-foreground">
                  Try other words. To find a member or a class by name, press <kbd className="font-semibold text-foreground">Ctrl K</kbd>.
                </p>
              </section>
              {nearest.length > 0 && (
                <GuideList label="Nearest guides" guides={nearest} onFollow={close} onShowMeHow={showMeHow} />
              )}
            </>
          ) : (
            <>
              {member && (
                <section aria-label="Member">
                  <p className={cn(FORM_LABEL_CLS, "mb-1 block border-b border-border/60 pb-2")}>Member</p>
                  <MemberReplyRow reply={member} onFollow={close} />
                </section>
              )}
              {why && <WhyCheckSection reply={why} viewer={viewer} onChoose={choose} onFollow={close} />}
              {report && <ReportDownloadSection reply={report} viewer={viewer} onChoose={choose} onFollow={close} />}
              {day && <MemberDaySection reply={day} today={today} onChoose={choose} onFollow={close} />}
              {memberPending && quick.length === 0 && !held && (
                <p className="px-2 py-4 text-sm text-muted-foreground">Looking up members…</p>
              )}
              {(quick.length > 0 || held) && (
                <section aria-label="Quick answers">
                  <p className={cn(FORM_LABEL_CLS, "mb-1 block border-b border-border/60 pb-2")}>Quick answers</p>
                  <ul>
                    {quick.map((answer) => (
                      <QuickAnswerRow
                        key={answer.key}
                        answer={answer}
                        onFollow={close}
                        followUps={reply.followUps}
                        onFollowUp={(followUp) => askFollowUp(followUp, reply.carry, true)}
                      />
                    ))}
                    {held && (
                      <HeldReadingRow reading={held} onChoose={choose} />
                    )}
                  </ul>
                </section>
              )}
              {guides.length > 0 && (
                <GuideList
                  label="Guides"
                  count={guides.length}
                  guides={guides.slice(0, LIMIT)}
                  onFollow={close}
                  onShowMeHow={showMeHow}
                  footer={guides.length > LIMIT ? `Showing the first ${LIMIT}. Add a word to narrow the list.` : undefined}
                />
              )}
            </>
          )}
        </div>

        <form onSubmit={onSubmit} className="shrink-0 border-t border-border/60 px-6 py-4">
          <label htmlFor="admin-ask-input" className="sr-only">
            Your question
          </label>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              id="admin-ask-input"
              autoFocus
              autoComplete="off"
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              placeholder={turns.length ? "Ask a follow-up… / Kalau minggu depan?" : "How do I… / Gimana cara…"}
              className={cn(FORM_INPUT_CLS, "pl-9")}
            />
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/**
 * One Quick answer: the reading line (what Ask understood), the number counted by the page's own
 * rule, and a button that opens the page filtered at the part listing those records. The count is
 * fetched when the reply shows; a failed count says so rather than show a wrong number.
 */
/**
 * A result that opens a page: a real link, so Ctrl-click opens it in a new tab and the box
 * stays open; a plain click closes the box (`onFollow`) and the link follows here. `part` is the part
 * of the page that flashes once on arrival (`helpPartUrl`), asked for on every click.
 */
function AskLink({
  target,
  onFollow,
  className,
  children,
}: {
  target: { url: string; part?: string | null };
  onFollow: () => void;
  className?: string;
  children: ReactNode;
}) {
  return (
    <Link
      to={target.url}
      onClick={(e) => {
        if (target.part) helpPartUrl(target.url, target.part);
        if (isSameTabClick(e)) onFollow();
      }}
      className={className}
    >
      {children}
    </Link>
  );
}

/** A Quick answer's number, counted by its page's rule; `isError` when it cannot be counted. */
const useQuickAnswerCount = (answer: QuickAnswer) =>
  useQuery<unknown, Error, number | null>({ ...answer.countQuery, queryKey: [...answer.countQuery.queryKey] });

/** The number as its measure writes it (rupiah, a rate…), `-` when the count failed or cannot be worked out (never a guess), a pulse while it loads. */
function CountValue({ count, isError, pulseCls, format = "count" }: { count: number | null | undefined; isError: boolean; pulseCls: string; format?: QuickAnswer["format"] }) {
  if (isError) return <>—</>;
  if (count === undefined) return <span className={cn("inline-block animate-pulse rounded-lg bg-muted/40 align-middle", pulseCls)} />;
  // A plain count keeps its plain digits.
  return <>{format === "count" && count != null ? count : formatMeasure(format, count)}</>;
}

function QuickAnswerRow({
  answer,
  onFollow,
  followUps = [],
  onFollowUp,
}: {
  answer: QuickAnswer;
  /** A link followed in this tab: closes the box. */
  onFollow: () => void;
  /** The same question for another period; **Open** beside them shows the list. */
  followUps?: AskFollowUp[];
  onFollowUp?: (followUp: AskFollowUp) => void;
}) {
  const { data: count, isError } = useQuickAnswerCount(answer);
  const { reports } = answer;
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-3 border-b border-border/60 px-2 py-4">
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-foreground">{answer.label}</p>
        <p className="text-xs text-muted-foreground">
          {isError ? "Could not count right now. Open the page to see the list." : `Counted as on ${answer.pageTitle}.`}
        </p>
        {answer.notes.map((note) => (
          <p key={note} className="text-xs text-muted-foreground">
            {note}
          </p>
        ))}
      </div>
      <p className={cn(STAT_VALUE_CLS, statValueToneClass(answer.tone, count))}>
        <CountValue count={count} isError={isError} pulseCls="h-7 w-8" format={answer.format} />
      </p>
      <div className="flex shrink-0 flex-wrap items-center gap-2">
        {reports && (
          // A chart or a comparison was asked for: Reports draws it, on the same period.
          <AskLink
            target={{ url: reports.url }}
            onFollow={onFollow}
            className="flex items-center gap-1.5 rounded-xl border border-border px-3 py-1.5 text-xs font-semibold text-muted-foreground transition-colors hover:text-foreground"
          >
            {reports.title}
            <ChevronRight className="h-3 w-3" />
          </AskLink>
        )}
        {/* The page filtered to the counted records, at the part that lists them. */}
        <AskLink target={answer} onFollow={onFollow} className={OPEN_BTN_CLS}>
          Open {answer.pageTitle}
          <ChevronRight className="h-3 w-3" />
        </AskLink>
      </div>
      {followUps.length > 0 && onFollowUp && (
        <div role="group" aria-label="Ask next" className="flex basis-full flex-wrap gap-2">
          {followUps.map((followUp) => (
            <button
              key={followUp.label}
              type="button"
              onClick={() => onFollowUp(followUp)}
              className={CHIP_CLS}
            >
              {followUp.label}
            </button>
          ))}
        </div>
      )}
    </li>
  );
}

/** One question in **Asked so far**: what the admin asked, then its answer with its buttons. */
function TurnItem({
  turn,
  reply,
  onFollow,
  onFollowUp,
  viewer,
  today,
}: {
  turn: AskTurn;
  reply: AskReply;
  onFollow: () => void;
  onFollowUp: (followUp: AskFollowUp) => void;
  viewer: { isModerator: boolean; permissions?: string[] | null };
  today: string;
}) {
  return (
    <>
      <li className="flex justify-end">
        {/* Read once by a screen reader, with what it is; shown as the question alone. A Why check's names a member. */}
        <span className="sr-only">You asked: {turn.asked}</span>
        <span aria-hidden data-help-private className="max-w-[85%] rounded-xl bg-muted/40 px-3 py-1.5 text-sm text-foreground">
          {turn.asked}
        </span>
      </li>
      {turn.readAs && (
        // What Gemini read it as: the admin sees what was answered.
        <li data-help-private className="flex justify-end text-xs text-muted-foreground">
          Read as “{turn.readAs}”
        </li>
      )}
      <li>
        {/* Only a Why check that ran is kept, so there is nothing left to choose in it. */}
        {reply.why && <WhyCheckSection reply={reply.why} viewer={viewer} onChoose={() => {}} onFollow={onFollow} />}
        {reply.report && <ReportDownloadSection reply={reply.report} viewer={viewer} onChoose={() => {}} onFollow={onFollow} />}
        {reply.day && <MemberDaySection reply={reply.day} today={today} onChoose={() => {}} onFollow={onFollow} />}
        <ul>
          {reply.answers.map((answer) => (
            <QuickAnswerRow
              key={answer.key}
              answer={answer}
              onFollow={onFollow}
              followUps={reply.followUps}
              onFollowUp={onFollowUp}
            />
          ))}
        </ul>
      </li>
    </>
  );
}

/**
 * Gemini's part in the reply: reading the question, what it read the question as, or the
 * **mode sederhana** mark when Gemini could not be used and the written patterns answered.
 */
function GeminiLine({ reading, readAs, simple }: { reading: boolean; readAs: { asked: string; text: string } | null; simple: boolean }) {
  if (reading) return <p className="px-2 text-sm text-muted-foreground">Reading your question…</p>;
  return (
    <div className="flex flex-wrap items-center gap-2 px-2 text-xs text-muted-foreground">
      {readAs && (
        <p data-help-private className="min-w-0 flex-1">
          Read “{readAs.asked}” as the question below. Change it if that is not what you meant.
        </p>
      )}
      {simple && (
        <span
          title="Gemini could not read this question just now, so Ask used its written patterns."
          className="rounded-full border border-border px-2 py-0.5 font-semibold"
        >
          mode sederhana
        </span>
      )}
    </div>
  );
}

/** One count in **Waiting on the academy**: what waits, how many, and a click opens the page filtered at that part. */
function WaitingRow({ answer, onFollow }: { answer: QuickAnswer; onFollow: () => void }) {
  const { data: count, isError } = useQuickAnswerCount(answer);
  return (
    <li className="border-b border-border/60 py-1.5">
      <AskLink
        target={answer}
        onFollow={onFollow}
        className="group flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left transition-colors hover:bg-muted/40"
      >
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold text-foreground group-hover:text-accent">{answer.label}</span>
          <span className="block text-xs text-muted-foreground">{answer.pageTitle}</span>
        </span>
        <span className={cn("font-display text-lg font-black tabular-nums text-muted-foreground", statValueToneClass(answer.tone, count))}>
          <CountValue count={count} isError={isError} pulseCls="h-5 w-6" format={answer.format} />
        </span>
        <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
      </AskLink>
    </li>
  );
}

/**
 * A question Ask read but cannot count yet: its reading, the question Ask asks back with one button
 * per answer (never a guess), or the reason there is no number (a date that does not exist).
 */
/**
 * A report download: the report and period, then **Excel** / **PDF**. The file is built by
 * the Reports tab's own builder from the tab's own queries (reportTabDocument.ts), so it is the file
 * the tab's Download gives on that period; **Open in Reports** shows that tab. Still asking which
 * report or which date: the buttons Ask asks back with.
 */
function ReportDownloadSection({
  reply,
  viewer,
  onChoose,
  onFollow,
}: {
  reply: AskReportReply;
  viewer: { isModerator: boolean; permissions?: string[] | null };
  onChoose: (id: string, value: string) => void;
  onFollow: () => void;
}) {
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState<ReportFileFormat | null>(null);
  const { tab, range } = reply;
  const download = async (format: ReportFileFormat) => {
    if (!tab || !range || busy) return;
    setBusy(format);
    try {
      const doc = await loadReportTabDocument(queryClient, tab, range, { today: todayJakartaYmd(), viewer });
      await downloadReport(doc, format, reportFileName(REPORT_FILE_SLUG[tab], { from: range.from, to: range.to }, format));
    } catch (error) {
      showFailureToast({ title: "Couldn't make the report", error, next: "Try again, or download it from Reports." });
    } finally {
      setBusy(null);
    }
  };
  return (
    <section aria-label="Report">
      <p className={cn(FORM_LABEL_CLS, "mb-1 block border-b border-border/60 pb-2")}>Report</p>
      <ul>
        {reply.held || !tab || !range ? (
          <HeldReadingRow reading={{ key: null, label: reply.line, notes: reply.notes, choice: reply.choice }} onChoose={onChoose} />
        ) : (
          <li className="space-y-2 border-b border-border/60 px-2 py-4">
            <p className="text-sm font-semibold text-foreground">{reply.line}</p>
            {reply.notes.map((note) => (
              <p key={note} className="text-xs text-muted-foreground">
                {note}
              </p>
            ))}
            <div className="flex flex-wrap items-center gap-2">
              {(["xlsx", "pdf"] as const).map((format) => (
                <button key={format} type="button" disabled={!!busy} onClick={() => void download(format)} className={cn(CHIP_CLS, "disabled:opacity-50")}>
                  {busy === format ? "Preparing…" : format === "xlsx" ? "Excel" : "PDF"}
                </button>
              ))}
              {reply.url && (
                <AskLink target={{ url: reply.url }} onFollow={onFollow} className="text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline">
                  Open in Reports
                </AskLink>
              )}
            </div>
          </li>
        )}
      </ul>
    </section>
  );
}

/**
 * One member's day: the member and day, then what happened on it in time order, as the
 * database read it (`admin_member_day_activity`), and **Open Member Detail**. Still asking which member or
 * which day: the buttons Ask asks back with. The names and the day are kept out of help photos.
 */
function MemberDaySection({
  reply,
  today,
  onChoose,
  onFollow,
}: {
  reply: AskMemberDayReply;
  today: string;
  onChoose: (id: string, value: string) => void;
  onFollow: () => void;
}) {
  return (
    <section aria-label="Member’s day">
      <p className={cn(FORM_LABEL_CLS, "mb-1 block border-b border-border/60 pb-2")}>Member’s day</p>
      {reply.target ? (
        <div data-help-private className="space-y-3 border-b border-border/60 px-2 py-4">
          <p className="text-sm font-semibold text-foreground">{reply.label}</p>
          {reply.notes.map((note) => (
            <p key={note} className="text-xs text-muted-foreground">
              {note}
            </p>
          ))}
          <MemberDayList target={reply.target} today={today} />
          {reply.url && (
            <AskLink target={{ url: reply.url }} onFollow={onFollow} className={cn(OPEN_BTN_CLS, "w-fit")}>
              Open Member Detail
              <ChevronRight className="h-3 w-3" />
            </AskLink>
          )}
        </div>
      ) : (
        <ul data-help-private>
          <HeldReadingRow reading={{ key: null, label: reply.label, notes: reply.notes, choice: reply.choice }} onChoose={onChoose} />
        </ul>
      )}
    </section>
  );
}

/** The day's lines: a line with no time (a package, a belt) is about the whole day and comes first. */
function MemberDayList({ target, today }: { target: MemberDayTarget; today: string }) {
  const { data: rows, isError } = useQuery({ queryKey: memberDayKey(target), queryFn: () => fetchMemberDay(target), staleTime: 0 });
  if (isError) return <p className="text-sm text-muted-foreground">Could not read their day right now. Try again in a moment.</p>;
  if (!rows) return <p className="text-sm text-muted-foreground">Reading their day…</p>;
  const lines = memberDayLines(rows, today);
  if (!lines.length) return <p className="text-sm text-muted-foreground">Nothing was recorded for them on this day.</p>;
  return (
    <ol className="space-y-2">
      {lines.map((line, i) => (
        <li key={i} className="flex gap-3">
          <span className="w-12 shrink-0 pt-px text-xs tabular-nums text-muted-foreground">{line.time ?? "Day"}</span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm text-foreground">{line.title}</span>
            {line.detail && <span className="block text-xs text-muted-foreground">{line.detail}</span>}
          </span>
        </li>
      ))}
    </ol>
  );
}

function HeldReadingRow({ reading, onChoose }: { reading: HeldReading; onChoose: (id: string, value: string) => void }) {
  return (
    <li className="space-y-2 border-b border-border/60 px-2 py-4">
      <p className="text-sm font-semibold text-foreground">{reading.label}</p>
      {reading.notes.map((note) => (
        <p key={note} className="text-xs text-muted-foreground">
          {note}
        </p>
      ))}
      {reading.choice && (
        <div role="group" aria-label={reading.choice.question} className="space-y-2">
          <p className="text-sm text-foreground">{reading.choice.question}</p>
          <div className="flex flex-wrap gap-2">
            {reading.choice.options.map((option) => (
              <button
                key={option.value}
                type="button"
                onClick={() => onChoose(reading.choice.id, option.value)}
                className={cn(CHIP_CLS, option.detail && "rounded-xl text-left")}
              >
                {option.detail ? (
                  // A member choice: never email or phone, and kept out of help photos.
                  <span data-help-private className="block">
                    <span className="block font-semibold">{option.label}</span>
                    <span className="block text-xs text-muted-foreground">{option.detail}</span>
                  </span>
                ) : (
                  option.label
                )}
              </button>
            ))}
          </div>
        </div>
      )}
    </li>
  );
}

/**
 * A question about one member: the reading line, then one **Open** to their card, or a button per
 * member it may be. Never email or phone, and nothing the card itself would answer.
 */
function MemberReplyRow({ reply, onFollow }: { reply: AskMemberReply; onFollow: () => void }) {
  const [only] = reply.choices.length === 1 ? reply.choices : [];
  return (
    <div className="space-y-3 border-b border-border/60 px-2 py-4">
      <p data-help-private className="text-sm font-semibold text-foreground">
        {reply.label}
      </p>
      {only ? (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <p className="min-w-0 flex-1 text-xs text-muted-foreground">Opens their page at {reply.card.label}.</p>
          {/* The member's page on the card the question named, which flashes once. */}
          <AskLink target={only} onFollow={onFollow} className={OPEN_BTN_CLS}>
            Open {reply.card.label}
            <ChevronRight className="h-3 w-3" />
          </AskLink>
        </div>
      ) : (
        <div role="group" aria-label="Which member?" className="space-y-2">
          <p className="text-sm text-foreground">Which member do you mean?</p>
          <ul className="space-y-2">
            {reply.choices.map((choice) => (
              <li key={choice.id}>
                <AskLink
                  target={choice}
                  onFollow={onFollow}
                  className="group flex w-full items-center gap-3 rounded-xl border border-border px-3 py-2 text-left transition-colors hover:border-accent/50"
                >
                  <span data-help-private className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold text-foreground group-hover:text-accent">{choice.name}</span>
                    <span className="block text-xs text-muted-foreground">{choice.details.join(" · ")}</span>
                  </span>
                  <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
                </AskLink>
              </li>
            ))}
          </ul>
          {reply.more > 0 && (
            <p className="text-xs text-muted-foreground">{reply.more} more. Type more of the name to narrow the list.</p>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * A **Why check**: its reading line, then the member or session Ask asks for first,
 * or the database's rules for that member and session.
 */
function WhyCheckSection({
  reply,
  viewer,
  onChoose,
  onFollow,
}: {
  reply: AskWhyReply;
  viewer: { isModerator: boolean; permissions?: string[] | null };
  onChoose: (id: string, value: string) => void;
  onFollow: () => void;
}) {
  return (
    <section aria-label="Why check">
      <p className={cn(FORM_LABEL_CLS, "mb-1 block border-b border-border/60 pb-2")}>Why check</p>
      {reply.check ? (
        <div data-help-private className="space-y-3 border-b border-border/60 px-2 py-4">
          <p className="text-sm font-semibold text-foreground">{reply.label}</p>
          {reply.notes.map((note) => (
            <p key={note} className="text-xs text-muted-foreground">
              {note}
            </p>
          ))}
          <WhyCheckRules check={reply.check} viewer={viewer} onFollow={onFollow} />
        </div>
      ) : (
        <ul data-help-private>
          <HeldReadingRow reading={{ key: null, label: reply.label, notes: reply.notes, choice: reply.choice }} onChoose={onChoose} />
        </ul>
      )}
    </section>
  );
}

/** The rules, as the database ran them: failing first with their fixes, the passing ones folded. */
function WhyCheckRules({
  check,
  viewer,
  onFollow,
}: {
  check: WhyCheckTarget;
  viewer: { isModerator: boolean; permissions?: string[] | null };
  onFollow: () => void;
}) {
  const { data: rows, isError } = useQuery({ queryKey: whyCheckKey(check), queryFn: () => runWhyCheck(check), staleTime: 0 });
  const words = WHY_KIND_WORDS[check.kind];
  if (isError) return <p className="text-sm text-muted-foreground">Could not run the check right now. Try again in a moment.</p>;
  if (!rows) return <p className="text-sm text-muted-foreground">{words.checking}</p>;
  const { failing, passing, skipped, allPassFix } = whyCheckResult(rows, { ...check, viewer });
  // A guardian books and checks in a child member, and sees the portal's message.
  const booker = check.child ? "guardian" : "member";
  return (
    <div className="space-y-3">
      {failing.length === 0 ? (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <p className="min-w-0 flex-1 text-sm text-foreground">{words.allPass(check.child)}</p>
          {allPassFix && (
            <AskLink target={allPassFix} onFollow={onFollow} className={OPEN_BTN_CLS}>
              Open {allPassFix.page}
              <ChevronRight className="h-3 w-3" />
            </AskLink>
          )}
        </div>
      ) : (
        <ul className="space-y-2">
          {failing.map((rule) => (
            <li key={rule.rule} className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-destructive/40 px-3 py-2">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-foreground">{rule.label}</p>
                {rule.memberSees && (
                  <p className="text-xs text-muted-foreground">
                    The {booker} sees: “{rule.memberSees}”
                  </p>
                )}
              </div>
              {rule.fix && (
                // The part that fixes the failing rule, which flashes once.
                <AskLink target={rule.fix} onFollow={onFollow} className={OPEN_BTN_CLS}>
                  Open {rule.fix.page}
                  <ChevronRight className="h-3 w-3" />
                </AskLink>
              )}
            </li>
          ))}
        </ul>
      )}
      <details className="text-xs text-muted-foreground">
        <summary className="cursor-pointer">
          {passing.length} {failing.length === 0 ? "" : "other "}
          {passing.length === 1 ? "rule passes" : "rules pass"}
        </summary>
        <ul className="mt-2 space-y-1 pl-4">
          {passing.map((rule) => (
            <li key={rule.rule}>{rule.label}</li>
          ))}
        </ul>
        {skipped.length > 0 && <p className="mt-2 pl-4">Not checked: {skipped.map((rule) => rule.label).join("; ")}.</p>}
        {words.notARule && <p className="mt-2 pl-4">{words.notARule}</p>}
      </details>
    </div>
  );
}

/** A titled list of Guides: each row opens its page at its part, with **Show me how** beside it when it has a walkthrough and the help tools are shown. */
function GuideList({
  label,
  count,
  guides,
  onFollow,
  onShowMeHow,
  footer,
}: {
  label: string;
  count?: number;
  guides: AskGuide[];
  onFollow: () => void;
  onShowMeHow?: (guide: AskGuide) => void;
  footer?: string;
}) {
  return (
    <section aria-label={label}>
      <p className={cn(FORM_LABEL_CLS, "mb-1 block border-b border-border/60 pb-2")}>
        {label}
        {count !== undefined && ` · ${count}`}
      </p>
      <ul>
        {guides.map((guide) => (
          <li key={`${guide.pagePath}#${guide.topicId}`} className="flex items-center gap-2 border-b border-border/60 py-1.5">
            {/* The page at the part the Guide is about, which flashes once (HelpPartFlash). */}
            <AskLink
              target={{ url: guide.pagePath, part: guide.part }}
              onFollow={onFollow}
              className="group flex min-w-0 flex-1 items-center gap-3 rounded-xl px-2 py-2 text-left transition-colors hover:bg-muted/40"
            >
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold text-foreground group-hover:text-accent">{guide.question}</span>
                <span className="block text-xs text-muted-foreground">{guide.pageTitle}</span>
              </span>
              <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
            </AskLink>
            {guide.hasWalkthrough && onShowMeHow && (
              <button
                type="button"
                onClick={() => onShowMeHow(guide)}
                aria-label={`Show me how: ${guide.question}`}
                className={cn(OPEN_BTN_CLS, "shrink-0")}
              >
                <Play className="h-3 w-3 fill-current" />
                <span className="max-sm:hidden">Show me how</span>
              </button>
            )}
          </li>
        ))}
      </ul>
      {footer && <p className="pt-3 text-xs text-muted-foreground">{footer}</p>}
    </section>
  );
}
