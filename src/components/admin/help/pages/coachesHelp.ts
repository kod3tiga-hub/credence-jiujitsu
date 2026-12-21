import { PAGE_TOUR_ID, type PageHelp } from "../adminHelpTypes";

const COACHES_HELP: PageHelp = {
  path: "/admin/coaches",
  slug: "coaches",
  title: "Coaches",
  section: "SETUP",
  order: 3,
  summary: "See every coach, create a coach's login, and deactivate or delete a coach.",
  intro:
    "Hi! This is the **Coaches** page. Here you see all the academy's coaches, create a login for a new coach, and switch a coach off when they leave. What would you like to do?",
  menu: [PAGE_TOUR_ID, "add-coach", "edit-coach", "deactivate-coach", "delete-coach", "order-coaches", "find-coach", "guest-coaches", "empty-page"],
  sourceFiles: ["src/pages/admin/coaches/CoachesManager.tsx", "src/pages/admin/coaches/GuestCoachesPanel.tsx"],
  topics: [
    {
      id: PAGE_TOUR_ID,
      question: "What is this page? (quick tour)",
      answer: [
        "**Coaches** is the academy's coach roster. Each coach has a public profile on the website and a login for the coach app, where they check in to the classes they teach.",
        "A coach is not a member: coaches never appear in the member list.",
      ],
      guide: [
        {
          target: "coaches-add",
          title: "Add Coach",
          body: "Creates the coach's login and profile in one go. Only a main admin sees this button.",
          missing: "Only a main admin sees **+ Add Coach**. Sub-admins can edit coaches but not create them.",
        },
        {
          target: "coaches-search",
          title: "Search",
          body: "Type part of a coach's name or email.",
        },
        {
          target: "coaches-view-toggle",
          title: "Cards or list",
          body: "Show the coaches as photo cards or as a table.",
        },
        {
          target: "coaches-roster",
          title: "The roster",
          body: "Every coach, sorted by **Display Order** and then by name. A faded card with a dashed border and an **Inactive** label is a coach who was switched off.",
          missing: "There are no coaches to show yet.",
        },
        {
          target: "coaches-days",
          title: "Teaching days",
          body: "The highlighted letters are the weekdays this coach teaches in the weekly schedule.",
          missing: "This coach has no weekly classes yet, so no days are shown.",
        },
        {
          target: "coaches-edit",
          title: "Edit",
          body: "The pencil (or the photo or name) opens the coach's detail page, where you edit everything.",
          missing: "There are no coaches to show yet.",
        },
      ],
      followUps: ["add-coach", "edit-coach", "deactivate-coach"],
    },
    {
      id: "add-coach",
      question: "Add a new coach",
      answer: [
        "**Add Coach** creates the coach's login and their profile together. The coach then signs in with that email and password.",
        "You need the coach's real email address: they sign in with it and use it for *Forgot password?*.",
      ],
      steps: [
        "Click **+ Add Coach** at the top right.",
        "Type the coach's **Full Name** and **Email**, and pick the **Belt Rank**.",
        "Under **Password**, choose **Generate** (the system makes a strong one) or **Set manually** (you type it).",
        "Click **Create Account**.",
        "Copy the email and the temporary password and give them to the coach. They are shown only once.",
      ],
      guide: [
        {
          target: "coaches-add",
          title: "Add Coach",
          body: "Click **+ Add Coach**.",
          action: "click",
          missing: "Only a main admin can create a coach. Ask the main admin to do it.",
        },
        {
          target: "coaches-add-name",
          title: "Full Name",
          body: "The coach's name as it should appear on the website.",
        },
        {
          target: "coaches-add-email",
          title: "Email",
          body: "The coach's real email. They sign in with it and use it to reset a forgotten password.",
        },
        {
          target: "coaches-add-belt",
          title: "Belt Rank",
          body: "The belt shown on the coach's public profile. You can change it later.",
        },
        {
          target: "coaches-add-password",
          title: "Password",
          body: "**Generate** makes a strong temporary password for you. **Set manually** lets you type one; it must have 8+ characters with an uppercase letter, a lowercase letter, a number and a symbol.",
        },
        {
          target: "coaches-add-create",
          title: "Create Account",
          body: "Click **Create Account**. The next screen shows the login details.",
          action: "click",
          commits: true,
        },
      ],
      followUps: ["coach-credentials", "add-coach-error", "edit-coach"],
    },
    {
      id: "coach-credentials",
      question: "Where do I find the coach's password?",
      answer: [
        "Right after **Create Account**, the window changes to **COACH ACCOUNT CREATED** with the coach's Name, Email and **Temporary Password**, each with a copy button.",
        "The password is shown **once** and is not stored anywhere. Copy it before you click **Done**.",
        "Lost it? There is no reset button for coaches. The coach uses *Forgot password?* on the sign-in page with their email, or changes it in their own Coach Profile.",
      ],
      guide: [
        {
          target: "coaches-credentials",
          title: "The login details",
          body: "Use the copy buttons to copy the email and the temporary password.",
          missing: "This only shows right after you create a coach. Once closed, the password cannot be shown again.",
        },
        {
          target: "coaches-credentials-done",
          title: "Done",
          body: "Click **Done** when you have copied everything, or **Edit Profile** to fill in the rest of the coach's profile.",
          missing: "This only shows right after you create a coach.",
        },
      ],
      followUps: ["edit-coach"],
    },
    {
      id: "add-coach-error",
      question: "Why won't Add Coach create the account?",
      answer: [
        "Check the red message under the field or in the corner:",
        "- *Use the coach's real email address*: placeholder addresses cannot receive a password reset.",
        "- The email is already registered: that person already has an account. Each coach needs an email that is not used yet.",
        "- The password message: a typed password needs 8+ characters with an uppercase letter, a lowercase letter, a number and a symbol. Or choose **Generate**.",
      ],
      followUps: ["add-coach"],
    },
    {
      id: "edit-coach",
      question: "Edit a coach's profile",
      answer: [
        "Everything about a coach (photo, belt, bio, contact, order on the website) is edited on their detail page.",
      ],
      steps: [
        "Click the coach's photo, name, or the pencil icon.",
        "On the detail page, click **Edit Profile**, change what you need, then click **Save Coach**.",
      ],
      guide: [
        {
          target: "coaches-edit",
          title: "Open the coach",
          body: "Click the pencil to open the coach's detail page.",
          action: "click",
          missing: "There are no coaches to show yet.",
        },
      ],
      followUps: ["order-coaches", "deactivate-coach"],
    },
    {
      id: "order-coaches",
      question: "Change the order of the coaches",
      answer: [
        "Coaches are sorted by **Display Order** (smallest number first), then by name.",
        "To move a coach, open them, click **Edit Profile**, change **Display Order** under **Settings**, and click **Save Coach**.",
        "The homepage Coaches section has its own order, set in **Content → Homepage**.",
      ],
      followUps: ["edit-coach"],
    },
    {
      id: "deactivate-coach",
      question: "A coach left: switch them off",
      answer: [
        "Deactivating keeps all the coach's history but hides them from the website and **stops them from signing in**. You can switch them back on at any time and they can sign in again.",
      ],
      steps: [
        "Open the coach (click the pencil).",
        "Click **Edit Profile**.",
        "Click the green **Active** label so it turns red **Inactive**.",
        "Click **Save Coach**.",
      ],
      guide: [
        {
          target: "coaches-edit",
          title: "Open the coach",
          body: "Click the pencil on the coach who left. Then use **Edit Profile** and the **Active** label on the detail page.",
          action: "click",
          missing: "There are no coaches to show yet.",
        },
      ],
      followUps: ["delete-coach", "inactive-meaning"],
    },
    {
      id: "inactive-meaning",
      question: "What does \"Inactive\" mean?",
      answer: [
        "An inactive coach:",
        "- is hidden from the public website",
        "- cannot sign in to the coach app (they see *Account inactive*), and an open session ends within a minute",
        "- keeps every check-in, class and booking in the history",
        "On this page the card is faded with a dashed border, the name is crossed out and it has an **Inactive** label.",
      ],
      guide: [
        {
          target: "coaches-inactive",
          title: "Inactive label",
          body: "This coach is switched off.",
          missing: "All coaches are active, so no card shows the label.",
        },
      ],
      followUps: ["deactivate-coach"],
    },
    {
      id: "delete-coach",
      question: "Delete a coach",
      answer: [
        "You can only delete a coach who has **no record at all**: no classes taught, no check-ins, no bookings, no payments. Usually this is a coach added by mistake.",
        "A coach with a record cannot be deleted, because that would erase the history. The window then offers **Deactivate Coach** instead.",
      ],
      steps: [
        "Click the bin icon on the coach's card (or in the list).",
        "Wait while the system checks the coach's record.",
        "If the window says **DELETE COACH**, click **Delete**. Their login is deleted too.",
        "If it says **CANNOT DELETE COACH**, click **Deactivate Coach** instead.",
      ],
      guide: [
        {
          target: "coaches-delete",
          title: "Delete",
          body: "Click the bin icon on the coach.",
          action: "click",
          missing: "Only a main admin sees the bin icon. Sub-admins can never delete.",
        },
        {
          target: "coaches-delete-dialog",
          title: "The check",
          body: "The system checks whether the coach has any record. Read what the window says.",
        },
        {
          target: "coaches-delete-confirm",
          title: "Delete",
          body: "Click **Delete**. This cannot be undone.",
          action: "click",
          commits: true,
          missing: "This coach has a record, so they cannot be deleted. Use **Deactivate Coach** instead.",
        },
      ],
      followUps: ["cannot-delete", "deactivate-coach"],
    },
    {
      id: "cannot-delete",
      question: "Why does it say \"CANNOT DELETE COACH\"?",
      answer: [
        "The coach has a teaching or training record, listed under **Record** (for example classes in the schedule, check-ins, or their own bookings). Deleting them would erase it.",
        "Click **Deactivate Coach**: they disappear from the website and cannot sign in, and every record is kept. If the coach is already inactive, there is nothing more to do; click **Close**.",
      ],
      guide: [
        {
          target: "coaches-delete",
          title: "Delete",
          body: "Click the bin icon on the coach.",
          action: "click",
          missing: "Only a main admin sees the bin icon.",
        },
        {
          target: "coaches-delete-record",
          title: "The record",
          body: "Why this coach cannot be deleted.",
          missing: "This coach has no record, so they can be deleted.",
        },
        {
          target: "coaches-deactivate",
          title: "Deactivate Coach",
          body: "Click **Deactivate Coach**. You see *… deactivated*.",
          action: "click",
          commits: true,
          missing: "This coach is already inactive, or has no record and can simply be deleted.",
        },
      ],
      followUps: ["inactive-meaning"],
    },
    {
      id: "sub-admin",
      question: "What can't a sub-admin do here?",
      answer: [
        "A sub-admin with access to Coaches can open every coach, edit their profile and switch them **Active** or **Inactive**.",
        "Only a main admin can:",
        "- create a coach (**+ Add Coach** is hidden)",
        "- delete a coach (the bin icon is hidden). Sub-admins can never delete anything.",
      ],
      followUps: ["add-coach", "delete-coach"],
    },
    {
      id: "coach-not-member",
      question: "Why isn't a coach in the Members list?",
      answer: [
        "A coach's login is a coach account, not a member account. Coaches are left out of the member list, member counts, reports and member notifications on purpose.",
        "A coach who also trains still shows in **Bookings**, marked with a **Coach** label.",
      ],
      followUps: ["add-coach"],
    },
    {
      id: "find-coach",
      question: "Find a coach",
      answer: ["Type part of the coach's name or email in **Search coaches…**. Click the **×** to clear it."],
      guide: [
        {
          target: "coaches-search",
          title: "Search",
          body: "Type the coach's name or email.",
        },
        {
          target: "coaches-view-list",
          title: "List view",
          body: "Click the list icon to see the coaches as a table with their belt, teaching days and status.",
          action: "click",
        },
      ],
      followUps: ["edit-coach"],
    },
    {
      id: "guest-coaches",
      question: "Add, rename or remove a guest coach",
      answer: [
        "A **guest coach** is a name only, for a class takeover — a visiting professor, for example. A guest has no login, is not on the public Coaches page, is not in Coach Attendance and is never a member.",
        "Open the **Guest Coaches** tab. Type a name and click **+ Add Guest**. The pencil renames a guest: their upcoming takeovers use the new name, past ones keep the old one. The bin removes a guest (admins only) — refused while an upcoming takeover still uses the name (*Prof. Rafael has an upcoming takeover. Remove the takeover first.*).",
        "You can also add a guest in **Schedule → This Week** with **+ Guest**, and drag them onto a class. If a guest joins the academy, add them with **Add Coach** as usual.",
      ],
      guide: [
        {
          target: "coaches-tab-guests",
          title: "Guest Coaches",
          body: "Click the **Guest Coaches** tab.",
          action: "click",
        },
        {
          target: "guest-coaches-add",
          title: "Add a guest",
          body: "Type the guest's name and click **+ Add Guest**.",
          missing: "Click the **Guest Coaches** tab first.",
        },
        {
          target: "guest-coaches-list",
          title: "Rename or remove",
          body: "The pencil renames a guest; the bin removes one (admins only).",
          missing: "There are no guest coaches yet.",
        },
      ],
      followUps: ["coach-not-member", "add-coach"],
    },
    {
      id: "empty-page",
      question: "The page shows no coaches",
      answer: [
        "*No coaches found* means:",
        "- **A search is typed** that matches nobody. Clear the search box.",
        "- **No coach exists yet.** A main admin adds one with **+ Add Coach**.",
        "**Show me** still works on an empty page: when a button is not on the screen, I show a photo of what it looks like instead.",
      ],
      guide: [
        {
          target: "coaches-search",
          title: "Check the search",
          body: "Clear any text in the search box.",
        },
        {
          target: "coaches-empty",
          title: "No coaches found",
          body: "Nothing matches the search, or there are no coaches yet.",
          missing: "The roster is not empty, so there is no message.",
        },
      ],
      followUps: ["add-coach", "find-coach"],
    },
  ],
};

export default COACHES_HELP;
