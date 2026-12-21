import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.89.0";
import { getCorsHeaders, withCors } from "../_shared/cors.ts";

// Web push for one in-app notification.
//
// Called by the database, not by a browser: trg_queue_push_notification POSTs
// { notification_id } through pg_net after a `notifications` row is
// committed for an account that has a push device. This function then
//
//  1. claims the row - sets push_sent_at only if it is still NULL and the row is recent -
//     so every notification is pushed at most once, however often it is called;
//  2. reads the recipient's devices from push_subscriptions (registered by the account
//     itself through register_push_subscription, never by a browser-chosen id);
//  3. sends title + message + link to OneSignal, and forgets devices OneSignal rejects.
//
// It is deployed with verify_jwt = false because pg_net carries no user token. That is safe
// because the caller chooses nothing but an id: the content, the recipients and the
// "only once" rule all come from the database, so a stray call can at most push a
// notification that was about to be pushed anyway.
//
// Secrets (Dashboard → Edge Functions → Secrets):
//  ONESIGNAL_APP_ID, ONESIGNAL_REST_API_KEY   - without them the function does nothing
//  SITE_URL                                   - already set; the base of every link

const corsHeaders = getCorsHeaders("POST, OPTIONS");

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// A push that arrives much later than its notification is noise, not news.
const MAX_AGE_MS = 15 * 60 * 1000;
const MAX_MESSAGE_CHARS = 400;

/** Only an in-app path becomes a link; anything else opens the site root. */
function linkFor(site: string, linkTo: string | null): string {
  if (linkTo && linkTo.startsWith("/") && !linkTo.startsWith("//")) return `${site}${linkTo}`;
  return `${site}/`;
}

serve(withCors(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const appId = Deno.env.get("ONESIGNAL_APP_ID")?.trim();
  const apiKey = Deno.env.get("ONESIGNAL_REST_API_KEY")?.trim();
  if (!appId || !apiKey) return json({ skipped: "push is not configured" });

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
    .update({ push_sent_at: new Date().toISOString() })
    .eq("id", notificationId)
    .is("push_sent_at", null)
    .gte("created_at", new Date(Date.now() - MAX_AGE_MS).toISOString())
    .select("user_id, title, message, link_to");
  if (claimError) throw claimError;

  const notification = claimed?.[0];
  if (!notification) return json({ skipped: "not pending" });

  const { data: devices, error: devicesError } = await db
    .from("push_subscriptions")
    .select("subscription_id")
    .eq("user_id", notification.user_id);
  if (devicesError) throw devicesError;

  const subscriptionIds = (devices ?? []).map((d) => d.subscription_id as string);
  if (subscriptionIds.length === 0) return json({ skipped: "no devices" });

  const site = (Deno.env.get("SITE_URL") ?? "https://www.credencejiujitsu.com").trim().replace(/\/+$/, "");
  const title = (notification.title ?? "").trim() || "Credence Jiu Jitsu";
  const rawMessage = (notification.message ?? "").trim() || title;
  const message = rawMessage.length > MAX_MESSAGE_CHARS
    ? `${rawMessage.slice(0, MAX_MESSAGE_CHARS - 1)}…`
    : rawMessage;

  const response = await fetch("https://api.onesignal.com/notifications?c=push", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Key ${apiKey}` },
    body: JSON.stringify({
      app_id: appId,
      target_channel: "push",
      include_subscription_ids: subscriptionIds,
      headings: { en: title },
      contents: { en: message },
      web_url: linkFor(site, notification.link_to),
      chrome_web_icon: `${site}/icon-192.png`,
    }),
  });
  const result = await response.json().catch(() => ({}));

  // Devices that unsubscribed or were reset: stop sending to them.
  const invalid: string[] = [
    ...(result?.errors?.invalid_player_ids ?? []),
    ...(result?.errors?.invalid_subscription_ids ?? []),
  ];
  if (invalid.length > 0) {
    await db.from("push_subscriptions").delete().in("subscription_id", invalid);
  }

  if (!response.ok) {
    console.error("OneSignal rejected the push:", response.status, JSON.stringify(result));
    return json({ error: "Push provider error" }, 502);
  }
  return json({ sent: subscriptionIds.length - invalid.length });
}));
