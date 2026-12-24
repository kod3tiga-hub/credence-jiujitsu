import { PAGE_TOUR_ID, type GuideStep, type PageHelp } from "../adminHelpTypes";

/** Opens the Add Class form. */
const OPEN_ADD_CLASS: GuideStep[] = [
  {
    target: "class-list-add",
    title: "Add Class",
    body: "Click **+ Add Class** at the top right. The **ADD CLASS** form opens on the **Basic Info** tab.",
    action: "click",
  },
];

/** Opens the Edit Class form of the first class in the list. */
const OPEN_EDIT_CLASS: GuideStep[] = [
  {
    target: "class-list-table",
    title: "Find the class",
    body: "Every class is one row. Use the search box above the list if it is long.",
    missing: "There are no classes yet. Click **+ Add Class** to make the first one.",
  },
  {
    target: "class-list-row-edit",
    title: "Edit the class",
    body: "Click the pencil at the end of the class's row. The **EDIT CLASS** form opens.",
    action: "click",
    missing: "There is no class to edit here. Clear the search box and set the filter back to **All**.",
  },
];

const CLASS_LIST_HELP: PageHelp = {
  path: "/admin/classes/list",
  slug: "class-list",
  title: "Class List",
  section: "SETUP",
  order: 1,
  summary: "Add and edit the academy's classes: name, category, level, length, capacity, photos and the text on the class page.",
  intro:
    "Hi! This is the **Class List** page. Here you set up each class the academy teaches: its name, who it is for, how long it is, how many people fit, and its photos and description. What would you like to do?",
  menu: [PAGE_TOUR_ID, "add-class", "edit-class", "class-photo", "capacity", "turn-off-class", "delete-class", "empty-page"],
  sourceFiles: ["src/pages/admin/classes/ClassesList.tsx"],
  topics: [
    {
      id: PAGE_TOUR_ID,
      question: "What is this page? (quick tour)",
      answer: [
        "**Class List** holds every class the academy teaches, such as Adults Gi or Kids BJJ. A class here is the *kind* of class; the days and times it runs are set in **Schedule**.",
        "What you set here shows on the website: the homepage class cards, the class's own page and the timetable. The tour points out each part of the page.",
      ],
      guide: [
        {
          target: "class-list-capacity-switch",
          title: "Capacity limits",
          body: "On: each class can only be booked up to its **Max Capacity**. Off: every class can be booked without a limit. Only a full admin sees this switch.",
          missing: "This switch is only shown to a full admin.",
        },
        {
          target: "class-list-add",
          title: "Add Class",
          body: "Makes a new class.",
        },
        {
          target: "class-list-search",
          title: "Search",
          body: "Find a class by its name.",
        },
        {
          target: "class-list-category-filter",
          title: "Category filter",
          body: "Show all classes, or only **Adults**, **Kids** or **Open** classes. It has a green border while it is on.",
        },
        {
          target: "class-list-table",
          title: "The class list",
          body: "Each class with its photo, category, level, length, capacity, how many weekly **Slots** it has in the schedule, and whether it is active. Click a column title to sort by it.",
          missing: "No class matches the search or filter, so the list is empty.",
        },
        {
          target: "class-list-row-edit",
          title: "Edit and delete",
          body: "The pencil opens the class's form; the red bin deletes the class.",
          missing: "There are no classes in the list yet.",
        },
      ],
      followUps: ["add-class", "capacity", "slots"],
    },
    {
      id: "add-class",
      question: "Add a new class",
      answer: [
        "A new class gets its own page on the website and can be put on the timetable. It is not on the timetable yet: after saving, add its days and times in **Schedule**.",
      ],
      steps: [
        "Click **+ Add Class**.",
        "Type the **Class Name**.",
        "Choose the **Category** and **Skill Level**, and fill in **Duration (min)** and **Max Capacity**.",
        "Add a **Short Description** and leave **Active** on.",
        "Optional: add photos on **Content & Image** and lists on **Learn / Bring**.",
        "Click **Add Class** at the bottom.",
      ],
      guide: [
        ...OPEN_ADD_CLASS,
        {
          target: "class-list-form-name",
          title: "Class Name",
          body: "The name members see, for example *Adults No-Gi*. It needs at least 2 characters. The web address (**URL Slug**) is made from it by itself.",
        },
        {
          target: "class-list-form-category",
          title: "Category",
          body: "**Adults**, **Kids** or **Open**. It decides the group the class belongs to on the website and its default colour.",
        },
        {
          target: "class-list-form-level",
          title: "Skill Level",
          body: "**Beginner**, **All Levels**, **Intermediate** or **Advanced**. It is shown on the class page.",
        },
        {
          target: "class-list-form-capacity",
          title: "Max Capacity",
          body: "How many people can book one session. Type **0** for no limit.",
        },
        {
          target: "class-list-form-who-can-join",
          title: "Who can join",
          body: "Set **Age from**, **Age to** and **Gender** to decide who may book this class, by their age on the class date. Leave an age empty for no limit. Members see it on the class page, the schedule and when they book.",
        },
        {
          target: "class-list-form-active",
          title: "Active",
          body: "Leave it on so the class is visible and can be booked.",
        },
        {
          target: "class-list-form-save",
          title: "Save",
          body: "Click **Add Class**. You see *Class Added* and the class appears in the list.",
          action: "click",
          commits: true,
        },
      ],
      followUps: ["after-add", "save-fails", "class-photo", "card-colors"],
    },
    {
      id: "after-add",
      question: "I added a class. Why can't members book it?",
      answer: [
        "Adding a class does not put it on the timetable. Check these:",
        "- **No sessions yet**: the **Slots** column shows *0*. Add the class's days and times in **Schedule**.",
        "- **Not in the members' plans**: if a membership package has a list of classes it may book, the new class is not on it. Tick it in **Memberships → Plans → Class Access**.",
        "- **Switched off**: the **Status** switch is off.",
      ],
      followUps: ["slots", "turn-off-class"],
    },
    {
      id: "edit-class",
      question: "Change a class's details",
      answer: [
        "Everything about a class can be changed. The new details show on the website as soon as you save.",
        "Category and level can also be changed straight in the list: pick a new value in the row's **Category** or **Level** box and it is saved at once.",
      ],
      steps: [
        "Click the pencil at the end of the class's row.",
        "Change what you need on any of the three tabs.",
        "Click **Save Changes**.",
      ],
      guide: [
        ...OPEN_EDIT_CLASS,
        {
          target: "class-list-form-tabs",
          title: "Three tabs",
          body: "**Basic Info** (name, category, level, length, capacity, colours), **Content & Image** (photos and the long description) and **Learn / Bring** (the two lists on the class page).",
        },
        {
          target: "class-list-form-save",
          title: "Save",
          body: "Click **Save Changes**. You see *Class Updated*.",
          action: "click",
          commits: true,
        },
      ],
      followUps: ["quick-change", "save-fails", "class-photo"],
    },
    {
      id: "quick-change",
      question: "Change the category or level without opening the form",
      answer: [
        "Each row has a **Category** box and a **Level** box. Pick a new value and it is saved straight away: you see *Category updated* or *Level updated*.",
      ],
      guide: [
        {
          target: "class-list-row-category",
          title: "Category",
          body: "Click and pick **Adults**, **Kids** or **Open**. It saves at once.",
          missing: "There are no classes in the list yet.",
        },
        {
          target: "class-list-row-level",
          title: "Level",
          body: "Click and pick the level. It saves at once.",
          missing: "There are no classes in the list yet.",
        },
      ],
      followUps: ["edit-class"],
    },
    {
      id: "class-photo",
      question: "Add or change a class photo",
      answer: [
        "A class has two photos, each cut to its own shape after you pick it:",
        "- **Card Image · 4:5** (tall): the class card on the homepage and the small picture in this list.",
        "- **Wide Image · 16:9** (wide): the banner on the class's own page. Without it the card image is used.",
        "The copy button next to **Upload Image** reuses the other photo and lets you cut it to this shape. The photo is kept when you save the class.",
      ],
      steps: [
        "Click the pencil of the class.",
        "Open the **Content & Image** tab.",
        "Click **Upload Image** under the photo you want and choose a file. In the **CROP PHOTO** window, drag the frame (or its corners and sides) over the part to keep and click **Crop & save**.",
        "Click **Save Changes**.",
      ],
      guide: [
        ...OPEN_EDIT_CLASS,
        {
          target: "class-list-form-tabs",
          title: "Content & Image",
          body: "Click **Content & Image** (on a phone, pick it from the dropdown).",
          action: "click",
        },
        {
          target: "class-list-card-image",
          title: "Card Image",
          body: "Click **Upload Image** and choose a photo. The **CROP PHOTO** window opens with a tall frame: drag it over the part to keep and click **Crop & save**. The red ✕ on the picture removes it.",
        },
        {
          target: "class-list-wide-image",
          title: "Wide Image",
          body: "The same for the banner on the class page, with a wide frame.",
        },
        {
          target: "class-list-form-save",
          title: "Save",
          body: "Click **Save Changes**. A new photo is only kept once you save.",
          action: "click",
          commits: true,
        },
      ],
      followUps: ["edit-class"],
    },
    {
      id: "learn-bring",
      question: "Edit \"What You'll Learn\" and \"What to Bring\"",
      answer: [
        "These two lists appear on the class's own page. Add one item at a time and remove one with its red ✕.",
      ],
      steps: [
        "Click the pencil of the class.",
        "Open the **Learn / Bring** tab.",
        "Type an item and press Enter or click **+**.",
        "Click **Save Changes**.",
      ],
      guide: [
        ...OPEN_EDIT_CLASS,
        {
          target: "class-list-form-tabs",
          title: "Learn / Bring",
          body: "Click **Learn / Bring** (on a phone, pick it from the dropdown).",
          action: "click",
        },
        {
          target: "class-list-learn",
          title: "What You'll Learn",
          body: "Type an item, for example *Guard passing techniques*, and press Enter.",
        },
        {
          target: "class-list-bring",
          title: "What to Bring",
          body: "The same for what members should bring, for example *Gi/Kimono, mouthguard*.",
        },
        {
          target: "class-list-form-save",
          title: "Save",
          body: "Click **Save Changes**.",
          action: "click",
          commits: true,
        },
      ],
      followUps: ["edit-class"],
    },
    {
      id: "card-colors",
      question: "Change a class's colour",
      answer: [
        "The **Card Colors** are the dot and the edge colour of the class on the timetable and in this list. Leave both empty to use the automatic colour for the category.",
        "**Apply Suggested** fills in the automatic colour, **Reset** empties both again. The **Preview** shows the result.",
      ],
      guide: [
        ...OPEN_EDIT_CLASS,
        {
          target: "class-list-form-colors",
          title: "Card Colors",
          body: "Pick a **Dot Color** and a **Border Color**, or type a code like *#22c55e*.",
        },
        {
          target: "class-list-form-save",
          title: "Save",
          body: "Click **Save Changes**.",
          action: "click",
          commits: true,
        },
      ],
      followUps: ["edit-class"],
    },
    {
      id: "capacity",
      question: "Set how many people fit in a class",
      answer: [
        "**Max Capacity** is how many people can book one session of the class. Type **0** for no limit; the list then shows *Unlimited*.",
        "When a session is full, members see **Class Full** and cannot book. Staff can still book extra members from **Bookings** after ticking the warning.",
      ],
      steps: [
        "Click the pencil of the class.",
        "Change **Max Capacity** on the **Basic Info** tab.",
        "Click **Save Changes**.",
      ],
      guide: [
        ...OPEN_EDIT_CLASS,
        {
          target: "class-list-form-capacity",
          title: "Max Capacity",
          body: "Type the number of people per session, or 0 for no limit.",
        },
        {
          target: "class-list-form-save",
          title: "Save",
          body: "Click **Save Changes**.",
          action: "click",
          commits: true,
        },
      ],
      followUps: ["capacity-limits", "edit-class"],
    },
    {
      id: "capacity-limits",
      question: "What does the Capacity limits switch do?",
      answer: [
        "It turns every class's limit on or off at once, for example for an open week when everyone may come.",
        "- **On** (normal): each class can be booked up to its **Max Capacity**.",
        "- **Off**: every class can be booked without a limit. Each class keeps its number, and the list shows *Unlimited (20 when on)*. A yellow note at the top of the page reminds you it is off.",
        "The switch saves the moment you click it. Only a full admin sees it.",
      ],
      guide: [
        {
          target: "class-list-capacity-switch",
          title: "Capacity limits",
          body: "Click to turn the limits on or off. You see *Capacity limits on* or *Capacity limits off*.",
          action: "click",
          commits: true,
          missing: "This switch is only shown to a full admin.",
        },
      ],
      followUps: ["capacity"],
    },
    {
      id: "turn-off-class",
      question: "Hide a class without deleting it",
      answer: [
        "Switch the class off with the **Status** switch in its row. It saves at once. An inactive class is hidden from the website and cannot be chosen in **Memberships → Plans → Class Access**, but its history stays.",
        "This is the safe choice when a class stops for a while. Switch it back on at any time.",
      ],
      guide: [
        {
          target: "class-list-row-status",
          title: "Status",
          body: "Click the switch to turn the class off or on. The change is saved straight away.",
          action: "click",
          commits: true,
          missing: "There are no classes in the list yet.",
        },
      ],
      followUps: ["delete-class"],
    },
    {
      id: "delete-class",
      question: "Delete a class",
      answer: [
        "Deleting a class also deletes all its sessions in the schedule. Upcoming bookings for those sessions are cancelled and the members are notified. Past bookings and coach check-ins are kept.",
        "If the class may come back, switch it off instead. Only a full admin can delete. If a sub-admin clicks delete, the page says *Not deleted — Only a full admin can delete this.* and nothing is removed.",
      ],
      steps: [
        "Click the red bin at the end of the class's row.",
        "Read the warning in **DELETE CLASS**.",
        "Click **Delete** to confirm, or **Cancel** to keep it.",
      ],
      guide: [
        {
          target: "class-list-row-delete",
          title: "Delete",
          body: "Click the red bin, read the warning, then click **Delete**. This cannot be undone.",
          action: "click",
          commits: true,
          missing: "There are no classes in the list to delete.",
        },
      ],
      followUps: ["turn-off-class"],
    },
    {
      id: "save-fails",
      question: "Why won't my class save?",
      answer: [
        "The form checks a few things on the **Basic Info** tab. If one is wrong, nothing is saved and a red message appears under the field:",
        "- *Class name must be at least 2 characters*",
        "- *Duration must be a positive number*",
        "- *Capacity must be 0 or more*",
        "If you were on another tab when you clicked save, go back to **Basic Info** to see the message.",
        "A red *Error* message after saving means the system refused the change; the text says why.",
      ],
      followUps: ["add-class", "edit-class"],
    },
    {
      id: "slots",
      question: "What does the Slots column mean?",
      answer: [
        "**Slots** is how many times a week the class runs on the regular schedule. *0* means it is not on the timetable yet. One-off special classes are not counted.",
        "You add or move sessions in **Schedule**, not here.",
      ],
      followUps: ["after-add"],
    },
    {
      id: "order",
      question: "How do I change the order of the classes?",
      answer: [
        "This list follows the academy's saved order. You cannot drag classes here, but you can click a column title (**Name**, **Level**, **Duration**, **Capacity**, **Slots**, **Status**) to sort the list for yourself.",
        "To choose which class cards show on the homepage and in what order, use **Content → Homepage**, section **Classes**.",
      ],
      followUps: ["edit-class"],
    },
    {
      id: "empty-page",
      question: "The class list is empty",
      answer: [
        "*No classes found* means nothing matches what you chose:",
        "- **A search is typed**: clear the search box.",
        "- **A filter is on**: the category filter has a green border. Set it back to **All**.",
        "- **No classes yet**: click **+ Add Class** to make the first one.",
        "- **Still loading**: grey bars mean the list is still loading. Wait a moment.",
      ],
      guide: [
        {
          target: "class-list-search",
          title: "Clear the search",
          body: "Empty this box.",
        },
        {
          target: "class-list-category-filter",
          title: "Check the filter",
          body: "Set it back to **All**.",
        },
        {
          target: "class-list-add",
          title: "Add a class",
          body: "No classes at all? Click **+ Add Class**.",
        },
      ],
      followUps: ["add-class"],
    },
  ],
};

export default CLASS_LIST_HELP;
