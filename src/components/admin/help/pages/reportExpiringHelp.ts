import { PAGE_TOUR_ID, type PageHelp } from "../adminHelpTypes";

const REPORT_EXPIRING_HELP: PageHelp = {
  path: "/admin/reports/members/expiring-soon",
  slug: "report-expiring",
  title: "Expiring Soon",
  section: "INSIGHT",
  order: 2.7,
  summary: "Active memberships that end within the next 7, 14 or 30 days, with a WhatsApp button to remind each member to renew.",
  intro:
    "Hi! This is the **Expiring Soon** list: members whose active membership ends soon (7, 14 or 30 days ahead). What would you like to do?",
  menu: [PAGE_TOUR_ID, "read-columns", "remind", "not-listed", "empty"],
  sourceFiles: [
    "src/pages/admin/reports/ExpiringSoonReportPage.tsx",
    "src/components/admin/reports/members/ExpiringSoonTable.tsx",
  ],
  topics: [
    {
      id: PAGE_TOUR_ID,
      question: "What is this page? (quick tour)",
      answer: [
        "This is the full list behind **EXPIRING SOON** on **Reports → Member**. It shows every active membership that ends between today and 7, 14 or 30 days from now (pick with **7d / 14d / 30d** at the top of the list), the soonest first.",
        "It does not follow a period: it always looks ahead from today.",
        "**WhatsApp** on a row opens a chat with a renewal message you can edit before sending (a child's row opens the guardian's chat). The download icon saves the list as Excel or PDF.",
      ],
      guide: [
        {
          target: "report-expiring-back",
          title: "Back to Reports",
          body: "Returns to the **Member** tab of **Reports**.",
        },
        {
          target: "report-expiring-table",
          title: "The list",
          body: "Members whose membership ends soon, the soonest at the top.",
        },
        {
          target: "report-expiring-row",
          title: "One member",
          body: "The member's contact, belt, end date and days left. Clicking a row opens the **Members** page.",
          missing: "No active membership ends in the window you picked.",
        },
      ],
      followUps: ["read-columns", "remind"],
    },
    {
      id: "read-columns",
      question: "What do the columns mean?",
      answer: [
        "- **Contact**: the member's email and phone",
        "- **End date**: the last day of the membership",
        "- **Days left**: days from today until it ends (0 means it ends today)",
        "- **Status**: always **Active**, because only running memberships are listed",
      ],
      followUps: ["remind"],
    },
    {
      id: "remind",
      question: "Remind these members to renew",
      answer: [
        "This list is only for looking. To contact the members, use their email or phone from the **Contact** column, or send them a notification from **Send Notification**.",
        "Clicking a row opens the **Members** page, where you can find the member and add or extend their membership.",
      ],
      guide: [
        {
          target: "report-expiring-table",
          title: "Click a member",
          body: "Click a row to go to the **Members** page.",
          action: "click",
          clickTarget: "report-expiring-row",
          missing: "No active membership ends in the window you picked.",
        },
      ],
      followUps: ["not-listed"],
    },
    {
      id: "not-listed",
      question: "Why isn't a member on this list?",
      answer: [
        "Only a member's latest membership is checked. A member is not listed when:",
        "- their membership ends further ahead than the window you picked (try **30d**)",
        "- it has already ended (see **Recently Inactive / Expired**)",
        "- it has no end date, for example a free trial counted in sessions",
        "- they already bought a newer membership",
      ],
      followUps: ["read-columns"],
    },
    {
      id: "empty",
      question: "Why is the list empty?",
      answer: [
        "*No active memberships are expiring in the next 7 days.* (or 14 / 30) is good news: nobody's membership runs out in that window. Try a longer window, or come back in a few days.",
      ],
      followUps: ["not-listed"],
    },
  ],
};

export default REPORT_EXPIRING_HELP;
