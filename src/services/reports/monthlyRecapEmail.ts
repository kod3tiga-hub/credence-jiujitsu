import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { invokeEdgeFunction } from "@/lib/edgeFunctions";
import { failureResult } from "@/lib/failureMessage";

/**
 * The monthly recap email: who receives it, and a test send. The email itself is written and sent
 * by the edge function `send-monthly-recap` on the 1st at 07:00 WIB. `report_email_recipients` is
 * admin-only (RLS), so a moderator reads an empty list.
 */

export type RecapRecipient = { id: string; email: string; name: string | null };

export const RECAP_RECIPIENTS_KEY = ["admin", "report-email-recipients"] as const;

export const recapRecipientSchema = z.object({
  email: z.string().trim().min(1, "Enter an email address").email("Enter a valid email address").max(254),
  name: z.string().trim().max(80, "Keep the name under 80 characters"),
});
export type RecapRecipientForm = z.infer<typeof recapRecipientSchema>;

export async function fetchRecapRecipients(): Promise<RecapRecipient[]> {
  const { data, error } = await supabase
    .from("report_email_recipients")
    .select("id, email, name")
    .order("created_at");
  if (error) throw error;
  return data ?? [];
}

type WriteResult = { success: true; error?: never } | { success: false; error: string; cause?: unknown };

export async function addRecapRecipient(form: RecapRecipientForm): Promise<WriteResult> {
  const { error } = await supabase
    .from("report_email_recipients")
    .insert({ email: form.email.trim(), name: form.name.trim() || null });
  if (!error) return { success: true };
  if (error.code === "23505") return { success: false, error: "That address already receives the recap." };
  return failureResult(error, "Couldn't add the address.");
}

export async function removeRecapRecipient(id: string): Promise<WriteResult> {
  const { data, error } = await supabase.from("report_email_recipients").delete().eq("id", id).select("id");
  if (error) return failureResult(error, "Couldn't remove the address.");
  if (!data?.length) return { success: false, error: "The address was not removed." };
  return { success: true };
}

/** Sends last month's recap to the signed-in admin only, marked [Test]. */
export async function sendTestRecap() {
  return invokeEdgeFunction<{ sent: number; month: string }>(
    "send-monthly-recap",
    { method: "POST", body: { test: true } },
    "The test recap could not be sent.",
  );
}
