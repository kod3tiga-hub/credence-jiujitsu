import { PAGE_TOUR_ID, type PageHelp } from "../adminHelpTypes";

const REPORT_MEMBER_ATTENDANCE_HELP: PageHelp = {
  path: "/admin/reports/members/attendance",
  slug: "report-member-attendance",
  title: "Member Attendance",
  section: "INSIGHT",
  order: 2.5,
  summary: "How many classes each member attended in a period, overall or for one class.",
  intro:
    "Hi! This is the **Member Attendance** report: how many classes each member checked in to in the period. What would you like to know?",
  menu: [PAGE_TOUR_ID, "one-class", "read-columns", "open-member", "download", "empty"],
  sourceFiles: [
    "src/pages/admin/reports/MemberAttendancePage.tsx",
    "src/components/admin/reports/members/MemberAttendanceTableView.tsx",
  ],
  topics: [
    {
      id: PAGE_TOUR_ID,
      question: "What is this page? (quick tour)",
      answer: [
        "This report lists every member who checked in to at least one class in the period, adults and kids. Staff and coach accounts are never listed.",
        "Open it from **Attendance report** above the **ALL MEMBERS** table on **Reports → Member** (it keeps those dates).",
      ],
      guide: [
        {
          target: "report-member-attendance-back",
          title: "Back to Reports",
          body: "Returns to the **Member** tab of **Reports**.",
        },
        {
          target: "report-member-attendance-range",
          title: "The period",
          body: "Choose which days to count: a preset, or **Custom** dates followed by **Apply**.",
        },
        {
          target: "report-member-attendance-class",
          title: "One class",
          body: "Count only one class, or leave it on **All classes**.",
        },
        {
          target: "report-member-attendance-stats",
          title: "Totals",
          body: "How many members came, the total check-ins, the average per member and how many of them are kids.",
        },
        {
          target: "report-member-attendance-table",
          title: "The members",
          body: "One row per member. Click a column title to sort, click a member to open them.",
        },
        {
          target: "report-member-attendance-export",
          title: "Download",
          body: "Saves the list as an Excel file (.xlsx) or a PDF.",
        },
      ],
      followUps: ["one-class", "read-columns"],
    },
    {
      id: "one-class",
      question: "See who attended one particular class",
      answer: [
        "Choose the class in **All classes**. The table and the totals then count only check-ins to that class.",
        "Only classes that somebody attended in the period are offered. If you change the period and the chosen class has no check-ins in it, the filter goes back to **All classes** by itself.",
      ],
      steps: [
        "Choose the period.",
        "Open **All classes** and pick the class.",
        "The list shows only members who attended that class.",
      ],
      guide: [
        {
          target: "report-member-attendance-class",
          title: "Pick the class",
          body: "Open the dropdown and choose a class.",
          action: "click",
        },
        {
          target: "report-member-attendance-table",
          title: "The result",
          body: "Members who attended that class, with how many times.",
          missing: "Nobody attended this class in the period.",
        },
      ],
      followUps: ["read-columns", "download"],
    },
    {
      id: "read-columns",
      question: "What do the columns mean?",
      answer: [
        "- **Member**: name, with a **Kids** tag for a child member",
        "- **Belt**: the member's current belt",
        "- **Attended**: classes they checked in to in the period",
        "- **Classes**: how many different classes that was",
        "- **Last Attended**: the most recent day they checked in",
        "Only check-ins count. A booking that was never checked in, cancelled or marked absent does not.",
      ],
      followUps: ["open-member"],
    },
    {
      id: "open-member",
      question: "Open a member from the list",
      answer: [
        "Click the member's row to open their detail page. A child member opens their own page too, with their guardian on the **Family** tab.",
      ],
      guide: [
        {
          target: "report-member-attendance-table",
          title: "Click a member",
          body: "Click a row to open that member.",
          action: "click",
          clickTarget: "report-member-attendance-row",
          missing: "Nobody attended a class in this period. Pick a longer period above.",
        },
      ],
      followUps: ["read-columns"],
    },
    {
      id: "download",
      question: "Download the list",
      answer: [
        "Click the download icon at the top right and choose **Download as Excel** or **Download as PDF**. The file is titled with the class you filtered on.",
      ],
      guide: [
        {
          target: "report-member-attendance-export",
          title: "Download",
          body: "Click the download icon, then choose Excel or PDF.",
          action: "click",
        },
      ],
      followUps: ["one-class"],
    },
    {
      id: "empty",
      question: "Why is the list empty?",
      answer: [
        "*No member attended a class in the selected period.* means no booking in those days was checked in. Check that members are being checked in on the **Bookings** page, or pick a longer period.",
        "With a class chosen, the message names the class: nobody attended that class in the period.",
      ],
      guide: [
        {
          target: "report-member-attendance-range",
          title: "Pick a longer period",
          body: "Choose **This Month** or **All Time**.",
        },
        {
          target: "report-member-attendance-class",
          title: "Check the class filter",
          body: "Set it back to **All classes**.",
        },
      ],
      followUps: ["one-class"],
    },
  ],
};

export default REPORT_MEMBER_ATTENDANCE_HELP;
