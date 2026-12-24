/**
 * The partnership form on `/work-with-us` and its inquiries in Admin → Content → Partnership.
 * One place for the form's rules, the WhatsApp text it opens, and the four statuses, so the page
 * and the admin page agree.
 */
import { z } from "zod";
import { normalizeWhatsAppNumber } from "@/lib/whatsapp";
import type { StatusTone } from "@/lib/statusTone";

/** The last choice of the Type list, after the "Ways to partner" card titles. */
export const PARTNERSHIP_OTHER_TYPE = "Other";

/** The card titles shown on the page, each once, then "Other". */
export function partnershipTypeOptions(cardTitles: readonly string[]): string[] {
  const seen = new Set<string>();
  const titles = cardTitles
    .map((title) => title.trim())
    .filter((title) => title && title.toLowerCase() !== PARTNERSHIP_OTHER_TYPE.toLowerCase())
    .filter((title) => (seen.has(title.toLowerCase()) ? false : (seen.add(title.toLowerCase()), true)));
  return [...titles, PARTNERSHIP_OTHER_TYPE];
}

/**  Name*, Brand / organisation, Type*, WhatsApp number*, Email, Message*. Limits = the table's checks. */
export const partnershipInquirySchema = z.object({
  name: z.string().trim().min(2, "Type your name").max(100, "The name is too long"),
  brand: z.string().trim().max(120, "The brand name is too long"),
  partnership_type: z.string().trim().min(1, "Choose what you would like to partner on").max(80),
  phone: z
    .string()
    .trim()
    .min(1, "Type your WhatsApp number")
    .refine((value) => normalizeWhatsAppNumber(value) !== null, "Type a WhatsApp number we can reach, e.g. 0812 3456 7890"),
  email: z.union([z.literal(""), z.string().trim().email("Check the email address").max(254)]),
  message: z
    .string()
    .trim()
    .min(10, "Tell us a little more (at least 10 characters)")
    .max(2000, "The message is too long (at most 2000 characters)"),
});

export type PartnershipInquiryForm = z.infer<typeof partnershipInquirySchema>;

export const EMPTY_PARTNERSHIP_INQUIRY: PartnershipInquiryForm = {
  name: "",
  brand: "",
  partnership_type: "",
  phone: "",
  email: "",
  message: "",
};

const sentence = (text: string) => {
  const trimmed = text.trim();
  return !trimmed || /[.!?]$/.test(trimmed) ? trimmed : `${trimmed}.`;
};

/**
 *  "Hi Credence, I'm [Name] from [Brand]. I'm interested in [Type]. [Message]". Only the
 * opening line is the owner's (Admin → Pages → Work With Us → Contact); the form's values are
 * always included. With no opening line the text starts "Hi Credence,".
 */
export function partnershipWhatsAppText({
  opening,
  name,
  brand,
  partnership_type,
  message,
}: {
  opening?: string | null;
  name?: string;
  brand?: string | null;
  partnership_type?: string;
  message?: string;
}): string {
  const type = (partnership_type ?? "").trim();
  const who = `I'm ${(name ?? "").trim()}${brand?.trim() ? ` from ${brand.trim()}` : ""}.`;
  const interest = type && type !== PARTNERSHIP_OTHER_TYPE ? `I'm interested in ${type}.` : "";
  const greeting = opening?.trim() || "Hi Credence,";
  return [greeting, who, interest, sentence(message ?? "")].filter(Boolean).join(" ");
}

export const PARTNERSHIP_STATUSES = ["new", "contacted", "partnered", "closed"] as const;
export type PartnershipStatus = (typeof PARTNERSHIP_STATUSES)[number];

/**
 * Colour = who acts next: New (the academy replies) · Contacted (waiting on the partner) ·
 * Partnered (done) · Closed.
 */
const STATUS_META: Record<PartnershipStatus, { label: string; tone: StatusTone; hint: string }> = {
  new: { label: "New", tone: "warning", hint: "Not answered yet — reply on WhatsApp." },
  contacted: { label: "Contacted", tone: "info", hint: "You replied; waiting on the partner." },
  partnered: { label: "Partnered", tone: "success", hint: "The partnership is agreed." },
  closed: { label: "Closed", tone: "neutral", hint: "Not going ahead. Deleted automatically 12 months after closing." },
};

export function isPartnershipStatus(value: unknown): value is PartnershipStatus {
  return typeof value === "string" && (PARTNERSHIP_STATUSES as readonly string[]).includes(value);
}

export function partnershipStatusMeta(status: string | null | undefined) {
  return STATUS_META[isPartnershipStatus(status) ? status : "new"];
}

export interface PartnershipInquiry {
  id: string;
  name: string;
  brand: string | null;
  partnership_type: string;
  phone: string;
  email: string | null;
  message: string;
  status: PartnershipStatus;
  admin_note: string | null;
  status_changed_at: string;
  created_at: string;
  updated_at: string;
}

/** The staff's own opening when they reply from the admin page ("Chat on WhatsApp"). */
export function partnershipReplyText(inquiry: Pick<PartnershipInquiry, "name" | "partnership_type">): string {
  const first = inquiry.name.trim().split(/\s+/)[0] || "there";
  const about =
    inquiry.partnership_type && inquiry.partnership_type !== PARTNERSHIP_OTHER_TYPE
      ? ` about ${inquiry.partnership_type}`
      : "";
  return `Hi ${first}, this is Credence Jiu Jitsu. Thank you for your partnership inquiry${about}.`;
}
