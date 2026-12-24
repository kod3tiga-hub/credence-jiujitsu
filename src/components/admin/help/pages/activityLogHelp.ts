import { PAGE_TOUR_ID, type PageHelp } from "../adminHelpTypes";

const ACTIVITY_LOG_HELP: PageHelp = {
  path: "/admin/settings/logs",
  slug: "logs",
  title: "Activity Log",
  section: "STUDIO",
  order: 1,
  summary: "Look back at what happened and who did it: members, payments, bookings, coaches, the schedule, the website and staff.",
  intro:
    "Hi! This is the **Activity Log** page. Here you can look back at what happened, who it was about and who did it: members, payments, bookings, coaches, the schedule, the website and staff. What would you like to do?",
  menu: [PAGE_TOUR_ID, "what-logged", "who-did-it", "open-row", "search", "filter-time", "booking-events", "app-problems", "export", "kept-how-long", "why-missing", "empty-page"],
  sourceFiles: ["src/pages/admin/settings/SystemLogs.tsx", "src/components/admin/logs/LogRow.tsx", "src/components/admin/logs/AppProblemsLog.tsx"],
  topics: [
    {
      id: PAGE_TOUR_ID,
      question: "What is this page? (quick tour)",
      answer: [
        "The **Activity Log** is a read-only history. Nothing on this page changes data; it only shows what happened.",
        "Entries are sorted into tabs by kind; **All** shows every kind together. Pick a tab, then search or filter to find an entry, and click it to see exactly what changed and who did it.",
      ],
      guide: [
        {
          target: "logs-tabs",
          title: "Kinds of activity",
          body: "**All**, **Members**, **Payments**, **Bookings**, **Coaches**, **Schedule & Classes**, **Website** and **Staff**, and for admins **App Problems**. The small number on a tab is how many entries it has.",
        },
        {
          target: "logs-search",
          title: "Search",
          body: "Find an entry by a person's name, the action or words in the message.",
        },
        {
          target: "logs-time-filter",
          title: "Period",
          body: "Show everything, the last 7 or 30 days, or your own dates.",
        },
        {
          target: "logs-sort",
          title: "Order",
          body: "Newest first or oldest first.",
        },
        {
          target: "logs-stats",
          title: "The numbers",
          body: "A short count for the tab you are on: the total, then the most frequent actions (on **All**, the most frequent kinds; on **Coaches**, check-ins, late, check-outs and photos; on **Payments**, invoices waiting, verified, denied and merch orders).",
          missing: "The numbers appear once the log has loaded.",
        },
        {
          target: "logs-table",
          title: "The entries",
          body: "One row per event: when, where it comes from, who it is about, who did it (**By**), the action and a short message. Click a row to see the details.",
        },
        {
          target: "logs-export",
          title: "Download",
          body: "Downloads the entries you are looking at as an Excel file (.xlsx) or a PDF.",
        },
        {
          target: "logs-refresh",
          title: "Refresh",
          body: "Loads the latest entries.",
        },
      ],
      followUps: ["what-logged", "open-row", "read-row"],
    },
    {
      id: "what-logged",
      question: "What is recorded here?",
      answer: [
        "**All** shows every kind together, with an **All Kinds** filter. Each other tab collects one kind of activity:",
        "- **Members**: membership status updates, profile changes made by staff, belt promotions and corrections, membership records, every member account with the day it was created (**Account Created**) and the day its sign-up was finished (**Registration Completed**), and each **Membership expired** notice the app sent, or skipped because the member had already renewed (**Skipped — Already Renewed**). The reminders before a package ends are not listed",
        "- **Payments**: every step of an invoice: created, payment proof uploaded (it is then **Waiting for Verification**), payment verified or denied, invoice cancelled, or payment recorded at the desk, with the member, the package, the amount and the status; and every step of a merch order: placed or sold at the desk, proof sent, payment verified or denied, ready for pickup, picked up, cancelled, expired, deadline extended",
        "- **Bookings**: bookings made, checked in, marked absent, cancelled or reversed, reminders and confirmations sent, and booking notes",
        "- **Coaches**: coach check-ins and check-outs (by the coach, or by staff from Bookings), with the class, the date and whether they were on time or late; a coach made active or inactive; coach profile changes, with what changed (a new photo shows as *Changed*); session photos added, put in the Gallery or removed; coach accounts created and coaches deleted",
        "- **Schedule & Classes**: weekly classes added, changed (moved, a new coach, Gi / No-Gi), deactivated or deleted, with how many upcoming bookings a delete cancelled; one date changed, cancelled, restored or reset to the weekly schedule, and an **Undo** as its own entry (**Change Undone**); one-time classes, special classes and Class Takeovers added, changed or removed; the guest coach list; classes added, changed, deactivated or deleted. Each entry shows what the session was **Before** and **After**",
        "- **Website**: edits to the homepage and the other pages (one entry per person per section: saves within 15 minutes of the first are added to it, with the first **Before** and the last **After** of each field; **Order Changed** when sections are moved), and FAQs, testimonials and gallery photos added, changed, moved or removed. A long text is cut in the list; open the row to read it whole",
        "- **Staff**: every sign-in (email or Google) and sign-out, members included, sub-admin accounts created, activated or deactivated, permission changes, password resets, members added or imported, a sub-admin opening a page they have no access to, database backups and restores, settings changed (Site Settings, the **Capacity limits** switch, the WhatsApp number, Merchandise settings), each with **Before** and **After**, an **Auto Notifications** message edited or switched on or off, and every notification sent by hand (**Notification Sent**: who sent it, the title and how many members got it; open the row for the text)",
      ],
      guide: [
        {
          target: "logs-tabs",
          title: "Pick a tab",
          body: "Click a tab to see that kind of activity.",
          action: "click",
        },
        {
          target: "logs-table",
          title: "The entries",
          body: "The entries of the tab you picked.",
        },
      ],
      followUps: ["why-missing", "read-row", "booking-events"],
    },
    {
      id: "open-row",
      question: "See what changed in an entry (before and after)",
      answer: [
        "Click any row to open it (anywhere except a name: a name opens that person's page). It shows a **Summary** and a **Changes** table with each field, its value **Before** and its value **After** (in green).",
        "Under the Summary, **About** names the invoice, merch order or session the entry is about. Click it to open that record.",
        "Click the row again to close it. Only one row is open at a time.",
      ],
      steps: [
        "Pick the tab.",
        "Click the row you want to look at (not on a name).",
        "Read the **Changes** table under it.",
      ],
      guide: [
        {
          target: "logs-tabs",
          title: "Pick a tab",
          body: "Click the tab of the activity you are looking for.",
          action: "click",
        },
        {
          target: "logs-row",
          title: "Open the entry",
          body: "Click the row (not on a name) to open it.",
          action: "click",
          missing: "This tab has no entries for the filters you picked.",
        },
        {
          target: "logs-details",
          title: "The details",
          body: "The **Summary** says what happened in one sentence.",
          missing: "Click a row first to open its details.",
        },
        {
          target: "logs-changes",
          title: "Before and after",
          body: "Each changed field with its old value and its new value (green). On the **Payments** tab the payment proof is shown beside it, for an uploaded, verified, denied or desk payment and a merch proof.",
          missing: "Click a row first to open its details.",
        },
      ],
      followUps: ["no-changes", "read-row"],
    },
    {
      id: "no-changes",
      question: "Why does an entry say \"No field-level changes recorded\"?",
      answer: [
        "Some events have nothing to compare, for example a sign-in or a sub-admin opening a page without access. For those the **Changes** table says *No field-level changes recorded for this activity.*",
        "The **Summary** above it still says what happened.",
      ],
      followUps: ["open-row"],
    },
    {
      id: "read-row",
      question: "What do the columns mean?",
      answer: [
        "- **Timestamp**: when it happened",
        "- **Source**: where the entry comes from. **Log Entry** is a recorded event, **Membership Record** and **Belt Record** come straight from those records, **Merch Order** is a step of a merch order, **Registration** is an account being created (shown as **Account Created**; the finished sign-up is a separate **Registration Completed** log entry), **Booking Event** is a booking's history",
        "- **User**: the person the entry is about. For a change staff made to a member, this is the member. **System** means no person. The name opens their page (Member Detail, Coach Detail or a sub-admin's page)",
        "- **By**: who did it (see *Who did it?*)",
        "- **Action**: what kind of event it was, as a coloured label (a belt promotion is coloured like the new belt)",
        "- **Message**: one short sentence about what happened",
        "- **Proof** (Payments tab only): a small photo of the payment proof",
      ],
      guide: [
        {
          target: "logs-source",
          title: "Source",
          body: "Where the entry comes from.",
          missing: "This tab has no entries for the filters you picked.",
        },
        {
          target: "logs-by",
          title: "By",
          body: "Who did it.",
          missing: "This tab has no entries for the filters you picked.",
        },
        {
          target: "logs-action",
          title: "Action",
          body: "What kind of event it was.",
          missing: "This tab has no entries for the filters you picked.",
        },
      ],
      followUps: ["open-row", "who-did-it"],
    },
    {
      id: "who-did-it",
      question: "Who did it? (the By column)",
      answer: [
        "Every tab has a **By** column beside **User**: **User** is who the entry is about, **By** is who did it. It is also shown when you open a row.",
        "- A name: the person who did it. A coach is marked **Coach**, staff show their role (**Admin** or **Moderator**). The name opens their page; a full admin has no page, so their name is plain text",
        "- **System**: the app did it by itself, for example a reminder sent at a set time",
        "- *Not recorded*: older history from before the person was kept, or a record that does not say who made it",
      ],
      guide: [
        {
          target: "logs-by",
          title: "By",
          body: "Who did it, or **System** when the app did it by itself.",
          missing: "This tab has no entries for the filters you picked.",
        },
      ],
      followUps: ["read-row", "open-row"],
    },
    {
      id: "switch-tab",
      question: "Look at one kind of activity",
      answer: [
        "Click a tab in the row under the page title (on a narrow screen, pick it from the dropdown there). The search, filters, numbers and download all follow the tab you are on.",
        "On **All**, the **All Kinds** filter shows one kind at a time without leaving the tab. Switching tab resets the filters.",
      ],
      guide: [
        {
          target: "logs-tabs",
          title: "Pick a tab",
          body: "Click a tab. The one in green is open.",
          action: "click",
        },
      ],
      followUps: ["filter-action", "what-logged"],
    },
    {
      id: "filter-action",
      question: "Show only one kind of action",
      answer: [
        "Each tab except **All** has an **All Actions** filter with the actions of that tab, for example *Belt Promotion* or *Bulk Promotion* on **Members**. On **All**, the **All Kinds** filter picks one kind instead.",
        "When a filter is on, it gets a green border.",
      ],
      steps: [
        "Pick the tab.",
        "Open **All Actions** and choose an action.",
        "Choose **All Actions** again to see everything.",
      ],
      guide: [
        {
          target: "logs-tabs",
          title: "Pick a tab",
          body: "Click the tab first. Each tab has its own list of actions.",
          action: "click",
        },
        {
          target: "logs-action-filter",
          title: "Choose the action",
          body: "Open the list and choose an action.",
          action: "click",
        },
      ],
      followUps: ["filter-time", "search"],
    },
    {
      id: "filter-time",
      question: "Show only a certain period",
      answer: [
        "The period filter shows **All Time** at first. Choose **Last 7 Days**, **Last 30 Days** or **Custom Range**.",
        "With **Custom Range**, two date boxes appear next to the filters: pick the first and the last day.",
      ],
      guide: [
        {
          target: "logs-time-filter",
          title: "Choose the period",
          body: "Open the list and choose a period. With **Custom Range**, pick the two dates that appear.",
          action: "click",
        },
      ],
      followUps: ["sort", "search"],
    },
    {
      id: "search",
      question: "Search for a person or an action",
      answer: [
        "Type in **Search logs...**. It looks in the person's name, the action, the message and the changed values, inside the tab you are on.",
        "Not finding it? Check that you are on the right tab.",
      ],
      guide: [
        {
          target: "logs-search",
          title: "Search",
          body: "Type a name, an action or a word from the message.",
        },
      ],
      followUps: ["why-missing", "filter-time"],
    },
    {
      id: "sort",
      question: "Show the oldest entries first",
      answer: ["Change **Newest to Oldest** to **Oldest to Newest**."],
      guide: [
        {
          target: "logs-sort",
          title: "Order",
          body: "Open the list and choose **Oldest to Newest**.",
          action: "click",
        },
      ],
      followUps: ["filter-time"],
    },
    {
      id: "pages",
      question: "Show more rows at once",
      answer: [
        "The log shows 10 rows per page. Below the table you can choose more rows per page and move between pages.",
      ],
      guide: [
        {
          target: "logs-pagination",
          title: "Pages",
          body: "Choose how many rows to show and move to the next page.",
          missing: "There are no entries, so there are no pages.",
        },
      ],
      followUps: ["export"],
    },
    {
      id: "stats",
      question: "What do the numbers at the top mean?",
      answer: [
        "They count the entries of the tab you are on: **TOTAL ENTRIES**, then the actions that happened most often (on **All**, the kinds that happen most often).",
        "**Coaches** counts differently: **CHECK-INS**, how many of them were **LATE**, **CHECK-OUTS**, and **PHOTOS ADDED** (each photo, so one upload of three photos counts three).",
        "So does **Payments**: **INVOICES WAITING** (invoices whose newest step is an uploaded proof, so they wait for you to verify or deny it), **VERIFIED** (payments verified, a payment recorded at the desk included), **DENIED**, and **MERCH ORDERS** (each order once, however many steps it has).",
        "The numbers count the whole tab, not just the period or search you picked.",
      ],
      guide: [
        {
          target: "logs-stats",
          title: "The numbers",
          body: "A count for the tab you are on.",
          missing: "The numbers appear once the log has loaded, and only when the tab has entries.",
        },
      ],
      followUps: ["what-logged"],
    },
    {
      id: "booking-events",
      question: "See the history of bookings",
      answer: [
        "The **Bookings** tab lists everything that happened to bookings: made, checked in, marked absent, cancelled, reversed, reminders and confirmations sent, and notes. They also appear on **All**.",
        "It has its own search (**Search member or class…**), an event filter, a period (it starts at **Last 7 Days**) and an order. The **By** column shows who did it.",
        "The download gives the rows the list shows.",
      ],
      guide: [
        {
          target: "logs-tab-booking",
          title: "Open Bookings",
          body: "Click **Bookings**.",
          action: "click",
          missing: "A sub-admin sees **Bookings** only with the **Bookings** access.",
        },
        {
          target: "logs-booking-feed",
          title: "Booking history",
          body: "Use the search and filters at the top. Each row shows the event, the member, the class and date, and who did it.",
        },
      ],
      followUps: ["who-did-it", "what-logged"],
    },
    {
      id: "app-problems",
      question: "See the problems people ran into in the app",
      answer: [
        "The **App Problems** tab lists every problem someone signed in to the app ran into in the last 30 days, newest first: a page that didn't load, a booking, payment or check-in that failed, or a save in the admin panel that failed. Older problems are removed automatically. Only admins see this tab.",
        "Each row shows when it happened, who ran into it (a member's name opens their profile; a coach is marked **Coach**, staff show their role), the page, what went wrong, and whether they **Recovered** (the same thing worked a moment later) or not.",
        "**Copy details** copies the technical details of one problem. Paste them in a message to the developer.",
        "The dashboard card **App problems this week** sums this list up.",
      ],
      guide: [
        {
          target: "logs-tab-problems",
          title: "Open App Problems",
          body: "Click **App Problems**.",
          action: "click",
          missing: "The **App Problems** tab is for admins only.",
        },
        {
          target: "logs-problems-table",
          title: "The problems",
          body: "When, who, which page, what went wrong, and whether they recovered.",
        },
        {
          target: "logs-problems-copy",
          title: "Copy details",
          body: "Copies one problem's technical details to send to the developer.",
          missing: "No problems were recorded in the last 30 days, so there is nothing to copy.",
        },
      ],
      followUps: ["what-logged", "booking-events"],
    },
    {
      id: "export",
      question: "Download the log",
      answer: [
        "The download contains every entry that matches the tab, filters and search you chose, not only the page you see. It has the timestamp, user, **By**, action, message and source. Every tab has it except **App Problems**.",
        "Choose **Download as Excel** or **Download as PDF**.",
      ],
      steps: [
        "Pick the tab and set the filters first.",
        "Click the download icon at the top right.",
        "Choose **Download as Excel** or **Download as PDF**.",
      ],
      guide: [
        {
          target: "logs-export",
          title: "Download",
          body: "Click the download icon, then choose **Download as Excel** or **Download as PDF**.",
          action: "click",
          missing: "There is no download on the **App Problems** tab. Pick another tab.",
        },
      ],
      followUps: ["filter-time", "search"],
    },
    {
      id: "why-missing",
      question: "Why is something I did not in the log?",
      answer: [
        "Check these first:",
        "- You may be on another tab. For example, resetting a member's password is under **Staff**, adding a coach account under **Coaches**, and bookings under **Bookings**. **All** shows everything together.",
        "- A filter or search may hide it. A filter that is on has a green border.",
        "- A payment proof a member uploaded is in **Payments** as **Proof Uploaded** straight away, while it is **Waiting for Verification**; verifying or denying it adds its own entry.",
        "- A sign-in or sign-out older than 30 days has been removed (see *How long is the log kept?*).",
        "- A This Week change is recorded when it is saved. Members are told up to 5 minutes later, and that message is not a separate entry.",
        "- A website edit made within 15 minutes of an earlier one on the same section is added to that entry, not listed again. Open the row: the **After** shows your latest text. Website entries older than 30 days have been removed.",
        "- Automatic notices (booking confirmed, reminders and so on) are not listed one by one; only the **Membership expired** notice is (under **Members**). Notifications sent by hand are under **Staff** as **Notification Sent**, and each member's copy is in **Send Notification → History**.",
      ],
      guide: [
        {
          target: "logs-tabs",
          title: "Check the tab",
          body: "Try the other tabs. The number on a tab shows whether it has entries.",
        },
        {
          target: "logs-action-filter",
          title: "Check the action filter",
          body: "Set it back to **All Actions**.",
        },
        {
          target: "logs-time-filter",
          title: "Check the period",
          body: "Set it back to **All Time**.",
        },
        {
          target: "logs-search",
          title: "Clear the search",
          body: "Empty the search box.",
        },
      ],
      followUps: ["what-logged", "sub-admin-view", "empty-page"],
    },
    {
      id: "expired-notice",
      question: "Why did a member get no Membership expired notice?",
      answer: [
        "Every night the app ends the packages whose end date has passed and sends each member a **Membership expired** notice (a child's goes to the guardian). Each one is an entry on **Members** that names the member, the package and the end date. **By** is **System**.",
        "When the member had already bought or been given a new package, the notice is not sent: the entry then reads **Skipped — Already Renewed**.",
        "No entry at all means one of these:",
        "- The package has not ended yet, or ended before the log recorded these notices",
        "- The **Membership expired** message is switched off in **Auto Notifications**",
        "- A pass that was used up already got its own notice, so no second one is sent",
        "- A child has no verified guardian to send it to",
      ],
      guide: [
        {
          target: "logs-tabs",
          title: "Open Members",
          body: "The notices are on **Members** (and **All**).",
        },
        {
          target: "logs-search",
          title: "Search the member",
          body: "Type the member's name to see their notices.",
        },
        {
          target: "logs-action-filter",
          title: "Pick the action",
          body: "**Membership Expired** or **Skipped — Already Renewed**.",
        },
      ],
      followUps: ["what-logged", "who-did-it"],
    },
    {
      id: "cannot-edit",
      question: "Can I change or delete a log entry?",
      answer: [
        "No. The Activity Log only grows: nobody, not even an admin, can change or delete an entry, so it stays a true record of what happened. Nothing on this page changes or deletes data.",
        "The only entries removed are the busy kinds after 30 days (see *How long is the log kept?*).",
      ],
      followUps: ["kept-how-long", "what-logged"],
    },
    {
      id: "kept-how-long",
      question: "How long is the log kept?",
      answer: [
        "Sign-ins and sign-outs, coach check-ins and check-outs, and website edits are kept for **30 days**, then removed automatically every night. They happen many times a day and are only useful for a short while. Coach Attendance in Reports keeps the full check-in history.",
        "Everything else (staff actions on members, finished sign-ups, membership expired notices, payments, belts, the schedule and classes, settings, Auto Notifications changes, notifications sent by hand, staff changes) is kept for good. Booking history and the records behind **Membership Record**, **Belt Record**, **Merch Order** and **Registration** are never removed by this.",
        "**App Problems** keeps the last 30 days.",
      ],
      followUps: ["cannot-edit", "why-missing"],
    },
    {
      id: "sub-admin-view",
      question: "Why does a sub-admin see fewer entries?",
      answer: [
        "A sub-admin needs the **Activity Log** access to open this page, and then sees only the tabs of the pages they may open: **Members** with the **Members** access, **Payments** with **Payments** (merch orders with **Merchandise → Orders**), **Bookings** with **Bookings**, **Coaches** with **Coaches**, **Schedule & Classes** with **Schedule** or **Class List**, **Website** with a **Content** page.",
        "**Staff** and **App Problems** are for full admins only. The database decides this, so the entries are not just hidden on screen.",
        "Ask a full admin when you need the complete history.",
      ],
      followUps: ["why-missing"],
    },
    {
      id: "empty-page",
      question: "The log is empty (\"No logs found\")",
      answer: [
        "*No logs found* means nothing matches what you picked:",
        "- **The tab is empty**: try another tab. Sign-ins on **Staff**, coach check-ins on **Coaches** and edits on **Website** go back 30 days at most. **Schedule & Classes** starts from the day it was switched on.",
        "- **A filter is on**: a filter with a green border hides entries. Set it back to **All Actions** / **All Time**.",
        "- **A search is typed**: empty the search box.",
        "- **Still loading**: wait a moment, or click the refresh icon at the top right.",
        "- **You are a sub-admin**: you may only see part of the log.",
      ],
      guide: [
        {
          target: "logs-tabs",
          title: "Try another tab",
          body: "Tabs with entries show a number.",
        },
        {
          target: "logs-time-filter",
          title: "Check the period",
          body: "Set it back to **All Time**.",
        },
        {
          target: "logs-search",
          title: "Clear the search",
          body: "Empty the search box.",
        },
        {
          target: "logs-refresh",
          title: "Refresh",
          body: "Still empty? Click refresh to load the latest entries.",
        },
      ],
      followUps: ["why-missing", "sub-admin-view"],
    },
  ],
};

export default ACTIVITY_LOG_HELP;
