/**
 * What `/register` says when a page fails to save. Every message keeps
 * the answers on screen and says what is already saved: a signed-in person cannot reach a page
 * whose earlier pages are not saved (`canOpenStep`), so "every page before this one is saved" is
 * known, not hoped. Before the account exists nothing is on the server yet.
 */
import type { AcademyHelpContext } from "@/lib/recoveryHelp";

export const ANSWERS_KEPT = "Your answers are still here.";
export const EARLIER_PAGES_SAVED = "Your answers are still here, and every page before this one is saved.";

/** Creating the account lost its answer, and the re-check found no account. */
export const ACCOUNT_NOT_CREATED =
  "We couldn't reach the server — your account wasn't created. Check your connection and try again.";
/** …and the re-check failed too: nothing is promised. Try Again checks for the account before creating one. */
export const ACCOUNT_UNCLEAR =
  "We couldn't reach the server, so we can't tell yet whether your account was created. Try again — we'll check first.";

/** The WhatsApp message of a page that won't save; `page` = the page's name as the progress bar says it. */
export function registerHelp(signedIn: boolean, page: string | null): AcademyHelpContext {
  return { problem: signedIn ? "I can't save my registration in the app" : "I can't create my account in the app", page };
}

/** The WhatsApp message under the final save (the belt) when it stops. */
export const FINISH_HELP: AcademyHelpContext = { problem: "I can't finish my registration in the app", page: "Sign-up" };

/** The final save's line while offline: nothing of the remaining tasks was sent. */
export function finalSaveOfflineText(saved: string): string {
  return `You're offline — nothing more was sent. ${saved} Try again when you're back.`;
}
