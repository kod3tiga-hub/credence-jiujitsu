// Registry of the editable sections each public branch page supports, seeded with
// the SAME default content the page components fall back to. The Pages editor uses
// this to surface every section as editable (even before a DB row exists); saving a
// section creates its page_content row with identical content, so the public page
// looks unchanged until the admin actually edits it.
//
// NOTE: keep these defaults in sync with the matching page components
// (About.tsx, CoachesPage.tsx, PricingPage.tsx, etc.).

import { PAGE_CTA_DEFAULTS } from "./pageCtaDefaults";
import { withRichBodies } from "./richText";

export interface PageSectionDef {
  key: string;
  name: string;
  content: Record<string, any>;
}

// About
const ABOUT_SHOWCASE = {
  kicker: "Who We Are",
  titleLine1: "THE MAT",
  titleLine2: "IS OURS.",
  description:
    "Credence isn't just a gym - it's a community built on respect, sweat, and growth. We blend the traditional discipline of Brazilian Jiu-Jitsu with an energy that's distinctly Jakarta. No ego. All mat.",
  tags: ["Est. 2021", "Jakarta Utara", "IBJJF Affiliated", "All Levels Welcome"],
  buttonText: "Our Story",
  buttonUrl: "/locations",
  statNumber: "100%",
  statLabel: "Mat Culture",
  imageUrl: "",
  teamImageUrl: "",
};

const ABOUT_STORY = {
  pullQuote:
    "We believe that Brazilian Jiu-Jitsu is more than a martial art — it's a way of life that builds character, discipline, and lasting bonds.",
  paragraphs: [
    "Credence BJJ Academy was founded in 2014 with a clear purpose: to build a world-class training environment where practitioners of every level can grow, be challenged, and belong to something greater than themselves.",
    "What started as a small group of passionate grapplers has grown into a thriving community of dedicated martial artists. Our experienced coaches bring decades of combined knowledge, guiding every student toward their full potential.",
  ],
  closing:
    "At Credence, Jiu-Jitsu is more than a sport — it is a lifestyle, a discipline, and a path to becoming the best version of yourself.",
};

const ABOUT_MISSION_VISION = {
  mission_label: "Mission",
  vision_label: "Vision",
  mission:
    "To provide world-class Brazilian Jiu-Jitsu training in a safe, inclusive environment that empowers individuals to achieve their personal best while building lasting friendships and a strong sense of community.",
  vision:
    "To be the premier BJJ academy known for developing technically proficient practitioners who embody the core values of respect, discipline, and continuous improvement both on and off the mat.",
};

const ABOUT_VALUES = [
  { icon: "Shield", title: "RESPECT", description: "Mutual respect is the foundation of our community on and off the mat." },
  { icon: "Target", title: "DISCIPLINE", description: "Consistent practice and dedication drive success in everything we do." },
  { icon: "Heart", title: "PASSION", description: "Our love for BJJ drives us to continuously improve and share the art." },
  { icon: "Users", title: "COMMUNITY", description: "A family united by the gentle art, supporting each other's growth." },
  { icon: "Award", title: "EXCELLENCE", description: "We strive for the highest standards in training and personal development." },
  { icon: "Lightbulb", title: "GROWTH", description: "Embracing challenges as opportunities to learn and evolve." },
];

const ABOUT_STATS = [
  { number: "50+", label: "Members" },
  { number: "7+", label: "Years" },
  { number: "25+", label: "Classes" },
  { number: "100%", label: "Passion" },
];

// Pricing
// Scalar labels for the daily-pass / duration / package-grid sections.
// `{percent}` is a placeholder the page interpolates.
const PRICING_OVERVIEW = {
  drop_in_label: "For visitors",
  drop_in_subtext: "Not a member yet? Try a class with a Visit Pass. No monthly commitment.",
  monthly_duration_label: "Monthly membership · choose duration",
  all_durations_label: "All Packages",
  month_suffix: "Month",
  months_suffix: "Months",
  save_label_prefix: "Save",
  save_label_suffix: "%",
  monthly_equivalent_suffix: "/mo equivalent",
  save_vs_monthly_template: "Save {percent}% vs monthly",
  join_whatsapp_label: "Join via WhatsApp",
  class_access_label: "Classes Included",
  include_heading: "Membership Access Includes",
};

// Steps live under `items` so the Pages editor renders its object-list editor
// (it only does so for the keys items/categories/sections).
const PRICING_HOW_TO = {
  title: "How to Purchase",
  subtitle: "Getting started is easy!",
  items: [
    { step: "1", title: "Contact Us", desc: "Message us on WhatsApp to choose your plan" },
    { step: "2", title: "Make Payment", desc: "Transfer to our bank account and send proof" },
    { step: "3", title: "Start Training", desc: "Your membership is activated and you're ready!" },
  ],
  purchase_cta_label: "Purchase via WhatsApp",
  notice_text:
    "Kids program is available for ages 5-15. Parents are welcome to observe the first session.",
};

// Coach Detail (`/coaches/:id`)
// Shared editorial "cover story" chrome for every coach detail page. The per-coach
// content (name, belt, bio, story, quote, coverlines, vitals, classes, lineage,
// social) comes from the coach record + schedule; only this reusable chrome is CMS
// copy. `{name}` in cta_subtitle is interpolated with the coach's first name.
const COACH_DETAIL = {
  cover_story_kicker: "Cover Story · Credence Coaches",
  record_label: "Record",
  credentials_label: "Credentials",
  vitals_label: "Vitals",
  story_eyebrow: "The Story",
  rundown_eyebrow: "The Rundown",
  rundown_heading: "Classes I Teach",
  rundown_link_label: "Full schedule",
  lineage_eyebrow: "Pedigree",
  lineage_heading: "Lineage & Affiliation",
  lineage_note: "Traced through certified black belts with a strong competition pedigree.",
  base_location: "Jakarta, Indonesia",
  cta_eyebrow: "Roll with the best",
  cta_heading_prefix: "Train With",
  cta_subtitle: "Join one of {name}'s classes. Your first session is free for new members.",
  cta_primary_label: "Join",
};

// Core Values
const CORE_VALUES_INTRO = {
  kicker: "What We Stand For",
  title: "The principles we train by",
  description:
    "Credence is more than a gym. These are the values that shape how we train, how we treat each other, and how we grow — the standard every member is held to and supported by.",
};

const CORE_VALUES_ITEMS = [
  { icon: "Shield", title: "RESPECT", description: "Every training partner, every belt, and every visitor is treated with respect — on the mat and off it." },
  { icon: "Target", title: "DISCIPLINE", description: "Show up, do the work, and stay consistent. Progress in BJJ is built one honest rep at a time." },
  { icon: "Handshake", title: "HUMILITY", description: "Leave your ego at the door. Tap, learn, and come back sharper the next round." },
  { icon: "Users", title: "COMMUNITY", description: "We rise together. Support your teammates and make newcomers feel like they belong from day one." },
  { icon: "Flame", title: "GRIT", description: "Hard rounds build hard people. We embrace the struggle and keep moving forward." },
  { icon: "Compass", title: "INTEGRITY", description: "Train honestly, roll safe, and do the right thing even when no one is watching." },
];

const CORE_VALUES_CREED = {
  kicker: "The Credence Code",
  quote: "Train with purpose. Roll with respect. Grow with the team.",
  author: "— The Credence Jiu Jitsu Team",
};

// Member Policy
const MEMBER_POLICY_INTRO = {
  kicker: "The Ground Rules",
  title: "Training at Credence",
  description:
    "These policies keep the mat safe, fair, and welcoming for everyone. By training with us, every member agrees to uphold them. If anything is unclear, our team is always happy to help.",
};

const MEMBER_POLICY_ITEMS = [
  {
    title: "Membership & Billing",
    intro: "Keeping your membership active and your account clear.",
    bullets: [
      "Memberships are billed per the plan you choose (monthly, package, or daily pass).",
      "Payment is due before your membership period begins; access pauses while a payment is outstanding.",
      "Please keep your contact details up to date so we can reach you about your account.",
    ],
  },
  {
    title: "Attendance & Booking",
    intro: "Reserving and attending your classes.",
    bullets: [
      "Book your spot in advance — classes have limited capacity.",
      "Cancel at least 4 hours ahead if you can't attend so another member can take the slot.",
      "Arrive 10 minutes early to change and warm up; late arrivals may be asked to sit out for safety.",
    ],
  },
  {
    title: "Mat Etiquette & Conduct",
    intro: "How we treat each other on the mat.",
    bullets: [
      "Respect all instructors, training partners, and their instruction.",
      "Match your intensity to your partner's level and experience.",
      "No coaching from the sidelines during another instructor's class.",
    ],
  },
  {
    title: "Hygiene & Safety",
    intro: "Protecting everyone who trains here.",
    bullets: [
      "Wear a clean gi or rashguard, keep nails trimmed, and no shoes on the mat.",
      "Cover any cuts and stay home if you're sick or have a contagious skin condition.",
      "Tap early and often — and release immediately the moment your partner taps.",
    ],
  },
  {
    title: "Kids & Guardians",
    intro: "Extra care for our youngest members.",
    bullets: [
      "A parent or guardian must register and provide consent for members under 18.",
      "Guardians are welcome to observe from the designated area.",
      "Children should be picked up promptly after class.",
    ],
  },
  {
    title: "Rules of Membership",
    intro: "From the General Membership Terms and Conditions.",
    bullets: [
      "Memberships are with Credence Jiu Jitsu, not with individual trainers, and are non-transferable. We may ask for photo ID as a condition of entry.",
      "All written notices — including freeze and cancellation requests — go by WhatsApp to the official number, +62 813-9977-7680. Verbal notices, or notices sent to a trainer, by email or any other channel, are not formal notice.",
      "We may suspend or rescind a membership after a breach of the Terms, and may update the Terms and membership fees with reasonable notice.",
      "CCTV runs in all general purpose areas and on the gym floor — never in the bathrooms, changing rooms or Studio.",
      "Photos and video may be used to promote the academy, including news on our website and social media; tell a staff member or WhatsApp us to opt out, and use stops immediately.",
    ],
  },
  {
    title: "Cancellation & Refunds",
    intro: "Pausing, cancelling, or refunding your membership.",
    bullets: [
      "Freeze and cancellation requests are made by WhatsApp to +62 813-9977-7680 — see Rules of Membership.",
      "Drop-in and daily passes are non-refundable once purchased.",
      "Refund eligibility for longer plans follows our refund policy — ask our team for details.",
    ],
  },
];

const MEMBER_POLICY_AGREEMENT = {
  kicker: "Agreement",
  title: "By training with us, you agree to these policies",
  description:
    "This member policy works alongside our Terms of Service, Privacy Policy, and Community Guidelines. We may update it from time to time; the latest version always lives on this page.",
};

// --- Locations (facilities + parking) ---
const LOCATIONS_FACILITIES = {
  heading_1: "WORLD-CLASS",
  heading_2: "FACILITIES",
  subtitle: "Train in comfort with our premium facilities and equipment",
  items: [
    { title: "Premium Mats", description: "High-quality Brazilian mats for safe training" },
    { title: "Clean Facilities", description: "Sanitized daily for your health and safety" },
    { title: "Changing Rooms", description: "Separate facilities with shower amenities" },
    { title: "Equipment", description: "Gis, training dummies, and more available" },
  ],
};

const LOCATIONS_PARKING = {
  heading_1: "PARKING &",
  heading_2: "ACCESSIBILITY",
  parking_label: "Parking",
  accessibility_label: "Accessibility",
  parking: ["Free parking available on-site", "Street parking nearby", "Well-lit parking area"],
  accessibility: ["Wheelchair accessible entrance", "Ground floor location", "Accessible facilities"],
};


// --- Testimonials --- Same shape as every other PageHero page (heading_1 / heading_2 / subtitle /
// image).
const TESTIMONIALS_HERO = {
  heading_1: "ALL",
  heading_2: "TESTIMONIALS",
  subtitle: "Read what members and Google reviewers say about training at Credence Jiu Jitsu Academy.",
  background_image_url: "",
};

// Google review screenshots on top, then the member stories.
const TESTIMONIALS_LIST = {
  heading: "Student & Community Feedback",
  google_button_label: "Read all reviews on Google",
  members_heading: "From our members",
  empty_state: "No testimonials available yet.",
};

// --- Cookie policy ---
const COOKIE_POLICY_CONTENT = {
  title_line_1: "COOKIE",
  title_line_2: "POLICY",
  last_updated: "2026-10-01",
  sections: [
    {
      heading: "1. What are cookies?",
      content: "Cookies are small data files that a website places on your device. Similar technologies, such as your browser's local storage and session storage, work the same way for the purposes of this policy. They are used to make a website work, to remember your choices, and to keep you signed in.",
    },
    {
      heading: "2. How we use them",
      content: "PT Kesenian Melipat Manusia (\"we\", \"us\", \"our\"), doing business as Credence Jiu Jitsu, uses cookies and browser storage on credencejiujitsu.com only to run the website and member portal. We do not use advertising cookies, we do not run analytics or tracking tools, and we do not sell or share data for targeted advertising.",
    },
    {
      heading: "3. Essential storage (always on)",
      content: "These items are strictly necessary. Without them you could not sign in or use the portal, so they cannot be switched off.",
      bullets: [
        "Sign-in session (sb-…-auth-token, browser local storage): keeps you signed in. Persistent if you tick \"Keep me signed in\", otherwise cleared when you close the browser. Set by our authentication provider, Supabase.",
        "Sign-in preference (keep-signed-in markers, local and session storage): remembers whether you chose to stay signed in, and whether this browser tab is still open.",
        "Sign-in attempt counter (lockout, local storage): counts failed sign-in attempts for an email address and pauses sign-in for 15 minutes after five failures.",
        "Security check (Cloudflare Turnstile): protects sign-in, sign-up and password reset against bots. Cloudflare may set a short-lived cookie, such as __cf_bm, for up to 30 minutes.",
        "Google sign-in (Google Identity Services): only loaded if you choose to continue with Google. Google may set its own cookies.",
        "Error recovery (session storage): lets the page reload once by itself after a new version of the site is released.",
      ],
    },
    {
      heading: "4. Preference storage",
      content: "These items remember your choices and make pages load faster. They hold no passwords.",
      bullets: [
        "Content cache (credence-rq-cache, local storage): a copy of public site content such as classes, coaches and plans, kept for up to 24 hours.",
        "Active member (activeMember, local storage): which family member you are acting as in the portal.",
        "Schedule view (schedule-view, local storage): whether you last used the daily or weekly schedule.",
        "Dismissed notices (local storage): announcements and important updates you have closed.",
      ],
    },
    {
      heading: "5. Push notifications",
      content: "If you switch on push notifications, your browser registers a device with our notification provider, OneSignal, and a service worker is installed on that device. Nothing is registered unless you turn the switch on. You can turn it off at any time in your notification settings or in your browser.",
    },
    {
      heading: "6. How can I control cookies?",
      content: "You can delete or block cookies and site storage in your browser settings. Because the essential items above are needed to sign in, blocking them will stop sign-in from working, although the public pages will still load. Instructions for the main browsers are available from Chrome, Firefox, Safari, Edge and Opera.",
    },
    {
      heading: "7. Changes to this policy",
      content: "We may update this Cookie Policy when the storage we use changes or when the law requires it. The date at the top shows when it was last updated.",
    },
    {
      heading: "8. Contact us",
      content: "If you have any questions about our use of cookies, email credencejiujitsu@gmail.com or write to PT Kesenian Melipat Manusia, Jl. Boulevard Bukit Gading Raya No.A9-12 Lantai 2, Kelapa Gading Barat, Jakarta Utara, DKI Jakarta 14240, Indonesia. Phone / WhatsApp: +62 813 9977 7680. How we handle your personal information is explained in our Privacy Policy (https://www.credencejiujitsu.com/privacy), and the rules for using the website are in our Terms of Service (https://www.credencejiujitsu.com/terms).",
    },
  ],
};

// --- Refund policy ---
const REFUND_POLICY_CONTENT = {
  title_line_1: "REFUND",
  title_line_2: "POLICY",
  last_updated: "2026-04-13",
  sections: [
    {
      heading: "1. General Policy",
      content: "At Credence Mat BJJ Academy, we strive to provide excellent service to all our members. This Refund Policy outlines the circumstances under which refunds may be granted.",
    },
    {
      heading: "2. Membership Fees",
      bullets: [
        "All membership fees are non-refundable once paid.",
        "In exceptional circumstances, pro-rated refunds may apply.",
        "Membership freeze can be requested for valid medical/travel reasons.",
      ],
    },
    {
      heading: "3. Refund Process",
      bullets: [
        "Submit your request with transaction details and reason.",
        "Include supporting documents when applicable.",
        "Approved refunds are processed within 14 business days.",
      ],
    },
    {
      heading: "4. Contact Information",
      bullets: [
        "Phone / WhatsApp: +62 813-9977-7680",
      ],
    },
  ],
};

// --- Community guidelines ---
const COMMUNITY_GUIDELINES_CONTENT = {
  title_line_1: "COMMUNITY",
  title_line_2: "GUIDELINES",
  subtitle: "Our code of conduct for building a respectful, safe, and thriving BJJ community",
  intro_title: "Our Core Values",
  intro_text:
    "At Credence Mat BJJ Academy, we are more than just a gym. Our community is built on mutual respect, continuous learning, and safety.",
  sections: [
    {
      title: "1. Respect Everyone",
      intro: "Treat all members equally regardless of rank, age, or background.",
      bullets: [
        "Address instructors and teammates respectfully.",
        "Help beginners feel welcome.",
        "Avoid discriminatory language and behavior.",
      ],
    },
    {
      title: "2. Safety First",
      intro: "Your safety and your partner's safety are always top priority.",
      bullets: [
        "Tap early and stop immediately when your partner taps.",
        "Match intensity to your partner's level.",
        "Do not train while sick or injured.",
      ],
    },
    {
      title: "3. Hygiene Standards",
      intro: "Good hygiene protects everyone on the mat.",
      bullets: [
        "Wear clean gear and trim nails.",
        "No shoes on the mat.",
        "Cover cuts and skin issues before training.",
      ],
    },
  ],
  consequences_title: "Consequences",
  consequences_intro: "Violations may result in warnings, suspension, or expulsion.",
  consequences: [
    "Verbal warning from instructors or management",
    "Written warning and follow-up meeting",
    "Temporary suspension from training",
    "Permanent expulsion for serious violations",
  ],
  reporting_title: "Reporting Concerns",
  reporting_intro: "If you witness behavior violating these guidelines, report it immediately.",
  reporting_items: [
    "Speak to any instructor or coach",
    "WhatsApp: +62 813-9977-7680",
  ],
  closing_title: "Train Hard. Stay Humble.",
  closing_text: "Together, we build not just better grapplers, but better people.",
};

// --- Maintenance ---
const MAINTENANCE_CONTENT = {
  title_line_1: "UNDER",
  title_line_2: "MAINTENANCE",
  message_line_1: "We're currently performing scheduled maintenance to improve your experience.",
  message_line_2: "Our website will be back online shortly. Thank you for your patience!",
  eta_title: "Estimated Time",
  eta_value: "2 Hours",
  eta_note: "Expected completion: Today at 6:00 PM",
  updates_title: "What We're Improving",
  updates: [
    "Enhanced booking system performance",
    "Database optimization",
    "Security updates",
    "User interface improvements",
  ],
  support_title: "Need Immediate Assistance?",
  support_intro: "For urgent matters during maintenance, please contact us:",
  support_whatsapp: "+62 813-9977-7680",
  support_phone: "+62 813-9977-7680",
  footer_note: "This page will automatically refresh when maintenance is complete.",
  refresh_label: "Refresh Now",
};


// --- Booking success ---
const BOOKING_SUCCESS_CONTENT = {
  title_line_1: "BOOKING",
  title_line_2: "CONFIRMED!",
  message_line_1: "Your class has been successfully booked!",
  message_line_2: "You can see the details any time in My Schedule.",
  next_title: "What's Next?",
  next_item_1_title: "Check Your Schedule",
  next_item_1_desc: "View your upcoming classes in your dashboard",
  next_item_2_title: "Arrive 10 Minutes Early",
  next_item_2_desc: "Please check in at the front desk before class",
  reminder_title: "Important Reminder",
  reminder_text: "Please cancel at least 4 hours in advance if you cannot attend to avoid penalties and free the spot for another member.",
  button_primary: "View My Schedule",
  button_secondary: "Book Another Class",
  button_tertiary: "Home",
  footer_text: "Questions about your booking?",
  footer_link: "Contact us",
  footer_suffix: "or message us on WhatsApp at +62 813-9977-7680",
};

// --- Legal (terms / privacy) ---
// Real copy lives in page_content. These are the
// shape-defining fallbacks so the section is discoverable in the Pages editor and
// the page never renders "Content not available" on a fresh database.
const TERMS_CONTENT = {
  heading_1: "TERMS OF",
  heading_2: "SERVICE",
  last_updated_label: "Last updated:",
  last_updated: "2026-10-06",
  sections: [
    {
      heading: "AGREEMENT TO OUR LEGAL TERMS",
      content: `We are PT Kesenian Melipat Manusia, doing business as Credence Jiu Jitsu ("Company," "we," "us," "our"), a company registered in Indonesia at Jl. Boulevard Bukit Gading Raya No.A9-12 Lantai 2, RT.15/RW.3, Kelapa, Gading Barat, Jakarta, Daerah Khusus Ibukota Jakarta 14240, Jakarta Utara, DKI Jakarta 14240.

We operate the website credencejiujitsu.com (the "Site"), as well as any other related products and services that refer or link to these legal terms (the "Legal Terms") (collectively, the "Services").

Credence Jiu Jitsu is a Brazilian Jiu-Jitsu academy. Through our website (https://www.credencejiujitsu.com) and member portal, visitors can view our classes, class schedule, coaches, membership plans and merchandise. Registered members can book and cancel classes, check in to sessions, manage their membership, upload payment proofs, order academy merchandise, and manage the accounts of children in their care. Our coaches use the portal to check in to the sessions they teach.

You can contact us by phone or WhatsApp at +62 813 9977 7680, email at credencejiujitsu@gmail.com, or by mail to Jl. Boulevard Bukit Gading Raya No.A9-12 Lantai 2, RT.15/RW.3, Kelapa, Gading Barat, Jakarta, Daerah Khusus Ibukota Jakarta 14240, Jakarta Utara, DKI Jakarta 14240, Indonesia.

These Legal Terms constitute a legally binding agreement made between you, whether personally or on behalf of an entity ("you"), and PT Kesenian Melipat Manusia, concerning your access to and use of the Services. You agree that by accessing the Services, you have read, understood, and agreed to be bound by all of these Legal Terms. IF YOU DO NOT AGREE WITH ALL OF THESE LEGAL TERMS, THEN YOU ARE EXPRESSLY PROHIBITED FROM USING THE SERVICES AND YOU MUST DISCONTINUE USE IMMEDIATELY.

Supplemental terms and conditions or documents that may be posted on the Services from time to time are hereby expressly incorporated herein by reference. We reserve the right, in our sole discretion, to make changes or modifications to these Legal Terms at any time and for any reason. We will alert you about any changes by updating the "Last updated" date of these Legal Terms, and you waive any right to receive specific notice of each such change. It is your responsibility to periodically review these Legal Terms to stay informed of updates. You will be subject to, and will be deemed to have been made aware of and to have accepted, the changes in any revised Legal Terms by your continued use of the Services after the date such revised Legal Terms are posted.

You must be at least 18 years old to create your own account. Members under 18 cannot register themselves: a parent or guardian adds them as a child member from their own account, books classes for them, and is responsible for their use of the Services, and the parent or guardian must read and agree to these Legal Terms on their behalf.

These Legal Terms should be read together with our Privacy Policy (https://www.credencejiujitsu.com/privacy), Cookie Policy (https://www.credencejiujitsu.com/cookie-policy) and Refund Policy (https://www.credencejiujitsu.com/refund-policy).

We recommend that you print a copy of these Legal Terms for your records.`,
    },
    {
      heading: "1. OUR SERVICES",
      content: "The information provided when using the Services is not intended for distribution to or use by any person or entity in any jurisdiction or country where such distribution or use would be contrary to law or regulation or which would subject us to any registration requirement within such jurisdiction or country. Accordingly, those persons who choose to access the Services from other locations do so on their own initiative and are solely responsible for compliance with local laws, if and to the extent local laws are applicable.",
    },
    {
      heading: "2. INTELLECTUAL PROPERTY RIGHTS",
      content: `Our intellectual property

We are the owner or the licensee of all intellectual property rights in our Services, including all source code, databases, functionality, software, website designs, audio, video, text, photographs, and graphics in the Services (collectively, the "Content"), as well as the trademarks, service marks, and logos contained therein (the "Marks").

Our Content and Marks are protected by copyright and trademark laws (and various other intellectual property rights and unfair competition laws) and treaties around the world.

The Content and Marks are provided in or through the Services "AS IS" for your personal, non-commercial use only.

Your use of our Services

Subject to your compliance with these Legal Terms, including the "PROHIBITED ACTIVITIES" section below, we grant you a non-exclusive, non-transferable, revocable license to:
- access the Services; and
- download or print a copy of any portion of the Content to which you have properly gained access,
solely for your personal, non-commercial use.

Except as set out in this section or elsewhere in our Legal Terms, no part of the Services and no Content or Marks may be copied, reproduced, aggregated, republished, uploaded, posted, publicly displayed, encoded, translated, transmitted, distributed, sold, licensed, or otherwise exploited for any commercial purpose whatsoever, without our express prior written permission.

If you wish to make any use of the Services, Content, or Marks other than as set out in this section or elsewhere in our Legal Terms, please address your request to: credencejiujitsu@gmail.com. If we ever grant you the permission to post, reproduce, or publicly display any part of our Services or Content, you must identify us as the owners or licensors of the Services, Content, or Marks and ensure that any copyright or proprietary notice appears or is visible on posting, reproducing, or displaying our Content.

We reserve all rights not expressly granted to you in and to the Services, Content, and Marks.

Any breach of these Intellectual Property Rights will constitute a material breach of our Legal Terms and your right to use our Services will terminate immediately.

Your submissions and contributions

Please review this section and the "PROHIBITED ACTIVITIES" section carefully prior to using our Services to understand the (a) rights you give us and (b) obligations you have when you post or upload any content through the Services.

Submissions: By directly sending us any question, comment, suggestion, idea, feedback, or other information about the Services ("Submissions"), you agree to assign to us all intellectual property rights in such Submission. You agree that we shall own this Submission and be entitled to its unrestricted use and dissemination for any lawful purpose, commercial or otherwise, without acknowledgment or compensation to you.

Contributions: The Services let you add content to your account, such as a profile photo, a bio, your training story, and the payment proofs you upload ("Contributions"). Any Submission that is publicly posted shall also be treated as a Contribution.

You understand that your profile photo, bio, and belt may be viewable by other members of the Services, depending on the privacy settings you choose in the member portal. Payment proofs are seen only by our staff.

When you post Contributions, you grant us a license (including use of your name, trademarks, and logos): By posting any Contributions, you grant us an unrestricted, unlimited, irrevocable, perpetual, non-exclusive, transferable, royalty-free, fully-paid, worldwide right, and license to: use, copy, reproduce, distribute, sell, resell, publish, broadcast, retitle, store, publicly perform, publicly display, reformat, translate, excerpt (in whole or in part), and exploit your Contributions (including, without limitation, your image, name, and voice) for any purpose, commercial, advertising, or otherwise, to prepare derivative works of, or incorporate into other works, your Contributions, and to sublicense the licenses granted in this section. Our use and distribution may occur in any media formats and through any media channels.

This license includes our use of your name, company name, and franchise name, as applicable, and any of the trademarks, service marks, trade names, logos, and personal and commercial images you provide.

You are responsible for what you post or upload: By sending us Submissions and/or posting Contributions through any part of the Services, you:
- confirm that you have read and agree with our "PROHIBITED ACTIVITIES" and will not post, send, publish, upload, or transmit through the Services any Submission nor post any Contribution that is illegal, harassing, hateful, harmful, defamatory, obscene, bullying, abusive, discriminatory, threatening to any person or group, sexually explicit, false, inaccurate, deceitful, or misleading;
- to the extent permissible by applicable law, waive any and all moral rights to any such Submission and/or Contribution;
- warrant that any such Submission and/or Contributions are original to you or that you have the necessary rights and licenses to submit such Submissions and/or Contributions and that you have full authority to grant us the above-mentioned rights in relation to your Submissions and/or Contributions; and
- warrant and represent that your Submissions and/or Contributions do not constitute confidential information.

You are solely responsible for your Submissions and/or Contributions and you expressly agree to reimburse us for any and all losses that we may suffer because of your breach of (a) this section, (b) any third party's intellectual property rights, or (c) applicable law.

We may remove or edit your Content: Although we have no obligation to monitor any Contributions, we shall have the right to remove or edit any Contributions at any time without notice if in our reasonable opinion we consider such Contributions harmful or in breach of these Legal Terms. If we remove or edit any such Contributions, we may also suspend or disable your account and report you to the authorities.

Copyright infringement

We respect the intellectual property rights of others. If you believe that any material available on or through the Services infringes upon any copyright you own or control, please immediately refer to the "COPYRIGHT INFRINGEMENTS" section below.`,
    },
    {
      heading: "3. USER REPRESENTATIONS",
      content: `By using the Services, you represent and warrant that: (1) all registration information you submit will be true, accurate, current, and complete; (2) you will maintain the accuracy of such information and promptly update such registration information as necessary; (3) you have the legal capacity and you agree to comply with these Legal Terms; (4) you are at least 18 years old; (5) you are not a minor in the jurisdiction in which you reside, or if a minor, you have received parental permission to use the Services; (5a) any child you add to your account is a child in your care, and you are their parent or legal guardian; (6) you will not access the Services through automated or non-human means, whether through a bot, script or otherwise; (7) you will not use the Services for any illegal or unauthorized purpose; and (8) your use of the Services will not violate any applicable law or regulation.

If you provide any information that is untrue, inaccurate, not current, or incomplete, we have the right to suspend or terminate your account and refuse any and all current or future use of the Services (or any portion thereof).`,
    },
    {
      heading: "4. USER REGISTRATION",
      content: "You need an account to book classes, manage a membership, or order merchandise. You can register with an email address and password, or sign in with Google. You agree to keep your password confidential and will be responsible for all use of your account and password. An account may also be created for you by our staff, in which case you will receive a temporary password that you should change. We reserve the right to change a display name you choose if we determine, in our sole discretion, that it is inappropriate, obscene, or otherwise objectionable.",
    },
    {
      heading: "5. PRODUCTS",
      content: "We make every effort to display as accurately as possible the colors, features, specifications, and details of the products available on the Services. However, we do not guarantee that the colors, features, specifications, and details of the products will be accurate, complete, reliable, current, or free of other errors, and your electronic display may not accurately reflect the actual colors and details of the products. All products are subject to availability, and we cannot guarantee that items will be in stock. We reserve the right to discontinue any products at any time for any reason. Prices for all products are subject to change.",
    },
    {
      heading: "6. PURCHASES AND PAYMENT",
      content: `We accept the following forms of payment:
- Bank Transfer to the academy bank accounts shown in the member portal

We do not take card payments through the Services and we never store card details. To pay for a membership plan or a merchandise order, transfer the amount shown and upload a photo or screenshot of your transfer (the payment proof) in the member portal. Our staff check every payment proof. A membership starts, or an order is confirmed, only after the payment has been verified. If a payment proof cannot be verified, it is marked as not accepted and you will be told why.

You agree to provide current, complete, and accurate account information for all purchases made via the Services, and to keep your email address and phone number up to date so that we can complete your purchases and contact you as needed. All payments shall be in Indonesian Rupiah (IDR). We may change prices at any time; the price that applies is the price shown when you submit your payment proof or place your order.

Merchandise orders are collected at the academy. When an order is ready, it is marked "Ready for Pickup" in the member portal.

We reserve the right to correct any errors or mistakes in pricing, even if we have already requested or received payment. We reserve the right to refuse any order placed through the Services. We may, in our sole discretion, limit or cancel quantities purchased per person, per household, or per order. We reserve the right to limit or prohibit orders that, in our sole judgment, appear to be placed by dealers, resellers, or distributors.`,
    },
    {
      heading: "7. RETURN POLICY",
      content: "Please review our Refund Policy prior to making any purchases: https://www.credencejiujitsu.com/refund-policy",
    },
    {
      heading: "8. PROHIBITED ACTIVITIES",
      content: `You may not access or use the Services for any purpose other than that for which we make the Services available. The Services may not be used in connection with any commercial endeavors except those that are specifically endorsed or approved by us.

As a user of the Services, you agree not to:
- Systematically retrieve data or other content from the Services to create or compile, directly or indirectly, a collection, compilation, database, or directory without written permission from us.
- Trick, defraud, or mislead us and other users, especially in any attempt to learn sensitive account information such as user passwords.
- Circumvent, disable, or otherwise interfere with security-related features of the Services, including features that prevent or restrict the use or copying of any Content or enforce limitations on the use of the Services and/or the Content contained therein.
- Disparage, tarnish, or otherwise harm, in our opinion, us and/or the Services.
- Use any information obtained from the Services in order to harass, abuse, or harm another person.
- Make improper use of our support services or submit false reports of abuse or misconduct.
- Use the Services in a manner inconsistent with any applicable laws or regulations.
- Engage in unauthorized framing of or linking to the Services.
- Upload or transmit (or attempt to upload or to transmit) viruses, Trojan horses, or other material, including excessive use of capital letters and spamming (continuous posting of repetitive text), that interferes with any party's uninterrupted use and enjoyment of the Services or modifies, impairs, disrupts, alters, or interferes with the use, features, functions, operation, or maintenance of the Services.
- Engage in any automated use of the system, such as using scripts to send comments or messages, or using any data mining, robots, or similar data gathering and extraction tools.
- Delete the copyright or other proprietary rights notice from any Content.
- Attempt to impersonate another user or person or use the username of another user.
- Upload or transmit (or attempt to upload or to transmit) any material that acts as a passive or active information collection or transmission mechanism, including without limitation, clear graphics interchange formats ("gifs"), 1×1 pixels, web bugs, cookies, or other similar devices (sometimes referred to as "spyware" or "passive collection mechanisms" or "pcms").
- Interfere with, disrupt, or create an undue burden on the Services or the networks or services connected to the Services.
- Harass, annoy, intimidate, or threaten any of our employees or agents engaged in providing any portion of the Services to you.
- Attempt to bypass any measures of the Services designed to prevent or restrict access to the Services, or any portion of the Services.
- Copy or adapt the Services' software, including but not limited to Flash, PHP, HTML, JavaScript, or other code.
- Except as permitted by applicable law, decipher, decompile, disassemble, or reverse engineer any of the software comprising or in any way making up a part of the Services.
- Except as may be the result of standard search engine or Internet browser usage, use, launch, develop, or distribute any automated system, including without limitation, any spider, robot, cheat utility, scraper, or offline reader that accesses the Services, or use or launch any unauthorized script or other software.
- Use a buying agent or purchasing agent to make purchases on the Services.
- Make any unauthorized use of the Services, including collecting usernames and/or email addresses of users by electronic or other means for the purpose of sending unsolicited email, or creating user accounts by automated means or under false pretenses.
- Use the Services as part of any effort to compete with us or otherwise use the Services and/or the Content for any revenue-generating endeavor or commercial enterprise.
- Use the Services to advertise or offer to sell goods and services.
- Sell or otherwise transfer your profile.
- Share your account, membership, or bookings with another person, or book a class on someone else's behalf without their permission.
- Upload a false, altered, or someone else's payment proof.
- Provide false information about your age, identity, or your relationship to a child you register as their parent or guardian.
- Check in to a class you are not attending in person.
- Upload a profile photo or bio that is offensive, misleading, or shows another person without their consent.
- Use friend requests or other features to harass, spam, or contact members who do not wish to be contacted.`,
    },
    {
      heading: "9. USER GENERATED CONTRIBUTIONS",
      content: `The Services let you add a profile photo, a bio, your training story, and other information to your account, and to upload payment proofs (collectively, "Contributions"). Your profile photo, bio, and belt may be viewable by other members, depending on your privacy settings. When you create or make available any Contributions, you thereby represent and warrant that:
- The creation, distribution, transmission, public display, or performance, and the accessing, downloading, or copying of your Contributions do not and will not infringe the proprietary rights, including but not limited to the copyright, patent, trademark, trade secret, or moral rights of any third party.
- You are the creator and owner of or have the necessary licenses, rights, consents, releases, and permissions to use and to authorize us, the Services, and other users of the Services to use your Contributions in any manner contemplated by the Services and these Legal Terms.
- You have the written consent, release, and/or permission of each and every identifiable individual person in your Contributions to use the name or likeness of each and every such identifiable individual person to enable inclusion and use of your Contributions in any manner contemplated by the Services and these Legal Terms.
- Your Contributions are not false, inaccurate, or misleading.
- Your Contributions are not unsolicited or unauthorized advertising, promotional materials, pyramid schemes, chain letters, spam, mass mailings, or other forms of solicitation.
- Your Contributions are not obscene, lewd, lascivious, filthy, violent, harassing, libelous, slanderous, or otherwise objectionable (as determined by us).
- Your Contributions do not ridicule, mock, disparage, intimidate, or abuse anyone.
- Your Contributions are not used to harass or threaten (in the legal sense of those terms) any other person and to promote violence against a specific person or class of people.
- Your Contributions do not violate any applicable law, regulation, or rule.
- Your Contributions do not violate the privacy or publicity rights of any third party.
- Your Contributions do not violate any applicable law concerning child pornography, or otherwise intended to protect the health or well-being of minors.
- Your Contributions do not include any offensive comments that are connected to race, national origin, gender, sexual preference, or physical handicap.
- Your Contributions do not otherwise violate, or link to material that violates, any provision of these Legal Terms, or any applicable law or regulation.

Any use of the Services in violation of the foregoing violates these Legal Terms and may result in, among other things, termination or suspension of your rights to use the Services.`,
    },
    {
      heading: "10. CONTRIBUTION LICENSE",
      content: `By posting your Contributions to any part of the Services, you automatically grant, and you represent and warrant that you have the right to grant, to us an unrestricted, unlimited, irrevocable, perpetual, non-exclusive, transferable, royalty-free, fully-paid, worldwide right, and license to host, use, copy, reproduce, disclose, sell, resell, publish, broadcast, retitle, archive, store, cache, publicly perform, publicly display, reformat, translate, transmit, excerpt (in whole or in part), and distribute such Contributions (including, without limitation, your image and voice) for any purpose, commercial, advertising, or otherwise, and to prepare derivative works of, or incorporate into other works, such Contributions, and grant and authorize sublicenses of the foregoing. The use and distribution may occur in any media formats and through any media channels.

This license will apply to any form, media, or technology now known or hereafter developed, and includes our use of your name, company name, and franchise name, as applicable, and any of the trademarks, service marks, trade names, logos, and personal and commercial images you provide. You waive all moral rights in your Contributions, and you warrant that moral rights have not otherwise been asserted in your Contributions.

We do not assert any ownership over your Contributions. You retain full ownership of all of your Contributions and any intellectual property rights or other proprietary rights associated with your Contributions. We are not liable for any statements or representations in your Contributions provided by you in any area on the Services. You are solely responsible for your Contributions to the Services and you expressly agree to exonerate us from any and all responsibility and to refrain from any legal action against us regarding your Contributions.

We have the right, in our sole and absolute discretion, (1) to edit, redact, or otherwise change any Contributions; (2) to re-categorize any Contributions to place them in more appropriate locations on the Services; and (3) to pre-screen or delete any Contributions at any time and for any reason, without notice. We have no obligation to monitor your Contributions.`,
    },
    {
      heading: "11. TESTIMONIALS",
      content: `You can share your story about training with us through "Share your story" in the member portal. A story you submit is not published straight away: our staff review it first and decide whether to show it on the Site as a testimonial. It is shown with your first name if you choose to include it, otherwise as "Credence member". The Services do not let members post reviews or ratings of other people.

A story must reflect your own experience at the academy and must not contain false or misleading statements, or offensive, abusive, or discriminatory language. We may shorten a story or correct obvious typing errors without changing its meaning. If you want your story removed from the Site, contact us and we will take it down.`,
    },
    {
      heading: "12. SIGN IN WITH GOOGLE",
      content: `You may create an account or sign in with your Google account instead of a password. When you do, Google shares your name, email address, and profile picture with us, and we use them only to create and identify your account. We do not post anything to your Google account, and we do not access your contacts, email, or any other Google data.

Your use of Google sign-in is also governed by Google's own terms and privacy policy. If you no longer want to sign in with Google, use "Forgot password?" on the sign-in page to set a password for the same email address, or contact us.`,
    },
    {
      heading: "13. SERVICES MANAGEMENT",
      content: "We reserve the right, but not the obligation, to: (1) monitor the Services for violations of these Legal Terms; (2) take appropriate legal action against anyone who, in our sole discretion, violates the law or these Legal Terms, including without limitation, reporting such user to law enforcement authorities; (3) in our sole discretion and without limitation, refuse, restrict access to, limit the availability of, or disable (to the extent technologically feasible) any of your Contributions or any portion thereof; (4) in our sole discretion and without limitation, notice, or liability, to remove from the Services or otherwise disable all files and content that are excessive in size or are in any way burdensome to our systems; and (5) otherwise manage the Services in a manner designed to protect our rights and property and to facilitate the proper functioning of the Services.",
    },
    {
      heading: "14. PRIVACY POLICY",
      content: `We care about data privacy and security. Please review our Privacy Policy: https://www.credencejiujitsu.com/privacy
By using the Services, you agree to be bound by our Privacy Policy, which is incorporated into these Legal Terms. How we use cookies and browser storage is explained in our Cookie Policy: https://www.credencejiujitsu.com/cookie-policy

We are based in Indonesia, but the Services run on cloud providers whose servers may be located outside Indonesia. By using the Services, you consent to your data being stored and processed by those providers as described in our Privacy Policy.`,
    },
    {
      heading: "15. COPYRIGHT INFRINGEMENTS",
      content: 'We respect the intellectual property rights of others. If you believe that any material available on or through the Services infringes upon any copyright you own or control, please immediately notify us using the contact information provided below (a "Notification"). A copy of your Notification will be sent to the person who posted or stored the material addressed in the Notification. Please be advised that pursuant to applicable law you may be held liable for damages if you make material misrepresentations in a Notification. Thus, if you are not sure that material located on or linked to by the Services infringes your copyright, you should consider first contacting an attorney.',
    },
    {
      heading: "16. TERM AND TERMINATION",
      content: `These Legal Terms shall remain in full force and effect while you use the Services. WITHOUT LIMITING ANY OTHER PROVISION OF THESE LEGAL TERMS, WE RESERVE THE RIGHT TO, IN OUR SOLE DISCRETION AND WITHOUT NOTICE OR LIABILITY, DENY ACCESS TO AND USE OF THE SERVICES (INCLUDING BLOCKING CERTAIN IP ADDRESSES), TO ANY PERSON FOR ANY REASON OR FOR NO REASON, INCLUDING WITHOUT LIMITATION FOR BREACH OF ANY REPRESENTATION, WARRANTY, OR COVENANT CONTAINED IN THESE LEGAL TERMS OR OF ANY APPLICABLE LAW OR REGULATION. WE MAY TERMINATE YOUR USE OR PARTICIPATION IN THE SERVICES OR DELETE YOUR ACCOUNT AND ANY CONTENT OR INFORMATION THAT YOU POSTED AT ANY TIME, WITHOUT WARNING, IN OUR SOLE DISCRETION.

If we terminate or suspend your account for any reason, you are prohibited from registering and creating a new account under your name, a fake or borrowed name, or the name of any third party, even if you may be acting on behalf of the third party. In addition to terminating or suspending your account, we reserve the right to take appropriate legal action, including without limitation pursuing civil, criminal, and injunctive redress.`,
    },
    {
      heading: "17. MODIFICATIONS AND INTERRUPTIONS",
      content: `We reserve the right to change, modify, or remove the contents of the Services at any time or for any reason at our sole discretion without notice. However, we have no obligation to update any information on our Services. We will not be liable to you or any third party for any modification, price change, suspension, or discontinuance of the Services.

We cannot guarantee the Services will be available at all times. We may experience hardware, software, or other problems or need to perform maintenance related to the Services, resulting in interruptions, delays, or errors. We reserve the right to change, revise, update, suspend, discontinue, or otherwise modify the Services at any time or for any reason without notice to you. You agree that we have no liability whatsoever for any loss, damage, or inconvenience caused by your inability to access or use the Services during any downtime or discontinuance of the Services. Nothing in these Legal Terms will be construed to obligate us to maintain and support the Services or to supply any corrections, updates, or releases in connection therewith.`,
    },
    {
      heading: "18. GOVERNING LAW",
      content: "These Legal Terms shall be governed by and defined following the laws of Indonesia. PT Kesenian Melipat Manusia and yourself irrevocably consent that the courts of Indonesia shall have exclusive jurisdiction to resolve any dispute which may arise in connection with these Legal Terms.",
    },
    {
      heading: "19. DISPUTE RESOLUTION",
      content: "You agree to irrevocably submit all disputes related to these Legal Terms or the legal relationship established by these Legal Terms to the jurisdiction of the Indonesia courts. PT Kesenian Melipat Manusia shall also maintain the right to bring proceedings as to the substance of the matter in the courts of the country where you reside or, if these Legal Terms are entered into in the course of your trade or profession, the state of your principal place of business.",
    },
    {
      heading: "20. CORRECTIONS",
      content: "There may be information on the Services that contains typographical errors, inaccuracies, or omissions, including descriptions, pricing, availability, and various other information. We reserve the right to correct any errors, inaccuracies, or omissions and to change or update the information on the Services at any time, without prior notice.",
    },
    {
      heading: "21. DISCLAIMER",
      content: "THE SERVICES ARE PROVIDED ON AN AS-IS AND AS-AVAILABLE BASIS. YOU AGREE THAT YOUR USE OF THE SERVICES WILL BE AT YOUR SOLE RISK. TO THE FULLEST EXTENT PERMITTED BY LAW, WE DISCLAIM ALL WARRANTIES, EXPRESS OR IMPLIED, IN CONNECTION WITH THE SERVICES AND YOUR USE THEREOF, INCLUDING, WITHOUT LIMITATION, THE IMPLIED WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE, AND NON-INFRINGEMENT. WE MAKE NO WARRANTIES OR REPRESENTATIONS ABOUT THE ACCURACY OR COMPLETENESS OF THE SERVICES' CONTENT OR THE CONTENT OF ANY WEBSITES OR MOBILE APPLICATIONS LINKED TO THE SERVICES AND WE WILL ASSUME NO LIABILITY OR RESPONSIBILITY FOR ANY (1) ERRORS, MISTAKES, OR INACCURACIES OF CONTENT AND MATERIALS, (2) PERSONAL INJURY OR PROPERTY DAMAGE, OF ANY NATURE WHATSOEVER, RESULTING FROM YOUR ACCESS TO AND USE OF THE SERVICES, (3) ANY UNAUTHORIZED ACCESS TO OR USE OF OUR SECURE SERVERS AND/OR ANY AND ALL PERSONAL INFORMATION AND/OR FINANCIAL INFORMATION STORED THEREIN, (4) ANY INTERRUPTION OR CESSATION OF TRANSMISSION TO OR FROM THE SERVICES, (5) ANY BUGS, VIRUSES, TROJAN HORSES, OR THE LIKE WHICH MAY BE TRANSMITTED TO OR THROUGH THE SERVICES BY ANY THIRD PARTY, AND/OR (6) ANY ERRORS OR OMISSIONS IN ANY CONTENT AND MATERIALS OR FOR ANY LOSS OR DAMAGE OF ANY KIND INCURRED AS A RESULT OF THE USE OF ANY CONTENT POSTED, TRANSMITTED, OR OTHERWISE MADE AVAILABLE VIA THE SERVICES. WE DO NOT WARRANT, ENDORSE, GUARANTEE, OR ASSUME RESPONSIBILITY FOR ANY PRODUCT OR SERVICE ADVERTISED OR OFFERED BY A THIRD PARTY THROUGH THE SERVICES, ANY HYPERLINKED WEBSITE, OR ANY WEBSITE OR MOBILE APPLICATION FEATURED IN ANY BANNER OR OTHER ADVERTISING, AND WE WILL NOT BE A PARTY TO OR IN ANY WAY BE RESPONSIBLE FOR MONITORING ANY TRANSACTION BETWEEN YOU AND ANY THIRD-PARTY PROVIDERS OF PRODUCTS OR SERVICES. AS WITH THE PURCHASE OF A PRODUCT OR SERVICE THROUGH ANY MEDIUM OR IN ANY ENVIRONMENT, YOU SHOULD USE YOUR BEST JUDGMENT AND EXERCISE CAUTION WHERE APPROPRIATE.",
    },
    {
      heading: "22. LIMITATIONS OF LIABILITY",
      content: "IN NO EVENT WILL WE OR OUR DIRECTORS, EMPLOYEES, OR AGENTS BE LIABLE TO YOU OR ANY THIRD PARTY FOR ANY DIRECT, INDIRECT, CONSEQUENTIAL, EXEMPLARY, INCIDENTAL, SPECIAL, OR PUNITIVE DAMAGES, INCLUDING LOST PROFIT, LOST REVENUE, LOSS OF DATA, OR OTHER DAMAGES ARISING FROM YOUR USE OF THE SERVICES, EVEN IF WE HAVE BEEN ADVISED OF THE POSSIBILITY OF SUCH DAMAGES. NOTWITHSTANDING ANYTHING TO THE CONTRARY CONTAINED HEREIN, OUR LIABILITY TO YOU FOR ANY CAUSE WHATSOEVER AND REGARDLESS OF THE FORM OF THE ACTION, WILL AT ALL TIMES BE LIMITED TO THE AMOUNT PAID, IF ANY, BY YOU TO US. CERTAIN US STATE LAWS AND INTERNATIONAL LAWS DO NOT ALLOW LIMITATIONS ON IMPLIED WARRANTIES OR THE EXCLUSION OR LIMITATION OF CERTAIN DAMAGES. IF THESE LAWS APPLY TO YOU, SOME OR ALL OF THE ABOVE DISCLAIMERS OR LIMITATIONS MAY NOT APPLY TO YOU, AND YOU MAY HAVE ADDITIONAL RIGHTS.",
    },
    {
      heading: "23. INDEMNIFICATION",
      content: "You agree to defend, indemnify, and hold us harmless, including our subsidiaries, affiliates, and all of our respective officers, agents, partners, and employees, from and against any loss, damage, liability, claim, or demand, including reasonable attorneys' fees and expenses, made by any third party due to or arising out of: (1) your Contributions; (2) use of the Services; (3) breach of these Legal Terms; (4) any breach of your representations and warranties set forth in these Legal Terms; (5) your violation of the rights of a third party, including but not limited to intellectual property rights; or (6) any overt harmful act toward any other user of the Services with whom you connected via the Services. Notwithstanding the foregoing, we reserve the right, at your expense, to assume the exclusive defense and control of any matter for which you are required to indemnify us, and you agree to cooperate, at your expense, with our defense of such claims. We will use reasonable efforts to notify you of any such claim, action, or proceeding which is subject to this indemnification upon becoming aware of it.",
    },
    {
      heading: "24. USER DATA",
      content: "We will maintain certain data that you transmit to the Services for the purpose of managing the performance of the Services, as well as data relating to your use of the Services. Although we perform regular routine backups of data, you are solely responsible for all data that you transmit or that relates to any activity you have undertaken using the Services. You agree that we shall have no liability to you for any loss or corruption of any such data, and you hereby waive any right of action against us arising from any such loss or corruption of such data.",
    },
    {
      heading: "25. ELECTRONIC COMMUNICATIONS, TRANSACTIONS, AND SIGNATURES",
      content: "Visiting the Services, sending us emails, and completing online forms constitute electronic communications. You consent to receive electronic communications, and you agree that all agreements, notices, disclosures, and other communications we provide to you electronically, via email and on the Services, satisfy any legal requirement that such communication be in writing. YOU HEREBY AGREE TO THE USE OF ELECTRONIC SIGNATURES, CONTRACTS, ORDERS, AND OTHER RECORDS, AND TO ELECTRONIC DELIVERY OF NOTICES, POLICIES, AND RECORDS OF TRANSACTIONS INITIATED OR COMPLETED BY US OR VIA THE SERVICES. You hereby waive any rights or requirements under any statutes, regulations, rules, ordinances, or other laws in any jurisdiction which require an original signature or delivery or retention of non-electronic records, or to payments or the granting of credits by any means other than electronic means.",
    },
    {
      heading: "26. MISCELLANEOUS",
      content: 'These Legal Terms and any policies or operating rules posted by us on the Services or in respect to the Services constitute the entire agreement and understanding between you and us. Our failure to exercise or enforce any right or provision of these Legal Terms shall not operate as a waiver of such right or provision. These Legal Terms operate to the fullest extent permissible by law. We may assign any or all of our rights and obligations to others at any time. We shall not be responsible or liable for any loss, damage, delay, or failure to act caused by any cause beyond our reasonable control. If any provision or part of a provision of these Legal Terms is determined to be unlawful, void, or unenforceable, that provision or part of the provision is deemed severable from these Legal Terms and does not affect the validity and enforceability of any remaining provisions. There is no joint venture, partnership, employment or agency relationship created between you and us as a result of these Legal Terms or use of the Services. You agree that these Legal Terms will not be construed against us by virtue of having drafted them. You hereby waive any and all defenses you may have based on the electronic form of these Legal Terms and the lack of signing by the parties hereto to execute these Legal Terms.',
    },
    {
      heading: "27. TRAINING RISKS",
      content: "Brazilian Jiu-Jitsu is a contact sport and carries an inherent risk of injury. By attending classes you acknowledge this risk, agree to follow the instructions of our coaches and all safety rules, and must inform a coach of any injury or medical condition before training.",
    },
    {
      heading: "28. CLASS BOOKINGS",
      content: "Classes are booked through the member portal. A booking may be cancelled up to 4 hours before the class starts, and you can check in to a class only while it is taking place. Bookings depend on an active membership, pass, or trial and on available space. A parent or guardian books classes for the children in their care. If we cancel or change a class you have booked, we will notify you in the member portal.",
    },
    {
      heading: "29. CODE OF CONDUCT",
      content: "Treat coaches, staff, and fellow members with respect. Keep your gi or training clothes clean and your nails trimmed, and wear footwear off the mat. We may suspend or end the membership of anyone who behaves dangerously, harasses others, or repeatedly breaks these rules.",
    },
    {
      heading: "30. BELT PROMOTIONS",
      content: "Belt promotions are awarded at the sole discretion of our coaches based on skill, attendance, and conduct. There is no guaranteed timeline for promotion.",
    },
    {
      heading: "31. PHOTOGRAPHY AND VIDEO",
      content: "Media Consent: CREDENCE JIU JITSU may use photos and/or video of members for social media, publications, presentations, and promotional materials. By training at CREDENCE JIU JITSU you consent to this use of your image. If you do not wish to be featured, advise a staff member at the time of recording or contact +62 813-9977-7680, and use will cease immediately. Unused or disused photos/footage are erased 7 years from when taken or last used.\n\nWhen you opt out, it is recorded on your membership, and staff and coaches see in the app that you must not be photographed or filmed.",
    },
    {
      heading: "32. GENERAL MEMBERSHIP TERMS AND CONDITIONS",
      content: "General Membership Terms and Conditions — for membership registration.\n\nBy purchasing a membership at CREDENCE JIU JITSU the member agrees to comply with these Terms and Conditions (including the Rules of Membership) and to sign this Waiver and Release of Liability form prior to commencement of training. In the member portal this is the agreement accepted when you create your account (or, for a child, by the parent or guardian), and it is recorded with the date and the version of these terms.\n\nCREDENCE JIU JITSU reserves the right to suspend or rescind any membership in the event of a breach of these Terms and Conditions, and reserves the right to change or update the Terms and Conditions and membership fees at any time with reasonable notice.\n\nMemberships are with CREDENCE JIU JITSU, not with individual Trainers. Memberships are non-transferable; CREDENCE JIU JITSU may request photo ID as a condition of entry.\n\nCREDENCE JIU JITSU is committed to protecting your privacy in accordance with Undang-Undang No. 27 tahun 2022. See the Data Privacy Policy section of our Privacy Policy: https://www.credencejiujitsu.com/privacy\n\nAll written notices — including Freeze and Cancellation requests — must be submitted via WhatsApp to CREDENCE JIU JITSU official number, +62 813-9977-7680. Verbal notices, or notices sent to a Trainer, by email, or through any other channel, will not be accepted as formal notice.\n\nCCTV: For safety and security, CCTV cameras are installed in all general purpose areas and on the gym floor. There are no cameras in the bathrooms, changing rooms, or Studio.\n\nMedia Consent: see section 31 (Photography and Video).",
    },
    {
      heading: "33. CONTACT US",
      content: `In order to resolve a complaint regarding the Services or to receive further information regarding use of the Services, please contact us at:

PT Kesenian Melipat Manusia
Jl. Boulevard Bukit Gading Raya No.A9-12 Lantai 2, RT.15/RW.3, Kelapa, Gading Barat, Jakarta, Daerah Khusus Ibukota Jakarta 14240
Jakarta Utara, DKI Jakarta 14240
Indonesia
Phone / WhatsApp: +62 813 9977 7680
Email: credencejiujitsu@gmail.com`,
    },
  ],
};

const PRIVACY_CONTENT = {
  heading_1: "PRIVACY",
  heading_2: "POLICY",
  last_updated_label: "Last updated:",
  last_updated: "2026-11-06",
  sections: [
    {
      heading: "INTRODUCTION",
      content: `This Privacy Policy explains how PT Kesenian Melipat Manusia, doing business as Credence Jiu Jitsu ("we," "us," or "our"), collects, uses, stores, and shares your personal information when you visit https://www.credencejiujitsu.com, use our member portal, or train with us.

Credence Jiu Jitsu is a Brazilian Jiu-Jitsu academy. Through our website and member portal, visitors can view our classes, class schedule, coaches, membership plans and merchandise. Registered members can book and cancel classes, check in to sessions, manage their membership, upload payment proofs, order academy merchandise, and manage the accounts of children in their care. Our coaches use the portal to check in to the sessions they teach.

We handle personal data in line with Indonesia's Personal Data Protection Law (Law No. 27 of 2022). If you do not agree with this policy, please do not use our Services. If you have questions, contact us at credencejiujitsu@gmail.com.`,
    },
    {
      heading: "1. WHAT INFORMATION DO WE COLLECT?",
      content: `Information you give us

When you create an account or complete your profile:
- your name, email address, phone number, date of birth, and gender
- your password (stored only in encrypted, hashed form; we cannot read it)
- your training background: experience level, whether you are new to BJJ, and the belt you declare
- an emergency contact name and phone number
- optionally, a profile photo and a short bio

When you use the member portal:
- your class bookings, cancellations, and check-ins
- your memberships, passes, and trials, and your payment history
- payment proofs you upload (photos or screenshots of your bank transfer) and merchandise orders
- the training waiver, if you sign it, including any medical or injury notes you choose to give
- friend requests and friendships with other members
- your notification and privacy settings
- stories you submit through "Share your story"

When you add a child to your account:
- the child's name, date of birth, and gender, and any other details you enter for them
- the child's bookings, memberships, and belt record

If you are a coach:
- your check-ins and check-outs for the sessions you teach, including the photo taken at check-in

Information we create

Our coaches and staff record your belt rank and promotions, your attendance, and the status of your payments and orders.

Information collected automatically

When you use the Services, our hosting and security providers record technical information such as your IP address, browser type, and the time of your request. We use this only to run the Services securely and to investigate problems. We record when you sign in and sign out of your account. We do not use analytics tools, tracking pixels, or advertising cookies. The cookies and browser storage we do use are listed in our Cookie Policy: https://www.credencejiujitsu.com/cookie-policy

When something in the app fails for you while you are signed in (a page that does not load, or a booking, payment or check-in that does not go through), we keep a short note of it: your account, the page, what failed, the technical error message, your browser type, the time, and whether it worked when you tried again. We use these notes only to find and fix problems. Only the academy's administrators can see them, and they are deleted automatically after 30 days. They never include what you typed into a form, your payment proofs, or your messages.

Information from Google

If you sign in with Google, Google shares your name, email address, and profile picture with us. We do not receive your Google password, contacts, or any other Google data. Our use of information received from Google APIs adheres to the Google API Services User Data Policy, including its Limited Use requirements.

When you register for training (the studio's registration form):
- your weight and height, the school or workplace you attend, and your area of residence
- the academy or gym you trained at before (if any), your belt level, and how you heard about us
- the class and package you register for
- an emergency contact, and any medical conditions or allergies
- for a child, anything the parent or guardian tells us to help the child feel comfortable in class`,
    },
    {
      heading: "2. HOW DO WE USE YOUR INFORMATION?",
      content: `We use your personal information to:
- create and manage your account and keep you signed in
- take class bookings, enforce booking rules such as class capacity and membership type, and record check-ins
- verify your payments and activate your memberships, and process your merchandise orders
- record your belt rank and promotions and show your training progress
- send you notifications about your bookings, schedule changes, payments, and academy news, by in-app notification, push notification (if you turn it on), or email
- let a parent or guardian manage the children in their care
- keep the Services secure, prevent abuse, and stop automated sign-ups
- contact you or your emergency contact if something happens during training
- comply with our legal obligations, including tax and accounting rules

We process your information because it is needed to provide the Services you signed up for, because we have a legitimate interest in running and protecting the academy, because the law requires it, or because you gave us your consent (for example, for push notifications or medical notes). You can withdraw your consent at any time.`,
    },
    {
      heading: "3. WHEN AND WITH WHOM DO WE SHARE YOUR PERSONAL INFORMATION?",
      content: `We do not sell your personal information, and we do not share it for advertising.

Within the academy: our coaches and staff can see the information they need to run classes, verify payments, and look after members.

With other members: depending on your privacy settings, other members can see your name, profile photo, and belt, find you in friend search, and see that you have booked a class. Your friends can see your training activity if you allow it. You can change these settings in the member portal at any time. Children are never shown to other members.

With service providers who process data for us:
- Supabase: database, sign-in, and file storage
- Vercel: website hosting
- Cloudflare: bot protection on sign-in, sign-up, and password reset (Turnstile)
- Google: sign-in with Google, if you use it
- Resend: sending account emails such as password reset links and welcome emails
- OneSignal: push notifications, only if you turn them on
- Google (Gemini): helps the Ask box in our admin panel understand the questions our staff type, so it can choose which answer to show. Before a question is sent, the names of members we recognise are replaced with codes, and phone numbers and email addresses are removed. No member records are sent. Because we use Google's free service, Google may keep these questions and use them to improve its products.

These providers may store or process data on servers outside Indonesia. They may only use your information to provide their service to us.

When the law requires it: we may share information with authorities when we are legally required to, or to protect someone's safety.`,
    },
    {
      heading: "4. WHAT IS OUR STANCE ON THIRD-PARTY WEBSITES?",
      content: "The Services link to other websites and apps, such as Instagram, WhatsApp, and Google Maps. We are not responsible for how those services handle your information. Please read their privacy policies before you use them.",
    },
    {
      heading: "5. DO WE USE COOKIES AND OTHER TRACKING TECHNOLOGIES?",
      content: "We use cookies and browser storage only to run the Services: to keep you signed in, protect sign-in against bots, and remember your preferences. We do not use advertising or analytics cookies. The full list is in our Cookie Policy: https://www.credencejiujitsu.com/cookie-policy",
    },
    {
      heading: "6. HOW DO WE HANDLE YOUR SOCIAL LOGINS?",
      content: "The only social login we offer is Google. If you sign in with Google, we receive your name, email address, and profile picture, and use them only to create and identify your account. We do not post to your Google account or access your contacts. Your use of Google sign-in is also governed by Google's own privacy policy.",
    },
    {
      heading: "7. HOW LONG DO WE KEEP YOUR INFORMATION?",
      content: `We keep your information for as long as you have an account with us. In particular:
- In-app notifications are deleted automatically after 14 days.
- Notes about problems in the app are deleted automatically after 30 days.
- Your bookings, attendance, and belt record are kept while your account exists, because they make up your training history.
- Payment records are kept for as long as Indonesian tax and accounting rules require.
- Technical logs kept by our providers are deleted on their own schedules, usually within a few weeks.

When you ask us to delete your account, we delete or anonymise your personal information, except records we must keep by law.`,
    },
    {
      heading: "8. HOW DO WE KEEP YOUR INFORMATION SAFE?",
      content: "All traffic to the Services is encrypted (HTTPS). Passwords are stored only in hashed form. Access to data is limited by database rules so that members see only their own information, and staff see only what their role requires. Payment proofs and coach check-in photos are kept in private storage. Sign-in is protected by bot checks and a limit on failed attempts. No system is completely secure, so we cannot guarantee that your information will never be accessed without permission, but we work to prevent it and will tell you if a breach affects you.",
    },
    {
      heading: "9. WHAT ARE YOUR PRIVACY RIGHTS?",
      content: `You have the right to:
- see the personal information we hold about you
- correct it. You can edit most of your profile yourself in the member portal
- ask us to delete it, subject to records we must keep by law
- withdraw consent you gave us, for example by turning off push notifications or removing medical notes
- object to or limit how we use your information
- choose who can see your profile and training in the member portal's privacy settings

To use any of these rights, contact us at credencejiujitsu@gmail.com or on WhatsApp at +62 813 9977 7680. We will respond as required by Indonesian law.`,
    },
    {
      heading: "10. CHILDREN'S PRIVACY",
      content: "You must be at least 18 to create your own account. Members under 18 can only be added by a parent or guardian, from the parent's or guardian's own account, and our staff verify the guardian relationship. A child's information is visible only to their verified guardians and our staff. Children never appear in friend search, public profiles, or class attendee lists, and they cannot send or receive friend requests. If you believe someone under 18 has created their own account, please contact us and we will remove it.",
    },
    {
      heading: "11. CONTROLS FOR DO-NOT-TRACK FEATURES",
      content: "Some browsers offer a Do-Not-Track setting. We do not track you across other websites, so there is nothing for this setting to switch off on our Services.",
    },
    {
      heading: "12. DO WE MAKE UPDATES TO THIS POLICY?",
      content: "We may update this Privacy Policy when our Services or the law change. The \"Last updated\" date at the top shows when it last changed. If a change significantly affects how we use your information, we will tell you in the member portal.",
    },
    {
      heading: "13. DATA PRIVACY POLICY (UU NO. 27 TAHUN 2022)",
      content: "We process your personal data in accordance with Undang-Undang No. 27 tahun 2022 tentang Pelindungan Data Pribadi (the Personal Data Protection Law).\n\nWhy we hold it: to register you and run your membership, to keep you safe on the mat, and to contact the right person in an emergency. We ask for your agreement when you create an account, and a parent or guardian gives it for a child.\n\nHealth information: medical conditions, allergies and a child's comfort note are specific personal data. Only the academy's administrators and the coaches of a class you booked can see them, they are never shown to other members, and they are left out of exports and reports.\n\nPhotos and video: the academy may feature you in photos or video, including news on our website and social media — see Media Consent in our Terms (section 31). You can switch this off at any time under Privacy in the member portal. Unused or disused photos/footage are erased 7 years from when taken or last used.\n\nCCTV: cameras are installed in all general purpose areas and on the gym floor for safety and security. There are no cameras in the bathrooms, changing rooms, or Studio.\n\nYour rights: you may ask to see, correct or delete your personal data, or withdraw a consent you gave. Send the request via WhatsApp to the academy's official number, +62 813-9977-7680 — the channel the Membership Terms set for written notices. You can correct most of your details yourself in the member portal.",
    },
    {
      heading: "14. HOW CAN YOU CONTACT US ABOUT THIS POLICY?",
      content: `If you have questions or comments about this Privacy Policy, contact us at:

PT Kesenian Melipat Manusia
Jl. Boulevard Bukit Gading Raya No.A9-12 Lantai 2, RT.15/RW.3, Kelapa, Gading Barat, Jakarta, Daerah Khusus Ibukota Jakarta 14240
Jakarta Utara, DKI Jakarta 14240
Indonesia
Phone / WhatsApp: +62 813 9977 7680
Email: credencejiujitsu@gmail.com

Our Terms of Service are at https://www.credencejiujitsu.com/terms`,
    },
  ],
};

// --- Class Detail (`/classes/:slug`) ---
// Shared chrome for every class detail page. Per-class content (name, description,
// what-you-learn, what-to-bring, schedule, coaches) comes from the `classes` record
// and the schedule; only these reusable labels are CMS copy.
const CLASS_DETAIL = {
  overview_kicker: "Overview",
  overview_heading: "About this",
  overview_heading_accent: "class",
  learn_label: "What you'll learn",
  bring_label: "What to bring",
  timetable_kicker: "Timetable",
  timetable_heading: "Schedule",
  timetable_link_label: "View full schedule",
  team_kicker: "The team",
  team_heading: "Your",
  team_heading_accent: "instructors",
  team_subtitle: "Learn from experienced and certified BJJ black belts.",
  cta_heading: "JOIN THIS CLASS TODAY",
  cta_subtitle: "Start your Brazilian Jiu-Jitsu journey with us. Your first class is free!",
  cta_button_label: "Join This Class",
  not_found_title: "Class Not Found",
  not_found_text: "The class you're looking for doesn't exist.",
  not_found_button: "Back",
};

// The page's labels.
const LOCATIONS_DETAILS = {
  heading_1: "ACADEMY",
  heading_2: "DETAILS",
  description_fallback:
    "Visit our world-class training facility equipped with premium mats and equipment. We maintain a clean, safe, and welcoming environment for all skill levels.",
  address_label: "Address",
  phone_label: "Phone",
  hours_label: "Operating Hours",
  directions_label: "Get Directions",
};

const MERCH_CATALOG = {
  heading_1: "Shop",
  heading_2: "All Gear",
  preview_kicker: "Product Preview",
  restock_label: "Ask About Restock",
};

const GALLERY_HEADER = {
  kicker: "Photo Gallery",
  heading_1: "Moments on",
  heading_2: "the mats",
  text: "Training rounds, competitions, promotions, and the people who make Credence. Tap any frame to open it full screen.",
  photos_label: "Photos",
  categories_label: "Categories",
};

const SCHEDULE_LABELS = {
  login_label: "LOGIN TO BOOK",
  selected_date_label: "Selected date",
};

// News & Events (`/news` and `/news/<slug>`)
// English default text - the studio edits it in Admin → Pages → News & Events. The items
// themselves are written in Admin → News & Events.
const NEWS_HERO = {
  heading_1: "NEWS &",
  heading_2: "EVENTS",
  subtitle: "Events, competitions and stories from the Credence mats.",
  background_image_url: "",
};

const NEWS_LISTS = {
  upcoming_heading: "Coming Up",
  latest_heading: "Latest & Past",
  empty_text: "Nothing to show here yet — check back soon.",
  more_text: "Show More",
  back_text: "All News & Events",
};

// Work With Us (`/work-with-us`)
// English default text - the studio edits the final text in Admin → Pages.
// The audience numbers, event photos and partner logos start empty: they are the owner's
// facts, and an empty list hides its row on the page.
const WORK_WITH_US_HERO = {
  heading_1: "WORK",
  heading_2: "WITH US",
  subtitle: "Partner with a Jiu Jitsu community that trains with purpose, shows up every week and cares about the brands it brings onto the mat.",
  button_text: "Partner With Us",
  kit_button_text: "Request Partnership Deck",
  background_image_url: "",
};

const WORK_WITH_US_AUDIENCE = {
  kicker: "Audience Snapshot",
  heading: "Who you reach",
  items: [] as { value: string; label: string }[],
};

const WORK_WITH_US_WAYS = {
  kicker: "Ways to Partner",
  heading: "How we can work together",
  items: [
    { icon: "Building", title: "In-gym branding", description: "Your brand on our walls, mats and banners, seen at every class." },
    { icon: "Trophy", title: "Events & competitions", description: "Support our seminars, open mats and in-house competitions." },
    { icon: "Camera", title: "Content collaboration", description: "Create training videos and stories with our coaches and members." },
    { icon: "Package", title: "Products & supplements", description: "Put your products in the hands of athletes who train every week." },
    { icon: "Shirt", title: "Merch", description: "Co-branded gis, rash guards and apparel for our team." },
    { icon: "Medal", title: "Athlete sponsorship", description: "Back our competitors on their way to local and international events." },
  ],
};

const WORK_WITH_US_PROOF = {
  kicker: "On the Mats",
  heading: "Moments with our community",
  photos: [] as { image_url: string; caption: string }[],
  partners_heading: "Brands we have worked with",
  partners: [] as { logo_url: string; name: string; link_url: string }[],
};

const WORK_WITH_US_STEPS = {
  kicker: "How It Works",
  heading: "From first message to activation",
  items: [
    { title: "Send an inquiry", description: "Tell us who you are and what you have in mind." },
    { title: "Deck and a talk", description: "We share our partnership deck and set up a short call to shape the idea together." },
    { title: "Activation", description: "We agree on the details and bring the partnership to life at the academy." },
  ],
};

const WORK_WITH_US_CONTACT = {
  kicker: "Get In Touch",
  heading: "Let's talk",
  text: "Tell us about your brand and what you have in mind. Fill in the form, then send it to our team on WhatsApp.",
  whatsapp_button_text: "Chat on WhatsApp",
  whatsapp_number: "",
  whatsapp_message: "Hi Credence, I'd like to talk about a partnership.",
  media_kit_text: "Download media kit",
  media_kit_url: "",
};

const WORK_WITH_US_CTA = {
  heading: "Let's build something together",
  subtitle: "Bring your brand to a community that lives and breathes Jiu Jitsu.",
  button_1_text: "Partner With Us",
  image_url: "",
};

export const PAGE_SECTIONS: Record<string, PageSectionDef[]> = {
  about: [
    { key: "hero", name: "Hero", content: { heading_1: "ABOUT", heading_2: "US", subtitle: "A disciplined yet welcoming Brazilian Jiu-Jitsu academy — train with purpose, build confidence, and grow with the team.", background_image_url: "" } },
    { key: "showcase", name: "Showcase", content: { ...ABOUT_SHOWCASE } },
    { key: "hero_title", name: "Story", content: { ...ABOUT_STORY } },
    { key: "mission_vision", name: "Mission & Vision", content: { ...ABOUT_MISSION_VISION } },
    { key: "values", name: "Core Values", content: { heading: "Core", heading_accent: "Values", items: ABOUT_VALUES } },
    { key: "stats", name: "Stats", content: { items: ABOUT_STATS } },
    { key: "cta", name: "Call To Action", content: { ...PAGE_CTA_DEFAULTS.about } },
  ],
  classes: [
    { key: "detail", name: "Class Detail Chrome", content: { ...CLASS_DETAIL } },
  ],
  coaches: [
    { key: "hero", name: "Hero", content: { heading_1: "MEET OUR", heading_2: "COACHES", subtitle: "World-class instructors dedicated to your growth on and off the mats.", background_image_url: "" } },
    { key: "detail", name: "Coach Detail", content: { ...COACH_DETAIL } },
    { key: "cta", name: "Call To Action", content: { ...PAGE_CTA_DEFAULTS.coaches } },
  ],
  "core-values": [
    { key: "hero", name: "Hero", content: { heading_1: "CORE", heading_2: "VALUES", subtitle: "The principles that shape how we train, compete, and treat each other at Credence.", background_image_url: "" } },
    { key: "intro", name: "Intro", content: { ...CORE_VALUES_INTRO } },
    { key: "values", name: "Values", content: { items: CORE_VALUES_ITEMS } },
    { key: "creed", name: "The Credence Code", content: { ...CORE_VALUES_CREED } },
    { key: "cta", name: "Call To Action", content: { ...PAGE_CTA_DEFAULTS["core-values"] } },
  ],
  "member-policy": [
    { key: "hero", name: "Hero", content: { heading_1: "MEMBER", heading_2: "POLICY", subtitle: "The house rules that keep training safe, fair, and welcoming for every member.", background_image_url: "" } },
    { key: "intro", name: "Intro", content: { ...MEMBER_POLICY_INTRO } },
    { key: "policies", name: "Policy Sections", content: withRichBodies("member-policy", "policies", { label: "The Fine Print", items: MEMBER_POLICY_ITEMS }) },
    { key: "agreement", name: "Agreement", content: { ...MEMBER_POLICY_AGREEMENT } },
    { key: "cta", name: "Call To Action", content: { ...PAGE_CTA_DEFAULTS["member-policy"] } },
  ],
  gallery: [
    { key: "hero", name: "Hero", content: { heading_1: "OUR", heading_2: "GALLERY", subtitle: "Moments from the mat — training, events, and the Credence community.", background_image_url: "" } },
    { key: "header", name: "Gallery Header", content: { ...GALLERY_HEADER } },
    { key: "cta", name: "Call To Action", content: { ...PAGE_CTA_DEFAULTS.gallery } },
  ],
  locations: [
    { key: "hero", name: "Hero", content: { heading_1: "OUR", heading_2: "LOCATION", subtitle: "Find us and start your Brazilian Jiu-Jitsu journey today", background_image_url: "" } },
    { key: "details", name: "Academy Details", content: { ...LOCATIONS_DETAILS } },
    { key: "facilities", name: "Facilities", content: { ...LOCATIONS_FACILITIES } },
    { key: "parking", name: "Parking & Accessibility", content: { ...LOCATIONS_PARKING } },
    { key: "cta", name: "Call To Action", content: { ...PAGE_CTA_DEFAULTS.locations } },
  ],
  merch: [
    { key: "hero", name: "Hero", content: { kicker: "The Credence Shop", heading_1: "CREDENCE", heading_2: "MERCH", subtitle: "Represent the mat. Official Credence Jiu Jitsu gear and apparel.", background_image_url: "" } },
    { key: "catalog", name: "Catalog", content: { ...MERCH_CATALOG } },
  ],
  pricing: [
    { key: "hero", name: "Hero", content: { heading_1: "MEMBERSHIP", heading_2: "PRICING", subtitle: "Flexible membership plans for adults and kids at every level.", background_image_url: "" } },
    { key: "overview", name: "Overview Labels", content: { ...PRICING_OVERVIEW } },
    { key: "how_to_purchase", name: "How To Purchase", content: { ...PRICING_HOW_TO } },
    { key: "cta", name: "Call To Action", content: { ...PAGE_CTA_DEFAULTS.pricing } },
  ],
  schedule: [
    { key: "hero", name: "Hero", content: { heading_1: "CLASS", heading_2: "SCHEDULE", subtitle: "View and book upcoming classes at Credence Jiu Jitsu.", background_image_url: "" } },
    { key: "labels", name: "Booking Bar", content: { ...SCHEDULE_LABELS } },
    { key: "cta", name: "Call To Action", content: { ...PAGE_CTA_DEFAULTS.schedule } },
  ],
  testimonials: [
    { key: "hero", name: "Hero", content: { ...TESTIMONIALS_HERO } },
    { key: "list", name: "List Labels", content: { ...TESTIMONIALS_LIST } },
    { key: "cta", name: "Call To Action", content: { ...PAGE_CTA_DEFAULTS.testimonials } },
  ],
  "refund-policy": [
    { key: "content", name: "Policy Content", content: withRichBodies("refund-policy", "content", { ...REFUND_POLICY_CONTENT }) },
  ],
  "cookie-policy": [
    { key: "content", name: "Policy Content", content: withRichBodies("cookie-policy", "content", { ...COOKIE_POLICY_CONTENT }) },
  ],
  "community-guidelines": [
    { key: "content", name: "Guidelines Content", content: withRichBodies("community-guidelines", "content", { ...COMMUNITY_GUIDELINES_CONTENT }) },
  ],
  maintenance: [
    { key: "content", name: "Maintenance Notice", content: { ...MAINTENANCE_CONTENT } },
  ],
  "booking-success": [
    { key: "content", name: "Confirmation Message", content: { ...BOOKING_SUCCESS_CONTENT } },
  ],
  terms: [
    { key: "terms_content", name: "Terms Content", content: withRichBodies("terms", "terms_content", { ...TERMS_CONTENT }) },
  ],
  news: [
    { key: "hero", name: "Hero", content: { ...NEWS_HERO } },
    { key: "lists", name: "Lists", content: { ...NEWS_LISTS } },
    { key: "cta", name: "Call To Action", content: { ...PAGE_CTA_DEFAULTS.news } },
  ],
  "work-with-us": [
    { key: "hero", name: "Hero", content: { ...WORK_WITH_US_HERO } },
    { key: "audience", name: "Audience Snapshot", content: { ...WORK_WITH_US_AUDIENCE } },
    { key: "ways", name: "Ways to Partner", content: { ...WORK_WITH_US_WAYS } },
    { key: "proof", name: "Photos & Partners", content: { ...WORK_WITH_US_PROOF } },
    { key: "steps", name: "How It Works", content: { ...WORK_WITH_US_STEPS } },
    { key: "contact", name: "Contact", content: { ...WORK_WITH_US_CONTACT } },
    { key: "cta", name: "Call To Action", content: { ...WORK_WITH_US_CTA } },
  ],
  privacy: [
    { key: "privacy_content", name: "Privacy Content", content: withRichBodies("privacy", "privacy_content", { ...PRIVACY_CONTENT }) },
  ],
};

// Single source of truth for a page section's default content. Pages should read
// their fallback copy from here (via `getSectionDefaults`) instead of hardcoding
// it inline, so defaults live in exactly one place (this registry, which the CMS
// editor also seeds from).
export function getSectionDefaults(slug: string, key: string): Record<string, any> {
  const section = PAGE_SECTIONS[slug]?.find((s) => s.key === key);
  return section ? { ...section.content } : {};
}

/**
 * A saved section as the Pages editor should show it: every field the registry defines,
 * so a field added to a section after its row was saved still gets a form input. The
 * missing ones take their default - which is what the page already falls back to, so
 * saving them changes nothing on the site. Saved values always win; keys the registry
 * does not know are kept (a page may still read them).
 */
export function withRegisteredFields(slug: string, key: string, content: unknown): unknown {
  if (!content || typeof content !== "object" || Array.isArray(content)) return content;
  const section = PAGE_SECTIONS[slug]?.find((s) => s.key === key);
  if (!section) return content;
  const saved = content as Record<string, unknown>;
  const missing = Object.fromEntries(
    Object.entries(section.content)
      .filter(([field]) => !(field in saved))
      .map(([field, value]) => [field, JSON.parse(JSON.stringify(value))]),
  );
  return Object.keys(missing).length ? { ...saved, ...missing } : content;
}
