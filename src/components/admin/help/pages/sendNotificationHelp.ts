import { PAGE_TOUR_ID, type GuideStep, type PageHelp } from "../adminHelpTypes";

const OPEN_COMPOSE: GuideStep = {
  target: "notify-tab-compose",
  title: "Open Compose",
  body: "Click **Compose**. This is where you write a notification.",
  action: "click",
};

const WRITE_MESSAGE: GuideStep[] = [
  {
    target: "notify-title",
    title: "Write the title",
    body: "Type a short title, for example *Schedule Change This Week*. Up to 100 characters.",
    example: "Schedule Change This Week",
  },
  {
    target: "notify-message",
    title: "Write the message",
    body: "Type the message members will read. Up to 500 characters.",
    example: "The Thursday evening class starts at 19:30 this week.",
  },
];

const OPEN_TEMPLATES: GuideStep = {
  target: "notify-tab-templates",
  title: "Open Templates",
  body: "Click **Templates**.",
  action: "click",
};

const OPEN_AUTO: GuideStep = {
  target: "notify-tab-auto",
  title: "Open Auto Notifications",
  body: "Click **Auto Notifications**.",
  action: "click",
};

const OPEN_HISTORY: GuideStep = {
  target: "notify-tab-history",
  title: "Open History",
  body: "Click **History**.",
  action: "click",
};

const SEND_NOTIFICATION_HELP: PageHelp = {
  path: "/admin/members/notifications",
  slug: "notify",
  title: "Send Notification",
  section: "SETUP",
  order: 4,
  summary: "Send an in-app message to members, and manage the notifications the system sends by itself.",
  intro:
    "Hi! This is the **Send Notification** page. Here you write a message to one, several or all members, and change the notifications the system sends automatically. What would you like to do?",
  menu: [PAGE_TOUR_ID, "send-all", "send-selected", "use-template", "auto-switch", "auto-edit", "history", "empty-page"],
  sourceFiles: ["src/pages/admin/members/NotificationSender.tsx"],
  topics: [
    {
      id: PAGE_TOUR_ID,
      question: "What is this page? (quick tour)",
      answer: [
        "**Send Notification** sends a message that members see in their app (and as a push notification on their phone if they switched that on).",
        "It has four tabs: **Compose** to write and send, **Templates** for ready-made messages, **Auto Notifications** for the messages the system sends by itself, and **History** for what was sent.",
      ],
      guide: [
        {
          target: "notify-tabs",
          title: "Four tabs",
          body: "**Compose** writes a message, **Templates** holds ready-made texts, **Auto Notifications** controls the automatic messages, and **History** lists what was sent.",
        },
        {
          target: "notify-title",
          title: "Title",
          body: "The bold first line members see.",
        },
        {
          target: "notify-message",
          title: "Message",
          body: "The text of the notification.",
        },
        {
          target: "notify-recipients",
          title: "Who gets it",
          body: "**All Members** sends to every member. **Select Members** lets you tick the people yourself. Staff and coach accounts are never on the list.",
        },
        {
          target: "notify-send",
          title: "Send",
          body: "Sends the notification. The button shows how many members will get it.",
        },
        {
          target: "notify-tab-auto",
          title: "Auto Notifications",
          body: "The messages the system sends by itself, such as *Booking Confirmed* or *Class Reminder*. You can switch them off or change their words here.",
        },
        {
          target: "notify-tab-history",
          title: "History",
          body: "Every notification sent in the last 14 days, with who sent it.",
        },
      ],
      followUps: ["send-all", "auto-edit", "history"],
    },
    {
      id: "send-all",
      question: "Send a notification to all members",
      answer: ["One message goes to every member at once."],
      steps: [
        "Open the **Compose** tab.",
        "Type a **Title** and a **Message**.",
        "Make sure **All Members** is selected under **Recipients**.",
        "Check the **Preview** box.",
        "Click **Send to N Members**.",
        "*Notification Sent Successfully!* appears and the form clears after a few seconds.",
      ],
      guide: [
        OPEN_COMPOSE,
        ...WRITE_MESSAGE,
        {
          target: "notify-all-members",
          title: "Choose All Members",
          body: "Click **All Members**. The number in brackets is how many members will get it.",
          action: "click",
        },
        {
          target: "notify-preview",
          title: "Check the preview",
          body: "This is how the notification will look in the member's app.",
          missing: "The preview appears as soon as you type a title or a message.",
        },
        {
          target: "notify-send",
          title: "Send",
          body: "Click **Send to N Members**. It cannot be taken back after this.",
          action: "click",
          commits: true,
        },
      ],
      followUps: ["send-selected", "what-member-sees", "undo-send"],
    },
    {
      id: "send-selected",
      question: "Send to only some members",
      answer: ["Pick the members yourself, one by one or with a search."],
      steps: [
        "Open the **Compose** tab and type a **Title** and a **Message**.",
        "Click **Select Members**. A member list opens below the form.",
        "Search by name or email and tick each member. **Select all** ticks everyone in the list.",
        "Click **Send to N Members**.",
      ],
      guide: [
        OPEN_COMPOSE,
        ...WRITE_MESSAGE,
        {
          target: "notify-select-members",
          title: "Choose Select Members",
          body: "Click **Select Members**. The member list opens.",
          action: "click",
        },
        {
          target: "notify-member-search",
          title: "Search",
          body: "Type part of a name or email to find a member quickly.",
        },
        {
          target: "notify-member-list",
          title: "Tick the members",
          body: "Click a member to tick them. Click again to untick. The count at the top shows how many you picked.",
          action: "click",
          clickTarget: "notify-member",
          missing: "No member matches your search. Clear the search box and try again.",
        },
        {
          target: "notify-send",
          title: "Send",
          body: "Click **Send to N Members**. Only the members you ticked get it.",
          action: "click",
          commits: true,
        },
      ],
      followUps: ["who-receives", "send-disabled"],
    },
    {
      id: "who-receives",
      question: "Who can receive these notifications?",
      answer: [
        "Only members. Admins, sub-admins and coach accounts are never on the list and never counted in **All Members**.",
        "Children do not have their own login, so they are not listed. Send the message to the parent's account instead.",
      ],
      guide: [
        OPEN_COMPOSE,
        {
          target: "notify-recipients",
          title: "The member count",
          body: "**All Members (N)** counts members only, without staff and coaches.",
        },
      ],
      followUps: ["send-selected", "what-member-sees"],
    },
    {
      id: "send-disabled",
      question: "Why can't I click Send?",
      answer: [
        "The send button stays grey until everything it needs is filled in:",
        "- the **Title** is empty",
        "- the **Message** is empty",
        "- **Select Members** is chosen but nobody is ticked (the button reads *Send to 0 Members*)",
        "While the message is going out the button reads **Sending...** and cannot be clicked again.",
      ],
      guide: [
        OPEN_COMPOSE,
        ...WRITE_MESSAGE,
        {
          target: "notify-recipients",
          title: "Check the recipients",
          body: "With **Select Members**, tick at least one member, or switch back to **All Members**.",
        },
      ],
      followUps: ["send-selected", "send-all"],
    },
    {
      id: "what-member-sees",
      question: "What does the member see?",
      answer: [
        "The notification appears in the member's app, under the bell and on their **Notifications** page. If they switched on push notifications, their phone shows it too.",
        "A message you send from this page always arrives. Members can switch off some kinds of automatic notifications, but not messages sent by staff.",
      ],
      guide: [
        OPEN_COMPOSE,
        ...WRITE_MESSAGE,
        {
          target: "notify-preview",
          title: "Preview",
          body: "This box shows the notification the way the member sees it.",
          missing: "The preview appears as soon as you type a title or a message.",
        },
      ],
      followUps: ["members-switch-off", "undo-send"],
    },
    {
      id: "undo-send",
      question: "Can I cancel or delete a notification I sent?",
      answer: [
        "No. Once sent, a notification cannot be taken back, and there is no delete button.",
        "Notifications are kept for 14 days and then removed automatically. If you made a mistake, send a short correction.",
      ],
      followUps: ["send-all", "history"],
    },
    {
      id: "use-template",
      question: "Fill the message from a template",
      answer: ["A template fills the **Title** and **Message** for you. You can still change the text before sending."],
      steps: [
        "Open the **Templates** tab.",
        "Click a template (or **Use** on it). *Template \"…\" applied* appears.",
        "Go back to **Compose**, check the text and the recipients.",
        "Click **Send to N Members**.",
      ],
      guide: [
        OPEN_TEMPLATES,
        {
          target: "notify-template-card",
          title: "Pick a template",
          body: "Click a template. Its title and message are copied into the Compose form.",
          action: "click",
          missing: "There are no templates yet. Use **+ Add Template** to make one.",
        },
        OPEN_COMPOSE,
        {
          target: "notify-title",
          title: "Check the text",
          body: "The template's title and message are now in the form. Change them if you like.",
        },
        {
          target: "notify-send",
          title: "Send",
          body: "Choose the recipients, then click **Send to N Members**.",
          action: "click",
          commits: true,
        },
      ],
      followUps: ["add-template", "send-all"],
    },
    {
      id: "add-template",
      question: "Create a new template",
      answer: ["Save a message you send often, so you can reuse it with one click."],
      steps: [
        "Open the **Templates** tab and click **+ Add Template**.",
        "Fill in **Label** (the template's name), **Category**, **Title** and **Message**.",
        "Click **Create Template**.",
      ],
      guide: [
        OPEN_TEMPLATES,
        {
          target: "notify-add-template",
          title: "Add Template",
          body: "Click **+ Add Template**. The **NEW TEMPLATE** window opens.",
          action: "click",
        },
        {
          target: "notify-template-label",
          title: "Label",
          body: "A short name for the template, for example *Welcome New Member*. Only staff see it.",
        },
        {
          target: "notify-template-category",
          title: "Category",
          body: "Templates are grouped by category on the Templates tab.",
        },
        {
          target: "notify-template-title",
          title: "Title",
          body: "The notification title that will be filled in.",
        },
        {
          target: "notify-template-message",
          title: "Message",
          body: "The notification text that will be filled in.",
        },
        {
          target: "notify-template-save",
          title: "Save",
          body: "Click **Create Template**. Label, title and message are required.",
          action: "click",
          commits: true,
        },
      ],
      followUps: ["edit-template", "use-template"],
    },
    {
      id: "edit-template",
      question: "Change a template",
      answer: ["Point at a template to show its buttons, then click the pencil."],
      steps: [
        "Open the **Templates** tab.",
        "Move the mouse over the template. **Use**, a pencil and a bin appear.",
        "Click the pencil, change the text, and click **Save Changes**.",
      ],
      guide: [
        OPEN_TEMPLATES,
        {
          target: "notify-template-edit",
          title: "Edit",
          body: "Point at the template and click the pencil. The **EDIT TEMPLATE** window opens.",
          action: "click",
          missing: "There are no templates yet. Use **+ Add Template** to make one.",
        },
        {
          target: "notify-template-message",
          title: "Change the text",
          body: "Change the label, category, title or message.",
        },
        {
          target: "notify-template-save",
          title: "Save",
          body: "Click **Save Changes**.",
          action: "click",
          commits: true,
        },
      ],
      followUps: ["delete-template"],
    },
    {
      id: "delete-template",
      question: "Delete a template",
      answer: [
        "Deleting a template removes only the template. Notifications already sent with it are not affected.",
        "Only a full admin can delete a template. A sub-admin can create and change templates but not delete them.",
      ],
      steps: [
        "Open the **Templates** tab.",
        "Point at the template and click the red bin.",
        "In **DELETE TEMPLATE**, click **Delete**.",
      ],
      guide: [
        OPEN_TEMPLATES,
        {
          target: "notify-template-delete",
          title: "Delete",
          body: "Point at the template and click the red bin.",
          action: "click",
          missing: "There are no templates to delete.",
        },
        {
          target: "notify-template-delete-confirm",
          title: "Confirm",
          body: "Click **Delete**. This cannot be undone. Click **Cancel** to keep the template.",
          action: "click",
          commits: true,
        },
      ],
      followUps: ["add-template"],
    },
    {
      id: "auto-which",
      question: "Which notifications are sent automatically?",
      answer: [
        "The **Auto Notifications** tab lists them in six groups:",
        "- **Account**: the welcome message for a new member",
        "- **Bookings**: booking confirmed, booking cancelled, class removed from the schedule, checked in",
        "- **Progress**: new belt and new stripe, sent when a member is promoted (a child's goes to the guardian)",
        "- **Reminders & events**: class reminder, time to train, keep your streak, new special class",
        "- **Payments & membership**: payment recorded, approved or declined, membership activated, membership expiring soon",
        "- **Friends**: friend requests and a friend booking your class",
        "Each card says when it is sent. The messages about schedule changes (*Schedule Changed*, *Class Restored*, *Class Cancelled* after a schedule edit) are fixed and are not on this tab.",
      ],
      guide: [
        OPEN_AUTO,
        {
          target: "notify-auto-intro",
          title: "Automatic notifications",
          body: "These are sent by the system when something happens. Nobody needs to press Send.",
        },
        {
          target: "notify-auto-card",
          title: "One card per notification",
          body: "The name, a switch, when it is sent, and the current text.",
        },
      ],
      followUps: ["auto-switch", "auto-edit", "members-switch-off"],
    },
    {
      id: "auto-switch",
      question: "Turn an automatic notification on or off",
      answer: [
        "Switching a card off stops that notification for every member, straight away. Switch it on again to start sending it again.",
        "A card that is off looks faded.",
      ],
      steps: [
        "Open the **Auto Notifications** tab.",
        "Find the card and click its switch.",
        "A short message confirms it, for example *booking confirmed disabled*.",
      ],
      guide: [
        OPEN_AUTO,
        {
          target: "notify-auto-switch",
          title: "The switch",
          body: "Click the switch on the card. It saves immediately.",
          action: "click",
          commits: true,
          missing: "The automatic notifications have not loaded. Refresh the page.",
        },
      ],
      followUps: ["auto-edit", "members-switch-off"],
    },
    {
      id: "auto-edit",
      question: "Change the wording of an automatic notification",
      answer: [
        "You can rewrite the title and message of every automatic notification. The change applies to notifications sent from now on, in the app and as a push notification.",
        "Details that are different for each member, like the class or the date, are shown as green labels such as **[Class]**. Add one with its **+** button.",
      ],
      steps: [
        "Open the **Auto Notifications** tab and click **Edit** on the card.",
        "Click in the **Title** or **Message** where a detail should go, then click a button such as **+ Class**.",
        "Check the **Preview**: it shows the text with example details.",
        "Click **Save Changes**. *Auto notification updated* appears.",
      ],
      guide: [
        OPEN_AUTO,
        {
          target: "notify-auto-edit",
          title: "Edit",
          body: "Click **Edit** on the card. The **EDIT AUTO NOTIFICATION** window opens.",
          action: "click",
          missing: "The automatic notifications have not loaded. Refresh the page.",
        },
        {
          target: "notify-auto-fields",
          title: "Add a detail",
          body: "Click where the detail should go in the text, then click a button such as **+ Class**. **[Class]** is put at the cursor.",
          missing: "This notification has no details to fill in. It sends the same text to everyone.",
        },
        {
          target: "notify-auto-title",
          title: "Title",
          body: "The bold first line members see. Required.",
        },
        {
          target: "notify-auto-message",
          title: "Message",
          body: "The text members read. Required, up to 500 characters.",
        },
        {
          target: "notify-auto-preview",
          title: "Preview",
          body: "The text with example details. Each member sees their own class, date and name.",
        },
        {
          target: "notify-auto-save",
          title: "Save",
          body: "Click **Save Changes**.",
          action: "click",
          commits: true,
        },
      ],
      followUps: ["auto-fields", "auto-switch"],
    },
    {
      id: "auto-fields",
      question: "What are the green labels like [Class]?",
      answer: [
        "They are details the system fills in for each member, such as **Class**, **Date**, **Time** or **Plan**. One member reads *BJJ Fundamentals*, another reads their own class.",
        "Under each card, *Filled in automatically: Class, Date* lists the details that notification can use. *Same text for everyone* means it has none.",
        "If you type a label the notification does not know, a yellow warning says it *is not a detail this notification can fill in, so it will be sent exactly as written*. Use the **+** buttons to be safe.",
      ],
      guide: [
        OPEN_AUTO,
        {
          target: "notify-auto-text",
          title: "The current text",
          body: "The green labels in the text are filled in for each member when the notification is sent.",
          missing: "The automatic notifications have not loaded. Refresh the page.",
        },
      ],
      followUps: ["auto-edit"],
    },
    {
      id: "members-switch-off",
      question: "Can members turn notifications off?",
      answer: [
        "Yes, by kind. In their own **Notification Settings** a member can switch off, for example, class reminders, booking confirmations, schedule changes, special events, payments, friends, training reminders or streak reminders. Then they stop getting that kind.",
        "The welcome message and messages you send from **Compose** always arrive.",
        "The switch on **Auto Notifications** is different: it stops a notification for everyone.",
      ],
      followUps: ["auto-switch", "what-member-sees"],
    },
    {
      id: "history",
      question: "See notifications that were sent",
      answer: [
        "**History** lists the latest notifications, both the ones staff sent and the automatic ones.",
        "A message sent to many members at the same minute is shown once, with the number of recipients and their names.",
      ],
      steps: [
        "Open the **History** tab.",
        "Search by title, text or a member's name.",
        "On the right of each entry: the date and time, and *Sent by …* with the admin's name.",
      ],
      guide: [
        OPEN_HISTORY,
        {
          target: "notify-history-search",
          title: "Search",
          body: "Type part of a title, a message or a member's name.",
        },
        {
          target: "notify-history-list",
          title: "Sent notifications",
          body: "Newest first. Each entry shows the title, the message and how many members got it.",
          missing: "Nothing was sent in the last 14 days, so the list is empty.",
        },
        {
          target: "notify-history-sender",
          title: "Who sent it",
          body: "*Sent by* and the admin's name for a message sent by hand. **—** means no sender was recorded.",
          missing: "Nothing was sent in the last 14 days, so the list is empty.",
        },
        {
          target: "notify-history-refresh",
          title: "Refresh",
          body: "Loads the newest notifications.",
        },
      ],
      followUps: ["sent-by-dash", "history-missing"],
    },
    {
      id: "sent-by-dash",
      question: "Why does History show \"—\" instead of a name?",
      answer: [
        "**—** means no sender was recorded for that notification. That is the case for:",
        "- automatic notifications (booking confirmed, reminders, payments and so on)",
        "- messages sent by hand before the sender started being recorded (29 September 2026)",
        "It does not mean the message failed. Messages sent from **Compose** now always show *Sent by* and the admin's name.",
      ],
      followUps: ["history"],
    },
    {
      id: "history-missing",
      question: "Why are older notifications missing from History?",
      answer: [
        "Notifications are removed automatically after 14 days, so History never goes back further than that.",
        "History also loads only the latest 200 notifications. A message sent to 150 members already counts as 150, so on a busy day older entries drop off the list sooner.",
      ],
      guide: [
        OPEN_HISTORY,
        {
          target: "notify-history-refresh",
          title: "Refresh",
          body: "Click refresh to load the newest notifications.",
        },
      ],
      followUps: ["history", "undo-send"],
    },
    {
      id: "moderator",
      question: "What can a sub-admin do on this page?",
      answer: [
        "A sub-admin needs the **Send Notification** access. With it they can send messages, create and change templates, and switch or edit automatic notifications.",
        "They cannot delete a template. Only a full admin can.",
        "If the member list or History looks empty for a sub-admin, ask an admin to check their access in **Access Management**.",
      ],
      followUps: ["delete-template", "empty-page"],
    },
    {
      id: "empty-page",
      question: "The page shows no members or notifications",
      answer: [
        "That usually means there is nothing to show yet, or the list is still loading:",
        "- **All Members (0)**: the member list is still loading, or there are no member accounts. Wait a moment and reload the page.",
        "- *No members found* under **Select Members**: nobody matches your search. Clear the search box.",
        "- *No templates yet. Create your first one.*: click **+ Add Template**.",
        "- *No notifications sent yet* in **History**: nothing was sent in the last 14 days, or your search hides it.",
        "- Cards on **Auto Notifications** show **—** and a grey **Edit**: the settings did not load. Reload the page.",
      ],
      guide: [
        OPEN_COMPOSE,
        {
          target: "notify-all-members",
          title: "Member count",
          body: "If this says **All Members (0)**, the list has not loaded yet. Reload the page.",
        },
        OPEN_HISTORY,
        {
          target: "notify-history-search",
          title: "Clear the search",
          body: "Empty the search box so nothing is hidden.",
        },
        {
          target: "notify-history-refresh",
          title: "Refresh",
          body: "Click refresh to load the latest notifications.",
        },
      ],
      followUps: ["history-missing", "who-receives", "moderator"],
    },
  ],
};

export default SEND_NOTIFICATION_HELP;
