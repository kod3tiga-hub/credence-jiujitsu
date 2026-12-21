/**
 * The one Gemini request Ask makes, used by the `ask-read` function. Plain TypeScript: no Deno or
 * Node API.
 *
 * Gemini gets the masked question, the masked earlier questions of this Ask box, today's date and
 * one function per catalogue entry, and must call exactly one (`mode: ANY`). It chooses; it never
 * answers. Nothing here logs the question.
 */

export const GEMINI_DEFAULT_MODEL = "gemini-3.5-flash-lite";
/** Past this, Ask answers in mode sederhana rather than keep the admin waiting. */
export const GEMINI_TIMEOUT_MS = 8000;

export interface AskReadSlot {
  type: "string" | "boolean";
  description: string;
  enum?: string[];
}
export interface AskReadEntry {
  name: string;
  description: string;
  slots: Record<string, AskReadSlot>;
  required?: string[];
}
export interface AskReadTurn {
  question: string;
  entry: string | null;
}
export interface AskReadInput {
  question: string;
  turns: AskReadTurn[];
  /** Jakarta, `YYYY-MM-DD`. */
  today: string;
  catalogue: AskReadEntry[];
}

export type AskReadResult =
  | { entry: string; slots: Record<string, unknown> }
  | { notUnderstood: true }
  | { fallback: true; reason: "not_configured" | "quota" | "timeout" | "error" };

const NOT_UNDERSTOOD = "not_understood";
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

const LIMITS = { question: 500, turns: 6, entries: 40, text: 600 };

/** The input as sent by the browser, checked and cut to size; null when it is not Ask's shape. */
export function parseAskReadInput(body: unknown): AskReadInput | null {
  if (!body || typeof body !== "object") return null;
  const b = body as Record<string, unknown>;
  if (typeof b.question !== "string" || !b.question.trim()) return null;
  if (typeof b.today !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(b.today)) return null;
  if (!Array.isArray(b.catalogue) || b.catalogue.length === 0 || b.catalogue.length > LIMITS.entries) return null;
  const catalogue: AskReadEntry[] = [];
  for (const raw of b.catalogue) {
    const e = raw as Record<string, unknown>;
    if (typeof e?.name !== "string" || !/^[a-z_]{2,40}$/.test(e.name) || e.name === NOT_UNDERSTOOD) return null;
    if (typeof e.description !== "string") return null;
    const slots: Record<string, AskReadSlot> = {};
    for (const [key, s] of Object.entries((e.slots ?? {}) as Record<string, Record<string, unknown>>)) {
      if (!/^[a-z_]{1,20}$/.test(key) || (s?.type !== "string" && s?.type !== "boolean")) return null;
      slots[key] = {
        type: s.type,
        description: String(s.description ?? "").slice(0, LIMITS.text),
        ...(Array.isArray(s.enum) && { enum: s.enum.map(String).slice(0, 10) }),
      };
    }
    const required = Array.isArray(e.required) ? e.required.map(String).filter((r) => r in slots) : [];
    catalogue.push({ name: e.name, description: e.description.slice(0, LIMITS.text), slots, required });
  }
  const turns = (Array.isArray(b.turns) ? b.turns : [])
    .slice(-LIMITS.turns)
    .map((t) => t as Record<string, unknown>)
    .filter((t) => typeof t?.question === "string")
    .map((t) => ({ question: String(t.question).slice(0, LIMITS.question), entry: typeof t.entry === "string" ? t.entry : null }));
  return { question: b.question.slice(0, LIMITS.question), turns, today: b.today, catalogue };
}

const system = (today: string) => {
  const d = new Date(`${today}T00:00:00Z`);
  return [
    "You route questions typed by a Brazilian Jiu-Jitsu academy's admin into the admin panel's Ask box.",
    "Questions are in Indonesian, English or both, often casual ('gak', 'brp', 'kmrn', 'bln lalu').",
    "Call exactly one function: the answer that fits the question. You never answer the question yourself and never write a number.",
    "People appear only as codes like [MEMBER_1]; copy a code exactly into a member slot, never guess a name.",
    "Fill only slots the question gives; leave the rest out. Do not resolve periods into dates: rewrite them in standard Indonesian words.",
    `If nothing fits, or the question is not about the academy's admin work, call ${NOT_UNDERSTOOD}.`,
    `Today is ${DAYS[d.getUTCDay()]} ${today} (Asia/Jakarta). A week runs Monday to Sunday.`,
  ].join("\n");
};

/** The `generateContent` body for one question. */
export function geminiRequestBody(input: AskReadInput): Record<string, unknown> {
  const declarations: Record<string, unknown>[] = input.catalogue.map((e) => ({
    name: e.name,
    description: e.description,
    ...(Object.keys(e.slots).length > 0 && {
      parameters: {
        type: "OBJECT",
        properties: Object.fromEntries(
          Object.entries(e.slots).map(([k, s]) => [k, { type: s.type === "boolean" ? "BOOLEAN" : "STRING", description: s.description, ...(s.enum && { enum: s.enum }) }]),
        ),
        ...(e.required?.length && { required: e.required }),
      },
    }),
  }));
  declarations.push({ name: NOT_UNDERSTOOD, description: "The question fits no other function." });
  const earlier = input.turns.length
    ? `Earlier questions in this Ask box, oldest first (for follow-ups like "kalau minggu depan?"):\n${input.turns
        .map((t, i) => `${i + 1}. "${t.question}" → ${t.entry ?? "not understood"}`)
        .join("\n")}\n\nQuestion now: `
    : "";
  return {
    systemInstruction: { parts: [{ text: system(input.today) }] },
    contents: [{ role: "user", parts: [{ text: `${earlier}${input.question}` }] }],
    tools: [{ functionDeclarations: declarations }],
    toolConfig: { functionCallingConfig: { mode: "ANY" } },
  };
}

/** Reads Gemini's reply into Ask's result: the one function it called, if it is in the catalogue. */
export function readGeminiReply(reply: unknown, catalogue: AskReadEntry[]): AskReadResult {
  const parts = (reply as { candidates?: { content?: { parts?: { functionCall?: { name?: string; args?: unknown } }[] } }[] })
    ?.candidates?.[0]?.content?.parts ?? [];
  const call = parts.find((p) => p.functionCall)?.functionCall;
  if (!call?.name || call.name === NOT_UNDERSTOOD || !catalogue.some((e) => e.name === call.name)) return { notUnderstood: true };
  const args = call.args && typeof call.args === "object" ? (call.args as Record<string, unknown>) : {};
  return { entry: call.name, slots: args };
}

/** Calls Gemini once. Every failure is a fallback, never a throw: Ask then answers in mode sederhana. */
export async function callGemini(
  input: AskReadInput,
  opts: { apiKey: string | undefined; model?: string; fetchFn?: typeof fetch; timeoutMs?: number },
): Promise<AskReadResult> {
  if (!opts.apiKey) return { fallback: true, reason: "not_configured" };
  const model = opts.model || GEMINI_DEFAULT_MODEL;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), opts.timeoutMs ?? GEMINI_TIMEOUT_MS);
  try {
    const res = await (opts.fetchFn ?? fetch)(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": opts.apiKey },
        body: JSON.stringify(geminiRequestBody(input)),
        signal: controller.signal,
      },
    );
    if (res.status === 429) return { fallback: true, reason: "quota" };
    if (!res.ok) return { fallback: true, reason: "error" };
    return readGeminiReply(await res.json(), input.catalogue);
  } catch (e) {
    return { fallback: true, reason: (e as Error)?.name === "AbortError" ? "timeout" : "error" };
  } finally {
    clearTimeout(timer);
  }
}
