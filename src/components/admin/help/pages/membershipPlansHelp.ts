import { PAGE_TOUR_ID, type GuideStep, type PageHelp } from "../adminHelpTypes";

/** Opens the New visit package form; the "make a visit package" walkthrough starts here. */
const OPEN_NEW_VISIT_PACKAGE: GuideStep[] = [
  {
    target: "plans-visit-add",
    title: "New visit package",
    body: "Click **+ New visit package** in the **Visit Packages** card. The **NEW VISIT PACKAGE** form opens.",
    action: "click",
  },
];

/** Opens the Add Plan form; the "make a plan" walkthroughs start here. */
const OPEN_ADD_PLAN: GuideStep[] = [
  {
    target: "plans-add",
    title: "Add Plan",
    body: "Click **+ Add Plan** at the top right. The **ADD PLAN** form opens.",
    action: "click",
  },
];

/** Opens the Edit Plan form of the first plan in the list. */
const OPEN_EDIT_PLAN: GuideStep[] = [
  {
    target: "plans-table",
    title: "Find the plan",
    body: "Every plan is one row. The coloured dot is the plan's card colour on the website.",
    missing: "There are no plans yet. Click **+ Add Plan** to make the first one.",
  },
  {
    target: "plans-row-edit",
    title: "Edit the plan",
    body: "Click the pencil at the end of the plan's row. The **EDIT PLAN** form opens.",
    action: "click",
    missing: "There is no plan to edit here. Set the **Audience** filter back to **All**, or add a plan first.",
  },
];

const MEMBERSHIP_PLANS_HELP: PageHelp = {
  path: "/admin/memberships/plans",
  slug: "plans",
  title: "Membership Plans",
  section: "DAILY",
  order: 3,
  summary: "Set up the membership packages members buy: monthly plans, visit packages counted in credits, prices, features and class access.",
  intro:
    "Hi! This is the **Membership Plans** page. Here you set up the packages members can buy: monthly plans, and visit packages counted in credits (a Daily Pass, the Free Trial, an Open Mat Pass…). What would you like to do?",
  menu: [PAGE_TOUR_ID, "add-plan", "visit-package", "edit-plan", "turn-off-plan", "class-access", "features", "free-trial", "give-plan"],
  sourceFiles: [
    "src/pages/admin/memberships/MembershipsManager.tsx",
    "src/components/admin/memberships/VisitPackagesCard.tsx",
    "src/components/admin/memberships/VisitPackageDialog.tsx",
  ],
  topics: [
    {
      id: PAGE_TOUR_ID,
      question: "What is this page? (quick tour)",
      answer: [
        "**Membership Plans** is the list of every package the academy sells, for adults and for kids: monthly plans of one or more months, and **visit packages** counted in credits (1 credit = 1 class), such as the Daily Pass, the Free Trial and an Open Mat Pass.",
        "What you set here is what members see on the public pricing page and in their own Membership page. The tour points out each part of the page.",
      ],
      guide: [
        {
          target: "plans-add",
          title: "Add Plan",
          body: "Makes a new package: its name, who it is for, the price and how long it lasts.",
        },
        {
          target: "plans-audience-filter",
          title: "Audience",
          body: "Shows all plans, only the adult plans or only the kids plans. The number is how many plans there are in each group.",
        },
        {
          target: "plans-settings",
          title: "Settings for many plans at once",
          body: "**Features** sets the bullet list shown on the pricing cards, **Class Access** decides which classes each package may book, and **WhatsApp** is the academy number members contact to buy.",
        },
        {
          target: "plans-visit-packages",
          title: "Visit Packages",
          body: "The packages counted in credits: how many credits each gives, how long it stays valid, which classes it opens, who it is for, its price, and whether it is shown on the pricing page or only given by staff. **+ New visit package** makes another one.",
        },
        {
          target: "plans-table",
          title: "The monthly plan list",
          body: "Every monthly plan with its audience, duration and price. Click a column title to sort by it. The switch in **Status** turns a plan on or off; the pencil edits it and the bin deletes it.",
        },
      ],
      followUps: ["add-plan", "turn-off-plan", "class-access"],
    },
    {
      id: "add-plan",
      question: "Add a new membership plan",
      answer: [
        "A new plan appears on the public pricing page as soon as you save it, as long as **Active plan** is on.",
        "Its feature list and class access are copied from the plans of the same group, so you usually do not have to set them again.",
      ],
      steps: [
        "Click **+ Add Plan**.",
        "Type the **Plan name**, for example *Adults 3 Months*.",
        "Choose the **Audience** (Adults or Kids). The **Type** is always Monthly: a package counted in credits is made in the **Visit Packages** card.",
        "For an adult plan, choose the **Access track**: **All Levels** or **Beginner Only**.",
        "Type the **Price (IDR)** and the **Duration (months)**.",
        "Add a **Description** and a **Card color** if you like.",
        "Click **Save plan**.",
      ],
      guide: [
        ...OPEN_ADD_PLAN,
        {
          target: "plans-form-name",
          title: "Plan name",
          body: "Type the name members will see, for example *Adults 3 Months*.",
        },
        {
          target: "plans-form-audience",
          title: "Audience",
          body: "**Adults** (16 and older) or **Kids**. A kids plan can only be used by kids, and an adult plan by adults.",
        },
        {
          target: "plans-form-type",
          title: "Type",
          body: "Plans made here are always **Monthly**: they last one or more months. For a package counted in credits (a Daily Pass, an Open Mat Pass), use **+ New visit package** instead.",
        },
        {
          target: "plans-form-track",
          title: "Access track (adults only)",
          body: "**All Levels** or **Beginner Only**. Each track keeps its own features and class access.",
          missing: "This only shows for an adult plan. Kids plans have no track.",
        },
        {
          target: "plans-form-price",
          title: "Price",
          body: "The price in rupiah, without dots, for example *750000*. Use 0 for a free plan.",
        },
        {
          target: "plans-form-duration",
          title: "Duration",
          body: "How many months the plan lasts. The end date of a member's membership is worked out from this.",
          missing: "A monthly plan always has a duration in months.",
        },
        {
          target: "plans-form-color",
          title: "Card color (optional)",
          body: "The colour of this package's card on the public pricing page. Pick a colour, type a code like *#8CB097*, or click one of the round swatches.",
        },
        {
          target: "plans-form-active",
          title: "Active plan",
          body: "Leave this on to show the plan on the public pricing page straight away.",
        },
        {
          target: "plans-form-save",
          title: "Save",
          body: "Click **Save plan**. You see *Plan saved successfully.* and the plan appears in the list.",
          action: "click",
          commits: true,
        },
      ],
      followUps: ["plan-save-error", "card-color", "class-access", "features"],
    },
    {
      id: "visit-package",
      question: "Make or change a visit package (Daily Pass, Open Mat Pass…)",
      answer: [
        "A **visit package** is counted in credits: **1 credit = 1 class**. A Daily Pass is 1 credit valid for 1 day, the Free Trial is a Rp0 package only staff give out, and an Open Mat Pass can be 2 credits valid for 30 days with only Open Mat ticked.",
        "Validity starts the day the pass is granted or its payment is approved. Credits left after the last day expire. A class on a date after the pass ends cannot be booked with it.",
        "**Edit** (the pencil) opens the same form for a package that exists. Members who already hold the package keep what they have; a new price, credit count or validity only applies to the next one sold.",
      ],
      steps: [
        "Click **+ New visit package** in the **Visit Packages** card.",
        "Type the **Package name**, for example *Open Mat Pass*.",
        "Type the **Credits** (1 to 20) and the **Price (IDR)**. Rp0 is allowed for an admin-only pass.",
        "Choose **Valid for**: a number of days, or **Unlimited**.",
        "Tick the **Classes it opens**. Nothing ticked opens every class of its audience.",
        "Choose the **Audience** (Adults or Kids) and where it is **Sold**: **Show on Pricing** or **Admin only**.",
        "Click **Save package**.",
      ],
      guide: [
        ...OPEN_NEW_VISIT_PACKAGE,
        {
          target: "plans-visit-form-name",
          title: "Package name",
          body: "The name members and staff see, for example *Open Mat Pass*.",
        },
        {
          target: "plans-visit-form-credits",
          title: "Credits",
          body: "How many classes the pass gives: 1 to 20. A member who cancels more than 4 hours before class gets the credit back; a late cancel or a no-show uses it.",
        },
        {
          target: "plans-visit-form-price",
          title: "Price",
          body: "The price in rupiah, without dots. Rp0 makes it a free trial, which only staff can give.",
        },
        {
          target: "plans-visit-form-validity",
          title: "Valid for",
          body: "A number of days counted from the day the pass starts, or **Unlimited** (no end date; it stays valid until the credits are used).",
        },
        {
          target: "plans-visit-form-classes",
          title: "Classes it opens",
          body: "Tick the classes this pass may book. Nothing ticked means every class of its audience.",
          missing: "No active classes are available. Add or switch on classes in **Class List** first.",
        },
        {
          target: "plans-visit-form-audience",
          title: "Audience",
          body: "**Adults** or **Kids**. A kids pass can only be used by kids, and an adult pass by adults.",
        },
        {
          target: "plans-visit-form-channel",
          title: "Sold",
          body: "**Show on Pricing** lets visitors and members buy it. **Admin only** keeps it for staff to **Grant** or **Record payment**, like the Free Trial.",
        },
        {
          target: "plans-visit-form-save",
          title: "Save",
          body: "Click **Save package**. You see *Saved* and the package appears in the **Visit Packages** card.",
          action: "click",
          commits: true,
        },
      ],
      followUps: ["plan-save-error", "free-trial", "give-plan"],
    },
    {
      id: "edit-plan",
      question: "Change a plan's price or name",
      answer: [
        "You can change everything about a monthly plan: name, audience, price, duration, description, colour and whether it is active. A visit package has its own pencil in the **Visit Packages** card.",
        "Members who already bought the plan keep the dates they have. A new price only applies to the next purchase.",
      ],
      steps: [
        "Find the plan in the list.",
        "Click the pencil at the end of its row.",
        "Change what you need.",
        "Click **Save plan**.",
      ],
      guide: [
        ...OPEN_EDIT_PLAN,
        {
          target: "plans-form-price",
          title: "Change what you need",
          body: "For example, type the new price here. Every field works the same as when you add a plan.",
        },
        {
          target: "plans-form-save",
          title: "Save",
          body: "Click **Save plan** to keep the change. Click **Cancel** to leave it as it was.",
          action: "click",
          commits: true,
        },
      ],
      followUps: ["plan-save-error", "turn-off-plan"],
    },
    {
      id: "turn-off-plan",
      question: "Stop selling a plan (turn it off)",
      answer: [
        "Turning a plan off hides it from the public pricing page, so nobody new can buy it. Members who already have it keep their membership until it ends.",
        "This is the safe way to retire a plan. It saves the moment you click the switch, and you can turn it back on at any time.",
      ],
      steps: [
        "Find the plan in the list.",
        "Click the switch in the **Status** column.",
        "The label changes from **Active** to **Inactive**.",
      ],
      guide: [
        {
          target: "plans-row-status",
          title: "Turn the plan on or off",
          body: "Click the switch. **Active** = shown on the pricing page, **Inactive** = hidden. The change is saved straight away.",
          action: "click",
          commits: true,
          missing: "There are no plans in the list. Set the **Audience** filter back to **All**, or add a plan first.",
        },
      ],
      followUps: ["delete-plan", "edit-plan"],
    },
    {
      id: "delete-plan",
      question: "Delete a plan",
      answer: [
        "Deleting removes the plan for good. If members have already bought it, it is better to turn it off instead: deleting can be refused once payments have been made for the plan, and old memberships lose the plan's name.",
        "Only a full admin can delete a plan. If a sub-admin clicks delete, the page says *Not deleted — Only a full admin can delete this.* and nothing is removed.",
      ],
      steps: [
        "Click the red bin at the end of the plan's row.",
        "Read the message in **DELETE PLAN**.",
        "Click **Delete plan** to confirm, or **Cancel** to keep it.",
      ],
      guide: [
        {
          target: "plans-row-delete",
          title: "Delete",
          body: "Click the red bin at the end of the plan's row.",
          action: "click",
          missing: "There are no plans in the list to delete.",
        },
        {
          target: "plans-delete-confirm",
          title: "Confirm",
          body: "Click **Delete plan**. This cannot be undone. Changed your mind? Click **Cancel**.",
          action: "click",
          commits: true,
        },
      ],
      followUps: ["turn-off-plan", "delete-refused"],
    },
    {
      id: "delete-refused",
      question: "Why can't I delete a plan?",
      answer: [
        "There are two reasons:",
        "- **Members have already paid for it.** The system keeps the payment records linked to the plan, so it refuses the delete and shows an *Error* message. Turn the plan off with its **Status** switch instead.",
        "- **You are a sub-admin.** Deleting is only for full admins, so nothing is removed. Ask an admin, or turn the plan off instead.",
      ],
      followUps: ["turn-off-plan"],
    },
    {
      id: "class-access",
      question: "Choose which classes a plan can book",
      answer: [
        "**Class Access** decides which classes members on a package may book. A member cannot book a class their package does not include, in the app or through the admin booking list.",
        "Plans that only differ in duration (1, 3, 6 months…) form one *package family* and share the same class access. If no class is ticked, the package can book every class.",
        "A **visit package** keeps its own classes, ticked in its own form (**Classes it opens**): this dialog is for the monthly plans.",
        "For the **Beginner** package, the ticked classes are also shown on the public pricing card.",
      ],
      steps: [
        "Click **Class Access** above the list.",
        "Choose the **Package family**.",
        "Tick the classes the package may book. **Select all** ticks every class, **Clear** unticks them all.",
        "Choose another package family and repeat if needed.",
        "Click **Save changes**. Every family is saved at once.",
      ],
      guide: [
        {
          target: "plans-class-access",
          title: "Open Class Access",
          body: "Click **Class Access**.",
          action: "click",
        },
        {
          target: "plans-access-family",
          title: "Pick the package family",
          body: "Choose the package you want to set. *(3 durations)* means the setting applies to three plans at once.",
          missing: "There are no plans yet. Add a membership plan before assigning class access.",
        },
        {
          target: "plans-access-classes",
          title: "Tick the classes",
          body: "Click a class to tick or untick it. A ticked class has a green border.",
          action: "click",
          clickTarget: "plans-access-class",
          missing: "No active classes are available. Add or switch on classes in **Class List** first.",
        },
        {
          target: "plans-access-save",
          title: "Save",
          body: "Click **Save changes**. You see *Class access updated.*",
          action: "click",
          commits: true,
        },
      ],
      followUps: ["class-missing-access", "features", "unsaved-settings"],
    },
    {
      id: "class-missing-access",
      question: "Why is a class missing from Class Access?",
      answer: [
        "The Class Access list only shows classes that are **active**. A class that is switched off in **Class List** does not appear here.",
        "A brand-new class is not added to any package by itself. If a package has classes ticked, open **Class Access** and tick the new class too, or members on that package cannot book it.",
      ],
      followUps: ["class-access"],
    },
    {
      id: "features",
      question: "Change the feature list on the pricing cards",
      answer: [
        "The **Features** are the bullet points on a package's card, like *Unlimited classes*. They are set per category, not per plan: for example every *Adults (All Levels) · Monthly* plan shares one list. The **Visit Pass** categories cover every visit package shown on the pricing page.",
        "Saving applies each list to every matching plan.",
      ],
      steps: [
        "Click **Features** above the list.",
        "Choose the **Plan category**.",
        "Type one feature per line.",
        "Choose another category and repeat if needed.",
        "Click **Save changes**.",
      ],
      guide: [
        {
          target: "plans-features",
          title: "Open Features",
          body: "Click **Features**.",
          action: "click",
        },
        {
          target: "plans-features-category",
          title: "Pick the category",
          body: "Choose which group of plans you are writing for, for example *Kids · Monthly*.",
        },
        {
          target: "plans-features-text",
          title: "Write the features",
          body: "One feature per line. Each line becomes one bullet point on the card.",
        },
        {
          target: "plans-features-save",
          title: "Save",
          body: "Click **Save changes**. You see *Feature templates updated.*",
          action: "click",
          commits: true,
        },
      ],
      followUps: ["class-access", "unsaved-settings"],
    },
    {
      id: "free-trial",
      question: "Set up the free trial packages",
      answer: [
        "A free trial gives a new member a few free classes. It is a **visit package** with price Rp0 that is **Admin only**: the **Visit Packages** card shows one per program (adults and kids), with its credits.",
        "- **Credits** is how many free bookings the trial gives. The system stops the member from booking more, and a cancel more than 4 hours before class gives the credit back. Change it with the pencil.",
        "- The switch turns the trial on or off. Only an active trial can be given out.",
        "The switch saves straight away. Free trials never appear on the public pricing page: staff give them out.",
      ],
      steps: [
        "Find the **Free Trial** row in the **Visit Packages** card above the plan list.",
        "Click its pencil to change the **Credits**, then **Save package**.",
        "Use the switch to turn the trial on or off.",
        "To give a trial to someone, see *Give a plan or free trial to a member*.",
      ],
      guide: [
        {
          target: "plans-visit-packages",
          title: "Visit Packages",
          body: "One row per visit package. The Free Trial rows say **Free** and **Admin only**.",
          missing: "There are no visit packages in the system.",
        },
        {
          target: "plans-visit-edit",
          title: "Change the credits",
          body: "Click the pencil of the Free Trial row, change **Credits** (1 to 20), then click **Save package**.",
          action: "click",
          missing: "There are no visit packages in the system.",
        },
        {
          target: "plans-visit-switch",
          title: "On or off",
          body: "Point at the switch to see *Active — can be sold or granted* or *Inactive*. Clicking it saves straight away.",
          missing: "There are no visit packages in the system.",
        },
      ],
      followUps: ["visit-package", "give-plan"],
    },
    {
      id: "give-plan",
      question: "Give a plan or free trial to a member",
      answer: [
        "This page only sets up the plans. You give a plan to a member on another page:",
        "- **An adult who paid**: open **Members**, open the member, and click **+ Update Membership Status**. You record the payment there and the plan starts.",
        "- **A child, or a free trial**: open the child in **Members**, click the **Family** tab and use **Grant membership** (or the green **+** on the child's row). The Visit Packages card on this page points there too.",
        "- **A visit package for a member who already has a plan**: use the same **Grant** or **Update Membership Status**. A visit package is added next to the monthly plan, never replaces it, and the result says *N credits · valid until …*.",
        "- **A member who uploaded a transfer proof**: open **Memberships → Payments** and click **Verify**.",
      ],
      followUps: ["free-trial", "visit-package", "add-plan"],
    },
    {
      id: "card-color",
      question: "Change a plan's colour on the pricing page",
      answer: [
        "Each package can have its own colour on the public pricing page. It colours the card's border, label and button.",
        "Without a colour of its own, adult plans are green and kids plans are amber.",
      ],
      steps: [
        "Click the pencil of the plan.",
        "In **Card color**, pick a colour, type a 6-digit code like *#8CB097*, or click a round swatch.",
        "**Reset to default** goes back to the normal colour.",
        "Click **Save plan**.",
      ],
      guide: [
        ...OPEN_EDIT_PLAN,
        {
          target: "plans-form-color",
          title: "Card color",
          body: "Pick a colour or click a swatch. A code that is not 6 digits shows a red message and falls back to the default colour.",
        },
        {
          target: "plans-form-save",
          title: "Save",
          body: "Click **Save plan**.",
          action: "click",
          commits: true,
        },
      ],
      followUps: ["edit-plan"],
    },
    {
      id: "whatsapp",
      question: "Change the WhatsApp number members contact",
      answer: [
        "The **WhatsApp** number is the academy number behind the WhatsApp buttons on the website, such as *Join via WhatsApp* on the pricing page.",
      ],
      steps: [
        "Click **WhatsApp** above the list.",
        "Type the number in international form without a leading +, for example *6281234567890*.",
        "Click **Save**.",
      ],
      guide: [
        {
          target: "plans-whatsapp",
          title: "Open WhatsApp",
          body: "Click **WhatsApp**.",
          action: "click",
        },
        {
          target: "plans-whatsapp-number",
          title: "Type the number",
          body: "International form without a leading +, for example *6281234567890*.",
        },
        {
          target: "plans-whatsapp-save",
          title: "Save",
          body: "Click **Save**. You see *WhatsApp number updated.*",
          action: "click",
          commits: true,
        },
      ],
      followUps: ["unsaved-settings"],
    },
    {
      id: "plan-save-error",
      question: "Why won't my plan save?",
      answer: [
        "If you see *Check required fields*, one of these is missing or wrong:",
        "- the **Plan name** is empty",
        "- the **Price (IDR)** is below 0",
        "- a monthly plan has a **Duration (months)** below 1, or not a whole number",
        "In the visit package form the message appears under the field: **Credits** must be 1 to 20, **Valid for** needs 1 to 365 days (or **Unlimited**), and a Rp0 package must be **Admin only**.",
        "If you see *Could not save plan*, the system refused it. The message underneath says why.",
      ],
      followUps: ["add-plan", "visit-package", "edit-plan"],
    },
    {
      id: "unsaved-settings",
      question: "What does \"Discard changes?\" mean?",
      answer: [
        "You changed something in **Features**, **Class Access** or **WhatsApp** and tried to close the window without saving.",
        "- **Keep editing** takes you back so you can click **Save changes**.",
        "- **Discard changes** closes the window and forgets your edits.",
      ],
      followUps: ["class-access", "features"],
    },
    {
      id: "trial-not-listed",
      question: "Why are the free trials and daily passes not in the plan list?",
      answer: [
        "The plan list holds the monthly plans only. Every package counted in credits (the Free Trial, the Daily Pass, an Open Mat Pass…) is in the **Visit Packages** card above it. The Free Trial is **Admin only**: never shown on the public pricing page, only given out by staff.",
      ],
      followUps: ["free-trial", "give-plan"],
    },
    {
      id: "empty-page",
      question: "The plan list is empty",
      answer: [
        "The list says *No plans found* when there is nothing to show:",
        "- **A filter is on**: the **Audience** filter shows only adult or only kids plans. Set it back to **All**.",
        "- **No plans yet**: click **+ Add Plan** to make the first one.",
        "- **Still loading**: grey bars mean the list is still loading. Wait a moment.",
        "Visit packages (the Free Trial, the Daily Pass…) are not part of this list. They are in the **Visit Packages** card above it.",
      ],
      guide: [
        {
          target: "plans-audience-filter",
          title: "Check the filter",
          body: "A filter with a green border is on. Set it back to **All**.",
        },
        {
          target: "plans-add",
          title: "Add a plan",
          body: "No plans at all? Click **+ Add Plan** to make the first one.",
        },
      ],
      followUps: ["add-plan", "trial-not-listed"],
    },
  ],
};

export default MEMBERSHIP_PLANS_HELP;
