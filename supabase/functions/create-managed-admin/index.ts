import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { isValidAdminPath } from "../_shared/adminNavPaths.ts";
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
    const { full_name, email, password, is_active, permissions: rawPermissions } = body;

    // Server-side input validation
    if (!full_name || typeof full_name !== "string" || full_name.trim().length === 0) {
      return new Response(JSON.stringify({ error: "Invalid full_name" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (!email || typeof email !== "string" || !email.includes("@")) {
      return new Response(JSON.stringify({ error: "Invalid email format" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (!password || typeof password !== "string" || !isStrongPassword(password)) {
      return new Response(JSON.stringify({ error: PASSWORD_REQUIREMENT_MESSAGE }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Validate and filter permissions
    const safePermissions = Array.isArray(rawPermissions)
      ? rawPermissions.filter(p => isValidAdminPath(p))
      : [];

    if (safePermissions.length === 0) {
      return new Response(JSON.stringify({ error: "At least one valid permission is required" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Create auth user
    const { data: authData, error: createError } = await adminClient.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name },
      // Service-role only: lets handle_new_user admit a staff account while
      // Site Settings → Allow New Registrations is off.
      app_metadata: { provisioned_by: "admin" },
    });

    if (createError || !authData.user) {
      console.error("Auth creation error:", createError);
      return new Response(JSON.stringify({ error: "Failed to create user account" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const newUserId = authData.user.id;

    // Insert user_roles for moderator
    const { error: roleError } = await adminClient
      .from("user_roles")
      .insert({ user_id: newUserId, role: "moderator" });

    if (roleError) {
      console.error("Role insert error:", roleError);
      return new Response(JSON.stringify({ error: "Failed to assign role" }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Insert admin_managed_accounts (sequence_number is auto-assigned by SERIAL)
    const { data: managedAccount, error: accountError } = await adminClient
      .from("admin_managed_accounts" as any)
      .insert({
        user_id: newUserId,
        is_active,
        permissions: safePermissions,
        created_by: user.id,
      })
      .select("sequence_number")
      .single();

    if (accountError || !managedAccount) {
      console.error("Account insert error:", accountError);
      return new Response(JSON.stringify({ error: "Failed to create managed account" }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Log to activity_logs
    const sequenceNumber = (managedAccount as any).sequence_number;
    await adminClient.from("activity_logs").insert({
      user_id: user.id,
      // The By column: written with the service role, so the database cannot see who acted.
      actor_id: user.id,
      action: "created_managed_admin",
      entity_type: "admin_managed_accounts",
      entity_id: newUserId,
      details: {
        message: `Admin membuat akun ${full_name} (Admin -${sequenceNumber})`,
        happened_at: new Date().toISOString(),
      },
    });

    return new Response(
      JSON.stringify({
        user_id: newUserId,
        sequence_number: sequenceNumber,
        label: `Admin -${sequenceNumber}`,
      }),
      {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      }
    );
  } catch (error) {
    console.error("Error:", error);
    return new Response(JSON.stringify({ error: "Internal server error" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
}));
