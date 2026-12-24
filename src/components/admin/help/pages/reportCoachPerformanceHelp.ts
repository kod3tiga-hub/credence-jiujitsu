import { PAGE_TOUR_ID, type PageHelp } from "../adminHelpTypes";

const REPORT_COACH_PERFORMANCE_HELP: PageHelp = {
  path: "/admin/reports/coach/performance",
  slug: "report-coach-performance",
  title: "Coach Performance",
  section: "INSIGHT",
  order: 2.2,
  summary: "Every coach whose classes had bookings in a period, with classes taught, attendance and how full their classes were.",
  intro:
    "Hi! This is the **Coach Performance** report: one row per coach whose classes had bookings in the period. What would you like to do?",
  menu: [PAGE_TOUR_ID, "read-columns", "coach-detail", "filter", "download", "missing-coach"],
  sourceFiles: [
    "src/pages/admin/reports/CoachPerformancePage.tsx",
    "src/components/admin/reports/coach/CoachPerformanceTableView.tsx",
    "src/components/admin/reports/coach/CoachDetailPanel.tsx",
  ],
  topics: [
    {
      id: PAGE_TOUR_ID,
      question: "What is this page? (quick tour)",
      answer: [
        "This is the full list behind **COACH PERFORMANCE** on **Reports → Coach**. It is built from the bookings of each coach's classes.",
        "You reach it by clicking the **COACH PERFORMANCE** title on the Coach tab (it keeps those dates).",
      ],
      guide: [
        {
          target: "report-coach-performance-back",
          title: "Back to Reports",
          body: "Returns to the **Coach** tab of **Reports**.",
        },
        {
          target: "report-coach-performance-range",
          title: "The period",
          body: "Choose which days to count: a preset, or **Custom** dates followed by **Apply**.",
        },
        {
          target: "report-coach-performance-filters",
          title: "Filters",
          body: "Count only one coach, one class, one level, or sessions that are **Scheduled**, **Completed** or **Cancelled**.",
        },
        {
          target: "report-coach-performance-table",
          title: "The coaches",
          body: "One row per coach. Click a column title to sort, click a coach to open their detail below.",
        },
        {
          target: "report-coach-performance-export",
          title: "Download",
          body: "Saves the list as an Excel file (.xlsx) or a PDF.",
        },
      ],
      followUps: ["read-columns", "coach-detail"],
    },
    {
      id: "read-columns",
      question: "What do the columns mean?",
      answer: [
        "- **Classes**: sessions the coach taught that had bookings (a session with two coaches counts for both)",
        "- **Booked**: bookings that were not cancelled",
        "- **Att.**: bookings that were checked in",
        "- **No-show**: bookings marked absent",
        "- **Avg att.**: average check-ins per session",
        "- **Cap. usage**: how full the coach's sessions were on average",
        "- **No-show %**: absent out of booked",
        "- **Most handled**: the class the coach taught most",
        "- **Status**: whether the coach profile is active",
      ],
      followUps: ["coach-detail", "filter"],
    },
    {
      id: "coach-detail",
      question: "See one coach's sessions",
      answer: [
        "Click a coach's row. Their detail opens under the table: classes handled, average attendance, capacity used, most popular class, an attendance trend and the list of every session.",
        "Click the same row again, or the ✕ in the detail, to close it.",
      ],
      guide: [
        {
          target: "report-coach-performance-table",
          title: "Click a coach",
          body: "Click a row to open that coach's detail. Click the coach's name to open their page.",
          action: "click",
          clickTarget: "report-coach-row",
          missing: "No coach had booked sessions in this period. Pick a longer period above.",
        },
        {
          target: "report-coach-detail",
          title: "The coach's detail",
          body: "Their numbers, the attendance trend and the session list. Click a session to open it in **Bookings**.",
          missing: "Click a coach in the table first.",
        },
        {
          target: "report-coach-detail-close",
          title: "Close",
          body: "Click ✕ to close the detail.",
          missing: "Click a coach in the table first.",
        },
      ],
      followUps: ["read-columns"],
    },
    {
      id: "filter",
      question: "Count only some classes",
      answer: [
        "- **All coaches**: one coach",
        "- **All types**: one class",
        "- **All levels**: **Beginner**, **All Level**, **Advanced** or **Kids**",
        "- **All status**: **Completed** (the day has passed), **Scheduled** (today or later) or **Cancelled** (every booking was cancelled)",
        "**Clear** removes the filters, and the text next to it shows how many sessions are counted. Changing the period clears them too.",
      ],
      guide: [
        {
          target: "report-coach-performance-filters",
          title: "Choose a filter",
          body: "A filter that is on has a green border.",
        },
      ],
      followUps: ["download"],
    },
    {
      id: "download",
      question: "Download the list",
      answer: [
        "Click the download icon at the top right and choose **Download as Excel** or **Download as PDF**. It saves every coach that matches your period and filters. The icon is greyed out when the list is empty.",
      ],
      guide: [
        {
          target: "report-coach-performance-export",
          title: "Download",
          body: "Click the download icon, then choose Excel or PDF.",
          action: "click",
        },
      ],
      followUps: ["filter"],
    },
    {
      id: "missing-coach",
      question: "Why is a coach missing, or the list empty?",
      answer: [
        "A coach only appears when at least one of their sessions had a booking in the period. *No coach activity for the selected filters.* means:",
        "- none of their classes were booked in the period: pick a longer period",
        "- a filter is on: click **Clear**",
        "To check whether coaches actually showed up to teach, use the **Coach Attendance** report.",
      ],
      guide: [
        {
          target: "report-coach-performance-range",
          title: "Pick a longer period",
          body: "Choose **This Month** or **All Time**.",
        },
        {
          target: "report-coach-performance-filters",
          title: "Check the filters",
          body: "A filter with a green border hides coaches. Click **Clear**.",
        },
      ],
      followUps: ["filter"],
    },
  ],
};

export default REPORT_COACH_PERFORMANCE_HELP;
