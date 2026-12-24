import { supabase } from "@/integrations/supabase/client";
import { isOffline, offlineMessage } from "@/lib/offline";
import { parseTrainingStatus, type TrainingStatus } from "@/lib/trainingGate";

/**
 * Signed waivers. A signature is written only by the database -
 * `sign_waiver` on the person's own device (themself, a child they added, or both in one call) and
 * `staff_sign_waiver` at the front desk - which also records the terms / training_waiver / media
 * consents at the version. A drawn signature is uploaded first, as a PNG, into the private bucket
 * `waiver-signatures` under the uploader's own folder; it is read back only through a short-lived
 * signed URL (`useWaiverSignatureUrl`).
 */

export const WAIVER_BUCKET = "waiver-signatures";

/** A drawn signature (a PNG of the pad) or a typed full name. */
export type SignatureMark = { kind: "drawn"; png: Blob } | { kind: "typed"; name: string };

export interface SignWaiverInput {
  /** The members the waiver covers: the signer's own row and/or children they added. */
  memberIds: string[];
  mark: SignatureMark;
  /** The signer's full name as printed on the signed copy. */
  signerName: string;
  /** SHA-256 of the exact text shown (`useWaiverDocument().textHash`). */
  textHash: string;
}

export type SignWaiverResult =
  | { success: true; version: string; signed: number; error?: never }
  | { success: false; error: string };

export interface WaiverSignature {
  id: string;
  member_id: string;
  signer_account_id: string;
  waiver_version: string;
  kind: "drawn" | "typed";
  image_path: string | null;
  typed_name: string | null;
  signer_name: string;
  text_hash: string;
  signed_at: string;
  ip_address: string | null;
  user_agent: string | null;
  assisted_by: string | null;
}

/** The database's own refusals, shown as they are; anything else becomes SIGN_FAILED. */
const KNOWN_REFUSALS = [
  "Please sign in to sign the waiver.",
  "Choose who this waiver is for.",
  "Draw your signature or type your full name.",
  "Type your full name (2–100 characters).",
  "The waiver text could not be confirmed. Reload the page and sign again.",
  "Your signature did not upload. Try again.",
  "You can sign only for yourself or a child you added.",
  "Only staff who may open Members can do this.",
  "Choose who is signing.",
] as const;

export const SIGN_FAILED = "Your signature wasn't saved. Check your connection and try again.";

function refusalText(error: { message?: string } | null): string {
  const message = String(error?.message ?? "");
  return (KNOWN_REFUSALS as readonly string[]).includes(message) ? message : SIGN_FAILED;
}

const userAgent = () => (typeof navigator !== "undefined" ? navigator.userAgent.slice(0, 500) : null);

/** Uploads a drawn signature into `<folder>/<random>.png`; returns the stored `waiver-signatures/<path>`. */
async function uploadDrawn(folder: string, png: Blob): Promise<string> {
  const path = `${folder}/${crypto.randomUUID()}.png`;
  const { error } = await supabase.storage.from(WAIVER_BUCKET).upload(path, png, { contentType: "image/png", upsert: false });
  if (error) throw error;
  return `${WAIVER_BUCKET}/${path}`;
}

async function markValue(uploaderId: string, mark: SignatureMark): Promise<string> {
  return mark.kind === "drawn" ? uploadDrawn(uploaderId, mark.png) : mark.name.trim();
}

function signed(data: unknown): SignWaiverResult {
  const r = (data ?? {}) as { waiver_version?: string; signed?: number };
  return { success: true, version: String(r.waiver_version ?? ""), signed: Number(r.signed) || 0 };
}

/** The person signs on their own device. */
export async function signWaiver(input: SignWaiverInput): Promise<SignWaiverResult> {
  if (isOffline()) return { success: false, error: offlineMessage("signature") };
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return { success: false, error: "Please sign in to sign the waiver." };
  let signature: string;
  try {
    signature = await markValue(auth.user.id, input.mark);
  } catch (error) {
    console.error("Signature not uploaded:", error);
    return { success: false, error: "Your signature did not upload. Try again." };
  }
  const { data, error } = await supabase.rpc("sign_waiver", {
    p_member_ids: input.memberIds,
    p_kind: input.mark.kind,
    p_signature: signature,
    p_signer_name: input.signerName.trim(),
    p_text_hash: input.textHash,
    p_user_agent: userAgent(),
  });
  if (error) {
    console.error("Waiver not signed:", error);
    return { success: false, error: refusalText(error) };
  }
  return signed(data);
}

/**
 * Front-desk signing: staff hand the device over; the signature is the member's (an adult) or a
 * guardian's (a child) - `signerAccountId` - and the drawn image goes into the staff member's folder.
 */
export async function staffSignWaiver(input: SignWaiverInput & { signerAccountId: string }): Promise<SignWaiverResult> {
  if (isOffline()) return { success: false, error: offlineMessage("signature") };
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return { success: false, error: "Please sign in to sign the waiver." };
  let signature: string;
  try {
    signature = await markValue(auth.user.id, input.mark);
  } catch (error) {
    console.error("Signature not uploaded:", error);
    return { success: false, error: "Your signature did not upload. Try again." };
  }
  const { data, error } = await supabase.rpc("staff_sign_waiver", {
    p_signer_account_id: input.signerAccountId,
    p_member_ids: input.memberIds,
    p_kind: input.mark.kind,
    p_signature: signature,
    p_signer_name: input.signerName.trim(),
    p_text_hash: input.textHash,
    p_user_agent: userAgent(),
  });
  if (error) {
    console.error("Waiver not signed at the desk:", error);
    return { success: false, error: refusalText(error) };
  }
  return signed(data);
}

/** The signed waivers of these members, newest first (RLS: the signer, guardians, staff). */
export async function fetchWaiverSignatures(memberIds: string[]): Promise<WaiverSignature[]> {
  if (memberIds.length === 0) return [];
  const { data, error } = await supabase
    .from("waiver_signatures")
    .select("*")
    .in("member_id", memberIds)
    .order("signed_at", { ascending: false });
  if (error) throw error;
  return (data ?? []) as WaiverSignature[];
}

/** Ready to train: `member_training_status(member)`. */
export async function fetchTrainingStatus(memberId: string): Promise<TrainingStatus> {
  const { data, error } = await supabase.rpc("member_training_status", { p_member_id: memberId });
  if (error) throw error;
  return parseTrainingStatus(data);
}
