import { PAGE_TOUR_ID, type PageHelp } from "../adminHelpTypes";

const REPORT_RECENT_NEW_HELP: PageHelp = {
  path: "/admin/reports/members/recent-new",
  slug: "report-recent-new",
  title: "Recent New Members",
  section: "INSIGHT",
  order: 2.6,
  summary: "Every member, newest first, with when they joined and the state of their membership.",
  intro:
    "Hi! This is the **Recent New Members** list: the members who joined in the period you pick, the newest at the top. What would you like to know?",
  menu: [PAGE_TOUR_ID, "read-columns", "open-member", "join-date", "empty"],
  sourceFiles: [
    "src/pages/admin/reports/RecentNewMembersReportPage.tsx",
    "src/components/admin/reports/members/RecentNewMembersTable.tsx",
  ],
  topics: [
    {
      id: PAGE_TOUR_ID,
      question: "What is this page? (quick tour)",
      answer: [
        "This is the full list behind **RECENT NEW MEMBERS** on **Reports → Member**. It lists the members who joined in the period picked at the top (adults and kids, never staff or coaches), sorted by the day they joined, newest first. It opens on the same period the Member tab was showing. The download icon saves the list as Excel or PDF.",
        "**How they found us** under the dates shows only the members who gave that answer when they signed up (Instagram, a friend, Google…), or those who did not answer. A dashboard card's bar by channel opens the list with it already chosen.",
        "It does not follow a period: it always shows everyone.",
      ],
      guide: [
        {
          target: "report-recent-new-back",
          title: "Back to Reports",
          body: "Returns to the **Member** tab of **Reports**.",
        },
        {
          target: "report-recent-new-referral",
          title: "How they found us",
          body: "Shows only the members who heard about the academy one way, for example **Instagram**.",
        },
        {
          target: "report-recent-new-table",
          title: "The members",
          body: "Newest members first. The text at the top right says how many members there are in total.",
        },
        {
          target: "report-recent-new-row",
          title: "One member",
          body: "Each row shows the member's contact, join date, belt and membership. Click it to open the member.",
          missing: "There are no members yet.",
        },
      ],
      followUps: ["read-columns", "open-member"],
    },
    {
      id: "read-columns",
      question: "What do the columns mean?",
      answer: [
        "- **Joined**: the member-since date",
        "- **Belt**: the member's current belt",
        "- **Status**: their latest membership, for example **Active** or **Expired**. **Unknown** means the member has no membership yet",
        "- **End date**: when that membership ends",
        "- **Days since**: days since they joined",
      ],
      followUps: ["join-date"],
    },
    {
      id: "open-member",
      question: "Open a member from the list",
      answer: [
        "Click the member's row to open their detail page. A child member opens their own page too, with their guardian on the **Family** tab.",
      ],
      guide: [
        {
          target: "report-recent-new-table",
          title: "Click a member",
          body: "Click a row to open that member.",
          action: "click",
          clickTarget: "report-recent-new-row",
          missing: "There are no members yet.",
        },
      ],
      followUps: ["read-columns"],
    },
    {
      id: "join-date",
      question: "Why does a long-time member show an old join date?",
      answer: [
        "The list sorts by the member-since date, not by the day the account was made. Members who trained before this website existed can carry their real start date, so they appear further down even if their account is new.",
        "The date can be corrected on the member's detail page.",
      ],
      followUps: ["read-columns"],
    },
    {
      id: "empty",
      question: "Why is the list empty?",
      answer: [
        "*No new members found for the selected period.* means nobody joined in those dates. Pick a longer period at the top (for example **This Year** or **All Time**), or wait a moment for it to load.",
      ],
      guide: [
        {
          target: "report-recent-new-back",
          title: "Back to Reports",
          body: "Go back and open the list again by clicking the **RECENT NEW MEMBERS** title.",
        },
      ],
      followUps: [PAGE_TOUR_ID],
    },
  ],
};

export default REPORT_RECENT_NEW_HELP;
