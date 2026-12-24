/**
 * Every admin-only edge function starts the same way: read the caller's JWT, resolve the
 * user, and require a `user_roles` row with role = 'admin'. A moderator is refused, and so is
 * an `admin_users`-only account (the frontend reads `user_roles` too).
 *
 * Usage:
 *   const auth = await requireAdmin(req);
 *   if (!auth.ok) return json({ error: auth.error }, auth.status);
 *   const { user, adminClient } = auth;
 */

import { createClient, type User } from "https://esm.sh/@supabase/supabase-js@2.89.0";

const createServiceClient = () =>
  createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

/** The service-role client: bypasses RLS, so only use it after the caller is verified. */
export type AdminClient = ReturnType<typeof createServiceClient>;

export type AdminCheck =
  | { ok: true; user: User; adminClient: AdminClient }
  | { ok: false; status: 401 | 403; error: string };

export async function requireAdmin(
  req: Request,
  options: { forbiddenMessage?: string } = {},
): Promise<AdminCheck> {
  const authHeader = req.headers.get("Authorization");
  if (!authHeader) return { ok: false, status: 401, error: "Unauthorized" };

  const anonClient = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!);
  const token = authHeader.replace("Bearer ", "");
  const { data: { user }, error: authError } = await anonClient.auth.getUser(token);
  if (authError || !user) return { ok: false, status: 401, error: "Unauthorized" };

  const adminClient = createServiceClient();
  const { data: roleRow } = await adminClient
    .from("user_roles")
    .select("role")
    .eq("user_id", user.id)
    .eq("role", "admin")
    .maybeSingle();
  if (!roleRow) return { ok: false, status: 403, error: options.forbiddenMessage ?? "Forbidden" };

  return { ok: true, user, adminClient };
}
