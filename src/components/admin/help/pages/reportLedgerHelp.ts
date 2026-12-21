import { PAGE_TOUR_ID, type PageHelp } from "../adminHelpTypes";

const REPORT_LEDGER_HELP: PageHelp = {
  path: "/admin/reports/revenue/ledger",
  slug: "report-ledger",
  title: "Payment Ledger",
  section: "INSIGHT",
  order: 2.4,
  summary: "Every confirmed membership payment and paid merch order in a period, searchable and filterable by source, package, method and type.",
  intro:
    "Hi! This is the **Payment Ledger**: every confirmed payment in the period, one row each. What would you like to do?",
  menu: [PAGE_TOUR_ID, "find-payment", "filter", "proof", "download", "empty"],
  sourceFiles: ["src/pages/admin/reports/PaymentLedgerReportPage.tsx"],
  topics: [
    {
      id: PAGE_TOUR_ID,
      question: "What is this page? (quick tour)",
      answer: [
        "This is the full list behind **PAYMENT LEDGER** on **Reports → Revenue**. It only lists **confirmed** payments; payments still waiting for verification are handled in **Memberships → Payments**.",
        "Opened from the **PAYMENT LEDGER** title on the Revenue tab, it keeps the dates, filters, search and sort you had there.",
      ],
      guide: [
        {
          target: "report-ledger-back",
          title: "Back to Reports",
          body: "Returns to the **Revenue** tab of **Reports**.",
        },
        {
          target: "report-ledger-range",
          title: "The period",
          body: "Choose which days to list: a preset, or **Custom** dates followed by **Apply**. A payment counts on the day it was paid.",
        },
        {
          target: "report-ledger-filters",
          title: "Search and filters",
          body: "Search by name, email, phone or order number, filter by source, package, method or type, and sort by date or amount.",
        },
        {
          target: "report-ledger-table",
          title: "The payments",
          body: "One row per payment: member, package (or merch order), type, amount, method, date, proof and status.",
        },
        {
          target: "report-ledger-refresh",
          title: "Refresh",
          body: "Loads the latest payments, for example right after one was approved.",
        },
        {
          target: "report-ledger-export",
          title: "Download",
          body: "Saves the list as an Excel file (.xlsx) or a PDF.",
        },
      ],
      followUps: ["find-payment", "filter", "proof"],
    },
    {
      id: "find-payment",
      question: "Find a member's payment",
      answer: [
        "Type part of the member's name, email or phone, or a merch order number, in **Name, email, phone or order...**. The number next to the filters shows how many payments match.",
        "To see the biggest payments first, choose **Amount (Highest First)** in the sort dropdown.",
      ],
      guide: [
        {
          target: "report-ledger-search",
          title: "Search",
          body: "Type part of the member's name, email or phone number.",
        },
        {
          target: "report-ledger-range",
          title: "Check the period",
          body: "The payment must fall inside these dates. Choose **All Time** if you are not sure when it was paid.",
        },
      ],
      followUps: ["filter", "empty"],
    },
    {
      id: "filter",
      question: "Show only one source, package, method or type",
      answer: [
        "- **All Sources**: **Memberships** or **Merch** (paid merch orders)",
        "- **All packages**: one membership package",
        "- **All Methods**: **Bank Transfer**, **Cash**, **QRIS**, **Other** or **Unknown**",
        "- **All Types**: **Standard** (linked to a package), **Unknown Package** (not linked to any package) or **Merch Order**",
        "- sort: **Date (Newest First)** or **Amount (Highest First)**",
        "A filter that is on has a green border. Set it back to **All …** to remove it.",
      ],
      guide: [
        {
          target: "report-ledger-filters",
          title: "Choose filters",
          body: "Pick a source, package, method, type or sort order.",
        },
      ],
      followUps: ["download"],
    },
    {
      id: "proof",
      question: "What do Proof, Edited and Missing mean?",
      answer: [
        "The **Proof** column shows the payment's transfer photo:",
        "- **Proof**: a photo was uploaded",
        "- **Edited**: the proof was changed after the payment was recorded, worth a second look",
        "- **Missing**: no photo, which is normal for cash",
        "- **—**: a merch order — its proof is checked in **Merch Orders**, so it never counts as a risk here",
        "Membership payments marked **Edited** or **Missing** are the ones counted as **PROOF RISK** on the Revenue tab. To look at the photo itself, open the payment in **Memberships → Payments** (a merch order's in **Merch Orders**).",
      ],
      followUps: ["find-payment"],
    },
    {
      id: "download",
      question: "Download the ledger",
      answer: [
        "Click the download icon at the top right and choose **Download as Excel** or **Download as PDF**. It saves every payment that matches the period, search and filters, not only the page on screen. The icon is greyed out when nothing matches.",
        "Long lists are split into pages; use the controls under the table to move between them.",
      ],
      guide: [
        {
          target: "report-ledger-export",
          title: "Download",
          body: "Click the download icon, then choose Excel or PDF.",
          action: "click",
        },
        {
          target: "report-ledger-pages",
          title: "Pages",
          body: "Move between pages or show more rows per page.",
          missing: "There are no payments to page through.",
        },
      ],
      followUps: ["filter"],
    },
    {
      id: "empty",
      question: "Why don't I see a payment?",
      answer: [
        "*No payments found for the selected filters.* or a missing payment usually means:",
        "- it is not confirmed yet: approve it in **Memberships → Payments**, then click refresh",
        "- it was paid outside the period: choose **All Time**",
        "- a filter or the search is on: clear them",
      ],
      guide: [
        {
          target: "report-ledger-range",
          title: "Widen the period",
          body: "Choose **All Time**.",
        },
        {
          target: "report-ledger-filters",
          title: "Clear the filters",
          body: "Empty the search and set every filter back to **All …**.",
        },
        {
          target: "report-ledger-refresh",
          title: "Refresh",
          body: "Load the latest payments.",
        },
      ],
      followUps: ["find-payment"],
    },
  ],
};

export default REPORT_LEDGER_HELP;
