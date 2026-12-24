import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { getCorsHeaders, withCors } from "../_shared/cors.ts";
import { requireAdmin } from "../_shared/requireAdmin.ts";

// Origin comes from the SITE_URL secret; see _shared/cors.ts.
const corsHeaders = getCorsHeaders("POST, OPTIONS");

// Mirror of src/lib/passwordPolicy.ts (strongPasswordSchema) - same rule as create-coach-account.
const PASSWORD_MIN_LENGTH = 8;
const PASSWORD_MAX_LENGTH = 72;
const PASSWORD_SYMBOLS = "!@#$%^&*()_+-=[]{};'\\:\"|<>?,./`~";
const isStrongPassword = (v: string) =>
  v.length >= PASSWORD_MIN_LENGTH &&
  v.length <= PASSWORD_MAX_LENGTH &&
  /[a-z]/.test(v) &&
  /[A-Z]/.test(v) &&
  /[0-9]/.test(v) &&
  [...v].some((c) => PASSWORD_SYMBOLS.includes(c));
const PASSWORD_REQUIREMENT_MESSAGE =
  "Password must be at least 8 characters and include an uppercase letter, a lowercase letter, a number, and a symbol";

// Same generator shape as reset-member-password / create-coach-account: a random core plus a
// fixed suffix that guarantees the upper/lower/digit/symbol mix the password rule needs.
const TEMP_PASSWORD_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
function generateSecurePassword(): string {
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  const core = Array.from(bytes, (b) => TEMP_PASSWORD_CHARS[b % TEMP_PASSWORD_CHARS.length]).join("");
  return `${core}7aZ!`;
}

serve(withCors(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const auth = await requireAdmin(req);
    if (!auth.ok) {
      return new Response(JSON.stringify({ error: auth.error }), {
        status: auth.status,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    const { user, adminClient } = auth;

    const body = await req.json();
    const { target_user_id, new_password } = body;

    if (!target_user_id || typeof target_user_id !== "string") {
      return new Response(JSON.stringify({ error: "Invalid target_user_id" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Verify target exists in admin_managed_accounts and get sequence
    const { data: target } = await adminClient
      .from("admin_managed_accounts" as any)
      .select("sequence_number")
      .eq("user_id", target_user_id)
      .single();

    if (!target) {
      return new Response(JSON.stringify({ error: "Target user not found" }), {
        status: 404,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Determine password: auto-generate or use provided
    let passwordToSet: string;
    let shouldReturnPassword = false;

    if (new_password && typeof new_password === "string" && isStrongPassword(new_password)) {
      passwordToSet = new_password;
      shouldReturnPassword = false;
    } else if (!new_password) {
      passwordToSet = generateSecurePassword();
      shouldReturnPassword = true;
    } else {
      return new Response(JSON.stringify({ error: PASSWORD_REQUIREMENT_MESSAGE }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Update auth user password
    const { error: updateError } = await adminClient.auth.admin.updateUserById(
      target_user_id,
      { password: passwordToSet }
    );

    if (updateError) {
      console.error("Password update error:", updateError);
      return new Response(JSON.stringify({ error: "Failed to reset password" }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Log to activity_logs
    const sequenceNumber = (target as any).sequence_number;
    await adminClient.from("activity_logs").insert({
      user_id: user.id,
      // The By column: written with the service role, so the database cannot see who acted.
      actor_id: user.id,
      action: "reset_managed_admin_password",
      entity_type: "admin_managed_accounts",
      entity_id: target_user_id,
      details: {
        message: `Admin mereset password milik Admin -${sequenceNumber}`,
        happened_at: new Date().toISOString(),
      },
    });

    const response: any = { success: true };
    if (shouldReturnPassword) {
      response.new_password = passwordToSet;
    }

    return new Response(JSON.stringify(response), {
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (error) {
    console.error("Error:", error);
    return new Response(JSON.stringify({ error: "Internal server error" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
}));
