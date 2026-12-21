import { PAGE_TOUR_ID, type PageHelp } from "../adminHelpTypes";

const REPORT_INACTIVE_HELP: PageHelp = {
  path: "/admin/reports/members/recently-inactive",
  slug: "report-inactive",
  title: "Recently Inactive / Expired",
  section: "INSIGHT",
  order: 2.8,
  summary: "Members whose membership has ended or who have no membership at all, most recently ended first.",
  intro:
    "Hi! This is the **Recently Inactive / Expired** list: members who are not on a running membership. What would you like to know?",
  menu: [PAGE_TOUR_ID, "read-columns", "follow-up", "no-membership", "empty"],
  sourceFiles: [
    "src/pages/admin/reports/RecentlyInactiveReportPage.tsx",
    "src/components/admin/reports/members/RecentlyInactiveTable.tsx",
  ],
  topics: [
    {
      id: PAGE_TOUR_ID,
      question: "What is this page? (quick tour)",
      answer: [
        "This is the full list behind **RECENTLY INACTIVE / EXPIRED** on **Reports → Member**. It lists every member whose latest membership has ended, and every member who never had one. The most recently ended come first.",
        "**WhatsApp** on a row opens a chat with a welcome-back message you can edit before sending (a child's row opens the guardian's chat). The download icon saves the list as Excel or PDF.",
        "It does not follow a period: it always shows today's situation.",
      ],
      guide: [
        {
          target: "report-inactive-back",
          title: "Back to Reports",
          body: "Returns to the **Member** tab of **Reports**.",
        },
        {
          target: "report-inactive-table",
          title: "The list",
          body: "Members who are not on a running membership, the most recently ended first.",
        },
        {
          target: "report-inactive-row",
          title: "One member",
          body: "The member's contact, belt, last end date, status and how long ago it ended. Clicking a row opens the **Members** page.",
          missing: "Every member has a running membership.",
        },
      ],
      followUps: ["read-columns", "follow-up"],
    },
    {
      id: "read-columns",
      question: "What do the columns mean?",
      answer: [
        "- **Last end date**: when their latest membership ended (— when they never had one)",
        "- **Status**: **Expired**, **Inactive** or **No Membership**",
        "- **Inactive since**: how many days ago it ended",
      ],
      followUps: ["no-membership"],
    },
    {
      id: "follow-up",
      question: "Win back an inactive member",
      answer: [
        "This list is only for looking. Contact the member with the email or phone in the **Contact** column, or send them a notification from **Send Notification**.",
        "Clicking a row opens the **Members** page, where you can find the member and give them a new membership.",
      ],
      guide: [
        {
          target: "report-inactive-table",
          title: "Click a member",
          body: "Click a row to go to the **Members** page.",
          action: "click",
          clickTarget: "report-inactive-row",
          missing: "Every member has a running membership.",
        },
      ],
      followUps: ["read-columns"],
    },
    {
      id: "no-membership",
      question: "Why are members with \"No Membership\" listed?",
      answer: [
        "A member who signed up but never bought a membership is not training on a plan either, so they count as inactive. They appear at the bottom, because they have no end date.",
        "A member whose membership is marked active but whose end date has passed also counts as **Expired** here.",
      ],
      followUps: ["read-columns"],
    },
    {
      id: "empty",
      question: "Why is the list empty?",
      answer: [
        "*No recently inactive or expired members in this filtered set.* means every member has a running membership. Nothing needs following up.",
      ],
      followUps: [PAGE_TOUR_ID],
    },
  ],
};

export default REPORT_INACTIVE_HELP;
