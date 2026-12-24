import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.89.0";
import { getCorsHeaders, withCors } from "../_shared/cors.ts";

// The partnership form on /work-with-us.
//
// Public: the visitor is not signed in, so `verify_jwt = false` (supabase/config.toml). What
// stands in for a login is the Turnstile token, checked here with TURNSTILE_SECRET_KEY, and a
// send limit of 5 per hour per connection. Only then is the row inserted, with the service role
// (`partnership_inquiries` has no INSERT policy). The staff alert "Partnership to Review" comes
// from the table's AFTER INSERT trigger.
//
// Secrets: TURNSTILE_SECRET_KEY - the secret of the site's Turnstile widget (locally, Cloudflare's
// always-pass test secret 1x0000000000000000000000000000000AA).
// Without it every send is refused: nothing is saved without a checked token.

const corsHeaders = getCorsHeaders("POST, OPTIONS");

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

const SEND_LIMIT = 5;
const SEND_WINDOW_SECONDS = 60 * 60;

const CAPTCHA_FAILED =
  "The security check could not be completed. Please refresh the page and try again.";
const TOO_MANY =
  "You have sent several messages in the last hour. Please wait a while, or message us on WhatsApp directly.";
const NOT_SET_UP =
  "The form can't be sent right now. Please message us on WhatsApp directly.";

const text = (value: unknown, max: number) =>
  typeof value === "string" ? value.trim().slice(0, max) : "";

/** The same rule as normalizeWhatsAppNumber() in src/lib/whatsapp.ts: Indonesian forms → 62…. */
function normalizePhone(phone: string): string | null {
  let digits = phone.replace(/\D/g, "");
  if (!digits) return null;
  if (digits.startsWith("00")) digits = digits.slice(2);
  if (digits.startsWith("0")) digits = `62${digits.slice(1)}`;
  else if (digits.startsWith("8")) digits = `62${digits}`;
  return digits.length >= 10 && digits.length <= 15 ? digits : null;
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** The caller's address, hashed: the send limit needs to recognise it, not to store it. */
async function connectionKey(req: Request): Promise<string> {
  const ip =
    req.headers.get("cf-connecting-ip") ??
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    req.headers.get("x-real-ip") ??
    "unknown";
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`partnership:${ip}`));
  const hex = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
  return `partnership:${hex.slice(0, 32)}`;
}

async function verifyTurnstile(secret: string, token: string, req: Request): Promise<boolean> {
  const form = new FormData();
  form.append("secret", secret);
  form.append("response", token);
  const ip = req.headers.get("cf-connecting-ip") ?? req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  if (ip) form.append("remoteip", ip);
  try {
    const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", { method: "POST", body: form });
    const outcome = await res.json();
    return outcome?.success === true;
  } catch (error) {
    console.error("Turnstile check failed:", error);
    return false;
  }
}

serve(withCors(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const secret = Deno.env.get("TURNSTILE_SECRET_KEY")?.trim();
  if (!secret) {
    console.error("TURNSTILE_SECRET_KEY is not set");
    return json({ error: NOT_SET_UP }, 503);
  }

  const body = await req.json().catch(() => ({}));
  const name = text(body?.name, 100);
  const brand = text(body?.brand, 120);
  const type = text(body?.partnership_type, 80);
  const phone = normalizePhone(text(body?.phone, 40));
  const email = text(body?.email, 254);
  const message = text(body?.message, 2000);
  const token = text(body?.captcha_token, 4096);

  // The form checks all of this first (partnershipInquirySchema); these answers only reach
  // someone who bypassed it.
  if (name.length < 2) return json({ error: "Type your name." }, 400);
  if (!type) return json({ error: "Choose what you would like to partner on." }, 400);
  if (!phone) return json({ error: "Type a WhatsApp number we can reach you on." }, 400);
  if (email && !EMAIL.test(email)) return json({ error: "Check the email address." }, 400);
  if (message.length < 10) return json({ error: "Tell us a little more in your message." }, 400);

  if (!token || !(await verifyTurnstile(secret, token, req))) {
    return json({ error: CAPTCHA_FAILED }, 403);
  }

  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

  const { data: allowed, error: limitError } = await admin.rpc("check_and_increment_rate_limit", {
    p_key: await connectionKey(req),
    p_max_requests: SEND_LIMIT,
    p_window_seconds: SEND_WINDOW_SECONDS,
  });
  if (limitError) {
    console.error("Send limit check failed:", limitError);
    return json({ error: NOT_SET_UP }, 500);
  }
  if (allowed === false) return json({ error: TOO_MANY }, 429);

  const { data: row, error: insertError } = await admin
    .from("partnership_inquiries")
    .insert({
      name,
      brand: brand || null,
      partnership_type: type,
      phone,
      email: email || null,
      message,
    })
    .select("id")
    .single();
  if (insertError || !row) {
    console.error("Inquiry insert failed:", insertError);
    return json({ error: NOT_SET_UP }, 500);
  }

  return json({ id: row.id });
}));
