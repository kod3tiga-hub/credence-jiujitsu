import { PAGE_TOUR_ID, type PageHelp } from "../adminHelpTypes";

const NO_INQUIRY =
  "There are no inquiries in the list yet (or the status filter and search hide them all). They appear when someone sends the form on the Work With Us page.";

const PARTNERSHIP_HELP: PageHelp = {
  path: "/admin/content/partnership",
  slug: "partnership",
  title: "Partnership",
  section: "WEBSITE",
  order: 6,
  summary: "Read the partnership inquiries sent from the Work With Us page, reply on WhatsApp and keep their status up to date.",
  intro:
    "Hi! This is the **Partnership** page. Sponsors and brands who fill in the form on the **Work With Us** page land here. What would you like to do?",
  menu: [PAGE_TOUR_ID, "reply", "status", "statuses", "alert", "delete", "where-from"],
  sourceFiles: ["src/pages/admin/content/PartnershipInquiries.tsx"],
  topics: [
    {
      id: PAGE_TOUR_ID,
      question: "What is this page? (quick tour)",
      answer: [
        "Every time someone sends the partnership form on the website, it is saved here, and WhatsApp opens for them with the same message. This page is your record of who asked, even if they never pressed Send in WhatsApp.",
        "The tour points out each part of the page.",
      ],
      guide: [
        {
          target: "partnership-status-filter",
          title: "Status filter",
          body: "Show all inquiries or only one status. **New** ones still wait for your reply; the number is how many there are.",
        },
        {
          target: "partnership-search",
          title: "Search",
          body: "Finds an inquiry by name, brand, type, phone number or any word in the message.",
        },
        {
          target: "partnership-refresh",
          title: "Refresh",
          body: "Loads inquiries that arrived while the page was open.",
        },
        {
          target: "partnership-table",
          title: "The inquiries",
          body: "Newest first: when it arrived, the name, the brand and what they want to partner on, with its status. Click a row to open it.",
        },
      ],
      followUps: ["reply", "statuses"],
    },
    {
      id: "reply",
      question: "Reply to an inquiry",
      answer: [
        "Open the inquiry and click **Chat on WhatsApp**. WhatsApp opens with their number and a short greeting you can change before sending.",
        "Then set the status to **Contacted**, so everyone on the team knows it has been answered.",
      ],
      steps: [
        "Click the inquiry's row.",
        "Read the message, then click **Chat on WhatsApp**.",
        "Send your reply in WhatsApp.",
        "Back here, set **Status** to *Contacted* and click **Save**.",
      ],
      guide: [
        {
          target: "partnership-row",
          title: "Open an inquiry",
          body: "Click the row of the inquiry you want to answer.",
          action: "click",
          missing: NO_INQUIRY,
        },
        {
          target: "partnership-detail",
          title: "What they sent",
          body: "Their name, brand, what they want to partner on, their WhatsApp number, email and message.",
        },
        {
          target: "partnership-chat",
          title: "Chat on WhatsApp",
          body: "Opens WhatsApp with their number and a greeting ready. Change it as you like before sending.",
        },
      ],
      followUps: ["status"],
    },
    {
      id: "status",
      question: "Change the status or add a note",
      answer: [
        "Each inquiry has a status and a note only staff can see. Change either and click **Save**.",
      ],
      steps: [
        "Click the inquiry's row.",
        "Choose the **Status**.",
        "Type a **Note for the team** if useful — what was agreed, who follows up.",
        "Click **Save**. A message says *Inquiry saved*.",
      ],
      guide: [
        {
          target: "partnership-row",
          title: "Open an inquiry",
          body: "Click the row of the inquiry.",
          action: "click",
          missing: NO_INQUIRY,
        },
        {
          target: "partnership-status",
          title: "Status",
          body: "New → Contacted when you have replied → Partnered when it is agreed, or Closed when it is not going ahead.",
        },
        {
          target: "partnership-note",
          title: "Note for the team",
          body: "Anything the next person should know. Visitors never see it.",
        },
        {
          target: "partnership-save",
          title: "Save",
          body: "Saves the status and the note. The button is greyed out until you change something.",
          action: "click",
          commits: true,
        },
      ],
      followUps: ["statuses", "save-error"],
    },
    {
      id: "statuses",
      question: "What do the statuses mean?",
      answer: [
        "- **New** (amber): nobody has replied yet. The academy acts next.",
        "- **Contacted** (blue): you replied; waiting on the partner.",
        "- **Partnered** (green): the partnership is agreed.",
        "- **Closed** (grey): not going ahead. A Closed inquiry is deleted automatically 12 months after it was closed.",
        "While any inquiry is **New**, the **Partnership** menu item shows an amber number.",
      ],
      followUps: ["status", "alert"],
    },
    {
      id: "alert",
      question: "How will I know a new inquiry arrived?",
      answer: [
        "Each new inquiry sends the staff alert **Partnership to Review** to the bell, for admins and for moderators who have this page. Clicking it opens the inquiry here.",
        "Its wording can be changed in **Send Notification → Auto Notifications → Staff alerts**. No email is sent.",
      ],
      followUps: ["reply"],
    },
    {
      id: "save-error",
      question: "Why won't my change save?",
      answer: [
        "If you see *Couldn't save the inquiry*, the connection dropped or your account does not have the Partnership page any more. Try again, or ask a full admin.",
        "A note can be at most 2000 characters.",
      ],
      followUps: ["status"],
    },
    {
      id: "delete",
      question: "Delete an inquiry",
      answer: [
        "Only a full admin can delete. Open the inquiry and click **Delete** at the bottom left, then confirm. It cannot be undone.",
        "You rarely need to: Closed inquiries are deleted by themselves after 12 months.",
      ],
      guide: [
        {
          target: "partnership-row",
          title: "Open an inquiry",
          body: "Click the row of the inquiry.",
          action: "click",
          missing: NO_INQUIRY,
        },
        {
          target: "partnership-delete",
          title: "Delete",
          body: "Deletes the inquiry after you confirm. Moderators do not see this button.",
        },
      ],
      followUps: ["statuses"],
    },
    {
      id: "where-from",
      question: "Where do the inquiries come from?",
      answer: [
        "From the form on the public **Work With Us** page (www.credencejiujitsu.com/work-with-us). The visitor fills it in, the details are saved here, then WhatsApp opens for them with the same message so they can send it to the academy.",
        "The form's type choices are the titles of the **Ways to Partner** cards, plus *Other*. Change the cards, the opening line of the WhatsApp message and the partnership WhatsApp number in **Content → Pages → Work With Us**.",
      ],
      followUps: [PAGE_TOUR_ID],
    },
  ],
};

export default PARTNERSHIP_HELP;
