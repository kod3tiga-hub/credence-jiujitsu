import { PAGE_TOUR_ID, type GuideStep, type PageHelp } from "../adminHelpTypes";

/** Switches to one of the five tabs; several walkthroughs start with it. */
const openTab = (name: string): GuideStep => ({
  target: "member-detail-tabs",
  title: `Open ${name}`,
  body: `Click **${name}**. On a narrow screen the tabs are a dropdown: open it and pick **${name}**.`,
  action: "click",
});

const MEMBER_DETAIL_HELP: PageHelp = {
  path: "/admin/members/:id",
  slug: "member-detail",
  title: "Member Detail",
  section: "DAILY",
  order: 5.5,
  howToOpen: "Open **Members**, then click a member's row.",
  captureFrom: { path: "/admin/members", click: "members-row" },
  summary: "One member's profile, memberships, payments, attendance and family, with edit, payment, password and message actions, and the family work: add a child, verify a guardian, book or give a membership for a child.",
  intro:
    "Hi! This is the **Member Detail** page. Here you see everything about one member, edit their profile, record a payment, reset their password or send them a message. What would you like to do?",
  menu: [PAGE_TOUR_ID, "needs-attention", "edit-profile", "membership-status", "create-invoice", "update-membership", "reset-password", "send-notification", "ready-to-train", "memberships-tab", "family-tab", "add-child", "verify-guardian", "book-child", "family-locked", "legacy-classification", "empty-tab"],
  sourceFiles: [
    "src/pages/admin/members/MemberDetail.tsx",
    "src/components/admin/members/TrainingReadinessCard.tsx",
    "src/components/admin/members/ResetMemberPasswordDialog.tsx",
    "src/components/admin/members/MembershipStatusLine.tsx",
    "src/components/admin/members/MemberAttentionStrip.tsx",
    "src/components/admin/family/MemberFamilyTab.tsx",
    "src/components/admin/family/GuardianLinkRow.tsx",
    "src/components/admin/family/RejectGuardianLinkDialog.tsx",
    "src/components/admin/family/AddChildDialog.tsx",
    "src/components/admin/family/GrantMembershipDialog.tsx",
    "src/components/admin/bookings/AdminBookingDialog.tsx",
    "src/components/admin/family/EditMemberDialog.tsx",
    "src/components/admin/family/ConvertToAccountDialog.tsx",
    "src/components/admin/memberships/PackageRequestInvoiceDialog.tsx",
  ],
  topics: [
    {
      id: PAGE_TOUR_ID,
      question: "What is this page? (quick tour)",
      answer: [
        "**Member Detail** shows one member: their profile, their memberships and payments, the classes they attended, and their family.",
        "The buttons at the top right act on this member. The tour shows what each part does.",
      ],
      guide: [
        {
          target: "member-detail-back",
          title: "Back",
          body: "Returns to the member list (or to the report you came from).",
        },
        {
          target: "member-detail-notify",
          title: "Send Notification",
          body: "Sends this member a message in their app.",
          missing: "A child has no account of their own, so there is no Send Notification button.",
        },
        {
          target: "member-detail-reset-password",
          title: "Reset password",
          body: "Gives the member a new password when they cannot sign in.",
          missing: "There is no Reset password for a child (no login of their own).",
        },
        {
          target: "member-detail-edit",
          title: "Edit Profile",
          body: "Changes the member's name, phone, birth date, gender, Member Since date, Classification and emergency contact.",
          missing: "You are already editing. Use **Save** or the ✕ to finish.",
        },
        {
          target: "member-detail-profile",
          title: "The profile",
          body: "Name, belt, role, contact details, join date, last check-in and emergency contact. On the right: classes attended, active packages, payments and Member Since.",
        },
        {
          target: "member-detail-attention",
          title: "Needs attention",
          body: "Things that wait on the academy about this member, one per line, each with a button that opens where you decide it.",
          missing: "Nothing waits on the academy for this member, so the amber box is hidden.",
        },
        {
          target: "member-detail-tabs",
          title: "The tabs",
          body: "**Attendance**, **Memberships**, **Payments**, **Registrations** and **Family**. Children have no Registrations tab.",
        },
        {
          target: "member-detail-create-invoice",
          title: "Create Invoice",
          body: "Bills the member for a package. The member pays it and uploads the proof in the app.",
          missing: "A child is invoiced through their parent's account, so this button is not shown here.",
        },
        {
          target: "member-detail-update-membership",
          title: "Update Membership Status",
          body: "Records a payment the member made at the desk and gives them the package at once.",
          missing: "A child gets a membership from the **Family** tab (**Grant membership**), so this button is not shown here.",
        },
      ],
      followUps: ["edit-profile", "create-invoice", "update-membership", "memberships-tab"],
    },
    {
      id: "needs-attention",
      question: "What is the amber Needs attention box?",
      answer: [
        "It lists what waits on **the academy** for this member, one line each:",
        "- a **guardian link waiting for verification**: a parent added their child in the app. **Review link** opens the **Family** tab at that link, where you **Verify** or **Reject** it;",
        "- a **package request** waiting for review. **Review request** opens **Payments** with that request marked in *Package Requests*;",
        "- a **payment waiting for verification**: the member uploaded a proof. **Review payment** opens the **Payments** tab.",
        "The same item shows on everyone it concerns: a guardian link on the parent's page and on the child's. The **Family** and **Payments** tabs carry an amber number for the items inside them.",
        "When nothing waits on the academy the box is hidden. An unpaid invoice or an unfinished sign-up never appears here, because the member has to act on those.",
      ],
      guide: [
        {
          target: "member-detail-attention",
          title: "Needs attention",
          body: "Each line is one thing waiting on the academy, with the day it started.",
          missing: "Nothing waits on the academy for this member, so the box is hidden.",
        },
        {
          target: "member-detail-attention-open",
          title: "Open it",
          body: "Click the button on a line to go where it is decided. Nothing is decided in the box itself.",
          action: "click",
          missing: "Nothing waits on the academy for this member, so there is no button.",
        },
      ],
      followUps: ["verify-guardian", "family-tab"],
    },
    {
      id: "edit-profile",
      question: "Edit the member's profile",
      answer: [
        "**Edit Profile** turns the profile into a form. You can change the **Full Name**, **Phone**, **Date of Birth**, **Member Since**, **Classification**, **Gender** and the emergency contact's name and phone.",
        "The email cannot be changed here. Belt and stripes are changed with **Promote Belt** on the Members list.",
        "Every change you save is written to the **Activity Log** with your name.",
      ],
      steps: [
        "Click **Edit Profile**.",
        "Change the fields you need.",
        "Click **Save**. The message *Profile updated* confirms it. Click the ✕ to leave without saving.",
      ],
      guide: [
        {
          target: "member-detail-edit",
          title: "Edit Profile",
          body: "Click **Edit Profile**.",
          action: "click",
          missing: "You are already editing. The form is open below.",
        },
        {
          target: "member-detail-profile",
          title: "Change the fields",
          body: "Change what you need. The full name must be at least 2 characters.",
        },
        {
          target: "member-detail-cancel-edit",
          title: "Cancel",
          body: "The ✕ closes the form without saving anything.",
          missing: "Click **Edit Profile** first.",
        },
        {
          target: "member-detail-save",
          title: "Save",
          body: "Click **Save** to keep your changes.",
          action: "click",
          commits: true,
          missing: "Click **Edit Profile** first.",
        },
      ],
      followUps: ["legacy-classification", "promote-belt", "see-contact"],
    },
    {
      id: "legacy-classification",
      question: "Change Member Since or Legacy / New",
      answer: [
        "**Member Since** is the date the person really started training, which can be long before their account was made. All \"new member\" counts and the membership length use it.",
        "**Classification** decides whether the member counts as **Legacy** (trained before this system went live):",
        "- **Auto (by join date)**: Legacy when Member Since is before the go-live date in **Site Settings**",
        "- **Legacy member** or **New member**: set it by hand, whatever the date says",
        "A Legacy member shows a yellow **Legacy** label next to the join date.",
      ],
      guide: [
        {
          target: "member-detail-edit",
          title: "Edit Profile",
          body: "Click **Edit Profile**.",
          action: "click",
          missing: "You are already editing.",
        },
        {
          target: "member-detail-member-since",
          title: "Member Since",
          body: "Pick the real date the member started training.",
        },
        {
          target: "member-detail-classification",
          title: "Classification",
          body: "Leave it on **Auto**, or choose **Legacy member** or **New member** to set it by hand.",
        },
        {
          target: "member-detail-save",
          title: "Save",
          body: "Click **Save**.",
          action: "click",
          commits: true,
        },
      ],
      followUps: ["edit-profile"],
    },
    {
      id: "see-contact",
      question: "See the full email or phone number",
      answer: [
        "The email and phone are partly hidden (for example *b•••••@gmail.com*) so they are not readable over your shoulder.",
        "Click the small eye next to them to show the full value; click it again to hide it.",
      ],
      guide: [
        {
          target: "member-detail-reveal",
          title: "Show the email",
          body: "Click the eye to show the full email. The phone has its own eye.",
          missing: "Close the edit form first (click **Save** or the ✕).",
        },
      ],
      followUps: ["edit-profile"],
    },
    {
      id: "membership-status",
      question: "What does the Membership status under the name mean?",
      answer: [
        "The first tag is the member's current membership: **Active**, **Expired** or **No Membership**, with the package and its end date.",
        "**Pending** appears beside it while the member is waiting on a payment: an invoice that is not paid yet (*Unpaid*, *Waiting for Verification*, *Declined*) or a package they asked for that has no invoice yet. A member renewing early is **Active** and **Pending** at the same time.",
        "Click a **Pending** tag to open that invoice and **Verify** or **Decline** the payment, or to open the package request and create its invoice.",
      ],
      guide: [
        {
          target: "member-detail-membership-status",
          title: "Membership status",
          body: "The current membership, then a **Pending** tag for every payment still waiting.",
        },
        {
          target: "member-detail-pending-payment",
          title: "Open the invoice",
          body: "Click **Pending** to open the invoice, then **Verify** or **Decline** the payment.",
          action: "click",
          missing: "Nothing is waiting on a payment for this member, or you do not have access to Payments.",
        },
      ],
      followUps: ["create-invoice", "memberships-tab"],
    },
    {
      id: "create-invoice",
      question: "Bill the member for a package (invoice)",
      answer: [
        "**+ Create Invoice** opens **Memberships → Payments** (Invoices tab) with **CREATE INVOICE** already set to this member. The member gets a *New Invoice* notification and email, pays, and uploads the proof on the invoice; you then verify it.",
        "A member can only upload a payment proof on an invoice.",
      ],
      guide: [
        {
          target: "member-detail-create-invoice",
          title: "Create Invoice",
          body: "Click **+ Create Invoice**, then choose the package and click **Create Invoice**.",
          action: "click",
          missing: "A child is invoiced through their parent's account, so this button is not shown here.",
        },
      ],
      followUps: ["update-membership"],
    },
    {
      id: "update-membership",
      question: "Record a membership payment (activate or renew)",
      answer: [
        "**+ Update Membership Status** records a payment the member made at the desk and gives the member the package at once. It works for a first membership and for a renewal. An invoice is created for it already **Paid**.",
        "If the current plan is still valid, the new one starts the day after it ends; otherwise it starts today. A photo of the payment proof is required.",
        "After saving you see *Payment recorded. … activated.*, the member gets a *Membership Activated!* notification, and the payment appears in the **Payments** tab and in **Payments**.",
      ],
      steps: [
        "Click **+ Update Membership Status**.",
        "Choose the **Package**; the amount fills in by itself.",
        "Check the method, payment date and **New Package Start Date**.",
        "Upload the payment proof photo.",
        "Click **Update Membership Status**.",
      ],
      guide: [
        {
          target: "member-detail-update-membership",
          title: "Update Membership Status",
          body: "Click **+ Update Membership Status**.",
          action: "click",
          missing: "This is a child. Give a child a membership from the **Family** tab: **Grant membership** opens **GRANT MEMBERSHIP**.",
        },
        {
          target: "member-detail-payment-package",
          title: "Package",
          body: "Pick the plan the member paid for.",
        },
        {
          target: "member-detail-payment-amount",
          title: "Amount",
          body: "Filled in from the package. Change it if the member paid a different amount.",
        },
        {
          target: "member-detail-payment-start",
          title: "Start date",
          body: "When the new package starts. It is already set to the right day.",
        },
        {
          target: "member-detail-payment-proof",
          title: "Payment proof",
          body: "Click to upload a photo of the receipt. It is required.",
        },
        {
          target: "member-detail-payment-submit",
          title: "Save",
          body: "Click **Update Membership Status**. It stays grey until a package and a proof photo are chosen.",
          action: "click",
          commits: true,
        },
      ],
      followUps: ["memberships-tab", "payments-tab", "child-membership"],
    },
    {
      id: "child-membership",
      question: "Why is there no Update Membership button for a child?",
      answer: [
        "A child has no account of their own, so their membership is given, not paid on their own account. Open the **Family** tab and click **Grant membership** (see *Give a child a membership*), or click the green **+** on the child's row in **Members**. Both open **GRANT MEMBERSHIP**, where you choose the program, plan and start date and click **Grant**. Both stay greyed out until a guardian link is *Verified*.",
        "A payment the guardian uploads in the app for the child is approved in **Payments**, and the plan then goes to the child.",
      ],
      followUps: ["grant-membership", "family-tab"],
    },
    {
      id: "memberships-tab",
      question: "See the member's memberships",
      answer: [
        "The **Memberships** tab shows the **Active Package** at the top: its name, dates, days used and days remaining, with a progress bar.",
        "Below it, **Past Memberships** lists every earlier package with start and end date, length and status. A package past its end date shows *expired*.",
      ],
      guide: [
        openTab("Memberships"),
        {
          target: "member-detail-active-membership",
          title: "Active package",
          body: "The current plan and how many days are left.",
          missing: "The member has no active membership right now. Use **+ Update Membership Status** to give them one.",
        },
        {
          target: "member-detail-past-memberships",
          title: "Past memberships",
          body: "Every earlier package of this member.",
          missing: "The member has no earlier memberships.",
        },
      ],
      followUps: ["update-membership", "payments-tab"],
    },
    {
      id: "payments-tab",
      question: "See the member's payments",
      answer: [
        "The **Payments** tab lists every payment of this member, newest first, with its invoice, package and status. A *Declined* payment shows the reason under the package; when the member sends a new proof for the same invoice, it appears as its own row.",
        "Click a row to open its details: amount, method, the transfer date the member entered, when it was sent and reviewed, and by whom. The **Proof** column shows the receipt photo when one was uploaded.",
        "To approve or decline a payment the member uploaded in their app, use **Payments** in the sidebar.",
      ],
      guide: [
        openTab("Payments"),
        {
          target: "member-detail-payments",
          title: "Payments",
          body: "Click a row to see the payment's details and proof.",
        },
      ],
      followUps: ["memberships-tab", "update-membership"],
    },
    {
      id: "attendance-tab",
      question: "See which classes the member attended",
      answer: [
        "The **Attendance** tab lists the classes the member was **checked in** to, newest first: class, coach, time, date and check-in time.",
        "Upcoming bookings and absences are not listed here; see them in **Bookings**. Click a row to open that class in **Bookings**.",
        "*Last seen* in the profile is the member's latest check-in.",
      ],
      guide: [
        openTab("Attendance"),
        {
          target: "member-detail-attendance",
          title: "Attended classes",
          body: "Every class this member was checked in to.",
        },
        {
          target: "member-detail-attendance-row",
          title: "Open the class",
          body: "Click a row to see that class in **Bookings**.",
          action: "click",
          missing: "The member has not been checked in to any class yet (*No attended classes yet*).",
        },
      ],
      followUps: ["empty-tab"],
    },
    {
      id: "registrations-tab",
      question: "What is the Registrations tab?",
      answer: [
        "It shows how the member first joined: the date and the package they started with. Renewals are not listed here; they are in **Payments**.",
        "If there is no registration record, the date the account was made is shown as *Account Registration*.",
        "Children do not have this tab.",
      ],
      guide: [
        openTab("Registrations"),
        {
          target: "member-detail-registrations",
          title: "Registrations",
          body: "The member's first sign-up.",
          missing: "Children have no Registrations tab.",
        },
      ],
      followUps: ["payments-tab"],
    },
    {
      id: "family-tab",
      question: "See the member's family",
      answer: [
        "The **Family** tab shows the member's **Guardians**, **Children** and **Siblings**, one row each. A guardian link row shows the child, the link's status (*Waiting for verification*, *Verified* or *Rejected*) and a grey line with the child's age, the relationship and the guardian. Point at the status for the rest: who added the link and when, the guardian's own membership and the child's consents.",
        "Every action is an icon at the end of the row: **Verify** (green tick), **Reject** (red cross), and for a child **Grant membership**, **Book class**, **Edit profile** and **Convert to own account**. Point at an icon to see what it does. An icon that does not apply now is greyed out, and pointing at it tells you why. On a child's own page the child's icons sit once, in the *Child member* row at the top. **+ Add child** adds a child with this guardian.",
        "This tab replaced the old **Family** page: everything done there is done here now.",
        "Click a name to open that person's profile.",
      ],
      guide: [
        openTab("Family"),
        {
          target: "member-detail-family",
          title: "Family",
          body: "Everyone linked to this member.",
        },
        {
          target: "guardian-link-row",
          title: "Guardian link",
          body: "The child, its status and who the guardian is. The icons at the end **Verify** or **Reject** the link; a greyed-out icon says why when you point at it.",
          missing: "No guardian links are recorded for this member.",
        },
      ],
      followUps: ["child-membership", "add-child", "verify-guardian", "family-locked", "book-child"],
    },
    {
      id: "add-child",
      question: "Add a child",
      answer: [
        "A child under 18 cannot have their own account. You create the child on the **Family** tab of the parent's page, and the parent becomes the child's guardian.",
        "The parent must already have an account (they signed up, or you added them in **Members** with **+ Add Member**).",
        "**Registration details** holds the rest of the studio's form: weight, height, school, area, belt level (*No Experience* or a belt), the class they register for, an emergency contact, medical conditions or allergies (\"None\" if there are none) and an optional comfort note that only coaches see. Tick that the guardian agreed to the Membership Terms and the waiver before saving.",
        "A child you add is **Verified** straight away: you are the one checking the guardian.",
      ],
      steps: [
        "Open the parent in **Members** and click the **Family** tab. (Or click **Add Child Member** at the top of **Members** and choose the guardian there.)",
        "Click **+ Add child**.",
        "Type the child's full name and date of birth. The **Band** (Toddler, Kids, Adult) appears under the date.",
        "Fill in the registration details, choose the **Relationship** and tick the consents the parent gives. **Training** is required and always ticked.",
        "Click **Save Child**.",
      ],
      guide: [
        openTab("Family"),
        {
          target: "member-detail-add-child",
          title: "Add child",
          body: "Click **+ Add child**. This member is filled in as the guardian.",
          action: "click",
          missing: "**+ Add child** is only on an adult's page (18 or older). Open the parent's page instead of the child's.",
        },
        {
          target: "family-add-name",
          title: "Full name",
          body: "Type the child's full name (at least 2 letters).",
        },
        {
          target: "family-add-dob",
          title: "Date of birth",
          body: "Pick the date of birth. The age group shows underneath. A child under 18 is kept private.",
        },
        {
          target: "family-add-relationship",
          title: "Relationship",
          body: "Choose Parent, Grandparent, Legal guardian or Other.",
        },
        {
          target: "family-add-consents",
          title: "Consents",
          body: "Tick what the parent agreed to: photos, public recognition, marketing. **Training** is required.",
        },
        {
          target: "family-add-save",
          title: "Save",
          body: "Click **Save Child**. You see *Child added* and the child appears under **Children**.",
          action: "click",
          commits: true,
        },
      ],
      followUps: ["no-add-child", "book-child", "grant-membership"],
    },
    {
      id: "no-add-child",
      question: "Why is there no + Add child button?",
      answer: [
        "**+ Add child** is only on the page of an adult with their own account, who can be the child's guardian. It is not shown on a child's page or on the page of someone under 18.",
        "If the parent has no account yet, add them in **Members** with **+ Add Member** first, then open their page.",
      ],
      followUps: ["add-child"],
    },
    {
      id: "verify-guardian",
      question: "Verify a guardian",
      answer: [
        "When a parent adds a child from their app, the guardian link starts as *Waiting for verification*. Check that this person really is the child's parent or guardian, then verify it. The bell tells you (*Guardian to Verify*) and opens the guardian's Family tab.",
        "Only a **verified** guardian can see the child in their own app, book classes for the child and pay for them.",
        "If the parent has also asked for a package for the child, the tick becomes **Verify & create invoice**: the box names the package too, and once the guardian is verified the invoice opens with that package filled in. This needs access to **Payments** as well; without it the tick only verifies, and the request waits in **Payments → Package Requests**.",
      ],
      steps: [
        "Open the guardian (or the child) and click the **Family** tab.",
        "Find the row marked *Waiting for verification*.",
        "Click the green tick (**Verify guardian**, or **Verify & create invoice** when a package request waits) and confirm. Click the red cross (**Reject guardian**) if the person is not the child's guardian.",
        "If the invoice opened, check the package, amount and start date, then click **Create Invoice**.",
      ],
      guide: [
        openTab("Family"),
        {
          target: "guardian-link-status",
          title: "The status",
          body: "*Waiting for verification* (amber) is waiting for you, *Verified* (green) is confirmed, *Rejected* (red) was refused.",
          missing: "No guardian links are recorded for this member.",
        },
        {
          target: "guardian-link-verify",
          title: "Verify",
          body: "Click the green tick once you are sure this is the child's guardian. A box asks *Verify … as guardian of …?*: click **Verify** (or **Verify & create invoice** when the parent asked for a package — the invoice opens next). The parent gets a *Guardian verified* notice, and you can now book and give a membership for the child.",
          action: "click",
          commits: true,
          missing: "No link here is waiting. The tick is greyed out on a link that is already verified.",
        },
      ],
      followUps: ["reject-guardian", "change-verification", "children-private"],
    },
    {
      id: "reject-guardian",
      question: "Reject a guardian",
      answer: [
        "Reject a link when the person is not the child's parent or guardian. A reason is required (5 to 300 characters): the parent receives it in a notice and sees it in their app, with a button to message the academy on WhatsApp.",
        "If this was the child's only verified guardian, the child's upcoming bookings are cancelled. The box says how many before you click. The child's package stays, but cannot be used until a guardian is verified again.",
        "The row then shows *Rejected*, the date and your reason.",
      ],
      guide: [
        openTab("Family"),
        {
          target: "guardian-link-reject",
          title: "Reject",
          body: "Click the red cross on the guardian link.",
          action: "click",
          missing: "No link here can be rejected. The cross is greyed out on a link that is already rejected.",
        },
        {
          target: "guardian-reject-reason",
          title: "The reason",
          body: "Write why, in words the parent understands. They receive this text.",
        },
        {
          target: "guardian-reject-impact",
          title: "Bookings cancelled",
          body: "How many of the child's upcoming bookings Reject cancels. Each one is marked cancelled, never deleted.",
          missing: "Nothing is cancelled: the child has no upcoming bookings, or another verified guardian keeps them.",
        },
        {
          target: "guardian-reject-confirm",
          title: "Reject",
          body: "Click **Reject**. It stays grey until the reason has at least 5 characters.",
          action: "click",
          commits: true,
        },
      ],
      followUps: ["change-verification", "verify-guardian"],
    },
    {
      id: "change-verification",
      question: "Undo a verification or a rejection",
      answer: [
        "A decision can be changed later on the same row:",
        "- the red cross (**Reject**) on a verified link: a reason is required, and the box says which bookings it cancels",
        "- the green tick (**Verify**) on a rejected link, after a confirmation",
        "Only the academy can undo a rejection; the parent cannot send the link again from their app.",
      ],
      guide: [
        openTab("Family"),
        {
          target: "guardian-link-row",
          title: "The guardian link",
          body: "The icons on the row change the decision: the tick on a rejected link, the cross on a verified one. The one that matches the current status is greyed out.",
          missing: "No guardian links are recorded for this member.",
        },
      ],
      followUps: ["verify-guardian", "reject-guardian"],
    },
    {
      id: "book-child",
      question: "Book a class for a child",
      answer: [
        "You can book a child into a class yourself once a guardian link is **Verified** and the child has a package. **Book class** opens the **BOOK MEMBERS** window with the child already ticked. The class must be in the child's package and fit the child's age (under 16: kids classes; 16 and over: adult classes and Open Mat); any other class is greyed with the reason. A full class can still be booked: the button becomes **Book anyway**.",
      ],
      steps: [
        "Open the child (or their guardian) and click the **Family** tab.",
        "Click the calendar icon (**Book class**) on the child's row. On a guardian's page each child has its own row.",
        "Click the day in the row of dates at the top.",
        "Click the class on the left. To book a sibling into the same class, tick them on the right too.",
        "To book the same class every week, turn on **Repeat weekly**.",
        "Click **Confirm**. The window stays open, so you can book another day.",
      ],
      guide: [
        openTab("Family"),
        {
          target: "family-book",
          title: "Book class",
          body: "Click the calendar icon. When it is greyed out, point at it: the guardian link is not verified yet, or the child has no package.",
          action: "click",
          missing: "**Book class** is on a child's page, or on each child's row on a guardian's page. This member has no children linked.",
        },
        {
          target: "book-dates",
          title: "Pick the day",
          body: "Click the day. The row starts with today and shows the real dates.",
          action: "click",
          clickTarget: "book-date",
        },
        {
          target: "book-classes",
          title: "Pick the class",
          body: "Click the class. A class the child may not take is greyed, with the reason on the right.",
          action: "click",
          clickTarget: "book-class",
          missing: "There are no classes on this day. Pick another day.",
        },
        {
          target: "book-confirm",
          title: "Confirm",
          body: "Click **Confirm**. The child shows **Booked ✓** on the right.",
          action: "click",
          commits: true,
        },
      ],
      followUps: ["book-today", "grant-membership", "family-locked"],
    },
    {
      id: "book-today",
      question: "Can I book a child for today?",
      answer: [
        "Yes. **Book class** opens on today; the classes on the left are today's.",
        "A class that has already started today is greyed and shows **In progress** (or **Ended**): it can no longer be booked.",
      ],
      followUps: ["book-child"],
    },
    {
      id: "grant-membership",
      question: "Give a child a membership",
      answer: [
        "A child needs a membership (or a free trial) to book classes from the parent's app. You can give one on the **Family** tab once a guardian link is **Verified**.",
      ],
      steps: [
        "Open the child (or their guardian) and click the **Family** tab.",
        "Click the card icon (**Grant membership**; it says **Change membership** when the child already has one).",
        "Keep **Kids** selected under **Program** and pick the **Plan**.",
        "Check the **Start date**. The end date is worked out from the plan.",
        "Click **Grant**.",
      ],
      guide: [
        openTab("Family"),
        {
          target: "family-grant",
          title: "Grant membership",
          body: "Click the card icon. When it is greyed out, verify the guardian link first.",
          action: "click",
          missing: "**Grant membership** is on a child's page, or on each child's row on a guardian's page. This member has no children linked.",
        },
        {
          target: "family-grant-program",
          title: "Program",
          body: "**Kids** is already chosen for a child under 16. Switch only if you are sure; a warning reminds you.",
        },
        {
          target: "family-grant-plan",
          title: "Plan",
          body: "Pick the plan. A free trial gives a set number of free sessions and has no end date.",
        },
        {
          target: "family-grant-start",
          title: "Start date",
          body: "The day the membership starts. Today is filled in for you.",
        },
        {
          target: "family-grant-confirm",
          title: "Grant",
          body: "Click **Grant**. You see *Membership granted*. The button stays grey until you pick a plan.",
          action: "click",
          commits: true,
        },
      ],
      followUps: ["replace-membership", "book-child"],
    },
    {
      id: "replace-membership",
      question: "What happens to the child's current membership?",
      answer: [
        "If the child already has a membership, a box says *Currently: … — granting replaces it.*",
        "Granting a new plan replaces the current one. Check the box before you click **Grant**.",
      ],
      guide: [
        openTab("Family"),
        {
          target: "family-grant",
          title: "Change membership",
          body: "Click the card icon (**Change membership**).",
          action: "click",
          missing: "This member has no children linked.",
        },
        {
          target: "family-grant-current",
          title: "Current membership",
          body: "This is what the child has now. It is replaced when you grant a new plan.",
          missing: "This child has no membership yet, so there is nothing to replace.",
        },
      ],
      followUps: ["grant-membership"],
    },
    {
      id: "edit-child",
      question: "Edit a child's details or belt",
      answer: [
        "On the child's own page, use **Edit Profile** at the top like for any member.",
        "On the Family tab the pencil icon on the child's row is **Edit profile**: change the name, birth date, gender, belt, emergency contact and medical notes, then click **Save**.",
      ],
      guide: [
        openTab("Family"),
        {
          target: "family-menu-edit",
          title: "Edit profile",
          body: "Click the pencil icon on the child's row.",
          action: "click",
          missing: "**Edit profile** is on each child's row. This member has no children linked.",
        },
        {
          target: "family-edit-name",
          title: "Name and details",
          body: "Change the name, date of birth or gender.",
        },
        {
          target: "family-edit-belt",
          title: "Belt",
          body: "Pick the belt and stripes. Kids and adults have different belts.",
        },
        {
          target: "family-edit-emergency",
          title: "Emergency contact",
          body: "Who to call if something happens during training.",
        },
        {
          target: "family-edit-save",
          title: "Save",
          body: "Click **Save**. You see *Member updated*.",
          action: "click",
          commits: true,
        },
      ],
      followUps: ["edit-profile"],
    },
    {
      id: "convert-account",
      question: "A child turned 18: give them their own account",
      answer: [
        "At 18 a child member may have their own login. Their training history moves with them and the guardian link ends.",
        "First they sign up on the website with their own email. Then you link that new account to the child member here.",
      ],
      steps: [
        "Ask them to create an account on the website.",
        "Open the child member (or their guardian) and click the **Family** tab.",
        "Click the person-with-tick icon (**Convert to own account**).",
        "Search the new account by name or email and click it.",
        "Click **Link account**.",
      ],
      guide: [
        openTab("Family"),
        {
          target: "family-menu-convert",
          title: "Convert to own account",
          body: "Click **Convert to own account**. It is greyed out until the child is 18.",
          action: "click",
          missing: "This member has no children linked.",
        },
        {
          target: "family-convert-search",
          title: "Find the new account",
          body: "Type at least 2 letters of their name or email.",
        },
        {
          target: "family-convert-results",
          title: "Pick the account",
          body: "Click the new account. A tick shows which one you picked.",
          missing: "Type at least 2 letters first. If nothing is found, they have not signed up yet.",
        },
        {
          target: "family-convert-confirm",
          title: "Link account",
          body: "Click **Link account**. You see *Converted to independent account*. The button stays grey until you pick an account.",
          action: "click",
          commits: true,
        },
      ],
      followUps: ["convert-missing", "convert-error"],
    },
    {
      id: "convert-missing",
      question: "Why is \"Convert to own account\" greyed out?",
      answer: [
        "It opens for a child who is **18 or older**, going by the date of birth saved for them. Point at the icon to see the child's age.",
        "If the date of birth is wrong or empty, fix it first with **Edit profile**.",
      ],
      followUps: ["edit-child", "convert-account"],
    },
    {
      id: "convert-error",
      question: "\"That account already has training history\"",
      answer: [
        "You picked an account that has already booked classes or had a membership. Converting would mix two people's history.",
        "Pick the **new, empty** account, the one they just created.",
      ],
      followUps: ["convert-account"],
    },
    {
      id: "family-locked",
      question: "Why are Book class and Grant membership greyed out?",
      answer: [
        "A child has no login, so a **verified** guardian must stand behind them first. Until at least one of the child's guardian links is *Verified*, **Grant membership** and **Book class** are greyed out. Point at an icon to read the reason. The database refuses them too, from every page.",
        "**Book class** also stays grey while the child has no package: give a membership first.",
        "In **Members**, the green **+** on a child's row is greyed out for the same reason.",
        "**Edit profile** always works. A child you add yourself starts *Verified*, so this only stops children a parent added in the app.",
      ],
      steps: [
        "Open the child (or their guardian) and click the **Family** tab.",
        "Verify the guardian link (see *Verify a guardian*).",
        "Give the child a membership, then book.",
      ],
      followUps: ["verify-guardian", "grant-membership", "book-child"],
    },
    {
      id: "children-private",
      question: "Why are children kept private?",
      answer: [
        "For safety, a child under 18:",
        "- has no login of their own; the verified guardian acts for them",
        "- is not shown in member search, public profiles or the list of who booked a class",
        "- cannot make friends in the app",
        "This is done by the system automatically. That is also why a guardian link must be checked before the parent can manage the child.",
      ],
      followUps: ["verify-guardian"],
    },
    {
      id: "family-not-permitted",
      question: "Why do I get \"Not permitted\" on a family action?",
      answer: [
        "If you are a sub-admin, each action needs a grant that covers what it changes. Verifying a guardian or adding a child needs **Members**; booking a child needs a grant that covers bookings (such as **Bookings**).",
        "Ask the main admin to add the grant in **Access Management**.",
      ],
      followUps: ["verify-guardian", "book-child"],
    },
    {
      id: "reset-password",
      question: "Reset the member's password",
      answer: [
        "Use this when a member cannot sign in, or when you lost the temporary password from **Add Member**.",
        "- **Generate automatically**: the system makes a strong password and shows it **once**. Copy it and give it to the member.",
        "- **Set it manually**: type a password yourself. It must have 8 characters with an uppercase letter, a lowercase letter, a number and a symbol.",
        "The member can change it later in their Profile. If the address under *Signs in with* is a placeholder (from an import), give the member that exact address too: *Forgot password?* can never reach it.",
      ],
      steps: [
        "Click the key icon at the top right.",
        "Choose **Generate automatically** or **Set it manually**.",
        "Click **Reset Password**.",
        "Copy the new password, then click **Done**.",
      ],
      guide: [
        {
          target: "member-detail-reset-password",
          title: "Reset password",
          body: "Click the key icon.",
          action: "click",
          missing: "There is no Reset password for a child (no login of their own).",
        },
        {
          target: "member-detail-reset-auto",
          title: "Generate automatically",
          body: "The easiest choice: the system makes a strong password for you.",
        },
        {
          target: "member-detail-reset-manual",
          title: "Or set it yourself",
          body: "Type a password; the checklist shows which rules it still misses.",
        },
        {
          target: "member-detail-reset-submit",
          title: "Reset Password",
          body: "Click **Reset Password**. The old password stops working.",
          action: "click",
          commits: true,
        },
        {
          target: "member-detail-reset-issued",
          title: "Copy the new password",
          body: "It is shown only once. Copy it before you click **Done**.",
          missing: "This appears after a generated reset. A password you typed yourself is not shown again.",
        },
      ],
      followUps: ["reset-missing"],
    },
    {
      id: "reset-missing",
      question: "Why can't I reset this password?",
      answer: [
        "- **A child** has no login of their own, so the key icon is not shown. The guardian signs in instead.",
        "- **A sub-admin (moderator)** sees the key icon, but only a full admin may reset a password; the system answers with an error. Ask an admin.",
        "- **A staff account** is refused with *This account is staff — reset it from Access Management instead.*",
        "- **A coach** never opens this page (see the coach question). A coach resets their own password with *Forgot password?*.",
      ],
      followUps: ["reset-password", "coach-redirect"],
    },
    {
      id: "send-notification",
      question: "Send this member a message",
      answer: [
        "The bell at the top right sends a notification to this member only. It appears in their app (and on their phone, if they switched notifications on).",
        "Your name is saved as the sender in the notification history. To message many members at once, use **Send Notification** in the sidebar.",
      ],
      steps: [
        "Click the bell icon.",
        "Type a **Title** (up to 100 characters) and a **Message** (up to 500).",
        "Click **Send Notification**.",
      ],
      guide: [
        {
          target: "member-detail-notify",
          title: "Send Notification",
          body: "Click the bell.",
          action: "click",
          missing: "A child has no account of their own, so they cannot receive notifications. Message the guardian instead.",
        },
        {
          target: "member-detail-notif-title",
          title: "Title",
          body: "A short title, for example *Class moved tonight*.",
        },
        {
          target: "member-detail-notif-message",
          title: "Message",
          body: "What you want to tell the member.",
        },
        {
          target: "member-detail-notif-send",
          title: "Send",
          body: "Click **Send Notification**. It stays grey until both the title and the message are filled in.",
          action: "click",
          commits: true,
        },
      ],
      followUps: ["reset-password"],
    },
    {
      id: "ready-to-train",
      question: "What does \"Ready to train\" mean, and how do I fill in what is missing?",
      answer: [
        "**Ready to train** means the member can be checked in. Before a first check-in the system needs a **signed waiver**, an **emergency contact** and **medical info** (write *None* if there is none). *Not ready to train* lists what is still missing. Members who joined before this rule have 14 days after it started.",
        "**Belt and experience** can wait: the member may attend a few classes first (*1 of 3 classes left*). After that their next booking is refused until it is added. Staff bookings are not refused.",
        "Click **Sign waiver** and hand the device to the member (or the parent). They sign with a finger or type their name; the signature is theirs. **Fill in details** adds the emergency contact, medical info and belt for them. **Download PDF** next to a signed waiver saves a copy.",
      ],
      guide: [
        {
          target: "member-detail-training",
          title: "Ready to train",
          body: "Whether the member can check in, and what is still missing.",
        },
        {
          target: "member-detail-sign-waiver",
          title: "Sign waiver",
          body: "Click **Sign waiver**, then hand the device to the member to sign.",
          missing: "The waiver is already signed.",
        },
        {
          target: "member-detail-fill-in",
          title: "Fill in details",
          body: "Add the emergency contact, medical info and belt for the member.",
          missing: "Nothing is missing.",
        },
        {
          target: "member-detail-signed",
          title: "Signed waivers",
          body: "Every signed waiver with its date and version. The signer's name opens their page; *assisted by* opens the staff account's page when it is a sub-admin. **Download PDF** saves a copy.",
        },
      ],
      followUps: ["waiver"],
    },
    {
      id: "waiver",
      question: "What do \"Terms & waiver accepted\" and \"No photos\" mean?",
      answer: [
        "Every member agrees to the studio's **Membership Terms and Conditions** and the **Waiver & Release of Liability** before training — when they sign up, or later in their app. The profile shows *Terms & waiver accepted* with the date. *Terms & waiver not accepted yet* means they still have to sign; the app reminds them on its Home page.",
        "Photos and video are allowed unless the member opts out. If a member tells you they do not want to be filmed, click **Mark no photos** — the profile shows a red *No photos* label, and coaches see it on their class list. **Allow photos** undoes it. Members can also switch it themselves in the app.",
      ],
      guide: [
        {
          target: "member-detail-waiver",
          title: "Terms & waiver",
          body: "When the member accepted the Membership Terms and the waiver, and whether they may be photographed.",
        },
        {
          target: "member-detail-media",
          title: "Photos and video",
          body: "Click **Mark no photos** when a member asks not to be filmed; **Allow photos** turns it back on.",
          action: "click",
          commits: true,
        },
      ],
      followUps: ["registration-details", "badges"],
    },
    {
      id: "registration-details",
      question: "Where are weight, height, school and the other registration answers?",
      answer: [
        "The answers from the studio's registration form — weight, height, school or workplace, area of residence, previous academy, how they heard about us and the class they registered for — are listed under the contact details.",
        "To change them, click **Edit Profile** and use **Registration Details**. Everything there is optional for an admin; members fill it in when they sign up.",
        "**Area of Residence** and **How They Heard About Us** are chosen from a list so the reports can count them. If the area is not on the list, choose **Other** and type it. After picking a channel you can add a detail, such as the name of the friend who referred them.",
      ],
      guide: [
        {
          target: "member-detail-edit",
          title: "Edit Profile",
          body: "Click **Edit Profile** to change the registration answers.",
          action: "click",
        },
        {
          target: "member-detail-studio-fields",
          title: "Registration Details",
          body: "Weight, height, school or workplace, area, previous academy, how they heard about us, and the class they registered for.",
        },
      ],
      followUps: ["health"],
    },
    {
      id: "health",
      question: "Who can see a member's medical notes?",
      answer: [
        "Medical conditions and allergies (and, for a child, the parent's comfort note) are confidential. They show here for admins, and to a coach only for the classes that coach teaches — never to other members, in exports or in reports.",
        "Members fill them in when they sign up (\"None\" if there is nothing). Change them with **Edit Profile** → **Medical (confidential)**.",
      ],
      guide: [
        {
          target: "member-detail-health-view",
          title: "Medical",
          body: "What the member told us about medical conditions or allergies. An amber icon means there is something to know.",
        },
      ],
      followUps: ["registration-details"],
    },
    {
      id: "promote-belt",
      question: "How do I promote this member's belt?",
      answer: [
        "Belts are promoted from the **Members** list, not from this page: click the circle with the arrow on the member's row, or tick several members and use **Bulk Promote**.",
        "Each promotion adds one stripe, or the next belt after four stripes. Kids go White → Grey → Yellow → Orange → Green; adults (16 and over) go White → Blue → Purple → Brown → Black.",
      ],
      followUps: ["edit-profile"],
    },
    {
      id: "badges",
      question: "What do the labels next to the name mean?",
      answer: [
        "- **The belt** with its stripes.",
        "- **The role**: *user* for a normal member. *admin*, *moderator* or *staff* means a staff account.",
        "- **Inactive**: the account has been switched off.",
        "- **Legacy** (next to the join date): the member trained here before this system went live.",
      ],
      followUps: ["legacy-classification"],
    },
    {
      id: "coach-redirect",
      question: "Why did a coach's profile open Coach Detail?",
      answer: [
        "A coach is not a member, so a coach's account never opens Member Detail: the page sends you straight to **Coach Detail** instead. This happens, for example, from **View Full Profile** in **Bookings**.",
        "A coach's own bookings are still visible in **Bookings**.",
      ],
      followUps: ["reset-missing"],
    },
    {
      id: "delete-member",
      question: "How do I delete or deactivate this member?",
      answer: [
        "There is no delete or deactivate button on this page. A member's bookings, payments and belt history are kept as the academy's record.",
        "To correct their details, use **Edit Profile**.",
      ],
      followUps: ["edit-profile"],
    },
    {
      id: "empty-tab",
      question: "A tab is empty, or the page says \"Member not found\"",
      answer: [
        "Each tab says when it has nothing to show:",
        "- *No attended classes yet*: the member has not been checked in to a class.",
        "- *No active membership* / *No memberships yet*: give them one with **+ Update Membership Status**.",
        "- *No payments yet*: no payment has been recorded.",
        "- *No family relationships recorded.*: nobody is linked to this member. On an adult's page, **+ Add child** creates a child with this member as guardian.",
        "*Member not found* means the link points to a member that does not exist. Click **Back to Members** and open the member again from the list.",
      ],
      guide: [
        {
          target: "member-detail-tabs",
          title: "Check the other tabs",
          body: "Each tab shows a different part of the member's history.",
        },
        {
          target: "member-detail-back",
          title: "Back to the list",
          body: "Go back and open the member again from **Members**.",
        },
      ],
      followUps: ["update-membership", "attendance-tab", "family-tab"],
    },
  ],
};

export default MEMBER_DETAIL_HELP;
