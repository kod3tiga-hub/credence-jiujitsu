import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { isValidAdminPath } from "../_shared/adminNavPaths.ts";
import { getCorsHeaders, withCors } from "../_shared/cors.ts";
import { requireAdmin } from "../_shared/requireAdmin.ts";

// Origin comes from the SITE_URL secret; see _shared/cors.ts.
const corsHeaders = getCorsHeaders("PUT, OPTIONS");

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
    const { target_user_id, permissions: rawPermissions, is_active } = body;

    if (!target_user_id || typeof target_user_id !== "string") {
      return new Response(JSON.stringify({ error: "Invalid target_user_id" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Verify target exists in admin_managed_accounts
    const { data: target } = await adminClient
      .from("admin_managed_accounts" as any)
      .select("sequence_number, is_active")
      .eq("user_id", target_user_id)
      .single();

    if (!target) {
      return new Response(JSON.stringify({ error: "Target user not found" }), {
        status: 404,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Build update object
    const updates: any = {};

    if (typeof is_active === "boolean") {
      updates.is_active = is_active;
    }

    if (Array.isArray(rawPermissions)) {
      // Validate and filter permissions
      const safePermissions = rawPermissions.filter(p => isValidAdminPath(p));

      if (safePermissions.length === 0) {
        return new Response(JSON.stringify({ error: "At least one valid permission is required" }), {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      updates.permissions = safePermissions;
    }

    if (Object.keys(updates).length === 0) {
      return new Response(JSON.stringify({ error: "No updates provided" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Update admin_managed_accounts
    const { data: updated, error: updateError } = await adminClient
      .from("admin_managed_accounts" as any)
      .update(updates)
      .eq("user_id", target_user_id)
      .select("sequence_number, is_active")
      .single();

    if (updateError || !updated) {
      console.error("Update error:", updateError);
      return new Response(JSON.stringify({ error: "Failed to update account" }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Log to activity_logs
    const sequenceNumber = (updated as any).sequence_number;
    if (updates.permissions) {
      await adminClient.from("activity_logs").insert({
        user_id: user.id,
        // The By column: written with the service role, so the database cannot see who acted.
        actor_id: user.id,
        action: "updated_managed_admin_permissions",
        entity_type: "admin_managed_accounts",
        entity_id: target_user_id,
        details: {
          message: `Admin mengubah permission milik Admin -${sequenceNumber}`,
          happened_at: new Date().toISOString(),
        },
      });
    }

    if (typeof updates.is_active === "boolean") {
      const actionVerb = updates.is_active ? "mengaktifkan" : "menonaktifkan";
      await adminClient.from("activity_logs").insert({
        user_id: user.id,
        // The By column: written with the service role, so the database cannot see who acted.
        actor_id: user.id,
        action: updates.is_active ? "activated_managed_admin" : "deactivated_managed_admin",
        entity_type: "admin_managed_accounts",
        entity_id: target_user_id,
        details: {
          message: `Admin ${actionVerb} akun Admin -${sequenceNumber}`,
          happened_at: new Date().toISOString(),
        },
      });
    }

    return new Response(
      JSON.stringify({
        success: true,
        sequence_number: sequenceNumber,
        is_active: (updated as any).is_active,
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
