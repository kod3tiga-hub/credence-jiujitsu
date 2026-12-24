/**
 * WhatsApp links for staff follow-ups (Reports → Follow up, Expiring / Inactive lists).
 *
 * Members type their number every way an Indonesian number can be typed - "0812-3456-7890",
 * "+62 812 3456 7890", "812345678", "62812…" - and wa.me only accepts the international digits
 * ("62812…"). `normalizeWhatsAppNumber()` turns all of those into that form, or null when what is
 * stored cannot be a phone number (so the page hides the button instead of opening a dead chat).
 */

export function normalizeWhatsAppNumber(phone: string | null | undefined): string | null {
  if (!phone) return null;
  let digits = phone.replace(/\D/g, "");
  if (!digits) return null;
  if (digits.startsWith("00")) digits = digits.slice(2);
  if (digits.startsWith("0")) digits = `62${digits.slice(1)}`;
  else if (digits.startsWith("8")) digits = `62${digits}`;
  return digits.length >= 10 && digits.length <= 15 ? digits : null;
}

/** `https://wa.me/62…?text=…`, or null when the number is unusable. */
export function whatsappLink(phone: string | null | undefined, text?: string): string | null {
  const number = normalizeWhatsAppNumber(phone);
  if (!number) return null;
  return text ? `https://wa.me/${number}?text=${encodeURIComponent(text)}` : `https://wa.me/${number}`;
}

const first = (name: string | null | undefined) => (name || "").trim().split(/\s+/)[0] || "there";

export type FollowUpKind =
  | "renewal" | "comeback" | "winBack" | "convert" | "payment" | "invoice"
  | "firstClass" | "choosePackage" | "packageRequest" | "privateClass" | "finishRegistration";

/**
 * The opening line staff send for each follow-up list (they can still edit it in WhatsApp).
 * For a child, `guardianName` is who the chat is with and the message is about the child.
 */
export function followUpMessage(
  kind: FollowUpKind,
  who: {
    name: string | null | undefined;
    guardianName?: string | null;
    date?: string | null;
    /** The package or class the message is about (packageRequest, firstClass). */
    item?: string | null;
  },
): string {
  const child = who.guardianName ? first(who.name) : null;
  const hello = `Hi ${first(who.guardianName || who.name)}, this is Credence Jiu Jitsu.`;
  const whose = child ? `${child}'s` : "Your";
  switch (kind) {
    case "renewal":
      return `${hello} ${whose} membership ends on ${who.date ?? "soon"}. Would you like us to help renew it so training continues without a break?`;
    case "comeback":
      return `${hello} We haven't seen ${child ?? "you"} on the mats for a while — is everything okay? Let us know if a different class time would suit better.`;
    case "winBack":
      return `${hello} ${whose} membership has ended and we'd love to have ${child ? "them" : "you"} back. Shall we send the current packages?`;
    case "convert":
      return `${hello} Thanks for ${child ? `bringing ${child} to train` : "training"} with us! If you enjoyed it, we can help choose a membership that fits your schedule.`;
    case "payment":
      return `${hello} We've received your payment proof and are checking it now — we'll confirm shortly.`;
    case "invoice":
      return `${hello} ${whose} invoice${who.date ? ` ${who.date}` : ""} is ready in the app under Membership › Invoices. Once it is paid, please upload the payment proof there.`;
    case "firstClass":
      return `${hello} Welcome to the team! Have you picked ${child ? `${child}'s` : "your"} first ${who.item ? `${who.item} ` : ""}class yet? Tell us which day suits ${child ? "them" : "you"} and we'll help book it in the app.`;
    case "choosePackage":
      return `${hello} Welcome, and thanks for signing up${child ? ` ${child}` : ""}! Would you like help choosing a package so ${child ?? "you"} can book ${child ? "their" : "your"} first class?`;
    case "packageRequest":
      return `${hello} Thanks for choosing ${who.item ?? "a package"}${child ? ` for ${child}` : ""}. We'll send the invoice in the app shortly — reply here if you have any questions.`;
    case "finishRegistration":
      return `${hello} We saw you started registering in the app but didn't finish. If anything got in the way, we're happy to help — just sign in and it picks up where you stopped.`;
    case "privateClass":
      return `${hello} Thanks for your interest in a private class${child ? ` for ${child}` : ""}. Which days and times would suit ${child ? "them" : "you"}? We'll match ${child ? "them" : "you"} with a coach.`;
  }
}
