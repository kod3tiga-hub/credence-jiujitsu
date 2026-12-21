import { PAGE_TOUR_ID, type GuideStep, type PageHelp } from "../adminHelpTypes";

/** Choosing a file opens the restore check; every restore walkthrough starts with it. */
const PICK_A_FILE: GuideStep[] = [
  {
    target: "backup-restore",
    title: "Choose the backup file",
    body: "Click **Restore from File** and choose a backup file (it ends in **.json**). Nothing changes yet: the page only reads the file and compares it with what is in the system now.",
    action: "click",
  },
  {
    target: "backup-restore-table",
    title: "Tick what to put back",
    body: "One row per settings or content table in the file. **In file** is how many records the backup has, **Now** is how many the system has today. Nothing is ticked at first: tick only the tables you want back.",
    missing: "Choose a backup file first. This list appears in the **RESTORE FROM BACKUP** window after the file has been read.",
  },
];

const BACKUP_RESTORE_HELP: PageHelp = {
  path: "/admin/settings/backup",
  slug: "backup",
  title: "Backup & Restore",
  section: "STUDIO",
  order: 6,
  summary: "Download a copy of the academy's data, and put settings or content back the way they were.",
  intro:
    "Hi! This is the **Backup & Restore** page. Here you download a copy of the academy's data to keep somewhere safe, and put settings or content back from a copy after a mistake. What would you like to do?",
  menu: [PAGE_TOUR_ID, "download-backup", "what-is-in", "restore", "when-not-to-restore", "refused", "who-can-use", "where-keep"],
  sourceFiles: ["src/pages/admin/settings/BackupRestore.tsx"],
  topics: [
    {
      id: PAGE_TOUR_ID,
      question: "What is this page? (quick tour)",
      answer: [
        "**Backup & Restore** makes a copy of the academy's data (members, classes, bookings, payments, website content and more) as one file you download to your computer.",
        "If settings or content are changed or deleted by mistake (classes, the schedule, plans, website text, FAQs…), **Restore from File** puts the tables you tick back the way they were in that file. It never deletes anything and never notifies members. Members, bookings and payments are never changed from this page.",
        "The tour points out each part of the page.",
      ],
      guide: [
        {
          target: "backup-warning",
          title: "Read this first",
          body: "Make a backup before any big change, so you have a copy to put back.",
        },
        {
          target: "backup-tables",
          title: "Choose what to copy",
          body: "Each box is one kind of data (a *table*). A green box is included in the backup. **Select All** ticks all 19, **Deselect All** clears them. A box marked *Backup only* is copied but can never be put back from this page.",
        },
        {
          target: "backup-selected-count",
          title: "How many are ticked",
          body: "Shows how many of the 19 tables are in the next backup.",
        },
        {
          target: "backup-download",
          title: "Download Backup",
          body: "Downloads a copy of the ticked tables as one file on your computer. It does not change anything in the system.",
        },
        {
          target: "backup-restore",
          title: "Restore from File",
          body: "Puts settings and content back from a backup file. Before anything happens, a window lists the tables in the file, lets you tick the ones to put back, and asks for the word **RESTORE** and your password.",
        },
      ],
      followUps: ["download-backup", "what-is-in", "when-not-to-restore"],
    },
    {
      id: "download-backup",
      question: "Download a backup",
      answer: [
        "A backup is a copy of the data on your computer. Making one never changes anything in the system, so you can do it as often as you like.",
      ],
      steps: [
        "Tick the tables you want. For a full copy, click **Select All**.",
        "Click **Download Backup**.",
        "Wait while the button says **Creating backup…**. A file named like *credence-mat-backup-2026-09-30-10-15-00.json* is downloaded.",
        "The message *Backup complete* appears. Move the file to a safe place.",
      ],
      guide: [
        {
          target: "backup-select-all",
          title: "Tick everything",
          body: "Click **Select All** for a full copy. You can also click single boxes below to add or remove a table.",
          action: "click",
        },
        {
          target: "backup-selected-count",
          title: "Check the count",
          body: "It should say **19 of 19 tables selected** for a full copy.",
        },
        {
          target: "backup-download",
          title: "Download",
          body: "Click **Download Backup**. The file is saved to your computer's Downloads folder.",
          action: "click",
        },
      ],
      followUps: ["what-is-in", "where-keep", "backup-errors"],
    },
    {
      id: "what-is-in",
      question: "What is in a backup file?",
      answer: [
        "The file holds every record of the tables you ticked, as they are at the moment you click **Download Backup**. The 19 tables come in two groups:",
        "- **Settings and content — can be put back from this page:** Classes, Class Schedule, Membership Plans, Locations, Page Content, Testimonials, Gallery, FAQs, Announcements, Site Settings, Notification Wording",
        "- **People and money — backup only:** Users & Profiles, Bookings, Invoices, Payment History, User Memberships, Coaches, Belt Promotions, Contact Submissions. They are in your copy, but they come back only from the system's nightly database snapshot, never from this page.",
        "It does **not** hold photos or uploaded files (only the links to them), and it does not hold anyone's sign-in password. Who is an admin or sub-admin is not in it either.",
        "When the page opens, 7 tables are ticked for you: Users & Profiles, Classes, Class Schedule, Bookings, Payment History, Membership Plans and User Memberships.",
      ],
      guide: [
        {
          target: "backup-tables",
          title: "The tables",
          body: "Each box is one table. A green box with a tick goes into the backup.",
        },
        {
          target: "backup-table-item",
          title: "Tick or untick one",
          body: "Click a box to add it to the backup, or click it again to leave it out.",
          action: "click",
        },
      ],
      followUps: ["download-backup", "where-keep"],
    },
    {
      id: "where-keep",
      question: "Where should I keep the backup file?",
      answer: [
        "The file contains members' personal details (names, phone numbers, birth dates) and payment records. Treat it like a private document:",
        "- keep it in a safe, private place, such as the academy's own cloud folder, not a shared or public one",
        "- do not send it in a group chat or by email to people who do not need it",
        "- keep a few recent copies with the date in the name (the file name already has the date and time)",
        "- delete old copies you no longer need",
      ],
      followUps: ["download-backup", "what-is-in"],
    },
    {
      id: "backup-errors",
      question: "It said \"Backup completed with errors\"",
      answer: [
        "The file was still downloaded, but one or more tables could not be read. The message lists them, for example *Could not export: gallery*.",
        "Those tables are missing from the file. Click **Download Backup** again after a moment. If the same table keeps failing, tell the person who manages the system.",
        "If nothing works at all you see *Backup failed* with the reason.",
      ],
      followUps: ["download-backup"],
    },
    {
      id: "download-disabled",
      question: "Why can't I click Download Backup?",
      answer: [
        "**Download Backup** stays grey when no table is ticked. Tick at least one table, or click **Select All**.",
        "It is also grey for a moment while a backup is being made (the button says **Creating backup…**).",
      ],
      guide: [
        {
          target: "backup-select-all",
          title: "Tick the tables",
          body: "Click **Select All**, or tick at least one table.",
          action: "click",
        },
        {
          target: "backup-download",
          title: "Now you can download",
          body: "The button is green again. Click it to download.",
        },
      ],
      followUps: ["download-backup"],
    },
    {
      id: "restore",
      question: "Put settings or content back from a backup file",
      answer: [
        "A restore puts the tables you tick back the way they were in a backup file: records deleted since come back, and records changed since go back to how they were.",
        "It **never deletes** anything: records added after the backup stay. It **never notifies** members, and it never changes a class members are booked on (that is listed as *left as it is*).",
        "Only settings and content can be put back. Members, bookings and payments come back only from the system's nightly database snapshot, which the person who manages the system restores.",
      ],
      steps: [
        "Click **Download Backup** first with **Select All**, so today's data is saved too.",
        "Click **Restore from File** and choose the backup file.",
        "In the **RESTORE FROM BACKUP** window, tick only the tables you want back. Check **In file** and **Now**, and the date under *Backup taken*.",
        "Type **RESTORE** (capital letters) in the first box.",
        "Type your own password in **Your password**.",
        "Click **Yes, Restore … Tables**. When *Restore complete* appears, the page shows what was put back and anything left as it is.",
      ],
      guide: [
        {
          target: "backup-download",
          title: "First, save today's data",
          body: "Before a restore, click **Download Backup** (with **Select All**), so you have today's copy too.",
        },
        ...PICK_A_FILE,
        {
          target: "backup-confirm-word",
          title: "Type RESTORE",
          body: "Type the word **RESTORE** in capital letters. This is to make sure nobody restores by accident.",
          missing: "Choose a backup file first with **Restore from File**.",
        },
        {
          target: "backup-password",
          title: "Your password",
          body: "Type the password you sign in with. The system checks it is really you before anything changes.",
          missing: "Choose a backup file first with **Restore from File**.",
        },
        {
          target: "backup-restore-confirm",
          title: "Restore",
          body: "Click **Yes, Restore … Tables**. It only works when at least one table is ticked and **RESTORE** and your password are typed. Either every ticked table is put back, or nothing changes.",
          action: "click",
          commits: true,
          missing: "Choose a backup file first with **Restore from File**.",
        },
      ],
      followUps: ["when-not-to-restore", "refused", "restore-disabled", "after-restore"],
    },
    {
      id: "when-not-to-restore",
      question: "What can a restore bring back, and what not?",
      answer: [
        "A restore is for **undoing a mistake in settings or content**: a class deleted by accident, the schedule edited wrongly, website text or an FAQ lost, a plan's price changed by mistake, notification wording overwritten.",
        "It **cannot** bring back members, bookings, invoices, payments, memberships, coaches, belt promotions or contact messages. If those are lost, tell the person who manages the system: they come back from the nightly database snapshot.",
        "Good to know before restoring:",
        "- **Tick only what you need.** A restore of FAQs leaves the schedule alone.",
        "- **Check the file's date** (*Backup taken …*). Changes made after that date to the ticked tables are undone; records added after it stay.",
        "- **A class time members are booked on is not changed.** Move or cancel it in **Schedule Manager**, where members are told.",
        "- **Use only files downloaded from this page.**",
      ],
      followUps: ["restore", "refused", "download-backup"],
    },
    {
      id: "refused",
      question: "Why was a record \"left as it is\"?",
      answer: [
        "After a restore, the page lists every record from the file it did not put back, with the reason:",
        "- *Members are booked on this slot*: putting this class time back would move or cancel a class people booked, without telling them. Change it in **Schedule Manager**, where members are told.",
        "- *Moving this slot to another day would remove its upcoming special classes*: the same slot now has special classes planned.",
        "- *A newer one with the same name exists*: a class, plan or page section was made again after the backup with the same name. The newer one is kept.",
        "- *Its special class no longer exists*: an announcement for a special class that has been removed.",
        "Before the restore, the window can also stop you: *slots belong to a class that no longer exists — tick Classes too* means a class time needs its class back first. Tick **Classes** as well.",
        "Tables in the file that can only come back from a database snapshot are listed under *In the file but not restorable from this page*.",
      ],
      guide: [
        ...PICK_A_FILE,
        {
          target: "backup-restore-backup-only",
          title: "Not restorable here",
          body: "People-and-money tables in the file. They are left alone; only a database snapshot brings them back.",
          missing: "This file holds only settings and content, so nothing is listed here.",
        },
        {
          target: "backup-restore-cancel",
          title: "Not what you expected?",
          body: "Click **Cancel**. Nothing has been changed.",
          action: "click",
          missing: "Choose a backup file first with **Restore from File**.",
        },
      ],
      followUps: ["when-not-to-restore", "restore", "file-errors"],
    },
    {
      id: "restore-disabled",
      question: "Why can't I click \"Yes, Restore\"?",
      answer: [
        "The button stays grey until all of these are true:",
        "- at least one table is ticked (the button says *Tick a table to restore* until then)",
        "- no red line under the list (for example *tick Classes too*)",
        "- the word in the first box is exactly **RESTORE**, in capital letters",
        "- you typed your password",
        "If you see *Current password is incorrect.* under the boxes, the password was wrong and the box was cleared: type it again. Nothing was changed.",
        "If you see *Could not write the activity log, so nothing was restored. Please try again.*, the system could not record the restore, so it stopped before touching anything. Try again in a moment.",
      ],
      followUps: ["restore", "refused"],
    },
    {
      id: "file-errors",
      question: "The file I chose gives an error",
      answer: [
        "The page checks the file before showing the restore window:",
        "- *The file is not valid JSON.* or *Invalid backup file format.*: this is not a backup file made by this page, or it was changed or damaged. Use a file downloaded with **Download Backup**.",
        "- *Nothing to restore*: the file has no settings or content to put back (only backup-only tables, or empty ones).",
        "Nothing is changed in any of these cases.",
      ],
      followUps: ["restore", "refused"],
    },
    {
      id: "after-restore",
      question: "What happens after a restore?",
      answer: [
        "Either every ticked table is put back, or nothing changes at all: the restore happens in one step.",
        "- *Restore complete*: the page shows a **Last restore** table: per table how many records were put back, reset, unchanged and left as they are, and a list of the ones left as they are with the reason.",
        "- *Nothing was changed.* under the boxes: the system refused the restore (the reason follows) and every table is exactly as before.",
        "No member is notified. Every backup and restore is written to the **Activity Log** (menu **Activity Log**): who did it, which file, which tables and the result.",
      ],
      followUps: ["refused", "restore"],
    },
    {
      id: "who-can-use",
      question: "Who can use this page?",
      answer: [
        "Only full admins. A sub-admin can never be given this page in **Access Management**, even if they have every other page: a restore changes settings across the whole academy, and a sub-admin's backup could miss data they are not allowed to see.",
        "A sub-admin who opens the page sees *ACCESS DENIED*, and the attempt is written to the Activity Log.",
      ],
      followUps: ["download-backup", "when-not-to-restore"],
    },
    {
      id: "empty-page",
      question: "Nothing happens / the page looks empty",
      answer: [
        "This page never shows a list of data. It only has the table boxes and two buttons, so it always looks the same.",
        "- **Clicked Download Backup and nothing appeared?** Check your browser's Downloads folder, or look for a download bar at the bottom or top of the browser. Some browsers ask where to save the file.",
        "- **The button is grey?** No table is ticked. Click **Select All**.",
        "- **Clicked Restore from File and nothing opened?** A window to choose a file should open. If you closed it without picking a file, nothing happens: click the button again.",
        "- **The restore window did not appear after choosing a file?** A red message at the corner explains why (see **The file I chose gives an error**).",
      ],
      guide: [
        {
          target: "backup-tables",
          title: "Tick the tables",
          body: "At least one box must be green before you can download.",
        },
        {
          target: "backup-download",
          title: "Download",
          body: "Click this, then look in your Downloads folder for the file.",
        },
        {
          target: "backup-restore",
          title: "Restore from File",
          body: "Opens a window to pick a file. Nothing happens until you choose one.",
        },
      ],
      followUps: ["download-disabled", "file-errors", "download-backup"],
    },
  ],
};

export default BACKUP_RESTORE_HELP;
