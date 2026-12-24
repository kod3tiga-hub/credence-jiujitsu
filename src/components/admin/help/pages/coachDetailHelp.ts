import { PAGE_TOUR_ID, type GuideStep, type PageHelp } from "../adminHelpTypes";

/** Turns on edit mode; every editing walkthrough starts with it. */
const START_EDITING: GuideStep[] = [
  {
    target: "coach-detail-edit",
    title: "Edit Profile",
    body: "Click **Edit Profile**. The fields become editable.",
    action: "click",
    missing: "You are already editing. Carry on with the next step.",
  },
];

/** The last step of every editing walkthrough. */
const SAVE_COACH: GuideStep = {
  target: "coach-detail-save",
  title: "Save Coach",
  body: "Click **Save Coach**. You see *Coach updated*. Nothing is saved until you click it.",
  action: "click",
  commits: true,
};

const COACH_DETAIL_HELP: PageHelp = {
  path: "/admin/coaches/:id",
  slug: "coach-detail",
  title: "Coach Detail",
  section: "SETUP",
  order: 3.5,
  summary: "Edit one coach's public profile, switch them on or off, and see their classes, activity and students.",
  howToOpen: "Open **Coaches**, then click a coach's photo, name or pencil icon.",
  captureFrom: { path: "/admin/coaches", click: "coaches-edit" },
  intro:
    "Hi! This is the **Coach Detail** page. Here you edit one coach's profile, switch them active or inactive, and see the classes they teach. What would you like to do?",
  menu: [PAGE_TOUR_ID, "edit-profile", "change-photo", "change-belt", "active-toggle", "display-order", "see-schedule", "check-ins", "password"],
  sourceFiles: ["src/pages/admin/coaches/CoachDetail.tsx"],
  topics: [
    {
      id: PAGE_TOUR_ID,
      question: "What is this page? (quick tour)",
      answer: [
        "**Coach Detail** shows everything about one coach. What you fill in here is what visitors see on the coach's page on the website.",
        "The tour points out each part of the page.",
      ],
      guide: [
        {
          target: "coach-detail-back",
          title: "Back",
          body: "Goes back to the **Coaches** list.",
        },
        {
          target: "coach-detail-edit",
          title: "Edit Profile",
          body: "Makes the page editable. When you are done, click **Save Coach**.",
          missing: "You are editing right now; the **Save Coach** button is in its place.",
        },
        {
          target: "coach-detail-hero",
          title: "The coach",
          body: "Photo, belt, name, title, the year they started, and whether they are **Active**.",
        },
        {
          target: "coach-detail-stats",
          title: "The numbers",
          body: "**Yrs Teaching** and **Medals** are typed in by you. **Students** and **Classes / Wk** are counted from the schedule and bookings.",
        },
        {
          target: "coach-detail-tabs",
          title: "Four tabs",
          body: "**Profile** (what the website shows), **Schedule** (weekly classes), **Activity** (past classes and attendance) and **Students** (who trains in their classes).",
        },
      ],
      followUps: ["edit-profile", "active-toggle", "see-schedule"],
    },
    {
      id: "edit-profile",
      question: "Edit the coach's profile",
      answer: [
        "Click **Edit Profile**: the name, title, belt, photo and every field on the **Profile** tab become editable. Click **Save Coach** to save, or the **×** to cancel and throw the changes away.",
        "While you edit, an amber *● Unsaved changes* reminder shows next to the status.",
      ],
      steps: [
        "Click **Edit Profile** at the top right.",
        "Change what you need: name, title, bio, contact, specializations, and so on.",
        "Click **Save Coach**.",
      ],
      guide: [
        ...START_EDITING,
        {
          target: "coach-detail-bio",
          title: "Biography",
          body: "**Short Bio** shows on the coach cards, **Full Bio** and **Teaching Philosophy** on the coach's own page.",
          missing: "Open the **Profile** tab to see the biography.",
        },
        {
          target: "coach-detail-settings",
          title: "Settings",
          body: "The web address (**Slug**), **Experience Years**, **Display Order** and **Gender**.",
          missing: "Open the **Profile** tab to see the settings.",
        },
        SAVE_COACH,
      ],
      followUps: ["change-photo", "change-belt", "cancel-edit"],
    },
    {
      id: "cancel-edit",
      question: "Cancel my changes",
      answer: [
        "Click the **×** next to **Save Coach**. Every change since you clicked **Edit Profile** is thrown away and the page shows the saved profile again.",
      ],
      guide: [
        ...START_EDITING,
        {
          target: "coach-detail-cancel",
          title: "Cancel",
          body: "Click the **×** to throw away your changes.",
        },
      ],
      followUps: ["edit-profile"],
    },
    {
      id: "change-photo",
      question: "Change the coach's photo",
      answer: [
        "There are two pictures: the **profile photo** (cards and lists) and an optional **Detail Page Hero Image** (the big cover on the coach's own page; the profile photo is used when it is empty).",
        "After choosing a file, the **CROP PHOTO** window opens with a frame already in the right shape (tall for the profile photo, wide for the cover). Drag the frame to move it, or drag a corner or side to resize it. **Change photo** picks another file; **Crop & save** keeps the part inside the frame. With **Detail Page Image Framing** you can then move and zoom the cover without uploading again.",
      ],
      steps: [
        "Click **Edit Profile**.",
        "Click the photo (it shows **Upload Photo**) and choose a picture.",
        "Drag the frame over the part to keep and click **Crop & save**.",
        "Optional: on the **Profile** tab, use **Upload Hero** for the cover picture.",
        "Click **Save Coach**.",
      ],
      guide: [
        ...START_EDITING,
        {
          target: "coach-detail-photo-upload",
          title: "Upload Photo",
          body: "Click the photo and choose a picture. In the **CROP PHOTO** window, drag the frame over the face and click **Crop & save**.",
        },
        {
          target: "coach-detail-hero-image",
          title: "Cover picture (optional)",
          body: "Click **Upload Hero** for the big cover on the coach's page, or **Remove** to go back to the profile photo.",
          missing: "Open the **Profile** tab to see the cover picture.",
        },
        {
          target: "coach-detail-framing",
          title: "Framing",
          body: "Move the sliders to choose which part of the picture shows, and how zoomed in.",
          missing: "Open the **Profile** tab to see the framing controls.",
        },
        SAVE_COACH,
      ],
      followUps: ["edit-profile"],
    },
    {
      id: "change-belt",
      question: "Change the coach's belt",
      answer: [
        "In edit mode a belt picker appears under the belt. Pick the colour and the degree (**—**, 1° to 4°).",
        "This is the belt on the coach's **public profile**. The coach's own training belt (if they also train as a student) is kept separately and does not change.",
      ],
      guide: [
        ...START_EDITING,
        {
          target: "coach-detail-belt",
          title: "Belt and degree",
          body: "Pick the belt colour, then click the degree.",
        },
        SAVE_COACH,
      ],
      followUps: ["edit-profile"],
    },
    {
      id: "active-toggle",
      question: "Switch a coach active or inactive",
      answer: [
        "The **Active** / **Inactive** label under the name is a switch, but only in edit mode.",
        "Saving **Inactive** hides the coach from the website and **stops them from signing in** to the coach app. Their classes, check-ins and bookings stay in the history. Saving **Active** again lets them sign in again.",
      ],
      steps: [
        "Click **Edit Profile**.",
        "Click the **Active** label so it turns red **Inactive** (or the other way round).",
        "Click **Save Coach**.",
      ],
      guide: [
        ...START_EDITING,
        {
          target: "coach-detail-active",
          title: "Active / Inactive",
          body: "Click the label to switch it. Point at it with the mouse to see what it does.",
        },
        SAVE_COACH,
      ],
      followUps: ["toggle-greyed", "still-in-schedule"],
    },
    {
      id: "toggle-greyed",
      question: "Why can't I click the Active label?",
      answer: [
        "The label only works in edit mode, so a status is never changed by accident. Click **Edit Profile** first, switch it, then click **Save Coach**.",
        "Sub-admins with access to Coaches may switch it too.",
      ],
      followUps: ["active-toggle"],
    },
    {
      id: "still-in-schedule",
      question: "I deactivated a coach. Are their classes removed?",
      answer: [
        "No. Deactivating does not change the schedule. Their weekly classes stay where they are.",
        "Give those classes to another coach in **Schedule**.",
      ],
      followUps: ["see-schedule"],
    },
    {
      id: "display-order",
      question: "Change where the coach appears in the list",
      answer: [
        "Coaches are sorted by **Display Order**, smallest number first. Coaches with the same number are sorted by name.",
      ],
      guide: [
        ...START_EDITING,
        {
          target: "coach-detail-order",
          title: "Display Order",
          body: "Type a number. 0 comes first.",
          missing: "Open the **Profile** tab to see **Display Order**.",
        },
        SAVE_COACH,
      ],
      followUps: ["edit-profile"],
    },
    {
      id: "contact",
      question: "Why are the email and phone hidden with dots?",
      answer: [
        "To protect the coach's privacy, the contact details are partly hidden. Click the eye icon next to them to show them.",
        "These are contact details on the coach profile. Changing the email here does **not** change the email the coach signs in with.",
      ],
      guide: [
        {
          target: "coach-detail-contact",
          title: "Contact",
          body: "Click the eye icon to show or hide the email and phone.",
          missing: "No contact details are saved for this coach. Add them with **Edit Profile**.",
        },
      ],
      followUps: ["password"],
    },
    {
      id: "see-schedule",
      question: "See the classes this coach teaches",
      answer: [
        "The **Schedule** tab lists the coach's weekly classes, and below them the classes they teach in the next 14 days as they will run: a date changed to or away from this coach, a one-time class and a cancelled date are all shown there.",
        "Classes where the coach is an extra coach are listed too.",
      ],
      steps: [
        "Click the **Schedule** tab.",
        "Click a day to show only that day (click it again to show all). Grey days have no class.",
        "Below the table, **Next 14 days** lists each coming class with its date. The **Session** column says when it differs from the weekly schedule.",
      ],
      guide: [
        {
          target: "coach-detail-tabs",
          title: "Open the Schedule tab",
          body: "Click **Schedule**.",
          action: "click",
        },
        {
          target: "coach-detail-days",
          title: "Filter by day",
          body: "Click a day to see only its classes. The dots show how many classes that day has.",
        },
        {
          target: "coach-detail-schedule-table",
          title: "Weekly classes",
          body: "Day, time, class and capacity. Click a row to open its next session in **Bookings**.",
          missing: "This coach has no weekly classes. Assign them in **Schedule**.",
        },
        {
          target: "coach-detail-upcoming",
          title: "Next 14 days",
          body: "The coach's coming classes, date by date, with any change for that date. Click a row to open that session in **Bookings**.",
        },
      ],
      followUps: ["see-activity", "check-ins"],
    },
    {
      id: "see-activity",
      question: "See past classes and attendance",
      answer: [
        "The **Activity** tab lists the past classes this coach taught — the coach set for that date, or who checked in — with how many booked members came (**Attendance**) and the **Rate**: green is 75% or more, amber 50% or more.",
        "Pick **This Week**, **This Month**, **This Year** or **All Time** at the top right.",
      ],
      guide: [
        {
          target: "coach-detail-tabs",
          title: "Open the Activity tab",
          body: "Click **Activity**.",
          action: "click",
        },
        {
          target: "coach-detail-activity-filter",
          title: "Period",
          body: "Choose the period to look at.",
        },
        {
          target: "coach-detail-activity-stats",
          title: "Summary",
          body: "Classes this month, the average attendance, and how many classes are in the period.",
        },
        {
          target: "coach-detail-activity-table",
          title: "Past classes",
          body: "One row per class held, with the members who came out of those who booked.",
          missing: "No past classes with bookings in this period. Pick **All Time**.",
        },
      ],
      followUps: ["check-ins", "see-students"],
    },
    {
      id: "check-ins",
      question: "Did the coach show up? (coach check-ins)",
      answer: [
        "Coaches check in themselves from the coach app with one tap (staff can also check them in from **Bookings**). Those check-ins are **not** on this page: the **Activity** tab only counts the members who attended.",
        "To see a coach's check-ins:",
        "- for one class: **Bookings** → open the class → **Coach Check-in**",
        "- for a period: **Reports** → **Coach** → **Coach Attendance** (On Time, Late, Missed)",
      ],
      followUps: ["see-activity"],
    },
    {
      id: "see-students",
      question: "See who trains in this coach's classes",
      answer: [
        "The **Students** tab lists members who booked the classes this coach taught, with their package and its dates. Dates in red mean the package has ended.",
        "Click a student (or the eye icon) to open their member page.",
      ],
      guide: [
        {
          target: "coach-detail-tabs",
          title: "Open the Students tab",
          body: "Click **Students**.",
          action: "click",
        },
        {
          target: "coach-detail-students",
          title: "Students",
          body: "Click a row to open the member.",
          missing: "Nobody has booked this coach's classes yet.",
        },
      ],
      followUps: ["see-activity"],
    },
    {
      id: "password",
      question: "How do I reset a coach's password?",
      answer: [
        "You can't, and that is on purpose: a coach owns their password, so there is no reset button for coaches.",
        "- Forgot it: the coach clicks *Forgot password?* on the sign-in page and uses the email you registered for them.",
        "- Wants a new one: the coach changes it in their own Coach Profile in the app.",
        "The temporary password from **Add Coach** is only shown once, when the coach is created.",
      ],
      followUps: ["contact"],
    },
    {
      id: "empty-page",
      question: "The page is empty or a tab shows nothing",
      answer: [
        "- *Coach not found.*: the coach was deleted or the link is wrong. Click **Back to coaches**.",
        "- *No profile information added yet.*: nothing is filled in. Click **Edit profile** to add details.",
        "- *No classes assigned to this coach*: give them classes in **Schedule**.",
        "- *No activity recorded yet* / *No attendance data yet*: their classes have no past bookings yet.",
        "**Show me** still works on an empty page: when a button is not on the screen, I show a photo of what it looks like instead.",
      ],
      guide: [
        {
          target: "coach-detail-profile-empty",
          title: "Empty profile",
          body: "Nothing is filled in yet. Click **Edit profile** in this line to start.",
          missing: "This coach's profile already has information.",
        },
        {
          target: "coach-detail-tabs",
          title: "Open the Schedule tab",
          body: "Click **Schedule** to check the coach's classes.",
          action: "click",
        },
        {
          target: "coach-detail-schedule-empty",
          title: "No classes",
          body: "This coach has no weekly classes yet.",
          missing: "This coach has weekly classes, so the list is not empty.",
        },
      ],
      followUps: ["edit-profile", "see-schedule"],
    },
  ],
};

export default COACH_DETAIL_HELP;
