import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { getCorsHeaders, withCors } from "../_shared/cors.ts";
import { requireAdmin } from "../_shared/requireAdmin.ts";

// Reset a MEMBER's password.
//
// An account an admin created never had a password anyone knows - the importer sets a
// random one and shows it exactly once. This is the second chance: an admin can issue a
// new temporary password from the member's detail page and hand it over.
//
// Admin-only, and it refuses staff targets: an admin or moderator password is changed
// through Access Management, never through the member pages. It also refuses coach
// accounts (any `coaches.user_id` link) - a coach owns their password.

// Origin comes from the SITE_URL secret; see _shared/cors.ts.
const corsHeaders = getCorsHeaders("POST, OPTIONS");

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

// Look-alike characters (I l O 0 1) are left out: this gets read out loud or pasted
// into WhatsApp. The fixed tail satisfies the app's own rule (8+, upper, lower, digit, symbol).
const TEMP_PASSWORD_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
const generateTempPassword = () => {
  const bytes = new Uint8Array(10);
  crypto.getRandomValues(bytes);
  const core = Array.from(bytes, (b) => TEMP_PASSWORD_CHARS[b % TEMP_PASSWORD_CHARS.length]).join("");
  return `${core}7aZ!`;
};

serve(withCors(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const auth = await requireAdmin(req);
    if (!auth.ok) return json({ error: auth.error }, auth.status);
    const { user, adminClient } = auth;

    const body = await req.json().catch(() => ({}));
    const targetUserId = typeof body?.target_user_id === "string" ? body.target_user_id : "";
    const providedPassword = typeof body?.new_password === "string" ? body.new_password : "";

    if (!targetUserId) return json({ error: "Invalid target_user_id" }, 400);
    if (providedPassword && providedPassword.length < 8) {
      return json({ error: "Password must be at least 8 characters" }, 400);
    }

    // Target must be a real member, and must not be staff
    const { data: targetUser } = await adminClient
      .from("users")
      .select("id, full_name, email")
      .eq("id", targetUserId)
      .maybeSingle();
    if (!targetUser) return json({ error: "Member not found" }, 404);

    const { data: targetRoles } = await adminClient
      .from("user_roles")
      .select("role")
      .eq("user_id", targetUserId)
      .in("role", ["admin", "moderator"]);
    if ((targetRoles || []).length > 0) {
      return json(
        { error: "This account is staff — reset it from Access Management instead." },
        403,
      );
    }

    // A coach login is not a member account. The coach changes
    // their own password in Coach Profile or uses "Forgot password?" with the real address
    // the admin registered - an admin never resets it. Checked on `coaches.user_id`, the
    // profile link itself, not on the derived `coach` role, and regardless of `is_active`.
    const { data: coachProfile, error: coachLookupError } = await adminClient
      .from("coaches")
      .select("id")
      .eq("user_id", targetUserId)
      .maybeSingle();
    if (coachLookupError) {
      console.error("reset-member-password coach lookup error:", coachLookupError);
      return json({ error: "Could not verify the account type" }, 500);
    }
    if (coachProfile) {
      return json(
        { error: "This is a coach account — the coach resets it with “Forgot password?”." },
        403,
      );
    }

    const passwordToSet = providedPassword || generateTempPassword();
    const returnPassword = !providedPassword;

    const { error: updateError } = await adminClient.auth.admin.updateUserById(targetUserId, {
      password: passwordToSet,
    });
    if (updateError) {
      console.error("reset-member-password update error:", updateError);
      return json({ error: "Failed to reset password" }, 500);
    }

    await adminClient.from("activity_logs").insert({
      user_id: user.id,
      // The By column: written with the service role, so the database cannot see who acted.
      actor_id: user.id,
      action: "reset_member_password",
      entity_type: "users",
      entity_id: targetUserId,
      details: {
        message: `Admin reset the password of ${(targetUser as { full_name?: string | null }).full_name || (targetUser as { email?: string | null }).email}`,
        generated: returnPassword,
        happened_at: new Date().toISOString(),
      },
    });

    // The password is returned only when the server generated it, exactly once.
    return json(returnPassword ? { success: true, new_password: passwordToSet } : { success: true });
  } catch (error) {
    console.error("reset-member-password error:", error);
    return json({ error: "Internal server error" }, 500);
  }
}));
