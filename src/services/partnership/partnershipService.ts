import { supabase } from "@/integrations/supabase/client";
import { invokeEdgeFunction } from "@/lib/edgeFunctions";
import { failureResult } from "@/lib/failureMessage";
import { isOffline, offlineMessage } from "@/lib/offline";
import { CAPTCHA_FAILED_MESSAGE, getCaptchaToken } from "@/lib/turnstile";
import { fetchAllPages } from "@/lib/supabasePaging";
import { deletedNothing } from "@/lib/adminDelete";
import {
  isPartnershipStatus,
  type PartnershipInquiry,
  type PartnershipInquiryForm,
  type PartnershipStatus,
} from "@/lib/partnershipInquiry";

/**
 * Partnership inquiries. A visitor's form is saved by the edge
 * function `submit-partnership-inquiry` (Turnstile + a send limit; the table has no INSERT
 * policy); staff read and update them on Admin → Content → Partnership. Delete is admin only -
 * the database refuses a moderator's.
 */

export const PARTNERSHIP_INQUIRIES_KEY = ["admin", "partnership-inquiries"] as const;

type Result = { success: true; error?: never } | { success: false; error: string; cause?: unknown };

/** Saves the visitor's form. Refused offline and without a security-check token: nothing is sent. */
export async function submitPartnershipInquiry(
  form: PartnershipInquiryForm,
): Promise<{ success: true; id: string; error?: never } | { success: false; error: string; cause?: unknown }> {
  // Offline: refused before the security check (its token is single-use).
  if (isOffline()) return { success: false, error: offlineMessage("message") };
  const captchaToken = await getCaptchaToken();
  if (captchaToken === null) return { success: false, error: CAPTCHA_FAILED_MESSAGE };

  const result = await invokeEdgeFunction<{ id: string }>(
    "submit-partnership-inquiry",
    {
      method: "POST",
      body: {
        name: form.name.trim(),
        brand: form.brand.trim(),
        partnership_type: form.partnership_type.trim(),
        phone: form.phone.trim(),
        email: form.email.trim(),
        message: form.message.trim(),
        captcha_token: captchaToken ?? "",
      },
    },
    "Your details could not be sent. Please try again, or message us on WhatsApp directly.",
  );
  if (result.success === false) return { success: false, error: result.error, cause: result.cause };
  return { success: true, id: result.data.id };
}

export async function fetchPartnershipInquiries(): Promise<PartnershipInquiry[]> {
  const rows = await fetchAllPages((from, to) =>
    supabase
      .from("partnership_inquiries")
      .select("*")
      .order("created_at", { ascending: false })
      .order("id")
      .range(from, to),
  );
  return rows.map((row) => ({ ...row, status: isPartnershipStatus(row.status) ? row.status : "new" }));
}

export async function updatePartnershipInquiry(
  id: string,
  patch: { status?: PartnershipStatus; admin_note?: string | null },
): Promise<Result> {
  const { data, error } = await supabase.from("partnership_inquiries").update(patch).eq("id", id).select("id");
  if (error) return failureResult(error, "Couldn't save the inquiry.");
  if (!data?.length) return { success: false, error: "The inquiry was not changed. Your account may not have the Partnership page." };
  return { success: true };
}

/** Admin only: the database refuses a moderator's delete with no error and no rows (`notDeleted`). */
export async function deletePartnershipInquiry(
  id: string,
): Promise<{ success: true; error?: never } | { success: false; error: string; cause?: unknown; notDeleted?: boolean }> {
  const { data, error } = await supabase.from("partnership_inquiries").delete().eq("id", id).select("id");
  if (error) return failureResult(error, "Couldn't delete the inquiry.");
  if (deletedNothing(data)) return { success: false, error: "Only a full admin can delete this.", notDeleted: true };
  return { success: true };
}
