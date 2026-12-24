import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";
import { parseStoredLayout, type DashboardLayoutEntry } from "@/lib/dashboardLayout";
import { failureResult } from "@/lib/failureMessage";

/**
 * A staff account's own dashboard layout (`dashboard_layouts`, RLS: own row, staff only).
 * `null` = the default layout (no row, or reset to the default).
 */
export async function fetchDashboardLayout(userId: string): Promise<DashboardLayoutEntry[] | null> {
  const { data, error } = await supabase.from("dashboard_layouts").select("cards").eq("user_id", userId).maybeSingle();
  if (error) throw error;
  return parseStoredLayout(data?.cards);
}

export type DashboardLayoutSaveResult = { success: true; cause?: never } | { success: false; error: string; cause?: unknown };

/** Saves the layout; `null` saves "use the default" (Reset to default - the row is kept, never deleted). */
export async function saveDashboardLayout(
  userId: string,
  cards: readonly DashboardLayoutEntry[] | null,
): Promise<DashboardLayoutSaveResult> {
  const { error } = await supabase
    .from("dashboard_layouts")
    .upsert({ user_id: userId, cards: cards as unknown as Json }, { onConflict: "user_id" });
  if (error) return failureResult(error, "Couldn't save your dashboard.");
  return { success: true };
}

/**
 * The admin's default layout (`dashboard_default_layout`, one row, read by staff).
 * `null` = no default saved: today's layout from code.
 */
export async function fetchDefaultDashboardLayout(): Promise<DashboardLayoutEntry[] | null> {
  const { data, error } = await supabase.from("dashboard_default_layout").select("cards").eq("id", true).maybeSingle();
  if (error) throw error;
  return parseStoredLayout(data?.cards);
}

/**
 * **Make my layout the default** (admin only): saves `cards` as the default and as the admin's own
 * layout in one statement (`set_dashboard_default_layout`), so either both change or neither does.
 */
export async function saveDefaultDashboardLayout(cards: readonly DashboardLayoutEntry[]): Promise<DashboardLayoutSaveResult> {
  const { error } = await supabase.rpc("set_dashboard_default_layout", { p_cards: cards as unknown as Json });
  if (error) return failureResult(error, "Couldn't make your layout the default.");
  return { success: true };
}
