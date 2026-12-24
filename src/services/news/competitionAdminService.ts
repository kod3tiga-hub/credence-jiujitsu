import { supabase } from "@/integrations/supabase/client";
import { failureResult } from "@/lib/failureMessage";
import { fetchAllPages } from "@/lib/supabasePaging";
import type { CompetitionRecord } from "@/lib/newsItems";
import type { CompetitionDivision, CompetitionEntryRow, CompetitionResult, DivisionForm } from "@/lib/competitions";

/**
 * Admin → News & Events, competitions. Staff read `competitions` and
 * `competition_divisions` directly (admin, or a moderator whose grant covers `/admin/news`); the
 * athletes come through `admin_competition_entries`, which carries their names (a moderator with
 * only this page cannot read `members`). Every write is an RPC, which keeps the rules; deleting
 * and removing are admin only.
 */

export const COMPETITIONS_KEY = ["admin", "competitions"] as const;
export const competitionDivisionsKey = (id: string) => ["admin", "competition-divisions", id] as const;
/** `null` = every competition (the Competition record). */
export const competitionEntriesKey = (id: string | null) => ["admin", "competition-entries", id ?? "all"] as const;
export const memberCompetitionsKey = (memberId: string) => ["admin", "member-competitions", memberId] as const;

type Result = { success: true; error?: never } | { success: false; error: string; cause?: unknown };

export interface CompetitionListRow extends CompetitionRecord {
  origin: string;
  approval: string;
  merged_into: string | null;
  created_at: string;
  /** Its News & Events item, when it has one (a member-added competition has none). */
  items: { id: string; title: string; status: string }[];
  entries: { count: number }[];
}

export async function fetchCompetitions(): Promise<CompetitionListRow[]> {
  const rows = await fetchAllPages((from, to) =>
    supabase
      .from("competitions")
      .select("*, items:news_items(id, title, status), entries:competition_entries(count)")
      .order("starts_on", { ascending: false })
      .order("id")
      .range(from, to),
  );
  return (rows as unknown as CompetitionListRow[]).map((r) => ({ ...r, items: r.items ?? [], entries: r.entries ?? [] }));
}

export async function fetchCompetitionDivisions(competitionId: string): Promise<CompetitionDivision[]> {
  const { data, error } = await supabase
    .from("competition_divisions")
    .select("id, competition_id, format, belt, age_group, weight_class, origin, approval, merged_into, created_at")
    .eq("competition_id", competitionId)
    .order("created_at");
  if (error) throw error;
  return (data ?? []) as CompetitionDivision[];
}

/** One competition's entries, one person's (`memberId`), or every entry (both null). */
export async function fetchCompetitionEntries(competitionId: string | null, memberId: string | null = null): Promise<CompetitionEntryRow[]> {
  const args = { ...(competitionId ? { p_competition_id: competitionId } : {}), ...(memberId ? { p_member_id: memberId } : {}) };
  const rows = await fetchAllPages((from, to) =>
    supabase.rpc("admin_competition_entries", args).order("starts_on", { ascending: false }).order("entry_id").range(from, to),
  );
  return rows as CompetitionEntryRow[];
}

// Competition

/** Changes a competition with no item (a member-added one); a competition item saves through its editor. */
export async function saveCompetition(id: string, values: Record<string, unknown>): Promise<Result> {
  const { error } = await supabase.rpc("admin_save_competition", { p_id: id, p_values: values as never });
  if (error) return failureResult(error, "Couldn't save the competition.");
  return { success: true };
}

/** A member-added competition: approve it, or merge it into an approved one (its athletes move over). */
export async function reviewCompetition(id: string, action: "approve" | "merge", mergeInto?: string): Promise<Result> {
  const { error } = await supabase.rpc("admin_review_competition", { p_id: id, p_action: action, p_merge_into: mergeInto });
  if (error) return failureResult(error, action === "merge" ? "Couldn't merge the competition." : "Couldn't approve the competition.");
  return { success: true };
}

/** Admin only, and only a competition with no item and no athletes. */
export async function deleteCompetition(id: string): Promise<Result> {
  const { error } = await supabase.rpc("admin_delete_competition", { p_id: id });
  if (error) return failureResult(error, "Couldn't delete the competition.");
  return { success: true };
}

// Divisions

export async function saveDivision(id: string | null, competitionId: string, form: DivisionForm): Promise<Result> {
  const { error } = await supabase.rpc("admin_save_competition_division", {
    p_id: id as string,
    p_competition_id: competitionId,
    p_values: {
      format: form.format,
      belt: form.belt,
      age_group: form.age_group.trim(),
      weight_class: form.weight_class.trim(),
    },
  });
  if (error) return failureResult(error, "Couldn't save the division.");
  return { success: true };
}

export async function reviewDivision(id: string, action: "approve" | "merge", mergeInto?: string): Promise<Result> {
  const { error } = await supabase.rpc("admin_review_competition_division", { p_id: id, p_action: action, p_merge_into: mergeInto });
  if (error) return failureResult(error, action === "merge" ? "Couldn't merge the division." : "Couldn't approve the division.");
  return { success: true };
}

/** Admin only, and only a division nobody is entered in. */
export async function deleteDivision(id: string): Promise<Result> {
  const { error } = await supabase.rpc("admin_delete_competition_division", { p_id: id });
  if (error) return failureResult(error, "Couldn't delete the division.");
  return { success: true };
}

// Athletes and results

/** Staff add athletes directly (confirmed at once), one entry per division ticked. */
export async function addAthlete(competitionId: string, divisionIds: string[], memberId: string): Promise<Result> {
  for (const divisionId of divisionIds) {
    const { error } = await supabase.rpc("admin_add_competition_entry", {
      p_competition_id: competitionId,
      p_division_id: divisionId,
      p_member_id: memberId,
    });
    if (error) return failureResult(error, "Couldn't add the athlete.");
  }
  return { success: true };
}

export async function decideEntry(entryId: string, decision: "confirmed" | "declined", reason?: string): Promise<Result> {
  const { error } = await supabase.rpc("admin_decide_competition_entry", {
    p_entry_id: entryId,
    p_decision: decision,
    p_reason: reason?.trim() || undefined,
  });
  if (error) return failureResult(error, decision === "confirmed" ? "Couldn't confirm the athlete." : "Couldn't decline the claim.");
  return { success: true };
}

/**
 * Sets, corrects or confirms a result (null clears it). A new proof photo is uploaded first to the
 * staff member's own folder of the private `competition-proofs` bucket; a link replaces the old one.
 */
export async function setResult(
  entryId: string,
  result: CompetitionResult | null,
  proof: { file?: File | null; url?: string } = {},
): Promise<Result> {
  let proofPath: string | undefined;
  if (proof.file) {
    const { data: auth } = await supabase.auth.getUser();
    const uid = auth.user?.id;
    if (!uid) return { success: false, error: "Sign in again, then try once more." };
    const ext = (proof.file.name.split(".").pop() || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "") || "jpg";
    const path = `${uid}/${entryId}-${Date.now()}.${ext}`;
    const { error: uploadError } = await supabase.storage
      .from("competition-proofs")
      .upload(path, proof.file, { contentType: proof.file.type || undefined, upsert: false });
    if (uploadError) return failureResult(uploadError, "Couldn't upload the proof photo.");
    proofPath = `competition-proofs/${path}`;
  }
  const { error } = await supabase.rpc("admin_set_competition_result", {
    p_entry_id: entryId,
    p_result: result as string,
    p_proof_path: proofPath,
    p_proof_url: proof.url?.trim() || undefined,
  });
  if (error) return failureResult(error, "Couldn't save the result.");
  return { success: true };
}

/** Admin only: a moderator declines a waiting claim instead. */
export async function removeEntry(entryId: string): Promise<Result> {
  const { error } = await supabase.rpc("admin_remove_competition_entry", { p_entry_id: entryId });
  if (error) return failureResult(error, "Couldn't remove the athlete.");
  return { success: true };
}
