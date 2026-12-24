import { PAGE_TOUR_ID, type PageHelp } from "../adminHelpTypes";

const REPORT_SESSIONS_HELP: PageHelp = {
  path: "/admin/reports/classes/sessions",
  slug: "report-sessions",
  title: "Per Session Report",
  section: "INSIGHT",
  order: 2.1,
  summary: "Every class session in a period with who attended, its photos, bookings, no-shows and how full it was.",
  intro:
    "Hi! This is the **Per Session Report**: every class session in the period, one row each, with who attended. It only reads: check-ins and absences are done in **Bookings**, and show here once saved. What would you like to do?",
  menu: [PAGE_TOUR_ID, "read-columns", "compare", "filter", "open-session", "not-checked-in", "photos", "download", "empty"],
  sourceFiles: [
    "src/pages/admin/reports/ClassSessionsPage.tsx",
    "src/components/admin/reports/classes/PerSessionTableView.tsx",
  ],
  topics: [
    {
      id: PAGE_TOUR_ID,
      question: "What is this page? (quick tour)",
      answer: [
        "This is the full list behind the **PER SESSION REPORT** table on **Reports → Class**. Each row is one class on one day, with the members who attended it.",
        "You reach it by clicking the **PER SESSION REPORT** title on the Class tab (it keeps those dates and the class, coach and level filters).",
        "Sessions nobody attended are hidden until you turn on **Show empty sessions**.",
      ],
      guide: [
        {
          target: "report-sessions-back",
          title: "Back to Reports",
          body: "Returns to the **Class** tab of **Reports**.",
        },
        {
          target: "report-sessions-range",
          title: "The period",
          body: "Choose which days to list: a preset such as **Yesterday**, **Last 7 Days**, **Last Week** or **Last Month**, or **Custom** dates followed by **Apply**.",
        },
        {
          target: "report-sessions-filters",
          title: "Filters",
          body: "Show only one class, one coach or one level, or only sessions with a given **status**. **Clear** shows everything again.",
        },
        {
          target: "report-sessions-kpis",
          title: "The totals",
          body: "Sessions, bookings, attendance and no-shows for the period. The ▲▼ under each figure compares it with the period named under the dates. Click a figure to list the sessions behind it.",
        },
        {
          target: "report-sessions-table",
          title: "The sessions",
          body: "One row per session. Click a column title to sort, click a row to see who attended.",
        },
        {
          target: "report-sessions-expand-all",
          title: "Expand all",
          body: "Opens every session at once, so you can read who attended each one without clicking row by row. **Collapse all** closes them again.",
        },
        {
          target: "report-sessions-empty",
          title: "Empty sessions",
          body: "Sessions nobody attended are hidden; the count next to the switch says how many. Turn on **Show empty sessions** to list them. A session with bookings not checked in yet is always listed.",
        },
        {
          target: "report-sessions-export",
          title: "Download",
          body: "Saves the list as an Excel file (.xlsx) or a PDF.",
        },
      ],
      followUps: ["read-columns", "filter", "open-session"],
    },
    {
      id: "read-columns",
      question: "What do the columns mean?",
      answer: [
        "- **Members**: everyone who attended, by full name (*No one attended* when nobody did). An amber **N not checked in** means bookings of that session were never checked in or marked absent",
        "- **Photos**: how many photos the coach or staff added to the session",
        "- **Cap**: how many people the class takes (— when it has no limit)",
        "- **Booked**: bookings that were not cancelled",
        "- **Att.**: bookings that were checked in",
        "- **No-show**: bookings marked absent",
        "- **Canc.**: cancelled bookings",
        "- **Att %**: checked in out of booked",
        "- **Cap %**: booked out of capacity (green from 80%, amber from 50%)",
        "Click a column title to sort by it, click again to reverse.",
      ],
      followUps: ["open-session", "photos"],
    },
    {
      id: "compare",
      question: "What do the totals and the ▲ ▼ arrows show?",
      answer: [
        "The figures above the table add up every session that matches the period and the filters, the empty ones included: **Sessions**, **Bookings**, **Attended**, **Attendance rate** and **No-shows**.",
        "Each ▲ ▼ compares a figure with an earlier period, named on the line under the dates: **Last Month** with the month before, **Last Week** with the week before, **Last 7 Days** with the 7 days before, **This Month** with the same days of last month. **All Time** has nothing to compare with, so it shows no arrows.",
        "Green means better and red worse; for no-shows, going down is the good direction. *was 0* means the earlier period had none, so there is no percentage.",
        "The downloaded file names the same period as **Compared with**, with each total beside its earlier value.",
        "**Click a figure** to list the sessions behind it: **Sessions** lists every session (the empty ones too), **Bookings** the sessions with bookings, **Attended** the sessions someone attended, **No-shows** the sessions with a no-show. The figure you clicked gets a green outline and the **All statuses** filter shows the same choice; click the figure again (or **Clear**) to go back. **Attendance rate** is a percentage, so it lists nothing.",
      ],
      guide: [
        {
          target: "report-sessions-kpis",
          title: "The totals",
          body: "Every session that matches the period and filters, with the change from the earlier period under each figure.",
        },
        {
          target: "report-sessions-comparison",
          title: "Compared with",
          body: "This line names the period the arrows compare with.",
          missing: "Pick a period other than **All Time** to see the comparison.",
        },
      ],
      followUps: ["download", "filter"],
    },
    {
      id: "filter",
      question: "Show only one class, coach or level",
      answer: [
        "Use **All sessions** for a class, **All coaches** for a coach and **All levels** for a level. Only classes and coaches with bookings in the period are offered.",
        "**All statuses** narrows the list by what happened in the session:",
        "- **With bookings**: at least one booking that was not cancelled",
        "- **Attended**: at least one person was checked in",
        "- **With no-shows**: at least one booking was marked absent",
        "- **Needs check-in**: at least one booking is still not checked in or marked absent (the morning *Check-ins Waiting* notification opens the report here)",
        "- **Empty**: nobody attended and nothing is left to process",
        "A session can be both **Attended** and **Needs check-in**. The status changes the list and the file's Sessions and Attendance tables, not the totals above the table, and while one is chosen **Show empty sessions** has no effect.",
        "**Clear** removes every filter. Changing the period clears the class, coach and level, but keeps the status.",
      ],
      guide: [
        {
          target: "report-sessions-filters",
          title: "Choose a filter",
          body: "Pick a class, coach or level. A filter that is on has a green border.",
        },
        {
          target: "report-sessions-status",
          title: "Status",
          body: "**Needs check-in** lists the sessions with bookings still to process; **Attended** and **Empty** list the others.",
        },
      ],
      followUps: ["download", "empty"],
    },
    {
      id: "open-session",
      question: "See who attended a session",
      answer: [
        "Click the session's row. It opens underneath with everyone who attended: name, belt and check-in time. Children are marked **Kids**, a coach who trained is marked **Coach**. Click the row again to close it.",
        "To read a whole week at once, click **Expand all** above the table: every session in the list opens, on every page. **Collapse all** closes them.",
        "**Open in Bookings** opens that class on that day in **Bookings**, where you can also see who booked but did not come.",
        "If some bookings were never processed, the row also lists them under an amber **N not checked in**.",
        "From the Dashboard, click a session on the **RECENT SESSIONS** card: this page opens on that day with the session already open.",
      ],
      guide: [
        {
          target: "report-sessions-table",
          title: "Click a session",
          body: "Click a row to see who attended it.",
          action: "click",
          clickTarget: "report-sessions-row",
          missing: "There are no attended sessions in this period. Pick a longer period above.",
        },
        {
          target: "report-sessions-attendees",
          title: "Who attended",
          body: "Name, belt and check-in time of everyone who attended. **Open in Bookings** opens the class there.",
          missing: "Open a session first by clicking its row.",
        },
        {
          target: "report-sessions-expand-all",
          title: "Open them all",
          body: "**Expand all** opens every session in the list at once; **Collapse all** closes them.",
          missing: "There are no sessions in this period. Pick a longer period above.",
        },
      ],
      followUps: ["not-checked-in", "photos", "read-columns"],
    },
    {
      id: "not-checked-in",
      question: "What does \"not checked in\" mean?",
      answer: [
        "A session that has ended still has bookings nobody checked in or marked absent. Until they are processed, those members do not count as attended, so the session may read as if nobody came.",
        "The amber **N not checked in** next to the session count above the table adds them up for the whole list. In a row's **Members** cell it counts that session's bookings, and the opened row lists their names.",
        "Such a session always stays in the list, even when nobody attended and **Show empty sessions** is off. To fix it, click **Open in Bookings** in the opened row (or the amber count above the table, which opens the earliest such session) and check each member in or mark them absent.",
        "To see only those sessions, choose **Needs check-in** under **All statuses**.",
        "Every morning at 07:00, admins (and staff who can open Bookings) get a **Check-ins Waiting** notification when bookings from the day before are still waiting. Clicking it opens this report on that day with **Needs check-in** chosen. Its wording can be changed in **Members → Notifications → Auto Notifications** (*Staff alerts*).",
        "The downloaded file has the total as **Bookings not checked in** in its summary.",
      ],
      guide: [
        {
          target: "report-sessions-not-checked-in",
          title: "Bookings to process",
          body: "How many bookings of the listed sessions are still not checked in or marked absent. Click it to open the earliest such session in **Bookings**.",
          missing: "Every booking in this period has been processed.",
        },
      ],
      followUps: ["open-session", "empty"],
    },
    {
      id: "photos",
      question: "See a session's photos",
      answer: [
        "The **Photos** column shows how many photos the session has. Click the number to view them full screen; use the arrows, the arrow keys or a swipe to move between them.",
        "Photos are added in **Bookings** (Session Photos) or by the coach. The column is not shown when your account cannot open Bookings.",
      ],
      guide: [
        {
          target: "report-sessions-photos",
          title: "View the photos",
          body: "Click the number to open the session's photos.",
          action: "click",
          missing: "No session in this list has photos yet.",
        },
      ],
      followUps: ["open-session"],
    },
    {
      id: "download",
      question: "Download the list",
      answer: [
        "The download icon at the top right saves every session that matches your period and filters, not just the page you see: **Download as Excel** or **Download as PDF**.",
        "The file has four tables: **By Class** (totals per class), **By Week** (totals per week, Monday to Sunday, with every week of the period), **Sessions** (one row per session, with its photo count) and **Attendance** (one row for every person who attended a session). Empty sessions are in it only when **Show empty sessions** is on (or the status is **Empty**), and a chosen status keeps only its sessions; their number, and the number of bookings not checked in, are always in the summary. Its totals are compared with the earlier period named under the dates (**Compared with**).",
        "The icon is greyed out when the list is empty.",
        "Long lists are split into pages: use the controls under the table to move between them or show more rows per page.",
      ],
      guide: [
        {
          target: "report-sessions-export",
          title: "Download",
          body: "Click the download icon, then choose Excel or PDF.",
          action: "click",
        },
        {
          target: "report-sessions-pages",
          title: "Pages",
          body: "Move between pages or change how many rows a page shows.",
          missing: "There are no sessions to page through.",
        },
      ],
      followUps: ["filter"],
    },
    {
      id: "empty",
      question: "Why is the list empty or missing a class?",
      answer: [
        "Sessions nobody attended are hidden: turn on **Show empty sessions** to list them. A session with bookings still **not checked in** is never hidden.",
        "A status other than **All statuses** lists only its own sessions: choose **All statuses** to see the rest.",
        "*No sessions found for the selected filters.* means:",
        "- there were no classes in the period: pick a longer period",
        "- a filter is on: click **Clear**",
        "- the class's schedule slot was deleted: its bookings are still in **Bookings**, but the session is not listed here",
      ],
      guide: [
        {
          target: "report-sessions-empty",
          title: "Show empty sessions",
          body: "Turn this on to list the sessions nobody attended.",
        },
        {
          target: "report-sessions-range",
          title: "Pick a longer period",
          body: "Choose **This Month** or **All Time**.",
        },
        {
          target: "report-sessions-filters",
          title: "Check the filters",
          body: "A filter with a green border hides sessions. Click **Clear**.",
        },
      ],
      followUps: ["filter"],
    },
  ],
};

export default REPORT_SESSIONS_HELP;
