import { supabase } from "@/integrations/supabase/client";
import type { ActorInfo, ActorRole } from "@/lib/activityLog";

const ROLES: readonly ActorRole[] = ["admin", "moderator", "coach", "member"];
const CHUNK = 200;

/**
 * Name and role of every account in the **By** column (`activity_log_actors`). The function answers
 * only an admin or a moderator holding the Activity Log grant;
 * anyone else gets an empty map, and a row then reads "Unknown account".
 */
export async function fetchActivityActors(ids: Iterable<string | null | undefined>): Promise<Map<string, ActorInfo>> {
  const unique = [...new Set([...ids].filter((id): id is string => !!id))];
  const actors = new Map<string, ActorInfo>();
  for (let i = 0; i < unique.length; i += CHUNK) {
    const { data, error } = await supabase.rpc("activity_log_actors", { p_ids: unique.slice(i, i + CHUNK) });
    if (error) throw error;
    for (const row of data ?? []) {
      const role = ROLES.includes(row.role as ActorRole) ? (row.role as ActorRole) : "member";
      actors.set(row.id, { name: row.full_name || "Unknown account", role });
    }
  }
  return actors;
}
