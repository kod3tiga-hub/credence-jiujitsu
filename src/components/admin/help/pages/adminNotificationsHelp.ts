import { PAGE_TOUR_ID, type PageHelp } from "../adminHelpTypes";

const ADMIN_NOTIFICATIONS_HELP: PageHelp = {
  path: "/admin/notifications",
  slug: "admin-notifications",
  title: "Notifications",
  section: "DAILY",
  order: 6,
  summary: "Your own inbox of academy alerts: new members, bookings, cancellations, payments and orders.",
  intro:
    "Hi! This is the **Notifications** page. It is your inbox: the system tells you here when a member signs up, books, cancels, uploads a payment or orders merch. What would you like to do?",
  menu: [
    PAGE_TOUR_ID,
    "open-notification",
    "mark-read",
    "mark-all-read",
    "filter",
    "push",
    "empty-page",
    "send-to-members",
  ],
  sourceFiles: [
    "src/pages/admin/AdminNotificationsPage.tsx",
    "src/components/admin/AdminPushButton.tsx",
  ],
  topics: [
    {
      id: PAGE_TOUR_ID,
      question: "What is this page? (quick tour)",
      answer: [
        "**Notifications** is your own inbox of alerts from the system. Each card tells you about one thing that happened, and clicking it takes you to the page where you can deal with it.",
        "Notifications are kept for 14 days, then removed automatically. The tour points out each part of the page.",
      ],
      guide: [
        {
          target: "admin-notifications-refresh",
          title: "Refresh",
          body: "Loads the newest notifications. The list also checks by itself every minute.",
        },
        {
          target: "admin-notifications-push",
          title: "Push on this device",
          body: "**Enable Push** sends your notifications to this browser even when the admin panel is closed. It reads **Push On** when it is on.",
          missing: "Push notifications are not set up for this website, so the button is hidden. Everything still arrives on this page.",
        },
        {
          target: "admin-notifications-mark-all",
          title: "Mark all read",
          body: "Marks every unread notification as read in one click.",
          missing: "Everything is already read, so the **Mark all read** button is hidden.",
        },
        {
          target: "admin-notifications-filters",
          title: "Filters",
          body: "Show only unread or read notifications, or only one type: Booking, Check-in, Schedule, Cancellation, Member, Coach, Payment, Order, Partnership or Other. A filter that is on has a green border.",
        },
        {
          target: "admin-notifications-list",
          title: "The notifications",
          body: "Newest first. An unread card is tinted green and says **Unread**. Click a card to open the page it is about.",
          missing: "There are no notifications to show with the filters you picked.",
        },
      ],
      followUps: ["open-notification", "mark-read", "filter"],
    },
    {
      id: "open-notification",
      question: "Open the page a notification is about",
      answer: [
        "Click anywhere on a notification card. It is marked as read and you go straight to the page it is about, for example **Payments** for a new payment proof.",
      ],
      steps: [
        "Find the notification in the list.",
        "Click the card.",
        "The notification turns to **Read** and the related page opens.",
      ],
      guide: [
        {
          target: "admin-notifications-list",
          title: "Click a notification",
          body: "Click a card. It is marked as read and the page it is about opens.",
          action: "click",
          clickTarget: "admin-notifications-card",
          commits: true,
          missing: "There are no notifications to show. Check the filters, or wait for a new alert.",
        },
      ],
      followUps: ["where-leads", "mark-read"],
    },
    {
      id: "where-leads",
      question: "Where does a notification take me?",
      answer: [
        "Most notifications carry their own link. When one does not, the page is picked from its words:",
        "- payment or payment proof → **Payments**",
        "- order or merch → **Merch Orders**",
        "- booking, cancellation, class or schedule → **Bookings**",
        "- new member or signed up → **Members**",
        "- anything else stays on this **Notifications** page",
      ],
      followUps: ["open-notification", "which-alerts"],
    },
    {
      id: "mark-read",
      question: "Mark one notification as read or unread",
      answer: [
        "Each card has a small button on the right. On a computer it appears when you point at the card.",
        "- On an unread card it is a double tick: **Mark as read**.",
        "- On a read card it is an envelope: **Mark as unread**, so you remember to come back to it.",
        "This only changes the label. You stay on this page.",
      ],
      guide: [
        {
          target: "admin-notifications-toggle-read",
          title: "Read / unread",
          body: "Click the small icon on the right of the card to switch it between **Read** and **Unread**.",
          action: "click",
          commits: true,
          missing: "There are no notifications in the list right now.",
        },
      ],
      followUps: ["mark-all-read", "open-notification"],
    },
    {
      id: "mark-all-read",
      question: "Mark all notifications as read",
      answer: [
        "**Mark all read** at the top right marks every unread notification as read at once. It only appears while you have unread notifications; the line under the title shows how many, for example *3 unread alerts*.",
      ],
      guide: [
        {
          target: "admin-notifications-mark-all",
          title: "Mark all read",
          body: "Click **Mark all read**. Every card turns to **Read**.",
          action: "click",
          commits: true,
          missing: "You have no unread notifications, so the button is hidden.",
        },
      ],
      followUps: ["mark-read", "delete"],
    },
    {
      id: "filter",
      question: "Show only unread notifications, or one type",
      answer: [
        "Use the two dropdowns above the list. They can be combined, for example unread **Payment** notifications only.",
        "- The first one: **All Statuses**, **Unread** or **Read**.",
        "- The second one: **All Types**, **Booking**, **Check-in**, **Schedule**, **Cancellation**, **Member**, **Coach**, **Payment**, **Order**, **Partnership** or **Other**.",
        "A dropdown that is not on *All* has a green border. Set it back to *All* to see everything again.",
      ],
      guide: [
        {
          target: "admin-notifications-status-filter",
          title: "Read or unread",
          body: "Click to choose **Unread**, **Read** or **All Statuses**.",
          action: "click",
        },
        {
          target: "admin-notifications-type-filter",
          title: "Type",
          body: "Click to show only one type of notification, or **All Types**.",
          action: "click",
        },
      ],
      followUps: ["types", "empty-page"],
    },
    {
      id: "types",
      question: "What do the coloured labels mean?",
      answer: [
        "The label is chosen from what kind of alert it is, not just the words in its title:",
        "- **Booking** (white): a new booking or a booking-related change",
        "- **Check-in** (green, a tick): bookings from yesterday are still not checked in or marked absent (*Check-ins Waiting*)",
        "- **Schedule** (light blue): a schedule slot was deleted, changed or restored",
        "- **Cancellation** (red): a booking was cancelled",
        "- **Member** (green): a new member signed up, a guardian waits to be verified, or a member's competition claim waits for review",
        "- **Coach** (teal): a new coach account was added (coach accounts are not counted as members)",
        "- **Payment** (amber): a payment proof, or a membership being activated or about to expire",
        "- **Order** (purple): a member ordered merch, or a product is running low",
        "- **Partnership** (pink): someone sent the partnership form on Work With Us (*Partnership to Review*)",
        "- **Other** (grey): anything that fits none of the above",
      ],
      followUps: ["filter", "which-alerts"],
    },
    {
      id: "which-alerts",
      question: "What sends me a notification?",
      answer: [
        "The system sends one by itself when:",
        "- a member signs up (*New Member*)",
        "- a member books a class (*New Booking*)",
        "- an admin books a member into a class (*Booked by Admin*, naming the admin and the member)",
        "- a booking is cancelled (*Booking Cancelled*, or *Late Cancellation* when it is less than 4 hours before the class)",
        "- a member uploads a payment proof (*New Payment Submission*)",
        "- a membership becomes active (*Membership Activated*)",
        "- a member orders merch (*New Order*)",
        "- a schedule slot with upcoming bookings is deleted (*Schedule Deleted*)",
        "The exact same alert is not repeated within 5 minutes (except bookings: every booking sends its own alert). These alerts go to admin accounts; a sub-admin account does not receive them.",
      ],
      followUps: ["types", "empty-page"],
    },
    {
      id: "push",
      question: "Get notifications on this device (push)",
      answer: [
        "Push sends each new notification to this browser or phone, even when the admin panel is closed. It is set per device: turn it on on every computer or phone where you want it.",
      ],
      steps: [
        "Click **Enable Push** at the top right.",
        "When the browser asks, click **Allow**.",
        "The button changes to **Push On**. Click it again to turn push off on this device.",
      ],
      guide: [
        {
          target: "admin-notifications-push",
          title: "Enable Push",
          body: "Click **Enable Push**, then allow notifications when the browser asks. Point at the button to see its current state.",
          action: "click",
          commits: true,
          missing: "Push notifications are not set up for this website, so the button is hidden.",
        },
      ],
      followUps: ["push-greyed", "refresh"],
    },
    {
      id: "push-greyed",
      question: "Why can't I click Enable Push?",
      answer: [
        "Point at the button to read the reason. It is grey when:",
        "- *Notifications are blocked for this site*: allow notifications for this site in your browser settings, then come back.",
        "- *On iPhone, add Credence to your Home Screen first*: tap Share → Add to Home Screen, open the site from that icon, then turn push on.",
        "- *This browser can't receive push notifications*: use another browser, such as Chrome.",
        "- *Push notifications can't start right now*: try again later.",
        "If there is no button at all, push is not set up for this website. Notifications still arrive on this page.",
      ],
      followUps: ["push"],
    },
    {
      id: "refresh",
      question: "Is the list up to date?",
      answer: [
        "The list checks for new notifications by itself every minute, and again when you come back to the browser tab.",
        "To check right now, click the round-arrow icon at the top right. It spins while it loads.",
        "The bell at the top of every admin page shows the same notifications.",
      ],
      guide: [
        {
          target: "admin-notifications-refresh",
          title: "Refresh",
          body: "Click to load the newest notifications now.",
          action: "click",
        },
      ],
      followUps: ["empty-page"],
    },
    {
      id: "delete",
      question: "How do I delete a notification?",
      answer: [
        "You can't, on purpose. Notifications are kept as a record and are only marked **Read** or **Unread**.",
        "Every notification is removed automatically 14 days after it was sent. To clear your view, use **Mark all read** or the **Unread** filter.",
      ],
      followUps: ["mark-all-read", "filter"],
    },
    {
      id: "empty-page",
      question: "The page says \"No notifications found\"",
      answer: [
        "That can have a few reasons:",
        "- **A filter is on**: a dropdown with a green border hides some notifications. Set both back to **All Statuses** and **All Types**.",
        "- **Older than 14 days**: notifications are removed automatically after 14 days.",
        "- **Nothing happened yet**: no member signed up, booked, cancelled, paid or ordered recently.",
        "- **Sub-admin account**: the automatic alerts go to admin accounts only, so a sub-admin's list can stay empty.",
        "Click the refresh icon to check for new ones.",
      ],
      guide: [
        {
          target: "admin-notifications-filters",
          title: "Check the filters",
          body: "A dropdown with a green border is on. Set it back to **All Statuses** / **All Types**.",
        },
        {
          target: "admin-notifications-empty",
          title: "Nothing to show",
          body: "With both filters on *All*, an empty list means you have had no notifications in the last 14 days.",
          missing: "The list is not empty right now, so there is nothing to fix.",
        },
        {
          target: "admin-notifications-refresh",
          title: "Refresh",
          body: "Click refresh to check for new notifications.",
        },
      ],
      followUps: ["delete", "which-alerts", "filter"],
    },
    {
      id: "send-to-members",
      question: "How do I send a notification to members?",
      answer: [
        "This page is only your own inbox. To send a message to members, open **Send Notification** in the sidebar under **SETUP**.",
      ],
      followUps: ["which-alerts"],
    },
  ],
};

export default ADMIN_NOTIFICATIONS_HELP;
