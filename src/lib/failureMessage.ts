/**
 * The sentence a failed action shows.
 *
 * Database and library text - a constraint name, an RLS message, "Failed to fetch" - never goes
 * on screen; the caller's sentence does, and the raw error reaches the developer only through
 * **Copy details** (`showFailureToast`, `RecoveryBox surface="admin"`). Words we wrote ourselves
 * are kept, because they say what to fix: an offline refusal, a refusal our own database function
 * raised (`RAISE EXCEPTION`, whichever code it raised with), a taken phone number, and a sentence our own code threw.
 */
import { OfflineError } from "@/lib/offline";
import { isPhoneTakenError, PHONE_TAKEN_ADMIN_MESSAGE } from "@/lib/phoneNumber";

/**
 * A failure already put into words for people, carrying the raw error behind it - `errorMessageOf()`
 * (Copy details) reads both. Throw it instead of re-throwing a raw message as a plain `Error`, which would put it on screen.
 */
export class FailureWithCause extends Error {
  readonly cause: unknown;
  constructor(sentence: string, cause: unknown) {
    super(sentence);
    this.cause = cause;
  }
}

/**
 * The codes our `RAISE EXCEPTION`s use: plain (P0001) or `USING ERRCODE =` check_violation,
 * insufficient_privilege, invalid_parameter_value, no_data_found, foreign_key_violation, unique_violation.
 */
const RAISED_CODES = new Set(["P0001", "23514", "42501", "22023", "P0002", "23503", "23505"]);
/** What Postgres itself says under those codes: a constraint, an RLS or grant refusal, an empty SELECT INTO STRICT. */
const POSTGRES_WORDING = /violates|permission denied|row-level security|query returned (no|more than one) row/i;

/** Our own words in a failure, or null when it carries only database / library text. */
export function ownWords(error: unknown): string | null {
  if (error instanceof OfflineError || error instanceof FailureWithCause) return error.message;
  if (!error || typeof error !== "object") return null;
  const e = error as { message?: unknown; code?: unknown };
  if (isPhoneTakenError(e as Parameters<typeof isPhoneTakenError>[0])) return PHONE_TAKEN_ADMIN_MESSAGE;
  const message = typeof e.message === "string" ? e.message.trim() : "";
  if (!message) return null;
  // RAISE EXCEPTION in our database functions - written for the person reading it - unless it is Postgres's own text under the same code.
  if (typeof e.code === "string" && RAISED_CODES.has(e.code) && !POSTGRES_WORDING.test(message)) return message;
  // A plain `Error` is one our own code threw ("Pick a plan."); libraries throw their own kinds
  // (TypeError, PostgrestError, StorageError, AuthError, FunctionsHttpError).
  if (Object.getPrototypeOf(error) === Error.prototype && !e.code) return message;
  return null;
}

/** An edge function that failed without saying why (`invokeEdgeFunction()`'s fallback). */
export const NO_ANSWER = "The server didn't answer — try again in a moment.";

/** A failure result (`failureResult()`, `invokeEdgeFunction()`) as an error `showFailureToast()` can show and copy. */
// `error` is optional only because strictNullChecks is off: `!result.success` does not narrow the union.
export function failureOf(result: { error?: string; cause?: unknown }): FailureWithCause {
  return new FailureWithCause(result.error ?? "", result.cause);
}

/**
 * `ownWords(error)`, else the caller's sentence. A taken phone number reads in the admin wording -
 * a portal caller checks `isPhoneTakenError()` first and shows `PHONE_TAKEN_MESSAGE` (Waiver does).
 */
export function failureSentence(error: unknown, fallback: string): string {
  return ownWords(error) ?? fallback;
}

/** A service's failure result: the sentence to show, and the raw error for Copy details. */
export function failureResult(error: unknown, fallback: string): { success: false; error: string; cause: unknown } {
  return { success: false, error: failureSentence(error, fallback), cause: error };
}
