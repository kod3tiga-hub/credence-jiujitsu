import { PAGE_TOUR_ID, type PageHelp } from "../adminHelpTypes";

const EMAIL_TEMPLATES_HELP: PageHelp = {
  path: "/admin/settings/email-templates",
  slug: "email-templates",
  title: "Email Templates",
  section: "STUDIO",
  order: 5,
  summary: "Write and keep email texts. The Welcome template is sent to every new sign-up; the rest are stored for later.",
  intro:
    "Hi! This is the **Email Templates** page. Here you can write and keep email texts. The **Welcome** template is actually emailed to every new sign-up — the others are stored for later and not sent yet. What would you like to know?",
  menu: [PAGE_TOUR_ID, "not-sent", "monthly-recap", "create-template", "edit-template", "delete-template", "where-messages", "empty-page"],
  sourceFiles: ["src/pages/admin/settings/EmailTemplates.tsx", "src/components/admin/settings/MonthlyRecapEmailCard.tsx"],
  topics: [
    {
      id: PAGE_TOUR_ID,
      question: "What is this page? (quick tour)",
      answer: [
        "**Email Templates** stores ready-made email texts: a name, a type, a subject and a body.",
        "The template typed **Welcome** is actually emailed — a new sign-up (by email or with Google) receives whichever Welcome template was created first. Every other type (General, Booking Confirmation, Payment Receipt, Belt Promotion, Reminder) is only stored here; saving one does **not** email anybody yet. The orange box at the top says the same.",
      ],
      guide: [
        {
          target: "email-templates-warning",
          title: "Only Welcome is sent",
          body: "This box explains that the Welcome template is emailed to new sign-ups, and every other type is stored only. Members get their other messages in the app instead.",
        },
        {
          target: "email-templates-new",
          title: "New Template",
          body: "Opens an empty form to write a new template.",
        },
        {
          target: "email-templates-list",
          title: "Your templates",
          body: "Each card shows the template's name, its type, the subject and the first lines of the text.",
          missing: "There are no templates yet, so this list is empty.",
        },
        {
          target: "email-templates-edit",
          title: "Edit",
          body: "The pencil opens the template so you can change it.",
          missing: "There are no templates yet.",
        },
        {
          target: "email-templates-delete",
          title: "Delete",
          body: "The red bin removes the template for good, after you confirm.",
          missing: "There are no templates yet.",
        },
      ],
      followUps: ["not-sent", "where-messages", "create-template"],
    },
    {
      id: "not-sent",
      question: "Why are these emails never sent?",
      answer: [
        "The **Welcome** template is the one exception — a new sign-up (by email or with Google) is emailed the oldest template marked Welcome, through the academy's email provider (Resend). An admin-created account (Add Member, Import, Add Coach) does not get this email, since it already gets a temporary password handed over directly.",
        "The **Monthly Recap** template is sent too: it frames the class recap emailed on the 1st to the addresses in **MONTHLY RECAP EMAIL**.",
        "Every other template type is still only stored: not read by the website, the member app, or the database.",
        "The account emails (like the password reset link) have their own fixed text and do not come from this page either way.",
        "You can still write templates of other types here to have them ready for later. Just do not count on anybody receiving those today.",
      ],
      guide: [
        {
          target: "email-templates-warning",
          title: "Only Welcome is sent",
          body: "*Only the Welcome template is sent*. Every other type saved here is stored but never delivered.",
        },
      ],
      followUps: ["where-messages"],
    },
    {
      id: "monthly-recap",
      question: "Email the monthly recap to the owner",
      answer: [
        "On the **1st of every month at 07:00**, last month's class recap is emailed to every address in **MONTHLY RECAP EMAIL**: bookings, attended, attendance rate, no-shows and bookings not checked in, each beside the month before, a few sentences on what changed, and a link to the **Per Session Report** for that month.",
        "The figures are counted like the **Per Session Report**, so the email and the report agree. Anyone opening the link must sign in to the admin panel.",
        "Its wording is the **Monthly Recap** template in the list below: {month}, {figures}, {insights} and {link} are filled in when it is sent.",
        "**Send a test to me** emails last month's recap to your own address only, marked *[Test]*, so you can check it before the 1st.",
        "The card is shown to admins only. The recap holds no attachment: for the Excel file, use **Last month** on the Dashboard's **RECENT SESSIONS** card.",
      ],
      steps: [
        "Type the owner's **Email** and, if you like, a **Name**.",
        "Click **Add**. The address appears in the list.",
        "Click **Send a test to me** to see the email in your own inbox.",
      ],
      guide: [
        {
          target: "email-templates-recap",
          title: "Monthly recap email",
          body: "Who receives last month's class recap on the 1st at 07:00.",
          missing: "Only an admin can see this card.",
        },
        {
          target: "email-templates-recap-add",
          title: "Add an address",
          body: "Type the email (and a name), then click **Add**.",
          missing: "Only an admin can see this card.",
        },
        {
          target: "email-templates-recap-list",
          title: "Who receives it",
          body: "Each address gets its own email. The bin removes one.",
          missing: "Only an admin can see this card.",
        },
        {
          target: "email-templates-recap-test",
          title: "Send a test",
          body: "Emails the recap to you only, marked [Test].",
          missing: "Only an admin can see this card.",
        },
      ],
      followUps: ["not-sent", "edit-template"],
    },
    {
      id: "where-messages",
      question: "How do I actually send a message to members?",
      answer: [
        "Members get their messages as notifications in the member app (and as a phone alert when they switched those on). You manage them in **Members → Notifications**:",
        "- **Compose** sends your own message to one member, a group or everyone.",
        "- **Templates** keeps reusable texts for **Compose**. Those are the templates that do reach members.",
        "- **Auto Notifications** changes the wording of the automatic messages (booking confirmed, payment approved, reminders, …) or switches them off.",
        "Those messages reach members right away. Email templates do not.",
      ],
      followUps: ["not-sent"],
    },
    {
      id: "create-template",
      question: "Create a new template",
      answer: [
        "**Template Name**, **Email Subject** and **Email Body** must be filled in. If you pick type **Welcome**, this is the text a new sign-up actually receives — any other type is only stored, not sent.",
      ],
      steps: [
        "Click **+ New Template**.",
        "Type a **Template Name**, for example *Welcome Email*.",
        "Pick a **Template Type** (General, Welcome, Booking Confirmation, Payment Receipt, Belt Promotion or Reminder).",
        "Type the **Email Subject** and the **Email Body**.",
        "Click **Create Template**. You see *Template created*.",
      ],
      guide: [
        {
          target: "email-templates-new",
          title: "New Template",
          body: "Click **+ New Template**.",
          action: "click",
        },
        {
          target: "email-templates-name",
          title: "Template Name",
          body: "A name only you see, for example *Welcome Email*.",
        },
        {
          target: "email-templates-type",
          title: "Template Type",
          body: "Pick what the email is for. It is only a label on the card.",
        },
        {
          target: "email-templates-subject",
          title: "Email Subject",
          body: "The subject line of the email.",
        },
        {
          target: "email-templates-body",
          title: "Email Body",
          body: "The text of the email. You may type placeholders like {name} or {date}, but nothing fills them in yet.",
        },
        {
          target: "email-templates-save",
          title: "Create Template",
          body: "Click **Create Template**. It is stored, not sent.",
          action: "click",
          commits: true,
        },
      ],
      followUps: ["required-fields", "placeholders", "not-sent"],
    },
    {
      id: "edit-template",
      question: "Change a template",
      answer: ["Open the template, change the text and save it."],
      steps: [
        "Click the pencil icon on the template's card.",
        "Change the name, type, subject or body.",
        "Click **Update Template**. You see *Template updated*.",
      ],
      guide: [
        {
          target: "email-templates-edit",
          title: "Edit",
          body: "Click the pencil on the template you want to change.",
          action: "click",
          missing: "There are no templates yet. Click **+ New Template** to write one.",
        },
        {
          target: "email-templates-body",
          title: "Change the text",
          body: "Change the subject or the body. The name and type are above.",
        },
        {
          target: "email-templates-save",
          title: "Update Template",
          body: "Click **Update Template**. Changed your mind? Click **Cancel**.",
          action: "click",
          commits: true,
        },
      ],
      followUps: ["required-fields"],
    },
    {
      id: "delete-template",
      question: "Delete a template",
      answer: [
        "Deleting removes the template for good. It cannot be undone.",
        "Only a full admin can delete. A sub-admin who has access to this page can create and change templates, but not delete them.",
      ],
      steps: [
        "Click the red bin on the template's card.",
        "Read the warning in **DELETE TEMPLATE**.",
        "Click **Delete**. Changed your mind? Click **Cancel**.",
      ],
      guide: [
        {
          target: "email-templates-delete",
          title: "Delete",
          body: "Click the red bin on the template you want to remove.",
          action: "click",
          missing: "There are no templates to delete.",
        },
        {
          target: "email-templates-delete-confirm",
          title: "Confirm",
          body: "Click **Delete**. The template is removed for good.",
          action: "click",
          commits: true,
        },
      ],
      followUps: ["delete-stays"],
    },
    {
      id: "delete-stays",
      question: "Why does it say \"Not deleted\"?",
      answer: [
        "You are signed in as a sub-admin. Sub-admins can never delete anything in the system: a mistaken change can be fixed, a deletion cannot.",
        "The page says *Not deleted — Only a full admin can delete this.* and the template stays in the list. Ask a full admin to delete it.",
      ],
      followUps: ["delete-template"],
    },
    {
      id: "required-fields",
      question: "Why does it say \"Please fill in all required fields\"?",
      answer: [
        "**Template Name**, **Email Subject** and **Email Body** (marked with *) must all have text. Fill in the empty one and save again.",
        "*Couldn't save the template* means the database refused the change, usually because the connection dropped. Try again in a moment.",
      ],
      followUps: ["create-template"],
    },
    {
      id: "placeholders",
      question: "What are {name}, {email}, {date}, {class} and {amount}?",
      answer: [
        "They are placeholders that get replaced with real values when the text is sent.",
        "For the **Welcome** template, {name} and {email} are already filled in — the new member's name and email — when their welcome email goes out. {date}, {class} and {amount} are not used by Welcome.",
        "For every other template type, nothing is sent yet, so none of the placeholders are replaced. They are only kept in the text for when sending is added for that type.",
      ],
      followUps: ["not-sent"],
    },
    {
      id: "empty-page",
      question: "The page shows no templates",
      answer: [
        "*No email templates yet* means none were written. That is fine: nothing in the system needs them, because no email is sent from this page.",
        "If you want to prepare one for later, click **+ New Template**.",
      ],
      guide: [
        {
          target: "email-templates-empty",
          title: "No email templates yet",
          body: "Nothing has been written here yet.",
          missing: "There are templates on this page, so it is not empty.",
        },
        {
          target: "email-templates-new",
          title: "New Template",
          body: "Click **+ New Template** to write one.",
        },
      ],
      followUps: ["create-template", "not-sent"],
    },
  ],
};

export default EMAIL_TEMPLATES_HELP;
