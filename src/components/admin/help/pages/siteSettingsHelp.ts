import { PAGE_TOUR_ID, type PageHelp } from "../adminHelpTypes";

const SITE_SETTINGS_HELP: PageHelp = {
  path: "/admin/settings/site",
  slug: "site-settings",
  title: "Site Settings",
  section: "STUDIO",
  order: 3,
  summary: "Set the contact phone, close the site for maintenance or sign-up, the go-live date and the bank accounts members pay to.",
  intro:
    "Hi! This is the **Site Settings** page. Here you set the academy's contact phone, switch the website into maintenance, close new sign-ups, set the go-live date and list the bank accounts members transfer to. What would you like to do?",
  menu: [PAGE_TOUR_ID, "maintenance", "registrations", "bank-accounts", "contact-phone", "go-live", "nothing-changed", "empty-page"],
  sourceFiles: ["src/pages/admin/settings/SiteSettings.tsx"],
  topics: [
    {
      id: PAGE_TOUR_ID,
      question: "What is this page? (quick tour)",
      answer: [
        "**Site Settings** holds the few switches and details the whole website reads: the contact phone, **Maintenance Mode**, **Allow New Registrations**, the **System Go-Live Date** and the bank accounts.",
        "Nothing on this page is saved until you click **Save Changes** at the top right.",
      ],
      guide: [
        {
          target: "site-settings-contact",
          title: "Contact",
          body: "The academy's phone number, shown on the **Locations** page of the website.",
        },
        {
          target: "site-settings-options",
          title: "Site options",
          body: "Switches that close the website or the sign-up form, the go-live date that decides who is a **Legacy** member, **Show Help Tools** and **Show Ask**.",
        },
        {
          target: "site-settings-maintenance",
          title: "Maintenance Mode",
          body: "On: visitors, members and coaches see only the maintenance page. Admins and sub-admins still see the whole site.",
        },
        {
          target: "site-settings-registrations",
          title: "Allow New Registrations",
          body: "Off: nobody can create an account from the website. Members you add in Admin still get an account.",
        },
        {
          target: "site-settings-go-live",
          title: "System Go-Live Date",
          body: "Members who joined before this date get the **Legacy** label in the member list.",
        },
        {
          target: "site-settings-help-tools",
          title: "Show Help Tools",
          body: "Off hides the **Help** buttons, the **User Manual** and walkthrough links for every staff account. Keep it on unless the admin panel should be shown without them.",
        },
        {
          target: "site-settings-ask",
          title: "Show Ask",
          body: "Off hides the **Ask** button and its question box for every staff account. It is a separate switch: to hide every help tool, turn off both.",
        },
        {
          target: "site-settings-banks",
          title: "Bank accounts",
          body: "The accounts members transfer to for plans and shop orders. The member app shows them with a **Copy** button.",
        },
        {
          target: "site-settings-save",
          title: "Save Changes",
          body: "Saves everything on this page at once. Until you click it, nothing you changed here is live.",
        },
      ],
      followUps: ["maintenance", "registrations", "bank-accounts"],
    },
    {
      id: "maintenance",
      question: "Close the website for maintenance",
      answer: [
        "**Maintenance Mode** shows a maintenance page instead of the website to everyone who is not staff: visitors, members and coaches.",
        "Admins and sub-admins still see the whole site, with an orange reminder at the bottom left: *Maintenance mode is on — visitors see the maintenance page*. The sign-in page, the reset password page and the admin panel stay open, so staff can still get in.",
        "Visitors see the change within about a minute of saving.",
      ],
      steps: [
        "Turn on the **Maintenance Mode** switch.",
        "Click **Save Changes** at the top right.",
        "To open the site again, turn the switch off and click **Save Changes** again.",
      ],
      guide: [
        {
          target: "site-settings-maintenance",
          title: "Turn on Maintenance Mode",
          body: "Click the switch on the right. Green means on. Nothing changes on the website yet.",
        },
        {
          target: "site-settings-save",
          title: "Save",
          body: "Click **Save Changes**. From now on visitors see only the maintenance page.",
          action: "click",
          commits: true,
        },
      ],
      followUps: ["maintenance-staff", "nothing-changed", "registrations"],
    },
    {
      id: "maintenance-staff",
      question: "Why do I still see the website during maintenance?",
      answer: [
        "That is on purpose. Admins and sub-admins always see the whole site, so you can check your work while it is closed.",
        "You see an orange badge at the bottom left: *Maintenance mode is on — visitors see the maintenance page*. Click it to come back to this page.",
        "To see what a visitor sees, open the website in a private browser window where you are not signed in.",
      ],
      followUps: ["maintenance"],
    },
    {
      id: "registrations",
      question: "Stop people creating accounts on the website",
      answer: [
        "Turn off **Allow New Registrations** to close the website's **Create Account** form.",
        "The sign-up page then says *New registrations are closed at the moment.* and the **Create Account** link is hidden. This also blocks a brand-new account made with Google.",
        "The database refuses new sign-ups too, so nobody can get around it.",
        "Accounts that staff create still work: **Add Member** and **Import** in Members, **Add Coach**, and sub-admins in Access Management.",
      ],
      steps: [
        "Turn off the **Allow New Registrations** switch.",
        "Click **Save Changes**.",
        "To open sign-up again, turn the switch back on and save.",
      ],
      guide: [
        {
          target: "site-settings-registrations",
          title: "Allow New Registrations",
          body: "Click the switch. Grey means off: the website's sign-up form is closed.",
        },
        {
          target: "site-settings-save",
          title: "Save",
          body: "Click **Save Changes** to apply it.",
          action: "click",
          commits: true,
        },
      ],
      followUps: ["maintenance", "nothing-changed"],
    },
    {
      id: "contact-phone",
      question: "Change the academy's contact phone",
      answer: [
        "The **Contact Phone** is shown as **Phone** on the website's **Locations** page (on a computer screen).",
        "The homepage's location section shows a different number: the phone of the location in **Settings → Locations**. Change both if the number changes.",
      ],
      steps: [
        "Type the new number in **Contact Phone**.",
        "Click **Save Changes**.",
      ],
      guide: [
        {
          target: "site-settings-contact",
          title: "Contact Phone",
          body: "Type the academy's phone number here. Leave it empty to hide the phone on the Locations page.",
        },
        {
          target: "site-settings-save",
          title: "Save",
          body: "Click **Save Changes**.",
          action: "click",
          commits: true,
        },
      ],
      followUps: ["nothing-changed"],
    },
    {
      id: "go-live",
      question: "What is the System Go-Live Date?",
      answer: [
        "The academy existed before this system. Without this date, every old student would look like a new member who joined on the day the system started.",
        "Every member whose **Member Since** date is before the go-live date is shown as **Legacy** in **Members**. Members who joined on or after it are new.",
        "You can overrule it for one member in their profile with the **Classification** field (Auto / Legacy / New).",
        "Leave it empty and nobody is marked Legacy.",
      ],
      steps: [
        "Pick the date the academy started using the system in **System Go-Live Date**.",
        "Click **Save Changes**.",
      ],
      guide: [
        {
          target: "site-settings-go-live",
          title: "System Go-Live Date",
          body: "Click the date box and pick the day the system started.",
        },
        {
          target: "site-settings-save",
          title: "Save",
          body: "Click **Save Changes**. The **Legacy** labels in Members follow the new date.",
          action: "click",
          commits: true,
        },
      ],
      followUps: ["nothing-changed"],
    },
    {
      id: "help-tools",
      question: "Hide the help tools and Ask from the admin panel",
      answer: [
        "Turn off **Show Help Tools** to hide every help tool in the admin panel at once: the **Help** button in the page headers, the round Help button, the **User Manual** (its page and its entry in the Studio menu) and walkthrough links. Nothing shows that they were there.",
        "**Ask** has its own switch, **Show Ask**. Each works alone: with only Show Help Tools off, Ask stays (without its **Show me how** buttons); with only Show Ask off, Help stays. To hide all of them, turn off both.",
        "Use them when the admin panel should be shown without these tools. They apply to every admin and sub-admin, so turn them back on when you are done.",
        "While Show Help Tools is off this help cannot be opened either. To turn it back on, come to **Settings → Site Settings** yourself.",
        "Only an admin can change them.",
      ],
      steps: [
        "Turn off the **Show Help Tools** switch.",
        "Turn off the **Show Ask** switch.",
        "Click **Save Changes**.",
        "When you are done, turn both switches back on and save.",
      ],
      guide: [
        {
          target: "site-settings-help-tools",
          title: "Show Help Tools",
          body: "Click the switch. Grey means off: the help tools disappear once you save.",
        },
        {
          target: "site-settings-ask",
          title: "Show Ask",
          body: "Click this switch too. Grey means off: the **Ask** button disappears once you save.",
        },
        {
          target: "site-settings-save",
          title: "Save",
          body: "Click **Save Changes**. The Help button closes, the User Manual leaves the Studio menu and Ask leaves the page headers.",
          action: "click",
          commits: true,
        },
      ],
      followUps: ["nothing-changed"],
    },
    {
      id: "bank-accounts",
      question: "Add or change the bank accounts members pay to",
      answer: [
        "Members see these accounts in the member app when they pay for a plan or a shop order, each with a **Copy** button.",
        "Each account needs a **bank name** and an **account number**. The account holder is optional.",
      ],
      steps: [
        "Click **Add bank account**.",
        "Type the bank (for example BCA), the account number and the account holder.",
        "To remove an account, click the red ✕ at the end of its row.",
        "Click **Save Changes**.",
      ],
      guide: [
        {
          target: "site-settings-add-bank",
          title: "Add bank account",
          body: "Click **Add bank account**. A new empty row appears above the button.",
          action: "click",
        },
        {
          target: "site-settings-bank-row",
          title: "Fill in the row",
          body: "Type the bank, the account number and the name of the account holder.",
          missing: "There is no bank account row yet. Click **Add bank account** first.",
        },
        {
          target: "site-settings-save",
          title: "Save",
          body: "Click **Save Changes**. Members see the account in the app right away.",
          action: "click",
          commits: true,
        },
      ],
      followUps: ["bank-incomplete", "remove-bank", "no-bank"],
    },
    {
      id: "remove-bank",
      question: "Remove a bank account",
      answer: ["An account you remove is no longer shown to members once you save."],
      steps: [
        "Click the red ✕ at the end of the account's row.",
        "Click **Save Changes**.",
      ],
      guide: [
        {
          target: "site-settings-remove-bank",
          title: "Remove the row",
          body: "Click the red ✕. The row disappears from the page, but it is only removed for good after you save.",
          missing: "There are no bank accounts to remove.",
        },
        {
          target: "site-settings-save",
          title: "Save",
          body: "Click **Save Changes** to remove it for members too.",
          action: "click",
          commits: true,
        },
      ],
      followUps: ["bank-accounts"],
    },
    {
      id: "bank-incomplete",
      question: "Why does it say \"Bank account incomplete\"?",
      answer: [
        "One of the rows has a bank name without an account number, or an account number without a bank name. Nothing was saved.",
        "Fill in both, or remove the row with the red ✕, then click **Save Changes** again.",
        "A row that is completely empty is simply left out when you save.",
      ],
      followUps: ["bank-accounts"],
    },
    {
      id: "no-bank",
      question: "What do members see when there is no bank account?",
      answer: [
        "If the list is empty, members are told to ask the front desk for the account number.",
        "Add at least one account so members can pay by transfer on their own.",
      ],
      followUps: ["bank-accounts"],
    },
    {
      id: "nothing-changed",
      question: "I changed a setting but nothing happened",
      answer: [
        "Check these things:",
        "- Did you click **Save Changes**? Switching a switch or typing on this page does nothing until you save. You should see *Settings saved*.",
        "- **Maintenance Mode** and **Allow New Registrations** reach visitors within about a minute.",
        "- You are staff, so you always see the website even during maintenance. Use a private browser window to check.",
        "- A visitor who opened the website in the last few minutes may still see the old contact phone for a few minutes, because their browser keeps a saved copy. Reloading later shows the new one.",
      ],
      guide: [
        {
          target: "site-settings-save",
          title: "Save Changes",
          body: "Click **Save Changes** after every change. Wait for the *Settings saved* message.",
        },
      ],
      followUps: ["maintenance-staff", "save-failed"],
    },
    {
      id: "save-failed",
      question: "Why did saving fail?",
      answer: [
        "*Couldn't save the settings* means the database did not accept the change, usually because the connection dropped. Wait a moment and click **Save Changes** again.",
        "*Bank account incomplete* means a bank row is half filled in.",
        "*Couldn't load the site settings* when the page opens means the saved settings could not be read. The form stays closed until they load, so nothing empty can be saved over them: click **Try again**, and if it keeps failing, **Copy details for the developer**.",
      ],
      followUps: ["bank-incomplete"],
    },
    {
      id: "removed-settings",
      question: "Where are the site name, address and social links?",
      answer: [
        "They were removed from this page because nothing on the website read them:",
        "- the **address**, map and opening hours come from **Settings → Locations**",
        "- the **social links** are edited in **Content → Homepage → Footer**",
        "- the site's **colours** are part of the design and are not edited here",
      ],
      followUps: ["contact-phone"],
    },
    {
      id: "empty-page",
      question: "The page is empty or the fields are blank",
      answer: [
        "The page shows grey blocks while it loads. Wait a moment.",
        "Blank fields are normal when a setting was never saved: an empty **Contact Phone** and **System Go-Live Date**, both switches in their open position, and *No bank account yet.*",
        "If you see *Couldn't load the site settings*, click **Try again** — the fields open only once the saved values are read.",
        "Only full admins can open this page. Sub-admins cannot be given access to it.",
      ],
      guide: [
        {
          target: "site-settings-options",
          title: "The settings",
          body: "If a setting was never saved, it shows its default: the site open and sign-up open.",
        },
        {
          target: "site-settings-banks",
          title: "Bank accounts",
          body: "*No bank account yet.* means none was saved. Click **Add bank account** to add one.",
        },
      ],
      followUps: ["bank-accounts", "save-failed"],
    },
  ],
};

export default SITE_SETTINGS_HELP;
