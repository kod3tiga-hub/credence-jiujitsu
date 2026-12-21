import { useNavigate } from "react-router-dom";
import { RecoveryBox } from "@/components/shared/RecoveryBox";
import { TRAINING_GATE_MESSAGES } from "@/lib/trainingGate";
import { completePath } from "@/lib/profileChecklist";
import { PButton, PRIMARY_BTN } from "@/components/portal/PortalUI";
import { cn } from "@/lib/utils";
import { mediumDate } from "@/lib/portalFormat";
import { CANCEL_LIMIT_REACHED, NO_LONGER_CANCELLABLE } from "@/services/bookings/memberBookingService";

/**
 * The recovery messages of a member booking or cancel that failed. They stay inside the Book page, the class sheet or the Cancel dialog - never a
 * fading toast - with Try again and WhatsApp the academy naming the class and date. Every
 * sentence is only what `memberBookingService` knows: "not booked" / "still active" only when
 * nothing changed; an `unclear` result promises nothing.
 */

export interface BookingPerson {
  id: string;
  first: string;
  isSelf: boolean;
}

/** One person's booking that didn't (or may not have) gone through - the service's words. */
export interface BookingMiss {
  member: BookingPerson;
  error: string;
  unclear: boolean;
}

/** What became of one tap on Book, for everyone it was for. */
export interface BookingAttempt {
  /** The session (`${scheduleId}|${date}`). */
  sessionKey: string;
  booked: BookingPerson[];
  failed: BookingMiss[];
}

const name = (m: BookingPerson) => (m.isSelf ? "You" : m.first);

/**
 * `retry: false` - trying again cannot help: the 5-cancel limit is lifted only by
 * the academy booking them through Book Members, so WhatsApp is the one action and its message says
 * what the person wants (`problem`), not that the app failed.
 */
export function bookingFailureMessage({ booked, failed }: Pick<BookingAttempt, "booked" | "failed">): {
  title: string;
  safety: string;
  perPerson: boolean;
  retry: boolean;
  problem: string;
  /** The belt grace is used: the fix is the belt form, so each person gets a button to it. */
  fixBelt?: boolean;
} {
  const anyUnclear = failed.some((f) => f.unclear);
  const sameKnownError = !booked.length && !anyUnclear && failed.every((f) => f.error === failed[0].error);
  const problem = "I couldn't book a class in the app";
  if (sameKnownError && failed[0].error === CANCEL_LIMIT_REACHED) {
    const only = failed.length === 1 ? failed[0].member : null;
    return {
      title: CANCEL_LIMIT_REACHED,
      safety: only && !only.isSelf
        ? `${only.first} is not booked for this class. The academy can still book ${only.first} in.`
        : only ? "You're not booked for this class. The academy can still book you in." : "Nobody was booked. The academy can still book them in.",
      perPerson: false,
      retry: false,
      problem: only && !only.isSelf
        ? `I'd like to book ${only.first} into this class, but the app says it was cancelled 5 times`
        : "I'd like to join this class, but the app says I've cancelled it 5 times",
    };
  }
  if (sameKnownError && failed[0].error === TRAINING_GATE_MESSAGES.belt) {
    const only = failed.length === 1 ? failed[0].member : null;
    return {
      title: TRAINING_GATE_MESSAGES.belt,
      safety: only && !only.isSelf ? `${only.first} is not booked for this class — nothing was changed.` : "Nobody was booked — nothing was changed.",
      perPerson: false,
      retry: false,
      fixBelt: true,
      problem: "I need help adding my belt and experience in the app",
    };
  }
  if (failed.length === 1 && !booked.length && failed[0].unclear)
    return {
      title: "We couldn't confirm your booking",
      safety: "The connection dropped before the answer came back. Trying again is safe — if the booking went through, this will say so.",
      perPerson: false,
      retry: true,
      problem,
    };
  if (sameKnownError) {
    const only = failed.length === 1 ? failed[0].member : null;
    return {
      title: failed[0].error,
      safety: only
        ? `${only.isSelf ? "You're" : `${only.first} is`} not booked for this class — nothing was changed.`
        : "Nobody was booked — nothing was changed.",
      perPerson: false,
      retry: true,
      problem,
    };
  }
  return {
    title: booked.length ? "Some bookings didn't go through" : "These bookings didn't go through",
    safety: anyUnclear
      ? "Trying again is safe — anyone already booked won't be booked twice."
      : booked.length
        ? "Only the people marked Booked have a place. Try again books the rest."
        : "Nobody was booked — nothing was changed.",
    perPerson: true,
    retry: true,
    problem,
  };
}

/** One button per refused person, each to their own belt form (the router is only needed here). */
function FixBeltButtons({ people }: { people: BookingPerson[] }) {
  const navigate = useNavigate();
  return (
    <div className="flex flex-col gap-2">
      {people.map((p) => (
        <PButton key={p.id} tier="primary" onClick={() => navigate(completePath("bjj", p.id, !p.isSelf))} className={cn(PRIMARY_BTN, "min-h-12 px-5 text-[15px]")}>
          Add {p.isSelf ? "Your" : `${p.first}’s`} Belt and Experience
        </PButton>
      ))}
    </div>
  );
}

export function BookingFailureBox({ attempt, classTitle, date, onRetry }: {
  attempt: BookingAttempt;
  classTitle: string;
  date: string;
  onRetry: () => unknown;
}) {
  const { title, safety, perPerson, retry, problem, fixBelt } = bookingFailureMessage(attempt);
  const details = fixBelt ? <FixBeltButtons people={attempt.failed.map((f) => f.member)} /> : perPerson && (
    <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
      {attempt.booked.map((m) => (
        <li key={m.id} className="text-[15px] leading-[1.5]"><span className="font-semibold text-white">{name(m)}</span> <span className="text-portal-sage">— Booked</span></li>
      ))}
      {attempt.failed.map((f) => (
        <li key={f.member.id} className="text-[15px] leading-[1.5]">
          <span className="font-semibold text-white">{name(f.member)}</span>{" "}
          <span className="text-portal-sub">— {f.unclear ? "Not confirmed" : `Not booked: ${f.error}`}</span>
        </li>
      ))}
    </ul>
  );
  return (
    <RecoveryBox
      surface="portal"
      kind="action"
      title={title}
      safety={safety}
      details={details}
      help={{ problem, page: "Book a Class", classTitle, date: mediumDate(date) }}
      onRetry={retry ? onRetry : undefined}
    />
  );
}

export function cancelFailureMessage(error: string, unclear: boolean, forName?: string | null): { title: string; safety: string } {
  if (unclear)
    return {
      title: "We couldn't confirm the cancellation",
      safety: "The connection dropped before the answer came back, so the booking may still be active. Trying again is safe — if it was cancelled, this will say so.",
    };
  if (error === NO_LONGER_CANCELLABLE) return { title: error, safety: "Its status changed meanwhile — My Bookings shows where it stands." };
  return { title: error, safety: `${forName ? `${forName}’s` : "Your"} booking is still active — nothing was changed.` };
}

export function CancelFailureBox({ error, unclear, forName, classTitle, date, onRetry }: {
  error: string;
  unclear: boolean;
  forName?: string | null;
  classTitle: string;
  date: string;
  onRetry: () => unknown;
}) {
  return (
    <RecoveryBox
      surface="portal"
      kind="action"
      {...cancelFailureMessage(error, unclear, forName)}
      help={{ problem: forName ? `I couldn't cancel ${forName}'s booking in the app` : "I couldn't cancel my booking in the app", page: "Cancel booking", classTitle, date: mediumDate(date) }}
      onRetry={onRetry}
    />
  );
}
