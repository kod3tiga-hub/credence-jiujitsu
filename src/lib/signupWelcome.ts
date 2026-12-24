/**
 * The head coach's welcome on the last screen of the sign-up:
 * edited in Admin → Site Settings → Sign-Up Welcome, stored as one `site_settings` row
 * (`signup_welcome`, JSON). The card shows only when a name and a note are filled in - never
 * an invented quote, and never a signature the coach did not provide.
 */

export const SIGNUP_WELCOME_KEY = "signup_welcome";

export interface SignupWelcome {
  name: string;
  /** Their role under the name, e.g. "Head Coach". */
  title: string;
  /** 2–3 sentences. */
  note: string;
  photoUrl: string;
}

export const EMPTY_SIGNUP_WELCOME: SignupWelcome = { name: "", title: "Head Coach", note: "", photoUrl: "" };

export const SIGNUP_WELCOME_NOTE_MAX = 400;

/** The sign-off every welcome ends with; added only when the note does not already say it. */
export const SIGNUP_WELCOME_SIGN_OFF = "See you on the mat.";

export function parseSignupWelcome(value: unknown): SignupWelcome {
  let raw: unknown = value;
  if (typeof value === "string") {
    try {
      raw = JSON.parse(value || "{}");
    } catch {
      raw = {};
    }
  }
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const text = (v: unknown) => (typeof v === "string" ? v.trim() : "");
  return {
    name: text(o.name),
    title: text(o.title) || EMPTY_SIGNUP_WELCOME.title,
    note: text(o.note).slice(0, SIGNUP_WELCOME_NOTE_MAX),
    photoUrl: text(o.photoUrl),
  };
}

export function serializeSignupWelcome(w: SignupWelcome): string {
  return JSON.stringify({
    name: w.name.trim(),
    title: w.title.trim(),
    note: w.note.trim().slice(0, SIGNUP_WELCOME_NOTE_MAX),
    photoUrl: w.photoUrl.trim(),
  });
}

/** Whether the card has enough to show (a name and a note). */
export function hasSignupWelcome(w: SignupWelcome | null | undefined): w is SignupWelcome {
  return !!w && !!w.name && !!w.note;
}

/** The note as shown: ends with the sign-off, never twice. */
export function signupWelcomeNote(note: string): string {
  const n = note.trim();
  if (!n) return "";
  return n.toLowerCase().includes(SIGNUP_WELCOME_SIGN_OFF.toLowerCase()) ? n : `${n} ${SIGNUP_WELCOME_SIGN_OFF}`;
}
