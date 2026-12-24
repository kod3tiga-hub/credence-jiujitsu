import { PAGE_TOUR_ID, type GuideStep, type PageHelp } from "../adminHelpTypes";

/** Most walkthroughs start by picking a section in the left list. */
const PICK_A_SECTION: GuideStep = {
  target: "homepage-section-list",
  title: "Pick a section",
  body: "Every part of the homepage is listed here, top to bottom. Click the section you want to change.",
  action: "click",
  clickTarget: "homepage-section",
};

const HOMEPAGE_EDITOR_HELP: PageHelp = {
  path: "/admin/content/homepage",
  slug: "homepage",
  title: "Homepage Editor",
  section: "WEBSITE",
  order: 1,
  summary: "Change the text, photos and order of every section of the public homepage, with a live preview.",
  intro:
    "Hi! This is the **Homepage Editor**. Here you change what visitors see on the homepage: the words, the photos, which sections show and in what order. What would you like to do?",
  menu: [PAGE_TOUR_ID, "edit-text", "edit-in-preview", "change-image", "hide-section", "reorder-sections", "arrange-cards", "save"],
  sourceFiles: [
    "src/pages/admin/content/HomepageEditor.tsx",
    "src/components/admin/content/CardArrangeGrid.tsx",
  ],
  topics: [
    {
      id: PAGE_TOUR_ID,
      question: "What is this page? (quick tour)",
      answer: [
        "The **Homepage Editor** controls the public homepage. The page is made of sections (Hero, Classes, Coaches, FAQ, …). You pick one section at a time, change it, and click **Save Changes**.",
        "Nothing you type reaches the website until you save. The tour points out each part of the page.",
      ],
      guide: [
        {
          target: "homepage-sections",
          title: "The sections",
          body: "Every section of the homepage, in the order visitors see them. Click one to edit it, drag it to move it, and use its switch to show or hide it.",
        },
        {
          target: "homepage-visible-count",
          title: "How many are visible",
          body: "How many sections are switched on right now, out of all of them.",
        },
        {
          target: "homepage-editor-head",
          title: "The section you are editing",
          body: "Its name, whether it is **Visible** or **Hidden**, and a short note on what it controls. Some sections also have an **Open …** button to the page where their items are managed.",
        },
        {
          target: "homepage-preview",
          title: "Live preview",
          body: "The real homepage section, shrunk to fit. It changes as you type. You can also click the text in here and type straight into it.",
        },
        {
          target: "homepage-preview-refresh",
          title: "Refresh the preview",
          body: "Reloads the preview so its animations play again. The preview never refreshes by itself.",
        },
        {
          target: "homepage-form",
          title: "The form",
          body: "Every field of this section: headings, buttons, links and photos. The switch at the top shows or hides the section.",
        },
        {
          target: "homepage-save-state",
          title: "Save status",
          body: "Shows *No changes yet*, *Saving…*, *Saved* or *Save failed*, and when you last saved.",
        },
        {
          target: "homepage-undo",
          title: "Undo and redo",
          body: "These two arrows only undo or redo a change to the **order** of the sections. They do not undo text edits.",
        },
        {
          target: "homepage-open-live",
          title: "Open the homepage",
          body: "Opens the real homepage in a new tab, so you can check your saved changes.",
        },
        {
          target: "homepage-save",
          title: "Save Changes",
          body: "Puts your changes to the section you are editing on the live homepage. There is a second **Save Changes** at the bottom of the form.",
        },
      ],
      followUps: ["edit-text", "edit-in-preview", "save"],
    },
    {
      id: "edit-text",
      question: "Change the text of a section",
      answer: ["Every section has a form under the preview. Change the fields there and save."],
      steps: [
        "Click the section in the **Sections** list on the left.",
        "Change the fields in the form under the preview. The preview updates while you type.",
        "Click **Save Changes**. You see *Changes saved!* and the homepage is updated.",
      ],
      guide: [
        PICK_A_SECTION,
        {
          target: "homepage-preview",
          title: "Watch the preview",
          body: "The preview shows the section as visitors see it, and follows what you type.",
        },
        {
          target: "homepage-form",
          title: "Change the fields",
          body: "Type the new text in the fields. In some sections (such as **Hero**), clicking a field also lights up the matching text in the preview.",
        },
        {
          target: "homepage-save",
          title: "Save",
          body: "Click **Save Changes** to put it on the live homepage.",
          action: "click",
          commits: true,
        },
      ],
      followUps: ["edit-in-preview", "save", "not-on-site"],
    },
    {
      id: "edit-in-preview",
      question: "Type straight into the preview",
      answer: [
        "You can edit a heading, a subtitle or a button label right inside the preview, without looking for its field in the form.",
        "- Point at a piece of text: editable text gets a green outline.",
        "- Click it and type.",
        "- Press **Enter** or click somewhere else to finish. The text is copied into the form at that moment.",
        "- Press **Escape** to stop typing. Careful: Escape keeps what you typed, it does not undo it.",
        "Not every text can be edited this way. Lists (stats, links, selected cards) and anything that comes from another page (class names, coach names, prices) are changed in the form or on their own page.",
        "Editing in the preview is still only a draft. Click **Save Changes** to publish it.",
      ],
      guide: [
        PICK_A_SECTION,
        {
          target: "homepage-preview",
          title: "Click the text",
          body: "Point at the text you want to change: it gets a green outline. Click it, type, then press **Enter** or click outside it.",
        },
        {
          target: "homepage-save",
          title: "Save",
          body: "Click **Save Changes** to publish what you typed.",
          action: "click",
          commits: true,
        },
      ],
      followUps: ["cant-edit-text", "save", "preview-refresh"],
    },
    {
      id: "cant-edit-text",
      question: "Why can't I click some text in the preview?",
      answer: [
        "Only text that belongs to the section itself can be typed into. Text that comes from somewhere else cannot:",
        "- class names and descriptions (menu **Classes**)",
        "- coach names and photos (menu **Coaches**)",
        "- testimonials, FAQs, gallery photos and membership prices (their own pages)",
        "- the schedule itself (menu **Schedule**)",
        "For those sections, the button at the top right of the editor (for example **Open Coaches**) takes you to the right page.",
        "Links and buttons in the preview never open when you click them, so you cannot leave the editor by accident.",
      ],
      guide: [
        PICK_A_SECTION,
        {
          target: "homepage-open-manager",
          title: "Where the items live",
          body: "This button opens the page where this section's items are managed.",
          missing: "This section has no other page: everything it shows is edited right here.",
        },
      ],
      followUps: ["choose-items", "edit-text"],
    },
    {
      id: "save",
      question: "Save my changes",
      answer: [
        "Click **Save Changes**, either at the top right or at the bottom of the form. Both do the same thing.",
        "Only the section you are editing is saved. You see *Changes saved!* and the status at the top turns to *Saved*.",
        "If nothing has changed yet, clicking **Save Changes** does nothing.",
      ],
      guide: [
        {
          target: "homepage-save-state",
          title: "Save status",
          body: "Shows whether the section is saved, and when you last saved.",
        },
        {
          target: "homepage-bottom-save",
          title: "Save",
          body: "Click **Save Changes**. The same button is also at the top right of the page.",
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
        "If you try to open another section, or leave the page, before saving, a window called **UNSAVED CHANGES** opens.",
        "It shows exactly what you would lose: the old text struck through in red next to the new text in green, the old and new photo side by side, and *On* / *Off* for switches.",
        "- **Save & continue**: saves, then goes where you were heading",
        "- **Discard**: throws the changes away and goes on",
        "- **Keep editing**: stays on the section",
        "If the save fails, the window stays open so nothing is lost.",
      ],
      followUps: ["save", "edit-text"],
    },
    {
      id: "change-image",
      question: "Change a photo",
      answer: [
        "Photo fields have a small preview, an **Upload image** bar (it says **Replace** when there is already a photo) and a red ✕ to remove it.",
        "After you pick a photo, the **CROP PHOTO** window opens with a frame in the shape the homepage shows it (the logo and the fallback image start on **Free**, the whole photo, with shape buttons to trim it). Drag the frame to move it, or a corner or side to resize it. The photo is uploaded when you click **Crop & save**.",
        "The new photo shows in the preview straight away. Click **Save Changes** to put it on the homepage.",
      ],
      steps: [
        "Click the section (for example **Hero**).",
        "Click **Upload image** or **Replace**, or drag a photo file onto the bar.",
        "Drag the frame over the part of the photo to keep and click **Crop & save**.",
        "Click **Save Changes**.",
      ],
      guide: [
        PICK_A_SECTION,
        {
          target: "homepage-image",
          title: "The photo field",
          body: "This is the **Hero** background photo. Click **Upload image** / **Replace**, or drop a file on the bar, then drag the frame in the **CROP PHOTO** window and click **Crop & save**. Other sections have their photo fields further down the form.",
          missing: "Pick the **Hero** section in the list to see its background photo.",
        },
        {
          target: "homepage-save",
          title: "Save",
          body: "After **Crop & save**, click **Save Changes**.",
          action: "click",
          commits: true,
        },
      ],
      followUps: ["remove-image", "mobile-photo", "save"],
    },
    {
      id: "remove-image",
      question: "Remove a photo",
      answer: [
        "Click the red ✕ next to the photo. The field becomes empty and the section falls back to its default look.",
        "Careful: the ✕ deletes the photo file straight away, even before you save. If you then click **Discard**, the old photo is already gone. Upload it again if you need it back.",
        "Click **Save Changes** to publish the section without the photo.",
      ],
      followUps: ["change-image"],
    },
    {
      id: "mobile-photo",
      question: "Use a different photo on phones",
      answer: [
        "The **Hero** section has a second photo field, **Mobile Background Image**. It is shown only on phones and tablets.",
        "The crop frame is tall (9:16), the shape of a phone screen. Leave it empty and phones show the sign-in page photo.",
        "The preview always shows the desktop version, so you will not see the phone photo there. Check it on your phone after saving.",
      ],
      followUps: ["change-image"],
    },
    {
      id: "hide-section",
      question: "Show or hide a section",
      answer: [
        "There are two switches, and they work differently:",
        "- The switch next to a section in the **Sections** list asks *Hide … on homepage?* (or *Show …*) and saves as soon as you click **Hide** / **Show**.",
        "- The switch at the top of the form (*Section is visible on the homepage.*) is part of the draft. It is saved with **Save Changes**.",
        "A hidden section keeps all its text and photos, so you can switch it back on later. It still shows in the preview here, so you can keep working on it.",
      ],
      guide: [
        {
          target: "homepage-section-switch",
          title: "Show or hide",
          body: "Click the switch, then confirm with **Hide** or **Show**. The change is saved right away.",
          action: "click",
          commits: true,
        },
      ],
      followUps: ["hidden-still-in-preview", "header-footer-locked", "not-on-site"],
    },
    {
      id: "hidden-still-in-preview",
      question: "I hid a section but I still see it in the preview",
      answer: [
        "That is on purpose. The preview always shows the section so you can keep editing it.",
        "Look at the label next to the section's name at the top: **Hidden** means visitors do not see it. Click **Open live page** (or the arrow icon at the top right) to check the real homepage.",
      ],
      guide: [
        {
          target: "homepage-editor-head",
          title: "Visible or Hidden",
          body: "The label next to the section's name tells you whether visitors see it.",
        },
        {
          target: "homepage-open-live",
          title: "Check the real homepage",
          body: "Opens the live homepage in a new tab.",
        },
      ],
      followUps: ["hide-section"],
    },
    {
      id: "header-footer-locked",
      question: "Why can't I move or hide the Header or Footer?",
      answer: [
        "**Header / Nav** and **Footer** are system sections, marked **SYS** with a lock. They always appear on every page, so they cannot be dragged or switched off in the list.",
        "You can still change what is inside them: the logo, the menu links, the login button and the social links (Header), the description, column headings, footer links and copyright line (Footer). The footer's phone and address come from **Settings → Locations**.",
      ],
      followUps: ["edit-menu", "hide-section"],
    },
    {
      id: "edit-menu",
      question: "Change the menu links or the logo",
      answer: [
        "The menu at the top of the website is the **Header / Nav** section.",
        "- **Logo (top-left)**: upload a logo. Once there is one, you can set its width, height and **Move right** in pixels (desktop full-width bar only).",
        "- **Show login button**: switch the LOGIN button on or off.",
        "- **Navigation Links**: change each label and link, **Add Nav Link**, or **Add Sub-link** to turn a link into a dropdown. The bin removes one. The **Classes** menu fills itself from Class List.",
        "- **Social Links**: Instagram, YouTube and Facebook addresses. The footer uses the same links.",
        "Click **Save Changes** when done. The footer links are in the **Footer** section, under **Link Column 1** and **Link Column 2**.",
      ],
      guide: [
        PICK_A_SECTION,
        {
          target: "homepage-form",
          title: "Header fields",
          body: "With **Header / Nav** selected, the logo, login button, menu links and social links are all in this form.",
        },
        {
          target: "homepage-save",
          title: "Save",
          body: "Click **Save Changes**.",
          action: "click",
          commits: true,
        },
      ],
      followUps: ["header-footer-locked", "save"],
    },
    {
      id: "reorder-sections",
      question: "Change the order of the sections",
      answer: [
        "Drag a section up or down in the **Sections** list by its grip (the six dots on the left). Drop it on the place where it should go.",
        "The new order is saved as soon as you drop it (*Section order saved*). Changed your mind? Use the undo arrow at the top right, and the redo arrow to put it back.",
      ],
      guide: [
        {
          target: "homepage-section-grip",
          title: "Drag the grip",
          body: "Hold the six dots and drag the section to its new place. It is saved as soon as you let go.",
        },
        {
          target: "homepage-undo",
          title: "Undo",
          body: "Puts the previous order back. It only works for order changes made since you opened the page.",
        },
      ],
      followUps: ["header-footer-locked", "hide-section"],
    },
    {
      id: "arrange-cards",
      question: "Rearrange the Classes or Coaches cards",
      answer: [
        "In the **Classes** and **Coaches** sections you decide the order of the cards and how many sit on each row.",
        "- Drag a card in the **Card Layout** box, or drag it right inside the preview.",
        "- Point at a card to see small arrows that move it one place earlier or later.",
        "- **Rows** sets how many rows there are. The cards are spread evenly.",
        "- The − / + next to each row moves one card to or from the next row. The rows always add up to the number of cards you have, so there is never an empty gap.",
        "- **Auto** goes back to the default of 3 per row.",
        "The layout applies on big screens. Phones always show the cards one below the other. Click **Save Changes** to publish.",
      ],
      guide: [
        PICK_A_SECTION,
        {
          target: "homepage-arrange",
          title: "Card Layout",
          body: "Drag the cards here to change their order. You can also drag them in the preview above.",
          missing: "Card arranging is only in the **Classes** and **Coaches** sections. Pick one of them in the list.",
        },
        {
          target: "homepage-arrange-rows",
          title: "Rows",
          body: "Use − and + to choose how many rows the cards are split into.",
          missing: "Pick at least one card in **Homepage Selection** first.",
        },
        {
          target: "homepage-arrange-row-count",
          title: "Cards per row",
          body: "Moves one card from this row to the next one, or pulls one back.",
          missing: "This only appears when the cards are on more than one row.",
        },
        {
          target: "homepage-save",
          title: "Save",
          body: "Click **Save Changes** to publish the new layout.",
          action: "click",
          commits: true,
        },
      ],
      followUps: ["choose-items", "save"],
    },
    {
      id: "choose-items",
      question: "Choose which classes, coaches or photos appear",
      answer: [
        "Sections that show items from other pages (Classes, Coaches, Gallery, Pricing) have a **Homepage Selection** box.",
        "- Open it, search, and tick the items to show. The number next to each one is its position.",
        "- The ✕ on a chip removes it.",
        "- Leave it empty and the section shows the first items in their normal order, up to the number in **How many classes / coaches / photos** (empty = the default shown in the box).",
        "Inactive membership plans appear faded and cannot be picked. Testimonials and FAQs are chosen on their own pages instead (**Show on website** on a Google review in Testimonials, **Feature on homepage** in FAQs).",
      ],
      guide: [
        PICK_A_SECTION,
        {
          target: "homepage-selection",
          title: "Homepage Selection",
          body: "Open this box and tick the items to show on the homepage.",
          missing: "This section has no selection box. Its items are chosen on their own page (see **Open …** at the top right).",
        },
        {
          target: "homepage-save",
          title: "Save",
          body: "Click **Save Changes**.",
          action: "click",
          commits: true,
        },
      ],
      followUps: ["arrange-cards", "cant-edit-text"],
    },
    {
      id: "special-classes",
      question: "Why doesn't the Special Classes section show?",
      answer: [
        "The **Special Classes** section only appears on the homepage when it is switched on **and** at least one special class is coming up.",
        "Special classes themselves are not made here. They are created in **Schedule**, because a special class is a real session. The **Create in Schedule** button takes you there, and **Edit** next to each one opens it in the schedule.",
        "Here you only change the section's own words: the label above the heading, the three heading lines, the text under them and the two buttons.",
      ],
      guide: [
        PICK_A_SECTION,
        {
          target: "homepage-special-empty",
          title: "Nothing scheduled",
          body: "This note means no special class exists yet, so the section stays hidden. Use **Create in Schedule**.",
          missing: "A special class is already scheduled, so this note is not shown. Pick **Special Classes** in the list if you have not.",
        },
        {
          target: "homepage-special-list",
          title: "Scheduled special classes",
          body: "Every upcoming special class, read-only. Click **Edit** to change one in the schedule.",
          missing: "Pick **Special Classes** in the list to see this.",
        },
      ],
      followUps: ["hide-section", "not-on-site"],
    },
    {
      id: "preview-refresh",
      question: "The preview looks wrong or is stuck",
      answer: [
        "Click **Refresh** above the preview. It reloads the section and replays its animations.",
        "If it says *Preview unavailable for this section.*, something in the section's content could not be shown. Your text is still there: check the form, save, and refresh.",
        "The preview is a smaller copy of the desktop page. To see the real thing, click **Open live page**.",
      ],
      guide: [
        {
          target: "homepage-preview-refresh",
          title: "Refresh",
          body: "Click to reload the preview.",
        },
        {
          target: "homepage-preview",
          title: "The preview",
          body: "It shows the desktop version of the section. Scroll inside it to see a long section.",
        },
      ],
      followUps: ["edit-in-preview", "not-on-site"],
    },
    {
      id: "not-on-site",
      question: "My change is not on the website",
      answer: [
        "Check these things:",
        "- **Did you save?** The status at the top should say *Saved*. Typing in the form or the preview is only a draft until you click **Save Changes**.",
        "- **Is the section hidden?** The label next to its name should say **Visible**.",
        "- **Special Classes** only appears when a special class is coming up.",
        "- **Old copy in the browser.** Reload the homepage tab (or open it with **Open live page**).",
        "- The quick page that search engines read is only rebuilt when the site is published again, so Google may show the old text for a while. Visitors always get the new text.",
      ],
      guide: [
        {
          target: "homepage-save-state",
          title: "Saved?",
          body: "It should say *Saved*. If it says *No changes yet*, the section has not been saved in this visit.",
        },
        {
          target: "homepage-editor-head",
          title: "Visible?",
          body: "The label next to the name must say **Visible**.",
        },
        {
          target: "homepage-open-live",
          title: "Open the homepage",
          body: "Opens a fresh copy of the live homepage.",
        },
      ],
      followUps: ["save", "hide-section", "special-classes"],
    },
    {
      id: "empty-page",
      question: "The form or the preview is empty",
      answer: [
        "- **Loading…**: the section is still loading. Wait a moment.",
        "- *No content configured for this section yet.*: the section has nothing saved and takes its content from other pages (Classes, Coaches, …).",
        "- The **Card Layout** box says *Pick items in Homepage Selection below to arrange them here.*: tick some items in **Homepage Selection** first.",
        "- A selection box is empty: there are no published or active items on that page yet (for example no published gallery photos). Add them on their own page first.",
        "- *Preview unavailable for this section.*: click **Refresh** above the preview.",
      ],
      guide: [
        PICK_A_SECTION,
        {
          target: "homepage-form",
          title: "The form",
          body: "If this says **Loading…**, wait a moment.",
        },
        {
          target: "homepage-preview-refresh",
          title: "Refresh",
          body: "Still empty? Reload the preview.",
        },
      ],
      followUps: ["choose-items", "preview-refresh"],
    },
  ],
};

export default HOMEPAGE_EDITOR_HELP;
