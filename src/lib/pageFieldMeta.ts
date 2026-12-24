/**
 * How Admin → Pages shows each field of a page section: its label, the kind of input, a
 * hint, and the order - the order the field appears on the page. `phone` says what the
 * phone layout shows of the section (the form and the preview are the desktop page).
 */

import type { PhotoKind } from "@/lib/imageSpecs";

export type PageFieldKind =
  /** one line */
  | "text"
  /** a paragraph */
  | "long"
  /** a page path or web address */
  | "link"
  /** an uploaded photo */
  | "image"
  /** a YYYY-MM-DD date */
  | "date"
  /** a list the form edits row by row */
  | "list"
  /** an uploaded document (the Work With Us media kit PDF) */
  | "file";

/** One field inside a list row (a value, a step, a policy…). */
export type PageRowFieldMeta = {
  label: string;
  /**
   * `icon` is a select whose list shows each icon's picture; `image` an uploaded photo;
   * `rich` the shared rich-text editor (HTML - `RICH_BODY_LISTS`, never typed on the preview).
   */
  kind: "text" | "long" | "select" | "icon" | "image" | "list" | "rich";
  options?: readonly string[];
  /** An image's photo kind - how the cropper frames it. */
  spec?: PhotoKind;
  /** A long field's opening height in rows (3 when left out); the admin drags it taller. */
  startRows?: number;
};

export type PageFieldMeta = {
  label: string;
  kind: PageFieldKind;
  hint?: string;
  /** For a list of rows: how each row's fields are shown, in order. */
  rows?: Record<string, PageRowFieldMeta>;
  /** For a list of rows: the most rows it takes (Add hides at that count). */
  max?: number;
  /** For a list of rows: rows can be moved up and down. */
  reorderable?: boolean;
};

export type PageSectionMeta = {
  /** What phones show of this section. */
  phone: string;
  /** Fields in the order they appear on the page. */
  fields: [key: string, meta: PageFieldMeta][];
};

const text = (label: string, hint?: string): PageFieldMeta => ({ label, kind: "text", hint });
const long = (label: string, hint?: string): PageFieldMeta => ({ label, kind: "long", hint });
const link = (label: string, hint = "A page such as /pricing, or a full web address."): PageFieldMeta => ({ label, kind: "link", hint });
const image = (label: string, hint?: string): PageFieldMeta => ({ label, kind: "image", hint });
const list = (label: string, hint?: string, rows?: Record<string, PageRowFieldMeta>): PageFieldMeta => ({ label, kind: "list", hint, rows });
/** A list of rows the admin can add to (up to `max`), remove and reorder. */
const rowList = (label: string, rows: Record<string, PageRowFieldMeta>, max: number, hint?: string): PageFieldMeta => ({ label, kind: "list", hint, rows, max, reorderable: true });

/** The icons each Values list can show (About.tsx / CoreValues.tsx `iconMap`). */
export const ABOUT_VALUE_ICONS = ["Shield", "Target", "Heart", "Users", "Award", "Lightbulb"] as const;
export const CORE_VALUE_ICONS = [...ABOUT_VALUE_ICONS, "Flame", "Handshake", "Compass", "Zap"] as const;

/** The icons a Work With Us card can show (WorkWithUsPage.tsx `iconMap`). */
export const WORK_WITH_US_ICONS = ["Handshake", "Megaphone", "Trophy", "Camera", "Package", "Shirt", "Medal", "Building", "Calendar", "Star", "Heart", "Users"] as const;

const valueRows = (icons: readonly string[]): Record<string, PageRowFieldMeta> => ({
  icon: { label: "Icon", kind: "select", options: icons },
  title: { label: "Title", kind: "text" },
  description: { label: "Text", kind: "long" },
});
/** A legal page's clauses (Terms, Privacy, Refund, Cookie): a clause runs to hundreds of words. */
const SECTION_ROWS: Record<string, PageRowFieldMeta> = {
  heading: { label: "Heading", kind: "text" },
  content: { label: "Text", kind: "rich" },
};
/** Community Guidelines and Member Policy cards: a title, a one-line intro, then the rules. */
const BULLET_ROWS: Record<string, PageRowFieldMeta> = {
  title: { label: "Title", kind: "text" },
  intro: { label: "Intro Text", kind: "long" },
  content: { label: "Rules", kind: "rich" },
};
/** The hint over a policy's clause list (not on the preview). */
const RICH_LIST_HINT = "Each section is a heading and its text. Format the text with the toolbar — bold, headings, lists, links, quotes and photos.";
const date = (label: string, hint?: string): PageFieldMeta => ({ label, kind: "date", hint });

const NO_CTA_ON_PHONES = "Not shown on phones — the phone page ends without this band.";

/** The photo hero of an interior page: two-tone heading, text, background photo. */
const hero = (phone: string): PageSectionMeta => ({
  phone,
  fields: [
    ["heading_1", text("Heading")],
    ["heading_2", text("Heading Accent (green)")],
    ["subtitle", long("Text Under the Heading")],
    ["background_image_url", image("Background Photo", "Shown in black and white behind the heading.")],
  ],
});

/** The closing call-to-action band (PageCtaBand). */
const cta: PageSectionMeta = {
  phone: NO_CTA_ON_PHONES,
  fields: [
    ["heading", text("Heading")],
    ["subtitle", long("Text Under the Heading")],
    ["button_1_text", text("Button Text")],
    ["button_1_url", link("Button Link")],
    ["image_url", image("Background Photo", "Optional. Without one the band is plain dark.")],
  ],
};

const HERO_WITH_PHOTO_ON_PHONES = "Phones show the heading, the text and the photo.";
const HERO_NO_PHOTO_ON_PHONES = "Phones show the heading and the text, without the photo.";

const legalContent = (headingKeys: [string, string]): PageSectionMeta => ({
  phone: "Same on phones.",
  fields: [
    [headingKeys[0], text("Title")],
    [headingKeys[1], text("Title Accent (green)")],
    ["sections", list("Sections", "Each section is a heading and its text. A line starting with \"- \" becomes a bullet.")],
  ],
});

export const PAGE_FIELD_META: Record<string, PageSectionMeta> = {
  // About
  "about.hero": hero(HERO_WITH_PHOTO_ON_PHONES),
  "about.showcase": {
    phone: "Phones show the titles, the text, the tags and the photo — not the small label, the button or the number.",
    fields: [
      ["kicker", text("Small Label Above")],
      ["titleLine1", text("Title Line 1")],
      ["titleLine2", text("Title Line 2 (green)")],
      ["description", long("Text")],
      ["tags", list("Tags")],
      ["buttonText", text("Button Text")],
      ["buttonUrl", link("Button Link")],
      ["statNumber", text("Big Number", "For example 10+.")],
      ["statLabel", text("Number Label")],
      ["imageUrl", image("Logo / Photo", "Shown small beside the title once a team photo is added; until then it fills the right side, kept small.")],
      ["teamImageUrl", image("Team Photo", "The whole team. Fills the right side of this section on desktop.")],
    ],
  },
  "about.hero_title": {
    phone: "Phones show the pull quote and the first paragraph only. The desktop page hides this section; the text is kept here.",
    fields: [
      ["pullQuote", long("Pull Quote")],
      ["paragraphs", list("Story Paragraphs")],
      ["closing", long("Closing Line")],
    ],
  },
  "about.mission_vision": {
    phone: "Same on phones.",
    fields: [
      ["mission_label", text("Mission — Label")],
      ["mission", long("Mission")],
      ["vision_label", text("Vision — Label")],
      ["vision", long("Vision")],
    ],
  },
  "about.values": {
    phone: "Not shown on phones.",
    fields: [
      ["heading", text("Heading")],
      ["heading_accent", text("Heading Accent (green)")],
      ["items", list("Values", undefined, valueRows(ABOUT_VALUE_ICONS))],
    ],
  },
  "about.stats": {
    phone: "Shown on phones only. The desktop page hides this section; the numbers are kept here.",
    fields: [["items", list("Numbers", undefined, { number: { label: "Number", kind: "text" }, label: { label: "Label", kind: "text" } })]],
  },
  "about.cta": cta,

  // Classes (the class detail layout, /classes/<class>)
  "classes.detail": {
    phone: "Phones show the overview, What You'll Learn, What to Bring, timetable and coach headings — not the small labels, the coach text or the closing band.",
    fields: [
      ["overview_kicker", text("Overview — Small Label")],
      ["overview_heading", text("Overview — Heading")],
      ["overview_heading_accent", text("Overview — Heading Accent (green)")],
      ["learn_label", text("What You'll Learn — Label")],
      ["bring_label", text("What to Bring — Label")],
      ["timetable_kicker", text("Timetable — Small Label")],
      ["timetable_heading", text("Timetable — Heading")],
      ["timetable_link_label", text("Timetable — Link Text")],
      ["team_kicker", text("Coaches — Small Label")],
      ["team_heading", text("Coaches — Heading")],
      ["team_heading_accent", text("Coaches — Heading Accent (green)")],
      ["team_subtitle", long("Coaches — Text")],
      ["cta_heading", text("Closing Band — Heading")],
      ["cta_subtitle", long("Closing Band — Text")],
      ["cta_button_label", text("Closing Band — Button Text")],
      ["not_found_title", text("Class Not Found — Title", "Only shown when a class link is broken.")],
      ["not_found_text", long("Class Not Found — Text")],
      ["not_found_button", text("Class Not Found — Button Text")],
    ],
  },

  // Coaches
  "coaches.hero": hero(HERO_NO_PHOTO_ON_PHONES),
  "coaches.detail": {
    phone: "Phones show the facts label, the story label, the Record and Credentials labels, the classes heading and link, and the lineage heading — not the other small labels, the lineage note or the closing band.",
    fields: [
      ["cover_story_kicker", text("Cover — Small Label")],
      ["vitals_label", text("Facts — Label")],
      ["base_location", text("Facts — Base Location", "The \"Base\" row of the facts list.")],
      ["story_eyebrow", text("Story — Small Label")],
      ["record_label", text("Record — Label", "Shown above the coach's achievements, when the coach has any.")],
      ["credentials_label", text("Credentials — Label", "Shown above the coach's credentials, when the coach has any.")],
      ["rundown_eyebrow", text("Classes — Small Label")],
      ["rundown_heading", text("Classes — Heading")],
      ["rundown_link_label", text("Classes — Link Text")],
      ["lineage_eyebrow", text("Lineage — Small Label")],
      ["lineage_heading", text("Lineage — Heading")],
      ["lineage_note", long("Lineage — Note")],
      ["cta_eyebrow", text("Closing Band — Small Label")],
      ["cta_heading_prefix", text("Closing Band — Heading Start", "The coach's name follows it.")],
      ["cta_subtitle", long("Closing Band — Text", "{name} is replaced by the coach's name.")],
      ["cta_primary_label", text("Closing Band — Button Text")],
    ],
  },
  "coaches.cta": cta,

  // Core Values
  "core-values.hero": hero(HERO_WITH_PHOTO_ON_PHONES),
  "core-values.intro": {
    phone: "Phones show the title and the text, not the small label.",
    fields: [
      ["kicker", text("Small Label Above")],
      ["title", text("Title")],
      ["description", long("Text")],
    ],
  },
  "core-values.values": { phone: "Same on phones.", fields: [["items", list("Values", undefined, valueRows(CORE_VALUE_ICONS))]] },
  "core-values.creed": {
    phone: "Phones show the quote and its author, not the small label.",
    fields: [
      ["kicker", text("Small Label Above")],
      ["quote", long("Quote")],
      ["author", text("Author")],
    ],
  },
  "core-values.cta": cta,

  // Member Policy
  "member-policy.hero": hero(HERO_WITH_PHOTO_ON_PHONES),
  "member-policy.intro": {
    phone: "Phones show the title and the text, not the small label.",
    fields: [
      ["kicker", text("Small Label Above")],
      ["title", text("Title")],
      ["description", long("Text")],
    ],
  },
  "member-policy.policies": {
    phone: "Phones show the policies, not the label above them.",
    fields: [
      ["label", text("Label Above the Policies")],
      ["items", list("Policies", undefined, BULLET_ROWS)],
    ],
  },
  "member-policy.agreement": {
    phone: "Same on phones.",
    fields: [
      ["kicker", text("Small Label Above")],
      ["title", text("Title")],
      ["description", long("Text")],
    ],
  },
  "member-policy.cta": cta,

  // Gallery
  "gallery.hero": hero(HERO_NO_PHOTO_ON_PHONES),
  "gallery.header": {
    phone: "Not shown on phones.",
    fields: [
      ["kicker", text("Small Label Above")],
      ["heading_1", text("Heading")],
      ["heading_2", text("Heading Accent (green)")],
      ["text", long("Text")],
      ["photos_label", text("Photo Count — Label")],
      ["categories_label", text("Category Count — Label")],
    ],
  },
  "gallery.cta": cta,

  // Locations
  "locations.hero": hero(HERO_WITH_PHOTO_ON_PHONES),
  "locations.details": {
    phone: "Phones show only the directions button text (under the map); the rest of this block is desktop only.",
    fields: [
      ["heading_1", text("Heading")],
      ["heading_2", text("Heading Accent (green)")],
      ["description_fallback", long("Text When the Location Has No Description", "The description itself is set in Settings → Locations.")],
      ["address_label", text("Address — Label")],
      ["phone_label", text("Phone — Label", "The phone row shows only when Site Settings has a contact phone.")],
      ["hours_label", text("Opening Hours — Label")],
      ["directions_label", text("Directions Button", "Shown in capitals on desktop.")],
    ],
  },
  "locations.facilities": {
    phone: "Same on phones.",
    fields: [
      ["heading_1", text("Heading")],
      ["heading_2", text("Heading Accent (green)")],
      ["subtitle", long("Text Under the Heading")],
      ["items", list("Facilities", undefined, { title: { label: "Title", kind: "text" }, description: { label: "Text", kind: "long" } })],
    ],
  },
  "locations.parking": {
    phone: "Same on phones.",
    fields: [
      ["heading_1", text("Heading")],
      ["heading_2", text("Heading Accent (green)")],
      ["parking_label", text("Parking — Label")],
      ["parking", list("Parking")],
      ["accessibility_label", text("Accessibility — Label")],
      ["accessibility", list("Accessibility")],
    ],
  },
  "locations.cta": cta,

  // Merch
  "merch.hero": {
    phone: "Phones show the heading and the text, without the small label or the photo.",
    fields: [
      ["kicker", text("Small Label Above")],
      ["heading_1", text("Heading")],
      ["heading_2", text("Heading Accent (green)")],
      ["subtitle", long("Text Under the Heading")],
      ["background_image_url", image("Background Photo", "Shown in black and white behind the heading.")],
    ],
  },
  "merch.catalog": {
    phone: "Phones show only the restock button text.",
    fields: [
      ["heading_1", text("Catalog Heading")],
      ["heading_2", text("Catalog Heading Accent (green)")],
      ["preview_kicker", text("Product Preview — Small Label")],
      ["restock_label", text("Restock Button", "Shown when a product is out of stock.")],
    ],
  },

  // Pricing
  "pricing.hero": hero(HERO_NO_PHOTO_ON_PHONES),
  "pricing.overview": {
    phone: "Same on phones, except the line under the daily passes and the Packages label.",
    fields: [
      ["drop_in_label", text("Visit Passes — Label")],
      ["drop_in_subtext", long("Visit Passes — Line Under")],
      ["monthly_duration_label", text("Packages — Label")],
      ["all_durations_label", text("\"All\" Duration Button")],
      ["month_suffix", text("Word After 1 (month)", "Builds the duration buttons: 1 Month.")],
      ["months_suffix", text("Word After 3, 6… (months)", "Builds the duration buttons: 3 Months.")],
      ["save_label_prefix", text("Discount Badge — Before the %", "Builds \"Save 10%\" — this is \"Save\".")],
      ["save_label_suffix", text("Discount Badge — After the %", "Usually just \"%\".")],
      ["save_vs_monthly_template", text("Saving Line on a Card", "{percent} is replaced by the saving.")],
      ["monthly_equivalent_suffix", text("After the Monthly Price", "For example \"/ month\".")],
      ["class_access_label", text("Classes Included — Label")],
      ["join_whatsapp_label", text("Card Button Text")],
      ["include_heading", text("What Every Package Includes — Heading")],
    ],
  },
  "pricing.how_to_purchase": {
    phone: "Same on phones, except the text under the title.",
    fields: [
      ["title", text("Title")],
      ["subtitle", long("Text Under the Title")],
      ["items", list("Steps", "A step shows only when its number, title and text are all filled in.", {
        step: { label: "Step Number", kind: "text" },
        title: { label: "Title", kind: "text" },
        desc: { label: "Text", kind: "long" },
      })],
      ["purchase_cta_label", text("Button Text")],
      ["notice_text", long("Note Under the Button")],
    ],
  },
  "pricing.cta": cta,

  // Schedule
  "schedule.hero": hero(HERO_NO_PHOTO_ON_PHONES),
  "schedule.labels": {
    phone: "Not shown on phones.",
    fields: [
      ["login_label", text("Login Button", "Shown to visitors who are not signed in.")],
      ["selected_date_label", text("Selected Date — Label")],
    ],
  },
  "schedule.cta": cta,

  // Testimonials
  "testimonials.hero": hero(HERO_NO_PHOTO_ON_PHONES),
  "testimonials.list": {
    phone: "Same on phones; the screenshots stack one under another.",
    fields: [
      ["heading", text("Heading Above the Google Reviews")],
      ["google_button_label", text("Google Button Text", "Opens the academy's Google listing (the link saved on the Location).")],
      ["members_heading", text("Heading Above the Member Stories")],
      ["empty_state", long("Message When There Are No Reviews")],
    ],
  },
  "testimonials.cta": cta,

  // Legal and system pages
  "terms.terms_content": {
    ...legalContent(["heading_1", "heading_2"]),
    fields: [
      ["heading_1", text("Title")],
      ["heading_2", text("Title Accent (green)")],
      ["last_updated_label", text("\"Last Updated\" Label")],
      ["last_updated", date("Last Updated")],
      ["sections", list("Sections", RICH_LIST_HINT, SECTION_ROWS)],
    ],
  },
  "privacy.privacy_content": {
    ...legalContent(["heading_1", "heading_2"]),
    fields: [
      ["heading_1", text("Title")],
      ["heading_2", text("Title Accent (green)")],
      ["last_updated_label", text("\"Last Updated\" Label")],
      ["last_updated", date("Last Updated")],
      ["sections", list("Sections", RICH_LIST_HINT, SECTION_ROWS)],
    ],
  },
  "refund-policy.content": {
    ...legalContent(["title_line_1", "title_line_2"]),
    fields: [
      ["title_line_1", text("Title")],
      ["title_line_2", text("Title Accent (green)")],
      ["last_updated", date("Last Updated")],
      ["sections", list("Sections", RICH_LIST_HINT, SECTION_ROWS)],
    ],
  },
  "cookie-policy.content": {
    ...legalContent(["title_line_1", "title_line_2"]),
    fields: [
      ["title_line_1", text("Title")],
      ["title_line_2", text("Title Accent (green)")],
      ["last_updated", date("Last Updated")],
      ["sections", list("Sections", RICH_LIST_HINT, SECTION_ROWS)],
    ],
  },
  "community-guidelines.content": {
    phone: "Same on phones.",
    fields: [
      ["title_line_1", text("Title")],
      ["title_line_2", text("Title Accent (green)")],
      ["subtitle", long("Text Under the Title")],
      ["intro_title", text("Introduction — Heading")],
      ["intro_text", long("Introduction — Text")],
      ["sections", list("Guidelines", undefined, BULLET_ROWS)],
      ["consequences_title", text("Consequences — Heading")],
      ["consequences_intro", long("Consequences — Text")],
      ["consequences", list("Consequences")],
      ["reporting_title", text("Reporting — Heading")],
      ["reporting_intro", long("Reporting — Text")],
      ["reporting_items", list("Ways to Report")],
      ["closing_title", text("Closing — Heading")],
      ["closing_text", long("Closing — Text")],
    ],
  },
  "maintenance.content": {
    phone: "Same on phones.",
    fields: [
      ["title_line_1", text("Title")],
      ["title_line_2", text("Title Accent (green)")],
      ["message_line_1", long("Message — First Line")],
      ["message_line_2", long("Message — Second Line")],
      ["eta_title", text("Back Online — Label")],
      ["eta_value", text("Back Online — When", "For example \"Within 2 hours\".")],
      ["eta_note", long("Back Online — Note")],
      ["updates_title", text("Updates — Heading")],
      ["updates", list("Updates")],
      ["support_title", text("Support — Heading")],
      ["support_intro", long("Support — Text")],
      ["support_whatsapp", text("Support — WhatsApp Number")],
      ["support_phone", text("Support — Phone Number")],
      ["footer_note", long("Note at the Bottom")],
      ["refresh_label", text("Refresh Button Text")],
    ],
  },
  "booking-success.content": {
    phone: "Same on phones.",
    fields: [
      ["title_line_1", text("Title")],
      ["title_line_2", text("Title Accent (green)")],
      ["message_line_1", long("Message — First Line")],
      ["message_line_2", long("Message — Second Line")],
      ["next_title", text("What's Next — Heading")],
      ["next_item_1_title", text("What's Next 1 — Title")],
      ["next_item_1_desc", long("What's Next 1 — Text")],
      ["next_item_2_title", text("What's Next 2 — Title")],
      ["next_item_2_desc", long("What's Next 2 — Text")],
      ["reminder_title", text("Reminder — Heading")],
      ["reminder_text", long("Reminder — Text")],
      ["button_primary", text("Main Button Text")],
      ["button_secondary", text("Second Button Text")],
      ["button_tertiary", text("Third Button Text")],
      ["footer_text", text("Bottom Line — Text")],
      ["footer_link", text("Bottom Line — Link Text")],
      ["footer_suffix", text("Bottom Line — After the Link")],
    ],
  },

  // News & Events (news and /news/<slug>)
  "news.hero": {
    phone: "Same on phones, with the photo.",
    fields: [
      ["heading_1", text("Heading")],
      ["heading_2", text("Heading Accent (green)")],
      ["subtitle", long("Text Under the Heading")],
      ["background_image_url", image("Background Photo", "Shown in black and white behind the heading of /news. An item's own page shows its cover instead.")],
    ],
  },
  "news.lists": {
    phone: "Same on phones.",
    fields: [
      ["upcoming_heading", text("Upcoming — Heading", "Above the events and competitions still to come, nearest first. Hidden while none is coming up.")],
      ["latest_heading", text("Latest & Past — Heading", "Above the news and the events that are over, newest first.")],
      ["empty_text", long("Nothing to Show", "Shown when a filter has no item at all.")],
      ["more_text", text("Show More Button", "Loads the next twelve items.")],
      ["back_text", text("Back Link", "At the top and bottom of an item's own page; opens /news.")],
    ],
  },
  "news.cta": {
    phone: "Same on phones.",
    fields: [
      ["heading", text("Heading")],
      ["subtitle", long("Text Under the Heading")],
      ["button_1_text", text("Button Text")],
      ["button_1_url", link("Button Link")],
      ["image_url", image("Background Photo", "Optional. Without one the band uses the hero photo, or is plain dark. Also closes each item's own page.")],
    ],
  },

  // Work With Us (work-with-us)
  "work-with-us.hero": {
    phone: "Same on phones, with the photo.",
    fields: [
      ["heading_1", text("Heading")],
      ["heading_2", text("Heading Accent (green)")],
      ["subtitle", long("Text Under the Heading")],
      ["button_text", text("Button Text", "Scrolls to Contact. Shown while no media kit is uploaded.")],
      ["kit_button_text", text("Button Text With a Media Kit", "Shown instead while a media kit PDF is uploaded (Contact). Also scrolls to Contact, where the download is.")],
      ["background_image_url", image("Background Photo", "Shown in black and white behind the heading.")],
    ],
  },
  "work-with-us.audience": {
    phone: "Same on phones, two numbers per row.",
    fields: [
      ["kicker", text("Small Label")],
      ["heading", text("Heading")],
      ["items", rowList("Numbers", { value: { label: "Number", kind: "text" }, label: { label: "Label", kind: "text" } }, 6, "4 to 6 numbers, for example 120+ / Active members. A row with no number is not shown; with none, the whole section is hidden.")],
    ],
  },
  "work-with-us.ways": {
    phone: "Same on phones, one card per row.",
    fields: [
      ["kicker", text("Small Label")],
      ["heading", text("Heading")],
      ["items", rowList("Cards", { icon: { label: "Icon", kind: "icon", options: WORK_WITH_US_ICONS }, title: { label: "Title", kind: "text" }, description: { label: "Text", kind: "long", startRows: 2 } }, 6, "Up to 6. One sentence each.")],
    ],
  },
  "work-with-us.proof": {
    phone: "Same on phones; the photos scroll sideways.",
    fields: [
      ["kicker", text("Small Label")],
      ["heading", text("Heading")],
      ["photos", rowList("Event Photos", { image_url: { label: "Photo", kind: "image", spec: "gallery" }, caption: { label: "Caption", kind: "text" } }, 8, "Up to 8. The section is hidden while it has no photo and no partner.")],
      ["partners_heading", text("Partners — Heading")],
      ["partners", rowList("Partner Logos", { logo_url: { label: "Logo", kind: "image", spec: "logo" }, name: { label: "Name", kind: "text" }, link_url: { label: "Link (optional)", kind: "text" } }, 12, "Up to 12. A logo with a link opens the partner's site in a new tab.")],
    ],
  },
  "work-with-us.steps": {
    phone: "Same on phones.",
    fields: [
      ["kicker", text("Small Label")],
      ["heading", text("Heading")],
      ["items", rowList("Steps", { title: { label: "Title", kind: "text" }, description: { label: "Text", kind: "long", startRows: 2 } }, 6, "Numbered in this order.")],
    ],
  },
  "work-with-us.contact": {
    phone: "Same on phones.",
    fields: [
      ["kicker", text("Small Label")],
      ["heading", text("Heading")],
      ["text", long("Text")],
      ["whatsapp_button_text", text("WhatsApp Button Text")],
      ["whatsapp_number", text("Partnership WhatsApp Number", "Leave empty to use the academy WhatsApp (Memberships → Plans → WhatsApp).")],
      ["whatsapp_message", long("WhatsApp Opening Line", "The first sentence of the WhatsApp message. After the form, the visitor's name, brand, type and message follow it; the Chat on WhatsApp button sends it alone.")],
      ["media_kit_text", text("Media Kit Link Text")],
      ["media_kit_url", { label: "Media Kit (PDF)", kind: "file", hint: "Optional, up to 20 MB, open to everyone. While one is uploaded, the hero button shows its media-kit text and this download link shows." }],
    ],
  },
  "work-with-us.cta": {
    phone: NO_CTA_ON_PHONES,
    fields: [
      ["heading", text("Heading")],
      ["subtitle", long("Text Under the Heading")],
      ["button_1_text", text("Button Text", "Scrolls to Contact, like the hero button.")],
      ["image_url", image("Background Photo", "Optional. Without one the band uses the hero photo, or is plain dark.")],
    ],
  },
};

/** The section's fields in page order, then any saved key the registry does not know. */
export function orderedFields(slug: string, sectionKey: string, keys: string[]): { key: string; meta?: PageFieldMeta }[] {
  const meta = PAGE_FIELD_META[`${slug}.${sectionKey}`];
  if (!meta) return keys.map((key) => ({ key }));
  const known = meta.fields.filter(([key]) => keys.includes(key)).map(([key, m]) => ({ key, meta: m }));
  const extra = keys.filter((key) => !meta.fields.some(([k]) => k === key)).map((key) => ({ key }));
  return [...known, ...extra];
}
