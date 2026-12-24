import { PAGE_TOUR_ID, type GuideStep, type PageHelp } from "../adminHelpTypes";

/** Opens the Edit Product dialog of the first product in the list. */
const OPEN_A_PRODUCT: GuideStep[] = [
  {
    target: "products-edit",
    title: "Edit the product",
    body: "Click the pencil next to the product you want to change. Use **Search products...** first if the list is long.",
    action: "click",
    missing: "There are no products in the list yet. Click **+ Add Product** to create the first one.",
  },
];

const MERCH_PRODUCTS_HELP: PageHelp = {
  path: "/admin/merch/products",
  slug: "merch-products",
  title: "Merch Products",
  section: "WEBSITE",
  order: 6,
  summary: "Add and edit the products and bundles in the shop: options (size × colour) with their price and stock, photos, sales, and the size guide. The Inventory tab shows what is running low, what open orders set aside, and who asked to be told when an option is back.",
  intro:
    "Hi! This is the **Merch Products** page. Here you add products and bundles to the shop, set the price and stock of each size and colour, hide or show them, and keep the size guide up to date. What would you like to do?",
  menu: [PAGE_TOUR_ID, "add-product", "edit-product", "sizes-stock", "inventory", "restock", "low-stock-line", "bundle", "sale-price", "photos", "hide-product", "size-guide", "empty-page"],
  sourceFiles: [
    "src/pages/admin/MerchProducts.tsx",
    "src/components/admin/merch/ProductEditorDialog.tsx",
    "src/components/admin/merch/InventoryPanel.tsx",
    "src/components/admin/merch/ShopSettingsDialog.tsx",
  ],
  topics: [
    {
      id: PAGE_TOUR_ID,
      question: "What is this page? (quick tour)",
      answer: [
        "**Merch Products** is the list of everything sold in the academy shop. What you set here is what members see on the public **/merch** page and in the shop inside their member app.",
        "The tour points out each part of the page and what it is for.",
      ],
      guide: [
        {
          target: "products-add",
          title: "Add Product",
          body: "Creates a new product (its sizes and colours, each with a price and stock) or a bundle of several products, with photos and an optional sale.",
        },
        {
          target: "products-size-guide",
          title: "Size guide",
          body: "The ruler opens **MANAGE SIZE GUIDE**, the measurement tables members see when they tap **Size Guide** in the shop.",
        },
        {
          target: "products-tabs",
          title: "Products and Inventory",
          body: "**Products** is the list you edit. **Inventory** lists every size and colour on its own line, with what is left, what is running low, and how many members asked to be told when it is back.",
        },
        {
          target: "products-stats",
          title: "The numbers",
          body: "**TOTAL PRODUCTS**, how many are **ACTIVE** (visible in the shop), the **AVG PRICE** (the cheapest option of each product), and the **TOTAL STOCK** of every option together.",
        },
        {
          target: "products-search",
          title: "Search",
          body: "Type part of a product's name to find it.",
        },
        {
          target: "products-category-filter",
          title: "Category",
          body: "Show only **Gi**, **Rashguard**, **Shorts**, **Accessories** or **Bundles**. A product from before the new categories keeps its old one (like **Apparel**) until you change it. When a category is picked, the box has a green border.",
        },
        {
          target: "products-table",
          title: "The product list",
          body: "One row per product: photo, category, number of photos, price (**from** the cheapest option, with the sale under it), the stock of each option, the **Active** switch, and the edit and delete buttons. A stock chip turns amber at the low-stock line and red when the option is sold out.",
        },
        {
          target: "products-active-toggle",
          title: "Active switch",
          body: "On = the product is in the shop. Off = it is hidden from members. The change is saved as soon as you click it.",
          missing: "There are no products in the list yet.",
        },
      ],
      followUps: ["add-product", "edit-product", "inventory"],
    },
    {
      id: "inventory",
      question: "What is running low, and who is waiting for it?",
      answer: [
        "Open the **Inventory** tab. Each size and colour that is on sale has its own line, the most urgent first: sold out, then low, then the rest.",
        "- **Available**: what can still be sold. Amber = at or below the low-stock line, red = sold out",
        "- **Set aside**: units in open orders (waiting for payment, verification or pickup). They are already taken off **Available**",
        "- **On shelf**: Available + Set aside, what you should find when you count the shelf",
        "- **Notify me**: members who asked to be told when this option is back. When you restock it, each of them gets one notification",
        "A hidden product is listed with **Hidden**: its stock still counts. Bundles have no lines of their own; their items do.",
        "A sub-admin without the **Merch Orders** page does not see **Set aside** and **On shelf**.",
      ],
      steps: [
        "Click the **Inventory** tab.",
        "Click **LOW STOCK**, **SOLD OUT** or **NOTIFY ME REQUESTS**, or use the filter, to see only those lines.",
      ],
      guide: [
        {
          target: "products-tab-inventory",
          title: "Inventory",
          body: "Click **Inventory**.",
          action: "click",
        },
        {
          target: "inventory-stats",
          title: "The numbers",
          body: "Options on sale, how many are low, how many are sold out, and how many Notify me requests are waiting. Click a number to show only those lines; click it again to show all.",
        },
        {
          target: "inventory-filter",
          title: "Filter",
          body: "The same choice as a list: **All options**, **Low or sold out**, **Sold out**, **Has Notify me requests**.",
        },
        {
          target: "inventory-search",
          title: "Search",
          body: "Type a product name, a size or a colour.",
        },
        {
          target: "inventory-table",
          title: "The lines",
          body: "**Available**, **Set aside**, **On shelf** and **Notify me** for each option, the most urgent first.",
        },
      ],
      followUps: ["restock", "low-stock-line"],
    },
    {
      id: "restock",
      question: "Restock an option",
      answer: [
        "In **Inventory**, click the pencil on the line. The product opens in its edit window: type the new number in **In stock** for that option and click **Save**.",
        "If members asked to be told (the **Notify me** column), each of them gets one *back in stock* notification when the option goes from 0 to above 0. Their request then clears.",
        "Type the number you can **sell**, not the number on the shelf: the units in **Set aside** already belong to an open order.",
      ],
      guide: [
        {
          target: "products-tab-inventory",
          title: "Inventory",
          body: "Click **Inventory**.",
          action: "click",
        },
        {
          target: "inventory-restock",
          title: "Open the product",
          body: "Click the pencil on the line you want to restock.",
          action: "click",
          missing: "There are no options on sale yet. Add a product first.",
        },
      ],
      followUps: ["sizes-stock", "inventory"],
    },
    {
      id: "low-stock-line",
      question: "Change when an option counts as low stock",
      answer: [
        "One line for the whole shop, standard **3**: an option with that many or fewer left turns amber, and staff get a *Low Stock* alert when an order takes it there (once each time it falls past the line).",
        "Set it to **0** to flag only sold-out options. It is saved in **Shop Settings**, which also holds the order rules of the Merch Orders page.",
      ],
      guide: [
        {
          target: "products-tab-inventory",
          title: "Inventory",
          body: "Click **Inventory**.",
          action: "click",
        },
        {
          target: "inventory-change-line",
          title: "Change",
          body: "The sentence above the list says where the line is now. Click **Change**.",
          action: "click",
        },
        {
          target: "settings-low-stock",
          title: "Low stock at",
          body: "Type the new number (0 to 100).",
        },
        {
          target: "settings-save",
          title: "Save",
          body: "Click **Save Settings**.",
          commits: true,
        },
      ],
      followUps: ["inventory"],
    },
    {
      id: "add-product",
      question: "Add a new product",
      answer: [
        "A product needs a **Name**, a **Category** and a price. Each size and colour you sell is one **option** with its own stock (and, if you want, its own price).",
        "To sell several products together for one price, see *Sell several items together as a bundle*.",
      ],
      steps: [
        "Click **+ Add Product** at the top right.",
        "Type the **Name** and an optional **Description**, and choose the **Category**: **Gi**, **Rashguard**, **Shorts** or **Accessories**.",
        "Click the **Sizes** you sell. For a gi, tick **This product uses Gi sizing (A0–A5)** first. A size that is not in the list goes in **Other size**. No size = one size only.",
        "Add the **Colours** if it comes in more than one (type one and press Enter). No colour = one colour only.",
        "Type the **Price (IDR)** (or turn **Same price for all** off and type one per option) and the number **In stock** of each option.",
        "Add up to 5 photos. Each photo is cropped to a square before it is added.",
        "Leave **Active** on to show it in the shop right away, or turn it off to prepare it first. The first time a product is shown, every member gets a notification.",
        "Click **Save**. The message *Product created* appears.",
      ],
      guide: [
        {
          target: "products-add",
          title: "Add Product",
          body: "Click **+ Add Product**.",
          action: "click",
        },
        {
          target: "products-form-name",
          title: "Name",
          body: "Type the product name. This field is required.",
        },
        {
          target: "products-form-category",
          title: "Category",
          body: "Choose **Gi**, **Rashguard**, **Shorts** or **Accessories** — the tab the product shows under in the member shop.",
        },
        {
          target: "products-form-sizes",
          title: "Sizes, colours, price and stock",
          body: "Click each size you sell (it turns green) and add any colours below. Every size × colour becomes one row in the table, where you type its stock. The price goes in **Price (IDR)**, or per row with **Same price for all** off.",
          missing: "This is a bundle, which has no sizes of its own. Its items keep theirs.",
        },
        {
          target: "products-form-upload",
          title: "Photos",
          body: "Click here to choose photos (up to 5). Each one opens in the **CROP PHOTO** window with a square frame: drag it over the product and click **Crop & save**.",
        },
        {
          target: "products-form-active",
          title: "Active",
          body: "On = visible to customers as soon as you save, and every member is told about the new product. Turn it off if the product is not ready yet.",
        },
        {
          target: "products-form-save",
          title: "Save",
          body: "Click **Save**. The product appears in the list.",
          action: "click",
          commits: true,
        },
      ],
      followUps: ["required-fields", "sizes-stock", "bundle", "photos", "sale-price"],
    },
    {
      id: "edit-product",
      question: "Change a product (price, name, stock…)",
      answer: ["Every field of a product can be changed later. The shop shows the change right after you save."],
      steps: [
        "Find the product in the list (use **Search products...** if needed).",
        "Click the pencil (**Edit product**) on its row.",
        "Change what you need in the **EDIT PRODUCT** window.",
        "Click **Save**. The message *Product updated* appears.",
      ],
      guide: [
        ...OPEN_A_PRODUCT,
        {
          target: "products-form-category",
          title: "Change the details",
          body: "Change the name, category or any other field. Scroll down for the options with their price and stock, the sale, photos and the **Active** switch.",
        },
        {
          target: "products-form-save",
          title: "Save",
          body: "Click **Save** to keep the changes, or **Cancel** to close without saving.",
          action: "click",
          commits: true,
        },
      ],
      followUps: ["sizes-stock", "photos", "sale-price"],
    },
    {
      id: "photos",
      question: "Add, reorder or remove product photos",
      answer: [
        "A product can have up to 5 photos. Every photo is cropped to a square, so all products look the same in the shop.",
        "If you pick several photos at once, the **CROP PHOTO** window opens for them one by one. **Cancel** drops only that photo and the next one opens; **Change photo** swaps it for another file.",
        "The first photo is the **Main** one, shown in the list and on the shop card. Drag the small pictures to change the order.",
        "New photos are only uploaded when you click **Save**.",
      ],
      steps: [
        "Open the product with the pencil, or click **+ Add Product**.",
        "Click the dashed box **Click to upload — cropped to 1:1**.",
        "Choose one or more photos. For each one, drag the square frame (or its corners and sides) over the product and click **Crop & save**.",
        "Drag the small pictures to reorder them. The first one says **Main**.",
        "To remove a photo, point at it with the mouse and click the red ✕ in its corner.",
        "Click **Save**.",
      ],
      guide: [
        ...OPEN_A_PRODUCT,
        {
          target: "products-form-photos",
          title: "Photos",
          body: "This part holds the product's photos. Scroll down in the window if you do not see it.",
        },
        {
          target: "products-form-upload",
          title: "Upload",
          body: "Click to choose photos. The box shows how many more you can add. It stops working once there are 5.",
        },
        {
          target: "products-form-thumbnails",
          title: "Order and remove",
          body: "Drag a picture to move it. The first one is the **Main** photo. Point at a picture and click the red ✕ to remove it.",
          missing: "This product has no photos yet. Upload one first.",
        },
        {
          target: "products-form-save",
          title: "Save",
          body: "Click **Save** to upload the new photos and keep the new order.",
          action: "click",
          commits: true,
        },
      ],
      followUps: ["upload-disabled", "edit-product"],
    },
    {
      id: "upload-disabled",
      question: "Why can't I add more photos?",
      answer: [
        "A product can hold at most 5 photos. When it has 5, the upload box shows *max 0 more* and does nothing.",
        "Remove a photo first (point at it and click the red ✕), then upload the new one.",
        "Only image files are accepted. Other files are ignored.",
      ],
      followUps: ["photos"],
    },
    {
      id: "sizes-stock",
      question: "Set the sizes, colours, prices and stock of a product",
      answer: [
        "Each size × colour a product comes in is one **option**, with its own stock and its own price. Pick the sizes and colours and the table fills itself: 3 sizes and 2 colours give 6 rows.",
        "- An option you do not sell (say Black in XS): click the ✕ on its row. It moves to **Not offered:** under the table, where one click brings it back.",
        "- **Same price for all** on = one **Price (IDR)** for every option. Off = a price column in the table.",
        "- **In stock** is what can still be sold. Units held by an open order are already taken off, so the number can be lower than what is on the shelf.",
        "- Stock is saved as a change: if you see 5 and type 8, saving adds 3 — even if a member ordered one while the window was open.",
        "- A product needs at least one option. With no size and no colour it has one row, **One option**.",
        "An option you take out is hidden from the shop, not erased: past orders still show it, and adding the same size and colour again brings it back.",
      ],
      steps: [
        "Click the pencil on the product.",
        "Under **Sizes**, click a size to add or remove it. Under **Colours**, type a colour and press Enter; click the ✕ on a colour to remove it.",
        "Set the price: one **Price (IDR)** with **Same price for all** on, or one per row with it off.",
        "Type the number **In stock** on each row. Click the ✕ on a row you do not sell.",
        "Click **Save**.",
      ],
      guide: [
        ...OPEN_A_PRODUCT,
        {
          target: "products-form-sizes",
          title: "Sizes",
          body: "Click a size to add or remove it. A size that is not in the list goes in **Other size**.",
          missing: "This is a bundle. Its items keep their own sizes.",
        },
        {
          target: "products-form-colours",
          title: "Colours",
          body: "Type a colour and press Enter (or click +). Each colour adds a row per size.",
          missing: "This is a bundle. Its items keep their own colours.",
        },
        {
          target: "products-form-same-price",
          title: "Same price for all",
          body: "On = one price for every option. Turn it off to give a size or colour its own price.",
          missing: "This is a bundle, which has one bundle price instead.",
        },
        {
          target: "products-form-variants",
          title: "The options",
          body: "One row per size × colour. Type the number in stock (and the price, if each has its own). The ✕ takes out an option you do not sell.",
          missing: "This is a bundle, which has no options of its own.",
        },
        {
          target: "products-form-save",
          title: "Save",
          body: "Click **Save**. The stock chips in the list and the shop show the new numbers.",
          action: "click",
          commits: true,
        },
      ],
      followUps: ["gi-sizing", "stock-numbers", "edit-product"],
    },
    {
      id: "gi-sizing",
      question: "What is \"Gi sizing (A0–A5)\"?",
      answer: [
        "A BJJ gi uses its own sizes, A0 to A5, instead of XS to XXL.",
        "Tick **This product uses Gi sizing (A0–A5)** and the size buttons change to A0–A5.",
        "Careful: ticking or unticking it takes out the sizes you already picked (one row per colour stays, with its stock). Pick the new sizes and check the stock afterwards.",
        "The box is not shown for a bundle. Kids' gi sizes (M0, M1…) go in **Other size**.",
      ],
      guide: [
        ...OPEN_A_PRODUCT,
        {
          target: "products-form-gi",
          title: "Gi sizing",
          body: "Tick this for a gi. The sizes below switch to A0–A5, and the sizes you already picked are taken out.",
          missing: "This is a bundle, which has no sizes, so the Gi box is not shown.",
        },
        {
          target: "products-form-sizes",
          title: "Sizes",
          body: "Now pick the gi sizes you sell, then type the stock of each row in the table.",
          missing: "This is a bundle, which has no sizes.",
        },
      ],
      followUps: ["sizes-stock"],
    },
    {
      id: "sale-price",
      question: "Put a product on sale",
      answer: [
        "A sale is a **percentage off** the whole product — every size and colour — or off a bundle's price. Members see the old price crossed out and pay the sale price.",
        "Type a whole number from 1 to 99 in **Percent off**. The line under it shows what members pay.",
        "**Sale ends** is optional. With an end date the normal price comes back by itself at that moment. Without one, the sale runs until you empty **Percent off** again.",
        "Saving a sale on a product that is in the shop sends every member a *sale started* notification (at most once a day per product).",
        "A member who already ordered keeps the price of the moment they ordered, even if the sale ends before they pay.",
      ],
      steps: [
        "Click the pencil on the product.",
        "In **Sale**, type the **Percent off**.",
        "Optionally pick the date and time in **Sale ends**. This box stays grey until you type a percentage.",
        "Click **Save**.",
        "To end the sale early, empty **Percent off** and save.",
      ],
      guide: [
        ...OPEN_A_PRODUCT,
        {
          target: "products-form-sale",
          title: "Sale",
          body: "Type the percentage off, then pick when it ends (optional). Leave it empty for no sale.",
        },
        {
          target: "products-form-save",
          title: "Save",
          body: "Click **Save**. The sale shows in the shop right away.",
          action: "click",
          commits: true,
        },
      ],
      followUps: ["bundle", "edit-product"],
    },
    {
      id: "bundle",
      question: "Sell several items together as a bundle",
      answer: [
        "A bundle is made of real products from the list, sold together for one **Bundle price**. Its stock is the stock of its items: when one item has no option left, the bundle shows as sold out.",
        "For each item you choose the product, how many (**Qty**) and the **Option**:",
        "- **Member picks**: the member chooses the size or colour when ordering (a gi in their size)",
        "- one fixed option: always that one (the belt is always White)",
        "Under the items the window shows what they cost bought one by one, and how much a member saves at most. Members see that as *Save up to Rp X*.",
        "**Sold as a bundle** can only be set when you add it. A product cannot become a bundle later, or a bundle a product.",
        "Only a full admin can take an item out of a saved bundle. A sub-admin can add items and change them.",
      ],
      steps: [
        "Click **+ Add Product** and switch on **Sold as a bundle**.",
        "Type the **Name** and the **Bundle price (IDR)**.",
        "Click **Add item** for each product in it. Choose the **Product**, the **Qty** and the **Option** (**Member picks** or a fixed one).",
        "Check the line under the items: it shows how much a member saves.",
        "Click **Save**.",
      ],
      guide: [
        {
          target: "products-add",
          title: "Add Product",
          body: "Click **+ Add Product**.",
          action: "click",
        },
        {
          target: "products-form-bundle-switch",
          title: "Sold as a bundle",
          body: "Switch this on. It can only be set now, when the bundle is added.",
          action: "click",
        },
        {
          target: "products-form-bundle-price",
          title: "Bundle price",
          body: "Type the price of the whole bundle.",
          missing: "Switch on **Sold as a bundle** first.",
        },
        {
          target: "products-form-bundle-add",
          title: "Add the items",
          body: "Click **Add item** for each product, then choose the product, the quantity and whether the member picks the option.",
          missing: "Switch on **Sold as a bundle** first.",
        },
        {
          target: "products-form-save",
          title: "Save",
          body: "Click **Save**.",
          action: "click",
          commits: true,
        },
      ],
      followUps: ["sale-price", "hide-product"],
    },
    {
      id: "hide-product",
      question: "Hide a product from the shop (or show it again)",
      answer: [
        "The **Active** switch on each row shows or hides a product. It saves as soon as you click it, no Save button needed.",
        "A hidden product disappears from the public shop and the member shop, and nobody can order it. Orders already placed stay as they are.",
        "Hiding is the safe way to take a product away for a while: its photos, prices and stock are kept.",
        "A bundle that holds a hidden product cannot be ordered until the product is shown again.",
      ],
      steps: [
        "Find the product in the list.",
        "Click its **Active** switch. Off (grey) = hidden, on (green) = in the shop.",
      ],
      guide: [
        {
          target: "products-active-toggle",
          title: "Active switch",
          body: "Click the switch. It saves right away.",
          action: "click",
          commits: true,
          missing: "There are no products in the list yet.",
        },
      ],
      followUps: ["delete-product", "stock-numbers"],
    },
    {
      id: "delete-product",
      question: "Delete a product",
      answer: [
        "Deleting removes the product for good. It cannot be undone.",
        "A product that has ever been ordered, or that is part of a bundle, cannot be deleted: you get *This product has orders or is part of a bundle, so it cannot be deleted.* Turn its **Active** switch off instead.",
        "Only a full admin can delete. If a sub-admin clicks delete, the page says *Not deleted — Only a full admin can delete this.* and nothing is removed.",
      ],
      steps: [
        "Click the red bin (**Delete product**) on the product's row.",
        "Read the warning in **DELETE PRODUCT**.",
        "Click **Delete**, or **Cancel** to keep it.",
      ],
      guide: [
        {
          target: "products-delete",
          title: "Delete",
          body: "Click the red bin next to the product.",
          action: "click",
          missing: "There are no products in the list yet.",
        },
        {
          target: "products-delete-confirm",
          title: "Confirm",
          body: "Click **Delete** to remove it for good. Changed your mind? Click **Cancel**.",
          action: "click",
          commits: true,
        },
      ],
      followUps: ["hide-product"],
    },
    {
      id: "size-guide",
      question: "Update the size guide",
      answer: [
        "The size guide is the measurement table members open with **Size Guide** in the shop. It has three tabs: **Tees & Rashguards**, **BJJ Gi** and **Shorts & Spats**. All values are in cm.",
        "**Save Changes** saves only the tab you are on. Save each tab before you move to the next one.",
      ],
      steps: [
        "Click the ruler icon next to **+ Add Product**.",
        "Pick the tab you want to change.",
        "Type in the boxes to change a measurement, or click **Add Size** for a new row.",
        "Click **Save Changes**. The message *Size guide saved* appears.",
      ],
      guide: [
        {
          target: "products-size-guide",
          title: "Open the size guide",
          body: "Click the ruler icon.",
          action: "click",
        },
        {
          target: "products-guide-tabs",
          title: "Pick a tab",
          body: "Each tab is one kind of clothing with its own measurements.",
        },
        {
          target: "products-guide-table",
          title: "The measurements",
          body: "One row per size. Type in any box to change it. The first column is the size name, like S or A2.",
        },
        {
          target: "products-guide-add",
          title: "Add a size",
          body: "Click **Add Size** to add an empty row at the bottom, then fill it in.",
        },
        {
          target: "products-guide-save",
          title: "Save",
          body: "Click **Save Changes** to save this tab.",
          action: "click",
          commits: true,
        },
      ],
      followUps: ["size-guide-delete"],
    },
    {
      id: "size-guide-delete",
      question: "Remove a size from the size guide",
      answer: [
        "The red bin at the end of a size row removes it. After you confirm, a saved row is deleted straight away, without clicking **Save Changes**.",
        "Only a full admin can delete a saved row. For a sub-admin the row disappears from the window but comes back the next time it opens.",
      ],
      steps: [
        "Click the ruler icon and pick the tab.",
        "Click the red bin at the end of the row.",
        "Click **Delete** in **DELETE SIZE ROW**.",
      ],
      guide: [
        {
          target: "products-size-guide",
          title: "Open the size guide",
          body: "Click the ruler icon.",
          action: "click",
        },
        {
          target: "products-guide-delete-row",
          title: "Remove the row",
          body: "Click the red bin at the end of the size you want to remove.",
          action: "click",
          missing: "This tab has no sizes yet, so there is nothing to remove.",
        },
        {
          target: "products-guide-delete-confirm",
          title: "Confirm",
          body: "Click **Delete**. This cannot be undone.",
          action: "click",
          commits: true,
        },
      ],
      followUps: ["size-guide"],
    },
    {
      id: "required-fields",
      question: "Why do I get \"Cannot save yet\"?",
      answer: [
        "The window names what is missing:",
        "- *Give the product a name.* or *Choose a category.*: fill in **Name** or pick a **Category**",
        "- *Every option needs a price above 0.*: type the **Price (IDR)**, or a price on every row",
        "- *Stock must be a whole number from 0 to 9999.*: fix the **In stock** number",
        "- *A sale must be a whole percentage from 1 to 99.*: fix **Percent off**, or empty it",
        "- *Set a bundle price above 0.*, *A bundle needs at least one item.*, *Choose a product for every item in the bundle.*: finish the bundle's items",
        "*An option you took out is the fixed choice in a bundle.* means a bundle always sells that option. Change the bundle's **Option** first, then take it out here.",
        "*Couldn't upload a photo* means a photo could not be uploaded, so the product was not saved. Check the internet connection and try again.",
      ],
      followUps: ["add-product", "sizes-stock", "bundle"],
    },
    {
      id: "stock-numbers",
      question: "Does an order lower the stock?",
      answer: [
        "Yes. An order placed in the member shop puts its items aside straight away, so the number here is what can still be sold. A cancelled or expired order gives its items back.",
        "A **Desk Sale** recorded on the Merch Orders page lowers the stock by itself, so do not lower it again for one.",
        "Counting the shelf? Open the **Inventory** tab: *On shelf* = what can still be sold + what open orders have set aside.",
        "An order under *Orders from the old shop* (Merch Orders) does not change the stock. Lower it by hand after you hand one over.",
        "When an option reaches 0, the shop shows it as sold out and its chip in the list turns red.",
      ],
      followUps: ["sizes-stock"],
    },
    {
      id: "product-order",
      question: "Can I change the order of the products?",
      answer: [
        "Not from this page. Products are listed, and shown in the shop, in the order they were added. A new product goes to the end.",
        "You can change the order of a product's **photos** by dragging them in the edit window.",
      ],
      followUps: ["photos"],
    },
    {
      id: "empty-page",
      question: "The product list is empty",
      answer: [
        "- *No products yet*: the shop has no products. Click **+ Add Product** to create the first one.",
        "- *No products match your search*: the search box or the category filter hides them. Empty the search and set the category back to **All Categories**.",
        "- *Loading...*: wait a moment.",
        "A hidden product (switch off) is still listed here. It is only hidden from the shop.",
      ],
      guide: [
        {
          target: "products-search",
          title: "Empty the search",
          body: "Delete any text in the search box.",
        },
        {
          target: "products-category-filter",
          title: "Reset the category",
          body: "A green border means a category is picked. Set it back to **All Categories**.",
        },
        {
          target: "products-add",
          title: "Add a product",
          body: "Still empty? Then the shop has no products yet. Click **+ Add Product**.",
        },
      ],
      followUps: ["add-product", "find-product"],
    },
    {
      id: "find-product",
      question: "Find a product quickly",
      answer: ["Type part of the name in **Search products...**, or pick a category. The line above the list shows *Showing X of Y products*."],
      guide: [
        {
          target: "products-search",
          title: "Search",
          body: "Type part of the product name.",
        },
        {
          target: "products-category-filter",
          title: "Category",
          body: "Or show only one category.",
        },
      ],
      followUps: ["edit-product"],
    },
  ],
};

export default MERCH_PRODUCTS_HELP;
