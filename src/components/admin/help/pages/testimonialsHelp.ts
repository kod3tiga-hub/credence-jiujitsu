import { PAGE_TOUR_ID, type PageHelp } from "../adminHelpTypes";

const NO_CARD = "There are no testimonials in the list yet (or the search and filter hide them all). Add one with **+ Add Testimonial** first.";

const TESTIMONIALS_HELP: PageHelp = {
  path: "/admin/content/testimonials",
  slug: "testimonials",
  title: "Testimonials",
  section: "WEBSITE",
  order: 3,
  summary: "Add the screenshots of Google reviews shown on the website (up to 3), and publish the stories members send from the app.",
  intro:
    "Hi! This is the **Testimonials** page. Here you add screenshots of your best Google reviews and choose which three show on the website, and you publish the stories members send from the app. What would you like to do?",
  menu: [PAGE_TOUR_ID, "google-review", "show-on-website", "member-story", "edit", "delete", "where-shown", "empty-page"],
  sourceFiles: ["src/pages/admin/content/TestimonialsManager.tsx"],
  topics: [
    {
      id: PAGE_TOUR_ID,
      question: "What is this page? (quick tour)",
      answer: [
        "**Testimonials** holds two kinds of entries:",
        "- **Google reviews**: a screenshot of a review someone posted on your Google listing. At most **3** show on the website, on the **/testimonials** page and on the homepage.",
        "- **Member stories**: a few sentences a member sent from the app with **Share your story**. Once you publish one, it shows on the **/testimonials** page under the Google reviews.",
        "The line under the title says how many Google reviews are on the website now.",
      ],
      guide: [
        {
          target: "testimonials-add",
          title: "Add a testimonial",
          body: "Opens a form to add a Google review screenshot or a member story.",
        },
        {
          target: "testimonials-search",
          title: "Search",
          body: "Type part of a name or of the words to find an entry quickly.",
        },
        {
          target: "testimonials-source-filter",
          title: "Kind filter",
          body: "Show only **Google reviews** or only **Member stories**. The number is how many there are of each.",
        },
        {
          target: "testimonials-refresh",
          title: "Refresh",
          body: "Loads the latest list, for example after another admin made a change.",
        },
        {
          target: "testimonials-bulk",
          title: "Select and delete many",
          body: "Shows how many entries are listed. Use **Select All Filtered**, **Clear Selection** and **Delete Selected** to remove several at once.",
        },
        {
          target: "testimonials-list",
          title: "The entries",
          body: "One card per entry, with small labels: **Google review** or **Member story**, **On website**, and **Hidden** or **Unpublished**. A Google review card shows its screenshot.",
        },
        {
          target: "testimonials-publish",
          title: "Card buttons",
          body: "A Google review has **Show on website / Hide from website**; a member story has **Publish / Unpublish**. Then a pencil to edit and a bin to delete.",
          missing: NO_CARD,
        },
      ],
      followUps: ["google-review", "show-on-website", "member-story"],
    },
    {
      id: "google-review",
      question: "Add a Google review screenshot",
      answer: [
        "The website shows Google reviews as a picture of the review exactly as Google shows it, so visitors can tell it is real.",
        "First take the screenshot on your phone: open your listing on Google Maps, open a review that is short enough to show in full, and take a screenshot.",
      ],
      steps: [
        "Click **+ Add Testimonial**. The **Kind** is already **Google review (screenshot)**.",
        "Click **Upload image** and choose the screenshot. The **CROP PHOTO** window opens on **Free**, with the whole screenshot inside the frame.",
        "Drag the frame's corners and sides in until only the name, photo, stars and words are inside. Leave out the date, your reply and the buttons. Click **Crop & save**.",
        "Type the **Reviewer's Name** and paste **The Review's Words** (visitors don't see them, but Google Search and screen readers do).",
        "Optional: paste the **Link to This Review on Google**, so visitors can tap the screenshot to see it on Google.",
        "Leave **Show on Website** on to show it now (if fewer than 3 show), then click **Save Testimonial**.",
      ],
      guide: [
        {
          target: "testimonials-add",
          title: "Add Testimonial",
          body: "Click **+ Add Testimonial**.",
          action: "click",
        },
        {
          target: "testimonials-form-source",
          title: "Kind",
          body: "Keep **Google review (screenshot)**.",
        },
        {
          target: "testimonials-form-screenshot",
          title: "Screenshot",
          body: "Click **Upload image** and pick the screenshot. In the **CROP PHOTO** window, drag the frame's corners and sides in to keep the name, photo, stars and words only. The date is cut out because it never updates (\"a week ago\" would stay forever).",
        },
        {
          target: "testimonials-form-author",
          title: "Reviewer's name",
          body: "The name as it appears on Google.",
        },
        {
          target: "testimonials-form-content",
          title: "The review's words",
          body: "Paste the same words as in the screenshot. They are hidden on the site but read by Google Search and screen readers.",
        },
        {
          target: "testimonials-form-link",
          title: "Link (optional)",
          body: "On Google Maps open the review, tap **Share**, copy the link and paste it here.",
        },
        {
          target: "testimonials-form-toggles",
          title: "Show on website",
          body: "On = shown on the Testimonials page and the homepage. At most 3 Google reviews show at a time.",
        },
        {
          target: "testimonials-save",
          title: "Save",
          body: "Click **Save Testimonial**. The new card appears in the list.",
          action: "click",
          commits: true,
        },
      ],
      followUps: ["save-error", "show-on-website", "where-shown"],
    },
    {
      id: "save-error",
      question: "Why won't it save?",
      answer: [
        "The form checks the entry before saving. A red message at the bottom corner tells you what to fix:",
        "- *Upload the screenshot of the Google review*: a Google review needs its picture.",
        "- *Name must be at least 2 characters* or *Type the words of the review or story*.",
        "- *The Google link must start with https://*: paste the whole link, or leave the box empty.",
        "- *At most 3 Google reviews can show on the website. Hide one first.*: turn **Show on Website** off, or hide another review first.",
        "If you see *Couldn't save the testimonial*, the connection dropped or your account is not allowed to edit testimonials. Try again, or ask a full admin.",
      ],
      followUps: ["google-review", "show-on-website"],
    },
    {
      id: "show-on-website",
      question: "Choose which Google reviews show on the website",
      answer: [
        "At most **3** Google reviews show at a time, the same three on the **/testimonials** page and on the homepage. The cards that show have an **On website** label.",
        "To swap one: click **Hide from website** on a review that shows, then **Show on website** on the one you want.",
        "**Show on website** is greyed out when 3 already show, or when the review has no screenshot yet. Point at it to see why.",
        "The three show oldest first. With none showing, the homepage hides its testimonials section.",
      ],
      steps: [
        "Find the Google review in the list.",
        "Click **Show on website** (or **Hide from website**). It saves straight away.",
      ],
      guide: [
        {
          target: "testimonials-list",
          title: "Find the review",
          body: "Scroll to the review you want, or pick **Google reviews** in the filter.",
        },
        {
          target: "testimonials-publish",
          title: "Show or hide",
          body: "Click **Show on website** or **Hide from website**. It saves straight away.",
          action: "click",
          commits: true,
          missing: NO_CARD,
        },
      ],
      followUps: ["where-shown", "google-review"],
    },
    {
      id: "member-story",
      question: "Publish a member story",
      answer: [
        "Members send a story from the app with **Share your story**. It arrives here **Unpublished**, so nothing shows until you decide.",
        "**Publish** shows it on the **/testimonials** page, under the Google reviews. **Unpublish** hides it again without deleting it.",
        "You can also type a story in yourself: **+ Add Testimonial**, set **Kind** to **Member story**, fill in the name, story and stars, and save.",
      ],
      steps: ["Find the story (pick **Member stories** in the filter).", "Click **Publish** on its card. It saves straight away."],
      guide: [
        {
          target: "testimonials-source-filter",
          title: "Member stories",
          body: "Pick **Member stories** to see only those.",
        },
        {
          target: "testimonials-publish",
          title: "Publish / Unpublish",
          body: "Click **Publish** to show the story, **Unpublish** to hide it.",
          action: "click",
          commits: true,
          missing: NO_CARD,
        },
      ],
      followUps: ["where-shown", "edit"],
    },
    {
      id: "edit",
      question: "Edit a testimonial",
      answer: [
        "You can fix a typo, replace a screenshot or add the Google link at any time.",
        "An old Google review typed in before screenshots says *Typed in before screenshots*: it is never shown on the website. Edit it to add a screenshot, or delete it.",
      ],
      steps: [
        "Click the pencil on the card.",
        "Change what you need in the **EDIT TESTIMONIAL** form.",
        "Click **Save Testimonial**.",
      ],
      guide: [
        {
          target: "testimonials-edit",
          title: "Edit",
          body: "Click the pencil on the card you want to change.",
          action: "click",
          missing: NO_CARD,
        },
        {
          target: "testimonials-form-content",
          title: "Change the entry",
          body: "Change the words, the name or any other field.",
        },
        {
          target: "testimonials-save",
          title: "Save",
          body: "Click **Save Testimonial**. Changed your mind? Click **Cancel**.",
          action: "click",
          commits: true,
        },
      ],
      followUps: ["save-error", "show-on-website"],
    },
    {
      id: "delete",
      question: "Delete a testimonial",
      answer: [
        "Deleting removes the entry and its screenshot for good. If you only want to take it off the website for now, hide or unpublish it instead.",
      ],
      steps: [
        "Click the red bin on the card.",
        "In **DELETE TESTIMONIAL**, click **Delete**.",
      ],
      guide: [
        {
          target: "testimonials-delete",
          title: "Delete",
          body: "Click the red bin. A box asks *Are you sure you want to delete this testimonial?* Click **Delete** to confirm, or **Cancel**.",
          action: "click",
          commits: true,
          missing: NO_CARD,
        },
      ],
      followUps: ["delete-many", "cant-delete"],
    },
    {
      id: "delete-many",
      question: "Delete several testimonials at once",
      answer: ["Tick the entries you want to remove, then delete them together."],
      steps: [
        "Tick the square box at the left of each card (or click **Select All Filtered** to tick every card the search and filter show).",
        "Click **Delete Selected**.",
        "In **DELETE TESTIMONIALS**, click **Delete**. This cannot be undone.",
      ],
      guide: [
        {
          target: "testimonials-list",
          title: "Tick the cards",
          body: "Tick the square box at the left of each card you want to remove.",
        },
        {
          target: "testimonials-bulk",
          title: "Delete Selected",
          body: "The count changes to how many you ticked. Click **Delete Selected**, then **Delete** in the box that opens. **Clear Selection** unticks everything.",
          action: "click",
          commits: true,
        },
      ],
      followUps: ["delete", "cant-delete"],
    },
    {
      id: "cant-delete",
      question: "Why does a testimonial stay after I delete it?",
      answer: [
        "Only a full admin can delete. A sub-admin account can add, edit, show and hide testimonials. If a sub-admin clicks delete, the page says *Not deleted — Only a full admin can delete this.* and nothing is removed.",
        "This is on purpose: a mistaken edit can be fixed, a deletion cannot. Hide it instead, or ask a full admin to delete it.",
      ],
      followUps: ["show-on-website", "delete"],
    },
    {
      id: "where-shown",
      question: "Where do testimonials appear on the website?",
      answer: [
        "- The **/testimonials** page: the Google review screenshots that show (at most 3), a **Read all reviews on Google** button to your Google listing, then the published member stories.",
        "- The homepage **Testimonials** section: the same Google review screenshots only. With none showing, the section is hidden.",
        "The headings and the button text are edited in **Content → Homepage** and **Content → Pages**, not here. The button opens the Google Maps link saved on your **Location**.",
        "Changes reach visitors within a few minutes. Someone who already has the page open sees them after reloading it.",
      ],
      followUps: ["show-on-website", "member-story"],
    },
    {
      id: "empty-page",
      question: "The page shows no testimonials",
      answer: [
        "The list says *No testimonials found* when nothing matches:",
        "- **A search or filter is on**: clear the search box and set the filter back to **All Sources**. A filter that is on has a green border.",
        "- **Nothing added yet**: click **+ Add Testimonial** to add the first one.",
        "- **Still loading**: grey boxes mean the list is loading. Wait a moment, or click refresh.",
      ],
      guide: [
        {
          target: "testimonials-search",
          title: "Clear the search",
          body: "Empty this box if something is typed in it.",
        },
        {
          target: "testimonials-source-filter",
          title: "Check the filter",
          body: "Set it back to **All Sources**.",
        },
        {
          target: "testimonials-refresh",
          title: "Refresh",
          body: "Still empty? Click refresh to load the latest list.",
        },
        {
          target: "testimonials-add",
          title: "Add the first one",
          body: "No testimonials at all? Click **+ Add Testimonial** to add one.",
        },
      ],
      followUps: ["google-review", "member-story"],
    },
  ],
};

export default TESTIMONIALS_HELP;
