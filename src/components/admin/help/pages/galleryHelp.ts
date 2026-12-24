import { PAGE_TOUR_ID, type PageHelp } from "../adminHelpTypes";

const NO_IMAGE = "There are no photos in the list yet (or the search and category filter hide them all). Add one with **+ Add Image** first.";

const GALLERY_HELP: PageHelp = {
  path: "/admin/content/gallery",
  slug: "gallery",
  title: "Gallery",
  section: "WEBSITE",
  order: 4,
  summary: "Upload, sort and remove the photos shown on the public Gallery page and in the homepage Gallery section.",
  intro:
    "Hi! This is the **Gallery** page. Here you upload academy photos, put them in a category and choose the order they appear on the website. What would you like to do?",
  menu: [PAGE_TOUR_ID, "add", "order", "hide", "edit", "delete", "where-shown", "empty-page"],
  sourceFiles: ["src/pages/admin/content/GalleryManager.tsx"],
  topics: [
    {
      id: PAGE_TOUR_ID,
      question: "What is this page? (quick tour)",
      answer: [
        "**Gallery** holds every photo shown on the public **/gallery** page and in the Gallery section of the homepage.",
        "The tour points out each part of the page and what it is for.",
      ],
      guide: [
        {
          target: "gallery-add",
          title: "Add a photo",
          body: "Opens a form to upload a new photo and choose its category.",
        },
        {
          target: "gallery-search",
          title: "Search",
          body: "Type part of a photo's title or a category name.",
        },
        {
          target: "gallery-category-filter",
          title: "Category filter",
          body: "Show only one category: Training, Academy, Kids, Competition or Event. The number is how many photos each has.",
        },
        {
          target: "gallery-view-mode",
          title: "How the list looks",
          body: "Switch between **Large Icons**, **Small Icons**, **Details** (a table), **Tiles** and **Content**. Only the look changes, not the photos.",
        },
        {
          target: "gallery-bulk",
          title: "Select and delete many",
          body: "Shows how many photos are listed. Use **Select All Filtered**, **Clear Selection** and **Delete Selected** to remove several at once.",
        },
        {
          target: "gallery-grid",
          title: "The photos",
          body: "Every photo, in display order. Point at a photo to see its **Download**, **Edit** and **Delete** buttons. Double-click a photo to see it full size. A red **Unpublished** label means visitors cannot see it.",
        },
      ],
      followUps: ["add", "order", "where-shown"],
    },
    {
      id: "add",
      question: "Upload a new photo",
      answer: [
        "Upload the photo, give it a category, and save. The photo is turned into a web-friendly format when you crop it.",
      ],
      steps: [
        "Click **+ Add Image** at the top right.",
        "Click **Click to upload image** and pick the photo, or drag it onto the box. In the **CROP PHOTO** window, **Free** keeps the whole photo; pick a shape to trim it. Click **Crop & save** and wait until *Uploading...* is replaced by the preview.",
        "Type a **Title** if you like (optional).",
        "Choose the **Category**.",
        "Leave **Display Order** as it is to put the photo last, or type a smaller number to move it up.",
        "Leave **Published** on to show it on the website.",
        "Click **Save Image**.",
      ],
      guide: [
        {
          target: "gallery-add",
          title: "Add Image",
          body: "Click **+ Add Image**.",
          action: "click",
        },
        {
          target: "gallery-form-image",
          title: "Upload the photo",
          body: "Click the dashed box and choose a photo from your computer, or drag one onto it. In the **CROP PHOTO** window, **Free** keeps the whole photo and a shape button trims it; drag the frame or its handles, then click **Crop & save**. The preview appears when the upload is done.",
        },
        {
          target: "gallery-form-title",
          title: "Title (optional)",
          body: "A short name for the photo. Visitors see it when they open the photo.",
        },
        {
          target: "gallery-form-category",
          title: "Category",
          body: "Pick **Training**, **Academy**, **Kids**, **Competition** or **Event**. Visitors filter the gallery by these.",
        },
        {
          target: "gallery-form-order",
          title: "Display order",
          body: "Lower numbers come first. A new photo is given the next number, so it goes to the end.",
        },
        {
          target: "gallery-form-published",
          title: "Published",
          body: "On = visitors can see the photo. Turn it off to keep it here without showing it.",
        },
        {
          target: "gallery-save",
          title: "Save",
          body: "Click **Save Image**. The photo appears in the list.",
          action: "click",
          commits: true,
        },
      ],
      followUps: ["upload-error", "order", "where-shown"],
    },
    {
      id: "upload-error",
      question: "Why won't my photo upload or save?",
      answer: [
        "- *Please upload an image first*: you clicked **Save Image** before a photo was uploaded. Click the dashed box and pick a photo, then wait for the preview.",
        "- The box still says *Uploading...*: the photo is being sent. Large photos take a few seconds.",
        "- A red error after picking the photo: the upload was refused. Uploading gallery photos needs a full admin account; a sub-admin account is refused here. Ask a full admin to upload it.",
        "- *Couldn't upload the photo* while the cropper is open: the photo is still there. Check the connection and click **Crop & save** again.",
        "- *Couldn't save the photo*: the connection dropped. Try again.",
      ],
      followUps: ["add"],
    },
    {
      id: "order",
      question: "Change the order of the photos",
      answer: [
        "Photos are shown by their **Display Order** number, lowest first, both here and on the website. There is no dragging on this page: you change the number.",
        "Two photos with the same number may show in either order, so give each photo its own number.",
      ],
      steps: [
        "Point at the photo and click the pencil (**Edit**).",
        "Change **Display Order**: a smaller number moves it towards the start.",
        "Click **Save Image**.",
      ],
      guide: [
        {
          target: "gallery-image",
          title: "Point at the photo",
          body: "Move the mouse over the photo you want to move. The buttons appear on top of it.",
          missing: NO_IMAGE,
        },
        {
          target: "gallery-edit",
          title: "Edit",
          body: "Click the pencil.",
          action: "click",
          missing: NO_IMAGE,
        },
        {
          target: "gallery-form-order",
          title: "Change the number",
          body: "Type a smaller number to move it up, a bigger one to move it down.",
        },
        {
          target: "gallery-save",
          title: "Save",
          body: "Click **Save Image**. The list re-sorts.",
          action: "click",
          commits: true,
        },
      ],
      followUps: ["edit", "where-shown"],
    },
    {
      id: "hide",
      question: "Hide a photo without deleting it",
      answer: [
        "Turn **Published** off. The photo stays on this page with a red **Unpublished** label, and disappears from the website. Turn it back on any time.",
      ],
      steps: ["Point at the photo and click the pencil.", "Turn **Published** off.", "Click **Save Image**."],
      guide: [
        {
          target: "gallery-edit",
          title: "Edit",
          body: "Point at the photo and click the pencil.",
          action: "click",
          missing: NO_IMAGE,
        },
        {
          target: "gallery-form-published",
          title: "Turn Published off",
          body: "Off = hidden from visitors.",
        },
        {
          target: "gallery-save",
          title: "Save",
          body: "Click **Save Image**.",
          action: "click",
          commits: true,
        },
      ],
      followUps: ["delete", "where-shown"],
    },
    {
      id: "edit",
      question: "Change a photo's title, category or picture",
      answer: ["Every detail of a photo can be changed, including the picture itself."],
      steps: [
        "Point at the photo and click the pencil.",
        "Change the **Title** or **Category**, or click the picture to upload a different one.",
        "Click **Save Image**.",
      ],
      guide: [
        {
          target: "gallery-edit",
          title: "Edit",
          body: "Point at the photo and click the pencil.",
          action: "click",
          missing: NO_IMAGE,
        },
        {
          target: "gallery-form-image",
          title: "Replace the picture (optional)",
          body: "Click the picture to upload a different one in its place.",
        },
        {
          target: "gallery-form-category",
          title: "Category",
          body: "Choose another category if needed.",
        },
        {
          target: "gallery-save",
          title: "Save",
          body: "Click **Save Image**. Changed your mind? Click **Cancel**.",
          action: "click",
          commits: true,
        },
      ],
      followUps: ["order", "hide"],
    },
    {
      id: "preview",
      question: "See a photo full size or download it",
      answer: [
        "Double-click any photo to open it full size. Use the arrows (or the left and right keys) to go through the photos, and **Esc** or the ✕ to close.",
        "To save a copy on your computer, point at the photo and click the download arrow.",
      ],
      guide: [
        {
          target: "gallery-image",
          title: "Double-click the photo",
          body: "Double-click to open it full size.",
          missing: NO_IMAGE,
        },
        {
          target: "gallery-download",
          title: "Download",
          body: "Point at the photo and click the download arrow to save a copy.",
          missing: NO_IMAGE,
        },
      ],
      followUps: ["view-mode"],
    },
    {
      id: "view-mode",
      question: "Change how the list looks",
      answer: [
        "The view button next to the filters switches the layout: **Large Icons** (the default), **Small Icons**, **Details** (a table with type, category and date added), **Tiles** and **Content**.",
        "The tick boxes for selecting several photos only appear in **Large Icons** and **Small Icons**.",
      ],
      guide: [
        {
          target: "gallery-view-mode",
          title: "Choose a view",
          body: "Click it and pick a layout.",
          action: "click",
        },
      ],
      followUps: ["delete-many"],
    },
    {
      id: "delete",
      question: "Delete a photo",
      answer: [
        "Deleting removes the photo from the gallery for good. If you only want to hide it for now, turn **Published** off instead.",
      ],
      steps: ["Point at the photo and click the red bin (**Delete**).", "In **DELETE IMAGE**, click **Delete**."],
      guide: [
        {
          target: "gallery-delete",
          title: "Delete",
          body: "Point at the photo and click the bin. A box asks *Are you sure you want to delete this image?* Click **Delete** to confirm, or **Cancel**.",
          action: "click",
          commits: true,
          missing: NO_IMAGE,
        },
      ],
      followUps: ["delete-many", "cant-delete", "hide"],
    },
    {
      id: "delete-many",
      question: "Delete several photos at once",
      answer: ["Tick the photos you want to remove, then delete them together."],
      steps: [
        "Use the **Large Icons** or **Small Icons** view.",
        "Click the small box in the top-left corner of each photo (or click **Select All Filtered** to tick every photo the search and filter show).",
        "Click **Delete Selected**.",
        "In **DELETE IMAGES**, click **Delete**. This cannot be undone.",
      ],
      guide: [
        {
          target: "gallery-select",
          title: "Tick the photos",
          body: "Click the small box in the corner of each photo you want to remove. It turns green with a tick.",
          missing: "The tick boxes only appear in the **Large Icons** and **Small Icons** views, and only when there are photos. Switch the view first.",
        },
        {
          target: "gallery-delete-selected",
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
      question: "Why does a photo stay after I delete it?",
      answer: [
        "Only a full admin can delete. A sub-admin account can edit photos and switch them off. If a sub-admin clicks delete, the page says *Not deleted — Only a full admin can delete this.* and nothing is removed.",
        "This is on purpose: a mistaken edit can be fixed, a deletion cannot. Turn **Published** off to hide it, or ask a full admin to delete it.",
      ],
      followUps: ["hide", "delete"],
    },
    {
      id: "where-shown",
      question: "Where do the photos appear on the website?",
      answer: [
        "Only **published** photos are shown, in **Display Order**:",
        "- the **/gallery** page shows all of them. Visitors filter by category; a category with no published photos gets no button.",
        "- the homepage **Gallery** section is a smaller version: it shows the photos picked in **Content → Homepage → Gallery**, or all published photos if none are picked, up to the limit set there (12 if not set), with a link to the full gallery.",
        "Changes reach visitors within a few minutes. Someone who already has the page open sees them after reloading it.",
      ],
      followUps: ["order", "hide"],
    },
    {
      id: "empty-page",
      question: "The page shows no photos",
      answer: [
        "The page says *No images found* when nothing matches:",
        "- **A search or filter is on**: clear the search box and set the category back to **All Categories**. A filter that is on has a green border.",
        "- **Nothing uploaded yet**: click **+ Add Image** to upload the first photo.",
        "- **Still loading**: grey boxes mean the photos are loading. Wait a moment.",
      ],
      guide: [
        {
          target: "gallery-search",
          title: "Clear the search",
          body: "Empty this box if something is typed in it.",
        },
        {
          target: "gallery-category-filter",
          title: "Check the filter",
          body: "Set it back to **All Categories**.",
        },
        {
          target: "gallery-add",
          title: "Add the first photo",
          body: "No photos at all? Click **+ Add Image**.",
        },
      ],
      followUps: ["add", "where-shown"],
    },
  ],
};

export default GALLERY_HELP;
