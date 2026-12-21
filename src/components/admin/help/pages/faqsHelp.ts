import { PAGE_TOUR_ID, type PageHelp } from "../adminHelpTypes";

const NO_FAQ = "There are no FAQs in the list yet (or the search and category filter hide them all). Add one with **+ Add FAQ** first.";

const FAQS_HELP: PageHelp = {
  path: "/admin/content/faqs",
  slug: "faqs",
  title: "FAQs",
  section: "WEBSITE",
  order: 5,
  summary: "Write the frequently asked questions and choose which ones the homepage FAQ section shows.",
  intro:
    "Hi! This is the **FAQs** page. Here you write the questions visitors often ask, with their answers, and choose which ones appear on the homepage. What would you like to do?",
  menu: [PAGE_TOUR_ID, "add", "feature", "reorder", "active", "edit", "delete", "not-on-homepage"],
  sourceFiles: ["src/pages/admin/content/FAQsManager.tsx"],
  topics: [
    {
      id: PAGE_TOUR_ID,
      question: "What is this page? (quick tour)",
      answer: [
        "**FAQs** holds every question and answer for the FAQ section on the homepage. There is no separate FAQ page: the homepage section is the only place visitors see them.",
        "The tour points out each part of the page and what it is for.",
      ],
      guide: [
        {
          target: "faqs-add",
          title: "Add a question",
          body: "Opens a form to write a new question and its answer.",
        },
        {
          target: "faqs-feature-all",
          title: "Feature All",
          body: "Puts every FAQ on the homepage at once. When all are already featured it reads **Unfeature All** and takes them all off.",
        },
        {
          target: "faqs-search",
          title: "Search",
          body: "Finds a question by any word in the question or the answer.",
        },
        {
          target: "faqs-category-filter",
          title: "Category filter",
          body: "Show only one category, such as Membership or Training. The number is how many FAQs it has.",
        },
        {
          target: "faqs-bulk",
          title: "Select and delete many",
          body: "Use **Select All Filtered**, **Clear Selection** and **Delete Selected** to remove several FAQs at once.",
        },
        {
          target: "faqs-list",
          title: "The questions",
          body: "One row per question, in display order. Labels show the category, **★ Featured** (on the homepage), **Inactive** (hidden) and the order number (#).",
        },
        {
          target: "faqs-star",
          title: "Row buttons",
          body: "Each row has a star (homepage on/off), a switch (active on/off), a pencil to edit and a bin to delete. Drag a row by its handle to move it.",
          missing: NO_FAQ,
        },
      ],
      followUps: ["add", "feature", "not-on-homepage"],
    },
    {
      id: "add",
      question: "Add a new question",
      answer: [
        "Write the question and the answer, pick a category, and save. A new FAQ does **not** appear on the homepage until you star it.",
      ],
      steps: [
        "Click **+ Add FAQ** at the top right.",
        "Type the **Question** and the **Answer**.",
        "Pick a **Category** (or make a new one with the tag button).",
        "Leave **Display Order** as it is to put it last, or type a smaller number.",
        "Leave **Active** on.",
        "Click **Save FAQ**. A message says *FAQ created*.",
        "Click the star on its row to put it on the homepage.",
      ],
      guide: [
        {
          target: "faqs-add",
          title: "Add FAQ",
          body: "Click **+ Add FAQ**.",
          action: "click",
        },
        {
          target: "faqs-form-question",
          title: "Question",
          body: "The question as a visitor would ask it. At least 5 characters.",
        },
        {
          target: "faqs-form-answer",
          title: "Answer",
          body: "The answer. At least 10 characters.",
        },
        {
          target: "faqs-form-category",
          title: "Category",
          body: "Choose a category. On the homepage the questions are grouped by it.",
        },
        {
          target: "faqs-form-order",
          title: "Display order",
          body: "Lower numbers come first. A new FAQ is given the next number, so it goes to the end.",
        },
        {
          target: "faqs-form-active",
          title: "Active",
          body: "On = the FAQ can be shown to visitors. Off = kept here but hidden.",
        },
        {
          target: "faqs-save",
          title: "Save",
          body: "Click **Save FAQ**. Then click the star on its row to show it on the homepage.",
          action: "click",
          commits: true,
        },
      ],
      followUps: ["feature", "save-error", "new-category"],
    },
    {
      id: "save-error",
      question: "Why won't my FAQ save?",
      answer: [
        "The form shows a red line under the field to fix:",
        "- *Question must be at least 5 characters*",
        "- *Answer must be at least 10 characters*",
        "If you see *Couldn't save the FAQ*, the connection dropped or your account is not allowed to edit FAQs. Try again, or ask a full admin. If it says *We didn't hear back, so it may have gone through*, check the list before trying again.",
      ],
      followUps: ["add", "edit"],
    },
    {
      id: "new-category",
      question: "Make a new category",
      answer: [
        "The category list starts with General, Membership, Training, Schedule, Equipment and Other, plus any category already in use. You can add your own.",
      ],
      steps: [
        "In the FAQ form, click the tag button next to **Category**.",
        "Type the new name.",
        "Click **Set**, then save the FAQ.",
      ],
      guide: [
        {
          target: "faqs-add",
          title: "Open the form",
          body: "Click **+ Add FAQ** (or edit an existing one).",
          action: "click",
        },
        {
          target: "faqs-new-category",
          title: "New category",
          body: "Click the tag button, type the name and click **Set**. The category is saved with the FAQ.",
          action: "click",
        },
      ],
      followUps: ["add"],
    },
    {
      id: "feature",
      question: "Put a question on the homepage",
      answer: [
        "The homepage FAQ section only shows questions that are **starred** (featured) **and** **Active**.",
        "A starred question has a yellow star and a **★ Featured** label.",
      ],
      steps: [
        "Find the question in the list.",
        "Click the star on its row. A message says *Featured on homepage*.",
        "Click the star again to take it off (*Removed from homepage*).",
      ],
      guide: [
        {
          target: "faqs-star",
          title: "Click the star",
          body: "Grey star = not on the homepage. Click it to feature the question; it turns yellow.",
          action: "click",
          commits: true,
          missing: NO_FAQ,
        },
      ],
      followUps: ["feature-all", "not-on-homepage", "reorder"],
    },
    {
      id: "feature-all",
      question: "Put every question on the homepage at once",
      answer: [
        "**Feature All** at the top stars every FAQ in one click. When every FAQ is already starred, the button reads **Unfeature All** and takes them all off the homepage.",
        "Inactive FAQs get the star too, but they still stay hidden until you switch them on.",
      ],
      guide: [
        {
          target: "faqs-feature-all",
          title: "Feature All",
          body: "Click to star every FAQ (or **Unfeature All** to remove every star).",
          action: "click",
          commits: true,
        },
      ],
      followUps: ["feature"],
    },
    {
      id: "reorder",
      question: "Change the order of the questions",
      answer: [
        "Drag a row by the dotted handle and drop it on the row where it should go. A message says *Order updated*. The homepage shows the questions in this order.",
        "This works the same whether a search or category filter is on or not — dragging always reorders against the full question list, never just the rows a filter happens to show.",
        "You can also type a number in **Display Order** in the edit form: lower numbers come first.",
      ],
      guide: [
        {
          target: "faqs-drag",
          title: "Drag the row",
          body: "Press on the dotted handle (or anywhere on the row), drag it up or down and drop it on another row. The new order saves by itself.",
          missing: NO_FAQ,
        },
      ],
      followUps: ["feature"],
    },
    {
      id: "active",
      question: "Hide a question without deleting it",
      answer: [
        "Use the switch on the row. Off = the FAQ gets a red **Inactive** label and is hidden from the homepage, even if it is starred. A message says *FAQ deactivated* (or *FAQ activated* when you switch it back on).",
      ],
      guide: [
        {
          target: "faqs-active",
          title: "Active switch",
          body: "Click to switch the FAQ off (hidden) or on (can be shown). It saves straight away.",
          action: "click",
          commits: true,
          missing: NO_FAQ,
        },
      ],
      followUps: ["delete", "not-on-homepage"],
    },
    {
      id: "edit",
      question: "Edit a question",
      answer: ["You can change the question, the answer, the category or the order at any time."],
      steps: [
        "Click the pencil on the row.",
        "Change what you need in the **EDIT FAQ** form.",
        "Click **Save FAQ**. A message says *FAQ updated*.",
      ],
      guide: [
        {
          target: "faqs-edit",
          title: "Edit",
          body: "Click the pencil on the row you want to change.",
          action: "click",
          missing: NO_FAQ,
        },
        {
          target: "faqs-form-answer",
          title: "Change the text",
          body: "Change the question, answer or any other field.",
        },
        {
          target: "faqs-save",
          title: "Save",
          body: "Click **Save FAQ**. Changed your mind? Click **Cancel**.",
          action: "click",
          commits: true,
        },
      ],
      followUps: ["save-error", "reorder"],
    },
    {
      id: "delete",
      question: "Delete a question",
      answer: [
        "Deleting removes the FAQ for good. If you only want to hide it for now, switch it off instead.",
      ],
      steps: ["Click the red bin on the row.", "In **DELETE FAQ**, click **Delete**."],
      guide: [
        {
          target: "faqs-delete",
          title: "Delete",
          body: "Click the red bin.",
          action: "click",
          missing: NO_FAQ,
        },
        {
          target: "faqs-delete-confirm",
          title: "Confirm",
          body: "*This action cannot be undone.* Click **Delete** to remove it, or **Cancel**.",
          action: "click",
          commits: true,
        },
      ],
      followUps: ["delete-many", "cant-delete", "active"],
    },
    {
      id: "delete-many",
      question: "Delete several questions at once",
      answer: ["Tick the FAQs you want to remove, then delete them together."],
      steps: [
        "Tick the square box at the left of each row (or click **Select All Filtered** to tick every row the search and filter show).",
        "Click **Delete Selected**.",
        "In **DELETE FAQS**, click **Delete**. This cannot be undone.",
      ],
      guide: [
        {
          target: "faqs-list",
          title: "Tick the rows",
          body: "Tick the square box at the left of each FAQ you want to remove.",
        },
        {
          target: "faqs-bulk",
          title: "Delete Selected",
          body: "Click **Delete Selected**, then **Delete** in the box that opens. **Clear Selection** unticks everything.",
          action: "click",
          commits: true,
        },
      ],
      followUps: ["delete", "cant-delete"],
    },
    {
      id: "cant-delete",
      question: "Why does a question stay after I delete it?",
      answer: [
        "Only a full admin can delete. A sub-admin account can add, edit, star and switch off FAQs. If a sub-admin clicks delete, the page says *Not deleted — Only a full admin can delete this.* and nothing is removed.",
        "This is on purpose: a mistaken edit can be fixed, a deletion cannot. Switch the FAQ off to hide it, or ask a full admin to delete it.",
      ],
      followUps: ["active", "delete"],
    },
    {
      id: "not-on-homepage",
      question: "Why isn't a question showing on the homepage?",
      answer: [
        "A question shows on the homepage only when all of these are true:",
        "- it has a yellow star (**★ Featured**)",
        "- its switch is on (no red **Inactive** label)",
        "- the FAQ section itself is switched on in **Content → Homepage**",
        "If **no** question is starred, the whole FAQ section disappears from the homepage.",
        "Changes reach visitors within a few minutes. Someone who already has the page open sees them after reloading it.",
      ],
      followUps: ["feature", "active"],
    },
    {
      id: "empty-page",
      question: "The page shows no FAQs",
      answer: [
        "The list says *No FAQs found* when nothing matches:",
        "- **A search or filter is on**: clear the search box and set the category back to **All Categories**. A filter that is on has a green border.",
        "- **Nothing added yet**: click **+ Add FAQ** to write the first one.",
        "- **Still loading**: grey boxes mean the list is loading. Wait a moment, or click refresh.",
      ],
      guide: [
        {
          target: "faqs-search",
          title: "Clear the search",
          body: "Empty this box if something is typed in it.",
        },
        {
          target: "faqs-category-filter",
          title: "Check the filter",
          body: "Set it back to **All Categories**.",
        },
        {
          target: "faqs-refresh",
          title: "Refresh",
          body: "Still empty? Click refresh to load the latest list.",
        },
        {
          target: "faqs-add",
          title: "Add the first one",
          body: "No FAQs at all? Click **+ Add FAQ**.",
        },
      ],
      followUps: ["add"],
    },
  ],
};

export default FAQS_HELP;
