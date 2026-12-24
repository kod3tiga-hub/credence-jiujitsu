import { PAGE_TOUR_ID, type PageHelp } from "../adminHelpTypes";

const REPORT_COACH_ATTENDANCE_HELP: PageHelp = {
  path: "/admin/reports/coach/attendance",
  slug: "report-coach-attendance",
  title: "Coach Attendance",
  section: "INSIGHT",
  order: 2.3,
  summary: "Whether each coach checked in to the sessions they were scheduled to teach: on time, late or missed.",
  intro:
    "Hi! This is the **Coach Attendance** report. It shows, per coach, how many sessions they were scheduled for and whether they checked in on time, late, or not at all. What would you like to know?",
  menu: [PAGE_TOUR_ID, "on-time-late-missed", "totals", "no-account", "download", "empty"],
  sourceFiles: ["src/pages/admin/reports/CoachAttendancePage.tsx"],
  topics: [
    {
      id: PAGE_TOUR_ID,
      question: "What is this page? (quick tour)",
      answer: [
        "Coaches check in to each session they teach from their own page with one tap, or staff check them in from **Bookings**. This report sums those check-ins up per coach.",
        "You reach it by clicking the **COACH ATTENDANCE** title on **Reports → Coach** (it keeps those dates).",
      ],
      guide: [
        {
          target: "report-coach-attendance-back",
          title: "Back to Reports",
          body: "Returns to the **Coach** tab of **Reports**.",
        },
        {
          target: "report-coach-attendance-range",
          title: "The period",
          body: "Choose which days to count: a preset, or **Custom** dates followed by **Apply**.",
        },
        {
          target: "report-coach-attendance-stats",
          title: "Totals",
          body: "All coaches together: sessions assigned and attended, late and missed sessions, hours taught and the attendance rate.",
        },
        {
          target: "report-coach-attendance-table",
          title: "Per coach",
          body: "One row per coach. Click a column title to sort by it.",
        },
        {
          target: "report-coach-attendance-export",
          title: "Download",
          body: "Saves the list as an Excel file (.xlsx) or a PDF.",
        },
      ],
      followUps: ["on-time-late-missed", "totals"],
    },
    {
      id: "on-time-late-missed",
      question: "What do On Time, Late and Missed mean?",
      answer: [
        "A coach can check in from 30 minutes before a session starts until it ends.",
        "- **On Time**: checked in no later than 10 minutes after the start",
        "- **Late**: checked in more than 10 minutes after the start",
        "- **Missed**: the session ended and the coach never checked in",
        "**Missed** is never saved anywhere: the report works it out from the schedule each time you open it. So a session only becomes Missed once it has ended, and a session later in the day is not counted against anyone yet.",
      ],
      followUps: ["totals", "no-account"],
    },
    {
      id: "totals",
      question: "What do the other columns mean?",
      answer: [
        "- **Assigned**: sessions the coach was scheduled to teach in the period, including sessions where they replaced another coach for one day",
        "- **Attended**: sessions they checked in to",
        "- **Hours Taught**: the hours of the sessions they checked in to",
        "- **Attendance**: attended out of assigned",
        "A check-in is kept even if the class or its schedule slot was deleted later, so past teaching is never lost.",
      ],
      guide: [
        {
          target: "report-coach-attendance-stats",
          title: "Totals",
          body: "The same numbers added up for all coaches.",
        },
        {
          target: "report-coach-attendance-table",
          title: "Sort the table",
          body: "Click a column title, for example **Missed**, to put the coaches with the most missed sessions first.",
        },
      ],
      followUps: ["on-time-late-missed"],
    },
    {
      id: "no-account",
      question: "What does \"No coach account\" mean?",
      answer: [
        "The coach has a profile but no login, so they cannot check in. Their finished sessions therefore count as **Missed**.",
        "A coach login is created with **Add Coach** on the **Coaches** page.",
      ],
      followUps: ["on-time-late-missed"],
    },
    {
      id: "download",
      question: "Download the list",
      answer: [
        "Click the download icon at the top right and choose **Download as Excel** or **Download as PDF**. The file also says, per coach, whether they have a coach account.",
      ],
      guide: [
        {
          target: "report-coach-attendance-export",
          title: "Download",
          body: "Click the download icon, then choose Excel or PDF.",
          action: "click",
        },
      ],
      followUps: ["totals"],
    },
    {
      id: "empty",
      question: "Why does it say \"No assigned sessions\"?",
      answer: [
        "*No assigned sessions in the selected period.* means no coach was scheduled to teach in those days, for example **Today** on a rest day.",
        "Pick a longer period. Check-in details and photos for one class are on the **Bookings** page, under **Coach Check-in**.",
      ],
      guide: [
        {
          target: "report-coach-attendance-range",
          title: "Pick a longer period",
          body: "Choose **This Week** or **This Month**.",
        },
      ],
      followUps: ["on-time-late-missed"],
    },
  ],
};

export default REPORT_COACH_ATTENDANCE_HELP;
