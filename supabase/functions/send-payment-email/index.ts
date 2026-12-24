import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.89.0";
import { getCorsHeaders, withCors } from "../_shared/cors.ts";

// Email for the invoice-based payment flow.
//
// Called by the database, not by a browser: trg_queue_notification_email POSTs
// { notification_id } through pg_net after a `notifications` row whose producer set
// `email_kind`:
//
//  member:  invoice_created · payment_approved · payment_denied · invoice_cancelled
//  staff:   payment_submitted_admin · payment_resubmitted_admin
//
// A notification the member switched off in Notification Settings is dropped before insert
// (trg_apply_notification_prefs), so it never reaches this function either. This function
//
//  1. claims the row - sets notifications.email_sent_at only if it is still NULL and the row is
//     recent - so a retried or duplicated call never sends twice;
//  2. reads the recipient's address and name from public.users (a placeholder import address
//     has no inbox and is skipped);
//  3. reads the frame from email_templates (template_type = email_kind, editable in
//     Admin → Settings → Email Templates), fills {name} {title} {message} {link}, and sends
//     through Resend. The wording itself is the notification's, which admins edit in
//     Auto Notifications - so email and in-app always say the same thing.
//
// Deployed with verify_jwt = false because pg_net carries no user token. That is safe because
// the caller chooses nothing but an id: recipient, content and the "only once" rule all come
// from the database.
//
// Secrets (Dashboard → Edge Functions → Secrets):
//  RESEND_API_KEY - without it the function does nothing (same shape as send-welcome-email)
//  SITE_URL       - already set; the base of the link in the email

const corsHeaders = getCorsHeaders("POST, OPTIONS");

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// An email that arrives much later than its notification is noise, not news.
const MAX_AGE_MS = 30 * 60 * 1000;
const PLACEHOLDER_DOMAIN = "@legacy.credence.local";

const DEFAULT_BODY = "Hi {name},\n\n{message}\n\nOpen it here: {link}\n\n— Credence Jiu Jitsu";

function fillPlaceholders(text: string, vars: Record<string, string>): string {
  return text.replace(/\{(\w+)\}/g, (match, key) => vars[key] ?? match);
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function toHtml(plainText: string): string {
  return `<div style="font-family:sans-serif;font-size:15px;line-height:1.6;color:#111">${escapeHtml(plainText).replace(/\n/g, "<br/>")}</div>`;
}

/** Only an in-app path becomes a link; anything else opens the site root. */
function linkFor(site: string, linkTo: string | null): string {
  if (linkTo && linkTo.startsWith("/") && !linkTo.startsWith("//")) return `${site}${linkTo}`;
  return `${site}/`;
}

serve(withCors(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const resendApiKey = Deno.env.get("RESEND_API_KEY")?.trim();
  if (!resendApiKey) return json({ skipped: "email is not configured" });

  let notificationId: unknown;
  try {
    ({ notification_id: notificationId } = await req.json());
  } catch {
    return json({ error: "Invalid request" }, 400);
  }
  if (typeof notificationId !== "string" || !UUID.test(notificationId)) {
    return json({ error: "Invalid request" }, 400);
  }

  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

  const { data: claimed, error: claimError } = await db
    .from("notifications")
    .update({ email_sent_at: new Date().toISOString() })
    .eq("id", notificationId)
    .is("email_sent_at", null)
    .not("email_kind", "is", null)
    .gte("created_at", new Date(Date.now() - MAX_AGE_MS).toISOString())
    .select("user_id, title, message, link_to, email_kind");
  if (claimError) throw claimError;

  const notification = claimed?.[0];
  if (!notification) return json({ skipped: "not pending" });

  const { data: user, error: userError } = await db
    .from("users")
    .select("email, full_name")
    .eq("id", notification.user_id)
    .maybeSingle();
  if (userError) throw userError;
  if (!user?.email || user.email.toLowerCase().endsWith(PLACEHOLDER_DOMAIN)) {
    return json({ skipped: "no inbox" });
  }

  const { data: template } = await db
    .from("email_templates")
    .select("subject, body")
    .eq("template_type", notification.email_kind)
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();

  const site = (Deno.env.get("SITE_URL") || "https://www.credencejiujitsu.com").replace(/\/+$/, "");
  const vars = {
    name: (user.full_name ?? "").trim().split(/\s+/)[0] || "there",
    title: notification.title ?? "",
    message: notification.message ?? "",
    link: linkFor(site, notification.link_to),
    email: user.email,
  };
  const subject = fillPlaceholders(template?.subject?.trim() || "{title}", vars);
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
    console.error("Resend rejected the payment email:", response.status, JSON.stringify(result));
    return json({ error: "Email provider error" }, 502);
  }

  return json({ sent: true });
}));
