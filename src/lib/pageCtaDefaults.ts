// Per-page CTA defaults - page-related wording used as fallbacks on the public
// branch pages and as the seed content for the "cta" section in the Pages editor.
// Keep the field schema identical across pages so the editor renders consistently.

/**
 * Background image for a page's CTA band. Prefers the CMS-set CTA image, then
 * falls back to the page's hero/header image. No hardcoded bundled default -
 * if neither is set the band renders with no photo (admins set the CMS
 * `image_url` field to add one).
 */
export function resolveCtaImage(ctaImageUrl?: string | null, heroImageUrl?: string | null): string {
  return (ctaImageUrl || "").trim() || (heroImageUrl || "").trim();
}

export type PageCtaContent = {
  heading: string;
  subtitle: string;
  button_1_text: string;
  button_1_url: string;
  image_url: string;
};

export const PAGE_CTA_DEFAULTS: Record<string, PageCtaContent> = {
  about: {
    heading: "Ready to roll with us?",
    subtitle: "Join our community and experience the Credence BJJ difference.",
    button_1_text: "View the schedule",
    button_1_url: "/#schedule",
    image_url: "",
  },
  pricing: {
    heading: "Find the plan that fits you",
    subtitle: "Start training with a membership built around your goals.",
    button_1_text: "Choose a plan",
    button_1_url: "/#plans",
    image_url: "",
  },
  coaches: {
    heading: "Train with our coaches",
    subtitle: "Learn from experienced practitioners on the mats.",
    button_1_text: "Book a class",
    button_1_url: "/schedule",
    image_url: "",
  },
  schedule: {
    heading: "Ready to step on the mat?",
    subtitle: "Pick a class that fits your week and book your spot today.",
    button_1_text: "Become a member",
    button_1_url: "/pricing",
    image_url: "",
  },
  gallery: {
    heading: "Make your own highlight reel",
    subtitle: "Step on the mat and become part of the story — your first class is free.",
    button_1_text: "View the schedule",
    button_1_url: "/schedule",
    image_url: "",
  },
  "core-values": {
    heading: "Ready to live it on the mat?",
    subtitle: "Values only mean something when you show up. Start training with us.",
    button_1_text: "View the schedule",
    button_1_url: "/schedule",
    image_url: "",
  },
  locations: {
    heading: "Come train with us",
    subtitle: "Drop by the academy — your first class is on us.",
    button_1_text: "View the schedule",
    button_1_url: "/schedule",
    image_url: "",
  },
  testimonials: {
    heading: "Write your own story",
    subtitle: "Every member here started with one class. Make yours the next one.",
    button_1_text: "View the schedule",
    button_1_url: "/schedule",
    image_url: "",
  },
  news: {
    heading: "Be part of the next story",
    subtitle: "Every event and every medal starts on the mat. Your first class is free.",
    button_1_text: "View the schedule",
    button_1_url: "/schedule",
    image_url: "",
  },
  "member-policy": {
    heading: "Questions before you commit?",
    subtitle: "We're happy to walk you through anything about membership, billing, or training.",
    button_1_text: "Find us",
    button_1_url: "/locations",
    image_url: "",
  },
};
