import { PAGE_TOUR_ID, type GuideStep, type PageHelp } from "../adminHelpTypes";

/** The three clicks that open one class; most Bookings walkthroughs start with them. */
const OPEN_A_CLASS: GuideStep[] = [
  {
    target: "bookings-view-by-class",
    title: "Open the By Class view",
    body: "This view groups the bookings by class. Click **By Class**.",
    action: "click",
  },
  {
    target: "bookings-week-strip",
    title: "Pick a day",
    body: "Each box is one day of the week. Click the day of the class. Use the arrows to go to another week.",
    action: "click",
    clickTarget: "bookings-day",
  },
  {
    target: "bookings-class-list",
    title: "Pick the class",
    body: "These are all the classes on that day. Click the class to open it.",
    action: "click",
    clickTarget: "bookings-class-card",
    missing: "There are no classes on this day. Click **Back** and pick another day.",
  },
];

const BOOKINGS_HELP: PageHelp = {
  path: "/admin/bookings",
  slug: "bookings",
  title: "Bookings",
  section: "DAILY",
  order: 2,
  summary: "See who booked each class, check members in, and book or cancel for them.",
  intro:
    "Hi! This is the **Bookings** page. Here you see who booked each class, check members in, and book members yourself. To recap attendance, open **Reports → Per Session Report**. What would you like to do?",
  menu: [PAGE_TOUR_ID, "see-bookings", "check-in", "belt-not-set", "recap", "new-booking", "edit-class", "cancel-booking", "mark-absent", "find-member", "coach-check-in", "empty-page"],
  sourceFiles: [
    "src/pages/admin/bookings/BookingsList.tsx",
    "src/components/admin/bookings/AdminBookingDialog.tsx",
    "src/pages/admin/bookings/RemoveSessionDialog.tsx",
    "src/pages/admin/bookings/CancelBookingDialog.tsx",
    "src/components/admin/schedule/ScheduleFormDialog.tsx",
  ],
  topics: [
    {
      id: PAGE_TOUR_ID,
      question: "What is this page? (quick tour)",
      answer: [
        "**Bookings** shows every class booking in the academy. You use it to see who is coming to a class, check them in when they arrive, and book or cancel on a member's behalf.",
        "The tour points out each part of the page and what it is for.",
      ],
      guide: [
        {
          target: "bookings-views",
          title: "Three views",
          body: "**By Class** groups bookings per class (the one you use most), **Full List** is one long table of every booking, and **Coaches** sums up each coach.",
        },
        {
          target: "bookings-refresh",
          title: "Refresh",
          body: "Loads the latest bookings, for example after a member just booked from their phone.",
        },
        {
          target: "bookings-export",
          title: "Download",
          body: "Downloads what you see as an Excel file or a PDF.",
        },
        {
          target: "bookings-stats",
          title: "The numbers",
          body: "Total bookings, how many checked in, how many are still waiting, today's classes and how full classes are on average.",
        },
        {
          target: "bookings-week-strip",
          title: "Pick a day",
          body: "One box per day, with how many classes and bookings it has. Use the arrows or **Today** to move between weeks.",
        },
        {
          target: "bookings-filters",
          title: "Search and filters",
          body: "Find a member by name, or show only one belt, coach, class, booking source or status. A filter that is on has a green border.",
        },
        {
          target: "bookings-class-list",
          title: "The day's classes",
          body: "Every class on the chosen day, with how many are booked. A special class (a **Class Takeover**, a **Seminar**) shows its title and its orange label, with the class it takes over underneath. Click one to open it.",
          missing: "There are no classes on this day, so this list is empty.",
        },
        {
          target: "bookings-class-detail",
          title: "The open class",
          body: "The members booked into the class you picked. From here you check them in, mark them absent, cancel, or book someone with **+ New Booking**.",
        },
      ],
      followUps: ["see-bookings", "check-in", "new-booking"],
    },
    {
      id: "see-bookings",
      question: "See who booked a class",
      answer: ["Everyone who booked a class is listed under that class."],
      steps: [
        "Make sure **By Class** is selected at the top right.",
        "Pick a day in the week strip.",
        "Click a class in the **Schedule** list.",
        "The members who booked it appear on the right.",
      ],
      guide: [
        ...OPEN_A_CLASS,
        {
          target: "bookings-member-table",
          title: "The member list",
          body: "Everyone who booked this class. The **Status** column shows who has checked in and who has not yet.",
          missing: "Nobody has booked this class yet, so there is no list to show.",
        },
      ],
      followUps: ["check-in", "member-details", "class-missing", "source"],
    },
    {
      id: "recap",
      question: "Recap who attended over several days",
      answer: [
        "Bookings is where attendance is **recorded**: check members in, mark them absent, book them. The recap is **read** in **Reports → Per Session Report**: every session of a period with who attended, ready to download.",
        "In **By Class**, **Recap in Reports** under the week strip opens that report for the days in the strip. The report only lists sessions that have ended, so when the strip reaches past today it opens the 7 days up to today. The link shows only when your account can open Reports.",
      ],
      guide: [
        {
          target: "bookings-recap-link",
          title: "Recap in Reports",
          body: "Opens the **Per Session Report** for the days in the week strip (up to today).",
          missing: "Switch to **By Class** first. The link shows only when your account can open Reports.",
        },
      ],
      followUps: ["see-bookings", "check-in"],
    },
    {
      id: "check-in",
      question: "Check in a member who came",
      answer: [
        "Checking in marks a member as present. It opens when the class starts, and you can still do it after the class ends.",
      ],
      steps: [
        "Open the class: **By Class** → pick the day → click the class.",
        "Click the green tick ✓ next to the member's name.",
        "The status changes to **Checked In** and the member gets a notification.",
      ],
      guide: [
        ...OPEN_A_CLASS,
        {
          target: "bookings-check-in",
          title: "Check the member in",
          body: "Click the green tick next to the member who came. If the tick is grey, the class has not started yet.",
          action: "click",
          commits: true,
          missing: "Nobody in this class is waiting to be checked in.",
        },
      ],
      followUps: ["check-in-many", "check-in-grey", "undo", "mark-absent"],
    },
    {
      id: "check-in-many",
      question: "Check in several members at once",
      answer: ["You can tick several members and check them all in with one click."],
      steps: [
        "Open the class.",
        "Tick the box in front of each member who came. The box in the header row ticks everyone.",
        "Click **Check In Selected** in the green bar that appears.",
      ],
      guide: [
        ...OPEN_A_CLASS,
        {
          target: "bookings-select-all",
          title: "Tick the members",
          body: "Tick the box in front of each member who came, or tick this box at the top to select everyone at once. The boxes stay grey until the class starts.",
          action: "click",
          missing: "Nobody in this class is waiting to be checked in.",
        },
        {
          target: "bookings-bulk-bar",
          title: "Check them in",
          body: "Click **Check In Selected**. Everyone you ticked is checked in at once.",
          action: "click",
          commits: true,
          missing: "Tick at least one member first. The tick boxes stay grey until the class starts.",
        },
      ],
      followUps: ["check-in-grey", "undo"],
    },
    {
      id: "check-in-grey",
      question: "Why can't I click the check-in button?",
      answer: [
        "The green tick stays grey until the class starts. Point at it with the mouse to see when it opens, for example *Check-in opens at 18:00*.",
        "This is on purpose: a member can only be marked present once the class is actually happening. After the class ends you can still check members in.",
        "The tick also does not appear for a booking that is already **Checked In**, **Absent** or **Cancelled**.",
      ],
      followUps: ["check-in", "undo"],
    },
    {
      id: "mark-absent",
      question: "Mark a member as absent",
      answer: ["Use this when a member booked the class but did not come."],
      steps: [
        "Open the class.",
        "Click the red ✕ next to the member's name.",
        "The status changes to **Absent** and the member gets a notification.",
      ],
      guide: [
        ...OPEN_A_CLASS,
        {
          target: "bookings-mark-absent",
          title: "Mark as absent",
          body: "Click the red ✕ next to the member who did not come.",
          action: "click",
          commits: true,
          missing: "Nobody in this class can be marked absent right now.",
        },
      ],
      followUps: ["undo", "check-in"],
    },
    {
      id: "undo",
      question: "Undo a check-in or an absence",
      answer: ["Made a mistake? You can put the booking back the way it was."],
      steps: [
        "Open the class.",
        "Find the member whose status shows **Checked In** or **Absent**.",
        "Click the round arrow ↺ next to their name.",
        "The status goes back to **Not Yet Check In** and the member gets a notification.",
      ],
      guide: [
        ...OPEN_A_CLASS,
        {
          target: "bookings-undo",
          title: "Undo",
          body: "Click the round arrow to put the booking back to **Not Yet Check In**.",
          action: "click",
          commits: true,
          missing: "Nobody in this class has been checked in or marked absent yet, so there is nothing to undo.",
        },
      ],
      followUps: ["check-in", "mark-absent"],
    },
    {
      id: "cancel-booking",
      question: "Cancel a member's booking",
      answer: [
        "Cancelling frees the member's spot in the class and tells the member. You pick a **reason**, and the member reads it — never your name: the message says *the academy*.",
        "Each reason belongs to one of two kinds. **Member asked** (*Can't attend*, *Sick or injured*, *Booked the wrong class*): the member gets a quiet notification, *As you asked, the academy cancelled your booking …*. **Academy decision** (*Coach unavailable*, *Class full*, …): the member gets a pop-up with the reason. None of your list fits? Pick **Other**, type the reason and choose the kind.",
        "You can add an **extra note**; the member reads it after the reason. The other admins and the moderators who handle Bookings get a notification saying who cancelled and why — you don't.",
        "If the member books the class again later, the same line comes back as booked: each member has one line per class and date. The clock icon shows every step (booked, cancelled with its reason, booked again).",
      ],
      steps: [
        "Open the class.",
        "Click the faded ⊘ icon next to the member's name.",
        "Pick a reason (or **Other**, then type it and choose who decided).",
        "Add an extra note if you like.",
        "Click **Cancel booking**.",
      ],
      guide: [
        ...OPEN_A_CLASS,
        {
          target: "bookings-cancel",
          title: "Cancel the booking",
          body: "Click the faded ⊘ icon next to the member's name.",
          action: "click",
          missing: "There is no booking in this class that can be cancelled.",
        },
        {
          target: "bookings-cancel-reason",
          title: "Pick a reason",
          body: "Pick the reason the member will read. **Member asked** is a quiet notification; **Academy decision** pops up for the member. **Other** lets you type one.",
        },
        {
          target: "bookings-cancel-note",
          title: "Add a note (optional)",
          body: "Anything the member should know. They read it after the reason.",
        },
        {
          target: "bookings-cancel-confirm",
          title: "Confirm",
          body: "Click **Cancel booking** — it works once a reason is picked. Changed your mind? Click **Go back** instead.",
          action: "click",
          commits: true,
        },
      ],
      followUps: ["late-cancel", "cancel-reasons", "cancel-limit"],
    },
    {
      id: "cancel-reasons",
      question: "Change the list of cancel reasons",
      answer: [
        "Admins can change the reasons the Cancel window offers: add one, rename one, move it up or down, or hide one you no longer use. Each reason needs its kind — **Member asked** or **Academy decision** — because the kind decides what the member gets and whether the cancel can be late.",
        "A reason is never deleted, only hidden. A booking cancelled with it keeps its reason as it was, even after a rename.",
        "Moderators use the list but cannot change it. Every save is recorded in the Activity Log under **Staff**.",
      ],
      steps: [
        "Open a class and click the faded ⊘ icon next to a member, as if to cancel.",
        "Click **Edit reasons** above the reasons.",
        "Change the list, then click **Save**. Click **Go back** to leave the booking as it was.",
      ],
      guide: [
        ...OPEN_A_CLASS,
        {
          target: "bookings-cancel",
          title: "Open the Cancel window",
          body: "Click the faded ⊘ icon next to a member. Nothing is cancelled until you confirm.",
          action: "click",
          missing: "There is no booking in this class that can be cancelled.",
        },
        {
          target: "bookings-cancel-edit-reasons",
          title: "Edit reasons",
          body: "Click **Edit reasons** to add, rename, move or hide reasons. Only admins see it.",
          missing: "Only admins can change the reasons.",
        },
      ],
      followUps: ["cancel-booking", "late-cancel"],
    },
    {
      id: "late-cancel",
      question: "What does \"Late Cancel\" mean?",
      answer: [
        "A booking you cancel because the **member asked** less than 4 hours before the class starts (or after it has started) gets a **Late Cancel** label in the Status column. That is the same 4-hour line members have: they can no longer cancel by then, but you still can.",
        "An **Academy decision** is never late — the member didn't choose it. The Cancel window warns you before a late cancel.",
        "It is only a label, so you can see who cancels at the last minute. The member's message never says *late*; the staff notification is titled **Late Cancellation**.",
        "The label shows only while the booking is cancelled. If the member books the class again, the label goes from the Status column; the late cancel stays in the booking's history (the clock icon).",
      ],
      followUps: ["cancel-booking", "notes-history"],
    },
    {
      id: "cancel-limit",
      question: "Why can't a member book a class they cancelled?",
      answer: [
        "A member (or the guardian, for a child) can cancel the same class on the same date at most **5 times**. After the 5th cancel the app no longer lets them book that class themselves, and asks them to message the academy on WhatsApp.",
        "You can still book them: open the class and use **+ New Booking**. Cancels you make here do not count towards the 5.",
        "Other classes and other dates are not affected.",
      ],
      followUps: ["new-booking", "notes-history"],
    },
    {
      id: "edit-class",
      question: "Add, change or cancel a class",
      answer: [
        "You can change the timetable right here, without going to **Schedule**. It is the same form as on the Schedule page.",
        "Each change asks where it applies: **This date only** changes just that day; **Every week** changes the regular weekly schedule.",
        "Cancelling a class for a date also cancels the bookings on that date, and the members get a notification.",
      ],
      steps: [
        "Pick the day in the week strip.",
        "To add a class, click **+** next to **Schedule**. To change one, open the class and click the pencil. To take it off, click the red calendar (**Cancel or delete class**).",
        "Choose **This date only** or **Every week**.",
        "Fill in the form and click **Create** or **Update**. To take a class off, click **Cancel this date** (window **CANCEL THIS DATE**, always with a reason) or **Delete every week** (window **DELETE SCHEDULE**, with a reason when bookings are cancelled). A class already cancelled for that date offers **Restore this date** instead (window **RESTORE THIS DATE**); the bookings that were cancelled stay cancelled.",
      ],
      guide: [
        {
          target: "bookings-view-by-class",
          title: "Open the By Class view",
          body: "Click **By Class**.",
          action: "click",
        },
        {
          target: "bookings-week-strip",
          title: "Pick a day",
          body: "Click the day you want to change.",
          action: "click",
          clickTarget: "bookings-day",
        },
        {
          target: "bookings-add-class",
          title: "Add a class",
          body: "Click **+** to add a class on this day. A class added for this date only can be booked like any other class.",
          missing: "This day has already passed, or you cannot change the schedule. Pick today or a later day.",
        },
        {
          target: "bookings-class-list",
          title: "Or pick a class to change",
          body: "Click the class you want to change.",
          action: "click",
          clickTarget: "bookings-class-card",
          missing: "There are no classes on this day. Use **+** to add one.",
        },
        {
          target: "bookings-edit-class",
          title: "Edit the class",
          body: "Click the pencil to change the coach, time, room or format.",
          missing: "This class has already started, so it can no longer be changed.",
        },
        {
          target: "bookings-remove-class",
          title: "Cancel or delete the class",
          body: "Click the red calendar (**Cancel or delete class**) to cancel this class for this date, or to delete it from every week.",
          missing: "This class has already started, so it can no longer be cancelled or deleted.",
        },
      ],
    },
    {
      id: "new-booking",
      question: "Book a member into a class",
      answer: [
        "You can book one or more members into a class yourself, for one week or several weeks in a row. Child members (children without their own login) can be booked here too.",
        "**+ New Booking** opens the **BOOK MEMBERS** window with this class and date already picked: classes on the left, members on the right.",
      ],
      steps: [
        "Open the class.",
        "Click **+ New Booking**.",
        "Search the member by name, email, phone or guardian, and tick them.",
        "To book the same class every week, turn on **Repeat weekly**.",
        "Click **Confirm**. The window stays open: the members you booked show **Booked ✓**, so you can book the next one.",
      ],
      guide: [
        ...OPEN_A_CLASS,
        {
          target: "bookings-new-booking",
          title: "New Booking",
          body: "Click **+ New Booking**.",
          action: "click",
          missing: "This class has already happened, so it cannot be booked. Click **Back** and pick a class today or later.",
        },
        {
          target: "book-search",
          title: "Find the member",
          body: "Type part of the member's name, email or phone number.",
        },
        {
          target: "book-member-list",
          title: "Tick the member",
          body: "Tick everyone you want to book. Members who cannot join this class are not listed until you type their name: then they show greyed, with the reason.",
          missing: "No member can be booked into this class. Everyone is already booked, or nobody has a membership that covers it.",
        },
        {
          target: "book-repeat",
          title: "Repeat weekly (optional)",
          body: "Turn this on to book the same class every week, for 2 to 12 weeks.",
          missing: "This class runs on one date only, so it cannot be booked weekly. Go on to the next step.",
        },
        {
          target: "book-confirm",
          title: "Confirm",
          body: "Click **Confirm** (**Book anyway** when the class would go over capacity). The window stays open for the next booking; close it and the booking is in the list.",
          action: "click",
          commits: true,
        },
      ],
      followUps: ["member-not-listed", "class-full", "no-new-booking"],
    },
    {
      id: "member-not-listed",
      question: "Why can't I find a member when booking?",
      answer: [
        "At first the list only shows members who can join this class. Type the member's name and they appear greyed, with the reason on the right:",
        "- **No package**: they have no membership, or it has expired",
        "- **Not in package**: their package does not include this class, or the class is not for their age (under 16: kids classes; 16 and over: adult classes and Open Mat)",
        "- **Guardian not verified**: a child whose guardian link is not verified yet",
        "Someone already booked into this class shows **Booked ✓**.",
        "Give them a membership first (menu **Memberships**), or verify the guardian link on the child's **Family** tab, then book again.",
      ],
      followUps: ["new-booking"],
    },
    {
      id: "class-full",
      question: "What if the class is full?",
      answer: [
        "If you pick more members than the class has room for, a red line under the summary says *Over capacity*, and **Confirm** becomes **Book anyway**.",
        "As an admin you can still book them: click **Book anyway**.",
      ],
      followUps: ["new-booking"],
    },
    {
      id: "no-new-booking",
      question: "Why is there no New Booking button?",
      answer: [
        "**+ New Booking** only appears for a class that has not happened yet.",
        "Past classes are kept as history, so nobody can be booked into them.",
      ],
      followUps: ["new-booking"],
    },
    {
      id: "find-member",
      question: "Find all bookings of one member",
      answer: [
        "The **Full List** shows every booking in a period, and you can search it by name.",
        "Besides Coach, Class, Belt and Status it filters by **Day** (the weekday) and **Start time** (the class's starting hour). A bar on a dashboard card, such as *Bookings by day of the week*, opens the Full List with these already set.",
      ],
      steps: [
        "Click **Full List** at the top right.",
        "Choose the period you want to look at.",
        "Type the member's name in **Search members…**.",
      ],
      guide: [
        {
          target: "bookings-view-full-list",
          title: "Open the Full List",
          body: "Click **Full List** to see every booking as one long table.",
          action: "click",
        },
        {
          target: "bookings-date-filter",
          title: "Choose the period",
          body: "Pick a period such as this week or this month, or choose your own dates.",
        },
        {
          target: "bookings-search",
          title: "Search the member",
          body: "Type the member's name. Suggestions appear while you type.",
        },
      ],
      followUps: ["member-details", "export"],
    },
    {
      id: "member-details",
      question: "See a member's details",
      answer: ["Click any member's name to see their membership and recent classes."],
      steps: [
        "Open the class (or use the **Full List**).",
        "Click the member's name.",
        "A panel slides in from the side. Click **View Full Profile** to see everything.",
      ],
      guide: [
        ...OPEN_A_CLASS,
        {
          target: "bookings-member-name",
          title: "Click the name",
          body: "Click the member's name to open their details.",
          action: "click",
          missing: "Nobody has booked this class yet.",
        },
      ],
      followUps: ["find-member"],
    },
    {
      id: "coach-check-in",
      question: "Check whether the coach showed up",
      answer: [
        "Coaches check in by themselves from their own page with one tap. You can see the result for every class, and check a coach in for them.",
      ],
      steps: [
        "Open the class.",
        "Below the member list, click **Coach Check-in**.",
        "Each coach shows **On Time**, **Late**, **Missed** or **Not yet**. Click **View detail** to see who recorded it.",
        "If a coach could not check in, click **Check in** on their row. On Time or Late follows the time of your click. **Check out** works the same way.",
      ],
      guide: [
        ...OPEN_A_CLASS,
        {
          target: "bookings-coach-checkin",
          title: "Coach Check-in",
          body: "Click **Coach Check-in** to open it. The number shows how many coaches have checked in.",
          action: "click",
          missing: "This class has no coach check-in to show.",
        },
      ],
      followUps: ["session-photos", "coaches-tab"],
    },
    {
      id: "session-photos",
      question: "See or add the photos of a class",
      answer: [
        "Coaches add photos of each class from their own page — the photos they used to post to the WhatsApp group. You can see them here, add more, and put the good ones in the public Gallery.",
      ],
      steps: [
        "Open the class.",
        "Below **Coach Check-in**, click **Session Photos**. The number shows how many photos the class has.",
        "Click **Add photos** to upload several at once.",
        "To put photos on the website, click **Select**, tick the photos, then **Add to Gallery** and **Add**. Nothing needs to be downloaded.",
      ],
      guide: [
        ...OPEN_A_CLASS,
        {
          target: "bookings-session-photos",
          title: "Session Photos",
          body: "Click **Session Photos** to open the photos of this class.",
          action: "click",
          missing: "This class has no photo section to show.",
        },
      ],
      followUps: ["coach-check-in"],
    },
    {
      id: "coaches-tab",
      question: "See each coach's numbers",
      answer: ["The **Coaches** tab sums up every coach over the selected period."],
      steps: [
        "Click **Coaches** at the top right.",
        "Each row shows the classes the coach led, the bookings, check-ins, no-shows and how full their classes were.",
      ],
      guide: [
        {
          target: "bookings-view-coaches",
          title: "Open the Coaches tab",
          body: "Click **Coaches**.",
          action: "click",
        },
        {
          target: "bookings-coach-table",
          title: "Coach numbers",
          body: "One row per coach. Click a coach's name to see their schedule.",
          missing: "There is no coach data for this period yet.",
        },
      ],
      followUps: ["coach-check-in"],
    },
    {
      id: "send-reminder",
      question: "Send a reminder to everyone in a class",
      answer: ["Everyone booked into the class gets a **Class Reminder** notification."],
      steps: [
        "Open a class that has not started yet.",
        "Click the bell 🔔 next to **+ New Booking**.",
      ],
      guide: [
        ...OPEN_A_CLASS,
        {
          target: "bookings-send-reminder",
          title: "Send the reminder",
          body: "Click the bell. Every member booked into this class gets a reminder.",
          action: "click",
          commits: true,
          missing: "The bell only appears for an upcoming class that has at least one booking.",
        },
      ],
      followUps: ["new-booking"],
    },
    {
      id: "notes-history",
      question: "Add a note or see a booking's history",
      answer: [
        "Next to every member are two small icons:",
        "- the **clock** shows everything that happened to the booking: when it was made, cancelled, booked again or checked in, and by whom",
        "- the **note** writes a short note for staff about this booking. A note that has text turns yellow.",
      ],
      guide: [
        ...OPEN_A_CLASS,
        {
          target: "bookings-history",
          title: "Booking history",
          body: "Click the clock to show the history of this booking under the row.",
          missing: "Nobody has booked this class yet.",
        },
        {
          target: "bookings-note",
          title: "Staff note",
          body: "Click the note icon to write a note about this booking.",
          missing: "Nobody has booked this class yet.",
        },
      ],
      followUps: ["source"],
    },
    {
      id: "source",
      question: "What do \"Manual\" and \"By User\" mean?",
      answer: [
        "The **Source** column shows who made the booking:",
        "- **By User**: the member booked it themselves",
        "- **Manual**: staff booked it for them. The staff member's name is shown underneath.",
        "If a booking was cancelled and booked again, Source and the name show who made the latest booking, and the line moves up as a new booking.",
        "For a manual booking, the paper plane icon sends the member their booking confirmation again.",
      ],
      followUps: ["new-booking"],
    },
    {
      id: "stats",
      question: "What do the numbers at the top mean?",
      answer: [
        "They count the bookings in the dates you are looking at:",
        "- **TOTAL**: all bookings, not counting cancelled ones",
        "- **CHECKED IN**: members who were marked present",
        "- **PENDING**: bookings not checked in yet",
        "- **TODAY**: how many classes there are today",
        "- **AVG FILL**: how full the classes are on average",
      ],
      guide: [
        {
          target: "bookings-stats",
          title: "The numbers",
          body: "These numbers follow the dates and filters you choose below.",
        },
      ],
      followUps: ["class-missing"],
    },
    {
      id: "class-missing",
      question: "A class is missing from the list",
      answer: [
        "Check these three things:",
        "- A filter may be on. A filter that is on has a green border. Set it back to **All**.",
        "- You may be looking at another day. Check the highlighted day in the week strip.",
        "- The class may be cancelled for that day in **Schedule**.",
      ],
      guide: [
        {
          target: "bookings-view-by-class",
          title: "Open the By Class view",
          body: "Click **By Class**.",
          action: "click",
        },
        {
          target: "bookings-filters",
          title: "Check the filters",
          body: "A filter with a green border is on and hides some classes. Set it back to **All**.",
        },
        {
          target: "bookings-week-strip",
          title: "Check the day",
          body: "The green box is the day you are looking at. Click another day if needed.",
        },
      ],
      followUps: ["see-bookings"],
    },
    {
      id: "empty-page",
      question: "The page shows no classes or bookings",
      answer: [
        "That usually means there is nothing to show for the day or the filters you picked:",
        "- **No classes that day**: the Schedule list says *No classes for selected filters.* Pick another day in the week strip.",
        "- **Nobody booked yet**: the class opens with *0 booked*. Use **+ New Booking** to book a member yourself.",
        "- **A filter is on**: a filter with a green border hides classes. Set it back to **All**.",
        "- **Still loading**: wait a moment, or click the refresh icon at the top right.",
        "**Show me** still works on an empty page: when a button is not on the screen, I show a photo of what it looks like instead.",
      ],
      guide: [
        {
          target: "bookings-view-by-class",
          title: "Open the By Class view",
          body: "Click **By Class**.",
          action: "click",
        },
        {
          target: "bookings-filters",
          title: "Check the filters",
          body: "A filter with a green border is on and hides classes. Set it back to **All**.",
        },
        {
          target: "bookings-week-strip",
          title: "Pick another day",
          body: "The number under each date is how many classes that day has. Pick a day that has classes.",
        },
        {
          target: "bookings-refresh",
          title: "Refresh",
          body: "Still empty? Click refresh to load the latest bookings.",
        },
      ],
      followUps: ["class-missing", "new-booking", "see-bookings"],
    },
    {
      id: "export",
      question: "Download the booking list",
      answer: [
        "You can download what you see as an Excel file or a PDF. **By Class** saves the classes of the day you picked; **Full List** saves every booking in the date range. Filters you set are applied and written at the top of the file.",
      ],
      steps: [
        "Choose the view and filters you want first.",
        "Click the download icon at the top right.",
        "Choose **Download as Excel** or **Download as PDF**.",
      ],
      guide: [
        {
          target: "bookings-export",
          title: "Download",
          body: "Click the download icon, then choose Excel or PDF.",
          action: "click",
        },
      ],
      followUps: ["find-member"],
    },
    {
      id: "belt-not-set",
      question: "Why does a member show \"Belt not set\", or why is a check-in refused?",
      answer: [
        "**Belt not set** next to a name means the member has not told the academy their belt and experience yet. Ask them, or open **Members**, click the member and use **Fill in details**. New members may attend a few classes first; after that their own bookings are refused until the belt is added (bookings you make for them still go through).",
        "A check-in is refused when the member has no signed waiver, emergency contact or medical info yet. The message says which one. Open the member in **Members** and use **Sign waiver** or **Fill in details**, then check them in again.",
      ],
      followUps: ["check-in"],
    },
  ],
};

export default BOOKINGS_HELP;
