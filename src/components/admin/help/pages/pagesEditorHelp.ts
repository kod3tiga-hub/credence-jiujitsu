import { PAGE_TOUR_ID, type GuideStep, type PageHelp } from "../adminHelpTypes";

/** Most walkthroughs start by opening a page, then one of its sections. */
const OPEN_A_SECTION: GuideStep[] = [
  {
    target: "pages-page-list",
    title: "Pick a page",
    body: "Every public page you can edit. Click the page you want. Its sections open underneath and the first one is selected.",
    action: "click",
    clickTarget: "pages-page",
  },
  {
    target: "pages-section-list",
    title: "Pick a section",
    body: "The parts of this page, top to bottom. Click the section you want to change.",
    action: "click",
    clickTarget: "pages-section",
    missing: "The page's section list is closed. Click the page name again to open it (clicking an open page closes it).",
  },
];

const PAGES_EDITOR_HELP: PageHelp = {
  path: "/admin/content/pages",
  slug: "pages",
  title: "Pages",
  section: "WEBSITE",
  order: 2,
  summary: "Change the text and photos of the other public pages (About, Pricing, Coaches, Locations, legal pages, …) with a live preview.",
  intro:
    "Hi! This is the **Pages** editor. Here you change the words and photos of the public pages other than the homepage, such as About, Pricing, Coaches and the legal pages. What would you like to do?",
  menu: [PAGE_TOUR_ID, "edit-text", "activate-in-preview", "edit-list", "change-image", "hide-section", "save", "unsaved"],
  sourceFiles: ["src/pages/admin/content/PagesManager.tsx"],
  topics: [
    {
      id: PAGE_TOUR_ID,
      question: "What is this page? (quick tour)",
      answer: [
        "**Pages** edits the content of every public page except the homepage (which has its own **Homepage Editor**). Each page is split into sections, such as its top banner (hero), its main text and its closing call to action.",
        "You pick a page, pick a section, change it with a live preview, and click **Save Changes**. The tour points out each part.",
      ],
      guide: [
        {
          target: "pages-search",
          title: "Search pages",
          body: "Type part of a page name to shorten the list.",
        },
        {
          target: "pages-page-list",
          title: "The pages",
          body: "Every page you can edit, with how many sections it has. Click one to open its sections.",
          action: "click",
          clickTarget: "pages-page",
        },
        {
          target: "pages-home-editor",
          title: "Homepage Editor",
          body: "The homepage is not in this list. This button takes you to its own editor.",
        },
        {
          target: "pages-section-head",
          title: "The section you are editing",
          body: "Its name, whether it is **Published** or a **Draft**, and which page it belongs to. **Open live page** opens that page in a new tab.",
          missing: "No section is picked yet. Click a page on the left, then one of its sections.",
        },
        {
          target: "pages-preview",
          title: "Live preview",
          body: "The real page, shrunk to fit. The section you are editing has a green outline. Double-click any other part to edit that section instead.",
          missing: "No section is picked yet, so there is no preview. Pick a page and a section first.",
        },
        {
          target: "pages-settings",
          title: "Section settings",
          body: "The section's name and the **Published** switch that shows or hides it on the live page.",
          missing: "Pick a page and a section first.",
        },
        {
          target: "pages-content",
          title: "Content",
          body: "Every field of the section: headings, text, links, photos and lists.",
          missing: "Pick a page and a section first.",
        },
        {
          target: "pages-save-state",
          title: "Save status",
          body: "Shows *No changes yet*, *Saving…*, *Saved* or *Save failed*, and when you last saved.",
        },
        {
          target: "pages-save",
          title: "Save Changes",
          body: "Saves the section you are editing to the live page. The same button is at the bottom of the form.",
        },
      ],
      followUps: ["edit-text", "activate-in-preview", "save"],
    },
    {
      id: "edit-text",
      question: "Change the text of a page",
      answer: ["Pick the page and the section, change the fields, and save."],
      steps: [
        "Click the page on the left (for example **About**).",
        "Click the section under it.",
        "Change the fields under **Content**. The preview follows what you type.",
        "Click **Save Changes**. You see *Saved — Content updated successfully.*",
      ],
      guide: [
        ...OPEN_A_SECTION,
        {
          target: "pages-content",
          title: "Change the fields",
          body: "Type the new text. Clicking a text field also lights up the matching text in the preview.",
        },
        {
          target: "pages-save",
          title: "Save",
          body: "Click **Save Changes**.",
          action: "click",
          commits: true,
        },
      ],
      followUps: ["edit-in-preview", "save", "not-on-site"],
    },
    {
      id: "activate-in-preview",
      question: "Pick a section by double-clicking the preview",
      answer: [
        "You do not have to find the section in the list. In the preview, point at any part of the page: it gets a dashed outline. **Double-click** it and the editor switches to that section.",
        "If you double-click on a piece of text, that text is also ready to type in straight away.",
        "The section you are editing always has a solid green outline, and picking a section scrolls the preview to it.",
      ],
      guide: [
        ...OPEN_A_SECTION,
        {
          target: "pages-preview",
          title: "Double-click a part of the page",
          body: "Point at a part of the page until it gets a dashed outline, then double-click it. The form below switches to that section.",
        },
        {
          target: "pages-section-head",
          title: "Check which section is open",
          body: "The name here changes to the section you double-clicked.",
        },
      ],
      followUps: ["edit-in-preview", "edit-text"],
    },
    {
      id: "edit-in-preview",
      question: "Type straight into the preview",
      answer: [
        "Text of the section you are editing can be changed right in the preview:",
        "- Click the text (it has a green outline when you point at it) and type.",
        "- Press **Enter** or click somewhere else to finish. The text is copied into the form at that moment.",
        "- **Escape** also finishes, but keeps what you typed.",
        "Text of other sections cannot be typed into until you double-click that section. Rows of a list (values, steps, policy clauses) can be edited this way too; adding or removing rows is done in the form.",
        "It is still a draft until you click **Save Changes**.",
      ],
      guide: [
        ...OPEN_A_SECTION,
        {
          target: "pages-preview",
          title: "Click the text",
          body: "Click the text inside the outlined section, type, then press **Enter**.",
        },
        {
          target: "pages-save",
          title: "Save",
          body: "Click **Save Changes** to publish it.",
          action: "click",
          commits: true,
        },
      ],
      followUps: ["activate-in-preview", "cant-edit-text", "save"],
    },
    {
      id: "cant-edit-text",
      question: "Why can't I type into some text in the preview?",
      answer: [
        "- **It belongs to another section.** Only the section you are editing can be typed into. Double-click it first.",
        "- **It comes from another page.** Class names, coach profiles, prices, gallery photos and testimonials are edited in their own menus (Classes, Coaches, Memberships, Gallery, Testimonials).",
        "- **It is part of a list you cannot type into.** Change it in the list under **Content** instead.",
        "Links and buttons in the preview never open when you click them.",
      ],
      followUps: ["activate-in-preview", "edit-list"],
    },
    {
      id: "edit-list",
      question: "Add, change or remove items in a list",
      answer: [
        "Some sections hold a list, for example the values on Core Values, the steps of How to Purchase on Pricing, or the clauses of a policy. They appear under **Content** as a box of rows (**Items**, **Categories** or **Sections**).",
        "- Click a row to open it and change its fields. Click it again to close it.",
        "- The red bin on a row removes it.",
        "- **Add Item** adds an empty row at the end, with the same fields as the first row.",
        "Simple lists of words have their own rows with a bin each and an **Add Item** button. Click **Save Changes** when you are done.",
      ],
      guide: [
        ...OPEN_A_SECTION,
        {
          target: "pages-list-item",
          title: "Open a row",
          body: "Click a row to open it and change its fields. The bin on the right removes it.",
          action: "click",
          missing: "This section has no list. Try another section, for example **How to Purchase** on the **Pricing** page.",
        },
        {
          target: "pages-list-add",
          title: "Add Item",
          body: "Adds a new empty row at the end of the list.",
          missing: "This section has no list.",
        },
        {
          target: "pages-save",
          title: "Save",
          body: "Click **Save Changes**.",
          action: "click",
          commits: true,
        },
      ],
      followUps: ["edit-in-preview", "save"],
    },
    {
      id: "change-image",
      question: "Change a photo (hero or call to action)",
      answer: [
        "Photo fields show a small preview, an **Upload image** bar (it says **Replace** when there is a photo) and a red ✕.",
        "After you pick a photo, the **CROP PHOTO** window opens. Top banner (hero, background, cover) photos and the photos of the **Call To Action** section get a fixed wide frame, because they fill the full width of the page. Other photos start on **Free** (the whole photo); click a shape such as **1:1** or **16:9** to trim it to that shape. Drag the frame to move it, or a corner or side to resize it. The photo is uploaded when you click **Crop & save**.",
        "The ✕ only empties the field. Click **Save Changes** to publish the new photo (or no photo).",
      ],
      steps: [
        "Open the page and the section, for example **Call To Action**.",
        "Click **Upload image** / **Replace** under the photo field (for the call to action it is **Image Url**), or drop a photo on the bar.",
        "Drag the frame over the part to keep and click **Crop & save**.",
        "Click **Save Changes**.",
      ],
      guide: [
        ...OPEN_A_SECTION,
        {
          target: "pages-image",
          title: "The photo field",
          body: "Click **Upload image** / **Replace**, or drop a photo on the bar. In the **CROP PHOTO** window, drag the frame over the part to keep and click **Crop & save**. The ✕ removes the photo.",
          missing: "This section has no photo field. The top banner (hero) and **Call To Action** sections of most pages have one.",
        },
        {
          target: "pages-save",
          title: "Save",
          body: "After **Crop & save**, click **Save Changes**.",
          action: "click",
          commits: true,
        },
      ],
      followUps: ["cta-no-image", "save"],
    },
    {
      id: "cta-no-image",
      question: "What happens if the call to action has no photo?",
      answer: [
        "The closing band of the page is shown as a plain dark band with the heading and the button. Nothing breaks.",
        "Add a photo in the **Image Url** field of the **Call To Action** section if you want one behind the text.",
      ],
      followUps: ["change-image"],
    },
    {
      id: "hide-section",
      question: "Hide a section from the live page",
      answer: [
        "Each section has a **Published** switch under **Section settings**. Switch it off and click **Save Changes**: the section disappears from the live page and its label changes to **Draft**.",
        "The text is kept, so you can switch it back on later.",
      ],
      guide: [
        ...OPEN_A_SECTION,
        {
          target: "pages-published",
          title: "Published",
          body: "Switch this off to hide the section. It only takes effect when you save.",
        },
        {
          target: "pages-save",
          title: "Save",
          body: "Click **Save Changes**.",
          action: "click",
          commits: true,
        },
      ],
      followUps: ["save", "not-on-site"],
    },
    {
      id: "save",
      question: "Save my changes",
      answer: [
        "Click **Save Changes** at the top right or at the bottom of the form. Only the section you are editing is saved.",
        "You see *Saved — Content updated successfully.* and the status at the top turns to *Saved*.",
        "A section marked **New** in the list has never been saved. Its fields show what the page displays by default, and saving it stores it for the first time. The live page looks the same until you actually change something.",
      ],
      guide: [
        {
          target: "pages-save-state",
          title: "Save status",
          body: "Shows whether you have saved, and when.",
        },
        {
          target: "pages-save",
          title: "Save",
          body: "Click **Save Changes** (the same button also sits at the bottom of the form). It stays grey until a page and a section are open.",
          action: "click",
          commits: true,
        },
      ],
      followUps: ["unsaved", "not-on-site"],
    },
    {
      id: "unsaved",
      question: "What is the \"Unsaved changes\" warning?",
      answer: [
        "If you switch to another section or page, or leave the editor, with changes that are not saved, the **UNSAVED CHANGES** window opens.",
        "It shows what you would lose: old text struck through in red next to the new text in green, the old and new photo side by side, and list sizes.",
        "- **Save & continue**: saves, then moves on",
        "- **Discard**: throws the changes away and moves on",
        "- **Keep editing**: stays where you are",
        "The warning only watches the **Content** fields. A change to **Section Name** or the **Published** switch is not warned about, so save those before moving on.",
        "If the window shows changes you have just saved, they are already on the live page and **Discard** is safe.",
        "**Add Section** does not warn either: save your work before clicking it.",
      ],
      followUps: ["save", "add-section"],
    },
    {
      id: "detail-pages",
      question: "Edit the class detail or coach detail page",
      answer: [
        "Every class and every coach has its own page with the same layout. Its fixed text (labels, headings, buttons) is edited once for all of them:",
        "- **Classes** page → section **detail**: the layout of every class page",
        "- **Coaches** page → section **detail**: the layout of every coach page",
        "The preview shows the first class or coach as an example. If there is none yet, it says *Add a class first* or *Add a coach first*.",
        "A class's own name, photo and description are edited in **Class List**; a coach's in **Coaches**.",
      ],
      guide: [...OPEN_A_SECTION],
      followUps: ["edit-text", "cant-edit-text"],
    },
    {
      id: "add-section",
      question: "What does \"Add Section\" do?",
      answer: [
        "**Add Section** creates a new, empty section for a page. It needs a **Section Key** (a short code name); saving without one shows *Section key required*.",
        "A new section has no fields and does **not** appear on the website by itself: a page only shows the sections it was built to show. It is meant for the developer when a page gets a new part.",
        "To change what a page shows, edit its existing sections instead. If saving says *This page already has a section with that key*, that key is taken.",
      ],
      guide: [
        ...OPEN_A_SECTION.slice(0, 1),
        {
          target: "pages-add-section",
          title: "Add Section",
          body: "Only for new parts a developer has added to the page. You rarely need it.",
          missing: "Open a page first: **Add Section** is at the bottom of its section list.",
        },
      ],
      followUps: ["edit-text"],
    },
    {
      id: "section-key-locked",
      question: "Why can't I change the Section Key?",
      answer: [
        "The **Section Key** is how the website finds the section's content. Changing it would disconnect the section from the page, so it is locked once the section exists.",
        "You can change the **Section Name**. That name is only what you see in this editor.",
      ],
      followUps: ["add-section"],
    },
    {
      id: "homepage",
      question: "Where is the homepage?",
      answer: [
        "The homepage has its own editor with more tools (section order, card layout). Click the house icon at the top right, or open **Content → Homepage** in the sidebar.",
      ],
      guide: [
        {
          target: "pages-home-editor",
          title: "Homepage Editor",
          body: "Click the house icon to open the Homepage Editor.",
          action: "click",
        },
      ],
      followUps: [PAGE_TOUR_ID],
    },
    {
      id: "not-on-site",
      question: "My change is not on the website",
      answer: [
        "- **Did you save?** Typing is only a draft until you click **Save Changes**.",
        "- **Is the section published?** Its label must say **Published**, not **Draft**.",
        "- **Old copy in the browser.** Reload the page, or use **Open live page**.",
        "- The quick page that search engines read is only rebuilt when the site is published again, so Google may show the old text for a while. Visitors always get the new text.",
      ],
      guide: [
        ...OPEN_A_SECTION,
        {
          target: "pages-section-head",
          title: "Published?",
          body: "The label next to the name must say **Published**. **Open live page** opens the real page.",
        },
      ],
      followUps: ["save", "hide-section"],
    },
    {
      id: "empty-page",
      question: "The right side is empty or says \"Select a section to edit\"",
      answer: [
        "The editor opens with nothing picked. Click a page on the left, then one of its sections.",
        "- A page's list closed? Clicking an open page closes it. Click it again.",
        "- *No pages matched your search.*: clear the **Search pages…** box.",
        "- *No live preview available for this page.*: that page has no preview, but you can still edit and save its fields.",
        "- *Preview unavailable for this page.*: click **Refresh** above the preview.",
      ],
      guide: [
        {
          target: "pages-empty",
          title: "Nothing picked yet",
          body: "This is what the editor shows before you pick a section.",
          missing: "A section is already open, so this message is not shown.",
        },
        {
          target: "pages-search",
          title: "Search",
          body: "If the page list is empty, clear this box.",
        },
        ...OPEN_A_SECTION,
      ],
      followUps: ["edit-text", "preview-refresh"],
    },
    {
      id: "preview-refresh",
      question: "The preview looks wrong or does not move",
      answer: [
        "Click **Refresh** above the preview. It reloads the page and replays its animations. The preview never refreshes by itself, and switching between sections of the same page keeps it as it is.",
        "The preview is a smaller copy of the page. To see the real thing, click **Open live page**.",
      ],
      guide: [
        ...OPEN_A_SECTION,
        {
          target: "pages-preview-refresh",
          title: "Refresh",
          body: "Click to reload the preview.",
        },
      ],
      followUps: ["activate-in-preview"],
    },
  ],
};

export default PAGES_EDITOR_HELP;
