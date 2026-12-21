import { PAGE_TOUR_ID, type PageHelp } from "../adminHelpTypes";

const MERCH_ORDERS_HELP: PageHelp = {
  path: "/admin/merch/orders",
  slug: "merch-orders",
  title: "Merch Orders",
  section: "WEBSITE",
  order: 7,
  summary: "Check payments for shop orders, hand them over, and record sales made at the desk.",
  intro:
    "Hi! This is the **Merch Orders** page. Here you check the transfer proofs members send, hand orders over at the desk, and record things you sell on the spot. What would you like to do?",
  menu: [PAGE_TOUR_ID, "verify-payment", "hand-over", "desk-order", "desk-sale", "cancel-order", "statuses", "shop-settings"],
  sourceFiles: [
    "src/pages/admin/MerchOrders.tsx",
    "src/components/admin/merch/ShopOrderDetailDialog.tsx",
    "src/components/admin/merch/DeskSaleDialog.tsx",
    "src/components/admin/merch/ShopSettingsDialog.tsx",
  ],
  topics: [
    {
      id: PAGE_TOUR_ID,
      question: "What is this page? (quick tour)",
      answer: [
        "**Merch Orders** lists every shop order, newest first. Members order in the app and either pay by bank transfer or pay at the desk when they collect. You check the transfers, hand the orders over, and record sales made at the desk.",
        "Click an order to open it. The buttons at the bottom of the order are the next steps you can take.",
      ],
      guide: [
        {
          target: "orders-stats",
          title: "Orders per status",
          body: "How many orders are in each status. **WAITING FOR VERIFICATION** and **RESERVED** are waiting for you. Click a number to show only those orders, click it again to show all.",
        },
        {
          target: "orders-desk-sale",
          title: "Desk Sale",
          body: "Record something you sold at the academy and were paid for on the spot.",
        },
        {
          target: "orders-settings",
          title: "Shop Settings",
          body: "How many days a member has to pay or to collect, how many unpaid orders one member may have, and the low-stock line.",
        },
        {
          target: "orders-search",
          title: "Search",
          body: "Find an order by its number (ORD-…), the buyer's name, email or phone, or a product name.",
        },
        {
          target: "orders-status-filter",
          title: "Status filter",
          body: "Show one status, or **Open orders** for everything not finished yet. When a filter is on, the box has a green border.",
        },
        {
          target: "orders-table",
          title: "The order list",
          body: "One row per order: number and date, buyer (the name opens the member's or coach's page; a walk-in buyer has none), items, total, how it is paid, and the status. Click anywhere else on the row to open the order. Under the status you see the deadline, for example *Pay by Oct 17, 2026 · 3 days left*.",
          missing: "There are no orders yet.",
        },
      ],
      followUps: ["statuses", "verify-payment", "desk-sale"],
    },
    {
      id: "statuses",
      question: "What do the order statuses mean?",
      answer: [
        "The colour of a status tells you who has to act next: **amber** = the academy, **blue** = the member, **green** = done, **red** = stopped.",
        "Bank transfer orders:",
        "- **Awaiting payment** (blue): the member still has to transfer the money and send the proof",
        "- **Waiting for verification** (amber): the proof has arrived. Check it and click **Verify Payment** or **Deny**",
        "- **Ready for pickup** (blue): paid. The member comes to collect it",
        "Pay-at-the-desk orders:",
        "- **Reserved** (amber): the items are put aside. Pack them and click **Mark Ready**",
        "- **Ready for pickup** (blue): packed. The member pays when they collect it",
        "Every order ends as **Picked up** (green), **Cancelled** or **Expired** (red).",
      ],
      guide: [
        {
          target: "orders-stats",
          title: "Count per status",
          body: "Each number counts one status, in the same colour as its label in the list.",
        },
        {
          target: "orders-status-badge",
          title: "Status of one order",
          body: "Each row shows its current status, and the deadline when it has one.",
          missing: "There are no orders in the list.",
        },
      ],
      followUps: ["expiry", "member-sees"],
    },
    {
      id: "verify-payment",
      question: "Check a transfer proof",
      answer: [
        "When a member pays by bank transfer, they send a photo of the transfer. The order then says **Waiting for verification**. Compare the proof with the order's total and with your bank account.",
        "**Verify Payment** marks the order paid and **Ready for pickup**, and tells the member to come and collect it. **Deny** sends it back to **Awaiting payment** with your reason, so the member can send a new proof.",
      ],
      steps: [
        "Click **WAITING FOR VERIFICATION** at the top.",
        "Click the order.",
        "Check the **Transfer proof** against the total.",
        "Click **Verify Payment**, then confirm. If the proof is wrong, click **Deny** instead.",
      ],
      guide: [
        {
          target: "orders-row",
          title: "Open the order",
          body: "Click an order that says **Waiting for verification**.",
          action: "click",
          missing: "There are no orders in the list.",
        },
        {
          target: "orders-detail-proof",
          title: "The transfer proof",
          body: "Check the amount, the date and the account it was sent to. A PDF shows right here; click a photo to see it full screen.",
          missing: "This order is paid at the desk, so it has no transfer proof.",
        },
        {
          target: "orders-verify",
          title: "Verify Payment",
          body: "The payment is right: click **Verify Payment** and confirm.",
          missing: "This order is not waiting for verification. Close it and open one that is.",
          commits: true,
        },
      ],
      followUps: ["deny-payment", "hand-over"],
    },
    {
      id: "deny-payment",
      question: "Deny a transfer proof",
      answer: [
        "Deny a proof when the amount is wrong, the photo is unreadable, or the money did not arrive. The member sees your reason and can send a new proof. They get a fresh number of days to pay (Shop Settings).",
        "You must give the reason: pick one from the list (for example *Amount does not match*), or **Other** and type it. You can add an extra note. It is the same list as for invoice proofs on the Payments page.",
      ],
      steps: [
        "Open the order that says **Waiting for verification**.",
        "Click **Deny**.",
        "Pick a reason (or **Other**, then type it — at least 5 characters).",
        "Add an extra note if you like.",
        "Click **Deny Proof**.",
      ],
      guide: [
        {
          target: "orders-row",
          title: "Open the order",
          body: "Click the order whose proof is wrong.",
          action: "click",
          missing: "There are no orders in the list.",
        },
        {
          target: "orders-deny",
          title: "Deny",
          body: "Click **Deny**.",
          action: "click",
          missing: "This order is not waiting for verification.",
        },
        {
          target: "orders-deny-reason",
          title: "Pick a reason",
          body: "Pick the reason the member will read, for example *Amount does not match*. **Other** lets you type one (at least 5 characters).",
        },
        {
          target: "orders-deny-note",
          title: "Add a note (optional)",
          body: "Anything the member should know, for example how much is missing. They read it after the reason.",
        },
        {
          target: "orders-deny-confirm",
          title: "Send it",
          body: "Click **Deny Proof**. It stays grey until a reason is picked. Changed your mind? Click **Back**.",
          commits: true,
        },
      ],
      followUps: ["verify-payment", "member-sees", "order-reasons"],
    },
    {
      id: "hand-over",
      question: "Hand a paid order over",
      answer: [
        "When the member comes for an order that says **Ready for pickup** and was paid by transfer, give them the items and click **Picked Up**. The order is finished.",
        "For an order paid at the desk, see *Prepare and hand over a pay-at-desk order*.",
      ],
      steps: [
        "Search the member's name or the order number.",
        "Open the order.",
        "Give the member the items, click **Picked Up** and confirm.",
      ],
      guide: [
        {
          target: "orders-search",
          title: "Find the order",
          body: "Type the member's name or the order number they show you.",
        },
        {
          target: "orders-row",
          title: "Open it",
          body: "Click the order.",
          action: "click",
          missing: "No order matches. Empty the search box and check the status filter.",
        },
        {
          target: "orders-picked-up",
          title: "Picked Up",
          body: "Click **Picked Up** once the member has the items, then confirm.",
          missing: "This order is not ready to be picked up yet.",
        },
      ],
      followUps: ["desk-order", "find-order"],
    },
    {
      id: "desk-order",
      question: "Prepare and hand over a pay-at-desk order",
      answer: [
        "A member who chose **Pay at the desk** has an order that says **Reserved**. Pack the items, then click **Mark Ready**: the member is told it is waiting at the desk.",
        "When they come, take the payment and click **Picked Up**. Choose how they paid (**Cash**, **QRIS** or **Bank transfer**) and click **Paid & Picked Up**.",
        "If the member collects it straight away, you can skip **Mark Ready** and click **Picked Up** on the reserved order.",
      ],
      steps: [
        "Click **RESERVED** at the top and open the order.",
        "Pack the items and click **Mark Ready**, then confirm.",
        "When the member comes, open the order again and click **Picked Up**.",
        "Choose how they paid and click **Paid & Picked Up**.",
      ],
      guide: [
        {
          target: "orders-row",
          title: "Open the order",
          body: "Click an order that says **Reserved** or **Ready for pickup**.",
          action: "click",
          missing: "There are no orders in the list.",
        },
        {
          target: "orders-ready",
          title: "Mark Ready",
          body: "The items are packed: click **Mark Ready** and confirm. The member is told to come.",
          missing: "This order is already ready, or it is not a pay-at-desk order.",
          commits: true,
        },
        {
          target: "orders-picked-up",
          title: "Picked Up",
          body: "When the member is here, click **Picked Up**.",
          action: "click",
          missing: "This order cannot be handed over in its status.",
        },
        {
          target: "orders-pickup-method",
          title: "How they paid",
          body: "Choose **Cash**, **QRIS** or **Bank transfer**.",
          missing: "This order was paid by transfer, so there is nothing to choose.",
        },
        {
          target: "orders-pickup-confirm",
          title: "Finish",
          body: "Click **Paid & Picked Up**.",
          commits: true,
        },
      ],
      followUps: ["hand-over", "extend-order"],
    },
    {
      id: "desk-sale",
      question: "Record a sale made at the desk",
      answer: [
        "Use **Desk Sale** when someone buys at the academy and pays on the spot. It can be a member, a coach, or a walk-in you only know by name.",
        "The sale is saved as a finished order (**Picked up**) at today's price, and the stock goes down straight away. Nobody is notified.",
      ],
      steps: [
        "Click **Desk Sale**.",
        "Choose **Member or coach** and search the name, or choose **Walk-in** and type the buyer's name.",
        "Choose the product, its option and the quantity. For a bundle, choose an option for each item. **Add Item** adds another line.",
        "Choose how they paid.",
        "Check the **Total to take** and click **Record Sale**.",
      ],
      guide: [
        {
          target: "orders-desk-sale",
          title: "Desk Sale",
          body: "Click **Desk Sale**.",
          action: "click",
        },
        {
          target: "desk-buyer",
          title: "Buyer",
          body: "A member or coach (search by name or email), or a walk-in (type the name).",
        },
        {
          target: "desk-items",
          title: "Items",
          body: "Choose the product, then its option. Each option shows how many are left; a sold-out option cannot be chosen.",
        },
        {
          target: "desk-add-item",
          title: "More items",
          body: "**Add Item** adds another product to the same sale.",
          missing: "No product is on sale. Switch one on in Merch Products first.",
        },
        {
          target: "desk-method",
          title: "Paid with",
          body: "**Cash**, **QRIS** or **Bank transfer**.",
        },
        {
          target: "desk-total",
          title: "Total",
          body: "The amount to take, with any sale already applied.",
        },
        {
          target: "desk-submit",
          title: "Record Sale",
          body: "Click **Record Sale**. The order appears in the list as **Picked up**.",
          commits: true,
        },
      ],
      followUps: ["stock", "find-order"],
    },
    {
      id: "cancel-order",
      question: "Cancel an order",
      answer: [
        "You can cancel any order that is not finished. Give the reason: pick one from the list (for example *Out of stock*), or **Other** and type it, and add a note if you like. The member sees the reason and the note. The items go back on sale.",
        "Money already paid is given back outside the app (for example by transfer). A picked-up order cannot be cancelled.",
        "Members can also cancel themselves: a transfer order until you verify it, a pay-at-desk order until they collect it. They give no reason.",
      ],
      steps: [
        "Open the order.",
        "Click **Cancel Order**.",
        "Pick a reason (or **Other**, then type it — at least 5 characters). Add a note if you like.",
        "Click **Cancel Order** again to confirm.",
      ],
      guide: [
        {
          target: "orders-row",
          title: "Open the order",
          body: "Click the order to cancel.",
          action: "click",
          missing: "There are no orders in the list.",
        },
        {
          target: "orders-cancel",
          title: "Cancel Order",
          body: "Click **Cancel Order**.",
          action: "click",
          missing: "This order is already finished, so it cannot be cancelled.",
        },
        {
          target: "orders-cancel-reason",
          title: "Pick a reason",
          body: "Pick the reason the member will read, for example *Out of stock*. **Other** lets you type one (at least 5 characters).",
        },
        {
          target: "orders-cancel-note",
          title: "Add a note (optional)",
          body: "For example when the item is back. The member reads it after the reason.",
        },
        {
          target: "orders-cancel-confirm",
          title: "Confirm",
          body: "Click **Cancel Order**. It stays grey until a reason is picked. Changed your mind? Click **Back**.",
          commits: true,
        },
      ],
      followUps: ["member-sees", "stock", "order-reasons"],
    },
    {
      id: "order-reasons",
      question: "Change the list of cancel and denial reasons",
      answer: [
        "Admins can change the reasons the **Cancel Order** and **Deny** steps offer: add one, rename one, move it up or down, or hide one you no longer use. There are two lists — one for cancelling an order, one for denying a payment proof (shared with invoice proofs on the Payments page).",
        "A reason is never deleted, only hidden. An order cancelled or denied with it keeps its reason as it was, even after a rename.",
        "Moderators use the lists but cannot change them. Every save is recorded in the Activity Log under **Staff**.",
      ],
      steps: [
        "Open an order and click **Cancel Order** (or **Deny** on a waiting proof).",
        "Click **Edit reasons** above the reasons.",
        "Change the list, then click **Save**. Click **Back** to leave the order as it was.",
      ],
      guide: [
        {
          target: "orders-row",
          title: "Open an order",
          body: "Click an order that is not finished.",
          action: "click",
          missing: "There are no orders in the list.",
        },
        {
          target: "orders-cancel",
          title: "Cancel Order",
          body: "Click **Cancel Order**. Nothing is cancelled until you confirm.",
          action: "click",
          missing: "This order is already finished, so it cannot be cancelled.",
        },
        {
          target: "orders-cancel-edit-reasons",
          title: "Edit reasons",
          body: "Click **Edit reasons** to add, rename, move or hide reasons. Only admins see it.",
          missing: "Only admins can change the reasons.",
        },
      ],
      followUps: ["cancel-order", "deny-payment"],
    },
    {
      id: "extend-order",
      question: "Give a member more time",
      answer: [
        "An order that waits for the member has a deadline: the last day to pay (transfer) or to collect (pay at the desk). After that day it expires by itself.",
        "**Extend** adds 1 to 30 days, counted from the current deadline (or from today, if that has passed). The member is not notified, so tell them yourself.",
      ],
      steps: [
        "Open the order.",
        "Click **Extend**.",
        "Type the number of extra days.",
        "Click **Extend Deadline**.",
      ],
      guide: [
        {
          target: "orders-row",
          title: "Open the order",
          body: "Click an order that shows a deadline under its status.",
          action: "click",
          missing: "There are no orders in the list.",
        },
        {
          target: "orders-extend",
          title: "Extend",
          body: "Click **Extend**.",
          action: "click",
          missing: "This order has no deadline: a proof is being checked, it is paid, or it is finished.",
        },
        {
          target: "orders-extend-days",
          title: "Extra days",
          body: "Type how many days to add (1 to 30).",
        },
        {
          target: "orders-extend-confirm",
          title: "Save",
          body: "Click **Extend Deadline**.",
          commits: true,
        },
      ],
      followUps: ["expiry", "shop-settings"],
    },
    {
      id: "expiry",
      question: "What happens when an order expires?",
      answer: [
        "Every night just after midnight, an order past its deadline is closed as **Expired**. Its items go back on sale, and the member is notified.",
        "- A transfer order expires when no proof was sent in time",
        "- A pay-at-desk order expires when it was not collected in time",
        "An order whose proof is being checked, or that is already paid, never expires. The number of days is in **Shop Settings**; **Extend** gives one order more time.",
      ],
      followUps: ["extend-order", "shop-settings"],
    },
    {
      id: "shop-settings",
      question: "Change the shop's order rules",
      answer: [
        "**Shop Settings** holds four numbers:",
        "- **Days to pay by bank transfer** (1 to 30, standard 3)",
        "- **Days to collect a pay-at-desk order** (1 to 60, standard 7)",
        "- **How many unpaid orders one member can have at a time.** (1 to 10, standard 2). A member who reaches it must pay for or cancel an order before placing another",
        "- **Low stock at** (0 to 100, standard 3): an option with this many or fewer left is flagged in **Merch Products → Inventory**, and staff get a *Low Stock* alert when an order takes it there",
        "A change to the first three applies to orders placed from then on; open orders keep their deadline. The low-stock line applies straight away.",
      ],
      steps: [
        "Click **Shop Settings**.",
        "Change the numbers.",
        "Click **Save Settings**.",
      ],
      guide: [
        {
          target: "orders-settings",
          title: "Shop Settings",
          body: "Click **Shop Settings**.",
          action: "click",
        },
        {
          target: "settings-transfer-days",
          title: "Days to pay",
          body: "How long a bank transfer order waits for its proof.",
        },
        {
          target: "settings-desk-days",
          title: "Days to collect",
          body: "How long a pay-at-desk order waits to be collected.",
        },
        {
          target: "settings-unpaid-limit",
          title: "Unpaid orders",
          body: "How many unpaid orders one member may have open at the same time.",
        },
        {
          target: "settings-low-stock",
          title: "Low stock at",
          body: "At or below this number an option is flagged as low stock, and staff are alerted when an order takes it there.",
        },
        {
          target: "settings-save",
          title: "Save",
          body: "Click **Save Settings**.",
          commits: true,
        },
      ],
      followUps: ["expiry", "not-permitted"],
    },
    {
      id: "member-sees",
      question: "What does the member see? Are they notified?",
      answer: [
        "The member gets a notification when an order is placed (with how to pay), when you verify or deny the proof (with your reason), when a pay-at-desk order is marked ready, when you cancel it (with your reason), and when it expires.",
        "There is no notification for **Picked Up**, **Extend**, a desk sale, or when the member cancels an order themselves.",
        "Staff get a notification for each new order, each transfer proof sent, and when an item's stock runs low.",
      ],
      followUps: ["statuses", "verify-payment"],
    },
    {
      id: "stock",
      question: "How do orders change the stock?",
      answer: [
        "The stock in **Merch Products** is what can still be sold. A new order puts its items aside straight away, so they cannot be sold twice.",
        "- **Cancelled** or **Expired**: the items go back on sale",
        "- **Picked up**: the items stay sold",
        "- **Desk Sale**: the stock goes down when you record it",
      ],
      followUps: ["desk-sale", "shop-settings"],
    },
    {
      id: "find-order",
      question: "Find an order",
      answer: [
        "Search by order number, the buyer's name, email or phone, or a product name. You can also show only one status with the filter or by clicking a number at the top.",
      ],
      steps: [
        "Type in the search box.",
        "Optionally pick a status in the filter, or click a number at the top.",
        "Set the filter back to **All Statuses** (or click **ALL ORDERS**) to see every order again.",
      ],
      guide: [
        {
          target: "orders-search",
          title: "Search",
          body: "Type part of the order number, name, email, phone or product.",
        },
        {
          target: "orders-status-filter",
          title: "Status",
          body: "Pick a status, **Open orders**, or **All Statuses** for everything.",
        },
      ],
      followUps: ["empty-page", "statuses"],
    },
    {
      id: "not-permitted",
      question: "Why do I get \"Not permitted\"?",
      answer: [
        "Checking payments, handing orders over, desk sales and Shop Settings need full admin access, or a sub-admin grant that includes **Merch Orders**. Ask a full admin to add the page to your access.",
        "If you have access and still see an error, the internet connection may have dropped. Try again.",
      ],
      followUps: ["shop-settings"],
    },
    {
      id: "empty-page",
      question: "The page says \"No orders\"",
      answer: [
        "- *No orders yet*: nobody has ordered from the new shop yet",
        "- *No orders match these filters*: empty the search box and set the status back to **All Statuses**. A filter that is on has a green border",
      ],
      guide: [
        {
          target: "orders-search",
          title: "Empty the search",
          body: "Delete any text in the search box.",
        },
        {
          target: "orders-status-filter",
          title: "Reset the status",
          body: "Set the filter back to **All Statuses**.",
        },
        {
          target: "orders-stats",
          title: "Check the total",
          body: "If **ALL ORDERS** is 0, there are no orders at all yet.",
        },
      ],
      followUps: ["find-order", "statuses"],
    },
  ],
};

export default MERCH_ORDERS_HELP;
