import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.89.0";
import { getCorsHeaders, withCors } from "../_shared/cors.ts";
import { requireAdmin } from "../_shared/requireAdmin.ts";
import { buildRecapEmail, jakartaToday, monthBefore, type RecapFigures } from "../_shared/monthlyRecap.ts";

// The monthly recap email for the owner / Direktur Utama.
//
// Two callers:
//  - pg_cron, through public.queue_monthly_recap_email() on the 1st at 07:00 WIB, with an empty
//    body. It emails last month's recap to everyone in report_email_recipients. Deployed with
//    verify_jwt = false because pg_net carries no user token; that is safe because the caller
//    chooses nothing: the month, the recipients and the text all come from the database, it runs
//    only on the 1st (Jakarta), and notification_dispatch_log ('monthly_recap', 'YYYY-MM') lets
//    each month go out once.
//  - An admin's "Send a test to me" (Settings → Email Templates), with { test: true } and their
//    JWT: the same email for last month, to that admin only, marked [Test], never claimed.
//
// The figures come from monthly_recap_figures() (the Per Session Report's counting rules), the
// sentences from _shared/monthlyRecap.ts (mirrors reportInsights.ts), the frame from the
// email_templates row 'monthly_recap'. Sent through Resend like the payment emails.
//
// Secrets: RESEND_API_KEY (without it nothing is sent), SITE_URL (the base of the report link).

const corsHeaders = getCorsHeaders("POST, OPTIONS");

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

const PLACEHOLDER_DOMAIN = "@legacy.credence.local";

function escapeHtml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function toHtml(plainText: string): string {
  return `<div style="font-family:sans-serif;font-size:15px;line-height:1.6;color:#111">${escapeHtml(plainText).replace(/\n/g, "<br/>")}</div>`;
}

serve(withCors(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  let body: { test?: unknown } = {};
  try {
    const raw = await req.text();
    body = raw.trim() ? JSON.parse(raw) : {};
  } catch {
    return json({ error: "Invalid request" }, 400);
  }
  const isTest = body?.test === true;

  // A test needs an admin; the cron call needs nothing but the date.
  let testRecipient: { email: string; name: string } | null = null;
  if (isTest) {
    const auth = await requireAdmin(req, { forbiddenMessage: "Only an admin can send a test recap." });
    if (!auth.ok) return json({ error: auth.error }, auth.status);
    testRecipient = { email: auth.user.email ?? "", name: String(auth.user.user_metadata?.full_name ?? "") };
    if (!testRecipient.email) return json({ error: "Your account has no email address." }, 400);
  }

  const resendApiKey = Deno.env.get("RESEND_API_KEY")?.trim();
  if (!resendApiKey) {
    return isTest ? json({ error: "Email is not set up yet (RESEND_API_KEY)." }, 503) : json({ skipped: "email is not configured" });
  }

  const today = jakartaToday(new Date());
  if (!isTest && !today.endsWith("-01")) return json({ skipped: "only sent on the 1st" });

  const period = monthBefore(today);
  const previous = monthBefore(period.from);
  const ref = period.from.slice(0, 7);
  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

  // Who gets it: the saved list, or the admin asking for a test.
  let recipients: { email: string; name: string }[];
  if (testRecipient) {
    recipients = [testRecipient];
  } else {
    const { data, error } = await db.from("report_email_recipients").select("email, name").order("created_at");
    if (error) throw error;
    recipients = (data ?? [])
      .map((r) => ({ email: String(r.email ?? "").trim(), name: String(r.name ?? "") }))
      .filter((r) => r.email && !r.email.toLowerCase().endsWith(PLACEHOLDER_DOMAIN));
    if (recipients.length === 0) return json({ skipped: "no recipients" });

    // Once per month: claim it before sending.
    const { data: claimed, error: claimError } = await db
      .from("notification_dispatch_log")
      .upsert({ kind: "monthly_recap", ref }, { onConflict: "kind,ref", ignoreDuplicates: true })
      .select("ref");
    if (claimError) throw claimError;
    if (!claimed || claimed.length === 0) return json({ skipped: "already sent" });
  }

  const releaseClaim = async () => {
    if (!isTest) await db.from("notification_dispatch_log").delete().eq("kind", "monthly_recap").eq("ref", ref);
  };

  try {
    const [cur, prev, template] = await Promise.all([
      db.rpc("monthly_recap_figures", { p_from: period.from, p_to: period.to }),
      db.rpc("monthly_recap_figures", { p_from: previous.from, p_to: previous.to }),
      db.from("email_templates")
        .select("subject, body")
        .eq("template_type", "monthly_recap")
        .order("created_at", { ascending: true })
        .limit(1)
        .maybeSingle(),
    ]);
    if (cur.error) throw cur.error;
    if (prev.error) throw prev.error;

    const site = (Deno.env.get("SITE_URL") || "https://www.credencejiujitsu.com").replace(/\/+$/, "");
    let sent = 0;
    for (const r of recipients) {
      const email = buildRecapEmail({
        period,
        current: cur.data as RecapFigures,
        previous: prev.data as RecapFigures,
        site,
        name: r.name.split(/\s+/)[0] ?? "",
        subject: template.data?.subject,
        body: template.data?.body,
      });
      const response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${resendApiKey}` },
        body: JSON.stringify({
          from: "Credence Jiu Jitsu <no-reply@credencejiujitsu.com>",
          to: [r.email],
          subject: isTest ? `[Test] ${email.subject}` : email.subject,
          html: toHtml(email.text),
          text: email.text,
        }),
      });
      if (response.ok) {
        sent++;
      } else {
        const result = await response.json().catch(() => ({}));
        console.error("Resend rejected the monthly recap:", response.status, JSON.stringify(result));
      }
    }

    // Nothing went out: free the month so the next call can try again.
    if (sent === 0) {
      await releaseClaim();
      return json({ error: "Email provider error" }, 502);
    }
    return json({ sent, month: ref });
  } catch (err) {
    await releaseClaim();
    throw err;
  }
}));
