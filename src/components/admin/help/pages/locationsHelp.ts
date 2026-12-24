import { PAGE_TOUR_ID, type GuideStep, type PageHelp } from "../adminHelpTypes";

/** Opens the edit form of the first location; most Locations walkthroughs start with it. */
const EDIT_A_LOCATION: GuideStep[] = [
  {
    target: "locations-list",
    title: "Find the location",
    body: "Every academy location is listed here. The main one is at the top with a **Main** label.",
    missing: "There are no locations yet. Click **+ Add Location** to add the academy's address first.",
  },
  {
    target: "locations-edit",
    title: "Edit",
    body: "Click the pencil icon on the right of the location.",
    action: "click",
    missing: "There are no locations yet. Click **+ Add Location** to add one.",
  },
];

const LOCATIONS_HELP: PageHelp = {
  path: "/admin/settings/locations",
  slug: "locations",
  title: "Locations",
  section: "STUDIO",
  order: 4,
  summary: "Keep the academy's address, phone and map link up to date for the website.",
  intro:
    "Hi! This is the **Locations** page. Here you keep the academy's address, phone number and Google Maps link that the website shows. What would you like to do?",
  menu: [PAGE_TOUR_ID, "edit-location", "add-location", "map-link", "which-location", "opening-hours", "delete-location", "empty-page"],
  sourceFiles: ["src/pages/admin/classes/LocationsManager.tsx"],
  topics: [
    {
      id: PAGE_TOUR_ID,
      question: "What is this page? (quick tour)",
      answer: [
        "**Locations** holds the academy's address. The website's **Locations** page and the location section on the homepage (address, map and **Get Directions** button) read it from here.",
        "The website shows one location: the active location marked **Main**.",
      ],
      guide: [
        {
          target: "locations-add",
          title: "Add Location",
          body: "Opens an empty form to add a new location.",
        },
        {
          target: "locations-list",
          title: "Your locations",
          body: "Each card shows the address, the phone and a **View on Maps** link. **Main** marks the one the website shows, **Inactive** one that is hidden.",
          missing: "There are no locations yet, so this list is empty.",
        },
        {
          target: "locations-edit",
          title: "Edit",
          body: "The pencil opens the location's form so you can change the address, phone or map link.",
          missing: "There are no locations yet.",
        },
        {
          target: "locations-delete",
          title: "Delete",
          body: "The red bin removes the location for good, after you confirm.",
          missing: "There are no locations yet.",
        },
      ],
      followUps: ["edit-location", "which-location", "add-location"],
    },
    {
      id: "edit-location",
      question: "Change the academy's address or phone",
      answer: [
        "Edit the location and save. The website shows the new address and map to visitors right away.",
      ],
      steps: [
        "Click the pencil icon on the location.",
        "Change the **Address**, **City**, **Phone** or any other field.",
        "Click **Save Location**. You see *Location updated*.",
      ],
      guide: [
        ...EDIT_A_LOCATION,
        {
          target: "locations-address",
          title: "Change the details",
          body: "Change the address here. City, state, postal code, country and phone are just below.",
        },
        {
          target: "locations-save",
          title: "Save",
          body: "Click **Save Location**. Changed your mind? Click **Cancel**.",
          action: "click",
          commits: true,
        },
      ],
      followUps: ["which-phone", "map-link", "save-error"],
    },
    {
      id: "add-location",
      question: "Add a new location",
      answer: [
        "Adding a location does not change the website unless it is the active **Main** location.",
        "**Name**, **Address**, **City** and **Country** must be filled in. Country starts as *Indonesia*.",
      ],
      steps: [
        "Click **+ Add Location**.",
        "Fill in the name, address, city, state, postal code, country and phone.",
        "Paste the **Google Maps URL** if you have one.",
        "Turn on **Main Location** if the website should show this address.",
        "Click **Save Location**. You see *Location added*.",
      ],
      guide: [
        {
          target: "locations-add",
          title: "Add Location",
          body: "Click **+ Add Location**.",
          action: "click",
        },
        {
          target: "locations-name",
          title: "Name",
          body: "Give the location a name, for example the academy's name.",
        },
        {
          target: "locations-address",
          title: "Address",
          body: "Type the street address. Fill in city, state, postal code, country and phone below it.",
        },
        {
          target: "locations-maps-url",
          title: "Google Maps URL (optional)",
          body: "Paste the link from Google Maps. It must start with *http://* or *https://*.",
        },
        {
          target: "locations-main",
          title: "Main Location",
          body: "Turn this on if the website should show this address.",
        },
        {
          target: "locations-save",
          title: "Save",
          body: "Click **Save Location**.",
          action: "click",
          commits: true,
        },
      ],
      followUps: ["which-location", "save-error", "opening-hours"],
    },
    {
      id: "map-link",
      question: "Set the Google Maps link",
      answer: [
        "The **Google Maps URL** is where the website's **Get Directions** button goes.",
        "Without a link, the homepage still shows a map found from the address, but the **Get Directions** button on the Locations page is hidden.",
        "The map picture itself is always drawn from the address, so keep the address correct.",
      ],
      steps: [
        "Open the location in Google Maps and copy the link (**Share → Copy link**).",
        "Edit the location on this page.",
        "Paste the link into **Google Maps URL**.",
        "Click **Save Location**.",
      ],
      guide: [
        ...EDIT_A_LOCATION,
        {
          target: "locations-maps-url",
          title: "Google Maps URL",
          body: "Paste the link. It must start with *http://* or *https://*.",
        },
        {
          target: "locations-save",
          title: "Save",
          body: "Click **Save Location**.",
          action: "click",
          commits: true,
        },
      ],
      followUps: ["edit-location"],
    },
    {
      id: "which-location",
      question: "Which location does the website show?",
      answer: [
        "The website shows only one location: an **active** location, with the **Main** one first.",
        "- Turn **Main Location** on for the academy's real address.",
        "- Turn **Active** off to hide a location from the website without deleting it. Its card then shows **Inactive**.",
        "Keep only one location marked **Main**. The page lets you mark several, and then the website picks one of them.",
      ],
      guide: [
        ...EDIT_A_LOCATION,
        {
          target: "locations-main",
          title: "Main Location",
          body: "On: this is the academy's primary address, the one the website shows.",
        },
        {
          target: "locations-active",
          title: "Active",
          body: "Off: the location is hidden from the website but kept here.",
        },
        {
          target: "locations-save",
          title: "Save",
          body: "Click **Save Location** to apply the switches.",
          action: "click",
          commits: true,
        },
      ],
      followUps: ["hide-location", "edit-location"],
    },
    {
      id: "hide-location",
      question: "Hide a location without deleting it",
      answer: ["Turn off **Active**. The location stays on this page with an **Inactive** label but the website no longer shows it."],
      steps: [
        "Click the pencil icon on the location.",
        "Turn off **Active**.",
        "Click **Save Location**.",
      ],
      guide: [
        ...EDIT_A_LOCATION,
        {
          target: "locations-active",
          title: "Turn off Active",
          body: "Click the switch so it turns grey.",
        },
        {
          target: "locations-save",
          title: "Save",
          body: "Click **Save Location**.",
          action: "click",
          commits: true,
        },
      ],
      followUps: ["which-location", "delete-location"],
    },
    {
      id: "which-phone",
      question: "Which phone number shows where on the website?",
      answer: [
        "There are two phone numbers:",
        "- The **Phone** on this page shows in the location section of the **homepage**, and is the number Google is given.",
        "- The **Contact Phone** in **Settings → Site Settings** shows on the website's **Locations** page.",
        "If the academy's number changes, update both.",
      ],
      followUps: ["edit-location"],
    },
    {
      id: "opening-hours",
      question: "How do I change the opening hours?",
      answer: [
        "Edit the main location and use **Opening hours**. Each row is a day (or range of days) and its hours.",
        "Write the days as *Monday - Friday* or *Saturday* and the hours as *06:00 - 21:00*: the website works out *Open Now* from them. Leave the list empty to show the default hours.",
      ],
      steps: [
        "Click the pencil icon on the main location.",
        "Under **Opening hours**, change a row, click **Add hours row**, or remove a row with ✕.",
        "Click **Save Location**.",
      ],
      guide: [
        ...EDIT_A_LOCATION,
        {
          target: "locations-hours",
          title: "Opening hours",
          body: "One row per day or range of days: the days on the left, the hours on the right. Rows with an empty side are not saved.",
        },
        {
          target: "locations-hours-add",
          title: "Add a row",
          body: "Adds an empty row for another day.",
        },
        {
          target: "locations-save",
          title: "Save",
          body: "Click **Save Location**. The website shows the new hours.",
          action: "click",
          commits: true,
        },
      ],
      followUps: ["which-location"],
    },
    {
      id: "delete-location",
      question: "Delete a location",
      answer: [
        "Deleting removes the location for good. It cannot be undone.",
        "If you delete the main location, the website shows the next active location, or no address at all when there is none. To hide a location for a while, turn off **Active** instead.",
      ],
      steps: [
        "Click the red bin on the location.",
        "Read the warning in **DELETE LOCATION**.",
        "Click **Delete**. Changed your mind? Click **Cancel**.",
      ],
      guide: [
        {
          target: "locations-delete",
          title: "Delete",
          body: "Click the red bin on the location you want to remove.",
          action: "click",
          missing: "There are no locations to delete.",
        },
        {
          target: "locations-delete-confirm",
          title: "Confirm",
          body: "Click **Delete**. The location is removed for good.",
          action: "click",
          commits: true,
        },
      ],
      followUps: ["hide-location"],
    },
    {
      id: "save-error",
      question: "Why won't the location save?",
      answer: [
        "A red message names what is wrong:",
        "- *Name is required*, *Address is required*, *City is required* or *Country is required*: fill in that field.",
        "- *Must be a valid URL starting with http(s)://*: the Google Maps link is not a full web address. Copy it again from Google Maps.",
        "- *Couldn't save the location*: the connection dropped. Try again in a moment.",
        "**State / Province**, **Postal Code** and **Phone** show a * but can be left empty.",
      ],
      followUps: ["edit-location", "map-link"],
    },
    {
      id: "not-updated",
      question: "I saved but the website still shows the old address",
      answer: [
        "Check these things:",
        "- The website shows only the active **Main** location. Did you edit that one?",
        "- A browser that opened the website in the last few minutes may keep showing its saved copy for a few minutes. Reload the page later, or open it in a private window.",
      ],
      followUps: ["which-location"],
    },
    {
      id: "empty-page",
      question: "The page shows no locations",
      answer: [
        "*No locations yet* means no address has been added. The website then has no address or map to show.",
        "Click **+ Add Location**, fill in the academy's address and turn on **Main Location**.",
        "Only full admins can open this page. Sub-admins cannot be given access to it.",
      ],
      guide: [
        {
          target: "locations-empty",
          title: "No locations yet",
          body: "Nothing has been added yet.",
          missing: "There are locations on this page, so it is not empty.",
        },
        {
          target: "locations-add",
          title: "Add Location",
          body: "Click **+ Add Location** to add the academy's address.",
        },
      ],
      followUps: ["add-location"],
    },
  ],
};

export default LOCATIONS_HELP;
