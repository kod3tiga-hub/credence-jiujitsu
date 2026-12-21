import { PAGE_TOUR_ID, type PageHelp } from "../adminHelpTypes";

const CHANGE_PASSWORD_HELP: PageHelp = {
  path: "/admin/settings/password",
  slug: "change-password",
  title: "Change Password",
  section: "STUDIO",
  order: 7,
  summary: "Change the password you use to sign in to the admin panel.",
  intro:
    "Hi! This is the **Change Password** page. Here you change the password you use to sign in. What would you like to do?",
  menu: [PAGE_TOUR_ID, "change-password", "password-rules", "wrong-current", "forgot-password", "button-grey"],
  sourceFiles: ["src/pages/admin/settings/ChangePassword.tsx"],
  topics: [
    {
      id: PAGE_TOUR_ID,
      question: "What is this page? (quick tour)",
      answer: [
        "**Change Password** changes the password of the account you are signed in with. Every admin and sub-admin can open it.",
        "You need your current password to set a new one.",
      ],
      guide: [
        {
          target: "change-password-account",
          title: "Your account",
          body: "Shows the email address you are signed in with. This is the account whose password changes.",
        },
        {
          target: "change-password-current",
          title: "Current Password",
          body: "The password you use today. The eye icon shows or hides what you type.",
        },
        {
          target: "change-password-new",
          title: "New Password",
          body: "Your new password. The bar shows how strong it is, and the list below ticks off each rule it meets.",
        },
        {
          target: "change-password-confirm",
          title: "Confirm New Password",
          body: "Type the new password again, to be sure there is no typo.",
        },
        {
          target: "change-password-update",
          title: "Update Password",
          body: "Saves the new password. **Clear** empties all three fields.",
        },
        {
          target: "change-password-tips",
          title: "Password tips",
          body: "Advice for a safe password.",
        },
      ],
      followUps: ["change-password", "password-rules"],
    },
    {
      id: "change-password",
      question: "Change my password",
      answer: [
        "Type your current password once and the new one twice. When it is saved you see *Password updated* and the fields empty.",
        "Next time you sign in, use the new password. You stay signed in on this computer.",
      ],
      steps: [
        "Type your **Current Password**.",
        "Type a **New Password** that meets every rule in the list.",
        "Type it again in **Confirm New Password**.",
        "Click **Update Password**.",
      ],
      guide: [
        {
          target: "change-password-current",
          title: "Current Password",
          body: "Type the password you use today.",
        },
        {
          target: "change-password-new",
          title: "New Password",
          body: "Type the new password. Every rule in the list should turn green.",
        },
        {
          target: "change-password-confirm",
          title: "Confirm New Password",
          body: "Type the new password again. A red *Passwords do not match.* means they differ.",
        },
        {
          target: "change-password-update",
          title: "Update Password",
          body: "Click **Update Password** to save it.",
          action: "click",
          commits: true,
        },
      ],
      followUps: ["password-rules", "wrong-current", "button-grey"],
    },
    {
      id: "password-rules",
      question: "What makes a password acceptable?",
      answer: [
        "The new password must have:",
        "- at least 8 characters",
        "- one lowercase letter",
        "- one uppercase letter",
        "- one number",
        "- one symbol, for example ! @ # $",
        "It must also be different from your current password. If a rule is not met, you see *Invalid input* with the reason, and nothing is changed.",
        "The strength bar (Weak, Fair, Good, Strong) is only advice. A password of 12 characters or more is stronger.",
      ],
      guide: [
        {
          target: "change-password-new",
          title: "The rules",
          body: "Each rule in the list turns green with a tick once your password meets it.",
        },
      ],
      followUps: ["change-password"],
    },
    {
      id: "wrong-current",
      question: "Why does it say \"Current password incorrect\"?",
      answer: [
        "The password in **Current Password** is not the one your account uses now. Nothing was changed.",
        "Check Caps Lock, use the eye icon to see what you typed, and try again.",
        "If you see *Failed to change password. Please try again.* instead, the connection or the security check failed. Wait a moment and try again.",
        "If you really do not remember it, see *I forgot my current password*.",
      ],
      followUps: ["forgot-password"],
    },
    {
      id: "forgot-password",
      question: "I forgot my current password",
      answer: [
        "This page always needs your current password. If you have forgotten it, reset it by email instead:",
      ],
      steps: [
        "Sign out.",
        "On the sign-in page, click **Forgot password?**.",
        "Type your email and click **Send Reset Link**.",
        "Open the email and follow the link to choose a new password. It signs you out on your other devices.",
        "A sub-admin can also ask a full admin to set a new password for them in **Access Management**.",
      ],
      followUps: ["password-rules"],
    },
    {
      id: "button-grey",
      question: "Why can't I click Update Password?",
      answer: [
        "**Update Password** stays grey until all three fields have something in them: **Current Password**, **New Password** and **Confirm New Password**.",
        "It is also grey for a moment while saving (*Saving…*).",
      ],
      guide: [
        {
          target: "change-password-update",
          title: "Update Password",
          body: "Fill in all three fields above and this button becomes clickable.",
        },
      ],
      followUps: ["change-password"],
    },
  ],
};

export default CHANGE_PASSWORD_HELP;
