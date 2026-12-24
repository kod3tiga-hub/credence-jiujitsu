/**
 * ask-read - Gemini reads an admin's Ask question.
 *
 * Takes `{ question, turns[], today, catalogue }`, all masked in the browser (no member name, phone or
 * email; askMasking.ts), and returns the catalogue entry Gemini chose with its slots, `{ notUnderstood }`,
 * or `{ fallback, reason }` when Gemini cannot be used - the browser then answers with the written
 * patterns (mode sederhana). Admins only (`requireAdmin`, moderators keep the patterns).
 *
 * **The gate is the secret**: without `GEMINI_API_KEY` every call returns
 * `{ fallback, reason: "not_configured" }` and Ask answers with the written patterns only.
 * Optional `GEMINI_MODEL` overrides the model (default in `_shared/askGeminiRequest.ts`).
 *
 * Nothing that contains the question is logged.
 */
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { getCorsHeaders, withCors } from "../_shared/cors.ts";
import { requireAdmin } from "../_shared/requireAdmin.ts";
import { callGemini, parseAskReadInput } from "../_shared/askGeminiRequest.ts";

const corsHeaders = getCorsHeaders("POST, OPTIONS");
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

serve(withCors(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const auth = await requireAdmin(req);
  if (!auth.ok) return json({ error: auth.error }, auth.status);

  const input = parseAskReadInput(await req.json().catch(() => null));
  if (!input) return json({ error: "Ask could not read this request." }, 400);

  const result = await callGemini(input, { apiKey: Deno.env.get("GEMINI_API_KEY"), model: Deno.env.get("GEMINI_MODEL") });
  if ("fallback" in result && result.reason !== "not_configured") {
    // Only the reason: never the question.
    console.warn(`ask-read fallback: ${result.reason}`);
  }
  return json(result);
}));
