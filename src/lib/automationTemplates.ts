import { supabase } from "@/integrations/supabase/client";

/**
 * Admin-edited notification templates (`automation_settings`), rendered by the SQL function
 * `render_automation()` - the same one the database triggers use, so a template reads the same
 * whoever sends it. Only the notifications the admin client writes itself go through here.
 */
/**
 * Every editable template (`automation_settings.key`).
 */
export const AUTOMATION_KEYS = [
  "welcome_member",
  "guardian_link_requested",
  "guardian_verified",
  "guardian_rejected",
  "booking_confirmed",
  "booking_by_admin",
  "booking_cancelled",
  "booking_cancelled_by_academy",
  "booking_cancelled_on_request",
  "booking_schedule_removed",
  "booking_session_cancelled",
  "booking_checked_in",
  "booking_marked_absent",
  "booking_restored",
  "belt_promoted",
  "stripe_awarded",
  "class_reminder",
  "training_reminder",
  "streak_reminder",
  "special_class_announced",
  "invoice_created",
  "invoice_cancelled",
  "package_request_declined",
  "package_request_cancelled",
  "payment_recorded",
  "payment_approved",
  "payment_denied",
  "membership_activated",
  "membership_scheduled",
  "membership_expiring",
  "membership_expired",
  "pass_used_up",
  "visit_pass_expiring",
  "friend_request",
  "friend_request_accepted",
  "friend_booked_class",
  "shop_order_placed",
  "shop_order_reserved",
  "shop_payment_verified",
  "shop_payment_denied",
  "shop_order_ready",
  "shop_order_cancelled",
  "shop_order_expired",
  "shop_new_product",
  "shop_back_in_stock",
  "shop_sale_started",
  "checkins_pending",
  "partnership_to_review",
  "news_published",
  "news_important",
  "competition_entry_confirmed",
  "competition_result_confirmed",
  "competition_claim_to_review",
  "training_belt_first_class",
  "training_belt_second_class",
  "training_belt_needed",
] as const;

export type AutomationKey = (typeof AUTOMATION_KEYS)[number];

/**
 * The **Staff alerts** group of Auto Notifications: sent to staff, never to a member, so a member's
 * Why check leaves them out.
 */
export const STAFF_ALERT_KEYS: readonly AutomationKey[] = ["checkins_pending", "partnership_to_review", "competition_claim_to_review"];

/** The templates the admin client renders itself (the rest are rendered by database triggers). */
export type ClientAutomationKey = Extract<AutomationKey, "payment_approved" | "payment_denied" | "booking_checked_in" | "booking_marked_absent" | "booking_restored" | "membership_activated">;

export interface RenderedAutomation {
  enabled: boolean;
  title: string;
  message: string;
}

/**
 * The fields a template can contain. Stored as `{{key}}` (what `render_automation()` fills), but
 * an admin never sees that syntax: the editor shows `[Label]`, and the preview shows `sample`.
 */
export const TEMPLATE_FIELDS: Record<string, { label: string; sample: string; hint?: string }> = {
  class: { label: "Class", sample: "BJJ Fundamentals" },
  date: { label: "Date", sample: "Oct 01, 2026" },
  time: { label: "Time", sample: "18:00", hint: "Start time of the session." },
  day: { label: "Day", sample: "today", hint: "“today” or “tomorrow”." },
  weeks: { label: "Weeks", sample: "3", hint: "How many weeks in a row the member trained." },
  amount: { label: "Amount", sample: "350,000", hint: "Rupiah amount without “Rp”." },
  invoice_number: { label: "Invoice number", sample: "INV-2026-0012" },
  plan: { label: "Plan", sample: "Adults 1 Month" },
  start_date: { label: "Start date", sample: "Oct 16, 2026" },
  end_date: { label: "End date", sample: "Nov 01, 2026" },
  membership_status: {
    label: "Membership status",
    sample: "Your membership is active until Nov 01, 2026.",
    hint: "A full sentence, e.g. “Your membership is active until Nov 01, 2026.”",
  },
  reason: { label: "Reason", sample: "the transfer amount does not match", hint: "What the admin typed when denying or cancelling, or the cancel reason picked in Bookings with its note." },
  whose: {
    label: "Whose",
    sample: "your",
    hint: "“your”, or the child’s first name with ’s (“Aisyah’s”) when a guardian receives it.",
  },
  whose_title: {
    label: "Whose (capital)",
    sample: "Your",
    hint: "“Your” at the start of a title or sentence, or the child’s first name with ’s (“Aisyah’s”) when a guardian receives it.",
  },
  visits_left: {
    label: "Visits left",
    sample: "2 visits",
    hint: "“1 visit” or “2 visits”: what is left on the pass.",
  },
  for_member: {
    label: "Child name",
    sample: " for Aisyah",
    hint: "Becomes “ for <child name>” when it is about a child (sent to the guardian); empty otherwise.",
  },
  name: { label: "Name", sample: "Budi", hint: "The other member’s first name." },
  member: {
    label: "Member",
    sample: "you",
    hint: "“you”, or the child’s first name when a guardian receives it.",
  },
  child: { label: "Child", sample: "Aisyah", hint: "The child’s first name." },
  label: { label: "Event type", sample: "Seminar", hint: "The type set on the special class, e.g. Seminar." },
  title: { label: "Event name", sample: "Leg Lock Seminar" },
  description: { label: "Description", sample: "Open to all belts." },
  belt: { label: "Belt", sample: "Blue Belt · 2 Stripes", hint: "The new belt and stripes, as the member app shows it." },
  stripes: { label: "Stripes", sample: "2", hint: "The number of stripes on the new belt (0–4)." },
  order_number: { label: "Order number", sample: "ORD-2026-0012" },
  deadline: {
    label: "Deadline",
    sample: "Oct 17, 2026",
    hint: "The last day to pay (transfer) or collect (desk) before the order expires.",
  },
  product: { label: "Product", sample: "Credence Rashguard" },
  option: {
    label: "Size / colour",
    sample: " (M · Black)",
    hint: "Becomes “ (size · colour)” for a product with options; empty otherwise.",
  },
  bookings: {
    label: "Bookings",
    sample: "3 bookings",
    hint: "The number with the word, e.g. “1 booking” or “3 bookings”.",
  },
  percent: { label: "Percent off", sample: "20", hint: "The sale percentage, without “%”." },
  contact_name: { label: "Contact name", sample: "Andi", hint: "The name typed in the partnership form." },
  from_brand: {
    label: "From brand",
    sample: " from Fuji Sports",
    hint: "Becomes “ from <brand>” when they typed a brand; empty otherwise.",
  },
  partnership_type: { label: "Partnership type", sample: "Events & competitions", hint: "What they chose to partner on." },
  sale_until: {
    label: "Sale end",
    sample: " until Oct 31, 2026",
    hint: "Becomes “ until <date>” when the sale has an end date; empty otherwise.",
  },
  kind: { label: "Kind", sample: "Event", hint: "News, Event, Competition or Announcement." },
  when: {
    label: "When",
    sample: " · Nov 15, 2026",
    hint: "Becomes “ · <date>” for an event or a competition; empty otherwise.",
  },
  summary: { label: "Summary", sample: "The academy is closed on 17 August.", hint: "The item’s short summary (its title when it has none)." },
  competition: { label: "Competition", sample: "Jakarta Open 2026" },
  division: { label: "Division", sample: "Gi · White · Adult · -76 kg" },
  result: { label: "Result", sample: "Gold", hint: "Gold, Silver, Bronze or Participated." },
  who: { label: "Who", sample: "Budi Santoso", hint: "The member who sent it." },
  claim: {
    label: "What they did",
    sample: "says they compete in",
    hint: "e.g. “says they compete in”, “added the competition”, “entered a result for”.",
  },
};

const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** `{{class}}` → `[Class]` for the given fields. */
export function toFriendlyTemplate(text: string, fields: readonly string[]): string {
  return fields.reduce(
    (out, key) => (TEMPLATE_FIELDS[key] ? out.split(`{{${key}}}`).join(`[${TEMPLATE_FIELDS[key].label}]`) : out),
    text,
  );
}

/** `[Class]` (any letter case, spaces inside the brackets ignored) → `{{class}}` for the given fields. */
export function fromFriendlyTemplate(text: string, fields: readonly string[]): string {
  return fields.reduce((out, key) => {
    const field = TEMPLATE_FIELDS[key];
    if (!field) return out;
    return out.replace(new RegExp(`\\[\\s*${escapeRegExp(field.label)}\\s*\\]`, "gi"), `{{${key}}}`);
  }, text);
}

/** Bracketed words that are not one of the fields - they would be sent exactly as typed. */
export function unknownTemplateFields(text: string, fields: readonly string[]): string[] {
  const known = new Set(fields.map((k) => TEMPLATE_FIELDS[k]?.label.toLowerCase()).filter(Boolean));
  const found = [...text.matchAll(/\[([^\][]+)\]/g)].map((m) => m[1].trim());
  return [...new Set(found.filter((f) => !known.has(f.toLowerCase())))];
}

/** A stored template with example values filled in. */
export function previewTemplate(text: string, fields: readonly string[]): string {
  return fillTemplate(
    text,
    Object.fromEntries(fields.filter((k) => TEMPLATE_FIELDS[k]).map((k) => [k, TEMPLATE_FIELDS[k].sample])),
  );
}

/**
 * Fill `{{name}}` placeholders the way SQL `render_automation()` does: every occurrence of a
 * given variable is replaced; an unknown placeholder is left as it is.
 */
export function fillTemplate(text: string, vars: Record<string, string>): string {
  return Object.entries(vars).reduce((out, [k, v]) => out.split(`{{${k}}}`).join(v ?? ""), text);
}

/**
 * Render one template. `fallback` is the built-in wording, used when the template cannot be
 * read (a network error, or the row is missing) so the member is still told.
 */
export async function renderAutomation(
  key: ClientAutomationKey,
  vars: Record<string, string>,
  fallback: { title: string; message: string },
): Promise<RenderedAutomation> {
  let row: { enabled?: boolean; title?: string; message?: string } | null = null;
  try {
    const { data, error } = await supabase.rpc("render_automation", { p_key: key, p_vars: vars });
    if (!error && data && typeof data === "object" && !Array.isArray(data)) row = data as typeof row;
  } catch {
    row = null;
  }
  if (!row || row.title == null || row.message == null) {
    // render_automation answers { enabled: false } for an unknown key: treat that as missing.
    return { enabled: true, ...fallback };
  }
  return { enabled: row.enabled !== false, title: row.title, message: row.message };
}
