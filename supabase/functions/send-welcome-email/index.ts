import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.89.0";
import { getCorsHeaders, withCors } from "../_shared/cors.ts";

// Welcome email for a new sign-up.
//
// Called by the database, not by a browser: trg_queue_welcome_email (AFTER INSERT on
// public.users - the row handle_new_user just wrote) POSTs
// { user_id } through pg_net. That trigger already skips coach accounts, admin-provisioned
// accounts (Add Member / Add Coach / Import - they get a temporary password instead) and
// placeholder-email imports, so by the time this function runs the row is a real sign-up
// (email or Google) that wants the email. This function then
//
//  1. claims the row - sets users.welcome_email_sent_at only if it is still NULL - so a
//     retried or duplicated call never sends twice;
//  2. reads the Welcome template from email_templates (template_type = 'welcome'), or
//     falls back to fixed copy if the admin hasn't customised one yet;
//  3. fills {name}/{email} placeholders and sends through Resend.
//
// It is deployed with verify_jwt = false because pg_net carries no user token - safe
// because the caller chooses nothing but an id; the recipient, content and "only once" rule
// all come from the database.
//
// Secrets (Dashboard → Edge Functions → Secrets):
//  RESEND_API_KEY   - without it the function does nothing (same shape as send-push)

const corsHeaders = getCorsHeaders("POST, OPTIONS");

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const DEFAULT_SUBJECT = "Welcome to Credence Jiu Jitsu!";
const DEFAULT_BODY =
  "Hi {name},\n\n" +
  "Welcome to the Credence family! We are excited to have you on the mats. Check your " +
  "schedule and book your first class today.\n\n" +
  "See you on the mats! OSS!\n\n" +
  "— Credence Jiu Jitsu";

function fillPlaceholders(text: string, vars: Record<string, string>): string {
  return text.replace(/\{(\w+)\}/g, (match, key) => vars[key] ?? match);
}

function toHtml(plainText: string): string {
  const escaped = plainText
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
  return `<div style="font-family:sans-serif;font-size:15px;line-height:1.6;color:#111">${escaped.replace(/\n/g, "<br/>")}</div>`;
}

serve(withCors(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const resendApiKey = Deno.env.get("RESEND_API_KEY")?.trim();
  if (!resendApiKey) return json({ skipped: "email is not configured" });

  let userId: unknown;
  try {
    ({ user_id: userId } = await req.json());
  } catch {
    return json({ error: "Invalid request" }, 400);
  }
  if (typeof userId !== "string" || !UUID.test(userId)) {
    return json({ error: "Invalid request" }, 400);
  }

  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

  const { data: claimed, error: claimError } = await db
    .from("users")
    .update({ welcome_email_sent_at: new Date().toISOString() })
    .eq("id", userId)
    .is("welcome_email_sent_at", null)
    .select("email, full_name");
  if (claimError) throw claimError;

  const user = claimed?.[0];
  if (!user?.email) return json({ skipped: "not pending" });

  const { data: template } = await db
    .from("email_templates")
    .select("subject, body")
    .eq("template_type", "welcome")
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();

  const vars = { name: (user.full_name ?? "").trim() || "there", email: user.email };
  const subject = fillPlaceholders(template?.subject?.trim() || DEFAULT_SUBJECT, vars);
  const bodyText = fillPlaceholders(template?.body?.trim() || DEFAULT_BODY, vars);

  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${resendApiKey}` },
    body: JSON.stringify({
      from: "Credence Jiu Jitsu <no-reply@credencejiujitsu.com>",
      to: [user.email],
      subject,
      html: toHtml(bodyText),
      text: bodyText,
    }),
  });

  if (!response.ok) {
    const result = await response.json().catch(() => ({}));
    console.error("Resend rejected the welcome email:", response.status, JSON.stringify(result));
    return json({ error: "Email provider error" }, 502);
  }

  return json({ sent: true });
}));
