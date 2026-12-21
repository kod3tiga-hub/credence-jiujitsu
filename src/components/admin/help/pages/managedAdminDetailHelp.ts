import { PAGE_TOUR_ID, type GuideStep, type PageHelp } from "../adminHelpTypes";

/** Opens the Reset Password window; both reset walkthroughs start with it. */
const OPEN_RESET: GuideStep = {
  target: "access-detail-reset",
  title: "Reset Password",
  body: "Click **Reset Password** at the top.",
  action: "click",
};

const MANAGED_ADMIN_DETAIL_HELP: PageHelp = {
  path: "/admin/access-management/:id",
  slug: "access-detail",
  title: "Sub-admin Detail",
  section: "STUDIO",
  order: 9,
  summary: "Change one sub-admin's pages, reset their password, or turn their account off or on.",
  howToOpen: "Open **Access Management**, then click the eye icon on a sub-admin's row.",
  captureFrom: { path: "/admin/access-management", click: "access-view" },
  intro:
    "Hi! This is the **Admin Detail** page of one sub-admin. Here you change the pages they may open, give them a new password, or turn their account off or on. What would you like to do?",
  menu: [PAGE_TOUR_ID, "change-pages", "reset-auto", "reset-manual", "deactivate", "reactivate", "what-sub-admin-can", "not-found"],
  sourceFiles: [
    "src/pages/admin/access/ManagedAdminDetail.tsx",
    "src/components/admin/access/AccessPermissionChecklist.tsx",
  ],
  topics: [
    {
      id: PAGE_TOUR_ID,
      question: "What is this page? (quick tour)",
      answer: [
        "This page belongs to one sub-admin (labelled **Admin -1**, **Admin -2** and so on). It shows their account and the admin pages they may open, and lets you change them.",
        "The tour points out each part of the page.",
      ],
      guide: [
        {
          target: "access-detail-info",
          title: "Account Information",
          body: "Name, email, label, whether the account is **Active**, when it was made (**Dibuat**) and when they last signed in (**Login Terakhir**).",
        },
        {
          target: "access-detail-permissions",
          title: "Izin Akses",
          body: "The admin pages this sub-admin may open. Tick or untick pages, then click **Save Changes**.",
        },
        {
          target: "access-detail-reset",
          title: "Reset Password",
          body: "Gives the sub-admin a new password, for example when they forgot it.",
        },
        {
          target: "access-detail-toggle",
          title: "Deactivate / Activate",
          body: "Turns the account off (**Deactivate**) or back on (**Activate**). It happens straight away when you click.",
        },
        {
          target: "access-detail-back",
          title: "Back",
          body: "Goes back to the list of all sub-admins.",
        },
      ],
      followUps: ["change-pages", "reset-auto", "deactivate"],
    },
    {
      id: "change-pages",
      question: "Change the pages this sub-admin can open",
      answer: [
        "Tick the pages they should open and untick the ones they should not. Nothing is saved until you click **Save Changes**.",
        "At least one page must stay ticked. To take away all access, use **Deactivate** instead.",
      ],
      steps: [
        "Under **Izin Akses**, tick the box in front of a group to give all its pages, or click the group's name to open it and tick single pages.",
        "As soon as you change something, **Save Changes** and **Cancel** appear.",
        "Click **Save Changes**. The message *Permissions berhasil disimpan* appears.",
        "Changed your mind? Click **Cancel** to put the ticks back the way they were.",
      ],
      guide: [
        {
          target: "access-perm-group",
          title: "A whole group",
          body: "The box on the left ticks or unticks every page of the group. Click the group's name to open it.",
          action: "click",
          clickTarget: "access-perm-group-name",
        },
        {
          target: "access-perm-page",
          title: "Tick or untick pages",
          body: "Tick each page this sub-admin may open, untick the ones they should lose.",
          action: "click",
          missing: "Click a group's name to open it and see its pages.",
        },
        {
          target: "access-detail-save",
          title: "Save",
          body: "Click **Save Changes**. It only appears after you change a tick, and stays grey while no page is ticked.",
          action: "click",
          commits: true,
          missing: "Change at least one tick first: **Save Changes** only appears when something changed.",
        },
      ],
      followUps: ["what-sub-admin-can", "save-missing", "when-changes-apply"],
    },
    {
      id: "save-missing",
      question: "Why don't I see the Save Changes button?",
      answer: [
        "**Save Changes** only appears after you tick or untick a page. Until then there is nothing to save.",
        "It is grey when no page is ticked at all: a sub-admin must keep at least one page. The page count shows *0 pages selected* in that case.",
      ],
      guide: [
        {
          target: "access-detail-permissions",
          title: "Change a tick first",
          body: "Tick or untick a page in this list. **Save Changes** then appears at the top right and at the bottom.",
        },
      ],
      followUps: ["change-pages"],
    },
    {
      id: "when-changes-apply",
      question: "When does the sub-admin notice the change?",
      answer: [
        "Saving is immediate on the system's side: a page you untick can no longer be changed by them from that moment.",
        "Their sidebar and the pages they can open follow the new list the next time their app loads, for example when they refresh the page or sign in again. A page they lost then shows *ACCESS DENIED*.",
      ],
      followUps: ["change-pages", "what-sub-admin-can"],
    },
    {
      id: "reset-auto",
      question: "Give a sub-admin a new password (made by the system)",
      answer: [
        "The system makes a strong random password of 16 characters and shows it to you **once**.",
        "Their old password stops working straight away.",
      ],
      steps: [
        "Click **Reset Password** at the top.",
        "Keep **Generate automatically** selected.",
        "Click **Reset Password** in the window.",
        "The new password appears under **✓ Password Reset**. Click **Copy** and give it to the person privately.",
        "Click **Selesai** to close.",
      ],
      guide: [
        OPEN_RESET,
        {
          target: "access-detail-reset-auto",
          title: "Generate automatically",
          body: "Keep this option selected. The system makes the password for you.",
          action: "click",
        },
        {
          target: "access-detail-reset-confirm",
          title: "Reset",
          body: "Click **Reset Password**. The old password stops working straight away.",
          action: "click",
          commits: true,
        },
        {
          target: "access-detail-reset-result",
          title: "The new password",
          body: "Click **Copy** and give it to the person privately. It is shown only this once.",
          missing: "The new password appears here after you click **Reset Password**.",
        },
        {
          target: "access-detail-reset-done",
          title: "Close",
          body: "Click **Selesai** when you have copied it.",
          action: "click",
          missing: "This button appears after the new password has been made.",
        },
      ],
      followUps: ["reset-manual", "lost-password"],
    },
    {
      id: "reset-manual",
      question: "Set a sub-admin's new password myself",
      answer: [
        "You can type the new password yourself, at least 8 characters. Their old password stops working straight away.",
        "After saving the window closes with the message *Password reset*. The password is not shown again, so give it to the person before you close the window.",
      ],
      steps: [
        "Click **Reset Password** at the top.",
        "Choose **Set it manually**.",
        "Type the new password (at least 8 characters). Click **Show** to check what you typed.",
        "Click **Reset Password**.",
      ],
      guide: [
        OPEN_RESET,
        {
          target: "access-detail-reset-manual",
          title: "Set it manually",
          body: "Click this option, then type the new password in the box that appears (at least 8 characters).",
          action: "click",
        },
        {
          target: "access-detail-reset-confirm",
          title: "Reset",
          body: "Click **Reset Password**. It stays grey until the password has 8 characters or more.",
          action: "click",
          commits: true,
        },
      ],
      followUps: ["reset-auto", "lost-password"],
    },
    {
      id: "lost-password",
      question: "I closed the window before copying the password",
      answer: [
        "The password cannot be shown again. Nobody, not even a full admin, can look it up later.",
        "Just reset it once more with **Reset Password** and copy the new one this time. The previous one stops working.",
        "The sub-admin can also change their password themselves after signing in, in **Settings → Change Password**.",
      ],
      followUps: ["reset-auto", "reset-manual"],
    },
    {
      id: "deactivate",
      question: "Deactivate this sub-admin",
      answer: [
        "Deactivating stops the sub-admin from using the admin panel, for example when they leave the team. Their account, label and page list are kept, so you can turn it back on later.",
        "It happens **straight away when you click**: there is no confirmation window. The status changes to **Inactive**.",
        "Saving changes stops working for them at once. If they happen to be signed in, the admin pages disappear at the latest when the app reloads or they sign in again.",
        "Sub-admin accounts cannot be deleted; deactivating is how you remove access.",
      ],
      guide: [
        {
          target: "access-detail-toggle",
          title: "Deactivate",
          body: "Click **Deactivate**. It takes effect straight away.",
          action: "click",
          commits: true,
        },
      ],
      followUps: ["reactivate", "what-sub-admin-can"],
    },
    {
      id: "reactivate",
      question: "Turn this sub-admin back on",
      answer: [
        "For an inactive sub-admin the button at the top says **Activate**.",
        "Click it. The status changes to **Active** and they can sign in again with their current password and the same pages as before.",
      ],
      guide: [
        {
          target: "access-detail-toggle",
          title: "Activate",
          body: "On an inactive sub-admin this button says **Activate**. Click it to turn the account back on.",
          action: "click",
          commits: true,
        },
      ],
      followUps: ["deactivate", "reset-auto"],
    },
    {
      id: "what-sub-admin-can",
      question: "What can a sub-admin do, and not do?",
      answer: [
        "A sub-admin **can**:",
        "- open the **Dashboard**, **Change Password** and the **User Manual** (always)",
        "- open the pages ticked under **Izin Akses**, and add or change things on them",
        "A sub-admin **cannot**, whatever you tick:",
        "- **delete** anything (deleting is kept for full admins)",
        "- open **Access Management** or **Backup & Restore**",
        "- use a few buttons kept for full admins, such as **Add Member**, **Import**, **Add Coach** and deleting a coach",
        "Ticking a page does not open the pages below it that have their own tick: **Members** does not include **Send Notification**.",
      ],
      followUps: ["change-pages", "when-changes-apply"],
    },
    {
      id: "info-fields",
      question: "What do the account details mean?",
      answer: [
        "- **Full Name** and **Email**: the person and the email they sign in with. These cannot be changed here.",
        "- **Label**: the sub-admin's number, like **Admin -3**. The Activity Log uses it to show what each sub-admin did.",
        "- **Status**: **Active** (can sign in) or **Inactive** (turned off).",
        "- **Dibuat**: the date the account was made.",
        "- **Login Terakhir**: when they last signed in, or *Never signed in*.",
      ],
      guide: [
        {
          target: "access-detail-info",
          title: "Account Information",
          body: "The account's details. To change the name or email, ask the person who manages the system.",
        },
      ],
      followUps: ["deactivate", "reset-auto"],
    },
    {
      id: "not-found",
      question: "The page says \"Account not found\"",
      answer: [
        "You see *This account does not exist, or you don't have access to it.* when:",
        "- the link you opened points to an account that is not a sub-admin (for example a full admin, a member or a mistyped address)",
        "- the list of sub-admins could not be loaded",
        "Click **Back** and open the sub-admin again from **Access Management** with the eye icon.",
      ],
      followUps: ["what-sub-admin-can"],
    },
  ],
};

export default MANAGED_ADMIN_DETAIL_HELP;
