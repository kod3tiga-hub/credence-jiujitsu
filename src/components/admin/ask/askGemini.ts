/**
 * Ask reading a question with Gemini first: masks the question
 * (askMasking.ts), asks the `ask-read` Edge Function which catalogue entry it is, and turns that choice
 * back into the plain question the written patterns read (`askQuestionFor`). Any failure - an error, a
 * timeout, the free quota (429), offline - is `simple`: the patterns answer and the reply is marked
 * **mode sederhana**. An environment with no Gemini key is not that: the patterns answer unmarked, and
 * this page load stops asking (`geminiMayRead`), so it makes one call at most.
 */
import { invokeEdgeFunction } from "@/lib/edgeFunctions";
import { isOffline } from "@/lib/offline";
import { ASK_GEMINI_CATALOGUE, askQuestionFor, type AskGeminiPlan } from "@/components/admin/ask/askGeminiCatalogue";
import type { AskMasker } from "@/components/admin/ask/askMasking";

type AskReadResult =
  | { entry: string; slots: Record<string, unknown> }
  | { notUnderstood: true }
  | { fallback: true; reason: "not_configured" | "quota" | "timeout" | "error" };

/** What Gemini made of one question. */
export type AskGeminiOutcome =
  | ({ kind: "plan"; entry: string } & AskGeminiPlan)
  /** Gemini read it, and no answer fits: today's "not understood yet". */
  | { kind: "not_understood" }
  /** Gemini could not be used: the patterns answer, marked mode sederhana. */
  | { kind: "simple" }
  /** No Gemini on this environment: the patterns answer, unmarked. */
  | { kind: "off" };

/** False once the function said this environment has no key: the rest of the page load skips the call. */
let configured: boolean | null = null;
export const geminiMayRead = () => configured !== false;

/** One Ask box opening: its masker and the masked questions so far, gone when the box closes. */
export interface AskGeminiSession {
  masker: AskMasker;
  turns: { question: string; entry: string | null }[];
}

export async function readWithGemini(session: AskGeminiSession, question: string, today: string): Promise<AskGeminiOutcome> {
  if (!geminiMayRead()) return { kind: "off" };
  if (isOffline()) return { kind: "simple" };
  const masked = session.masker.mask(question);
  const result = await invokeEdgeFunction<AskReadResult>("ask-read", {
    method: "POST",
    body: { question: masked, turns: session.turns, today, catalogue: ASK_GEMINI_CATALOGUE },
  }).catch(() => null);
  if (!result?.success || !result.data) return { kind: "simple" };
  const data = result.data;
  if ("fallback" in data) {
    if (data.reason === "not_configured") {
      configured = false;
      return { kind: "off" };
    }
    return { kind: "simple" };
  }
  configured = true;
  const entry = "entry" in data ? data.entry : null;
  session.turns = [...session.turns, { question: masked, entry }].slice(-6);
  if (!entry) return { kind: "not_understood" };
  const plan = askQuestionFor({ entry, slots: data.slots }, (code) => session.masker.nameFor(code));
  return plan ? { kind: "plan", entry, ...plan } : { kind: "not_understood" };
}
