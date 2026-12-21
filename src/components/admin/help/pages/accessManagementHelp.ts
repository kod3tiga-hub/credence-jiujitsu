import { PAGE_TOUR_ID, type GuideStep, type PageHelp } from "../adminHelpTypes";

/** Opens one sub-admin's detail page (the eye icon); walkthroughs that go there end with it. */
const OPEN_A_SUB_ADMIN: GuideStep = {
  target: "access-view",
  title: "Open the sub-admin",
  body: "Click the eye icon on the sub-admin's row. Their own page opens; open this help again there for the next steps.",
  action: "click",
  missing: "There are no sub-admins yet. Create one first with **+ Create New Admin**.",
};

const ACCESS_MANAGEMENT_HELP: PageHelp = {
  path: "/admin/access-management",
  slug: "access",
  title: "Access Management",
  section: "STUDIO",
  order: 8,
  summary: "Create sub-admin accounts for staff and choose which admin pages each one may open.",
  intro:
    "Hi! This is the **Access Management** page. Here you create sub-admin accounts for your staff and decide which admin pages each one may open. What would you like to do?",
  menu: [PAGE_TOUR_ID, "create-admin", "choose-pages", "what-sub-admin-can", "change-pages", "deactivate", "reset-password", "empty-page"],
  sourceFiles: [
    "src/pages/admin/access/AccessManagement.tsx",
    "src/components/admin/access/AccessPermissionChecklist.tsx",
  ],
  topics: [
    {
      id: PAGE_TOUR_ID,
      question: "What is this page? (quick tour)",
      answer: [
        "**Access Management** is where you give staff their own admin sign-in without giving them the whole admin panel. Such an account is called a **sub-admin**, and each one is labelled **Admin -1**, **Admin -2** and so on.",
        "You choose, page by page, what each sub-admin may open. Only full admins can see this page.",
      ],
      guide: [
        {
          target: "access-create",
          title: "Create New Admin",
          body: "Makes a new sub-admin account: name, email, a first password and the pages they may open.",
        },
        {
          target: "access-table",
          title: "All sub-admins",
          body: "One row per sub-admin: name and label, email, **Active** or **Inactive**, how many pages they may open, and when they last signed in.",
          missing: "There are no sub-admins yet, so the list says *No managed admins yet*.",
        },
        {
          target: "access-pages-count",
          title: "Access",
          body: "How many admin pages this sub-admin may open. Open the sub-admin to see exactly which ones.",
          missing: "There are no sub-admins yet.",
        },
        {
          target: "access-view",
          title: "Open a sub-admin",
          body: "The sub-admin's name and the eye icon open their own page. There you change their pages, reset their password or deactivate them.",
          missing: "There are no sub-admins yet.",
        },
        {
          target: "access-toggle",
          title: "Turn off or on",
          body: "The red ✕ deactivates an active sub-admin straight away; the green ✓ turns an inactive one back on.",
          missing: "There are no sub-admins yet.",
        },
      ],
      followUps: ["create-admin", "what-sub-admin-can", "choose-pages"],
    },
    {
      id: "create-admin",
      question: "Create a sub-admin account",
      answer: [
        "A sub-admin gets their own email and password to sign in to the admin panel, and sees only the pages you tick.",
      ],
      steps: [
        "Click **+ Create New Admin**.",
        "Under **Izin Akses**, tick the pages this person may open (at least one).",
        "Fill in **Full Name** and **Email** (the email they will sign in with; it must not be used by another account).",
        "Type a first password in **Password Default** (at least 8 characters). Click **Show** to check what you typed.",
        "Leave **Status** on (Active) so they can sign in right away.",
        "Click **Create Account**.",
        "The password is shown once under **✓ Account Created**. Click **Copy**, give it to the person privately, then click **Done**.",
      ],
      guide: [
        {
          target: "access-create",
          title: "Create New Admin",
          body: "Click **+ Create New Admin**.",
          action: "click",
        },
        {
          target: "access-perm-group",
          title: "Choose the pages first",
          body: "Tick the box at the left of a group to give every page in it. To give single pages, click the group's name to open it and tick only the pages you want. Click a group's name now to go on.",
          action: "click",
          clickTarget: "access-perm-group-name",
        },
        {
          target: "access-perm-page",
          title: "Single pages",
          body: "Tick each page this person may open. The number at the right of the group shows how many are ticked.",
          missing: "Click a group's name to open it and see its pages.",
        },
        {
          target: "access-name",
          title: "Full Name",
          body: "The person's name, as your team knows them.",
        },
        {
          target: "access-email",
          title: "Email",
          body: "The email they will sign in with. It must not belong to another account already.",
        },
        {
          target: "access-password",
          title: "First password",
          body: "At least 8 characters. They can change it later in **Settings → Change Password**.",
        },
        {
          target: "access-status",
          title: "Status",
          body: "On = **Active**: they can sign in right away. Off = the account is made but cannot be used yet.",
        },
        {
          target: "access-create-submit",
          title: "Create the account",
          body: "Click **Create Account**. It stays grey until the name, email, password and at least one page are filled in.",
          action: "click",
          commits: true,
        },
      ],
      followUps: ["password-once", "choose-pages", "create-failed"],
    },
    {
      id: "password-once",
      question: "Where do I see the new admin's password?",
      answer: [
        "Right after **Create Account**, a green box **✓ Account Created** shows the password you typed, with a **Copy** button.",
        "It is shown **only once**. Copy it and give it to the person in a private way (in person or a private message), then click **Done**.",
        "Lost it? No problem: open the sub-admin (eye icon) and use **Reset Password** to give them a new one.",
      ],
      guide: [
        {
          target: "access-password-result",
          title: "The password",
          body: "Click **Copy** to copy it. It will not be shown again after you close this window.",
          missing: "This box only appears right after you click **Create Account**.",
        },
        {
          target: "access-done",
          title: "Close",
          body: "Click **Done** when you have copied the password.",
          action: "click",
          missing: "This button only appears right after you click **Create Account**.",
        },
      ],
      followUps: ["reset-password", "create-admin"],
    },
    {
      id: "choose-pages",
      question: "How do I choose which pages a sub-admin can open?",
      answer: [
        "The **Izin Akses** list has the admin pages grouped like the sidebar: **DAILY**, **INSIGHT**, **SETUP**, **WEBSITE**, and **STUDIO** (the pages in the **Studio** menu at the bottom of the sidebar).",
        "- Tick the box in front of a group to give every page in it. A half-filled box means only some pages in the group are ticked.",
        "- Click the group's name to open it and tick single pages.",
        "- The number at the right, for example **2/4**, shows how many pages of that group are ticked.",
        "Some pages have their own tick even though they sit under another page. Ticking **Members** does **not** open **Send Notification**: tick it separately if needed.",
        "A page you tick lets the sub-admin view it **and** save changes on it (but never delete, see **What can a sub-admin do, and not do?**).",
      ],
      guide: [
        {
          target: "access-create",
          title: "Open the form",
          body: "Click **+ Create New Admin** (to change an existing sub-admin, open them with the eye icon instead).",
          action: "click",
        },
        {
          target: "access-checklist",
          title: "The page list",
          body: "Every admin page a sub-admin can be given, grouped like the sidebar.",
        },
        {
          target: "access-perm-group",
          title: "A whole group",
          body: "The box on the left ticks or unticks every page of the group. The number on the right shows how many are ticked. Click the group's name to open it.",
          action: "click",
          clickTarget: "access-perm-group-name",
        },
        {
          target: "access-perm-page",
          title: "One page",
          body: "Tick a single page.",
          missing: "Click a group's name to open it and see its pages.",
        },
      ],
      followUps: ["what-sub-admin-can", "missing-pages", "create-admin"],
    },
    {
      id: "what-sub-admin-can",
      question: "What can a sub-admin do, and not do?",
      answer: [
        "A sub-admin **can**:",
        "- open the **Dashboard**, **Change Password** and the **User Manual** (always)",
        "- open the pages you ticked, and add or change things on them (for example book a member, edit a class, approve a payment)",
        "A sub-admin **cannot**, whatever you tick:",
        "- **delete** anything. Deleting is kept for full admins, because a wrong change can be fixed but a deletion cannot",
        "- open **Access Management** (so they cannot give themselves or others more pages)",
        "- open **Backup & Restore**",
        "- use a few buttons kept for full admins, such as **Add Member**, **Import**, **Add Coach** and deleting a coach",
        "If a sub-admin opens a page they were not given, they see *ACCESS DENIED* and the attempt is written to the Activity Log. Pages they may not open are also hidden from their sidebar.",
      ],
      followUps: ["choose-pages", "missing-pages", "change-pages"],
    },
    {
      id: "missing-pages",
      question: "Why are some pages missing from the list?",
      answer: [
        "The list only shows pages that can be given to a sub-admin. Left out on purpose:",
        "- **Dashboard**, **Change Password** and **User Manual**: every sub-admin has them already",
        "- **Access Management**: never given, so a sub-admin cannot widen anyone's access",
        "- **Backup & Restore**: never given, because a restore can wipe whole tables",
        "- **Site Settings** and **Locations** under Settings: a sub-admin cannot be given them from this list",
        "The report detail pages (such as **Member Attendance**) come with **Reports**, and **Attendance** comes with **Members**, so they have no tick of their own.",
      ],
      followUps: ["what-sub-admin-can", "choose-pages"],
    },
    {
      id: "change-pages",
      question: "Change the pages a sub-admin can open",
      answer: ["You change a sub-admin's pages on their own page."],
      steps: [
        "Click the eye icon on the sub-admin's row.",
        "Under **Izin Akses**, tick or untick pages.",
        "Click **Save Changes**.",
      ],
      guide: [
        {
          target: "access-table",
          title: "Find the sub-admin",
          body: "Find the person in the list.",
          missing: "There are no sub-admins yet. Create one first with **+ Create New Admin**.",
        },
        OPEN_A_SUB_ADMIN,
      ],
      followUps: ["choose-pages", "what-sub-admin-can"],
    },
    {
      id: "deactivate",
      question: "Deactivate a sub-admin (stop their access)",
      answer: [
        "Deactivating stops a sub-admin from using the admin panel, for example when someone leaves the team. The account is kept, so you can turn it back on later.",
        "It happens **straight away when you click**: there is no confirmation window.",
        "An inactive sub-admin can no longer open the admin panel, and saving changes stops working for them straight away. If they happen to be signed in, the admin pages disappear at the latest when the app reloads or they sign in again.",
        "Sub-admin accounts cannot be deleted from this page; deactivating is the way to remove access.",
      ],
      steps: [
        "Find the sub-admin in the list.",
        "Click the red ✕ in the **Actions** column.",
        "The status changes to **Inactive** and the message *Admin -N deactivated* appears.",
      ],
      guide: [
        {
          target: "access-toggle",
          title: "Deactivate",
          body: "Click the red ✕ on the sub-admin's row. It takes effect straight away.",
          action: "click",
          commits: true,
          missing: "There are no sub-admins yet.",
        },
      ],
      followUps: ["reactivate", "what-sub-admin-can"],
    },
    {
      id: "reactivate",
      question: "Turn a sub-admin back on",
      answer: [
        "An inactive sub-admin shows a red **Inactive** badge and a green ✓ in the **Actions** column.",
        "Click the green ✓. The status changes to **Active** and they can sign in again with their old password, and the same pages as before.",
      ],
      guide: [
        {
          target: "access-toggle",
          title: "Activate",
          body: "On an inactive sub-admin this icon is a green ✓. Click it to turn the account back on.",
          action: "click",
          commits: true,
          missing: "There are no sub-admins yet.",
        },
      ],
      followUps: ["deactivate", "reset-password"],
    },
    {
      id: "reset-password",
      question: "A sub-admin forgot their password",
      answer: [
        "You can give them a new password on their own page, with **Reset Password**. You can let the system make one or type one yourself.",
      ],
      steps: [
        "Click the eye icon on the sub-admin's row.",
        "Click **Reset Password** at the top.",
        "Choose **Generate automatically** or **Set it manually**, then click **Reset Password**.",
        "Give the new password to the person privately.",
      ],
      guide: [OPEN_A_SUB_ADMIN],
      followUps: ["password-once", "deactivate"],
    },
    {
      id: "create-disabled",
      question: "Why can't I click Create Account?",
      answer: [
        "**Create Account** stays grey until all of these are filled in:",
        "- **Full Name**",
        "- **Email**",
        "- **Password Default**",
        "- at least one page ticked under **Izin Akses** (the list says *Select at least one page* while none is ticked)",
      ],
      followUps: ["create-admin", "create-failed"],
    },
    {
      id: "create-failed",
      question: "Creating the account gave an error",
      answer: [
        "The message says what went wrong:",
        "- *Password must be at least 8 characters*: type a longer password",
        "- *Invalid email format*: check the email for typos",
        "- *Couldn't create the account*: usually the email is already used by another account (a member, a coach or another admin). Use a different email",
        "- *At least one valid permission is required*: tick at least one page",
        "Nothing is created when you see one of these messages.",
      ],
      followUps: ["create-admin", "create-disabled"],
    },
    {
      id: "last-login",
      question: "What do \"Access\" and \"Last Login\" mean?",
      answer: [
        "- **Access**: how many admin pages the sub-admin may open, for example *5 pages*",
        "- **Last Login**: the date they last signed in to the admin panel. A dash (**-**) means they have never signed in",
        "The small label under the name, like **Admin -3**, is the sub-admin's number. The Activity Log uses it to show what each sub-admin did.",
      ],
      guide: [
        {
          target: "access-table",
          title: "The columns",
          body: "Name and label, Email, Status, Access, Last Login and Actions.",
          missing: "There are no sub-admins yet.",
        },
      ],
      followUps: ["what-sub-admin-can"],
    },
    {
      id: "who-sees-page",
      question: "Who can see this page?",
      answer: [
        "Only full admins. Sub-admins never see **Access Management** in their sidebar, and if they open the address directly they see *ACCESS DENIED*.",
        "Only a full admin can create, change, deactivate or reset the password of a sub-admin.",
      ],
      followUps: ["what-sub-admin-can"],
    },
    {
      id: "empty-page",
      question: "The list is empty",
      answer: [
        "- *No managed admins yet*: nobody has been made a sub-admin yet. Click **+ Create New Admin** to make the first one.",
        "- *Loading...*: the list is still being fetched. Wait a moment, or reload the page.",
        "Full admins are not shown in this list, only sub-admins.",
      ],
      guide: [
        {
          target: "access-table",
          title: "The list",
          body: "Sub-admins appear here once you create them.",
        },
        {
          target: "access-create",
          title: "Create the first one",
          body: "Click **+ Create New Admin** to add a sub-admin.",
        },
      ],
      followUps: ["create-admin", "what-sub-admin-can"],
    },
  ],
};

export default ACCESS_MANAGEMENT_HELP;
