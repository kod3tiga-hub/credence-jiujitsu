import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { getCorsHeaders, withCors } from "../_shared/cors.ts";
import { requireAdmin } from "../_shared/requireAdmin.ts";

// Origin comes from the SITE_URL secret; see _shared/cors.ts.
const corsHeaders = getCorsHeaders("GET, OPTIONS");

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
    const { adminClient } = auth;

    // Fetch managed accounts with related user data
    const { data: accounts, error } = await adminClient
      .from("admin_managed_accounts")
      .select(
        `id,
        user_id,
        sequence_number,
        is_active,
        permissions,
        last_login_at,
        created_at,
        users!inner(full_name, email)`
      )
      .order("sequence_number", { ascending: true });

    if (error) throw error;

    // Transform response to flatten user data
    const transformed = (accounts || []).map((account: any) => ({
      id: account.id,
      user_id: account.user_id,
      sequence_number: account.sequence_number,
      full_name: account.users?.full_name || "",
      email: account.users?.email || "",
      is_active: account.is_active,
      permissions: account.permissions || [],
      last_login_at: account.last_login_at,
      created_at: account.created_at,
    }));

    return new Response(JSON.stringify({ accounts: transformed }), {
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
