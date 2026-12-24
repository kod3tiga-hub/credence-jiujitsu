import { PAGE_TOUR_ID, type GuideStep, type PageHelp } from "../adminHelpTypes";
import { MEMBERSHIP_PAYMENTS_VIDEO } from "../videos/membershipPaymentsVideo";

const OPEN_INVOICES_TAB: GuideStep = {
  target: "payments-tabs",
  title: "Invoices tab",
  body: "Open the **Invoices** tab.",
  action: "click",
  clickTarget: "payments-tab-invoices",
};

const OPEN_PAYMENTS_TAB: GuideStep = {
  target: "payments-tabs",
  title: "Payments tab",
  body: "Open the **Payments** tab: the list of every payment.",
  action: "click",
  clickTarget: "payments-tab-payments",
};

/** Open one invoice from the Invoices tab; most invoice walkthroughs start here. */
const OPEN_AN_INVOICE: GuideStep[] = [
  OPEN_INVOICES_TAB,
  {
    target: "invoices-table",
    title: "Pick an invoice",
    body: "Click the invoice you want to work on — anywhere but the names, which open the member's page.",
    action: "click",
    clickTarget: "invoices-row",
    missing: "No invoice matches the filters. Set **Status** to **All Statuses** and clear the search.",
  },
  {
    target: "invoices-detail",
    title: "The invoice",
    body: "Who it is for, the package, the start date and every payment proof the member uploaded on it.",
  },
];

/** The first proof in Waiting for Verification; the verify / deny walkthroughs start here. */
const FIND_A_PROOF: GuideStep[] = [
  {
    target: "payments-pending",
    title: "Waiting for Verification",
    body: "Every transfer proof a member uploaded that nobody has checked yet. The number next to the title is how many are waiting.",
  },
  {
    target: "payments-view-proof",
    title: "Look at the proof",
    body: "Click this button to see the member's transfer proof full screen — a photo or a PDF, shown right here (a PDF also has **Open in new tab** and **Download**). Check the amount and the date against your bank account.",
    missing: "No payment proofs are waiting for verification right now.",
  },
];

const PAYMENTS_HELP: PageHelp = {
  path: "/admin/memberships/payments",
  slug: "payments",
  title: "Payments",
  section: "DAILY",
  order: 4,
  summary: "Bill members for a package, check the transfer proofs they upload, and look up every payment.",
  intro:
    "Hi! This is the **Payments** page. You bill members here, check the proofs they upload, and find every payment. What would you like to do?",
  video: MEMBERSHIP_PAYMENTS_VIDEO,
  menu: [PAGE_TOUR_ID, "whole-flow", "create", "verify", "deny", "cancel", "record-payment", "download-invoice", "see-payment", "find-payment", "invoice-statuses", "empty-page"],
  sourceFiles: [
    "src/pages/admin/memberships/PaymentsManager.tsx",
    "src/components/admin/memberships/InvoicesTab.tsx",
    "src/components/admin/memberships/PaymentsLedgerTab.tsx",
    "src/components/admin/memberships/PendingPaymentSubmissions.tsx",
    "src/components/admin/memberships/CreateInvoiceDialog.tsx",
    "src/components/admin/memberships/InvoiceDetailDialog.tsx",
    "src/components/admin/memberships/PackageRequestsPanel.tsx",
    "src/components/admin/memberships/PackageRequestInvoiceDialog.tsx",
  ],
  topics: [
    {
      id: PAGE_TOUR_ID,
      question: "What is this page? (quick tour)",
      answer: [
        "When a member agrees on a package at the desk, you create an **invoice** for it here. The member sees it in the app, pays, and uploads the transfer proof on that invoice. You then verify or decline the proof — it appears under **Waiting for Verification** at the top.",
        "The **Invoices** tab lists every bill and its status. The **Payments** tab lists every payment ever recorded: proofs members uploaded and payments staff recorded.",
      ],
      guide: [
        {
          target: "payments-stats",
          title: "The numbers",
          body: "Package requests, unpaid invoices, proofs waiting for you, paid invoices, the money still outstanding and the money received.",
        },
        {
          target: "payments-pending",
          title: "Waiting for Verification",
          body: "Proofs that still need a decision, with their invoice number. *Re-uploaded* means you declined an earlier proof on the same invoice. Each one has **Verify** and **Decline**.",
        },
        {
          target: "invoices-create",
          title: "Create Invoice",
          body: "Bill a member for a package.",
        },
        {
          target: "payments-tabs",
          title: "Invoices and Payments",
          body: "**Invoices**: every bill and its status. **Payments**: every payment received or uploaded.",
        },
      ],
      followUps: ["create", "verify", "find-payment"],
    },
    {
      id: "whole-flow",
      question: "How does the whole membership and payment flow work?",
      answer: [
        "Every paid membership goes through an invoice. There are four steps, and the status of the invoice always tells you which step it is on:",
        "- **1. The member asks for a package** — at sign-up, or with **Request this package** on a plan in their app. It appears under **PACKAGE REQUESTS** on this page. (A member who agrees on a package at the desk can skip this step.)",
        "- **2. You create the invoice** — **Create Invoice** on the request, or **+ Create Invoice** at the top. The invoice is **Unpaid** and the member is told by notification and email.",
        "- **3. The member pays and uploads the proof** — on that invoice in their app (**Membership → Invoices → Upload Payment Proof**). The invoice becomes **Waiting for Verification** and the proof appears at the top of this page.",
        "- **4. You check the proof** — **Verify** turns the membership on at once and the invoice becomes **Paid**. **Decline** sends your reason to the member, who uploads a new proof on the same invoice.",
        "Other ways in: a payment at the desk (**Record Payment** on the invoice, or **+ Update Membership Status** on the member), a wrong invoice (**Cancel Invoice**), and a child's free trial (**Grant membership** on the Members page — no invoice).",
        "The video at the top of this help shows every step on screen, start to finish.",
      ],
      followUps: ["package-requests", "create", "verify", "invoice-statuses"],
    },
    {
      id: "renewal",
      question: "Renewing before the plan ends",
      answer: [
        "A member can pay for the next plan while the current one is still running. Nothing is lost: the new plan waits and starts the day after the current one ends.",
        "When you create the invoice, **Start Date** is filled in with that day for you. Once the payment is verified (or paid at the desk), the member's app shows the current plan with **Next plan** under it, and the member gets a *Membership Renewed* notification. They are not sent *Membership Expiring Soon* any more.",
      ],
      followUps: ["create", "verify"],
    },
    {
      id: "free-trial",
      question: "Give a child a free trial",
      answer: [
        "A free trial is never billed, so it does not go through this page. Open **Members**, click the **+** on the child's row (or open the child, the **Family** tab, **Grant membership**), choose **Free Trial (Kids)** and click **Grant**. It gives the number of free sessions set in **Memberships → Plans → Free Trial Packages** (3 at most).",
        "For an adult account the **+** opens **Update Membership Status**, which lists paid packages only — there is no free-trial button for adults at the moment.",
        "The trial ends by itself once its sessions are used. To keep training, the member asks for a package and you bill it here as usual.",
      ],
      followUps: ["whole-flow", "package-requests"],
    },
    {
      id: "create",
      question: "Create an invoice for a member",
      answer: [
        "Choose the member (or one of their children), the package, the amount and the start date. The amount starts at the package price and can be changed. The start date starts the day after the member's current plan ends, or today.",
        "The member gets a *New Invoice* notification and an email, and can upload the payment proof on it straight away. A member cannot upload a proof without an invoice.",
      ],
      steps: [
        "Click **+ Create Invoice**.",
        "Search and pick the member. If they manage children, choose who the invoice is for.",
        "Choose the **Package**, check the **Amount** and **Start Date**, add notes if needed.",
        "Click **Create Invoice**.",
      ],
      guide: [
        { target: "invoices-create", title: "Create Invoice", body: "Click **+ Create Invoice**.", action: "click" },
        { target: "invoices-form-member", title: "The member", body: "Type part of the name or email and click the member." },
        { target: "invoices-form-package", title: "The package", body: "Choose the package the member agreed to. The amount and the period follow it." },
        { target: "invoices-form-submit", title: "Create", body: "Click **Create Invoice**. The member is told right away.", action: "click", commits: true },
      ],
      followUps: ["invoice-statuses", "member-side"],
    },
    {
      id: "verify",
      question: "Approve a member's transfer proof",
      answer: [
        "When the money really arrived, verify the proof. The member's membership is turned on straight away: it starts on the invoice's start date and runs for the length of the plan; a daily pass gives one session. If the member still has a plan running, the new one waits and starts the day after it ends (see *Renewing before the plan ends*).",
        "The payment becomes **Completed**, the invoice **Paid**, and the member gets a *Payment Approved* notification and email. You can also verify from inside the invoice (**Invoices** tab → the invoice → **Verify**); it is the same action.",
      ],
      steps: [
        "Find the member in **Waiting for Verification**.",
        "Open the proof and check the amount and date against the bank.",
        "Click **Verify**.",
        "Check the summary and click **Verify & Activate**.",
      ],
      guide: [
        ...FIND_A_PROOF,
        {
          target: "payments-verify",
          title: "Verify",
          body: "Click **Verify** next to the proof that is correct.",
          action: "click",
          missing: "No payment proofs are waiting for verification right now.",
        },
        {
          target: "payments-confirm",
          title: "Verify & Activate",
          body: "The window shows the amount, the member and the plan that will start. Click **Verify & Activate**. Changed your mind? Click **Cancel**.",
          action: "click",
          commits: true,
        },
      ],
      followUps: ["after-decision", "verify-error", "child-payment"],
    },
    {
      id: "deny",
      question: "Refuse a transfer proof",
      answer: [
        "Decline a proof when the money did not arrive, the amount is wrong, or the picture is not a real proof. No membership is turned on.",
        "You must give the reason: pick one from the list (for example *Amount does not match*), or **Other** and type it. You can add an extra note. The member receives the reason and the note in a *Payment Proof Denied* notification and email so they know what to fix. The payment and its invoice become **Declined**, and the member can upload a new proof on the same invoice — it appears in **Waiting for Verification** again by itself.",
      ],
      steps: [
        "Find the member in **Waiting for Verification**.",
        "Click **Decline**.",
        "Pick a reason (or **Other**, then type it — at least 5 characters).",
        "Add an extra note if you like.",
        "Click **Decline Submission**.",
      ],
      guide: [
        ...FIND_A_PROOF,
        {
          target: "payments-deny",
          title: "Decline",
          body: "Click **Decline** next to the proof that is not right.",
          action: "click",
          missing: "No payment proofs are waiting for verification right now.",
        },
        {
          target: "payments-deny-reason",
          title: "Pick a reason",
          body: "Pick the reason the member will read, for example *Amount does not match*. **Other** lets you type one (at least 5 characters).",
        },
        {
          target: "payments-deny-note",
          title: "Add a note (optional)",
          body: "Anything the member should know, for example how much is missing. They read it after the reason.",
        },
        {
          target: "payments-confirm",
          title: "Decline Submission",
          body: "Click **Decline Submission**. It stays grey until a reason is picked.",
          action: "click",
          commits: true,
        },
      ],
      followUps: ["after-decision", "deny-grey", "payment-reasons"],
    },
    {
      id: "after-decision",
      question: "What does the member see after I decide?",
      answer: [
        "- **Verified**: the member gets a *Payment Approved* notification saying until when the membership is active. Their Membership page shows the active plan and the payment as **Completed**.",
        "- **Declined**: the member gets a *Payment Proof Denied* notification and email with your reason. The invoice shows as **Declined** with your reason, and they can upload a new proof on it.",
        "The wording of both notifications can be changed (or switched off) in **Members → Notifications → Auto Notifications**.",
      ],
      followUps: ["verify", "deny", "payment-statuses"],
    },
    {
      id: "deny-grey",
      question: "Why is Decline Submission grey?",
      answer: [
        "Declining always needs a reason. **Decline Submission** stays grey until you pick one. With **Other**, the typed reason needs at least 5 characters.",
        "No reasons to pick from? The list could not load — check the connection and open the window again.",
      ],
      followUps: ["deny"],
    },
    {
      id: "verify-error",
      question: "Why did verifying fail?",
      answer: [
        "The message *Could not process the submission* tells you why:",
        "- *This submission has already been processed.* Another admin verified or declined it a moment ago. The page refreshes by itself; the result shows in a moment.",
        "- *This invoice has no membership package. Cancel it and create a new one.* The invoice's package was removed. Decline the proof, cancel its package request (**PACKAGE REQUESTS** → **Update Status** → **Cancelled**), and create a new invoice.",
      ],
      followUps: ["record-payment", "deny", "cancel"],
    },
    {
      id: "cancel",
      question: "Cancel a wrong invoice or a package request",
      answer: [
        "Every invoice belongs to a package request, and an invoice is cancelled with its request. Made a mistake (wrong package, wrong member, wrong amount), or the member asked to stop? Find the request in **PACKAGE REQUESTS** near the top of this page — an invoiced one shows **Approved** and its invoice number — click **Update Status**, choose **Cancelled** and give the reason: pick one from the list (for example *Package changed*), or **Other** and type it, and add a note if you like. The request becomes **Cancelled**, and so does its invoice. The member sees the reason and the note by notification (and by email when an invoice was cancelled).",
        "Only a request whose invoice is **Unpaid** or **Declined** can be cancelled. If a proof is waiting, verify or decline it first. A **Paid** invoice cannot be cancelled. A **Pending** request with no invoice yet can also be **Declined** instead. Invoices and requests are never deleted.",
      ],
      steps: [
        "In **PACKAGE REQUESTS**, find the request (Pending, or Approved with the invoice number).",
        "Click **Update Status**, choose **Cancelled** and pick a reason (or **Other**, then type it — at least 5 characters). Add a note if you like.",
        "Click **Update Status** to confirm.",
      ],
      guide: [
        { target: "invoices-requests", title: "Package requests", body: "Each request waiting for an invoice, and each invoiced one whose invoice is still unpaid or declined.", missing: "No package request can be cancelled right now." },
        { target: "invoices-request-status", title: "Update Status", body: "Click **Update Status** on the request.", action: "click", missing: "No package request can be cancelled right now." },
        { target: "invoices-request-status-choice", title: "Cancelled", body: "Choose **Cancelled**. **Declined** is only for a request that has no invoice yet." },
        { target: "invoices-request-cancel-reason", title: "Pick a reason", body: "Pick the reason the member will read, for example *Package changed*. **Other** lets you type one (at least 5 characters)." },
        { target: "invoices-request-cancel-note", title: "Add a note (optional)", body: "For example *A new invoice follows.* The member reads it after the reason." },
        { target: "invoices-request-status-confirm", title: "Confirm", body: "Click **Update Status**.", action: "click", commits: true },
      ],
      followUps: ["create", "invoice-statuses", "payment-reasons"],
    },
    {
      id: "payment-reasons",
      question: "Change the list of cancel and decline reasons",
      answer: [
        "Admins can change the reasons the **Update Status** (Cancelled) and **Decline** windows offer: add one, rename one, move it up or down, or hide one you no longer use. There are two lists — one for cancelling a package request and its invoice, one for declining a payment proof.",
        "A reason is never deleted, only hidden. An invoice or payment cancelled or declined with it keeps its reason as it was, even after a rename.",
        "Moderators use the lists but cannot change them. Every save is recorded in the Activity Log under **Staff**.",
      ],
      steps: [
        "Open a waiting proof's **Decline** window, or a package request's **Update Status** window with **Cancelled** chosen.",
        "Click **Edit reasons** above the reasons.",
        "Change the list, then click **Save**. Close the window without confirming to leave the proof or invoice as it was.",
      ],
      guide: [
        ...FIND_A_PROOF,
        {
          target: "payments-deny",
          title: "Open the Decline window",
          body: "Click **Decline** next to a proof. Nothing is declined until you confirm.",
          action: "click",
          missing: "No payment proofs are waiting for verification right now.",
        },
        {
          target: "payments-deny-edit-reasons",
          title: "Edit reasons",
          body: "Click **Edit reasons** to add, rename, move or hide reasons. Only admins see it.",
          missing: "Only admins can change the reasons.",
        },
      ],
      followUps: ["deny", "cancel"],
    },
    {
      id: "record-payment",
      question: "The member paid at the desk",
      answer: [
        "Open the invoice and click **Record Payment**: choose the method and date and attach the receipt. The invoice becomes **Paid** at once and the membership starts — no verification needed.",
        "- **An adult with no invoice yet**: open **Members**, open the member, and click **+ Update Membership Status**; it creates the invoice already paid.",
        "- **A child**: open the child in **Members**, click the **Family** tab and use **Grant membership**. That turns the plan on but does not add a payment.",
      ],
      guide: [
        ...OPEN_AN_INVOICE,
        { target: "invoices-record", title: "Record Payment", body: "Click **Record Payment**.", action: "click", missing: "Only an unpaid or denied invoice can be paid at the desk." },
        { target: "invoices-record-form", title: "The payment", body: "Choose the method and date and attach the receipt." },
        { target: "invoices-record-confirm", title: "Save", body: "Click **Record Payment**.", action: "click", commits: true },
      ],
      followUps: ["child-payment", "invoice-statuses"],
    },
    {
      id: "download-invoice",
      question: "Download an invoice as a PDF",
      answer: [
        "Every invoice can be downloaded as a PDF to send to the member or print: the download icon at the end of its row on the **Invoices** tab, or **Download PDF** inside the invoice. A paid invoice carries a **PAID** stamp, a cancelled one a **CANCELLED** stamp with the reason.",
        "The name at the signature comes from **Settings → Site Settings → Invoice Signer**. The member can download the same PDF from their app.",
      ],
      guide: [
        OPEN_INVOICES_TAB,
        { target: "invoices-row-download", title: "Download", body: "Click the download icon at the end of the invoice's row.", action: "click", missing: "There is no invoice in the list, or the screen is too narrow: open the invoice and click **Download PDF** instead." },
      ],
      followUps: ["invoice-statuses"],
    },
    {
      id: "invoice-statuses",
      question: "What do the invoice statuses mean?",
      answer: [
        "- **Unpaid**: created; the member has not uploaded a proof yet.",
        "- **Waiting for Verification**: the member uploaded a proof; it is waiting for you.",
        "- **Declined**: you refused the last proof; the member can upload a new one.",
        "- **Paid**: verified or paid at the desk; the membership is on.",
        "- **Cancelled**: you cancelled its package request, with a reason. Nothing can be uploaded to it.",
        "Every proof ever uploaded stays on the invoice, so you can see the whole history.",
      ],
      followUps: ["payment-statuses", "create", "cancel"],
    },
    {
      id: "payment-statuses",
      question: "What do the payment statuses mean?",
      answer: [
        "On the **Payments** tab each row is one proof or one recorded payment:",
        "- **Waiting for Verification**: a member uploaded a proof and nobody has decided yet. It is also listed at the top of the page.",
        "- **Completed**: the payment was verified, or recorded by staff. The membership is on.",
        "- **Declined**: the proof was refused. No membership was turned on, and the reason is under **Reason for Declining**.",
        "Only **Completed** payments count toward **REVENUE**.",
      ],
      followUps: ["invoice-statuses", "verify", "deny"],
    },
    {
      id: "member-side",
      question: "What does the member see?",
      answer: [
        "The member finds the invoice under **Membership → Invoices** with the package, price, start date, period and status. **Upload Payment Proof** appears only while the invoice is **Unpaid** or **Declined**; a declined invoice also shows your reason.",
        "They are told by notification and email when an invoice is created, verified, declined or cancelled. You are told (and emailed) when they upload or upload again.",
      ],
      followUps: ["invoice-statuses"],
    },
    {
      id: "package-requests",
      question: "What are package requests?",
      answer: [
        "Every purchase is a package request. Members choose a package when they sign up, and can ask for another from the plan page in their app (**Request this package**); until it is invoiced they can change its package (**Edit Request** on **My Membership**), but they cannot call it off — you do. An invoice you make with **+ Create Invoice**, a pass a member buys (**Buy this pass**) and a payment taken with **Update Membership Status** record their own request, already **Approved** (the **From** column says which).",
        "**PACKAGE REQUESTS** near the top of this page lists the **Pending** requests and the **Approved** ones whose invoice is still unpaid or declined. The **REQUESTS** number counts the pending ones.",
        "Click **Create Invoice** to bill a pending one: the package, amount and start date are filled in from the request and can be changed. The request becomes **Approved**; the member gets the usual *New Invoice* notification and can upload their payment proof.",
        "Click **Update Status** to close a request: **Declined** (only before it has an invoice) with a reason the member sees, or **Cancelled** with a reason from the list — its unpaid or declined invoice is cancelled too. A **Private Class** request has no package: arrange it with the member on WhatsApp, then create the invoice or decline it.",
        "A parent can ask for a package for their child. While their guardian link is *Waiting for verification*, the row shows **Guardian not verified** and one button, **Verify & create invoice**: confirm, the parent is verified as the child's guardian, and the invoice opens straight away. Verifying needs access to **Members**; without it, ask an admin who has it. When the guardian was rejected, the row shows **Guardian rejected** and only **Update Status**.",
      ],
      guide: [
        {
          target: "invoices-requests",
          title: "Package requests",
          body: "Members waiting for an invoice for the package they asked for.",
          missing: "No package request is waiting right now.",
        },
        {
          target: "invoices-request-approve",
          title: "Create Invoice",
          body: "Opens the invoice with the requested package, its price and today's date — change anything, then create it.",
          missing: "No package request is waiting right now.",
        },
        {
          target: "invoices-request-status",
          title: "Update Status",
          body: "Declined (no invoice yet) or Cancelled (its unpaid or declined invoice is cancelled too), with the reason the member reads.",
          missing: "No package request is waiting right now.",
        },
        {
          target: "invoices-request-verify-invoice",
          title: "Verify & create invoice",
          body: "On a child's request while the guardian is not verified yet. A box names the parent, the child and the package: click **Verify & create invoice**. The guardian is verified first, then the invoice opens.",
          missing: "No child's request is waiting for its guardian to be verified.",
        },
      ],
    },
    {
      id: "see-payment",
      question: "See the details and proof of a payment",
      answer: [
        "On the **Payments** tab, click any payment to open **PAYMENT DETAIL**: the member, the package, its invoice, the payment method, the transfer date, when it was submitted and verified or declined, who did it, the notes and the proof (a photo, or a PDF shown right in the window).",
        "A declined payment shows the reason under **Reason for Declining**. Click the invoice number to open the invoice, and the member's name to open their page.",
      ],
      steps: [
        "Open the **Payments** tab and find the payment.",
        "Click the row.",
        "Click the proof picture to see it full screen.",
      ],
      guide: [
        OPEN_PAYMENTS_TAB,
        {
          target: "payments-table",
          title: "Pick a payment",
          body: "Click the payment you want to see — anywhere but the name, which opens the member's page.",
          action: "click",
          clickTarget: "payments-row",
          missing: "No payment matches the filters. Set **Transfer Date** to **All Time** and try again.",
        },
        {
          target: "payments-detail",
          title: "Payment detail",
          body: "Everything about this payment. **Membership ID** says *Assigned after verification* while it is still waiting, and *Not created — payment declined* when it was refused.",
        },
        {
          target: "payments-detail-proof",
          title: "The proof",
          body: "Click the picture to open it full screen. A PDF opens in a new tab. *No payment proof uploaded.* means there is no file.",
        },
      ],
      followUps: ["payment-statuses", "find-payment"],
    },
    {
      id: "find-payment",
      question: "Find a member's payments",
      answer: [
        "On the **Payments** tab, search by the member's name, email, phone number or invoice number. Remember the **Transfer Date** filter: it starts on **This Week**, so set it to **All Time** to search everything.",
      ],
      steps: [
        "Open the **Payments** tab.",
        "Set **Transfer Date** to **All Time** (or the period you want).",
        "Type the name, email, phone or invoice number in **Search**.",
        "Narrow it down with **Status** or **Payment Method** if needed.",
      ],
      guide: [
        OPEN_PAYMENTS_TAB,
        {
          target: "payments-date-filter",
          title: "Choose the period",
          body: "Pick **All Time** to search every payment, or **Today**, **This Week**, **Month** or **Custom Range**.",
        },
        {
          target: "payments-search",
          title: "Search",
          body: "Type part of the name, email, phone number or invoice number. The list updates while you type.",
        },
        {
          target: "payments-status-filter",
          title: "Status (optional)",
          body: "Show only **Waiting for Verification**, **Completed** or **Declined** payments.",
        },
        {
          target: "payments-method-filter",
          title: "Payment Method (optional)",
          body: "Show only **Bank Transfer**, **Cash** or **Other**.",
        },
      ],
      followUps: ["see-payment", "empty-page"],
    },
    {
      id: "child-payment",
      question: "How do payments for a child work?",
      answer: [
        "A child's invoice is billed to the parent, so the parent pays and uploads the proof from their own account. In **Waiting for Verification** it reads *For <child> · paid by <parent>*.",
        "When you verify it, the membership is turned on for the **child**, not the parent. The parent receives the notification. On the **Payments** tab the **Member** column shows the parent who paid.",
      ],
      followUps: ["verify", "record-payment"],
    },
    {
      id: "delete-payment",
      question: "Delete a payment record",
      answer: [
        "Deleting removes the payment from the list for good. It does **not** switch off a membership that was already turned on, so only delete records that were made by mistake.",
        "The completed payment of a **Paid** invoice is that invoice's record and cannot be deleted, so it has no bin.",
        "Only a full admin can delete. If a sub-admin clicks delete, the page says *Not deleted — Only a full admin can delete this.* and nothing is removed. The bin only appears in the wide table on a computer screen.",
      ],
      steps: [
        "Open the **Payments** tab and find the payment.",
        "Click the red bin at the end of its row.",
        "Click **Delete** in **DELETE PAYMENT** to confirm, or **Cancel**.",
      ],
      guide: [
        OPEN_PAYMENTS_TAB,
        {
          target: "payments-row-delete",
          title: "Delete",
          body: "Click the red bin at the end of the payment's row, then click **Delete** to confirm. This cannot be undone.",
          action: "click",
          commits: true,
          missing: "There is no payment in the list, or the screen is too narrow: the bin only shows in the wide table.",
        },
      ],
      followUps: ["payment-statuses"],
    },
    {
      id: "export",
      question: "Download the payment list",
      answer: [
        "This page has no list download. To download payments, open **Reports**, choose the **Revenue** tab, and use its payment ledger, which can be downloaded as Excel or PDF. A single invoice can be downloaded as a PDF from the **Invoices** tab.",
      ],
      followUps: ["find-payment", "download-invoice"],
    },
    {
      id: "phone-view",
      question: "Why does the list look different on my phone?",
      answer: [
        "On a phone or small tablet the columns do not fit, so each invoice and each payment is shown as a card. Tap a card to open the full details.",
        "Deleting a payment and the per-row invoice download are only in the wide table on a computer screen; on a phone, open the invoice and use **Download PDF**.",
      ],
      followUps: ["see-payment", "delete-payment"],
    },
    {
      id: "empty-page",
      question: "The page shows no payments",
      answer: [
        "*No payments in this period* means nothing matches what you chose, not always that there are no payments at all:",
        "- **The period is too short**: **Transfer Date** starts on **This Week**. Choose **All Time**.",
        "- **A filter is on**: a filter with a green border hides payments. Set it back to **All Statuses** / **All Methods**.",
        "- **A search is typed**: clear the **Search** box.",
        "*No payment proofs are waiting for verification.* at the top simply means there is nothing to check right now.",
      ],
      guide: [
        OPEN_PAYMENTS_TAB,
        {
          target: "payments-date-filter",
          title: "Widen the period",
          body: "Choose **All Time** to see every payment.",
        },
        {
          target: "payments-filters",
          title: "Check the filters",
          body: "A filter with a green border is on. Set it back, and clear the search box.",
        },
      ],
      followUps: ["find-payment", "payment-statuses"],
    },
  ],
};

export default PAYMENTS_HELP;
