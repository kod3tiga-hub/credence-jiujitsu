/**
 * What `/work-with-us` shows, worked out once from the CMS sections
 * so the desktop page and its phone copy show the same rows. Every list keeps only the rows that
 * can be drawn - a number with a value, a card with a title, a photo or logo with a file - and a
 * section whose list ends up empty is hidden by the page. Each row keeps its
 * index in the saved list, so an inline edit in Admin → Pages addresses the right row.
 */
import { normalizeWhatsAppNumber, whatsappLink } from "@/lib/whatsapp";
import { partnershipTypeOptions } from "@/lib/partnershipInquiry";

type Section = Record<string, unknown> | null | undefined;

const str = (value: unknown) => (typeof value === "string" ? value.trim() : typeof value === "number" ? String(value) : "");
const rows = (value: unknown): Record<string, unknown>[] =>
  Array.isArray(value) ? value.map((row) => (row && typeof row === "object" ? (row as Record<string, unknown>) : {})) : [];

/** A link a partner logo may open: a full web address only, so a typo cannot become a page path. */
function partnerLink(value: unknown): string {
  const url = str(value);
  if (!url) return "";
  if (/^https?:\/\//i.test(url)) return url;
  return /^[\w-]+(\.[\w-]+)+/.test(url) ? `https://${url}` : "";
}

export function workWithUsContent({
  audience,
  ways,
  proof,
  steps,
  contact,
  academyWhatsApp,
}: {
  audience: Section;
  ways: Section;
  proof: Section;
  steps: Section;
  contact: Section;
  /** The academy WhatsApp (`useAdminWhatsApp`), used while no partnership number is set. */
  academyWhatsApp?: string | null;
}) {
  const number = str(contact?.whatsapp_number) || str(academyWhatsApp);
  const wayTitles = rows(ways?.items).map((row) => str(row.title)).filter(Boolean);
  return {
    audience: {
      kicker: str(audience?.kicker),
      heading: str(audience?.heading),
      items: rows(audience?.items)
        .map((row, index) => ({ value: str(row.value), label: str(row.label), index }))
        .filter((row) => row.value),
    },
    ways: {
      kicker: str(ways?.kicker),
      heading: str(ways?.heading),
      items: rows(ways?.items)
        .map((row, index) => ({ icon: str(row.icon), title: str(row.title), description: str(row.description), index }))
        .filter((row) => row.title),
    },
    proof: {
      kicker: str(proof?.kicker),
      heading: str(proof?.heading),
      photos: rows(proof?.photos)
        .map((row, index) => ({ imageUrl: str(row.image_url), caption: str(row.caption), index }))
        .filter((row) => row.imageUrl),
      partners_heading: str(proof?.partners_heading),
      partners: rows(proof?.partners)
        .map((row, index) => ({ logoUrl: str(row.logo_url), name: str(row.name), linkUrl: partnerLink(row.link_url), index }))
        .filter((row) => row.logoUrl),
    },
    steps: {
      kicker: str(steps?.kicker),
      heading: str(steps?.heading),
      items: rows(steps?.items)
        .map((row, index) => ({ title: str(row.title), description: str(row.description), index }))
        .filter((row) => row.title),
    },
    contact: {
      kicker: str(contact?.kicker),
      heading: str(contact?.heading),
      text: str(contact?.text),
      whatsapp_button_text: str(contact?.whatsapp_button_text),
      media_kit_text: str(contact?.media_kit_text),
      /** null when neither the partnership number nor the academy number is usable. */
      whatsappUrl: whatsappLink(number, str(contact?.whatsapp_message) || undefined),
      /** Where the partnership form sends the visitor; null like `whatsappUrl`. */
      whatsappNumber: normalizeWhatsAppNumber(number),
      /** The owner's opening line of the WhatsApp text. */
      whatsappOpening: str(contact?.whatsapp_message),
      /** The form's Type choices: the card titles + "Other". */
      typeOptions: partnershipTypeOptions(wayTitles),
      mediaKitUrl: str(contact?.media_kit_url),
    },
  };
}

export type WorkWithUsContent = ReturnType<typeof workWithUsContent>;
