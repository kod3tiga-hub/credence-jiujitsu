import { supabase } from "@/integrations/supabase/client";
import { reportActionDone, reportActionFailure } from "@/lib/failureLog";
import { failureResult } from "@/lib/failureMessage";
import { refuseWhileOffline } from "@/lib/offline";
import { divisionLabel, type CompetitionResult, type DivisionForm } from "@/lib/competitions";
import { memberCompetitionPayload, newDivisionPayload, type MemberCompetitionForm } from "@/lib/competing";
import { fetchMyCompetitionEntries } from "@/services/news/newsPortalQueries";

/**
 * The member's competition writes: *I'm competing*, *Add a competition*,
 * the athlete's own result and withdrawing a waiting entry. Each is an RPC that keeps the rules
 * (self or a verified child only, a waiting claim for staff to confirm, a result that counts only
 * once confirmed); nothing is sent offline, and a failure that is not our own refusal is logged.
 */

// `error` / `cause` are optional on success only because strictNullChecks is off: `!result.success` does not narrow.
type Result = { success: true; error?: never; cause?: never } | { success: false; error: string; cause?: unknown };
type AddResult = { success: true; id: string; error?: never; cause?: never } | { success: false; id?: never; error: string; cause?: unknown };

export interface ResultClaim {
  result: CompetitionResult | null;
  /** One photo for every result sent together (uploaded once), or a link to the official results. */
  proofFile?: File | null;
  proofUrl?: string;
}

/** Uploads a proof photo to the athlete's own folder of `competition-proofs`; returns `competition-proofs/<path>`. */
async function uploadProof(file: File, tag: string): Promise<string> {
  const { data: auth } = await supabase.auth.getUser();
  const uid = auth.user?.id;
  if (!uid) throw new Error("Sign in again, then try once more.");
  const ext = (file.name.split(".").pop() || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "") || "jpg";
  const path = `${uid}/${tag}-${Date.now()}.${ext}`;
  const { error } = await supabase.storage.from("competition-proofs").upload(path, file, { contentType: file.type || undefined, upsert: false });
  if (error) throw error;
  return `competition-proofs/${path}`;
}

async function sendResults(entryIds: string[], claim: ResultClaim): Promise<void> {
  if (!claim.result || entryIds.length === 0) return;
  const proofPath = claim.proofFile ? await uploadProof(claim.proofFile, entryIds[0]) : undefined;
  for (const entryId of entryIds) {
    const { error } = await supabase.rpc("member_set_competition_result", {
      p_entry_id: entryId,
      p_result: claim.result,
      p_proof_path: proofPath,
      p_proof_url: claim.proofUrl?.trim() || undefined,
    });
    if (error) throw error;
  }
}

/**
 * *I'm competing*: the athlete in the ticked divisions and, when it isn't listed, a new
 * one - all waiting for the academy. A result given in the same step is sent for each new entry.
 */
export async function claimCompetition({
  competitionId,
  memberId,
  divisionIds,
  newDivision,
  results,
}: {
  competitionId: string;
  memberId: string;
  divisionIds: string[];
  newDivision: DivisionForm | null;
  /** Per division id (`"new"` = the division added here). */
  results?: Record<string, ResultClaim>;
}): Promise<Result> {
  const target = `${competitionId}:${memberId}`;
  try {
    refuseWhileOffline("entry");
    const { error } = await supabase.rpc("member_claim_competition_entries", {
      p_competition_id: competitionId,
      p_member_id: memberId,
      p_division_ids: divisionIds,
      p_new_division: newDivision ? newDivisionPayload(newDivision) : undefined,
    });
    if (error) throw error;
    reportActionDone("portal.competition-claim", target);
  } catch (error) {
    reportActionFailure("portal.competition-claim", target, error);
    return failureResult(error, "Couldn't send your entry. Check Your entries, then try again.");
  }

  const wanted = Object.entries(results ?? {}).filter(([, r]) => r.result);
  if (wanted.length === 0) return { success: true };
  try {
    const entries = (await fetchMyCompetitionEntries()).filter((e) => e.competition_id === competitionId && e.member_id === memberId);
    const newLabel = newDivision ? divisionLabel(newDivision) : null;
    for (const [divisionKey, claim] of wanted) {
      const entry =
        divisionKey === "new"
          ? entries.find((e) => !divisionIds.includes(e.division_id) && e.division_label === newLabel)
          : entries.find((e) => e.division_id === divisionKey);
      if (entry) await sendResults([entry.entry_id], claim);
    }
    return { success: true };
  } catch (error) {
    reportActionFailure("portal.competition-result", target, error);
    return failureResult(error, "Your entry was sent, but the result wasn't. Add it from Your entries.");
  }
}

/** The athlete's own result for one entry: waiting for the academy, counted once confirmed. */
export async function setOwnResult(entryId: string, claim: ResultClaim): Promise<Result> {
  try {
    refuseWhileOffline("result");
    if (!claim.result) {
      const { error } = await supabase.rpc("member_set_competition_result", { p_entry_id: entryId, p_result: null as unknown as string });
      if (error) throw error;
    } else {
      await sendResults([entryId], claim);
    }
    reportActionDone("portal.competition-result", entryId);
    return { success: true };
  } catch (error) {
    reportActionFailure("portal.competition-result", entryId, error);
    return failureResult(error, "Couldn't send your result. Try again.");
  }
}

/** Withdraws a waiting entry; a confirmed one only the academy removes. */
export async function withdrawEntry(entryId: string): Promise<Result> {
  try {
    refuseWhileOffline("change");
    const { error } = await supabase.rpc("member_withdraw_competition_entry", { p_entry_id: entryId });
    if (error) throw error;
    reportActionDone("portal.competition-withdraw", entryId);
    return { success: true };
  } catch (error) {
    reportActionFailure("portal.competition-withdraw", entryId, error);
    return failureResult(error, "Couldn't withdraw the entry. Check Your entries, then try again.");
  }
}

/** *Add a competition*: waits for the academy to approve it or merge it into one already listed. */
export async function addCompetition(form: MemberCompetitionForm): Promise<AddResult> {
  try {
    refuseWhileOffline("competition");
    const { data, error } = await supabase.rpc("member_add_competition", { p_values: memberCompetitionPayload(form) as never });
    if (error) throw error;
    reportActionDone("portal.competition-add", form.name.trim());
    return { success: true, id: data as string };
  } catch (error) {
    reportActionFailure("portal.competition-add", form.name.trim(), error);
    return failureResult(error, "Couldn't add the competition. Search for it first — it may have been added — then try again.");
  }
}
