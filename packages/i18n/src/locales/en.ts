import type { ErrorCode } from '@omnivo/contracts';

// ইংরেজি = উৎস ভাষা। Messages টাইপ এখান থেকে আসে, তাই নতুন key প্রথমে এখানে যোগ হবে
export const en = {
  common: {
    signOut: 'Sign out',
    language: 'Language',
    optional: '(optional)',
    // The category pickers (SearchSelect): the box inside the list, and what it says with no match
    searchCategories: 'Search categories',
    noCategoryMatches: 'No category matches',
    retry: 'Retry',
    save: 'Save changes',
    saving: 'Saving…',
    cancel: 'Cancel',
    close: 'Close',
    reload: 'Reload',
    loadingMore: 'Loading more…',
  },
  shell: {
    // The rail of the eight modules (CLAUDE.md → Module rail); the module menu beside it is
    // labelled by the open module's own name, so it needs no key of its own
    modules: 'Modules',
    // A rail item with work waiting says so: the dot alone is not a count
    moduleWaiting_one: '{{name}}, {{formatted}} waiting',
    moduleWaiting_other: '{{name}}, {{formatted}} waiting',
    // Said by the live region when the menu changes, for someone who cannot see the rail
    moduleMenu: '{{name}} menu',
    workspaces: 'Workspaces',
    switchWorkspace: 'Switch workspace',
    switchFailed: "Couldn't switch workspace. Try again.",
    switched: 'Switched to {{name}}',
    account: 'Account',
    theme: 'Theme',
    themes: {
      system: 'Match device',
      light: 'Light',
      dark: 'Dark',
    },
    preferenceNotSaved: "Couldn't save this to your account. It applies on this device for now.",
    notifications: 'Notifications',
    notificationsUnread_one: 'Notifications, {{count}} unread',
    notificationsUnread_other: 'Notifications, {{count}} unread',
    // Step 18c: the account menu's link to your own devices (decision 1)
    myDevices: 'My devices',
    // Step 19a: a new version waits until the person reloads (decision 3). The notice stays above
    // every page until then; its button is common.reload
    update: {
      ready: 'A new version of Omnivo is ready. Save what you are working on, then reload.',
      // Another tab clicked Reload. This tab still runs the old version, whose files are gone
      otherTab: 'Omnivo was updated in another tab. Reload this tab to keep working.',
      reloading: 'Reloading…',
    },
    // Step 19a: the account menu's item. Chrome and Edge show their own install prompt; Safari
    // has none, so the item opens a dialog that says where Safari's own command is
    installApp: 'Install app',
    install: {
      title: 'Install Omnivo',
      description:
        'Omnivo then opens in its own window, with its own icon, and works without a connection.',
      iosTitle: 'On an iPhone or iPad',
      iosStep1: 'Tap Share in the toolbar.',
      iosStep2: 'Tap Add to Home Screen.',
      iosStep3: 'Tap Add.',
      macTitle: 'In Safari on a Mac',
      macStep1: 'Choose File, then Add to Dock.',
      macStep2: 'Click Add.',
    },
    installed: 'Omnivo is installed',
    // Step 19b: the account menu's lock (decision 4). A device without a PIN has nothing to unlock
    // it with, so its item opens the PIN dialog instead
    lockNow: 'Lock now',
    setPinToLock: 'Set a PIN to lock',
    // Step 24c (decision C9): said after a locked menu link's name, "Purchase orders, not in your plan"
    notInPlan: 'not in your plan',
  },
  nav: {
    // The eight modules of the rail. Short words: they sit under a 20px icon in 72px
    modules: {
      home: 'Home',
      sell: 'Sell',
      buy: 'Buy',
      stock: 'Stock',
      accounts: 'Accounts',
      shop: 'Shop',
      reports: 'Reports',
      setup: 'Setup',
    },
    // A module's links are grouped by the order of work, not by the alphabet
    sections: {
      counter: 'Counter',
      orders: 'Orders',
      moneyIn: 'Money in',
      comesBack: 'What comes back',
      customers: 'Customers',
      ordering: 'Ordering',
      moneyOut: 'Money out',
      goesBack: 'What goes back',
      approvals: 'Approvals and suppliers',
      products: 'Products',
      stockLevels: 'Stock',
      places: 'Where it is',
      books: 'The books',
      trade: 'Sales and purchase',
      stockReports: 'Stock',
      files: 'Files and emails',
      ordersAndMoney: 'Orders and money',
      catalog: 'Catalog',
      look: 'Look and pages',
      shopSetup: 'Shop setup',
      people: 'People',
      counterSetup: 'Counter',
      workspace: 'Workspace',
    },
    overview: 'Overview',
    kitchenSink: 'Kitchen sink',
    workspace: 'Workspace',
    settings: 'Settings',
    numbering: 'Numbering',
    branches: 'Branches',
    devices: 'Devices',
    auditLog: 'Audit log',
    team: 'Team',
    // Step 24c (decision C1): core.billing.manage only
    billing: 'Plan and billing',
    roles: 'Roles',
    approvalRules: 'Approval levels',
    accounting: 'Accounting',
    chartOfAccounts: 'Chart of accounts',
    journal: 'Journal',
    ledger: 'Ledger',
    openingBalances: 'Opening balances',
    yearEnd: 'Year-end close',
    reports: 'Reports',
    trialBalance: 'Trial balance',
    profitAndLoss: 'Profit and loss',
    balanceSheet: 'Balance sheet',
    // Step 21b: each by its own module's report permission
    salesReport: 'Sales report',
    purchaseReport: 'Purchase report',
    arAging: 'Receivables aging',
    apAging: 'Payables aging',
    // Step 21c: the VAT report by the accounts' report permission, the stock movement by the
    // stock reports' one; the scheduled emails by core.report.schedule
    vatReport: 'VAT report',
    stockMovement: 'Stock movement',
    exports: 'Exports',
    reportSchedules: 'Scheduled emails',
    inventory: 'Inventory',
    products: 'Products',
    categories: 'Categories',
    units: 'Units',
    productImports: 'Imports',
    customFields: 'Custom fields',
    stock: 'Stock',
    stockOnHand: 'Stock on hand',
    adjustments: 'Adjustments',
    transfers: 'Transfers',
    expiry: 'Batches and expiry',
    reorder: 'Reorder',
    warehouses: 'Warehouses',
    valuation: 'Valuation',
    revaluations: 'Revaluations',
    sales: 'Sales',
    customers: 'Customers',
    customerGroups: 'Customer groups',
    priceLists: 'Price lists',
    quotations: 'Quotations',
    salesOrders: 'Sales orders',
    deliveries: 'Deliveries',
    invoices: 'Invoices',
    receipts: 'Money receipts',
    salesReturns: 'Sales returns',
    creditNotes: 'Credit notes',
    refunds: 'Refunds',
    purchase: 'Purchase',
    suppliers: 'Suppliers',
    supplierGroups: 'Supplier groups',
    requisitions: 'Requisitions',
    purchaseOrders: 'Purchase orders',
    goodsReceipts: 'Goods receipts',
    bills: 'Supplier bills',
    supplierPayments: 'Supplier payments',
    purchaseReturns: 'Purchase returns',
    debitNotes: 'Debit notes',
    supplierRefunds: 'Supplier refunds',
    approvals: 'Approvals',
    sync: 'Sync',
    // Step 20a: the counter screen, its registers (a workspace setting), its sales (under Sales)
    // and what it sold without stock (under Inventory)
    pointOfSale: 'POS',
    registers: 'POS registers',
    posSales: 'POS sales',
    soldShort: 'Sold short',
    // Step 20b: the managers' shifts (under Sales) and the pay in / pay out reasons (a workspace
    // setting, next to POS registers)
    posShifts: 'POS shifts',
    cashReasons: 'POS cash reasons',
    // Step 20c: what the counters took back (under Sales, next to POS sales)
    posReturns: 'POS returns',
    // Step 26g: the Storefront group, by storefront.manage (decision 5). Its categories and
    // settings say "Shop": on a phone the nav is one row with no group labels, next to the
    // Inventory's Categories and the workspace's Settings
    storefront: 'Storefront',
    storefrontCatalog: 'Catalog',
    storefrontCategories: 'Shop categories',
    storefrontSettings: 'Shop settings',
    // Step 26h: the group's last two items, "Shop" for the same reason (decision 32)
    storefrontAppearance: 'Shop appearance',
    storefrontPages: 'Shop pages',
    // Step 27b: the shop's orders, first in the group (decision 34)
    storefrontOrders: 'Shop orders',
    storefrontInbox: 'Inbox',
    // Step 27c: after Catalog, both about the shop's prices (decision 29). "Shop" for the phone's
    // nav row, like the others
    storefrontCoupons: 'Shop coupons',
    // Step 28a: after Shop settings in the menu, both set the shop up (decision 15)
    storefrontCouriers: 'Shop couriers',
    storefrontChannels: 'Chat channels',
    // Step 28c (decision 13): after Shop couriers. "Shop" for the phone's nav row, like the others
    storefrontPayouts: 'Shop payouts',
  },
  auth: {
    email: 'Email',
    password: 'Password',
    login: {
      title: 'Sign in',
      subtitle: 'Welcome back. Enter your details to continue.',
      passwordPlaceholder: 'Enter your password',
      showPassword: 'Show password',
      hidePassword: 'Hide password',
      keepSignedIn: 'Keep me signed in on this device',
      submit: 'Sign in',
      submitting: 'Signing in…',
      newHere: 'New to Omnivo?',
      createWorkspace: 'Create a workspace',
      // Step 19a: the sign-in page with no connection. Only the last person's copy opens offline
      // (decision 2), and only after a reload of the app, so anyone else must wait
      offlineNotice: "You're offline. Signing in needs a connection.",
      // Step 19a: the app opened offline, and the server refused the sign-in once the connection
      // was back. The copy stays on the device, so signing in again sends its changes
      sessionEnded:
        'You were signed out while offline. Sign in again: the changes saved on this device are sent after that.',
      // Step 19b: "Forgot PIN?" and a PIN typed wrong too often sign the person out with the copy
      // kept, like session_ended. The password opens the copy again; then the PIN dialog asks for a
      // new PIN
      pinNotice:
        'Sign in with your password to open your work on this device. You then set a new PIN.',
      // Step 19b: an offline reload on a device without a PIN (decision 5). Shown instead of
      // offlineNotice, because it also says why the copy did not open
      noPinNotice:
        'This device has no PIN, so its data opens only with a connection. Connect to the internet to sign in.',
      // Step 30. The same words as the "Your password was changed" email, which tells the person to
      // use this link
      forgotPassword: 'Forgot password?',
      // Step 30 (decision H3): after a reset, here and not signed in. Every sign-in of the person
      // ended (H2), this browser's too
      passwordResetNotice:
        'Your password was changed, and every device was signed out. Sign in with your new password.',
      panelLabel: 'What Omnivo does',
      panelTitle: 'Production, stock and accounts. One system.',
      panelBody:
        'From buyer orders to payroll, every department works from the same numbers, even when the internet is down.',
      industries: {
        garments: 'Garments & textiles',
        pharma: 'Pharmaceuticals',
        distribution: 'Distribution',
        manufacturing: 'Manufacturing',
      },
    },
    signUp: {
      haveWorkspace: 'Already have a workspace?',
      signIn: 'Sign in',
      title: 'Create your workspace',
      subtitle:
        "You'll be the workspace owner. You can invite your accountants, managers and store staff after setup.",
      companyName: 'Company name',
      workspaceAddress: 'Workspace address',
      fullName: 'Full name',
      workEmail: 'Work email',
      passwordPlaceholder: 'At least 8 characters',
      submit: 'Create workspace',
      submitting: 'Creating workspace…',
      // After the sign-up: the workspace is made, but it opens from the email's link
      checkTitle: 'Check your email',
      checkBody:
        'We sent a link to {{email}}. Open it to confirm your email and open your workspace. The link works for 24 hours.',
      checkHint: 'Can’t find it? Look in the spam folder.',
      resend: 'Send the link again',
      resendIn: 'Send the link again in {{seconds}} s',
      resent: 'A new link is on its way',
    },
    // The email's link (/verify-email#<token>)
    verifyEmail: {
      checking: 'Confirming your email…',
      done: 'Email confirmed',
      invalidTitle: 'This link no longer works',
      invalidBody:
        'It was used already, or it has ended. Sign in with your email and password, and we send you a new link.',
      toSignIn: 'Sign in',
      // No connection, or the server failing: the link may still be good
      failedTitle: 'Your email could not be confirmed yet',
      retry: 'Retry',
    },
    // Step 30: "Forgot password?" (/forgot-password). The answer never says whether the address
    // has an account, so the sentence after it says "if"
    forgotPassword: {
      title: 'Forgot your password?',
      subtitle: 'Type the email you sign in with. We email you a link to set a new password.',
      submit: 'Email me a link',
      submitting: 'Sending the link…',
      backToSignIn: 'Back to sign in',
      offlineNotice: "You're offline. Sending the link needs a connection.",
      checkTitle: 'Check your email',
      checkBody:
        'If {{email}} has an Omnivo account, we sent it a link to set a new password. The link works for one hour.',
      checkHint: 'Can’t find it? Look in the spam folder. A new link stops the old one working.',
      resend: 'Send the link again',
      resendIn: 'Send the link again in {{seconds}} s',
      resent: 'If the address has an account, a new link is on its way.',
    },
    // Step 30: the email's link (/reset-password#<token>)
    resetPassword: {
      checking: 'Checking the link…',
      title: 'Set a new password',
      subtitle:
        'Choose a new password for your Omnivo account. Every device you are signed in on is signed out.',
      newPassword: 'New password',
      repeat: 'Type it again',
      placeholder: 'At least 8 characters',
      submit: 'Set new password',
      submitting: 'Setting the password…',
      invalidTitle: 'This link no longer works',
      invalidBody:
        'A link works for one hour and only once, and a newer link stops it. Ask for a new one.',
      askAgain: 'Ask for a new link',
      // No connection, or the server failing: the link may still be good
      failedTitle: 'The link could not be checked yet',
      retry: 'Retry',
    },
  },
  dashboard: {
    title: 'Overview',
    // Step 21a. Each card shows by its own permission (DASHBOARD_CARD_PERMISSIONS); amounts are
    // whole taka (CLAUDE.md → Money: dashboards stay without decimals).
    branch: 'Branch',
    allBranches: 'All branches',
    branchHint:
      'A branch changes the sales, the margin and the top products. Cash, dues and stock are the whole workspace’s.',
    branchOffline: 'Connect to the internet to see another branch.',
    // When the answer was made: time = "10:42" today, "1 Nov 2026, 10:42" before today
    asOf: 'As of {{time}}',
    // Offline (decision 7): the last answer the device kept
    offlineNotice:
      'You are offline, so these numbers are not live. They are the ones this device kept the last time it was online.',
    noCopyBody:
      'This device has not kept the numbers yet. Connect to the internet once, and they stay here for the times you are offline.',
    // An empty state's title and body; the button is common.retry
    loadFailedTitle: "Couldn't load the numbers",
    loadFailed: 'Omnivo tries again every minute, or you can try now.',
    // A person whose role gives no card (decision 14)
    noCardsTitle: 'No numbers for your role',
    noCardsBody:
      'The Overview shows what your permissions allow, and your role has none of it. Ask the workspace owner for a report permission in Settings → Roles.',
    // percent = the change without its sign, one decimal, in the page's language (12.5 / ১২.৫);
    // range = the same days of last month ("1 – 2 Oct 2026", or one day on the 1st)
    sales: {
      today: 'Sales today',
      month: 'Sales this month',
      hint: 'From the books: net of returns, before VAT',
      moreThanYesterday: '{{percent}}% more than yesterday',
      lessThanYesterday: '{{percent}}% less than yesterday',
      sameAsYesterday: 'The same as yesterday',
      noYesterday: 'No sales yesterday',
      moreThanLastMonth: '{{percent}}% more than {{range}}',
      lessThanLastMonth: '{{percent}}% less than {{range}}',
      sameAsLastMonth: 'The same as {{range}}',
      noLastMonth: 'No sales on {{range}}',
    },
    // Here percent keeps its sign: a margin can be below zero
    margin: {
      title: 'Gross margin this month',
      // profit and sales in whole taka: "৳1,89,000 on ৳8,40,000 of sales"
      ofSales: '{{profit}} on {{sales}} of sales',
      noSales: 'No sales yet this month',
      lastMonth: '{{percent}}% on {{range}}',
    },
    cash: {
      title: 'Cash and bank',
      subtitle: 'Every account that holds money, now',
      // Against the total at the end of yesterday (decision 21)
      upToday: 'Up {{amount}} today',
      downToday: 'Down {{amount}} today',
      sameToday: 'No change today',
      emptyTitle: 'No account holds money',
      emptyBody:
        'Tick “Holds money” on your cash, bank and bKash accounts in the chart of accounts, and their balances show here.',
    },
    trend: {
      title: 'Sales, last 30 days',
      subtitle: 'One point a day, net of returns, before VAT',
      // The chart's name for screen readers; from and to are dates
      label: 'Sales of each day from {{from}} to {{to}}',
      empty: 'Nothing sold in the last 30 days',
    },
    topProducts: {
      title: 'Top products',
      subtitle: 'The last 30 days, by sales before VAT',
      // quantity with its unit: "72 pcs"
      sold: '{{quantity}} sold',
      emptyTitle: 'Nothing sold in the last 30 days',
      emptyBody:
        'Post an invoice or make a POS sale, and the products that sell the most show here.',
    },
    // count picks the plural; formatted = the number in the page's language (12 / ১২)
    receivables: {
      title: 'Customers owe',
      subtitle: 'Less what they paid in advance',
      // The total below zero: the advances are larger than what is owed
      advance: '{{amount}} in advance',
      overdue_one: '{{amount}} overdue on {{formatted}} invoice',
      overdue_other: '{{amount}} overdue on {{formatted}} invoices',
      nothingOverdue: 'Nothing overdue',
      link: 'See the customers',
    },
    payables: {
      title: 'Owed to suppliers',
      subtitle: 'Less what was paid to them in advance',
      advance: '{{amount}} paid in advance',
      overdue_one: '{{amount}} overdue on {{formatted}} bill',
      overdue_other: '{{amount}} overdue on {{formatted}} bills',
      nothingOverdue: 'Nothing overdue',
      link: 'See the suppliers',
    },
    lowStock: {
      title: 'Low stock',
      subtitle: 'At or below the reorder level',
      count_one: '{{formatted}} item',
      count_other: '{{formatted}} items',
      // onHand is the number alone, level has its unit: "40 of 200 strips"
      onHandOf: '{{onHand}} of {{level}}',
      link: 'See the reorder list',
      emptyTitle: 'Nothing is low',
      emptyBody: 'Every item with a reorder level has more than it in stock.',
    },
  },
  settings: {
    title: 'Settings',
    description: 'Company details and regional settings for the whole workspace',
    companyTitle: 'Company profile',
    companySubtitle: 'Printed on invoices, Mushak 6.3 and reports',
    companyName: 'Company name',
    legalName: 'Legal name',
    legalNameHint: 'As registered with RJSC, if different from the company name',
    bin: 'BIN',
    binHint: '13-digit VAT registration number from NBR',
    phone: 'Phone',
    email: 'Email',
    address: 'Address',
    regionalTitle: 'Regional',
    regionalSubtitle: 'How money, dates and periods work in this workspace',
    baseCurrency: 'Base currency',
    baseCurrencyHint: 'Your books are kept in this currency.',
    fiscalYearStart: 'Fiscal year starts in',
    fiscalYearHint: 'July to June is the standard in Bangladesh.',
    timezone: 'Time zone',
    logoTitle: 'Logo',
    logoSubtitle: 'PNG, JPG or WebP, up to 2 MB. Printed on invoices and other documents.',
    logoAlt: '{{name}} logo',
    noLogo: 'No logo yet',
    uploadLogo: 'Upload logo',
    replaceLogo: 'Replace',
    removeLogo: 'Remove',
    uploading: 'Uploading…',
    inventoryTitle: 'Inventory',
    inventorySubtitle: 'How stock behaves in every warehouse',
    allowNegativeStock: 'Allow negative stock',
    allowNegativeStockHint:
      'Sales and adjustments may then take more than the stock shows, for products without batches or serial numbers. Leave it off unless your counters sell before the stock is entered.',
    overReceiptPercent: 'Receive over the order',
    overReceiptPercentHint:
      'A goods receipt may bring in up to this percent more than was ordered, like 3% for yarn sold by weight. 0 = never more than ordered.',
    minMarginPercent: 'Lowest margin',
    minMarginPercentHint:
      'Each line of a sale, order or invoice sells for at least its buying price plus this. 0 = the buying price.',
    stockAccountsTitle: 'Stock accounts',
    stockAccountsSubtitle:
      'Where stock documents post in the books. Stock itself always goes to {{inventory}}, and opening stock against {{equity}}.',
    stockAccountGroups: {
      adjustments: 'Adjustments',
      transfers: 'Transfers',
      revaluation: 'Revaluation',
      purchase: 'Buying',
    },
    stockAccountUses: {
      in_transit: 'Goods in transit',
      found: 'Found in a count',
      damaged: 'Damaged',
      expired: 'Expired',
      lost: 'Lost or stolen',
      sample: 'Free samples',
      internal_use: 'Used in the company',
      correction: 'Correction',
      transfer_shortage: 'Received short',
      revaluation: 'Revaluation',
      received_not_billed: 'Goods received, not billed',
    },
    stockAccountHints: {
      in_transit: 'An asset: stock sent between two branches, until it arrives',
      transfer_shortage: 'What a transfer lost on the way',
      revaluation: 'The difference when an item gets a new average cost',
      received_not_billed:
        'A liability: what goods receipts brought in, until the supplier’s bill is entered',
    },
    stockAccountPlaceholder: 'Pick an account',
    stockAccountsSave: 'Save stock accounts',
    stockAccountsSaved: 'Stock accounts saved',
    stockAccountsMissing:
      'Some stock accounts are not chosen yet. Stock documents that need them cannot be posted.',
    salesTitle: 'Sales',
    salesSubtitle: 'How prices and VAT work when you sell',
    pricesIncludeVat: 'Prices include VAT',
    pricesIncludeVatHint:
      'On: the sale prices and price lists you type already hold the VAT, like a printed MRP. Off: VAT is added on top of them.',
    // The sales returns account (GET/PUT /sales-accounts), a card of its own like the stock accounts
    salesAccountsTitle: 'Sales accounts',
    salesAccountsSubtitle: 'Where a credit note takes a sale back in the books',
    salesReturnsAccount: 'Sales returns account',
    salesReturnsAccountHint:
      'An income account, like 4120 Sales returns. The profit and loss then shows what you sold and what came back as two numbers.',
    salesReturnsAccountNone: 'None: take it off the Sales account itself',
    salesAccountsSave: 'Save account',
    salesAccountsSaved: 'Sales returns account saved',
    // The two purchase accounts (GET/PUT /purchase-accounts), a card of its own like the sales accounts
    purchaseAccountsTitle: 'Purchase accounts',
    purchaseAccountsSubtitle: 'Where a supplier bill posts what is not stock',
    priceDifferenceAccount: 'Purchase price difference',
    priceDifferenceAccountHint:
      'An expense account, like 5180 Purchase price difference. When a bill’s price is above or below its order’s, the difference posts here.',
    priceDifferenceAccountNone: 'None: post it to Cost of goods sold',
    servicesAccount: 'Purchased services',
    servicesAccountHint:
      'An expense account, like 5170 Purchased services. A service line on a bill that names no account posts here, like a dyeing charge on an order.',
    servicesAccountNone: 'None: every service line names its account',
    purchaseAccountsSave: 'Save accounts',
    purchaseAccountsSaved: 'Purchase accounts saved',
    logoSaved: 'Logo updated',
    logoRemoved: 'Logo removed',
    saved: 'Settings saved',
    readOnly:
      'You can view these settings. Ask a workspace owner for the core.settings.manage permission to change them.',
    loadFailed: "Couldn't load the settings. Refresh the page to try again.",
  },
  numbering: {
    title: 'Numbering',
    description: 'How document numbers are built. A change applies from the next document.',
    columns: {
      document: 'Document',
      format: 'Format',
      next: 'Next number',
    },
    documents: {
      sales: {
        invoice: 'Sales invoice',
        order: 'Sales order',
        customer: 'Customer code',
        quotation: 'Quotation',
        delivery: 'Delivery challan',
        receipt: 'Money receipt',
        return: 'Sales return',
        credit_note: 'Credit note',
        refund: 'Refund',
      },
      purchase: {
        order: 'Purchase order',
        bill: 'Supplier bill',
        payment: 'Supplier payment',
        supplier: 'Supplier code',
        requisition: 'Purchase requisition',
        return: 'Purchase return',
        debit_note: 'Debit note',
        refund: 'Supplier refund',
      },
      inventory: {
        receipt: 'Goods receipt (GRN)',
        product: 'Product code',
        adjustment: 'Stock adjustment',
        transfer: 'Stock transfer',
        revaluation: 'Stock revaluation',
      },
      accounting: { journal: 'Journal voucher' },
      // Step 28c
      storefront: { payout: 'Courier payout' },
    },
    yearStyles: {
      none: 'No year',
      calendar: 'Calendar year',
      fiscal: 'Fiscal year',
    },
    editTitle: 'Edit {{document}} numbering',
    prefix: 'Prefix',
    prefixHint: 'Up to 8 capital letters or digits, like INV',
    yearStyle: 'Year in the number',
    yearStyleHint: 'Numbering restarts at 1 when the year changes.',
    padding: 'Digits',
    preview: 'Example',
    saved: '{{document}} numbering saved',
    loadFailed: "Couldn't load the numbering formats. Refresh the page to try again.",
  },
  branches: {
    title: 'Branches',
    description: 'Offices, factories, depots and shops of this workspace',
    add: 'Add branch',
    show: 'Show',
    statuses: {
      active: 'Active',
      archived: 'Archived',
    },
    columns: {
      branch: 'Branch',
      phone: 'Phone',
      status: 'Status',
    },
    emptyArchivedTitle: 'No archived branches',
    emptyArchivedBody:
      'Archive a branch you no longer use, like a closed depot. Its old invoices and stock records stay intact.',
    newTitle: 'Add branch',
    editTitle: 'Edit {{code}}',
    code: 'Code',
    codeHint: '2–10 capital letters or digits, like GZP',
    name: 'Name',
    phone: 'Phone',
    address: 'Address',
    archive: 'Archive',
    restore: 'Restore',
    created: '{{name}} added',
    updated: 'Changes to {{name}} saved',
    archivedToast: '{{name}} archived',
    restoredToast: '{{name}} restored',
    readOnly:
      'Ask a workspace owner for the core.branch.manage permission to add or change branches.',
    loadFailed: "Couldn't load the branches. Refresh the page to try again.",
  },
  devices: {
    // The name a device gets without a question (decision 12), like "Chrome on Windows". Browser
    // and system names are product names: the app fills them in as they are
    defaultName: '{{browser}} on {{os}}',
    fallbackName: 'Web browser',
    branchTitle: 'Which branch is this device in?',
    branchDescription:
      "Omnivo keeps a copy of the products, prices, customers and this branch's stock on this device, so they open at once and keep working when the internet drops.",
    branch: 'Branch',
    branchPlaceholder: 'Pick a branch',
    branchHint: 'The branch where this computer or phone is used, like the Chattogram depot.',
    useBranch: 'Use this branch',
    later: 'Not now',
    registered: 'This device is set up for {{branch}}',
    // Step 18c: the two lists (decision 1). My devices = your own, in the account menu; Devices =
    // every device of the workspace, with core.device.manage
    mineTitle: 'My devices',
    mineDescription:
      'The browsers and phones you use this workspace on. Revoke the ones you no longer use.',
    mineEmptyTitle: 'No devices yet',
    mineEmptyBody: 'Choose the branch of this computer or phone to set it up. It then shows here.',
    title: 'Devices',
    description: "Every browser and phone that keeps a copy of this workspace's data",
    readOnly: 'Ask a workspace owner for the core.device.manage permission to see every device.',
    loadFailed: "Couldn't load the devices. Refresh the page to try again.",
    // Step 18c.6: both lists are the server's, like the orders list offline
    needsConnection: 'The device list is on the server. Connect to the internet to see it.',
    show: 'Show',
    statuses: {
      active: 'Active',
      revoked: 'Revoked',
    },
    // The warn pill of an active device after SYNC_WARN_AFTER_HOURS (syncAge), counted in whole
    // days from the server's time; formatted = the number in the page's language
    stale_one: 'Not synced for {{formatted}} day',
    stale_other: 'Not synced for {{formatted}} days',
    thisDevice: 'This device',
    searchLabel: 'Search devices',
    searchPlaceholder: 'Device or person, like Counter 1 or Tanvir',
    allBranches: 'All branches',
    columns: {
      device: 'Device',
      person: 'Person',
      branch: 'Branch',
      lastSync: 'Last synced',
      status: 'Status',
      // Step 18c.6: the header of the column with each row's menu, read by screen readers only
      actions: 'Actions',
    },
    neverSynced: 'Never synced',
    revokedBy: 'Revoked by {{name}} · {{time}}',
    emptyTitle: 'No devices yet',
    emptyBody:
      'A device shows here once someone signs in on it and picks its branch, like the counter computer of the Chattogram depot.',
    emptyRevokedTitle: 'No revoked devices',
    emptyRevokedBody:
      'A lost phone or a replaced counter computer shows here once it is revoked. Its history stays in the audit log.',
    noMatchTitle: 'No device matches "{{query}}"',
    noMatchBody: "Search by the device's name, like Counter 1, or by the person's name.",
    actionsFor: 'Actions for {{name}}',
    rename: 'Rename',
    renameTitle: 'Rename {{name}}',
    name: 'Name',
    nameHint: "A name people know it by, like Counter 1 or Tanvir's phone.",
    saveName: 'Save name',
    renamed: 'Renamed to {{name}}',
    // Only this device, online, with nothing waiting in its outbox (decision 2)
    changeBranch: 'Change branch',
    changeBranchTitle: 'Change the branch of this device',
    changeBranchBody:
      'Omnivo deletes the copy of {{branch}} on this device and copies the branch you pick. Orders saved here offline then use its warehouses.',
    newBranch: 'New branch',
    changeBranchConfirm: 'Change branch',
    moved: 'This device is now set up for {{branch}}',
    changeBranchOffline: 'Connect to the internet to change the branch.',
    changeBranchSyncFirst_one:
      'Sync the {{formatted}} change on this device first. Open Sync to send or discard it.',
    changeBranchSyncFirst_other:
      'Sync the {{formatted}} changes on this device first. Open Sync to send or discard them.',
    // A revoke is final, and what never synced on that device is lost (decisions 3 and 4)
    revoke: 'Revoke',
    revokeTitle: 'Revoke {{name}}?',
    revokeBody:
      'It stops syncing and is signed out at once. The next time it opens Omnivo, its copy of the data is deleted, with any changes on it that have not synced.',
    revokeHereBody: 'You are signed out here, and the copy of the data on this device is deleted.',
    revokeHereWaiting_one: '{{formatted}} change on this device has not synced. It is lost.',
    revokeHereWaiting_other: '{{formatted}} changes on this device have not synced. They are lost.',
    revokeFinal:
      'A revoked device cannot be restored. Signing in on it again sets it up as a new device.',
    revokeConfirm: 'Revoke device',
    revoked: '{{name}} revoked',
    // The sign-in page, after this device found out it was revoked
    revokedSignedOut:
      'This device was revoked, so its data was deleted and you were signed out. Sign in to set it up again as a new device.',
  },
  sync: {
    notSetUpTitle: 'This device is not set up yet',
    notSetUpBody:
      'Products and customers are read from a copy on this device. Choose its branch to make the copy.',
    setUp: 'Choose the branch',
    firstPullTitle: 'Copying the data to this device…',
    firstPullBody: 'This happens once. After that, only the changes come over.',
    // count picks the plural; formatted = the number in the page's language (1,250 / ১,২৫০)
    firstPullCount_one: '{{formatted}} item copied so far',
    firstPullCount_other: '{{formatted}} items copied so far',
    firstPullFailedTitle: "Couldn't copy the data to this device",
    firstPullFailedBody:
      'Check the internet connection. Omnivo tries again by itself every minute, or you can try now.',
    offlineEmptyTitle: 'Not on this device yet',
    offlineEmptyBody:
      'This device has no copy of the data yet. Connect to the internet once to make it.',
    needsConnectionTitle: 'Needs a connection',
    revokedTitle: 'This device was removed',
    storageFailedTitle: "This browser can't keep the data",
    storageFailedBody:
      "Omnivo keeps its copy in the browser's storage. Leave private browsing or free some space on the device, then reload the page.",
    // The sidebar line and the Sync page (step 18b): work saved on the device, sent later.
    // count picks the plural; formatted = the number in the page's language (3 / ৩)
    online: 'Online',
    offline: 'Offline',
    syncing: 'Syncing…',
    allSynced: 'All changes synced',
    waiting_one: '{{formatted}} change waiting',
    waiting_other: '{{formatted}} changes waiting',
    needsAttention_one: '{{formatted}} change needs attention',
    needsAttention_other: '{{formatted}} changes need attention',
    title: 'Sync',
    description: 'Work saved on this device, and when it last reached the server',
    syncNow: 'Sync now',
    syncNowOffline: 'Connect to the internet to sync.',
    lastSynced: 'Last synced {{time}}',
    neverSynced: 'Not synced yet',
    changesTitle: 'Changes on this device',
    changesSubtitle: 'Sent to the server oldest first, as soon as there is a connection',
    emptyTitle: 'Everything is synced',
    emptyBody: 'A customer or an order saved while offline waits here until it reaches the server.',
    // One per SYNC_COMMAND_TYPES entry, so the app can write t(`sync.commands.${type}`)
    commands: {
      customer: {
        create: 'New customer {{name}}',
        update: 'Changes to {{name}}',
      },
      sales_order: {
        create_draft: 'Draft order for {{name}}',
      },
      // Step 20a: {{name}} is the sale's number (POS1-000123)
      pos_sale: { create: 'Sale {{name}}' },
      // Step 20b: {{name}} is the shift's number (POS1-S0042), or for a movement the words of
      // pos.cash.done ("৳10,000 paid out for Bank deposit")
      pos_shift: { open: 'Shift {{name}} opened', close: 'Shift {{name}} closed' },
      pos_cash_movement: { create: 'Drawer: {{name}}' },
      // Step 20c: {{name}} is the return's number (POS1-R000012)
      pos_return: { create: 'Return {{name}}' },
    },
    savedAt: 'Saved {{time}}',
    // fields = the form's own labels, joined in the page's language ("Phone and Credit limit")
    changedFields: 'Changed: {{fields}}',
    orderLines_one: '{{formatted}} line · {{total}}',
    orderLines_other: '{{formatted}} lines · {{total}}',
    // Step 20c: a POS return's line on the Sync page counts its lines, and shows no money
    returnLines_one: '{{formatted}} line',
    returnLines_other: '{{formatted}} lines',
    statuses: {
      waiting: 'Waiting',
      sending: 'Sending',
      failed: 'Needs attention',
    },
    // A command that needs one not accepted yet (decision 13), like an order for a new customer
    waitsFor: 'Waits for {{name}} to sync first',
    fixHint: 'Open it, fix what is marked, and save it again.',
    edit: 'Edit',
    discard: 'Discard',
    discardTitle: 'Discard this change?',
    discardBody:
      'It is removed from this device and never reaches the server. This cannot be undone.',
    discardDependents_one: 'The {{formatted}} change that needs it is discarded too.',
    discardDependents_other: 'The {{formatted}} changes that need it are discarded too.',
    discardConfirm: 'Discard change',
    discarded: 'Change discarded',
    // kept_server_value notices: a head-office field changed on the server since the device read it
    noticesTitle: 'Kept from the server',
    noticesSubtitle:
      'The head office changed these while you were offline, so their value stays as it is',
    keptFields: 'Not changed: {{fields}}',
    dismiss: 'Dismiss',
    synced_one: '{{formatted}} change synced',
    synced_other: '{{formatted}} changes synced',
    someFailed: 'Some changes need attention. Open Sync to fix them.',
    someKept: 'Some fields kept the value the server had. Open Sync to see which.',
    // The customer and order forms offline (decision 2)
    saveOnDevice: 'Save on this device',
    savedOnDevice: 'Saved on this device. It syncs when the connection is back.',
    saveFailed: "Couldn't save on this device. Free some space, then try again.",
    offlineNotice:
      "You're offline. This is saved on this device and sent when the connection is back.",
    orderOfflineNotice:
      "You're offline. The order is saved on this device as a draft. Confirm it once it has synced.",
    waitingNotice:
      'This customer has changes on this device that have not synced yet, so this change is saved after them.',
    codeOfflineHint: 'Leave empty for the next number. It is given when the customer syncs.',
    notSynced: 'Not synced',
    noNumberYet: 'No number yet',
    unsyncedTitle: 'On this device · not synced',
    unsyncedSubtitle: 'Drafts saved while offline. They move to the list below once they sync.',
    // Signing out deletes the device's copy (18a, decision 41), and the changes with it
    signOutTitle: 'Sign out and lose the changes?',
    signOutBody_one:
      '{{formatted}} change on this device has not synced. Signing out removes it for good.',
    signOutBody_other:
      '{{formatted}} changes on this device have not synced. Signing out removes them for good.',
    signOutAnyway: 'Sign out anyway',
    stay: 'Stay signed in',
    // Added in 18b.6, for the screens: a waiting command that is on its way to the server cannot
    // be changed, and the server's orders cannot be read offline
    busy: 'This change is being sent now. Try again in a moment.',
    orderOffline: 'This order is on the server. Connect to the internet to open it.',
    ordersOffline:
      'The orders on the server need a connection. Drafts saved on this device are listed above.',
    // Step 18c: the time limits (syncAge). After SYNC_WARN_AFTER_HOURS the sidebar line and the
    // Sync page warn; after SYNC_BLOCK_AFTER_DAYS the device saves no new work offline. Days are
    // counted on the device's own clock; days = SYNC_BLOCK_AFTER_DAYS in the page's language
    lastSyncedDays_one: 'Last synced {{formatted}} day ago',
    lastSyncedDays_other: 'Last synced {{formatted}} days ago',
    staleNotice:
      'Prices, stock and credit limits on this device may be out of date. Connect to the internet to sync.',
    blockedNotice:
      "This device last synced more than {{days}} days ago, so it can't save new work offline. Changes already waiting are sent once the connection is back.",
    blockedFormNotice:
      "This device last synced more than {{days}} days ago, so it can't save new work offline. Connect to the internet to save this.",
    // Step 24c (decision C11): the plan the device keeps says read only, so device mode saves nothing
    readOnlyFormNotice:
      "This workspace is read only, so this device can't save new work. A workspace owner can pay on Plan and billing to open it again.",
    // Step 19a: the app opened offline with the person it remembered (decision 2). The Sync page
    // says so under its "Last synced" line
    openedOffline:
      'Omnivo opened without a connection. Your sign-in is checked once the connection is back.',
    // Step 19b: the server's key no longer opens the copy, and the device has no PIN to open it
    // with. The app deletes the copy and copies the branch again; what had not synced goes with it
    copyRemade:
      "The data on this device couldn't be opened without a PIN, so Omnivo copied it again from the server. Changes that had not synced were lost.",
    // Step 19a: the storage card on the Sync page. navigator.storage.persist() asks the browser to
    // keep the copy; without it, a browser low on space may delete a site's data
    storage: {
      title: 'Storage on this device',
      subtitle: 'The copy of the data, the changes waiting and the app itself',
      kept: 'Kept',
      keptBody: 'The browser keeps this copy, even when the device runs low on space.',
      mayBeCleared: 'May be cleared',
      mayBeClearedBody:
        'When the device runs low on space, the browser may delete this copy, with any changes not synced yet.',
      ask: 'Ask to keep it',
      refused: 'The browser said no. Install the app: browsers keep the data of an installed app.',
      unknown: "This browser doesn't say whether it keeps the copy.",
      // used and quota = formatBytes in the page's language (24.5 MB / ২৪.৫ MB)
      used: '{{used}} used. The browser allows up to {{quota}}.',
    },
  },
  // Step 19b: the device PIN. It opens the encrypted copy without a connection and after Lock now,
  // and it never leaves the device. count picks the plural; formatted = the number in the page's
  // language; max = MAX_WRONG_PINS in the page's language
  pin: {
    // The dialog: after the device is set up, from the Sync page's card, and after the sign-in
    // that "Forgot PIN?" started (new*)
    setUpTitle: 'Set a PIN for this device',
    setUpDescription:
      'Type it to open your work on this device without a connection, or after you lock it. Without a PIN, the data on this device opens only online.',
    newTitle: 'Set a new PIN',
    newDescription: 'The old PIN no longer works. Pick a new one for this device.',
    changeTitle: 'Change the PIN of this device',
    current: 'Current PIN',
    label: 'PIN',
    newPin: 'New PIN',
    repeat: 'Type the PIN again',
    hint: '6 digits. It works only on this device and is never sent to the server.',
    later: 'Not now',
    save: 'Set PIN',
    saveChange: 'Change PIN',
    // Turning a PIN into a key takes up to a second on purpose (decision 15)
    saving: 'Setting the PIN…',
    set: 'Device PIN set',
    changed: 'Device PIN changed',
    // What typing a PIN can answer, on the lock screen and for the current PIN in the dialog
    wrong_one: 'Wrong PIN. {{formatted}} try left, then the PIN stops working.',
    wrong_other: 'Wrong PIN. {{formatted}} tries left, then the PIN stops working.',
    blocked:
      'The PIN was wrong {{max}} times, so it stopped working. Sign in with your password to open your work.',
    // The lock screen (decision 7): the auth layout, with the person's name and email under the
    // title
    lock: {
      title: 'Omnivo is locked',
      description: 'Type the PIN of this device to open your work.',
      // An offline reload: the person did not lock the app, so the page says why it asks
      offlineDescription: "You're offline, so Omnivo needs this device's PIN to open your work.",
      // The server's key no longer opens the copy (key-changed): the PIN opens it once, and the
      // copy then follows the server's new key
      keyChangedDescription: 'Omnivo needs the PIN once to open the work saved on this device.',
      // Step 20b (decision 7): the register's idle lock on /pos. {{minutes}} in the page's digits
      idleDescription:
        'Nobody used the POS for {{minutes}} minutes, so it locked itself. Type the PIN of this device to go on.',
      unlock: 'Unlock',
      unlocking: 'Unlocking…',
      forgot: 'Forgot PIN? Sign in with your password',
      forgotOffline: 'Forgot your PIN? Connect to the internet, then sign in with your password.',
      // The primary button once the PIN stopped working
      signIn: 'Sign in with your password',
      blockedOffline:
        'The PIN was wrong {{max}} times, so it stopped working. Connect to the internet and sign in with your password. Your work stays on this device.',
    },
    // The Sync page's card (decision 5). Each state is a pill and a sentence
    card: {
      title: 'Device PIN',
      subtitle: 'Opens the data on this device without a connection',
      on: 'PIN set',
      onBody: 'Omnivo asks for it when it opens offline, and after Lock now in the account menu.',
      off: 'No PIN',
      offBody:
        'The data on this device opens only online. Set a PIN before you work without a connection.',
      blocked: 'Stopped working',
      blockedBody: 'The PIN was wrong {{max}} times. Set a new one to open the data offline again.',
      set: 'Set a PIN',
      change: 'Change PIN',
    },
  },
  accounts: {
    title: 'Chart of accounts',
    description: 'The groups and accounts your books are kept in',
    add: 'Add account',
    searchLabel: 'Search accounts',
    searchPlaceholder: 'Code or name, like 1140 or VAT',
    showArchived: 'Show archived',
    expandAll: 'Expand all',
    collapseAll: 'Collapse all',
    expand: 'Show the accounts in {{name}}',
    collapse: 'Hide the accounts in {{name}}',
    addTo: 'Add an account to {{name}}',
    types: {
      asset: 'Asset',
      liability: 'Liability',
      equity: 'Equity',
      income: 'Income',
      expense: 'Expense',
    },
    balances: {
      debit: 'grows with a debit',
      credit: 'grows with a credit',
    },
    kinds: {
      ledger: 'Ledger',
      group: 'Group',
    },
    kindHints: {
      ledger: 'Entries post to it, like a bank account or an expense.',
      group: 'Holds other accounts, like "Bank accounts". Nothing posts to it.',
    },
    system: 'System',
    archived: 'Archived',
    noMatchTitle: 'No account matches "{{query}}"',
    noMatchBody: 'Search by code, like 1140, or by a word of the name, like receivable.',
    emptyTitle: 'Your chart of accounts is on its way',
    emptyBody: 'It is created with the workspace setup and shows up here in a few seconds.',
    newTitle: 'Add account',
    editTitle: 'Edit {{code}}',
    parent: 'Group',
    parentPlaceholder: 'Pick a group',
    kind: 'Kind',
    code: 'Code',
    codeHint: 'Digits, like 1121. Dots or hyphens may split them.',
    name: 'Name',
    namePlaceholder: 'Dutch-Bangla Bank CD A/C 1234',
    about: 'Description',
    aboutPlaceholder: 'Main collection account for export proceeds',
    holdsMoney: 'Holds money',
    holdsMoneyHint:
      'Cash, bank and mobile wallet accounts: a money receipt goes into one of them. Ticked on a group, it counts for every account inside.',
    holdsMoneyFromGroup: 'Holds money, because the group {{name}} does.',
    typeLine: '{{type}} · {{balance}}',
    topLevel: 'A top-level group. It always stays at the top of the chart.',
    systemHint:
      'Omnivo posts {{purpose}} to this account by itself. You can rename or move it, but not archive or delete it.',
    // What the system posts to each purpose's account. Missing a purpose here does not type-check.
    purposes: {
      cash: 'cash sales and payments',
      accounts_receivable: 'what customers owe',
      inventory: 'the value of stock',
      vat_input: 'VAT paid on purchases',
      accounts_payable: 'what suppliers are owed',
      vat_output: 'VAT charged on sales',
      opening_balance_equity: 'the other side of opening balances',
      retained_earnings: 'the profit of closed years',
      sales: 'sales',
      cost_of_goods_sold: 'the cost of goods sold',
    },
    archive: 'Archive',
    restore: 'Restore',
    delete: 'Delete',
    confirmDelete: 'Delete {{code}}',
    deleteWarning:
      'This cannot be undone. Only an account with nothing under it can be deleted; archive the others.',
    created: '{{name}} added',
    updated: 'Changes to {{name}} saved',
    archivedToast: '{{name}} archived',
    restoredToast: '{{name}} restored',
    deleted: '{{name}} deleted',
    readOnly:
      'Ask a workspace owner for the accounting.account.manage permission to change the chart.',
    loadFailed: "Couldn't load the chart of accounts. Refresh the page to try again.",
  },
  journal: {
    title: 'Journal',
    description: 'Every entry in the books, newest first',
    newEntry: 'New entry',
    lockDate: 'Lock date',
    lockedUntil: 'Books closed up to {{date}}',
    show: 'Show',
    filters: {
      all: 'All',
      draft: 'Drafts',
      posted: 'Posted',
    },
    columns: {
      number: 'Number',
      date: 'Date',
      narration: 'Narration',
      amount: 'Amount',
      status: 'Status',
    },
    statuses: {
      draft: 'Draft',
      posted: 'Posted',
      reversed: 'Reversed',
    },
    emptyTitle: 'No journal entries yet',
    emptyBody:
      "Write the first one, like the capital the directors paid in or this month's office rent.",
    loadFailed: "Couldn't load the journal. Refresh the page to try again.",
    back: 'Back to the journal',
    newTitle: 'New journal entry',
    draftTitle: 'Draft entry',
    entryDescription: '{{date}} · {{status}}',
    date: 'Date',
    narration: 'Narration',
    narrationPlaceholder: 'Office rent for September, Banani head office',
    lines: 'Lines',
    line: 'Line {{number}}',
    account: 'Account',
    accountPlaceholder: 'Pick an account',
    lineDescription: 'Description',
    customer: 'Customer',
    customerPlaceholder: 'Pick a customer',
    noCustomer: 'No customer',
    supplier: 'Supplier',
    supplierPlaceholder: 'Pick a supplier',
    noSupplier: 'No supplier',
    branch: 'Branch',
    noBranch: 'No branch',
    debit: 'Debit',
    credit: 'Credit',
    addLine: 'Add line',
    removeLine: 'Remove line {{number}}',
    total: 'Total',
    balanced: 'Balanced',
    outBy: 'Out by {{amount}}',
    saveDraft: 'Save draft',
    post: 'Post entry',
    posting: 'Posting…',
    deleteDraft: 'Delete draft',
    confirmDelete: 'Delete this draft',
    deleteWarning: 'This cannot be undone.',
    postHint: 'Post is available when the debits and credits are equal.',
    cantPost: 'Ask a workspace owner for the accounting.journal.post permission to post entries.',
    reverse: 'Reverse',
    reverseTitle: 'Reverse {{number}}',
    reverseBody:
      'A new entry with every debit and credit swapped cancels this one. Both stay in the books.',
    reverseDate: 'Date of the reversal',
    confirmReverse: 'Reverse entry',
    reversedBy: 'Reversed by {{number}}',
    reverses: 'Reverses {{number}}',
    sources: {
      manual: 'Written by hand',
      opening_balance: 'Opening balances',
      reversal: 'Reversal',
      year_close: 'Year-end close',
      stock_adjustment: 'Stock adjustment',
      stock_transfer: 'Stock transfer',
      stock_revaluation: 'Stock revaluation',
      sales_delivery: 'Delivery',
      sales_invoice: 'Invoice',
      sales_receipt: 'Money receipt',
      sales_return: 'Sales return',
      sales_credit_note: 'Credit note',
      sales_refund: 'Refund',
      purchase_receipt: 'Goods receipt',
      purchase_bill: 'Supplier bill',
      purchase_payment: 'Supplier payment',
      purchase_return: 'Purchase return',
      purchase_debit_note: 'Debit note',
      purchase_refund: 'Supplier refund',
      pos_sale: 'POS sale',
      pos_shift: 'POS shift',
      pos_return: 'POS return',
      storefront_payout: 'Courier payout',
    },
    fromDocument: 'From {{document}}',
    stockEntryHint:
      'A stock document made this entry. To correct it, post another stock document: an adjustment, or a revaluation.',
    invoiceEntryHint:
      'An invoice made this entry. A posted invoice stays as it is: to take back part of it, write a credit note on the invoice’s page.',
    receiptEntryHint:
      'A money receipt made this entry. To undo it, void the receipt on its own page.',
    creditNoteEntryHint:
      'A credit note made this entry. A posted credit note stays as it is, so the entry is not reversed here.',
    refundEntryHint: 'A refund made this entry. To undo it, void the refund on its own page.',
    billEntryHint:
      'A supplier bill made this entry. A posted bill stays as it is: to take money off it, write a debit note on the bill’s page.',
    paymentEntryHint:
      'A supplier payment made this entry. To undo it, void the payment on its own page.',
    debitNoteEntryHint:
      'A debit note made this entry. A posted debit note stays as it is, so the entry is not reversed here.',
    supplierRefundEntryHint:
      'A supplier refund made this entry. To undo it, void the refund on its own page.',
    // Step 20b (decision 28): the journal's Reverse refuses a shift's entries
    posShiftEntryHint:
      'A POS shift made this entry. It is not reversed: a wrong count is put right by the next shift’s opening count, and a wrong pay in or pay out by one the other way.',
    // Step 20c (decision 25): a return is final, like a sale
    posReturnEntryHint:
      'A POS return made this entry. A return is final, so the entry is not reversed: goods taken back by mistake are sold again.',
    draftSaved: 'Draft saved',
    posted: '{{number}} posted',
    deleted: 'Draft deleted',
    reversed: '{{number}} reverses {{original}}',
    notFound: "This entry doesn't exist, or it was a draft that was deleted.",
    lock: {
      title: 'Lock date',
      description:
        'Nothing can be posted or reversed on or before this date. Clear it to open the books again.',
      field: 'Books closed up to',
      hint: 'Usually the last day of a month you have finished, like 30 Sep 2026.',
      clear: 'Clear',
      save: 'Save lock date',
      saved: 'Books closed up to {{date}}',
      cleared: 'All periods are open',
    },
  },
  ledger: {
    title: 'Ledger',
    description: 'The posted entries of one account, with its running balance',
    account: 'Account',
    accountPlaceholder: 'Pick an account',
    from: 'From',
    to: 'To',
    opening: 'Opening balance',
    closing: 'Closing balance',
    columns: {
      date: 'Date',
      entry: 'Entry',
      debit: 'Debit',
      credit: 'Credit',
      balance: 'Balance',
    },
    // A balance with its side: "৳1,200 Dr"
    debitBalance: '{{amount}} Dr',
    creditBalance: '{{amount}} Cr',
    noCustomer: 'No customer',
    noCustomerHint:
      'Posted before customers were kept. Reverse the entry and post it again with a customer.',
    noSupplier: 'No supplier',
    noSupplierHint:
      'Posted before suppliers were kept. Reverse the entry and post it again with a supplier.',
    pickTitle: 'Pick an account',
    pickBody: 'Choose an account above to see its entries, like Cash in hand or Office rent.',
    emptyTitle: 'No entries in these dates',
    emptyBody: 'Pick other dates, or post an entry to this account from the journal.',
    loadFailed: "Couldn't load the ledger. Refresh the page to try again.",
  },
  opening: {
    title: 'Opening balances',
    description: 'What each account held when you moved your books to Omnivo',
    goLive: 'First day on Omnivo',
    goLiveHint: 'The balances are posted as at the day before: {{date}}.',
    postedAs: 'Posted as {{number}}',
    account: 'Account',
    debit: 'Debit',
    credit: 'Credit',
    total: 'Total',
    difference: 'Opening balance equity',
    customer: 'Customer',
    customerPlaceholder: 'Pick a customer',
    customerLine: '{{account}}: line {{number}}',
    addCustomer: 'Add a customer',
    removeCustomer: 'Remove line {{number}} of {{account}}',
    receivableHint: 'Enter what each customer owed, one line each. The account holds their total.',
    noCustomerHint:
      'Saved before customers were kept. Pick the customer, or split the amount over several lines.',
    supplier: 'Supplier',
    supplierPlaceholder: 'Pick a supplier',
    addSupplier: 'Add a supplier',
    payableHint: 'Enter what you owed each supplier, one line each. The account holds their total.',
    noSupplierHint:
      'Saved before suppliers were kept. Pick the supplier, or split the amount over several lines.',
    differenceHint: 'What the balances are out by goes here. It reads zero once everything is in.',
    save: 'Post opening balances',
    saved: 'Opening balances posted as {{number}}',
    cleared: 'Opening balances cleared',
    readOnly:
      'Ask a workspace owner for the accounting.journal.post permission to change the opening balances.',
    loadFailed: "Couldn't load the opening balances. Refresh the page to try again.",
  },
  reports: {
    kinds: {
      trial_balance: 'Trial balance',
      profit_and_loss: 'Profit and loss',
      balance_sheet: 'Balance sheet',
      sales_report: 'Sales report',
      purchase_report: 'Purchase report',
      ar_aging: 'Receivables aging',
      ap_aging: 'Payables aging',
      vat_report: 'VAT report',
      stock_movement: 'Stock movement',
    },
    formats: { xlsx: 'Excel', pdf: 'PDF' },
    sections: {
      asset: 'Assets',
      liability: 'Liabilities',
      equity: 'Equity',
      income: 'Income',
      expense: 'Expenses',
    },
    totalOf: {
      asset: 'Total assets',
      liability: 'Total liabilities',
      equity: 'Total equity',
      income: 'Total income',
      expense: 'Total expenses',
    },
    period: 'Period',
    from: 'From',
    to: 'To',
    presets: {
      this_year: 'This fiscal year',
      last_year: 'Last fiscal year',
      this_quarter: 'This quarter',
      last_quarter: 'Last quarter',
      this_month: 'This month',
      last_month: 'Last month',
      custom: 'Custom dates',
    },
    compare: 'Compare with',
    compareModes: {
      none: 'Nothing',
      previous_period: 'Period before',
      previous_year: 'Last year',
    },
    asOf: 'As at',
    compareAsOfModes: {
      none: 'Nothing',
      year_end: 'Last year end',
      previous_year: 'A year before',
    },
    branch: 'Branch',
    allBranches: 'All branches',
    account: 'Account',
    total: 'Total',
    range: '{{from}} – {{to}}',
    asAt: 'As at {{date}}',
    balanced: 'Balanced',
    outBy: 'Out by {{amount}}',
    vs: 'vs {{amount}}',
    openLedger: 'Open the ledger of {{name}}',
    loadFailed: "Couldn't load the report. Refresh the page to try again.",
    export: {
      button: 'Export',
      xlsx: 'Excel (.xlsx)',
      pdf: 'PDF',
      started: "Preparing the {{format}} file. The bell tells you when it's ready.",
      // Step 21c: the menu's last item. It opens the schedule dialog with the page's filters.
      schedule: 'Email on a schedule',
    },
    trialBalance: {
      title: 'Trial balance',
      description:
        "Each account's opening balance, what moved in the period, and its closing balance",
      opening: 'Opening',
      debit: 'Debit',
      credit: 'Credit',
      closing: 'Closing',
      emptyTitle: 'Nothing posted in these dates',
      emptyBody: 'Pick other dates, or post the first entries from the journal.',
    },
    profitAndLoss: {
      title: 'Profit and loss',
      description: 'Income and expenses of a period, and the profit they leave',
      netProfit: 'Net profit',
      emptyTitle: 'No income or expenses in these dates',
      emptyBody: 'Pick other dates, or post sales and costs from the journal.',
    },
    balanceSheet: {
      title: 'Balance sheet',
      description: 'What the company owns and owes on a day',
      profitNotClosed: 'Profit not yet closed',
      profitNotClosedHint: 'Income minus expenses since the last year-end close',
      liabilitiesAndEquity: 'Total liabilities and equity',
      emptyTitle: 'Nothing on the books on this day',
      emptyBody: 'Pick a later day, or post the opening balances first.',
    },
    // Step 21b. The sales and purchase reports also use period, from, to, branch, allBranches,
    // total, range, asOf, asAt, loadFailed and export above.
    groupBy: 'Group by',
    customerGroup: 'Customer group',
    supplierGroup: 'Supplier group',
    allGroups: 'All groups',
    category: 'Category',
    allCategories: 'All categories',
    // The filter takes the categories under the chosen one too (decision 13)
    categoryHint: 'Its sub-categories count too.',
    // These reports are made on the server, never from the device's copy
    needsConnection: 'Reports are made on the server. Connect to the internet to see them.',
    // The crit empty state of a report that could not load; the button is common.retry
    loadFailedTitle: "Couldn't load the report",
    loadFailedBody: 'Check the connection, then try again.',
    // The books' figure beside a report's total: the sales account, or the receivable or payable
    // account. amount = whole taka.
    inBooks: 'In the books: {{amount}}',
    booksAgree: 'Books agree',
    booksOutBy: 'Out by {{amount}}',
    sales: {
      title: 'Sales report',
      description: 'What was sold in a period, net of discounts and returns, before VAT',
      // The "Group by" options, and the first column's header
      groups: {
        customer: 'Customer',
        product: 'Product',
        category: 'Category',
        branch: 'Branch',
        month: 'Month',
      },
      // A row for the lines that have no customer or no category, so the rows add up to the total
      rowKinds: {
        walk_in: 'Walk-in customers',
        no_category: 'No category',
      },
      // Under the walk-in row's name: where its sales come from
      rowKindHints: {
        walk_in: 'POS sales with no customer',
      },
      // Under the totals in the KPI strip. percent = one decimal, like the column.
      kpiHints: {
        gross: 'Invoices and POS sales',
        returns: 'Credit notes and POS returns',
        margin: '{{percent}}% of net sales',
      },
      columns: {
        quantity: 'Quantity',
        gross: 'Sold',
        returns: 'Returns',
        net: 'Net sales',
        cost: 'Cost',
        margin: 'Margin',
        marginPercent: 'Margin %',
      },
      // Under the table. Why the report and the books can differ (decision 2), and why there is
      // no books' figure with a customer group or a category.
      booksHint:
        'The books count the sales account less sales returns. A journal entry written by hand on those accounts makes the two differ.',
      noBooks:
        'A customer group or a category has no figure in the books: journal lines carry neither.',
      // With the cost columns only (decision 3)
      costHint:
        'Cost is what the sold goods cost, dated by the invoice or the POS sale. The books date a challan’s cost by the challan, so a month here can differ from the profit and loss.',
      emptyTitle: 'Nothing sold in these dates',
      emptyBody: 'Pick other dates or filters, or post an invoice or make a POS sale.',
    },
    purchases: {
      title: 'Purchase report',
      description: 'What was billed in a period, less debit notes, before VAT',
      groups: {
        supplier: 'Supplier',
        product: 'Product',
        account: 'Expense account',
        month: 'Month',
      },
      // One row each for what the group has no row for (decision 11)
      rowKinds: {
        expenses: 'Expenses',
        products: 'Products',
      },
      rowKindHints: {
        expenses: 'The bills’ account lines and expenses together',
        products: 'The bills’ product lines together',
      },
      kpiHints: {
        gross: 'Posted supplier bills',
        returns: 'Taken off the bills',
      },
      columns: {
        quantity: 'Quantity',
        gross: 'Billed',
        returns: 'Debit notes',
        net: 'Net purchases',
      },
      // A category keeps product lines only
      categoryHint:
        'Its sub-categories count too. Account lines and expenses have no category, so they drop out.',
      emptyTitle: 'Nothing bought in these dates',
      emptyBody: 'Pick other dates or filters, or post a supplier bill.',
    },
    // What the receivables and payables agings share
    aging: {
      show: 'Show',
      shows: {
        all: 'Everyone',
        overdue: 'Overdue only',
      },
      // Days past the due date (the buckets of the contract)
      buckets: {
        current: 'Current',
        days1To30: '1–30 days',
        days31To60: '31–60 days',
        days61To90: '61–90 days',
        over90: 'Over 90 days',
      },
      columns: {
        due: 'Total due',
        advances: 'Advances',
        balance: 'Balance',
      },
      // The KPI strip: the buckets after Current together, and the oldest of them
      overdue: 'Overdue',
      over90: '{{amount}} over 90 days',
      balanceHint: 'Total due less advances',
      // The empty state of "Overdue only" switches back to everyone
      showEveryone: 'Show everyone',
      documentsSubtitle: 'The oldest due date first',
      bucketsHint: 'Days past the due date. Current is not due yet, or due on this day.',
      // A day after today is allowed
      futureHint: 'A day after today shows what will be overdue by then if nothing is paid.',
      // With "Overdue only" there is no books' figure
      noLedger:
        'The books know nothing of due dates, so “Overdue only” has no figure in the books.',
      // The party's row opens its page at the same day
      openParty: 'See what {{name}} has open',
      // The party's page: the documents behind the row, oldest due date first
      documentColumns: {
        number: 'Number',
        date: 'Date',
        dueDate: 'Due date',
        total: 'Total',
        open: 'Still open',
        daysOverdue: 'Overdue',
        bucket: 'Age',
      },
      notDue: 'Not due',
      daysOverdue_one: '{{count}} day',
      daysOverdue_other: '{{count}} days',
      advancesTitle: 'Advances',
      advanceColumns: {
        number: 'Number',
        date: 'Date',
        amount: 'Not applied',
      },
      partyDescription: 'What was open on {{date}}, document by document',
      partyEmptyTitle: 'Nothing open on this day',
      partyEmptyBody: '{{name}} had no open document and no advance on {{date}}. Pick another day.',
    },
    arAging: {
      title: 'Receivables aging',
      description: 'What each customer owes on a day, by how long it has been due',
      party: 'Customer',
      // A balance below zero: the customer paid more than they owe
      inAdvance: '{{amount}} in advance',
      ledgerHint:
        'The receivable account on this day. Opening balances, journal entries written by hand and a receipt voided after this day make the two differ.',
      openCount_one: '{{count}} open invoice',
      openCount_other: '{{count}} open invoices',
      documentsTitle: 'Open invoices',
      advancesHint: 'Received, not applied yet',
      advancesSubtitle: 'Money received or credited and not applied to an invoice yet',
      advanceKinds: {
        receipt: 'Money receipt',
        credit_note: 'Credit note',
      },
      emptyTitle: 'No customer owes anything on this day',
      emptyBody:
        'Pick another day, or post an invoice. Invoices still open and money received but not applied show here.',
      overdueEmptyTitle: 'Nothing overdue on this day',
      overdueEmptyBody: 'Every open invoice is still within its terms. Show everyone to see them.',
    },
    apAging: {
      title: 'Payables aging',
      description: 'What is owed to each supplier on a day, by how long it has been due',
      party: 'Supplier',
      // A balance below zero: the supplier owes the company (an advance paid, a debit note)
      inAdvance: 'They owe you {{amount}}',
      ledgerHint:
        'The payable account on this day. Opening balances, journal entries written by hand and a payment voided after this day make the two differ.',
      openCount_one: '{{count}} open bill',
      openCount_other: '{{count}} open bills',
      documentsTitle: 'Open bills',
      // Under our number: the number on the paper the supplier sent
      supplierBill: 'Their bill {{number}}',
      advancesHint: 'Paid, not applied yet',
      advancesSubtitle: 'Money paid or debited and not applied to a bill yet',
      advanceKinds: {
        payment: 'Supplier payment',
        debit_note: 'Debit note',
      },
      emptyTitle: 'Nothing is owed to suppliers on this day',
      emptyBody:
        'Pick another day, or post a supplier bill. Bills still open and money paid but not applied show here.',
      overdueEmptyTitle: 'Nothing overdue on this day',
      overdueEmptyBody: 'Every open bill is still within its terms. Show everyone to see them.',
    },
    // Step 21c. The VAT report also uses presets, branch, allBranches, range, booksAgree,
    // booksOutBy, needsConnection, loadFailedTitle, loadFailedBody and export above.
    vat: {
      title: 'VAT report',
      description: 'The VAT charged and paid in a period, by rate, to prepare the monthly return',
      // It helps with Mushak 9.1, which comes in Phase 2; it is not the return
      notReturn: 'Use it to fill in Mushak 9.1. It is not the return itself.',
      kpis: {
        output: 'Output VAT',
        input: 'Input VAT',
        net: 'Net VAT',
      },
      kpiHints: {
        // amount = what came off, already left out of the VAT above it
        outputReturned: '{{amount}} taken off by credit notes and POS returns',
        inputReturned: '{{amount}} taken off by debit notes',
        // Decision 2: this VAT stays in the input VAT, as in the books; the line says which
        // bills to check
        withoutMushak: '{{amount}} on bills with no Mushak 6.3 number',
        // Under the net VAT, which the strip shows without its sign
        payable: 'To pay',
        carryForward: 'To carry forward',
        nothing: 'Nothing to pay',
      },
      // A net VAT below zero in the table: never a bare minus
      carry: '{{amount}} to carry forward',
      // As the VAT rates show everywhere: "VAT 15% · 15%"
      rate: '{{name}} · {{percent}}%',
      columns: {
        rate: 'VAT rate',
        outputNet: 'Sales before VAT',
        outputVat: 'Output VAT',
        inputNet: 'Purchases before VAT',
        inputVat: 'Input VAT',
        netVat: 'Net VAT',
      },
      // The books' line has one figure for each side, each with its own pill
      inBooksOutput: 'Output VAT in the books: {{amount}}',
      inBooksInput: 'Input VAT in the books: {{amount}}',
      booksHint:
        'The books count the output VAT and input VAT accounts. A journal entry written by hand on them makes the two differ.',
      documents: {
        title: 'Documents',
        subtitle: 'Every posted document with VAT in these dates, oldest first',
        sides: { output: 'Output', input: 'Input' },
        // VAT_DOCUMENT_KINDS in the contract
        kinds: {
          invoice: 'Invoice',
          pos_sale: 'POS sale',
          credit_note: 'Credit note',
          pos_return: 'POS return',
          bill: 'Supplier bill',
          debit_note: 'Debit note',
        },
        columns: {
          number: 'Number',
          date: 'Date',
          customer: 'Customer',
          supplier: 'Supplier',
          bin: 'BIN',
          mushak: 'Mushak number',
          net: 'Before VAT',
          vat: 'VAT',
        },
        walkIn: 'Walk-in customer',
        // A bill without its Mushak 6.3 number: the input VAT to check
        noMushak: 'No Mushak 6.3',
        emptyOutput: 'No sales with VAT in these dates.',
        emptyInput: 'No purchases with VAT in these dates.',
      },
      emptyTitle: 'No VAT in these dates',
      emptyBody: 'Pick other dates, or post an invoice or a supplier bill with VAT.',
    },
    // Step 21c. Also uses presets, category, allCategories, categoryHint and the rest above.
    // The words match the exported file's (apps/api/src/reports/export/copy.ts).
    stockMovement: {
      title: 'Stock movement',
      description:
        'What each product opened with, what came in and went out, and what it closed with',
      warehouse: 'Warehouse',
      allWarehouses: 'All warehouses',
      show: 'Show',
      shows: { moved: 'Only what moved', all: 'Also what did not move' },
      kpis: {
        variants: 'Products',
        openingValue: 'Opening value',
        closingValue: 'Closing value',
      },
      // Why the strip has no total quantity
      kpiHints: {
        variants: 'In each product’s base unit, so the quantities have no total',
      },
      columns: {
        product: 'Product',
        opening: 'Opening',
        purchased: 'Purchased',
        sold: 'Sold',
        transfers: 'Transfers',
        adjusted: 'Adjusted',
        closing: 'Closing',
        openingValue: 'Opening value',
        closingValue: 'Closing value',
      },
      // Under the table: where a return goes, and what a minus in Transfers means (decision 25)
      returnsHint:
        'A return comes off its own column: a sales return off Sold, a purchase return off Purchased.',
      transfersHint:
        'With every warehouse, a received transfer adds up to zero. A minus in Transfers is stock still on the way.',
      openCard: 'Open the stock card of {{name}}',
      emptyTitle: 'Nothing moved in these dates',
      emptyBody: 'Pick other dates or filters, or show what did not move too.',
      emptyAllBody: 'No product had stock or moved. Pick other dates or filters.',
    },
  },
  exports: {
    title: 'Exports',
    description: 'Files you exported from the reports, newest first',
    columns: {
      report: 'Report',
      format: 'File',
      status: 'Status',
      created: 'Asked for',
    },
    statuses: {
      pending: 'Preparing',
      ready: 'Ready',
      failed: 'Failed',
    },
    download: 'Download',
    downloadFailed: "Couldn't get the file. Try again in a moment.",
    emptyTitle: 'No exports yet',
    emptyBody: 'Open a report, like the trial balance, and choose Export. The file shows up here.',
    loadFailed: "Couldn't load your exports. Refresh the page to try again.",
  },
  // Step 21c: reports that go by email on a schedule. The dialog opens from a report's Export
  // menu; the page lists the workspace's schedules.
  reportSchedules: {
    title: 'Scheduled emails',
    description: 'Reports that go by email by themselves, with their own dates each time',
    newTitle: 'Email the {{report}} on a schedule',
    newDescription: 'Each person gets their own file, with what their role may see.',
    editTitle: 'Change the {{report}} email',
    format: 'File',
    frequency: 'How often',
    frequencies: { daily: 'Every day', weekly: 'Every week', monthly: 'Every month' },
    // What each email covers (decision 8). The day it goes is never in it.
    periods: {
      daily: 'Each email has yesterday.',
      weekly: 'Each email has the 7 days up to yesterday.',
      monthly: 'Each email has the whole month before.',
    },
    // An aging or a balance sheet shows one day
    asOfHint: 'The report shows the last day of that period.',
    weekday: 'Day',
    // 0 = Sunday in the contract; the page keeps the order in a list of these keys
    weekdays: {
      sunday: 'Sunday',
      monday: 'Monday',
      tuesday: 'Tuesday',
      wednesday: 'Wednesday',
      thursday: 'Thursday',
      friday: 'Friday',
      saturday: 'Saturday',
    },
    dayOfMonth: 'Day of the month',
    dayOfMonthHint: 'Up to the 28th, so every month has it.',
    hour: 'Time',
    hourHint: 'In the workspace’s time zone, {{timeZone}}.',
    recipients: 'Send to',
    recipientsHint: 'Members who may read this report. Up to {{count}}.',
    noCandidates: 'Nobody may read this report yet. Give a role its permission on the Roles page.',
    filters: 'Filters',
    // Decision 10: the filters are kept and never change
    filtersHint:
      'The filters on the page now go with every email. For other filters, make a new email from the report.',
    noFilters: 'None',
    fixedHint:
      'The report and its filters stay as they were made. For others, make a new email from the report.',
    create: 'Schedule email',
    save: 'Save changes',
    // date = the first run, as a date and time in the workspace's time zone
    created: 'The {{report}} is scheduled. The first email goes on {{date}}.',
    updated: 'The {{report}} email is changed',
    // In the list. time = "08:00"; weekday = one of the weekdays above
    when: {
      daily: 'Every day at {{time}}',
      weekly: 'Every {{weekday}} at {{time}}',
      monthly: 'Day {{day}} of every month at {{time}}',
    },
    columns: {
      report: 'Report',
      when: 'When',
      recipients: 'Sent to',
      nextRun: 'Next email',
      status: 'Status',
      // Screen readers only: the column of each row's menu
      actions: 'Actions',
    },
    statuses: { active: 'Active', paused: 'Paused' },
    // Under the Paused pill
    pausedReasons: {
      manual: 'Someone paused it. Resume it to send it again.',
      no_recipients:
        'Nobody on it may read the report any more. Add someone who may, then resume it.',
    },
    recipientCount_one: '{{count}} person',
    recipientCount_other: '{{count}} people',
    // Someone on the schedule who left, or lost the report's permission
    cannotReceive: 'Gets nothing: may not read this report now',
    cannotReceiveCount_one: '{{count}} person gets nothing',
    cannotReceiveCount_other: '{{count}} people get nothing',
    lastRun: 'Last sent {{date}}',
    notSentYet: 'Not sent yet',
    createdBy: 'Made by {{name}}',
    // Decision 6: up to 20 in a workspace
    count: '{{count}} of {{max}} scheduled emails',
    actionsFor: 'Actions for {{report}}',
    edit: 'Change',
    pause: 'Pause',
    resume: 'Resume',
    delete: 'Delete',
    paused: 'The {{report}} email is paused',
    resumed: 'The {{report}} email is on again',
    deleteTitle: 'Delete this scheduled email?',
    deleteBody: 'Nobody gets it any more. Files already sent stay on each person’s Exports page.',
    deleteConfirm: 'Delete schedule',
    deleted: 'The {{report}} email is deleted',
    // Under the report's name in the list (filterNames in the contract)
    filterLines: {
      branch: 'Branch: {{name}}',
      warehouse: 'Warehouse: {{name}}',
      group: 'Group: {{name}}',
      category: 'Category: {{name}}',
      // The sales and purchase reports' Group by; name = the group's word ("Customer")
      groupBy: 'Group by: {{name}}',
    },
    emptyTitle: 'No scheduled emails yet',
    emptyBody: 'Open a report, like the sales report, choose Export, then Email on a schedule.',
    loadFailed: "Couldn't load the scheduled emails. Refresh the page to try again.",
  },
  products: {
    title: 'Products',
    description: 'Everything you buy, make, keep in stock or sell',
    add: 'Add product',
    import: 'Import',
    searchLabel: 'Search products',
    searchPlaceholder: 'Name, code, SKU or barcode',
    category: 'Category',
    allCategories: 'All categories',
    show: 'Show',
    statuses: { active: 'Active', archived: 'Archived' },
    columns: {
      product: 'Product',
      variants: 'Variants',
      unit: 'Unit',
      tracking: 'Tracking',
      price: 'Sale price',
      // The average cost per base unit, with inventory.stock.value only
      cost: 'Buying price',
      // Step 32: in the shop, a draft there, or neither (storefront.manage, online)
      shop: 'Shop',
    },
    // Step 32: tick products, then add them to the shop
    bulk: {
      label: 'Selected products',
      selectAll: 'Select every product shown',
      selectRow: 'Select {{name}}',
      selected_one: '{{formatted}} selected',
      selected_other: '{{formatted}} selected',
      clear: 'Clear',
      addToShop: 'Add to shop',
      shopFailed: "Couldn't load which products are in the shop. Refresh the page to try again.",
    },
    variantCount_one: '{{count}} variant',
    variantCount_other: '{{count}} variants',
    simple: 'One version',
    emptyTitle: 'No products yet',
    emptyBody:
      "Add your first product, like a buyer's polo shirt style or a strip of Napa, or import them all from a CSV file.",
    noMatchTitle: 'No product matches "{{query}}"',
    noMatchBody: 'Check the spelling, or search by code, SKU or barcode.',
    archivedEmptyTitle: 'No archived products',
    archivedEmptyBody: 'A product you archive shows up here. Archive what you no longer sell.',
    archivedOfflineBody:
      'Archived products are not kept on this device. Connect to the internet to see them.',
    loadFailed: "Couldn't load the products. Refresh the page to try again.",
    costsOffline: 'Buying prices need a connection.',
    costsFailed: "Couldn't load the buying prices. Refresh the page to try again.",
    // The product page's buying price card: the average cost from the stock's books, never typed
    cost: {
      title: 'Buying price',
      subtitle:
        'The average cost of one {{unit}}, from what was bought. It changes by itself after a goods receipt, a stock adjustment with a cost or a revaluation.',
      per: 'per {{unit}}',
      range: '{{min}} – {{max}}',
      rangeHint: 'The variants cost different amounts. Each one’s cost is on its stock card.',
      notBought:
        'Not bought yet. The buying price shows after the first goods receipt or a stock adjustment with a cost.',
      stockCard: 'Stock card',
      stockCards: 'Stock cards',
    },
    readOnly:
      'You can see the products. To change them, ask for the inventory.product.manage permission.',
    back: 'Products',
    newTitle: 'New product',
    editTitle: 'Edit {{code}}',
    notFound: "This product doesn't exist, or it was deleted.",
    sections: {
      basics: 'Basics',
      units: 'Units and packs',
      unitsHint:
        'Stock is always counted in the base unit. Packs are bigger units the product also comes in.',
      variants: 'Versions',
      variantsHint: 'Sizes, colours or other options, each with its own SKU, barcode and price.',
      tracking: 'Stock tracking',
      trackingHint:
        'How each unit in stock is told apart. Batches and serial numbers are entered when goods arrive.',
      details: 'More details',
      detailsHint: "Your workspace's own fields. Add more on the Custom fields page.",
    },
    fields: {
      name: 'Name',
      namePlaceholder: 'Pique polo shirt',
      code: 'Code',
      codeHint: 'Leave empty for the next number, like P-00042.',
      type: 'Type',
      category: 'Category',
      noCategory: 'No category',
      description: 'Description',
      baseUnit: 'Base unit',
      salesUnit: 'Sell in',
      purchaseUnit: 'Buy in',
      sku: 'SKU',
      skuHint: 'Leave empty to make one from the code.',
      barcode: 'Barcode',
      price: 'Sale price per {{unit}}',
      priceWithVat: 'Includes VAT',
      priceWithoutVat: 'Before VAT',
      taxRate: 'VAT rate',
      defaultTaxRate: 'Workspace default: {{name}}',
      taxRateHint: 'Keep the default unless this product is taxed at another rate, or is exempt.',
      tracking: 'Tracking',
      hasExpiry: 'Batches have an expiry date',
      originCountry: 'Country of origin',
      originCountryHint: 'Shown as a badge in the online shop. Empty shows no badge.',
      noCountry: 'Not set',
      searchCountries: 'Search countries',
      noCountryMatches: 'No country matches',
    },
    types: { goods: 'Goods (kept in stock)', service: 'Service (not stocked)' },
    trackings: { none: 'None', batch: 'Batch or lot', serial: 'Serial number' },
    trackingHints: {
      none: 'Every unit is the same, like T-shirts or rice.',
      batch: 'Each delivery has a lot number, like medicine or food.',
      serial: 'Each unit has its own number, like phones (IMEI) or machines.',
    },
    kinds: { simple: 'One version', variants: 'With variants' },
    kindLabel: 'Versions',
    simpleLocked: 'Keep one variant to go back to one version.',
    options: {
      name: 'Option',
      namePlaceholder: 'Size',
      values: 'Values',
      valuesPlaceholder: 'S, M, L, XL',
      valuesHint: 'Separate them with commas.',
      add: 'Add an option',
      remove: 'Remove option {{number}}',
      generate: 'Create the variants',
      generateHint:
        'After changing the options, create the variants again. Existing ones keep their SKU, barcode and price.',
    },
    variantsTable: {
      label: 'Variants',
      variant: 'Variant',
      archived: 'Archived',
      remove: 'Remove {{name}}',
      empty: 'Add the options and their values, then create the variants.',
    },
    packs: {
      label: 'Packs',
      unit: 'Pack',
      placeholder: 'Pick a unit',
      factor: 'Holds',
      barcode: 'Pack barcode',
      // The pack's own sale price (a box of 42 for ৳750); empty = the base unit's price × size
      price: 'Pack price',
      priceHint: 'Empty = {{price}} × {{factor}} = {{amount}}',
      priceHintNone: 'Empty = the {{base}} price × what it holds',
      add: 'Add a pack',
      remove: 'Remove pack {{number}}',
      number: 'Pack {{number}}',
      standard: 'A standard size, filled in for you.',
      line: '1 {{pack}} = {{factor}} {{base}}',
    },
    yes: 'Yes',
    no: 'No',
    choose: 'Choose',
    create: 'Add product',
    save: 'Save product',
    saving: 'Saving…',
    created: '{{name}} added',
    updated: '{{name}} saved',
    archive: 'Archive',
    restore: 'Restore',
    archivedToast: '{{name}} archived',
    restoredToast: '{{name}} restored',
    delete: 'Delete',
    confirmDelete: 'Delete {{code}}',
    deleteWarning: 'This cannot be undone. A product with stock or documents can only be archived.',
    deleted: '{{name}} deleted',
    archivedNotice: 'This product is archived: it is hidden from new documents.',
  },
  categories: {
    title: 'Product categories',
    description: 'Groups for your products, like Fabrics › Knit',
    add: 'Add category',
    addTo: 'Add a category to {{name}}',
    newTitle: 'Add category',
    editTitle: 'Edit {{name}}',
    parent: 'Inside',
    topLevel: 'Top level',
    name: 'Name',
    namePlaceholder: 'Polo shirts',
    productCount_one: '{{formatted}} product',
    productCount_other: '{{formatted}} products',
    created: '{{name}} added',
    updated: '{{name}} saved',
    delete: 'Delete',
    confirmDelete: 'Delete {{name}}',
    deleteWarning: 'Only an empty category can be deleted.',
    deleted: '{{name}} deleted',
    expand: 'Show the categories in {{name}}',
    collapse: 'Hide the categories in {{name}}',
    expandAll: 'Expand all',
    collapseAll: 'Collapse all',
    searchLabel: 'Search categories',
    searchPlaceholder: 'Search categories',
    noMatchTitle: 'No category matches "{{query}}"',
    noMatchBody: 'Check the spelling, or add the category.',
    emptyTitle: 'No categories yet',
    emptyBody:
      'Add groups like Fabrics, Trims and Finished garments, then sort your products into them.',
    loadFailed: "Couldn't load the categories. Refresh the page to try again.",
    readOnly: 'To change the categories, ask for the inventory.product.manage permission.',
  },
  units: {
    title: 'Units',
    description: 'How your products are counted, weighed and measured',
    add: 'Add unit',
    newTitle: 'Add unit',
    editTitle: 'Edit {{code}}',
    code: 'Code',
    codeHint: 'Short, like pcs or kg',
    name: 'Name',
    namePlaceholder: 'Pieces',
    dimension: 'Measures',
    dimensions: {
      count: 'Count',
      weight: 'Weight',
      length: 'Length',
      area: 'Area',
      volume: 'Volume',
    },
    references: {
      count: 'pcs',
      weight: 'kg',
      length: 'm',
      area: 'm²',
      volume: 'l',
    },
    ratio: 'Size',
    ratioHint:
      'How many {{reference}} one is. Leave empty for a pack, like a box, whose size each product says.',
    decimals: 'Decimals',
    decimalsHint: 'How many decimals a quantity may have: 0 for pieces, 3 for 1.250 kg.',
    fixed: 'What it measures and its size stay as they were made.',
    columns: { unit: 'Unit', measures: 'Measures', size: 'Size', decimals: 'Decimals' },
    pack: 'Pack, size set per product',
    sizeLine: '1 {{code}} = {{ratio}} {{reference}}',
    showArchived: 'Show archived',
    archived: 'Archived',
    archive: 'Archive',
    restore: 'Restore',
    delete: 'Delete',
    confirmDelete: 'Delete {{code}}',
    deleteWarning: 'Only a unit that no product uses can be deleted.',
    created: '{{code}} added',
    updated: '{{code}} saved',
    archivedToast: '{{code}} archived',
    restoredToast: '{{code}} restored',
    deleted: '{{code}} deleted',
    emptyTitle: 'No units yet',
    emptyBody: 'Add the units you count in, like pcs, kg, yard or box.',
    loadFailed: "Couldn't load the units. Refresh the page to try again.",
    readOnly: 'To change the units, ask for the inventory.product.manage permission.',
  },
  customFields: {
    title: 'Custom fields',
    description: 'Your own fields on products, like Generic name or GSM',
    add: 'Add field',
    newTitle: 'Add field',
    editTitle: 'Edit {{label}}',
    label: 'Label',
    labelPlaceholder: 'Generic name',
    key: 'Column name in imports',
    keyHint: 'Small letters, digits and _. It stays as it is made.',
    type: 'Type',
    types: {
      text: 'Text',
      number: 'Number',
      date: 'Date',
      select: 'Choice from a list',
      boolean: 'Yes or no',
    },
    options: 'Choices',
    optionsHint: 'One per line',
    required: 'Must be filled in',
    requiredPill: 'Required',
    columns: { field: 'Field', type: 'Type', column: 'Import column' },
    archived: 'Archived',
    archive: 'Archive',
    restore: 'Restore',
    showArchived: 'Show archived',
    created: '{{label}} added',
    updated: '{{label}} saved',
    archivedToast: '{{label}} archived',
    restoredToast: '{{label}} restored',
    emptyTitle: 'No custom fields yet',
    emptyBody:
      'Add the details your products need, like Generic name for medicines or GSM for fabric.',
    loadFailed: "Couldn't load the custom fields. Refresh the page to try again.",
    readOnly: 'To change the custom fields, ask for the core.settings.manage permission.',
  },
  imports: {
    title: 'Import products',
    description: 'Add many products at once from a CSV file',
    howTitle: 'How it works',
    how: {
      template:
        'Download the template and fill in one row per product. Rows with the same code are the sizes or colours of one product.',
      save: 'In Excel, save it with File → Save as → CSV UTF-8.',
      upload:
        'Upload it here. Every row is checked first: if one is wrong, nothing is imported and you see what to fix.',
    },
    template: 'Download the template',
    file: 'CSV file',
    fileHint: 'Up to 10,000 rows and 5 MB',
    submit: 'Import',
    uploading: 'Uploading…',
    started: '{{file}} is being imported. You will hear when it is done.',
    uploadFailed: "The file couldn't be uploaded. Try again.",
    history: 'Imports',
    historySubtitle: 'Every import in this workspace, newest first',
    columns: { file: 'File', by: 'By', status: 'Status', result: 'Result' },
    statuses: {
      uploading: 'Uploading',
      queued: 'Importing',
      done: 'Imported',
      failed: 'Not imported',
    },
    products_one: '{{formatted}} product',
    products_other: '{{formatted}} products',
    problems_one: '{{count}} problem',
    problems_other: '{{count}} problems',
    showProblems: 'See problems',
    problemsTitle: 'Problems in {{file}}',
    problemsDescription: 'Nothing was imported. Fix these cells and import the file again.',
    row: 'Row',
    column: 'Column',
    problem: 'Problem',
    wholeFile: 'Whole file',
    moreProblems: 'The first {{shown}} of {{count}} problems are listed.',
    emptyTitle: 'No imports yet',
    emptyBody: 'Download the template, fill in your products and import the file.',
    loadFailed: "Couldn't load the imports. Refresh the page to try again.",
    readOnly: 'To import products, ask for the inventory.product.manage permission.',
  },
  warehouses: {
    title: 'Warehouses',
    description: 'Where stock is kept: stores, depots and back rooms, each in a branch',
    add: 'Add warehouse',
    newTitle: 'Add a warehouse',
    editTitle: 'Edit {{code}}',
    code: 'Code',
    codeHint: '2–10 capital letters or digits',
    name: 'Name',
    branch: 'Branch',
    address: 'Address',
    show: 'Show',
    statuses: { active: 'Active', archived: 'Archived' },
    columns: { warehouse: 'Warehouse', branch: 'Branch', status: 'Status' },
    archive: 'Archive',
    restore: 'Restore',
    created: '{{name}} added',
    updated: 'Changes to {{name}} saved',
    archivedToast: '{{name}} archived',
    restoredToast: '{{name}} restored',
    readOnly:
      'Ask a workspace owner for the inventory.warehouse.manage permission to change warehouses.',
    emptyTitle: 'No warehouses yet',
    emptyBody:
      'Add the places you keep stock: a finished goods store, a depot, a shop’s back room.',
    emptyArchivedTitle: 'No archived warehouses',
    emptyArchivedBody: 'A depot you close can be archived once its stock is moved out.',
    loadFailed: "Couldn't load the warehouses. Refresh the page to try again.",
  },
  stock: {
    title: 'Stock on hand',
    description: 'What is in each warehouse now, from every posted movement',
    searchLabel: 'Search stock',
    searchPlaceholder: 'Name, code or SKU, or scan a barcode or IMEI',
    warehouse: 'Warehouse',
    allWarehouses: 'All warehouses',
    category: 'Category',
    allCategories: 'All categories',
    show: 'Show',
    filters: { all: 'All', in_stock: 'In stock', low: 'Low' },
    columns: {
      product: 'Product',
      onHand: 'On hand',
      inTransit: 'In transit',
      onOrder: 'On order',
      incoming: 'Incoming',
      unitCost: 'Average cost',
      value: 'Value',
      status: 'Status',
    },
    statuses: { low: 'Low', out: 'Out of stock', negative: 'Below zero', archived: 'Archived' },
    newAdjustment: 'New adjustment',
    newTransfer: 'New transfer',
    // Under the "On order" column header: why it is not taken off "On hand"
    onOrderHint: 'Ordered by customers, not delivered yet. Nothing is held for it.',
    // Under the "Incoming" column header: why it is not in "On hand" yet
    incomingHint:
      'Still to come on approved purchase orders. Not on hand until a goods receipt is posted.',
    emptyTitle: 'No stock yet',
    emptyBody:
      'Post your opening stock with an adjustment: every product counted on your first day, warehouse by warehouse.',
    noMatchTitle: 'Nothing matches “{{query}}”',
    noMatchBody: 'Try part of the name, or scan the barcode again.',
    lowEmptyTitle: 'Nothing is low',
    lowEmptyBody: 'Set reorder levels on a product’s stock page to see here what runs low.',
    loadFailed: "Couldn't load the stock. Refresh the page to try again.",
    back: 'Stock on hand',
    cardFailed: 'This product is not stocked, or no longer exists.',
    kpis: {
      onHand: 'On hand',
      inTransit: 'In transit',
      places: 'Warehouses with stock',
      unitCost: 'Average cost',
      value: 'Stock value',
    },
    noCost: 'No cost yet',
    byWarehouse: 'By warehouse',
    byWarehouseSubtitle: 'On hand, on its way, and when to order more',
    level: 'Reorder level',
    levelAt: 'At {{quantity}}',
    levelOrder: 'Order {{quantity}}',
    noLevel: 'Not set',
    setLevel: 'Set the reorder level at {{warehouse}}',
    levelTitle: 'Reorder level at {{warehouse}}',
    levelDescription: 'You hear in the bell when stock here falls to this level.',
    minQuantity: 'Reorder when stock falls to',
    reorderQuantity: 'Order quantity',
    levelSaved: 'Reorder level saved',
    levelCleared: 'Reorder level cleared',
    clearLevel: 'Clear level',
    batchesTitle: 'Batches',
    batchesSubtitle: 'First expiry, first out: the top batch goes first',
    lot: 'Lot',
    made: 'Made',
    expires: 'Expires',
    noExpiry: 'No expiry',
    serialsTitle: 'Serial numbers',
    serialsSubtitle: 'In stock, and on their way between warehouses',
    inTransitPlace: 'In transit',
    historyTitle: 'History',
    historySubtitle: 'Every posted movement, with the running balance',
    from: 'From',
    to: 'To',
    opening: 'Opening balance',
    closing: 'Closing balance',
    history: {
      date: 'Date',
      document: 'Document',
      warehouse: 'Warehouse',
      detail: 'Batch or serial',
      in: 'In',
      out: 'Out',
      balance: 'Balance',
      value: 'Value',
    },
    kinds: {
      adjustment: 'Adjustment',
      transfer_out: 'Sent',
      transfer_in: 'Received',
      revaluation: 'Revaluation',
      delivery: 'Delivered',
      sales_return: 'Came back',
      purchase_receipt: 'Goods receipt',
      purchase_return: 'Sent back',
      pos_sale: 'Sold at a counter',
      pos_return: 'Came back to a counter',
    },
    historyEmpty: 'No movement in these dates.',
  },
  stockLines: {
    items: 'Items',
    addItems: 'Add items',
    pickerTitle: 'Add items',
    pickerDescription: 'Search, or scan a barcode. Each click adds a line.',
    pickerSearch: 'Search products',
    pickerEmpty: 'No stocked product matches.',
    add: 'Add',
    added: 'Added',
    inStock: '{{quantity}} in stock here',
    archived: 'Archived',
    line: 'Line {{number}}',
    remove: 'Remove line {{number}}',
    unit: 'Unit',
    quantity: 'Quantity',
    equals: '= {{quantity}}',
    lot: 'Lot number',
    expiresOn: 'Expiry date',
    manufacturedOn: 'Made on',
    batch: 'Batch',
    batchPlaceholder: 'Pick a batch',
    batchOption: '{{lot}} · {{quantity}} · {{expiry}}',
    pickFefo: 'Split by first expiry',
    fefoShort: 'Only {{quantity}} in all batches here',
    serials: 'Serial numbers',
    serialsHint: 'One per line. A scanner adds them one by one.',
    serialsCount: '{{count}} of {{wanted}} entered',
    noLines: 'No items yet. Add the products this document moves.',
    pickWarehouse: 'Pick the warehouse first: the search shows its stock.',
    unitCost: 'Unit cost',
    unitCostPer: 'Cost per {{unit}}',
    atAverage: 'At average cost',
    noAverage: 'No cost yet: enter one',
    lineValue: '= {{amount}}',
    value: 'Value',
    total: 'Total',
  },
  adjustments: {
    title: 'Stock adjustments',
    description:
      'Opening stock, counts, damage and samples: stock that comes or goes without a sale or a purchase',
    new: 'New adjustment',
    newTitle: 'New stock adjustment',
    draftTitle: 'Draft adjustment',
    back: 'Stock adjustments',
    date: 'Date',
    warehouse: 'Warehouse',
    direction: 'Direction',
    directions: { in: 'Stock in', out: 'Stock out' },
    reason: 'Reason',
    reasons: {
      opening: 'Opening stock',
      found: 'Found in a count',
      damaged: 'Damaged',
      expired: 'Expired',
      lost: 'Lost or stolen',
      sample: 'Free samples',
      internal_use: 'Used in the company',
      correction: 'Correction',
    },
    note: 'Note',
    notePlaceholder: 'Counted by Rafiq on 30 Sep; carton 14 water-damaged',
    show: 'Show',
    all: 'All',
    statuses: { draft: 'Draft', posted: 'Posted' },
    columns: {
      number: 'Number',
      date: 'Date',
      warehouse: 'Warehouse',
      reason: 'Reason',
      lines: 'Items',
      status: 'Status',
    },
    lineCount_one: '{{count}} item',
    lineCount_other: '{{count}} items',
    saveDraft: 'Save draft',
    post: 'Post adjustment',
    posting: 'Posting…',
    posted: '{{number}} posted',
    draftSaved: 'Draft saved',
    deleteDraft: 'Delete draft',
    confirmDelete: 'Delete this draft',
    deleteWarning: 'A deleted draft cannot be brought back.',
    deleted: 'Draft deleted',
    postHint:
      'Posting moves the stock. A posted adjustment never changes: post another one to correct it.',
    cantWrite:
      'You can view adjustments. Ask a workspace owner for the inventory.stock.adjust permission to write them.',
    postedOn: 'Posted {{date}}',
    entry: 'Journal entry',
    noEntry: 'No journal entry: the items moved had no cost',
    costHint:
      'Type what each item cost, per unit of its line. Leave it empty to use the average cost the item has now.',
    notFound: 'This adjustment no longer exists. A draft may have been deleted.',
    emptyTitle: 'No adjustments yet',
    emptyBody:
      'Start with your opening stock: one “Stock in” adjustment per warehouse, with the reason “Opening stock”.',
    loadFailed: "Couldn't load the adjustments. Refresh the page to try again.",
  },
  transfers: {
    title: 'Stock transfers',
    description: 'Stock sent between warehouses: out when it leaves, in when it arrives',
    new: 'New transfer',
    newTitle: 'New stock transfer',
    draftTitle: 'Draft transfer',
    back: 'Stock transfers',
    from: 'From',
    to: 'To',
    date: 'Send date',
    note: 'Note',
    notePlaceholder: 'Truck DM-TA 11-2233, driver Kamal',
    show: 'Show',
    all: 'All',
    statuses: { draft: 'Draft', in_transit: 'In transit', received: 'Received' },
    shortPill: 'Short',
    columns: {
      number: 'Number',
      route: 'From → To',
      sent: 'Sent',
      lines: 'Items',
      status: 'Status',
    },
    saveDraft: 'Save draft',
    send: 'Send transfer',
    sending: 'Sending…',
    sent: '{{number}} sent',
    draftSaved: 'Draft saved',
    deleteDraft: 'Delete draft',
    confirmDelete: 'Delete this draft',
    deleteWarning: 'A deleted draft cannot be brought back.',
    deleted: 'Draft deleted',
    sendHint:
      'Sending takes the stock out of the first warehouse. It is in transit until received.',
    cantWrite:
      'You can view transfers. Ask a workspace owner for the inventory.stock.transfer permission to send and receive them.',
    sentOn: 'Sent {{date}}',
    receivedOn: 'Received {{date}}',
    receiveTitle: 'Receive at {{warehouse}}',
    receiveSubtitle: 'Count what arrived. Anything less stays on this transfer as a shortage.',
    receiveDate: 'Arrived on',
    sentQuantity: 'Sent',
    receivedQuantity: 'Arrived',
    receive: 'Receive transfer',
    receiving: 'Receiving…',
    received: '{{number}} received',
    shortBy: 'Short by {{quantity}}',
    allArrived: 'All arrived',
    serialsArrived: 'Serial numbers that arrived',
    sentValue: 'Value sent',
    lostValue: 'Lost {{amount}}',
    entries: 'Journal entries',
    notFound: 'This transfer no longer exists. A draft may have been deleted.',
    emptyTitle: 'No transfers yet',
    emptyBody:
      'Send stock from your main store to a depot or a shop. It shows here while it is on the road.',
    loadFailed: "Couldn't load the transfers. Refresh the page to try again.",
  },
  expiry: {
    title: 'Batches and expiry',
    description: 'Every batch with stock, the soonest expiry first',
    within: 'Expiring',
    windows: { all: 'All', d30: 'In 30 days', d60: 'In 60 days', d90: 'In 90 days' },
    columns: {
      product: 'Product',
      lot: 'Lot',
      warehouse: 'Warehouse',
      expires: 'Expires',
      quantity: 'Quantity',
    },
    expired: 'Expired',
    daysLeft_one: '{{count}} day left',
    daysLeft_other: '{{count}} days left',
    noExpiry: 'No expiry',
    emptyTitle: 'No batch expires in this time',
    emptyBody:
      'Batches appear when stock of a batch-tracked product comes in with its lot number and expiry date.',
    loadFailed: "Couldn't load the batches. Refresh the page to try again.",
  },
  reorder: {
    title: 'Reorder',
    description: 'What has fallen to its reorder level, warehouse by warehouse',
    columns: {
      product: 'Product',
      warehouse: 'Warehouse',
      onHand: 'On hand',
      inTransit: 'In transit',
      incoming: 'Incoming',
      level: 'Reorder level',
      order: 'Order',
    },
    emptyTitle: 'Nothing to reorder',
    emptyBody:
      'Set a reorder level on a product’s stock page. It shows here when the stock falls to it.',
    loadFailed: "Couldn't load the reorder list. Refresh the page to try again.",
  },
  valuation: {
    title: 'Stock valuation',
    description: 'What the stock is worth at its average cost, and whether the books agree',
    searchLabel: 'Search stock',
    searchPlaceholder: 'Name, code or SKU',
    category: 'Category',
    allCategories: 'All categories',
    columns: {
      product: 'Product',
      quantity: 'On hand',
      unitCost: 'Average cost',
      value: 'Value',
    },
    kpis: {
      stock: 'In warehouses',
      inTransit: 'In transit',
      total: 'Stock value',
      books: 'In the books',
    },
    booksAgree: 'Books agree',
    booksOutBy: 'Out by {{amount}}',
    booksHint: '{{inventory}} and {{inTransit}}, today',
    noInTransitAccount: 'no goods in transit account chosen',
    revalue: 'Revalue stock',
    emptyTitle: 'No stock yet',
    emptyBody:
      'Post your opening stock with its cost. Its value shows here, and in the balance sheet.',
    noMatchTitle: 'Nothing matches “{{query}}”',
    noMatchBody: 'Try part of the name or the code.',
    loadFailed: "Couldn't load the stock values. Refresh the page to try again.",
  },
  revaluations: {
    title: 'Stock revaluations',
    description: 'New average costs, with the difference posted to the books',
    new: 'Revalue stock',
    newTitle: 'Revalue stock',
    back: 'Stock revaluations',
    date: 'Date',
    note: 'Note',
    notePlaceholder: 'Opening stock at the supplier invoice prices, checked by the auditor',
    columns: {
      number: 'Number',
      date: 'Date',
      lines: 'Items',
      difference: 'Difference',
    },
    lineColumns: {
      product: 'Product',
      quantity: 'On hand',
      oldCost: 'Cost now',
      oldValue: 'Value now',
      newCost: 'New cost',
      newValue: 'New value',
      difference: 'Difference',
    },
    lineCount_one: '{{count}} item',
    lineCount_other: '{{count}} items',
    line: 'Line {{number}}',
    remove: 'Remove line {{number}}',
    newCostPer: 'New cost per {{unit}}',
    noStock: 'No stock to revalue',
    noLines: 'No items yet. Add the products that need a new cost.',
    post: 'Post revaluation',
    posting: 'Posting…',
    posted: '{{number}} posted',
    postHint:
      'The difference goes to the books at once. A revaluation never changes: post another one to correct it.',
    entry: 'Journal entry',
    noEntry: 'No journal entry: no value changed',
    notFound: 'This revaluation does not exist.',
    emptyTitle: 'No revaluations yet',
    emptyBody:
      'Give the stock that came in before costs were kept its real value, or put a wrong cost right.',
    loadFailed: "Couldn't load the revaluations. Refresh the page to try again.",
  },
  taxRates: {
    title: 'VAT rates',
    subtitle:
      'What your products and sales lines charge. A product without its own rate uses the default.',
    add: 'Add rate',
    columns: {
      name: 'Name',
      kind: 'Kind',
      rate: 'Rate',
    },
    kinds: {
      standard: 'Standard',
      reduced: 'Reduced',
      zero_rated: 'Zero-rated',
      exempt: 'Exempt',
    },
    kindHints: {
      standard: 'The usual 15%.',
      reduced: 'A lower rate the NBR sets for some goods, like 10%, 7.5% or 5%.',
      zero_rated: 'Taxed at 0%, like exports. You can still claim the VAT you paid on purchases.',
      exempt: 'Outside VAT. You cannot claim the VAT you paid on purchases.',
    },
    percent: '{{rate}}%',
    default: 'Default',
    archived: 'Archived',
    newTitle: 'Add VAT rate',
    editTitle: 'Edit {{name}}',
    name: 'Name',
    namePlaceholder: 'VAT 7.5%',
    kind: 'Kind',
    rate: 'Rate',
    rateHint: 'A percentage, like 15 or 7.5',
    makeDefault: 'Use it for products without their own rate',
    defaultLocked: 'This is the default. To change it, make another rate the default.',
    archive: 'Archive',
    restore: 'Restore',
    created: '{{name}} added',
    updated: '{{name}} saved',
    archivedToast: '{{name}} archived',
    restoredToast: '{{name}} restored',
    emptyTitle: 'No VAT rates yet',
    emptyBody: 'Add the standard 15% first. Every product uses it until you give one another rate.',
    loadFailed: "Couldn't load the VAT rates. Refresh the page to try again.",
  },
  customers: {
    title: 'Customers',
    description: 'Dealers, shops and buyers you sell to, and what they owe',
    add: 'Add customer',
    searchLabel: 'Search customers',
    searchPlaceholder: 'Name, code, contact person or phone',
    group: 'Group',
    allGroups: 'All groups',
    allCustomers: 'All customers',
    show: 'Show',
    statuses: { active: 'Active', archived: 'Archived' },
    columns: {
      customer: 'Customer',
      phone: 'Phone',
      group: 'Group',
      terms: 'Terms',
      creditLimit: 'Credit limit',
      balance: 'Balance',
    },
    termsDays_one: '{{count}} day',
    termsDays_other: '{{count}} days',
    onReceipt: 'On receipt',
    noLimit: 'No limit',
    cashOnly: 'Cash only',
    emptyTitle: 'No customers yet',
    emptyBody:
      'Add your first customer, like a dealer in Chattogram or a pharmacy chain. What they owe shows here once their entries are posted.',
    noMatchTitle: 'No customer matches "{{query}}"',
    noMatchBody: 'Check the spelling, or search by code or phone number.',
    archivedEmptyTitle: 'No archived customers',
    archivedEmptyBody:
      'A customer you archive shows up here. Their history and what they owe stay.',
    archivedOfflineBody:
      'Archived customers are not kept on this device. Connect to the internet to see them.',
    balancesOffline: 'Balances need a connection',
    balancesFailed: "Couldn't load the balances. Refresh the page to try again.",
    loadFailed: "Couldn't load the customers. Refresh the page to try again.",
    readOnly:
      'You can see the customers. To change them, ask for the sales.customer.manage permission.',
    back: 'Customers',
    newTitle: 'New customer',
    editTitle: 'Edit {{code}}',
    notFound: "This customer doesn't exist, or it was deleted.",
    sections: {
      basics: 'Basics',
      terms: 'Sales terms',
      termsHint: 'Used on every sale to this customer.',
      addresses: 'Addresses',
      addressesHint:
        'One billing address for the invoice, and any shipping addresses for deliveries. The first shipping address is the default.',
    },
    fields: {
      code: 'Code',
      codeHint: 'Leave empty for the next number, like C-00042.',
      name: 'Name',
      namePlaceholder: 'Rahman Traders',
      group: 'Group',
      noGroup: 'No group',
      contactPerson: 'Contact person',
      contactPersonPlaceholder: 'Md. Kamal Hossain',
      phone: 'Phone',
      email: 'Email',
      bin: 'BIN',
      binHint: "The customer's 13-digit VAT registration number, printed on Mushak 6.3",
      paymentTerms: 'Payment terms',
      paymentTermsHint: 'Days from the invoice to its due date. 0 = due on receipt.',
      days: 'days',
      creditLimit: 'Credit limit',
      creditLimitHint: 'The most they may owe. Leave it empty for no limit; 0 means cash only.',
      priceList: 'Price list',
      noPriceList: "The products' own prices",
      documentLanguage: 'Document language',
      documentLanguageHint:
        'PDFs, emails and share links for this customer start in this language. You can pick the other one each time you send.',
      notes: 'Notes',
      notesPlaceholder: 'Takes deliveries before 11 am only. Pays by cheque on the 10th.',
    },
    addresses: {
      number: 'Address {{number}}',
      kind: 'Kind',
      kinds: { billing: 'Billing', shipping: 'Shipping' },
      label: 'Label',
      labelPlaceholder: 'Mirpur depot',
      address: 'Address',
      phone: 'Phone at this address',
      add: 'Add an address',
      remove: 'Remove address {{number}}',
      empty: 'No address yet. Add the billing address that goes on the invoice.',
      defaultShipping: 'Default for deliveries',
    },
    create: 'Add customer',
    save: 'Save customer',
    created: '{{name}} added',
    updated: '{{name}} saved',
    edit: 'Edit',
    archive: 'Archive',
    restore: 'Restore',
    archivedToast: '{{name}} archived',
    restoredToast: '{{name}} restored',
    delete: 'Delete',
    confirmDelete: 'Delete {{code}}',
    deleteWarning:
      'This cannot be undone. A customer with entries or documents can only be archived.',
    // A party that is both: the delete removes only the customer side (step 17a, decision 10)
    deleteSideWarning:
      '{{name}} is also a supplier. Only the customer side is removed, with its shipping addresses and sales terms. The supplier and its entries stay.',
    deleted: '{{name}} deleted',
    sideDeleted: '{{name}} is no longer a customer',
    archivedNotice:
      'This customer is archived: it is hidden from new documents. Its history and balance stay.',
    alsoSupplier: 'Also a supplier',
    makeSupplier: 'Make supplier too',
    madeSupplier: '{{name}} is a supplier too',
    supplierPage: 'Open as supplier',
    kpis: {
      balance: 'Balance',
      creditLimit: 'Credit limit',
      terms: 'Payment terms',
      onOrder: 'On confirmed orders',
      creditLeft: 'Credit left',
    },
    // What the customer owes, or what the company owes back (an advance, an overpayment)
    owes: 'Owes {{amount}}',
    inAdvance: '{{amount}} in advance',
    settled: 'Nothing owed',
    // The line under the customer on the order and invoice forms, from GET /customers/:id/credit
    credit: {
      onOrder: '{{amount}} on confirmed orders',
      left: 'Credit left: {{amount}} of {{limit}}',
      over: 'Over the credit limit by {{amount}}',
      noLimit: 'No credit limit',
      cashOnly: 'Cash only: no credit',
      // Offline: what the customer owes is on the server only
      offline: 'Credit left needs a connection. It is checked when the order is confirmed.',
    },
    newInvoice: 'New invoice',
    recordPayment: 'Record payment',
    details: 'Details',
    noAddresses: 'No addresses',
    statementTitle: 'Statement',
    statementSubtitle: 'Posted entries for this customer, with the running balance',
    statementEmptyTitle: 'No entries in these dates',
    statementEmptyBody:
      'Pick other dates. Their opening balance, invoices and payments show up here once they are posted.',
    statementLoadFailed: "Couldn't load the statement. Refresh the page to try again.",
    // The customer picker on journal lines and opening balances
    pickerSearch: 'Search customers',
    pickerEmpty: 'No active customer matches',
  },
  customerGroups: {
    title: 'Customer groups',
    description: 'Groups like Dealer, Retailer and Corporate, to sort and filter your customers',
    add: 'Add group',
    columns: {
      name: 'Group',
      customers: 'Customers',
    },
    customerCount_one: '{{formatted}} customer',
    customerCount_other: '{{formatted}} customers',
    newTitle: 'Add group',
    editTitle: 'Edit {{name}}',
    name: 'Name',
    namePlaceholder: 'Dealer',
    created: '{{name}} added',
    updated: '{{name}} saved',
    delete: 'Delete',
    confirmDelete: 'Delete {{name}}',
    deleteWarning: 'Only a group with no customers can be deleted.',
    deleted: '{{name}} deleted',
    emptyTitle: 'No customer groups yet',
    emptyBody: 'Add groups like Dealer, Retailer and Corporate, then put each customer in one.',
    loadFailed: "Couldn't load the customer groups. Refresh the page to try again.",
    readOnly: 'To change the groups, ask for the sales.customer.manage permission.',
  },
  priceLists: {
    title: 'Price lists',
    description: 'Prices for some customers, like dealers or wholesale buyers',
    add: 'Add price list',
    show: 'Show',
    statuses: { active: 'Active', archived: 'Archived' },
    columns: {
      name: 'Price list',
      prices: 'Prices',
      customers: 'Customers',
    },
    emptyTitle: 'No price lists yet',
    emptyBody:
      "Add one, like Dealer, with the prices your dealers pay. A customer without a list pays the products' own sale prices.",
    archivedEmptyTitle: 'No archived price lists',
    archivedEmptyBody:
      "Archive a list you no longer use. Its customers then pay the products' own prices.",
    loadFailed: "Couldn't load the price lists. Refresh the page to try again.",
    readOnly:
      'You can see the price lists. To change them, ask for the sales.price_list.manage permission.',
    back: 'Price lists',
    notFound: "This price list doesn't exist.",
    newTitle: 'Add price list',
    editTitle: 'Edit {{name}}',
    name: 'Name',
    namePlaceholder: 'Dealer',
    about: 'Description',
    aboutPlaceholder: 'District dealers with a signed agreement',
    created: '{{name}} added',
    updated: '{{name}} saved',
    edit: 'Edit',
    archive: 'Archive',
    restore: 'Restore',
    archivedToast: '{{name}} archived',
    restoredToast: '{{name}} restored',
    archivedNotice:
      "This price list is archived. Its customers pay the products' own prices until you restore it.",
    // The workspace setting the prices follow, shown next to the list's name
    withVat: 'Prices include VAT',
    withoutVat: 'Prices before VAT',
    searchLabel: 'Search the prices',
    searchPlaceholder: 'Product name, code or SKU',
    itemColumns: {
      item: 'Item',
      unit: 'Unit',
      price: 'Price',
    },
    priceOf: 'Price of {{name}} per {{unit}}',
    pricePlaceholder: 'Product price',
    remove: 'Remove the price of {{name}} per {{unit}}',
    new: 'New',
    addItems: 'Add items',
    pickerTitle: 'Add items',
    pickerDescription:
      'Search, then add a product: each version gets a row for its base unit and every pack.',
    pickerSearch: 'Search products',
    pickerAdd: 'Add',
    pickerAdded: 'Added',
    pickerEmpty: 'No active product matches. Check the spelling, or search by code or SKU.',
    unsaved_one: '{{count}} price changed',
    unsaved_other: '{{count}} prices changed',
    tooMany: 'Save these {{max}} changes first, then go on.',
    discard: 'Discard',
    savePrices: 'Save prices',
    pricesSaved: 'Prices saved',
    itemsEmptyTitle: 'No prices in this list yet',
    itemsEmptyBody:
      'Add items and type the price for each unit. An item the list leaves out sells at its own sale price.',
    itemsNoMatchTitle: 'No price matches "{{query}}"',
    itemsNoMatchBody: 'Check the spelling, or add the item.',
    itemsLoadFailed: "Couldn't load the prices. Refresh the page to try again.",
  },
  // What the three sales documents share: the line editor, its "Add items" dialog and the totals
  salesLines: {
    items: 'Items',
    addItems: 'Add items',
    pickerTitle: 'Add items',
    pickerDescription:
      'Search products and services. Each click adds a line in its selling unit, at this customer’s price.',
    pickerSearch: 'Search products and services',
    pickerEmpty: 'No active product matches. Check the spelling, or search by code or SKU.',
    add: 'Add',
    added: 'Added',
    service: 'Service',
    line: 'Line {{number}}',
    remove: 'Remove line {{number}}',
    item: 'Item',
    description: 'Description',
    quantity: 'Quantity',
    unit: 'Unit',
    price: 'Price',
    priceWithVat: 'Price with VAT',
    priceWithoutVat: 'Price before VAT',
    discount: 'Discount',
    vatRate: 'VAT rate',
    amount: 'Amount',
    // Where a new line's price came from (the price lookup)
    fromPriceList: 'From their price list',
    fromProduct: 'Product price',
    noPrice: 'No price set: type one',
    reprice: 'Use this customer’s prices on every line',
    repriced: 'Prices updated',
    noLines: 'No items yet. Add what the customer asked for.',
    tooMany: 'A document holds up to {{max}} lines. Write a second one for the rest.',
    lineCount_one: '{{count}} item',
    lineCount_other: '{{count}} items',
    lineDiscounts: 'Line discounts',
    net: 'Before VAT',
    vat: 'VAT',
    total: 'Total',
    pricesWithVat: 'Prices include VAT',
    pricesWithoutVat: 'Prices before VAT',
  },
  quotations: {
    title: 'Quotations',
    description: 'Offers to customers: these items, at these prices, until a date',
    new: 'New quotation',
    newTitle: 'New quotation',
    back: 'Quotations',
    show: 'Show',
    all: 'All',
    statuses: { open: 'Open', accepted: 'Accepted', declined: 'Declined' },
    // An open quotation past its "valid until" date. Worked out by the app, not stored.
    expired: 'Expired',
    columns: {
      number: 'Number',
      customer: 'Customer',
      validUntil: 'Valid until',
      total: 'Total',
      status: 'Status',
    },
    customer: 'Customer',
    date: 'Date',
    validUntil: 'Valid until',
    validUntilHint: 'Leave it empty if the offer has no end date.',
    noEndDate: 'No end date',
    note: 'Note',
    notePlaceholder: 'Prices ex-factory Gazipur. Delivery within 15 days of the order.',
    save: 'Save quotation',
    saved: '{{number}} saved',
    makeOrder: 'Make order',
    edit: 'Edit',
    decline: 'Mark declined',
    declined: '{{number}} marked declined',
    reopen: 'Open again',
    reopened: '{{number}} is open again',
    delete: 'Delete quotation',
    confirmDelete: 'Delete {{number}}',
    deleteWarning: 'This cannot be undone. Its number is not used again.',
    deleted: '{{number}} deleted',
    expiredNotice:
      'This offer ended on {{date}}. If the customer still accepts it, make the order as usual.',
    acceptedOn: 'Accepted on {{number}}',
    acceptedOnDraft: 'Accepted on a draft order',
    declinedNotice: 'The customer said no. Open it again if they change their mind.',
    cantWrite:
      'You can view quotations. Ask a workspace owner for the sales.quotation.manage permission to write them.',
    notFound: "This quotation doesn't exist, or it was deleted.",
    emptyTitle: 'No quotations yet',
    emptyBody:
      'Write one when a buyer asks for prices, like 2,000 polo shirts for a Gulshan retailer. Make it an order when they say yes.',
    loadFailed: "Couldn't load the quotations. Refresh the page to try again.",
  },
  salesOrders: {
    title: 'Sales orders',
    description: 'What customers ordered, and how much of it has gone out',
    new: 'New order',
    newTitle: 'New sales order',
    draftTitle: 'Draft order',
    back: 'Sales orders',
    show: 'Show',
    all: 'All',
    statuses: {
      draft: 'Draft',
      confirmed: 'Confirmed',
      delivered: 'Delivered',
      closed: 'Closed',
      cancelled: 'Cancelled',
    },
    partlyDelivered: 'Partly delivered',
    // Confirmed, and its delivery date has passed
    late: 'Late',
    columns: {
      number: 'Number',
      customer: 'Customer',
      deliveryDate: 'Delivery date',
      total: 'Total',
      status: 'Status',
    },
    customer: 'Customer',
    customerLocked: 'The customer stays: this order has a number, or comes from a quotation.',
    date: 'Order date',
    deliveryDate: 'Delivery date',
    deliveryDateHint: 'When the customer expects the goods',
    customerReference: 'Customer’s reference',
    customerReferenceHint: 'Their PO or indent number, to quote on the challan and the invoice',
    customerReferencePlaceholder: 'PO-HM-2026-1187',
    warehouse: 'Send from',
    warehouseHint: 'A delivery can still take the goods from another warehouse.',
    shippingAddress: 'Send to',
    noShippingAddress: 'No address',
    note: 'Note',
    notePlaceholder: '12 pieces per carton, the buyer’s hangtag on each',
    quotation: 'Quotation',
    saveDraft: 'Save draft',
    confirm: 'Confirm order',
    confirming: 'Confirming…',
    confirmed: '{{number}} confirmed',
    draftSaved: 'Draft saved',
    confirmHint:
      'Confirming gives the order its number, and deliveries can then take goods against it. Nothing is held in the warehouse.',
    numberedDraft:
      'This draft keeps its number {{number}}. Confirm it again when the changes are done.',
    deleteDraft: 'Delete draft',
    confirmDelete: 'Delete this draft',
    deleteWarning:
      'A deleted draft cannot be brought back. The quotation it came from is open again.',
    deleted: 'Draft deleted',
    deliver: 'New delivery',
    reopen: 'Back to draft',
    reopenTitle: 'Take {{number}} back to draft',
    reopenBody: 'You can then change it and confirm it again. It keeps its number.',
    reopened: '{{number}} is a draft again',
    close: 'Close order',
    closeTitle: 'Close {{number}}',
    closeBody:
      'What is not delivered yet is dropped: the customer keeps what they got. Draft deliveries of this order can no longer be posted.',
    closed: '{{number}} closed',
    cancel: 'Cancel order',
    cancelTitle: 'Cancel {{number}}',
    cancelBody: 'The order is called off. It stays in the list as cancelled.',
    cancelled: '{{number}} cancelled',
    keepOrder: 'Keep the order',
    delivered: 'Delivered',
    left: 'Left to deliver',
    invoiced: 'Invoiced',
    serviceLine: 'A service: not delivered',
    deliveriesTitle: 'Deliveries',
    deliveriesSubtitle: 'Challans that took goods against this order',
    noDeliveries: 'Nothing delivered yet.',
    confirmedOn: 'Confirmed {{date}}',
    cantWrite:
      'You can view sales orders. Ask a workspace owner for the sales.order.manage permission to write them.',
    notFound: "This order doesn't exist, or it was a draft that was deleted.",
    emptyTitle: 'No sales orders yet',
    emptyBody:
      'Write an order when a customer says what they want, like 400 cartons of mango juice for the Mirpur depot, or make one from a quotation.',
    loadFailed: "Couldn't load the sales orders. Refresh the page to try again.",
  },
  deliveries: {
    title: 'Deliveries',
    description: 'Delivery challans: goods that leave a warehouse for a customer',
    new: 'New delivery',
    newTitle: 'New delivery',
    draftTitle: 'Draft delivery',
    back: 'Deliveries',
    show: 'Show',
    all: 'All',
    statuses: { draft: 'Draft', posted: 'Posted' },
    // How much of a posted challan is billed (deliveries.ts → invoiceState)
    invoiceStates: {
      not_invoiced: 'Not invoiced',
      partly_invoiced: 'Partly invoiced',
      invoiced: 'Invoiced',
    },
    billing: 'Billing',
    invoiceFilters: { to_invoice: 'To invoice', invoiced: 'Invoiced' },
    // How much of a posted challan came back on posted sales returns (deliveries.ts → returnState)
    returnStates: {
      none: 'Nothing came back',
      partly_returned: 'Partly returned',
      returned: 'Returned',
    },
    columns: {
      number: 'Number',
      customer: 'Customer',
      order: 'Order',
      warehouse: 'Warehouse',
      lines: 'Items',
      status: 'Status',
    },
    customer: 'Customer',
    order: 'Sales order',
    noOrder: 'No order',
    orderHint: 'A confirmed order of this customer, or none for goods they collect without one.',
    date: 'Date',
    warehouse: 'From warehouse',
    shippingAddress: 'Send to',
    noShippingAddress: 'No address',
    vehicle: 'Vehicle and driver',
    vehiclePlaceholder: 'Dhaka Metro-Ta 11-2233, Rahim',
    note: 'Note',
    notePlaceholder: 'Received by the depot manager. 2 cartons dented.',
    fillFromOrder: 'Add what is left on the order',
    nothingLeft: 'Nothing is left to deliver on this order.',
    ordered: 'Ordered {{quantity}}',
    leftOnOrder: '{{quantity}} left on the order',
    saveDraft: 'Save draft',
    post: 'Post delivery',
    posting: 'Posting…',
    posted: '{{number}} posted',
    draftSaved: 'Draft saved',
    deleteDraft: 'Delete draft',
    confirmDelete: 'Delete this draft',
    deleteWarning: 'A deleted draft cannot be brought back.',
    deleted: 'Draft deleted',
    postHint:
      'Posting takes the stock out and books what it cost. A posted delivery never changes: goods that come back are a return.',
    cantWrite:
      'You can view deliveries. Ask a workspace owner for the sales.delivery.manage permission to write and post them.',
    postedOn: 'Posted {{date}}',
    entry: 'Journal entry',
    noEntry: 'No journal entry: the goods had no cost in the books',
    notFound: 'This delivery no longer exists. A draft may have been deleted.',
    emptyTitle: 'No deliveries yet',
    emptyBody:
      'Deliver a confirmed order from its page, or write a delivery for a customer who collects goods without an order.',
    loadFailed: "Couldn't load the deliveries. Refresh the page to try again.",
    makeInvoice: 'Make invoice',
    invoicesTitle: 'Invoices',
    invoicesSubtitle: 'Posted invoices that bill this challan',
    notInvoicedYet: 'Not billed yet.',
    lineInvoiced: 'Invoiced',
    makeReturn: 'Take goods back',
    returnsTitle: 'Returns',
    returnsSubtitle: 'Posted sales returns that brought goods of this challan back',
    lineReturned: '{{quantity}} came back',
  },
  invoices: {
    title: 'Invoices',
    description: 'What customers are billed, and what they still owe',
    new: 'New invoice',
    newTitle: 'New invoice',
    draftTitle: 'Draft invoice',
    back: 'Invoices',
    show: 'Show',
    all: 'All',
    statuses: { draft: 'Draft', posted: 'Posted' },
    // From what was paid (invoices.ts → paymentStatusOf). Overdue is worked out by the page.
    payment: { unpaid: 'Unpaid', partly_paid: 'Partly paid', paid: 'Paid' },
    overdue: 'Overdue',
    paymentFilters: { open: 'Not paid', overdue: 'Overdue', paid: 'Paid' },
    // How much posted credit notes took back (invoices.ts → creditStateOf)
    creditStates: {
      none: 'Not credited',
      partly_credited: 'Partly credited',
      credited: 'Credited',
    },
    columns: {
      number: 'Number',
      customer: 'Customer',
      dueDate: 'Due date',
      total: 'Total',
      due: 'Still due',
      status: 'Status',
    },
    customer: 'Customer',
    customerLocked: 'Remove the challan and order lines to change the customer.',
    date: 'Invoice date',
    dueDate: 'Due date',
    dueDateHint: 'Leave it empty for the customer’s payment terms.',
    dueOn: 'Due {{date}}',
    customerReference: 'Customer’s reference',
    customerReferenceHint: 'Their PO or indent number',
    customerReferencePlaceholder: 'PO-HM-2026-1187',
    branch: 'Branch',
    branchHint: 'Whose sale it is. The profit and loss by branch shows it there.',
    warehouse: 'Deliver from',
    warehouseHint:
      'Only for items that are not on a challan: posting the invoice delivers them from here.',
    noWarehouse: 'Every item is on a challan',
    billingAddress: 'Bill to',
    noBillingAddress: 'No billing address',
    note: 'Note',
    notePlaceholder: 'Pay by cheque or bank transfer within 30 days of this invoice.',
    // Where each line comes from
    addChallans: 'Add challans',
    challanPickerTitle: 'Bill challans',
    challanPickerDescription:
      'Posted challans of this customer that are not billed yet. Each click adds the challan’s lines, at the order’s prices.',
    challanPickerEmpty: 'Every posted challan of this customer is billed.',
    challanLines_one: '{{count}} item',
    challanLines_other: '{{count}} items',
    addCharges: 'Add order charges',
    chargePickerTitle: 'Bill order charges',
    chargePickerDescription:
      'Services on this customer’s orders that are not billed yet, like a delivery or an embroidery charge. Each click adds what is left on that order.',
    chargePickerEmpty: 'This customer has no confirmed order.',
    noChargesLeft: 'Every service on {{number}} is billed already.',
    pickCustomerFirst: 'Pick the customer first.',
    fromChallan: 'From {{number}}',
    fromOrder: 'Service on {{number}}',
    ownLine: 'Delivered by this invoice',
    challanLineHint: 'The item, unit and quantity are the challan’s.',
    returnedBeforeBilling: '{{quantity}} came back before billing: this bills the rest',
    saveDraft: 'Save draft',
    post: 'Post invoice',
    posting: 'Posting…',
    posted: '{{number}} posted',
    draftSaved: 'Draft saved',
    deleteDraft: 'Delete draft',
    confirmDelete: 'Delete this draft',
    deleteWarning: 'A deleted draft cannot be brought back. Its challans can be billed again.',
    deleted: 'Draft deleted',
    postHint:
      'Posting gives the invoice its number and books the sale. Items that are not on a challan leave the warehouse on a challan of their own. A posted invoice never changes.',
    cantWrite:
      'You can view invoices. Ask a workspace owner for the sales.invoice.manage permission to write and post them.',
    postedOn: 'Posted {{date}}',
    entry: 'Journal entry',
    noEntry: 'No journal entry: nothing is charged on this invoice',
    paid: 'Paid',
    due: 'Still due',
    overdueNotice_one: 'This invoice was due on {{date}}: {{count}} day late.',
    overdueNotice_other: 'This invoice was due on {{date}}: {{count}} days late.',
    challansTitle: 'Challans',
    challansSubtitle: 'The deliveries this invoice bills',
    ordersTitle: 'Orders',
    paymentsTitle: 'Payments',
    paymentsSubtitle: 'Money receipts applied to this invoice',
    noPayments: 'Nothing paid yet.',
    recordPayment: 'Record payment',
    credited: 'Credited',
    creditNotesTitle: 'Credit notes',
    creditNotesSubtitle: 'Posted credit notes that take back part of this invoice',
    noCreditNotes: 'Nothing taken back.',
    writeCreditNote: 'Write credit note',
    creditWhole: 'Credit whole invoice',
    creditWholeDone: 'Draft credit note written for every line. Check it, then post it.',
    notFound: "This invoice doesn't exist, or it was a draft that was deleted.",
    emptyTitle: 'No invoices yet',
    emptyBody:
      'Bill a posted challan from its page, like 400 cartons sent to the Mirpur depot, or write an invoice for a counter sale: it delivers the goods itself.',
    loadFailed: "Couldn't load the invoices. Refresh the page to try again.",
  },
  receipts: {
    title: 'Money receipts',
    description: 'Money customers paid, and the invoices it paid',
    new: 'Record payment',
    newTitle: 'Record a payment',
    back: 'Money receipts',
    show: 'Show',
    all: 'All',
    statuses: { posted: 'Posted', voided: 'Voided' },
    methods: {
      cash: 'Cash',
      bank_transfer: 'Bank transfer',
      cheque: 'Cheque',
      mobile_wallet: 'Mobile wallet',
      card: 'Card',
      // Step 28b: the cash a courier's rider collected, made by a shop order's Delivered only
      courier: 'Courier COD',
    },
    columns: {
      number: 'Number',
      customer: 'Customer',
      method: 'Paid by',
      amount: 'Amount',
      unapplied: 'Not applied',
      status: 'Status',
    },
    customer: 'Customer',
    date: 'Date',
    amount: 'Amount',
    account: 'Received into',
    accountHint: 'A cash, bank or mobile wallet account',
    accountPlaceholder: 'Pick an account',
    noAccounts:
      'No account holds money yet. Tick "Holds money" on your cash and bank accounts in the chart of accounts.',
    method: 'Paid by',
    reference: 'Reference',
    // An example for each method, the way the reference is written on the slip
    referencePlaceholders: {
      cash: 'Collected by Rahim at the Mirpur depot',
      bank_transfer: 'DBBL transfer ref 2026092312345',
      cheque: 'Cheque 0045123, Sonali Bank Motijheel',
      mobile_wallet: 'bKash TrxID 9JK3L2M8NP',
      card: 'Card ending 4821',
    },
    branch: 'Branch',
    note: 'Note',
    notePlaceholder: 'Paid for the September deliveries to the Mirpur depot.',
    // Applying the money to invoices
    applyTitle: 'Apply to invoices',
    applySubtitle:
      'Oldest due first. Change the amounts if the customer said which invoices they pay.',
    applyOldest: 'Apply oldest first',
    clearAll: 'Clear',
    allocationColumns: {
      invoice: 'Invoice',
      date: 'Date',
      total: 'Total',
      due: 'Still due',
      amount: 'Apply',
    },
    applyTo: 'Amount applied to {{number}}',
    pickCustomer: 'Pick the customer to see their unpaid invoices.',
    noOpenInvoices: 'This customer has no unpaid invoice. The whole amount stays as an advance.',
    applied: 'Applied',
    unapplied: 'Left as advance',
    overBy: 'Over by {{amount}}',
    save: 'Save receipt',
    saving: 'Saving…',
    saved: '{{number}} saved',
    saveHint:
      'Saving posts it at once: the money goes into the account and comes off what the customer owes.',
    // The receipt's own page
    unappliedNotice:
      '{{amount}} is not applied to an invoice yet. It counts as an advance until you apply it, or pay it back with a refund.',
    refunded: 'Paid back',
    refund: 'Pay back',
    apply: 'Apply money',
    applyDialogTitle: 'Apply {{number}}',
    applySave: 'Save',
    allocated: '{{number}} applied',
    void: 'Void receipt',
    voidTitle: 'Void {{number}}',
    voidBody:
      'Its entry is reversed on the void date, and its money comes off the invoices again. The receipt stays in the list with its number.',
    voidDate: 'Void date',
    voidDateHint: 'The day the money turned out not to be there, like the day a cheque bounced.',
    voidReason: 'Reason',
    voidReasonPlaceholder: 'Cheque bounced: not enough funds',
    confirmVoid: 'Void receipt',
    keepReceipt: 'Keep the receipt',
    voided: '{{number}} voided',
    voidedNotice: 'Voided on {{date}}: {{reason}}',
    entry: 'Journal entry',
    voidEntry: 'Reversal',
    invoicesTitle: 'Invoices paid',
    noAllocations: 'Not applied to any invoice.',
    cantWrite:
      'You can view money receipts. Ask a workspace owner for the sales.receipt.manage permission to record them.',
    notFound: "This money receipt doesn't exist.",
    emptyTitle: 'No money receipts yet',
    emptyBody:
      'Record what a customer pays: cash at the counter, a cheque, a bank transfer or a bKash payment.',
    loadFailed: "Couldn't load the money receipts. Refresh the page to try again.",
  },
  salesReturns: {
    title: 'Sales returns',
    description: 'Goods customers sent back, and the warehouse they came back into',
    new: 'New return',
    newTitle: 'New sales return',
    draftTitle: 'Draft return',
    back: 'Sales returns',
    show: 'Show',
    all: 'All',
    statuses: { draft: 'Draft', posted: 'Posted' },
    // Why the goods came back (sales-returns.ts → RETURN_REASONS). It decides nothing in the books.
    reasons: {
      damaged: 'Damaged',
      expired: 'Expired',
      wrong_item: 'Wrong item sent',
      quality: 'Quality problem',
      unsold: 'Did not sell',
      other: 'Other',
    },
    columns: {
      number: 'Number',
      customer: 'Customer',
      reason: 'Reason',
      warehouse: 'Warehouse',
      lines: 'Items',
      status: 'Status',
    },
    customer: 'Customer',
    date: 'Date',
    warehouse: 'Back into warehouse',
    warehouseHint:
      'Every item comes back into this warehouse. Pick a damage or expiry store for goods that cannot be sold again.',
    reason: 'Reason',
    note: 'Note',
    notePlaceholder:
      '10 bottles of cough syrup that expired in September, sent back by the pharmacy.',
    // Where each line comes from
    addChallans: 'Add from challans',
    challanPickerTitle: 'Take back from challans',
    challanPickerDescription:
      'Posted challans of this customer with goods that can still come back. Each click adds the challan’s lines; lower each quantity to what came back.',
    challanPickerEmpty: 'Nothing delivered to this customer can still come back.',
    pickCustomerFirst: 'Pick the customer first.',
    fromChallan: 'From {{number}}',
    leftToReturn: '{{quantity}} can still come back',
    challanLineHint: 'The item and the batch are the challan’s.',
    ownLine: 'Not from a challan: it comes back at the average cost',
    saveDraft: 'Save draft',
    post: 'Post return',
    posting: 'Posting…',
    posted: '{{number}} posted',
    draftSaved: 'Draft saved',
    deleteDraft: 'Delete draft',
    confirmDelete: 'Delete this draft',
    deleteWarning: 'A deleted draft cannot be brought back.',
    deleted: 'Draft deleted',
    postHint:
      'Posting puts the goods back into stock and takes their cost off the cost of goods sold. It moves no money: to give the customer money back, write a credit note.',
    cantWrite:
      'You can view sales returns. Ask a workspace owner for the sales.return.manage permission to write and post them.',
    postedOn: 'Posted {{date}}',
    entry: 'Journal entry',
    noEntry: 'No journal entry: the goods had no cost in the books',
    // The return's own page
    challansTitle: 'Challans',
    challansSubtitle: 'The deliveries these goods left on',
    lineBilled: 'Billed on {{number}}',
    lineNotBilled: 'Not billed yet: the invoice bills less',
    lineCredited: '{{quantity}} credited',
    creditNotice:
      'Some of these goods were billed already. Write a credit note to give the customer the money back.',
    makeCreditNote: 'Write credit note',
    creditNotesTitle: 'Credit notes',
    creditNotesSubtitle: 'Credit notes that give the money back for these goods',
    noCreditNotes: 'No credit note yet.',
    notFound: "This return doesn't exist, or it was a draft that was deleted.",
    emptyTitle: 'No sales returns yet',
    emptyBody:
      'Take back goods a customer sent back from the challan they left on, like expired strips from a pharmacy or cartons damaged on the way to a depot.',
    loadFailed: "Couldn't load the sales returns. Refresh the page to try again.",
  },
  creditNotes: {
    title: 'Credit notes',
    description: 'Sales taken back: goods that came back, price cuts and billing mistakes',
    new: 'New credit note',
    newTitle: 'New credit note',
    draftTitle: 'Draft credit note',
    back: 'Credit notes',
    show: 'Show',
    all: 'All',
    statuses: { draft: 'Draft', posted: 'Posted' },
    // Why it was written (credit-notes.ts → CREDIT_NOTE_REASONS)
    reasons: {
      goods_returned: 'Goods came back',
      price_adjustment: 'Price cut',
      billing_error: 'Billing mistake',
      other: 'Other',
    },
    columns: {
      number: 'Number',
      customer: 'Customer',
      invoice: 'Invoice',
      total: 'Total',
      unapplied: 'Not applied',
      status: 'Status',
    },
    customer: 'Customer',
    invoice: 'Invoice',
    invoicePlaceholder: 'Pick a posted invoice',
    invoiceOption: '{{number}} · {{date}} · {{total}}',
    invoiceHint: 'It takes back lines of this invoice, at the VAT the invoice charged.',
    invoiceLocked: 'Remove the lines to pick another invoice or customer.',
    noInvoices: 'This customer has no posted invoice.',
    pickCustomerFirst: 'Pick the customer first.',
    customerArchived:
      'This customer is archived. Restore them on their page, then post the credit note.',
    date: 'Date',
    reason: 'Reason',
    note: 'Note',
    notePlaceholder: 'Price cut of ৳2 a strip, agreed with the pharmacy for the September order.',
    lateNotice:
      '{{number}} is dated {{date}}, more than 6 months before this credit note. VAT law lowers output VAT only within 6 months of the sale: check with your VAT adviser before you post it.',
    // Where each line comes from
    addInvoiceLines: 'Add invoice lines',
    invoiceLinePickerTitle: 'Take back invoice lines',
    invoiceLinePickerDescription:
      'Each click adds the line as it was billed; lower it to what is taken back. For a price cut, keep the quantity and type the cut per unit as the price.',
    invoiceLinePickerEmpty: 'Every line of this invoice is taken back in full.',
    addReturns: 'Add returned goods',
    returnPickerTitle: 'Give money back for returns',
    returnPickerDescription:
      'Goods of this invoice that came back on a posted return and are not credited yet. Each click adds them at the invoice’s price.',
    returnPickerEmpty: 'No goods of this invoice came back, or they are all credited.',
    pickInvoiceFirst: 'Pick the invoice first.',
    fromInvoiceLine: 'Line {{number}} of the invoice',
    fromReturn: 'Goods back on {{number}}',
    leftToCredit: '{{amount}} of this line can still be taken back',
    saveDraft: 'Save draft',
    post: 'Post credit note',
    posting: 'Posting…',
    posted: '{{number}} posted',
    draftSaved: 'Draft saved',
    deleteDraft: 'Delete draft',
    confirmDelete: 'Delete this draft',
    deleteWarning: 'A deleted draft cannot be brought back.',
    deleted: 'Draft deleted',
    postHint:
      'Posting gives it a number and takes the sale back in the books: the sale, its VAT and what the customer owes. Its money pays the invoice first; the rest stays as the customer’s advance. A posted credit note never changes.',
    cantWrite:
      'You can view credit notes. Ask a workspace owner for the sales.credit_note.manage permission to write and post them.',
    postedOn: 'Posted {{date}}',
    entry: 'Journal entry',
    noEntry: 'No journal entry: nothing is taken back on this credit note',
    // The credit note's own page
    applied: 'Applied',
    refunded: 'Paid back',
    unappliedNotice:
      '{{amount}} is not applied to an invoice yet. Apply it to another invoice of the customer, or pay it back with a refund.',
    apply: 'Apply money',
    applyDialogTitle: 'Apply {{number}}',
    allocated: '{{number}} applied',
    refund: 'Pay back',
    invoicesTitle: 'Invoices paid',
    noAllocations: 'Not applied to any invoice.',
    notFound: "This credit note doesn't exist, or it was a draft that was deleted.",
    emptyTitle: 'No credit notes yet',
    emptyBody:
      'Write one from a posted invoice: for goods a customer sent back, or a price cut agreed after the sale.',
    loadFailed: "Couldn't load the credit notes. Refresh the page to try again.",
  },
  refunds: {
    title: 'Refunds',
    description: 'Money paid back to customers',
    new: 'Pay money back',
    newTitle: 'Pay money back',
    back: 'Refunds',
    show: 'Show',
    all: 'All',
    statuses: { posted: 'Posted', voided: 'Voided' },
    // Where the money it pays back came from (refunds.ts → REFUND_SOURCE_TYPES)
    sources: { receipt: 'Money receipt', credit_note: 'Credit note' },
    columns: {
      number: 'Number',
      customer: 'Customer',
      source: 'Paid back from',
      method: 'Paid by',
      amount: 'Amount',
      status: 'Status',
    },
    customer: 'Customer',
    date: 'Date',
    source: 'Pay back from',
    sourcePlaceholder: 'Pick a receipt or a credit note',
    sourceHint: 'A money receipt or a credit note with money that is not applied to an invoice',
    sourceOption: '{{number}} · {{amount}} left',
    pickCustomer: 'Pick the customer to see what can be paid back.',
    noSources: 'This customer has no advance to pay back.',
    amount: 'Amount',
    amountHint: 'Up to {{amount}}, what is left of {{number}}',
    account: 'Paid from',
    accountHint: 'A cash, bank or mobile wallet account',
    accountPlaceholder: 'Pick an account',
    method: 'Paid by',
    reference: 'Reference',
    // An example for each method, the way the payment out is written down
    referencePlaceholders: {
      cash: 'Handed to the shop owner at the Agrabad counter',
      bank_transfer: 'DBBL transfer ref 2026101112345',
      cheque: 'Cheque 0045188, Sonali Bank Motijheel',
      mobile_wallet: 'bKash TrxID 9JK3L2M8NQ',
      card: 'Refund to the card ending 4821',
    },
    branch: 'Branch',
    note: 'Note',
    notePlaceholder: 'Advance paid back: the October order was cancelled.',
    save: 'Save refund',
    saving: 'Saving…',
    saved: '{{number}} saved',
    saveHint:
      'Saving posts it at once: the money leaves the account, and the customer’s advance goes down.',
    // The refund's own page
    void: 'Void refund',
    voidTitle: 'Void {{number}}',
    voidBody:
      'Its entry is reversed on the void date, and the money is the customer’s advance again. The refund stays in the list with its number.',
    voidDate: 'Void date',
    voidDateHint: 'The day it turned out the money never reached the customer.',
    voidReason: 'Reason',
    voidReasonPlaceholder: 'The cheque came back uncashed',
    confirmVoid: 'Void refund',
    keepRefund: 'Keep the refund',
    voided: '{{number}} voided',
    voidedNotice: 'Voided on {{date}}: {{reason}}',
    entry: 'Journal entry',
    voidEntry: 'Reversal',
    cantWrite:
      'You can view refunds. Ask a workspace owner for the sales.refund.manage permission to pay money back.',
    notFound: "This refund doesn't exist.",
    emptyTitle: 'No refunds yet',
    emptyBody:
      'Pay back a customer’s advance from its money receipt or credit note, like the money for a cancelled order.',
    loadFailed: "Couldn't load the refunds. Refresh the page to try again.",
  },
  // The dialog that asks before an order or an invoice goes over the customer's credit limit
  creditLimit: {
    title: 'Over the credit limit',
    body: 'This takes {{customer}} to {{exposure}}, over their credit limit of {{limit}}.',
    counts: 'What they owe now and their confirmed orders count, with this document.',
    audit: 'The audit log records that you went over the limit.',
    confirmOrder: 'Confirm anyway',
    postInvoice: 'Post anyway',
    back: 'Go back',
  },
  // Cost floor: an order or an invoice with lines below their buying price (sales_below_cost). The
  // dialog for someone with sales.cost.override; the sentence under the form for everyone else.
  costFloor: {
    title: 'Below the buying price',
    body_one: 'Line {{lines}} sells below its buying price.',
    body_other: 'Lines {{lines}} sell below their buying price.',
    margin: 'With the {{margin}}% lowest margin.',
    audit: 'The audit log records it.',
    blocked_one: 'Line {{lines}} sells below its buying price.',
    blocked_other: 'Lines {{lines}} sell below their buying price.',
    confirmOrder: 'Confirm anyway',
    postInvoice: 'Post anyway',
    back: 'Go back',
  },
  // Download PDF, email and share link on a quotation, invoice, money receipt and credit note.
  // Only the app's own words: what the customer reads (the PDF, the email, the WhatsApp text) is
  // written by the server, in the customer's language (apps/api/src/documents/copy.ts)
  suppliers: {
    title: 'Suppliers',
    description: 'Mills, importers and vendors you buy from, and what you owe them',
    add: 'Add supplier',
    searchLabel: 'Search suppliers',
    searchPlaceholder: 'Name, code, contact person or phone',
    group: 'Group',
    allGroups: 'All groups',
    allSuppliers: 'All suppliers',
    show: 'Show',
    statuses: { active: 'Active', archived: 'Archived' },
    columns: {
      supplier: 'Supplier',
      phone: 'Phone',
      group: 'Group',
      terms: 'Terms',
      balance: 'Balance',
    },
    termsDays_one: '{{count}} day',
    termsDays_other: '{{count}} days',
    onReceipt: 'On receipt',
    emptyTitle: 'No suppliers yet',
    emptyBody:
      'Add your first supplier, like a yarn mill in Narayanganj or a carton maker in Gazipur. What you owe them shows here once their entries are posted.',
    noMatchTitle: 'No supplier matches "{{query}}"',
    noMatchBody: 'Check the spelling, or search by code or phone number.',
    archivedEmptyTitle: 'No archived suppliers',
    archivedEmptyBody:
      'A supplier you archive shows up here. Their history and what you owe them stay.',
    loadFailed: "Couldn't load the suppliers. Refresh the page to try again.",
    readOnly:
      'You can see the suppliers. To change them, ask for the purchase.supplier.manage permission.',
    back: 'Suppliers',
    newTitle: 'New supplier',
    editTitle: 'Edit {{code}}',
    notFound: "This supplier doesn't exist, or it was deleted.",
    sections: {
      basics: 'Basics',
      terms: 'Purchase terms',
      termsHint: 'Used on every bill from this supplier.',
      bankAccounts: 'Bank accounts',
      bankAccountsHint:
        'Where you pay this supplier, up to {{max}}. The payment screen shows them.',
    },
    fields: {
      code: 'Code',
      codeHint: 'Leave empty for the next number, like S-00042.',
      name: 'Name',
      namePlaceholder: 'Meghna Spinning Mills',
      group: 'Group',
      noGroup: 'No group',
      contactPerson: 'Contact person',
      contactPersonPlaceholder: 'Md. Rafiqul Islam',
      phone: 'Phone',
      email: 'Email',
      bin: 'BIN',
      binHint: "The supplier's 13-digit VAT registration number, printed on its Mushak 6.3",
      paymentTerms: 'Payment terms',
      paymentTermsHint: 'Days from the bill to its due date. 0 = due on receipt.',
      days: 'days',
      documentLanguage: 'Document language',
      documentLanguageHint: 'Purchase orders and emails to this supplier start in this language.',
      address: 'Address',
      addressHint:
        'Printed on purchase orders. If this supplier is also a customer, it is their billing address too.',
      addressPlaceholder: 'Plot 12, BSCIC Industrial Area, Fatullah, Narayanganj',
      notes: 'Notes',
      notesPlaceholder: 'Delivers on Saturdays only. Sends the bill with the challan.',
    },
    bankAccounts: {
      number: 'Bank account {{number}}',
      bankName: 'Bank',
      bankNamePlaceholder: 'Dutch-Bangla Bank',
      branchName: 'Branch',
      branchNamePlaceholder: 'Narayanganj',
      accountName: 'Account name',
      accountNamePlaceholder: 'Meghna Spinning Mills Ltd.',
      accountNumber: 'Account number',
      accountNumberHint: 'Spaces and dashes are taken out.',
      routingNumber: 'Routing number',
      routingNumberHint: '9 digits, printed on the cheque leaf',
      add: 'Add a bank account',
      remove: 'Remove bank account {{number}}',
      empty: 'No bank account yet. Add the one you pay this supplier into.',
      // On the supplier page: "Dutch-Bangla Bank, Narayanganj"
      bankAndBranch: '{{bank}}, {{branch}}',
      routing: 'Routing {{number}}',
    },
    create: 'Add supplier',
    save: 'Save supplier',
    created: '{{name}} added',
    updated: '{{name}} saved',
    edit: 'Edit',
    archive: 'Archive',
    restore: 'Restore',
    archivedToast: '{{name}} archived',
    restoredToast: '{{name}} restored',
    delete: 'Delete',
    confirmDelete: 'Delete {{code}}',
    deleteWarning:
      'This cannot be undone. A supplier with entries or documents can only be archived.',
    // A party that is both: the delete removes only the supplier side (decision 10)
    deleteSideWarning:
      '{{name}} is also a customer. Only the supplier side is removed, with its bank accounts and purchase terms. The customer and its entries stay.',
    deleted: '{{name}} deleted',
    sideDeleted: '{{name}} is no longer a supplier',
    archivedNotice:
      'This supplier is archived: it is hidden from new documents. Its history and balance stay.',
    alsoCustomer: 'Also a customer',
    makeCustomer: 'Make customer too',
    madeCustomer: '{{name}} is a customer too',
    customerPage: 'Open as customer',
    kpis: {
      balance: 'Balance',
      terms: 'Payment terms',
      bankAccounts: 'Bank accounts',
    },
    // What the company owes the supplier, or what the supplier owes back (an advance paid, or a
    // debit note not applied yet)
    owe: 'You owe {{amount}}',
    inAdvance: 'They owe you {{amount}}',
    settled: 'Nothing owed',
    details: 'Details',
    noAddress: 'No address',
    noBankAccounts: 'No bank accounts',
    statementTitle: 'Statement',
    statementSubtitle: 'Posted entries for this supplier, with what you owe after each one',
    statementEmptyTitle: 'No entries in these dates',
    statementEmptyBody:
      'Pick other dates. Their opening balance, bills, payments, debit notes and refunds show up here once they are posted.',
    statementLoadFailed: "Couldn't load the statement. Refresh the page to try again.",
    // The supplier picker on journal lines and opening balances
    pickerSearch: 'Search suppliers',
    pickerEmpty: 'No active supplier matches',
  },
  supplierGroups: {
    title: 'Supplier groups',
    description:
      'Groups like Yarn and fabric, Accessories and Packaging, to sort and filter your suppliers',
    add: 'Add group',
    columns: {
      name: 'Group',
      suppliers: 'Suppliers',
    },
    supplierCount_one: '{{formatted}} supplier',
    supplierCount_other: '{{formatted}} suppliers',
    newTitle: 'Add group',
    editTitle: 'Edit {{name}}',
    name: 'Name',
    namePlaceholder: 'Yarn and fabric',
    created: '{{name}} added',
    updated: '{{name}} saved',
    delete: 'Delete',
    confirmDelete: 'Delete {{name}}',
    deleteWarning: 'Only a group with no suppliers can be deleted.',
    deleted: '{{name}} deleted',
    emptyTitle: 'No supplier groups yet',
    emptyBody:
      'Add groups like Yarn and fabric, Accessories and Packaging, then put each supplier in one.',
    loadFailed: "Couldn't load the supplier groups. Refresh the page to try again.",
    readOnly: 'To change the groups, ask for the purchase.supplier.manage permission.',
  },
  // The lines of a purchase document. A requisition uses the estimated cost; 17b's purchase order
  // adds its price, discount and VAT here
  purchaseLines: {
    items: 'Items',
    addItems: 'Add items',
    pickerTitle: 'Add items',
    pickerDescription: 'Search products and services. Each click adds a line in its buying unit.',
    pickerSearch: 'Search products and services',
    pickerEmpty: 'No active product matches. Check the spelling, or search by code or SKU.',
    add: 'Add',
    added: 'Added',
    service: 'Service',
    line: 'Line {{number}}',
    remove: 'Remove line {{number}}',
    item: 'Item',
    description: 'Description',
    quantity: 'Quantity',
    unit: 'Unit',
    estimatedCost: 'Estimated cost',
    costPer: 'Cost per {{unit}}',
    amount: 'Amount',
    // Where a new line's cost came from (the cost lookup)
    fromSupplierPrice: 'Last price from this supplier',
    fromLastPrice: 'Last price paid',
    fromAverage: 'From the average cost',
    noCost: 'No cost known: type one',
    // A purchase order's line: a price, not an estimate
    noPrice: 'No earlier price: type one',
    orderPickerDescription:
      'Search products and services. Each click adds a line in its buying unit, at the last price paid.',
    reprice: 'Use this supplier’s last prices on every line',
    repriced: 'Prices updated',
    noOrderLines: 'No items yet. Add lines still to order, or add items.',
    noLines: 'No items yet. Add what needs to be bought.',
    tooMany: 'A document holds up to {{max}} lines. Write a second one for the rest.',
    lineCount_one: '{{count}} item',
    lineCount_other: '{{count}} items',
    total: 'Estimated total',
  },
  requisitions: {
    title: 'Purchase requisitions',
    description: 'Requests to buy goods or services, approved before anyone orders',
    new: 'New requisition',
    newTitle: 'New purchase requisition',
    back: 'Requisitions',
    show: 'Show',
    all: 'All',
    allWarehouses: 'All warehouses',
    statuses: {
      draft: 'Draft',
      pending: 'Waiting for approval',
      approved: 'Approved',
      closed: 'Closed',
      cancelled: 'Cancelled',
    },
    // How much purchase orders cover (requisitions.ts → orderState)
    orderStates: {
      not_ordered: 'Not ordered',
      partly_ordered: 'Partly ordered',
      ordered: 'Ordered',
    },
    orderFilters: { to_order: 'To order' },
    columns: {
      number: 'Number',
      date: 'Date',
      warehouse: 'Warehouse',
      neededBy: 'Needed by',
      requestedBy: 'Requested by',
      amount: 'Estimated amount',
      status: 'Status',
    },
    date: 'Date',
    warehouse: 'Warehouse',
    warehouseHint: 'Where the goods are needed. Its branch is the requisition’s branch.',
    neededBy: 'Needed by',
    neededByHint: 'Leave it empty if there is no date.',
    noDate: 'No date',
    note: 'Note',
    notePlaceholder:
      'For buyer PO-HM-2026-1187: 2,000 polo shirts in navy. Cutting starts on 10 November.',
    requestedBy: 'Requested by',
    // A line on the requisition's page, in the line's unit
    ordered: 'Ordered',
    leftToOrder: 'Left to order',
    save: 'Save requisition',
    saved: '{{number}} saved',
    edit: 'Edit',
    submit: 'Submit for approval',
    submitHint:
      'Its estimated amount chooses who approves it. Nobody can change it while it waits.',
    submitted: '{{number}} sent for approval',
    // No level applies, or an Owner submitted it: approved in the same step
    submittedApproved: '{{number}} approved',
    reopen: 'Reopen',
    reopenTitle: 'Reopen {{number}}',
    reopenBody:
      'It goes back to draft so it can be changed. When it is submitted again, it is approved again from the first level. This round stays in its history.',
    reopened: '{{number}} is a draft again',
    cancel: 'Cancel requisition',
    cancelTitle: 'Cancel {{number}}',
    cancelBody:
      'Nobody can order from it any more. It stays in the list as cancelled, with its history.',
    keep: 'Keep it',
    cancelled: '{{number}} cancelled',
    makeOrder: 'Make purchase order',
    close: 'Close requisition',
    closeTitle: 'Close {{number}}',
    closeBody:
      'What is not ordered yet will not be ordered. The orders that buy for it go on as they are.',
    closed: '{{number}} closed',
    delete: 'Delete requisition',
    confirmDelete: 'Delete {{number}}',
    deleteWarning:
      'This cannot be undone. Its number is not used again. A requisition that was ever submitted can only be cancelled.',
    deleted: '{{number}} deleted',
    // The document notice above the requisition
    notices: {
      pending: 'Waiting for approval. Reopen it to change it.',
      approved: 'Approved and locked. Reopen it to change it; it is then approved again.',
      cancelled: 'Cancelled. It stays here for the record.',
      rejected: '{{name}} sent it back: "{{comment}}" Change it and submit it again.',
      // Approved, and a purchase order buys for it
      ordered:
        'Purchase orders buy for it, so it can no longer be reopened or cancelled. Close it when the rest will not be ordered.',
      closed: 'Closed. What was not ordered will not be.',
    },
    ordersTitle: 'Purchase orders',
    ordersSubtitle: 'Orders that buy for this requisition',
    noOrders: 'Nothing ordered yet.',
    cantWrite:
      'You can view requisitions. Ask a workspace owner for the purchase.requisition.manage permission to write them.',
    notFound: "This requisition doesn't exist, or it was deleted.",
    emptyTitle: 'No requisitions yet',
    emptyBody:
      'Write one when the store or the floor needs something, like 2,000 cones of 30s yarn or a motor for a sewing machine. It is approved before anyone orders.',
    loadFailed: "Couldn't load the requisitions. Refresh the page to try again.",
  },
  purchaseOrders: {
    title: 'Purchase orders',
    description: 'What the company ordered from suppliers, and how much of it has come in',
    new: 'New purchase order',
    newTitle: 'New purchase order',
    draftTitle: 'Draft purchase order',
    back: 'Purchase orders',
    show: 'Show',
    all: 'All',
    allWarehouses: 'All warehouses',
    statuses: {
      draft: 'Draft',
      pending: 'Waiting for approval',
      approved: 'Approved',
      received: 'Received',
      closed: 'Closed',
      cancelled: 'Cancelled',
    },
    partlyReceived: 'Partly received',
    // Approved, and its delivery date has passed
    late: 'Late',
    receiptFilters: { to_receive: 'To receive' },
    // Approved, received or closed, with a service line no posted bill bills yet
    billFilters: { to_bill: 'Services to bill' },
    columns: {
      number: 'Number',
      date: 'Date',
      supplier: 'Supplier',
      expectedDate: 'Deliver by',
      warehouse: 'Warehouse',
      total: 'Total',
      status: 'Status',
    },
    supplier: 'Supplier',
    supplierLocked:
      'The supplier stays: this order has a number. Write a new order for another one.',
    date: 'Order date',
    expectedDate: 'Deliver by',
    expectedDateHint:
      'When the supplier should bring the goods. Leave it empty if there is no date.',
    noDate: 'No date',
    supplierReference: 'Supplier’s reference',
    supplierReferenceHint: 'Their quotation or proforma invoice number, printed on the order',
    supplierReferencePlaceholder: 'PI-2026-0412',
    warehouse: 'Deliver to',
    warehouseHint:
      'The warehouse the goods come to. Lines still to order come from its requisitions.',
    paymentTerms: 'Payment terms',
    paymentTermsHint:
      'Days to pay after the goods come. They start as the supplier’s; 0 = on delivery.',
    pricesIncludeVat: 'Prices include VAT',
    pricesIncludeVatHint:
      'Off: the supplier’s prices are before VAT, as most quotes are. The supplier’s bill takes the VAT as input VAT.',
    note: 'Note',
    notePlaceholder: 'Yarn in 50 kg bags, the lot number on each. Gate 2, 9 am to 5 pm.',
    // The order line's link to the requisition line it buys for
    forRequisition: 'For {{number}}',
    // The "lines still to order" dialog (GET /requisition-lines)
    addFromRequisitions: 'Add lines still to order',
    openLinesTitle: 'Lines still to order',
    openLinesDescription:
      'Approved requisitions for {{warehouse}}, oldest first. Each click adds a line for what is left.',
    openLinesSearch: 'Search by item or requisition number',
    openLinesEmpty: 'Nothing is left to order for this warehouse.',
    openLineNeededBy: '{{number}} · needed by {{date}}',
    openLineLeft: '{{quantity}} left to order',
    pickWarehouseFirst: 'Pick the warehouse first: lines still to order are per warehouse.',
    saveDraft: 'Save draft',
    draftSaved: 'Draft saved',
    saved: '{{number}} saved',
    edit: 'Edit',
    submit: 'Submit for approval',
    submitHint:
      'It gets its number now. Its total with VAT chooses who approves it, and nobody can change it while it waits.',
    submitted: '{{number}} sent for approval',
    // No level applies, or an Owner submitted it: approved in the same step
    submittedApproved: '{{number}} approved',
    numberedDraft:
      'This draft keeps its number {{number}}. Submit it again when the changes are done.',
    deleteDraft: 'Delete draft',
    confirmDelete: 'Delete this draft',
    deleteWarning: 'A deleted draft cannot be brought back. It never had a number.',
    deleted: 'Draft deleted',
    receive: 'Receive goods',
    reopen: 'Reopen',
    reopenTitle: 'Reopen {{number}}',
    reopenBody:
      'It goes back to draft so it can be changed, and it is approved again from the first level. It keeps its number. If the supplier has it already, send them the new one.',
    reopened: '{{number}} is a draft again',
    close: 'Close order',
    closeTitle: 'Close {{number}}',
    closeBody:
      'What has not come in is dropped, and its requisitions can order the rest again. Draft goods receipts of this order can no longer be posted.',
    closed: '{{number}} closed',
    cancel: 'Cancel order',
    cancelTitle: 'Cancel {{number}}',
    cancelBody:
      'The order is called off, and its requisitions can be ordered again. It stays in the list as cancelled. Tell the supplier if they have it.',
    cancelled: '{{number}} cancelled',
    keepOrder: 'Keep the order',
    // The lines on the order's page, in the line's unit
    received: 'Received',
    rejected: 'Rejected',
    left: 'Left to receive',
    serviceLine: 'A service: not received',
    // Posted bills, in the line's unit (billedQuantity)
    billed: 'Billed',
    makeBill: 'Make bill',
    payAdvance: 'Pay advance',
    // The document notice above the order
    notices: {
      pending: 'Waiting for approval. Reopen it to change it.',
      approved:
        'Approved. Send it to the supplier, and receive the goods when they come. Reopen it to change it; it is then approved again.',
      receiving:
        'Goods came in against it, so it can no longer be reopened or cancelled. Close it when the rest will not come.',
      billing:
        'A bill bills a service on it, so it can no longer be reopened or cancelled. Close it when nothing more will come.',
      received: 'Everything on the order came in.',
      closed: 'Closed. What did not come in was dropped.',
      cancelled: 'Cancelled. It stays here for the record.',
      rejected: '{{name}} sent it back: "{{comment}}" Change it and submit it again.',
    },
    requisitions: 'Requisitions',
    receiptsTitle: 'Goods receipts',
    receiptsSubtitle: 'What came in against this order',
    noReceipts: 'Nothing received yet.',
    billsTitle: 'Bills',
    billsSubtitle: 'Posted supplier bills for this order',
    noBills: 'Nothing billed yet.',
    advancesTitle: 'Advances',
    advancesSubtitle: 'Money paid to the supplier ahead, against this order',
    noAdvances: 'Nothing paid ahead.',
    // What of an advance is not applied to a bill yet
    advanceLeft: '{{amount}} not applied yet',
    advanceUsed: 'All applied to bills',
    approvedOn: 'Approved {{date}}',
    cantWrite:
      'You can view purchase orders. Ask a workspace owner for the purchase.order.manage permission to write them.',
    notFound: "This order doesn't exist, or it was a draft that was deleted.",
    emptyTitle: 'No purchase orders yet',
    emptyBody:
      'Order what an approved requisition needs, like 2,000 cones of 30s yarn from a Narayanganj spinning mill. It is approved, sent to the supplier, and received at the gate.',
    loadFailed: "Couldn't load the purchase orders. Refresh the page to try again.",
  },
  goodsReceipts: {
    title: 'Goods receipts',
    description: 'GRNs: goods that came in from suppliers, on a purchase order or on a bill',
    new: 'New goods receipt',
    newTitle: 'New goods receipt',
    draftTitle: 'Draft goods receipt',
    back: 'Goods receipts',
    show: 'Show',
    all: 'All',
    statuses: { draft: 'Draft', posted: 'Posted' },
    // How much of a posted receipt is billed (goods-receipts.ts → billState)
    billStates: {
      not_billed: 'Not billed',
      partly_billed: 'Partly billed',
      billed: 'Billed',
    },
    billing: 'Billing',
    billFilters: { to_bill: 'To bill', billed: 'Billed' },
    // How much of a posted receipt went back on posted purchase returns (goods-receipts.ts → returnState)
    returnStates: {
      none: 'Nothing went back',
      partly_returned: 'Partly returned',
      returned: 'Returned',
    },
    columns: {
      number: 'Number',
      date: 'Date',
      supplier: 'Supplier',
      order: 'Purchase order',
      warehouse: 'Warehouse',
      lines: 'Items',
      status: 'Status',
    },
    supplier: 'Supplier',
    order: 'Purchase order',
    orderPlaceholder: 'Pick an approved order',
    orderEmpty: 'No approved order is waiting for goods.',
    orderHint: 'The goods are booked at this order’s prices.',
    orderLocked: 'The order stays. For goods of another order, write another receipt.',
    // A receipt a bill made (decision 21): no order, the bill instead
    noOrder: 'No order',
    fromBill: 'Received by {{number}}',
    billMadeNotice:
      'Supplier bill {{number}} received these goods: they were bought without a purchase order.',
    date: 'Date',
    warehouse: 'Received at',
    warehouseHint: 'Where the goods are unloaded. The order says {{warehouse}}.',
    supplierChallan: 'Supplier’s challan',
    supplierChallanPlaceholder: 'CH-2026-1187',
    vehicle: 'Vehicle and driver',
    vehiclePlaceholder: 'Dhaka Metro-Ta 11-2233, Rahim',
    note: 'Note',
    notePlaceholder: 'Checked by QC. 3 bags wet from the rain, turned back.',
    fillFromOrder: 'Add what is left on the order',
    nothingLeft: 'Nothing is left to receive on this order.',
    ordered: 'Ordered {{quantity}}',
    leftOnOrder: '{{quantity}} left on the order',
    // Up to how much may still come on this order line, with the over-receipt percent
    allowed: 'Up to {{quantity}} may come',
    accepted: 'Accepted',
    rejected: 'Rejected',
    rejectionReason: 'Why it was rejected',
    rejectionReasonPlaceholder: 'Wet, wrong shade',
    // What the truck brought: accepted + rejected
    came: '{{quantity}} came',
    saveDraft: 'Save draft',
    post: 'Post goods receipt',
    posting: 'Posting…',
    posted: '{{number}} posted',
    draftSaved: 'Draft saved',
    deleteDraft: 'Delete draft',
    confirmDelete: 'Delete this draft',
    deleteWarning: 'A deleted draft cannot be brought back.',
    deleted: 'Draft deleted',
    postHint:
      'Posting brings what was accepted into stock at the order’s price, owed as goods received not billed until the supplier’s bill. A posted receipt never changes.',
    cantWrite:
      'You can view goods receipts. Ask a workspace owner for the purchase.receipt.manage permission to write and post them.',
    postedOn: 'Posted {{date}}',
    entry: 'Journal entry',
    noEntry: 'No journal entry: what came in had no value',
    makeBill: 'Make bill',
    billsTitle: 'Bills',
    billsSubtitle: 'Posted supplier bills for these goods',
    notBilledYet: 'Not billed yet.',
    lineBilled: 'Billed',
    makeReturn: 'Send goods back',
    returnsTitle: 'Returns',
    returnsSubtitle: 'Posted purchase returns that sent goods of this receipt back',
    lineReturned: '{{quantity}} went back',
    notFound: 'This goods receipt no longer exists. A draft may have been deleted.',
    emptyTitle: 'No goods receipts yet',
    emptyBody:
      'When a truck is at the gate, pick its purchase order here, or receive the goods from the order’s page.',
    loadFailed: "Couldn't load the goods receipts. Refresh the page to try again.",
  },
  bills: {
    title: 'Supplier bills',
    description: 'What suppliers billed the company, and what is still to pay',
    new: 'New bill',
    newTitle: 'New supplier bill',
    draftTitle: 'Draft bill',
    back: 'Supplier bills',
    show: 'Show',
    all: 'All',
    statuses: {
      draft: 'Draft',
      pending: 'Waiting for approval',
      posted: 'Posted',
      cancelled: 'Cancelled',
    },
    // From what was paid (bills.ts → billPaymentStatusOf). Overdue is worked out by the page.
    payment: { unpaid: 'Unpaid', partly_paid: 'Partly paid', paid: 'Paid' },
    overdue: 'Overdue',
    paymentFilters: { open: 'Not paid', overdue: 'Overdue', paid: 'Paid' },
    // How much posted debit notes took off (bills.ts → debitStateOf)
    debitStates: {
      none: 'Not debited',
      partly_debited: 'Partly debited',
      debited: 'Debited',
    },
    columns: {
      number: 'Number',
      supplier: 'Supplier',
      supplierBillNumber: 'Supplier’s bill',
      dueDate: 'Due date',
      total: 'Total',
      due: 'Still to pay',
      status: 'Status',
    },
    supplier: 'Supplier',
    supplierLocked: 'Remove the goods receipt and order lines to change the supplier.',
    supplierNumbered:
      'The supplier stays: this bill has a number. Cancel it and enter a new bill for another supplier.',
    supplierBillNumber: 'Supplier’s bill number',
    supplierBillNumberHint: 'As printed on their bill. Each number of a supplier is entered once.',
    supplierBillNumberPlaceholder: 'PSM/2026/0412',
    date: 'Bill date',
    dateHint:
      'The day it is booked, normally the date on the supplier’s bill. In a locked period, use the first open day.',
    dueDate: 'Due date',
    dueDateHint: 'Leave it empty for the payment terms: the order’s, else the supplier’s.',
    dueOn: 'Due {{date}}',
    mushakNumber: 'Mushak 6.3 number',
    mushakNumberHint: 'The supplier’s VAT invoice, if they gave one',
    mushakNumberPlaceholder: '0412/2026-27',
    mushakDate: 'Mushak 6.3 date',
    branch: 'Branch',
    branchHint: 'Whose purchase it is. What you owe, the VAT and the expenses are booked to it.',
    warehouse: 'Receive at',
    warehouseHint:
      'Only for items that are not on a goods receipt: posting the bill brings them into this warehouse.',
    noWarehouse: 'Every item is on a goods receipt',
    pricesIncludeVat: 'Prices include VAT',
    pricesIncludeVatHint:
      'Off: the bill’s prices are before VAT, as most suppliers write them. A bill of an order follows the order.',
    pricesFromOrder: 'From the order: a bill writes its prices the way its orders do.',
    note: 'Note',
    notePlaceholder: 'The bill came with the challan. Pay by cheque once QC has passed the lot.',
    // Where each line comes from
    addReceipts: 'Add goods receipts',
    receiptPickerTitle: 'Bill goods receipts',
    receiptPickerDescription:
      'Posted goods receipts of this supplier that are not billed yet. Each click adds what was accepted, at the order’s prices.',
    receiptPickerEmpty: 'Every posted goods receipt of this supplier is billed.',
    receiptLines_one: '{{count}} item',
    receiptLines_other: '{{count}} items',
    addServices: 'Add order services',
    servicePickerTitle: 'Bill order services',
    servicePickerDescription:
      'Services on this supplier’s orders that are not billed yet, like a dyeing or a transport charge. Each click adds the service line.',
    servicePickerEmpty: 'This supplier has no order with a service to bill.',
    noServicesLeft: 'Every service on {{number}} is billed already.',
    pickSupplierFirst: 'Pick the supplier first.',
    // The item lines' empty card (the expenses have their own)
    noLines:
      'No items yet. Add goods receipts or order services, or add items bought without an order.',
    fromReceipt: 'From {{number}}',
    fromOrder: 'Service on {{number}}',
    ownLine: 'Received by this bill',
    receiptLineHint: 'The item, unit and quantity are the goods receipt’s.',
    returnedBeforeBilling: '{{quantity}} went back before billing: this bills the rest',
    // A receipt line's price against what the goods receipt booked (orderValue)
    orderValue: 'Order’s price: {{amount}}',
    overOrder: '{{amount}} over the order',
    underOrder: '{{amount}} under the order',
    priceDifferenceNotice:
      'The prices differ from the orders by {{amount}} in all. The difference posts to the purchase price difference account.',
    priceDifference: 'Price difference',
    // A service line's expense account; empty = the purchased services account in Settings
    account: 'Expense account',
    accountPlaceholder: 'Pick an account',
    accountDefault: 'Purchased services ({{account}})',
    accountRequired: 'Pick an account: no purchased services account is chosen in Settings.',
    // Costs with no product (decision 6)
    expensesTitle: 'Expenses',
    expensesSubtitle: 'Costs with no product, like rent, electricity or a repair',
    addExpense: 'Add expense',
    expense: 'Expense {{number}}',
    removeExpense: 'Remove expense {{number}}',
    expenseAccount: 'Account',
    expenseDescription: 'Description',
    expenseDescriptionPlaceholder: 'Electricity for September, Gazipur factory',
    expenseAmount: 'Amount',
    expenseVat: 'VAT rate',
    noExpenses: 'No expenses. Add one for a cost that is not a product.',
    tooManyExpenses: 'A bill holds up to {{max}} expenses. Enter a second bill for the rest.',
    noCostAccounts:
      'No account can take an expense yet. Add an expense account in the chart of accounts.',
    saveDraft: 'Save draft',
    draftSaved: 'Draft saved',
    saved: '{{number}} saved',
    edit: 'Edit',
    // The form's button: Post when no level applies to the total, else Submit for approval
    post: 'Post bill',
    posting: 'Posting…',
    submit: 'Submit for approval',
    postHint:
      'Posting gives the bill its number and books what you owe the supplier. Items that are not on a goods receipt come in on a goods receipt of their own. A posted bill never changes.',
    submitHint:
      'It gets its number now. Its total with VAT chooses who approves it, and the last approval posts it. Nobody can change it while it waits.',
    posted: '{{number}} posted',
    submitted: '{{number}} sent for approval',
    numberedDraft:
      'This draft keeps its number {{number}}. Submit it again when the changes are done.',
    deleteDraft: 'Delete draft',
    confirmDelete: 'Delete this draft',
    deleteWarning:
      'A deleted draft cannot be brought back. It never had a number, and its goods receipts can be billed again.',
    deleted: 'Draft deleted',
    reopen: 'Reopen',
    reopenTitle: 'Reopen {{number}}',
    reopenBody:
      'It goes back to draft so it can be changed, and it is approved again from the first level. It keeps its number.',
    reopened: '{{number}} is a draft again',
    cancel: 'Cancel bill',
    cancelTitle: 'Cancel {{number}}',
    cancelBody:
      'The bill is called off and its goods receipts and services can be billed again. The supplier’s bill number is free again, for the right bill. It stays in the list as cancelled.',
    cancelled: '{{number}} cancelled',
    keepBill: 'Keep the bill',
    // The document notice above the bill
    notices: {
      pending: 'Waiting for approval. The last approval posts it. Reopen it to change it.',
      cancelled: 'Cancelled. It stays here for the record.',
      rejected: '{{name}} sent it back: "{{comment}}" Change it and submit it again.',
    },
    cantWrite:
      'You can view supplier bills. Ask a workspace owner for the purchase.bill.manage permission to enter them.',
    postedOn: 'Posted {{date}}',
    entry: 'Journal entry',
    noEntry: 'No journal entry: nothing is charged on this bill',
    paid: 'Paid',
    due: 'Still to pay',
    overdueNotice_one: 'This bill was due on {{date}}: {{count}} day late.',
    overdueNotice_other: 'This bill was due on {{date}}: {{count}} days late.',
    receiptsTitle: 'Goods receipts',
    receiptsSubtitle: 'The goods this bill bills',
    ordersTitle: 'Purchase orders',
    paymentsTitle: 'Payments',
    paymentsSubtitle: 'Supplier payments applied to this bill',
    noPayments: 'Nothing paid yet.',
    pay: 'Pay bill',
    debited: 'Debited',
    lineDebited: '{{amount}} debited',
    debitNotesTitle: 'Debit notes',
    debitNotesSubtitle: 'Posted debit notes that take money off this bill',
    noDebitNotes: 'Nothing taken off.',
    writeDebitNote: 'Write debit note',
    debitWhole: 'Debit whole bill',
    debitWholeDone: 'Draft debit note written for every line and expense. Check it, then post it.',
    // Posted payments to the supplier with money not applied yet; this bill's orders first
    advancesTitle: 'Advances to apply',
    advancesSubtitle: 'Money paid to this supplier ahead. Apply it from the payment’s page.',
    advanceFor: 'For {{number}}',
    advanceLeft: '{{amount}} not applied',
    // Posted debit notes of the supplier with money not applied yet (openDebitNotes)
    openDebitNotesTitle: 'Debit notes to apply',
    openDebitNotesSubtitle: 'Money this supplier owes back. Apply it from the debit note’s page.',
    debitNoteOn: 'On {{number}}',
    debitNoteNoBill: 'No bill',
    notFound: "This bill doesn't exist, or it was a draft that was deleted.",
    emptyTitle: 'No supplier bills yet',
    emptyBody:
      'Enter a supplier’s bill when it comes, like a spinning mill’s bill for 2,000 cones of 30s yarn. Bill its goods receipts, a dyeing charge on an order, or rent and electricity with no order at all.',
    loadFailed: "Couldn't load the supplier bills. Refresh the page to try again.",
  },
  supplierPayments: {
    title: 'Supplier payments',
    description: 'Money paid to suppliers, and the bills it paid',
    new: 'New payment',
    newTitle: 'Pay a supplier',
    draftTitle: 'Draft payment',
    back: 'Supplier payments',
    show: 'Show',
    all: 'All',
    statuses: {
      draft: 'Draft',
      pending: 'Waiting for approval',
      posted: 'Posted',
      voided: 'Voided',
      cancelled: 'Cancelled',
    },
    columns: {
      number: 'Number',
      date: 'Date',
      supplier: 'Supplier',
      method: 'Paid by',
      amount: 'Amount',
      unapplied: 'Not applied',
      status: 'Status',
    },
    supplier: 'Supplier',
    supplierLocked:
      'The supplier stays: this payment has a number. Write a new one for another supplier.',
    date: 'Date',
    amount: 'Amount',
    account: 'Paid from',
    accountHint: 'A cash, bank or mobile wallet account',
    accountPlaceholder: 'Pick an account',
    noAccounts:
      'No account holds money yet. Tick "Holds money" on your cash and bank accounts in the chart of accounts.',
    method: 'Paid by',
    reference: 'Reference',
    // An example for each method, the way the reference is written in the cheque book or the bank's slip
    referencePlaceholders: {
      cash: 'Paid at the Gazipur gate to their driver',
      bank_transfer: 'BEFTN ref 2026101912345',
      cheque: 'Cheque 0045123, Dutch-Bangla Bank Motijheel',
      mobile_wallet: 'bKash TrxID 9JK3L2M8NP',
      card: 'Card ending 4821',
    },
    // One of the supplier's bank accounts (decision 24)
    bankAccount: 'To their account',
    bankAccountHint: 'One of the supplier’s bank accounts. It prints on the voucher.',
    bankAccountNone: 'Not to a bank account',
    noBankAccounts: 'This supplier has no bank account. Add one on the supplier’s page.',
    bankAccountLine: '{{bank}} · {{number}}',
    branch: 'Branch',
    // An advance against a purchase order (decision 12)
    order: 'Against order',
    orderHint: 'For money paid ahead. That order’s bills offer it first.',
    orderNone: 'No order',
    note: 'Note',
    notePlaceholder: 'Advance for the November yarn: 30% before dispatch, as agreed.',
    // Applying the money to bills
    applyTitle: 'Apply to bills',
    applySubtitle:
      'Oldest due first. Change the amounts if the supplier asked for certain bills to be paid.',
    applyOldest: 'Apply oldest first',
    clearAll: 'Clear',
    allocationColumns: {
      bill: 'Bill',
      total: 'Total',
      due: 'Still to pay',
      amount: 'Pay',
    },
    supplierBill: 'Their bill {{number}}',
    applyTo: 'Amount paid on {{number}}',
    pickSupplier: 'Pick the supplier to see their unpaid bills.',
    noOpenBills: 'This supplier has no unpaid bill. The whole amount stays as an advance.',
    applied: 'Applied',
    unapplied: 'Left as advance',
    overBy: 'Over by {{amount}}',
    // A draft's allocations are a plan (decision 23)
    planHint:
      'This is a plan until the payment is posted. Posting checks again what each bill still owes.',
    saveDraft: 'Save draft',
    draftSaved: 'Draft saved',
    saved: '{{number}} saved',
    edit: 'Edit',
    post: 'Post payment',
    posting: 'Posting…',
    submit: 'Submit for approval',
    postHint:
      'Posting gives the payment its number. The money leaves the account and comes off what you owe the supplier.',
    submitHint:
      'It gets its number now. Its amount chooses who approves it, and the last approval posts it. Nobody can change it while it waits.',
    posted: '{{number}} posted',
    submitted: '{{number}} sent for approval',
    numberedDraft:
      'This draft keeps its number {{number}}. Submit it again when the changes are done.',
    deleteDraft: 'Delete draft',
    confirmDelete: 'Delete this draft',
    deleteWarning: 'A deleted draft cannot be brought back. It never had a number.',
    deleted: 'Draft deleted',
    reopen: 'Reopen',
    reopenTitle: 'Reopen {{number}}',
    reopenBody:
      'It goes back to draft so it can be changed, and it is approved again from the first level. It keeps its number.',
    reopened: '{{number}} is a draft again',
    cancel: 'Cancel payment',
    cancelTitle: 'Cancel {{number}}',
    cancelBody:
      'The payment is called off before any money left. It stays in the list as cancelled.',
    cancelled: '{{number}} cancelled',
    keepPayment: 'Keep the payment',
    notices: {
      pending: 'Waiting for approval. The last approval posts it. Reopen it to change it.',
      cancelled: 'Cancelled. No money left. It stays here for the record.',
      rejected: '{{name}} sent it back: "{{comment}}" Change it and submit it again.',
    },
    // The payment's own page
    unappliedNotice:
      '{{amount}} is not applied to a bill yet. It counts as an advance to the supplier until you apply it, or until they pay it back.',
    refunded: 'Paid back',
    refund: 'Record money back',
    apply: 'Apply money',
    applyDialogTitle: 'Apply {{number}}',
    applySave: 'Save',
    allocated: '{{number}} applied',
    void: 'Void payment',
    voidTitle: 'Void {{number}}',
    voidBody:
      'Its entry is reversed on the void date, and its money comes off the bills again. The payment stays in the list with its number.',
    voidDate: 'Void date',
    voidDateHint:
      'The day the money turned out not to have gone, like the day the bank stopped the cheque.',
    voidReason: 'Reason',
    voidReasonPlaceholder: 'Cheque stopped: the amount was written wrong',
    confirmVoid: 'Void payment',
    voided: '{{number}} voided',
    voidedNotice: 'Voided on {{date}}: {{reason}}',
    entry: 'Journal entry',
    voidEntry: 'Reversal',
    billsTitle: 'Bills paid',
    noAllocations: 'Not applied to any bill.',
    cantWrite:
      'You can view supplier payments. Ask a workspace owner for the purchase.payment.manage permission to write them.',
    notFound: "This payment doesn't exist, or it was a draft that was deleted.",
    emptyTitle: 'No supplier payments yet',
    emptyBody:
      'Record what you pay a supplier: a cheque to the spinning mill, a bank transfer, a bKash payment or cash at the gate.',
    loadFailed: "Couldn't load the supplier payments. Refresh the page to try again.",
  },
  purchaseReturns: {
    title: 'Purchase returns',
    description: 'Goods sent back to suppliers, and the warehouse they left from',
    new: 'New return',
    newTitle: 'New purchase return',
    draftTitle: 'Draft return',
    back: 'Purchase returns',
    show: 'Show',
    all: 'All',
    statuses: { draft: 'Draft', posted: 'Posted' },
    // Why the goods went back (sales-returns.ts → RETURN_REASONS, shared). It decides nothing in the books.
    reasons: {
      damaged: 'Damaged',
      expired: 'Expired',
      wrong_item: 'Wrong item sent',
      quality: 'Quality problem',
      unsold: 'Did not sell',
      other: 'Other',
    },
    columns: {
      number: 'Number',
      supplier: 'Supplier',
      reason: 'Reason',
      warehouse: 'Warehouse',
      lines: 'Items',
      status: 'Status',
    },
    supplier: 'Supplier',
    date: 'Date',
    warehouse: 'Sent from warehouse',
    warehouseHint:
      'Every item leaves this warehouse. It starts as the goods receipt’s; pick another one if the goods were moved.',
    reason: 'Reason',
    note: 'Note',
    notePlaceholder:
      '120 m of denim with a shade problem found at cutting, sent back to the mill on their truck.',
    // Where each line comes from
    addReceipts: 'Add from goods receipts',
    receiptPickerTitle: 'Send back from goods receipts',
    receiptPickerDescription:
      'Posted goods receipts of this supplier with goods that can still go back. Each click adds the receipt’s lines; lower each quantity to what goes back.',
    receiptPickerEmpty: 'Nothing received from this supplier can still go back.',
    pickSupplierFirst: 'Pick the supplier first.',
    fromReceipt: 'From {{number}}',
    leftToReturn: '{{quantity}} can still go back',
    receiptLineHint: 'The item and the batch are the goods receipt’s.',
    ownLine: 'Not from a goods receipt: it leaves at the average cost',
    saveDraft: 'Save draft',
    post: 'Post return',
    posting: 'Posting…',
    posted: '{{number}} posted',
    draftSaved: 'Draft saved',
    deleteDraft: 'Delete draft',
    confirmDelete: 'Delete this draft',
    deleteWarning: 'A deleted draft cannot be brought back.',
    deleted: 'Draft deleted',
    postHint:
      'Posting takes the goods out of stock at the cost they came in at. Goods not billed yet come off their purchase order, so the supplier can send them again. It moves no money: for goods billed already, write a debit note.',
    cantWrite:
      'You can view purchase returns. Ask a workspace owner for the purchase.return.manage permission to write and post them.',
    postedOn: 'Posted {{date}}',
    entry: 'Journal entry',
    noEntry: 'No journal entry: the goods had no cost in the books',
    // The return's own page
    receiptsTitle: 'Goods receipts',
    receiptsSubtitle: 'The goods receipts these goods came in on',
    lineBilled: 'Billed on {{number}}',
    lineNotBilled: 'Not billed yet: the bill bills less',
    lineDebited: '{{quantity}} debited',
    debitNotice:
      'Some of these goods were billed already, or came from no goods receipt. Write a debit note to take them off what you owe the supplier.',
    makeDebitNote: 'Write debit note',
    debitNotesTitle: 'Debit notes',
    debitNotesSubtitle: 'Debit notes that take these goods off what you owe',
    noDebitNotes: 'No debit note yet.',
    notFound: "This return doesn't exist, or it was a draft that was deleted.",
    emptyTitle: 'No purchase returns yet',
    emptyBody:
      'Send goods back to a supplier from the goods receipt they came in on, like yarn cones that failed the lab test or cartons damaged on the way.',
    loadFailed: "Couldn't load the purchase returns. Refresh the page to try again.",
  },
  debitNotes: {
    title: 'Debit notes',
    description: 'What suppliers take back: goods sent back, price cuts and billing mistakes',
    new: 'New debit note',
    newTitle: 'New debit note',
    draftTitle: 'Draft debit note',
    back: 'Debit notes',
    show: 'Show',
    all: 'All',
    statuses: { draft: 'Draft', posted: 'Posted' },
    // Why it was written (debit-notes.ts → DEBIT_NOTE_REASONS, the credit note's)
    reasons: {
      goods_returned: 'Goods sent back',
      price_adjustment: 'Price cut',
      billing_error: 'Billing mistake',
      other: 'Other',
    },
    columns: {
      number: 'Number',
      supplier: 'Supplier',
      bill: 'Bill',
      total: 'Total',
      unapplied: 'Not applied',
      status: 'Status',
    },
    supplier: 'Supplier',
    bill: 'Bill',
    billOption: '{{number}} · their bill {{supplierBillNumber}} · {{total}}',
    // A debit note without a bill (decision 9): goods from before Omnivo, sent back on a return
    billNone: 'No bill: goods that came from no goods receipt',
    billHint: 'It takes lines off this bill, at the VAT the bill charged.',
    noBillHint:
      'Without a bill it debits goods sent back on a return that came from no goods receipt. Type the price and the VAT rate of each line.',
    billLocked: 'Remove the lines and expenses to pick another bill or supplier.',
    noBills: 'This supplier has no posted bill.',
    noBillColumn: 'No bill',
    pickSupplierFirst: 'Pick the supplier first.',
    date: 'Date',
    branch: 'Branch',
    branchHint: 'Whose purchase it was. Without a bill, the debit note books to this branch.',
    branchFromBill: 'The bill’s branch',
    pricesIncludeVat: 'Prices include VAT',
    pricesIncludeVatHint: 'Off: the prices are before VAT. With a bill, it follows the bill.',
    reason: 'Reason',
    // The supplier's own credit note (Mushak 6.7), like a bill's 6.3
    supplierCreditNumber: 'Supplier’s credit note (Mushak 6.7)',
    supplierCreditNumberHint: 'The number on the supplier’s credit note, if they gave one',
    supplierCreditNumberPlaceholder: 'CN/2026/0087',
    supplierCreditDate: 'Credit note date',
    note: 'Note',
    notePlaceholder: 'Price cut of ৳3 a cone, agreed with the spinning mill for the October lot.',
    // Where each line comes from
    addBillLines: 'Add bill lines',
    billLinePickerTitle: 'Take bill lines off',
    billLinePickerDescription:
      'Each click adds the line as it was billed; lower it to what is taken off. For a price cut, keep the quantity and type the cut per unit as the price.',
    billLinePickerEmpty: 'Every line of this bill is taken off in full.',
    addReturns: 'Add returned goods',
    returnPickerTitle: 'Debit goods sent back',
    returnPickerDescription:
      'Goods of this bill that went back on a posted return and are not debited yet. Each click adds them at the bill’s price.',
    returnPickerOwnDescription:
      'Goods sent back on a posted return that came from no goods receipt, not debited yet. Each click adds them; type the price and the VAT rate.',
    returnPickerEmpty: 'No goods went back that are not debited yet.',
    addExpenses: 'Add bill expenses',
    expensePickerTitle: 'Take expenses off',
    expensePickerDescription:
      'Each click adds the expense with what is left of it; lower the amount to what is taken off.',
    expensePickerEmpty: 'This bill has no expense left to take off.',
    fromBillLine: 'Line {{number}} of the bill',
    fromReturn: 'Goods sent back on {{number}}',
    leftToDebit: '{{amount}} of this line can still be taken off',
    expensesTitle: 'Expenses',
    expensesSubtitle: 'Bill expenses to take money off, like a transport charge billed twice',
    removeExpense: 'Remove expense {{number}}',
    expenseAmount: 'Amount taken off',
    saveDraft: 'Save draft',
    post: 'Post debit note',
    posting: 'Posting…',
    posted: '{{number}} posted',
    draftSaved: 'Draft saved',
    deleteDraft: 'Delete draft',
    confirmDelete: 'Delete this draft',
    deleteWarning: 'A deleted draft cannot be brought back.',
    deleted: 'Draft deleted',
    postHint:
      'Posting gives it a number and takes it off what you owe the supplier: the goods, their price difference and the VAT input. Its money comes off the bill first; the rest is money the supplier owes you. A posted debit note never changes.',
    cantWrite:
      'You can view debit notes. Ask a workspace owner for the purchase.debit_note.manage permission to write and post them.',
    postedOn: 'Posted {{date}}',
    entry: 'Journal entry',
    noEntry: 'No journal entry: nothing is taken off on this debit note',
    // The debit note's own page
    applied: 'Applied',
    refunded: 'Paid back',
    left: 'Left for later bills',
    unappliedNotice:
      '{{amount}} is not applied to a bill yet. Apply it to another bill of the supplier, or record the money when they pay it back.',
    apply: 'Apply money',
    applyDialogTitle: 'Apply {{number}}',
    allocated: '{{number}} applied',
    refund: 'Record money back',
    billsTitle: 'Bills it took money off',
    noAllocations: 'Not applied to any bill.',
    notFound: "This debit note doesn't exist, or it was a draft that was deleted.",
    emptyTitle: 'No debit notes yet',
    emptyBody:
      'Write one from a posted bill: for goods sent back to the supplier, or a price cut agreed after the bill.',
    loadFailed: "Couldn't load the debit notes. Refresh the page to try again.",
  },
  supplierRefunds: {
    title: 'Supplier refunds',
    description: 'Money suppliers paid back to the company',
    new: 'Record money back',
    newTitle: 'Record money a supplier paid back',
    back: 'Supplier refunds',
    show: 'Show',
    all: 'All',
    statuses: { posted: 'Posted', voided: 'Voided' },
    // What the money paid back was owed on (supplier-refunds.ts → SUPPLIER_REFUND_SOURCE_TYPES)
    sources: { debit_note: 'Debit note', supplier_payment: 'Supplier payment' },
    columns: {
      number: 'Number',
      supplier: 'Supplier',
      source: 'Paid back on',
      method: 'Paid by',
      amount: 'Amount',
      status: 'Status',
    },
    supplier: 'Supplier',
    date: 'Date',
    source: 'Paid back on',
    sourcePlaceholder: 'Pick a debit note or a payment',
    sourceHint: 'A debit note or a supplier payment with money not applied to a bill',
    sourceOption: '{{number}} · {{amount}} left',
    pickSupplier: 'Pick the supplier to see what they owe back.',
    noSources: 'This supplier owes nothing back.',
    amount: 'Amount',
    amountHint: 'Up to {{amount}}, what is left of {{number}}',
    account: 'Received into',
    accountHint: 'A cash, bank or mobile wallet account',
    accountPlaceholder: 'Pick an account',
    method: 'Paid by',
    reference: 'Reference',
    // An example for each method, the way money coming in from a supplier is written down
    referencePlaceholders: {
      cash: 'Cash from their sales officer at the Gazipur office',
      bank_transfer: 'BEFTN ref 2026102212345',
      cheque: 'Their cheque 0078812, Eastern Bank Gulshan',
      mobile_wallet: 'bKash TrxID 9JK3L2M8NR',
      card: 'Back to the card ending 4821',
    },
    branch: 'Branch',
    note: 'Note',
    notePlaceholder: 'The mill paid back the advance for the November yarn they could not spin.',
    save: 'Save refund',
    saving: 'Saving…',
    saved: '{{number}} saved',
    saveHint:
      'Saving posts it at once: the money comes into the account, and what the supplier owes back goes down.',
    // The refund's own page
    void: 'Void refund',
    voidTitle: 'Void {{number}}',
    voidBody:
      'Its entry is reversed on the void date, and the supplier owes the money again. The refund stays in the list with its number.',
    voidDate: 'Void date',
    voidDateHint: 'The day it turned out the money never came, like the day their cheque bounced.',
    voidReason: 'Reason',
    voidReasonPlaceholder: 'Their cheque bounced',
    confirmVoid: 'Void refund',
    keepRefund: 'Keep the refund',
    voided: '{{number}} voided',
    voidedNotice: 'Voided on {{date}}: {{reason}}',
    entry: 'Journal entry',
    voidEntry: 'Reversal',
    cantWrite:
      'You can view supplier refunds. Ask a workspace owner for the purchase.refund.manage permission to record money paid back.',
    notFound: "This refund doesn't exist.",
    emptyTitle: 'No supplier refunds yet',
    emptyBody:
      'Record money a supplier pays back: what is left of a debit note, or an advance for an order they could not fill.',
    loadFailed: "Couldn't load the supplier refunds. Refresh the page to try again.",
  },
  // The approval of any document that needs one: the "Waiting for me" page, the approval card on the
  // document's page, and its two dialogs
  // Step 20a: Settings → POS registers. A register is one counter (decision 3)
  registers: {
    title: 'POS registers',
    description: 'The counters that sell: where their goods leave from, and where their money goes',
    add: 'Add register',
    newTitle: 'Add a register',
    editTitle: 'Edit {{code}}',
    code: 'Code',
    codeHint:
      'A capital letter, then up to 7 letters or digits. Every receipt number starts with it: POS1-000123',
    // Decision 16: the edit form shows the code, but not as a box
    codeLocked: 'The code is on every receipt this register printed, so it never changes.',
    name: 'Name',
    namePlaceholder: 'Front counter',
    warehouse: 'Warehouse',
    warehouseHint: 'Its goods leave from here. The register is in this warehouse’s branch.',
    warehousePlaceholder: 'Pick a warehouse',
    // Decision 18: one account per method; an empty one = the counter does not take it
    accountsTitle: 'Where the money goes',
    accountsHint:
      'An account for each way this counter takes money. Leave one empty and the counter does not take it.',
    accounts: { cash: 'Cash', card: 'Card', bkash: 'bKash', nagad: 'Nagad' },
    accountPlaceholder: 'Pick an account',
    notTaken: 'Not taken here',
    cashHint: 'Always needed: change is given in cash.',
    noMoneyAccounts:
      'No account holds money yet. Tick "Holds money" on your cash, bank and wallet accounts in the chart of accounts.',
    maxDiscount: 'Most discount a cashier may give (%)',
    maxDiscountHint:
      'On a line or on the whole bill. More than this, or a changed price, needs pos.price.override. Empty means no discount.',
    paperWidth: 'Receipt paper',
    paperWidths: { '58': '58 mm', '80': '80 mm' },
    paperWidthHint: 'The width of the roll in this counter’s receipt printer.',
    receiptFooter: 'Receipt footer',
    receiptFooterPlaceholder: 'Goods once sold are exchanged within 7 days with this receipt.',
    // Step 20b: the shift settings (decisions 5, 7, 13–15)
    shiftTitle: 'Shifts',
    shiftHint: 'A cashier counts the drawer when a shift opens and again when it closes.',
    overShortAccount: 'Cash over and short account',
    overShortHint:
      'A difference in a count posts here. An income or expense account, like 5350 Cash over and short.',
    varianceAlert: 'Bell for a difference over (৳)',
    varianceAlertHint:
      'Whole taka. The managers get a bell when a close is off by more than this. Empty or 0 means any difference.',
    lockAfter: 'Lock the POS after',
    lockAfterHint:
      'Time with no touch, click or key on the POS. The cashier unlocks it with this device’s PIN.',
    lockAfters: {
      off: 'Never',
      '2': '2 minutes',
      '5': '5 minutes',
      '10': '10 minutes',
      '15': '15 minutes',
    },
    // Step 20c: returns and exchanges (decisions 2, 6, 8)
    returnsTitle: 'Returns',
    returnsHint: 'A cashier with pos.return.create takes goods back by the receipt number.',
    returnDays: 'Returns allowed for (days)',
    returnDaysHint:
      'Days after the sale, up to 365. 0 means the same day only. The POS refuses an older receipt.',
    exchangeAccount: 'Exchange account',
    exchangeHint:
      'A return’s money that pays for a new sale passes through it and comes back to zero. A liability account, like 2190 POS exchange clearing.',
    noExchange: 'No exchanges: refunds only',
    show: 'Show',
    statuses: { active: 'Active', archived: 'Archived' },
    columns: {
      register: 'Register',
      warehouse: 'Warehouse',
      holder: 'Held by',
      lastNumber: 'Last receipt',
      status: 'Status',
    },
    // Who holds it (decision 14): the device's name and its person, or nobody
    holder: '{{device}} · {{person}}',
    free: 'Free',
    noSaleYet: 'No sale yet',
    archive: 'Archive',
    restore: 'Restore',
    created: '{{name}} added',
    updated: 'Changes to {{name}} saved',
    archivedToast: '{{name}} archived',
    restoredToast: '{{name}} restored',
    readOnly: 'Ask a workspace owner for the pos.register.manage permission to change registers.',
    emptyTitle: 'No registers yet',
    emptyBody:
      'Add a register for each counter that sells: a pharmacy’s front counter, a superstore’s checkout.',
    emptyArchivedTitle: 'No archived registers',
    emptyArchivedBody: 'A counter you close can be archived once no device holds it.',
    loadFailed: "Couldn't load the registers. Refresh the page to try again.",
  },
  // Step 20a: the POS screen (/pos, decision 12), its payment and its receipt
  pos: {
    title: 'POS',
    exit: 'Leave the POS',
    // The top bar
    register: '{{code}} · {{name}}',
    cashier: 'Cashier: {{name}}',
    nextNumber: 'Next receipt {{number}}',
    // Taking a register (decision 14). Online only: the server says which ones are free
    chooseTitle: 'Which counter is this?',
    chooseDescription:
      'This device gives the receipt numbers of the register it takes. Only one device holds a register at a time.',
    chooseLabel: 'Register',
    choosePlaceholder: 'Pick a register',
    choose: 'Use this register',
    heldBy: '{{code}} · held by {{device}}',
    claimed: 'This device is {{code}} now. The next receipt is {{number}}.',
    chooseOffline: 'Taking a register needs a connection. Connect to the internet, then try again.',
    noRegistersTitle: 'No register in this branch',
    noRegistersBody:
      'Someone with pos.register.manage adds one in Settings → POS registers: the counter, its warehouse and its accounts.',
    changeRegister: 'Change register',
    // Decision 32: the device lets go only when no sale of the register waits in its outbox
    changeRegisterWaiting:
      'Sales of {{code}} wait on this device. Sync them, then change the register.',
    cantSell:
      'You can look at the POS, but not sell. Ask a workspace owner for the pos.sale.create permission.',
    // Searching and scanning. A scanner types the barcode and Enter, like a keyboard
    search: 'Scan or search',
    searchPlaceholder: 'Name, SKU or barcode',
    noMatch: 'No active product matches "{{query}}".',
    noBarcode: 'No product has the barcode {{code}}.',
    inStock: '{{quantity}} in stock',
    outOfStock: 'Out of stock',
    // The cart
    cart: 'Cart',
    cartEmptyTitle: 'Nothing in the cart',
    cartEmptyBody: 'Scan an item, or search for it.',
    walkIn: 'Walk-in customer',
    customer: 'Customer',
    customerPlaceholder: 'Search by name, code or phone',
    noCustomerMatch: 'No active customer matches',
    walkInAgain: 'Back to walk-in',
    quantity: 'Quantity',
    price: 'Price',
    discount: 'Discount',
    lineAmount: 'Amount',
    removeLine: 'Remove {{name}}',
    batch: 'Batch',
    batchPlaceholder: 'Pick a batch',
    serials: 'Serial numbers',
    serialsHint: 'Scan one serial number for each item.',
    billDiscount: 'Bill discount',
    itemCount_one: '{{formatted}} item',
    itemCount_other: '{{formatted}} items',
    clear: 'Clear the cart',
    pay: 'Pay {{amount}}',
    // Decision 7: the device's copy stops a sale the workspace would not allow
    shortStock: 'Only {{quantity}} here. This workspace does not sell below zero.',
    noStock: 'None in stock here. This workspace does not sell below zero.',
    // Decision 11: what needs pos.price.override, said where the cashier types it
    overLimit: 'More than {{max}}% off needs pos.price.override.',
    priceLocked: 'Changing the price needs pos.price.override.',
    priceChanged: 'Changed from {{price}}',
    // Cost floor: a line under its average cost, with and without pos.sale.below_cost. Never the
    // cost itself.
    belowCost: 'Less than it cost. Raise the price or lower the discount.',
    belowCostAllowed: 'Less than it cost. The audit log records it.',
    // With a lowest margin in Settings → Sales ("5" for 5%)
    belowMargin: 'Less than cost + {{margin}}%. Raise the price or lower the discount.',
    belowMarginAllowed: 'Less than cost + {{margin}}%. The audit log records it.',
    // Taking the money (decision 5)
    payTitle: 'Take payment',
    payDescription: 'Total {{total}}. Split it over several methods if the customer asks.',
    // Step 20c (decision 10): exchange is a tender, never a button of the pay dialog
    methods: { cash: 'Cash', card: 'Card', bkash: 'bKash', nagad: 'Nagad', exchange: 'Exchange' },
    method: 'Paid by',
    amount: 'Amount',
    reference: 'Reference',
    referencePlaceholders: {
      cash: 'Optional',
      card: 'Card ending 4821',
      bkash: 'TrxID BK7XQ2M4',
      nagad: 'TxnID 73K9QW2P',
    },
    quickCash: 'Notes the customer gave',
    exact: 'Exact amount',
    addPayment: 'Add another method',
    removePayment: 'Remove payment {{number}}',
    due: 'Still to pay',
    paid: 'Paid',
    change: 'Change',
    complete: 'Complete sale',
    completing: 'Saving the sale…',
    // After the sale. The receipt prints at once; the sale goes through the outbox (decision 21)
    doneTitle: '{{number}} is done',
    giveChange: 'Give back {{amount}} in cash',
    noChange: 'No change to give',
    savedOnDevice: 'Saved on this device. It syncs when the connection is back.',
    printAgain: 'Print again',
    newSale: 'New sale',
    // Step 20b: the shift on the counter (decisions 1, 3, 6, 8, 12). The opening and the close
    // are both counts, and both are blind: what the drawer should hold shows after the count
    shift: {
      number: 'Shift {{number}}',
      openTitle: 'Open a shift',
      openDescription:
        'Count the cash in the drawer before the first sale. You sell on this shift until you close it.',
      // The count, by notes or as one total (decision 8). {{note}} is a note's value (৳500)
      countBy: 'Count',
      countModes: { notes: 'By notes', total: 'As a total' },
      notesLegend: 'Notes and coins in the drawer',
      noteCount: 'How many {{note}}',
      noteAmount: '= {{amount}}',
      countTotal: 'Cash in the drawer',
      notesTotal: 'Total {{amount}}',
      // A register's first shift (decision 12): the count comes in as a pay in
      firstShift: 'This is the first shift of {{code}}. Where does this cash come from?',
      floatReason: 'Brought in as',
      floatReasonPlaceholder: 'Pick a reason',
      noInReasons:
        'No pay in reason yet. Someone with pos.register.manage adds one in Settings → POS cash reasons, like Float from the safe.',
      open: 'Open shift',
      opened: 'Shift {{number}} is open',
      // After the open: what the last shift left, and the difference ("৳100 short", posShifts.*)
      openedEven: 'The drawer has what the last shift left: {{amount}}.',
      openedDifference:
        'The last shift left {{expected}}. Your count is {{difference}}, and that goes to the books.',
      // Why a shift cannot open (decisions 7 and 13)
      needsOverShort:
        '{{code}} has no cash over and short account, so no shift can open. Someone with pos.register.manage picks one in Settings → POS registers.',
      needsPin:
        '{{code}} locks itself when nobody uses it, so this device needs a PIN before a shift opens.',
      // Decision 6: a shift left open (yesterday's) is closed before the next sale
      leftOpen: 'Shift {{number}} has been open since {{time}}. Close it before the next sale.',
      // The top bar's shift menu; openedBy is its first line, when and by whom
      menu: 'Shift {{number}} menu',
      openedBy: 'Opened {{time}} · {{name}}',
      payIn: 'Pay in',
      payOut: 'Pay out',
      close: 'Close shift',
      changeRegisterOpen: 'Shift {{number}} is open. Close it, then change the register.',
      // Step 20c (decision 4): the X report, from the shift menu, offline too
      xReport: 'Print X report',
    },
    // Pay in and pay out (decision 4), keyed by the reason's direction. The cashier never sees
    // what the drawer holds: that would end the blind count
    cash: {
      titles: { in: 'Pay in', out: 'Pay out' },
      descriptions: {
        in: 'Money put into the drawer. Pick why it comes in.',
        out: 'Money taken out of the drawer. Pick why it goes, and keep the slip.',
      },
      reason: 'Reason',
      reasonPlaceholder: 'Pick a reason',
      amount: 'Amount',
      note: 'Note',
      notePlaceholder: 'Deposit slip 0042',
      noReasons: {
        in: 'No pay in reason yet. Someone with pos.register.manage adds one in Settings → POS cash reasons.',
        out: 'No pay out reason yet. Someone with pos.register.manage adds one in Settings → POS cash reasons.',
      },
      save: { in: 'Pay in {{amount}}', out: 'Pay out {{amount}}' },
      // The toast, and the Sync page's name of the waiting movement
      done: { in: '{{amount}} paid in for {{reason}}', out: '{{amount}} paid out for {{reason}}' },
    },
    // Held bills (step 20 decision 10): on this device only, never sent, dropped at the close
    hold: {
      hold: 'Hold',
      title: 'Hold this bill',
      description:
        'The cart waits on this device while you serve the next customer. Its prices stay; the stock is checked again when the customer pays.',
      name: 'Name',
      namePlaceholder: 'Customer in the blue shirt',
      save: 'Hold bill',
      held: 'Bill held',
      list: 'Held ({{formatted}})',
      listTitle: 'Held bills',
      listDescription: 'They stay on this device only, and are dropped when the shift closes.',
      unnamed: 'Held at {{time}}',
      row: '{{items}} · {{total}}',
      resume: 'Resume',
      drop: 'Drop {{name}}',
      dropped: 'Held bill dropped',
      resumeHolds: 'The cart on the screen is held first, so nothing is lost.',
      full: 'This device holds {{max}} bills already. Resume or drop one first.',
      emptyTitle: 'No held bills',
      emptyBody: 'Press F8 to hold a cart while you serve the next customer.',
    },
    // Closing the shift (decisions 3, 6, 9): the count, then the result
    close: {
      title: 'Close shift {{number}}',
      description: 'Count the cash in the drawer. What Omnivo expects shows after you close.',
      heldDropped_one: '{{formatted}} held bill is dropped when the shift closes.',
      heldDropped_other: '{{formatted}} held bills are dropped when the shift closes.',
      final: 'The count can’t change after the shift is closed.',
      confirm: 'Close the shift',
      doneTitle: '{{number}} is closed',
      counted: 'Counted',
      expected: 'Expected',
      difference: 'Difference',
      even: 'The drawer has exactly what was expected.',
      over: 'The drawer has {{amount}} more than expected. It goes to the books as cash over.',
      short: 'The drawer has {{amount}} less than expected. It goes to the books as cash short.',
      next: 'Open the next shift',
      // Decision 6: sign-out waits for the close
      signOutTitle: 'Close the shift first',
      signOutBody:
        'Shift {{number}} is open on this device. Count the drawer and close the shift, then sign out.',
      signOutClose: 'Close shift',
      // Step 20c (decision 4): the Z report, from the result
      printZ: 'Print Z report',
    },
    // Step 20c: taking goods back (F6; decisions 7, 8, 13–19). By the receipt number: online any
    // register's sale, offline this register's recent sales on the device
    return: {
      open: 'Return',
      title: 'Take goods back',
      description: 'Type the number on the customer’s receipt.',
      number: 'Receipt number',
      numberPlaceholder: 'POS1-000164',
      find: 'Find the sale',
      finding: 'Finding the sale…',
      offlineHint:
        'Offline, this device finds only the sales of {{code}} from the last {{days}} days.',
      needsShift: 'Open a shift before you take goods back: the money leaves this drawer.',
      cantReturn:
        'Taking goods back needs the pos.return.create permission. Ask a workspace owner for it.',
      // The sale and what is left of each line, in the sale line's unit (decision 17)
      saleTitle: 'Return from {{number}}',
      soldAt: 'Sold {{time}}',
      lastDay: 'Goods can come back until {{date}}.',
      take: 'Take back {{name}}',
      left: '{{left}} of {{sold}} left to return',
      allBack: 'All of it came back',
      quantity: 'Coming back',
      serials: 'Serial numbers that came back',
      serialsHint: 'Tick one for each item that came back.',
      lineBack: 'Back {{amount}}',
      note: 'Why it came back',
      notePlaceholder: 'Wrong size',
      total: 'Money back',
      next: 'Pay back {{amount}}',
      // Paying the money back (decision 18): cash, or the ways the sale was paid
      refundTitle: 'Pay the money back',
      refundDescription: '{{total}} goes back. Give it in cash, or the way the customer paid.',
      method: 'Paid back by',
      addRefund: 'Add another method',
      removeRefund: 'Remove refund {{number}}',
      due: 'Still to give back',
      given: 'Given back',
      // Decision 1: the money pays for a new sale, so it never leaves the drawer
      exchange: 'Exchange: use on a new sale',
      exchangeHint: 'The money pays for the next sale, so the cash stays in the drawer.',
      noExchange:
        '{{code}} makes no exchanges. Someone with pos.register.manage picks an exchange account in Settings → POS registers.',
      complete: 'Complete return',
      completing: 'Saving the return…',
      // Step 20c.6a: from the money back to what came back
      back: 'Back',
      // After the return. The slip prints at once; the return goes through the outbox
      doneTitle: '{{number}} is done',
      giveCash: 'Give back {{amount}} in cash',
      giveOther: 'Send {{amount}} back by {{method}}',
      noCash: 'No cash to give back',
      // The thermal slip, like the receipt (the company lines reuse print.*)
      receipt: {
        title: 'Return',
        ofSale: 'Return of {{number}}',
        soldOn: 'Sold on {{date}}',
        given: 'Given back',
        usedOn: 'Used on sale {{number}}',
      },
    },
    // Decision 7: the return's money on the next sale, saved with it at "Complete sale"
    exchange: {
      title: 'Exchange from {{number}}',
      credit: '{{amount}} to spend on this sale',
      payment: 'From return {{number}}',
      rest: '{{amount}} of the return is left over. Give it back in cash, or the way the customer paid.',
      drop: 'Drop the exchange',
      dropHint: 'The cart is cleared, and the return goes back to paying the money back.',
      // Step 20c.6a: Drop asks first (the mockup's open point 3)
      dropTitle: 'Drop the exchange?',
      keep: 'Keep the exchange',
      // The close holds the cart; a cart with an exchange is not held (the goods came back)
      closeFirst: 'Complete the exchange or drop it before you close the shift.',
    },
    // Decision 4: the X and Z reports on the receipt printer. The X report is blind (decision 9);
    // the drawer's lines reuse posShifts.cash
    report: {
      titles: { x: 'X report', z: 'Z report' },
      states: { x: 'Shift still open', z: 'Shift closed' },
      shift: 'Shift {{number}}',
      opened: 'Opened {{time}}',
      closed: 'Closed {{time}}',
      printed: 'Printed {{time}}',
      sales_one: '{{formatted}} sale',
      sales_other: '{{formatted}} sales',
      returns_one: '{{formatted}} return',
      returns_other: '{{formatted}} returns',
      sold: 'Sold',
      givenBack: 'Given back',
      net: 'Taken in the end',
      discount: 'Discounts given',
      salesVat: 'VAT on sales',
      returnsVat: 'VAT on returns',
      taken: 'Taken',
      refunded: 'Paid back',
      nothing: 'Nothing',
      paidIn: 'Paid in',
      paidOut: 'Paid out',
      drawer: 'Cash in the drawer',
      counted: 'Counted',
      difference: 'Difference',
      blind: 'An X report has no drawer total: the count at the close shows it.',
      noCount: 'Closed without a count, so there is no count to set against the expected cash.',
    },
    // Keyboard shortcuts (decision 12)
    shortcuts: 'Keyboard shortcuts',
    keys: {
      search: 'Search or scan',
      customer: 'Pick a customer',
      billDiscount: 'Bill discount',
      pay: 'Pay',
      complete: 'Complete the sale',
      newSale: 'New sale',
      help: 'Show these shortcuts',
      hold: 'Hold the bill',
      held: 'Held bills',
      return: 'Take goods back',
    },
    // The thermal receipt (decision 6), 58 or 80 mm. The company lines reuse print.*
    receipt: {
      title: 'Receipt',
      number: 'No. {{number}}',
      register: 'Counter {{code}}',
      cashier: 'Cashier: {{name}}',
      customer: 'Customer: {{name}}',
      item: 'Item',
      quantity: 'Qty',
      amount: 'Amount',
      discount: 'Discount',
      billDiscount: 'Bill discount',
      net: 'Before VAT',
      vat: 'VAT',
      total: 'Total',
      pricesWithVat: 'Prices include VAT',
      paid: 'Paid',
      change: 'Change',
      thanks: 'Thank you. Please come again.',
    },
  },
  // Step 20a: the managers' list of POS sales, as the server posted them
  posSales: {
    title: 'POS sales',
    description: 'What the counters sold, as it reached the books',
    back: 'POS sales',
    register: 'Register',
    allRegisters: 'All registers',
    columns: {
      number: 'Number',
      date: 'Date',
      register: 'Register',
      customer: 'Customer',
      cashier: 'Cashier',
      total: 'Total',
      status: 'Status',
    },
    walkIn: 'Walk-in',
    posted: 'Posted',
    soldShort: 'Sold short',
    soldAt: 'Sold at',
    device: 'Device',
    cashier: 'Cashier',
    customer: 'Customer',
    // Step 20b: a sale's shift; 20a's sales have none
    shift: 'Shift',
    lines: 'Items',
    batches: 'Batch {{lot}} · {{quantity}}',
    serials: 'Serial numbers: {{serials}}',
    shortLine: '{{quantity}} sold below zero',
    payments: 'Payments',
    paid: 'Paid',
    change: 'Change',
    // Step 20c (decision 31): what came back of a line, an exchange payment's return, the returns
    lineReturned: '{{quantity}} came back',
    fromReturn: 'From return {{number}}',
    returnsTitle: 'Returns',
    returnsSubtitle: 'The POS returns that took goods of this sale back, oldest first',
    noReturns: 'Nothing came back.',
    entry: 'Journal entry',
    print: 'Print receipt',
    // Decision 26: the day it was sold was closed, so the books hold it on the first open day
    bookedLater: 'Sold on {{sold}}. That day was closed in the books, so the sale is on {{date}}.',
    soldShortNotice:
      'Some items were sold without stock at {{warehouse}}. They stay on the Sold short list until the stock is put right.',
    notFound: "This POS sale doesn't exist.",
    needsConnection: 'POS sales are read from the server. Connect to the internet to see them.',
    emptyTitle: 'No POS sales yet',
    emptyBody: 'Sales made at a counter show here once their device syncs.',
    loadFailed: "Couldn't load the POS sales. Refresh the page to try again.",
  },
  // Step 20a: what the counters sold that the warehouse did not have (decision 30)
  soldShort: {
    title: 'Sold short',
    description:
      'POS sales that took more than the warehouse had. Count the shelf, then post an adjustment or receive the goods.',
    warehouse: 'Warehouse',
    allWarehouses: 'All warehouses',
    columns: {
      item: 'Item',
      sale: 'Sale',
      short: 'Sold short',
      batch: 'Batch',
      onHand: 'In stock now',
      status: 'Status',
    },
    // warn while the stock is below zero, good once it is back at zero or above
    statuses: { open: 'Below zero', fixed: 'Put right' },
    noBatch: 'No batch',
    serials: 'Left without a serial number: {{serials}}',
    needsConnection: 'This list is read from the server. Connect to the internet to see it.',
    emptyTitle: 'Nothing sold short',
    emptyBody: 'When a counter sells more than its warehouse has, the item shows here.',
    loadFailed: "Couldn't load the list. Refresh the page to try again.",
  },
  // Step 20b: the managers' list of shifts and a shift's page (pos.shift.manage, decision 26)
  posShifts: {
    title: 'POS shifts',
    description: 'Each cashier’s count of the drawer, and the cash the books expected',
    back: 'POS shifts',
    register: 'Register',
    allRegisters: 'All registers',
    show: 'Show',
    // 20b.6b: the status filter's first choice
    allStatuses: 'All shifts',
    // Decision 11: a shift closed without a count has its own pill
    statuses: { open: 'Open', closed: 'Closed', closed_without_count: 'Not counted' },
    columns: {
      shift: 'Shift',
      register: 'Register',
      cashier: 'Cashier',
      opened: 'Opened',
      closed: 'Closed',
      expected: 'Expected',
      counted: 'Counted',
      difference: 'Difference',
      status: 'Status',
    },
    // A difference in words (counted less expected), also for the bell and the POS screen
    over: '{{amount}} over',
    short: '{{amount}} short',
    even: 'No difference',
    // The page
    device: 'Device',
    cashier: 'Cashier',
    openedAt: 'Opened',
    closedAt: 'Closed',
    opening: 'Opening',
    openingCounted: 'Counted at the open',
    lastLeft: 'The last shift left',
    firstShift: 'The register’s first shift',
    floatReason: 'Brought in as',
    closing: 'Closing',
    deviceExpected: 'The device expected',
    heldDropped: 'Held bills dropped',
    countColumns: { note: 'Note', count: 'Count', amount: 'Amount' },
    asTotal: 'Counted as a total',
    cash: {
      title: 'Cash in the drawer',
      opening: 'Opening count',
      cashTaken: 'Cash taken',
      changeGiven: 'Change given',
      paidIn: 'Paid in',
      paidOut: 'Paid out',
      // Step 20c (decision 26)
      cashRefunded: 'Cash paid back',
      expected: 'Expected',
    },
    payments: 'Taken by method',
    sales_one: '{{formatted}} sale · {{total}}',
    sales_other: '{{formatted}} sales · {{total}}',
    // Step 20c (decision 27): what the returns paid back, and the Z report's sums
    refunds: 'Paid back by method',
    returns_one: '{{formatted}} return · {{total}}',
    returns_other: '{{formatted}} returns · {{total}}',
    seeReturns: 'See the returns',
    salesDiscount: 'Discounts on sales',
    salesVat: 'VAT on sales',
    returnsVat: 'VAT on returns',
    printZ: 'Print Z report',
    movements: 'Pay ins and pay outs',
    movementColumns: {
      time: 'Time',
      reason: 'Reason',
      direction: 'Kind',
      amount: 'Amount',
      note: 'Note',
      entry: 'Journal entry',
    },
    directions: { in: 'Pay in', out: 'Pay out' },
    noMovements: 'No money was put in or taken out.',
    entriesTitle: 'Journal entries',
    entries: { opening: 'Opening difference', float: 'Float', closing: 'Closing difference' },
    // Decision 22: the books keep the server's number
    expectedDiffers:
      'The device expected {{device}} and the server {{server}}: a sale or a pay in or out is missing on one side. The books use the server’s number.',
    withoutCount:
      'Nobody counted this drawer, so no difference was posted. The next shift’s opening count finds any money that is missing.',
    closedBy: 'Closed by {{name}} · {{time}}',
    stillOpen: 'Open since {{time}}. The expected cash counts what has synced so far.',
    // Decisions 11 and 27: a manager closes a stuck shift online, with a note for the audit log
    closeWithoutCount: 'Close without a count',
    closeTitle: 'Close {{number}} without a count?',
    closeBody:
      'For a shift its cashier can’t close: a lost device, or someone who went home. Nothing posts now; the next shift’s opening count finds any money that is missing.',
    closeNote: 'Why',
    closeNotePlaceholder: 'Sumi went home sick; the drawer went to the safe.',
    closeConfirm: 'Close without a count',
    closedToast: '{{number}} closed without a count',
    notFound: "This POS shift doesn't exist.",
    needsConnection: 'POS shifts are read from the server. Connect to the internet to see them.',
    emptyTitle: 'No shifts yet',
    emptyBody: 'A shift starts when a cashier counts the drawer on the POS screen.',
    loadFailed: "Couldn't load the POS shifts. Refresh the page to try again.",
  },
  // Step 20b: why money goes into or out of a drawer (decisions 4, 20, 46)
  posCashReasons: {
    title: 'POS cash reasons',
    description:
      'Why a cashier puts money into the drawer or takes it out, and the account it moves to',
    add: 'Add reason',
    newTitle: 'Add a reason',
    editTitle: 'Edit {{name}}',
    name: 'Name',
    namePlaceholder: 'Bank deposit',
    direction: 'Kind',
    directions: {
      in: 'Pay in: money comes into the drawer',
      out: 'Pay out: money goes out of the drawer',
    },
    // Decision 20: the edit form shows the kind, but not as a choice
    directionLocked:
      'A reason stays a pay in or a pay out, so the money it moved keeps its meaning. Add another reason for the other way.',
    account: 'Account',
    accountHints: {
      in: 'Where the money comes from: the safe, a bank, the owner.',
      out: 'Where the money goes: a bank, the safe, or an expense like tea for the staff.',
    },
    accountPlaceholder: 'Pick an account',
    show: 'Show',
    statuses: { active: 'Active', archived: 'Archived' },
    columns: { reason: 'Reason', direction: 'Kind', account: 'Account', status: 'Status' },
    pills: { in: 'Pay in', out: 'Pay out' },
    archive: 'Archive',
    restore: 'Restore',
    created: '{{name}} added',
    updated: 'Changes to {{name}} saved',
    archivedToast: '{{name}} archived',
    restoredToast: '{{name}} restored',
    readOnly: 'Ask a workspace owner for the pos.register.manage permission to change the reasons.',
    emptyTitle: 'No reasons yet',
    emptyBody:
      'Add why your cashiers move money: a float from the safe, a bank deposit, tea for the staff.',
    emptyArchivedTitle: 'No archived reasons',
    emptyArchivedBody:
      'A reason you no longer use can be archived. The money it moved stays in the books.',
    loadFailed: "Couldn't load the reasons. Refresh the page to try again.",
  },
  // Step 20c: the managers' list of POS returns and a return's page (decisions 30–32)
  posReturns: {
    title: 'POS returns',
    description: 'What the counters took back, and how the money went back',
    back: 'POS returns',
    register: 'Register',
    allRegisters: 'All registers',
    // Step 20c (20c.6b): the list opened from a shift's page ("See the returns") names its shift
    ofShift: 'The returns of shift {{number}}',
    showAll: 'Show every return',
    columns: {
      number: 'Number',
      date: 'Date',
      sale: 'Sale',
      register: 'Register',
      customer: 'Customer',
      cashier: 'Cashier',
      total: 'Given back',
      status: 'Status',
    },
    posted: 'Posted',
    // Decision 32: it came after the register's window; the server took it all the same
    outsideWindow: 'After the window',
    // Decision 1: its money paid for a new sale
    exchangeFor: 'Exchanged for {{number}}',
    walkIn: 'Walk-in',
    sale: 'Sale',
    soldOn: 'Sold on',
    shift: 'Shift',
    returnedAt: 'Taken back at',
    device: 'Device',
    cashier: 'Cashier',
    customer: 'Customer',
    note: 'Why it came back',
    lines: 'Items',
    batches: 'Back into batch {{lot}} · {{quantity}}',
    serials: 'Serial numbers: {{serials}}',
    refunds: 'Paid back',
    usedOn: 'Used on {{number}}',
    entry: 'Journal entry',
    print: 'Print return slip',
    // Like a sale (20a decision 26): the day it came back was closed in the books
    bookedLater:
      'Taken back on {{returned}}. That day was closed in the books, so the return is on {{date}}.',
    outsideWindowNotice:
      '{{number}} was older than {{register}} takes goods back for. The books took the return all the same, and the audit log has it.',
    notFound: "This POS return doesn't exist.",
    needsConnection: 'POS returns are read from the server. Connect to the internet to see them.',
    emptyTitle: 'No POS returns yet',
    emptyBody:
      'Goods a counter takes back show here once its device syncs: a shirt in the wrong size, a phone case that does not fit.',
    loadFailed: "Couldn't load the POS returns. Refresh the page to try again.",
  },
  // Step 26g: the Storefront menu (decision 5): the catalog, the shop's categories, a listing's
  // editor and the shop's settings with its launch. Online only, all behind storefront.manage, so
  // there is no read-only state: someone without the permission never sees the menu
  storefront: {
    // Decision 4: next to "View shop" on every page of the menu. The shop's server keeps an
    // answer for 30 seconds (26f.5), so "a minute" is safe
    changesSoon: 'Changes show in the shop within a minute',
    viewShop: 'View shop',
    needsConnection: 'The shop’s menu works on the server. Connect to the internet to use it.',
    statuses: { published: 'In the shop', draft: 'Draft' },
    badges: {
      most_picked: 'Most Picked',
      new: 'New',
      buy_one_get_one: 'Buy 1 Get 1',
      // Step 29b: offered only to a design with `extra_badges` (29b.5)
      organic: 'Organic',
      seasonal: 'Seasonal',
    },
    // Step 27d (decision 9): "Pay online" in place of Figma's "Mobile Banking", because
    // SSLCommerz's page takes cards and internet banking too. The checkbox in Shop settings
    // says what the shopper is offered
    payments: { cod: 'Cash on Delivery', online: 'Pay online' },
    // Step 27d: how an order that is placed was paid (the orders list's column, the order
    // page). An online order is confirmed only once its money arrives, so it is always paid
    orderPayments: { cod: 'Cash on Delivery', online: 'Paid online' },
    // Step 29d.5: the Pay online buttons (SHOP_ONLINE_CHANNELS), as the shop names them
    channels: { bkash: 'bKash', nagad: 'Nagad', card: 'Card' },
    moveUp: 'Move up',
    moveDown: 'Move down',
    // Step 26g.6: the save bar under a long form, while it has changes (the mockup's bar)
    unsaved: 'Changes not saved yet',
    discard: 'Discard changes',
    // Step 26h: the section editor, shared by a listing's description and the text pages (decision
    // 33). Moved here from `listing`; each page keeps its own title, placeholders and caption
    sections: {
      number: 'Section {{number}}',
      heading: 'Heading',
      body: 'Text',
      bodyHint:
        'A blank line starts a new paragraph. Lines that start with - make a list, and 1. a numbered one. **Bold** and [a link](https://…) work too.',
      add: 'Add section',
      remove: 'Remove section {{number}}',
      moveUp: 'Move section {{number}} up',
      moveDown: 'Move section {{number}} down',
      showPreview: 'Preview',
      hidePreview: 'Hide preview',
    },
    // Step 26h: one picture box of the logo, the hero or a picture banner (decision 34: a banner
    // is a picture, often with its words in it; a listing keeps its "photos")
    picture: {
      upload: 'Upload picture',
      replace: 'Replace picture',
      remove: 'Remove picture',
      uploading: 'Uploading…',
      preparing: 'Preparing the picture…',
      // A picture the job could not use: the error words say why; this empties the box
      drop: 'Remove it',
      alt: 'What the picture shows',
      fileHint: 'JPEG, PNG or WebP, under 8 MB, at least 200 pixels on each side.',
      // 26h.6: under an empty box after a save was tried (the schema refuses an empty id)
      missing: 'Upload a picture.',
    },
    // Step 26h: a color box and its contrast line (decisions 3 and 11)
    color: {
      // name = the box's label, for the palette button's accessible name
      palette: 'Pick {{name}} on a palette',
      // ratio = formatContrast() ("4.4:1", cut, not rounded), min = "4.5:1" or "3:1"
      ratio: '{{ratio}}, needs {{min}}',
      ok: 'Easy to read',
      low: 'Too low',
    },
    // Step 26h: the "Links to" select of the hero and a picture banner (decision 4)
    link: {
      label: 'Links to',
      kinds: {
        category: 'A shop category',
        listing: 'A product',
        offers: 'Products on offer',
        all: 'All products',
        other: 'Another address',
      },
      category: 'Shop category',
      categoryPlaceholder: 'Pick a category',
      listing: 'Product',
      listingPlaceholder: 'Pick a product',
      searchLabel: 'Search the catalog',
      noMatch: 'No listing matches.',
      href: 'Address',
      hrefPlaceholder: '/pages/about',
      hrefHint: 'A page of your shop, starting with /, or a whole link starting with https://.',
      // href = the address the choice makes, under the select: "Goes to /c/skin-care"
      goesTo: 'Goes to {{href}}',
      // The saved address names a category or product that is gone (renamed or deleted, decision 4)
      gone: 'Nothing in the shop has this address now, so shoppers get “page not found”. Pick where it goes again.',
      // A draft listing has no page in the shop yet
      draft: 'This product is a draft, so the link shows “page not found” until it is in the shop.',
    },
    settings: {
      title: 'Shop settings',
      description: 'Your online shop’s address, contact details, delivery and payment',
      // Before the first save: the form starts from the workspace's own details (decision 10)
      notSetUp:
        'The shop is not set up yet. Check these details, which come from your company, and save. The shop opens only when you choose Open the shop.',
      statusNotOpen: 'Not open yet',
      statusOpen: 'Open',
      addressTitle: 'Name and address',
      subdomain: 'Shop address',
      subdomainHint:
        'Lowercase English letters, numbers and single hyphens. Shoppers type it to reach your shop.',
      // Decision 3: once the shop is open, a new address breaks the old links
      subdomainLiveHint: 'The shop is open at this address. Changing it breaks links to it.',
      name: 'Shop name',
      nameHint: 'In the shop’s header and its browser tab. It can differ from your legal name.',
      // Step 36b
      seoDescription: 'Description for search engines',
      seoDescriptionHint:
        'Google shows it under your shop’s name. Empty: the shop writes one from its name and hotline.',
      // Only while "Also show the shop in …" is ticked (decision R2)
      seoDescriptionLanguageHint: 'Shown on the {{language}} pages only. Write it in {{language}}.',
      seoDescriptionPlaceholder:
        'Original Indian and Thai cosmetics. Next-day delivery in Dhaka, cash on delivery.',
      // count and max in the page's language
      seoCount: '{{count}} of {{max}} characters',
      language: 'Shop language',
      languageHint: 'The shop’s pages and messages are in this language.',
      contactTitle: 'Contact',
      contactHint: 'Shoppers see these on every page.',
      hotline: 'Hotline',
      hotlinePlaceholder: '09612-345678',
      hotlineHint: 'On every product page, next to "Hotline:".',
      address: 'Address',
      addressPlaceholder: 'House 12, Road 5, Dhanmondi, Dhaka 1205',
      addressHint: 'In the shop’s footer.',
      socialTitle: 'Social pages',
      socialHint: 'The whole link, starting with https://. An empty one has no icon in the footer.',
      facebookUrl: 'Facebook',
      instagramUrl: 'Instagram',
      xUrl: 'X',
      linkedinUrl: 'LinkedIn',
      facebookPlaceholder: 'https://facebook.com/nirvorpharmacy',
      instagramPlaceholder: 'https://instagram.com/nirvorpharmacy',
      xPlaceholder: 'https://x.com/nirvorpharmacy',
      linkedinPlaceholder: 'https://linkedin.com/company/nirvor',
      deliveryTitle: 'Stock and delivery',
      warehouse: 'Warehouse for the shop',
      warehousePlaceholder: 'Pick a warehouse',
      warehouseHint: 'The shop says "In stock" or "Out of stock" from this warehouse.',
      zones: 'Delivery zones',
      // max = STOREFRONT_ZONES_MAX in the page's language
      zonesHint:
        'Where you deliver and what it costs, up to {{max}}. The shopper picks one at checkout.',
      zoneNumber: 'Zone {{number}}',
      zoneName: 'Zone',
      zoneNamePlaceholder: 'Inside Dhaka',
      zoneCharge: 'Charge',
      // Decision 13: a charge of ৳0 is allowed (a zone you deliver to for free)
      zoneChargeHint: '৳0 means free in this zone.',
      addZone: 'Add zone',
      removeZone: 'Remove zone {{number}}',
      noZones: 'No delivery zone yet. Add one, like Inside Dhaka for ৳80.',
      freeDeliveryFrom: 'Free delivery from',
      freeDeliveryHint:
        'Orders of this much or more pay no delivery charge. Empty means never free.',
      minimumOrder: 'Minimum order',
      minimumOrderHint: 'Checkout waits until the cart reaches this. Empty means no minimum.',
      // Step 27b (decisions 4 and 17): the service the sales order and the invoice bill the
      // delivery charge as. Empty = the first order with a charge makes "Delivery charge"
      deliveryProduct: 'Delivery charge’s service',
      deliveryProductAuto: 'Made by the first order with a charge',
      deliveryProductHint:
        'Sales orders and invoices bill the delivery charge as this service. Leave it empty and the first order with a charge makes one called Delivery charge.',
      // name · sku of an active service (deliveryChoices)
      deliveryProductOption: '{{name}} · {{sku}}',
      paymentTitle: 'Payment',
      payments: 'Ways to pay',
      paymentsHint:
        'Pay online sends the shopper to your SSLCommerz store’s page: bKash, Nagad, a card or internet banking. The order is confirmed when the money arrives.',
      // Step 27d (decision 4): the Pay online box stays disabled until the gateway is ready
      paymentsOnlineNotReady:
        'To offer Pay online, save the Online payment card with both of its accounts.',
      // Step 34a: how a Cash on Delivery order is checked, one card per way (SHOP_COD_CHECKS)
      codCheck: 'Check Cash on Delivery orders',
      codCheckHint:
        'Keeps fake orders away from your packers. An order paid online needs no check.',
      codChecks: {
        call: {
          title: 'Your team calls',
          text: 'Each order says “Call to confirm” and can’t be packed until someone has called the shopper.',
        },
        sms_code: {
          title: 'SMS code',
          text: 'The shopper types a code sent to their phone before the order is placed.',
        },
        none: {
          title: 'No check',
          text: 'Orders come in ready to pack. Fake ones come in too.',
        },
      },
      // The SMS do not reach phones yet (smsCodeReady): the first while the code is not offered,
      // the second, in warn, for a shop that still has it
      smsCodeLater: 'The SMS code shows here once Omnivo can send SMS to phones.',
      smsCodeNotReady:
        'The SMS codes do not reach phones yet, so shoppers can’t finish a Cash on Delivery order. Pick another check and save.',
      // Step 35a: shoppers' accounts, off until the owner ticks the box
      accountsTitle: 'Customer accounts',
      accountsText: 'For shoppers who come back. Nobody needs an account to order.',
      accountsOn: 'Let shoppers make an account',
      accountsHint:
        'They sign in with a code sent to their email, see their orders, order again and save addresses. Turned off, the accounts are kept but nobody can sign in.',
      create: 'Set up the shop',
      created: 'Shop set up. Open it when the checklist is done.',
      updated: 'Shop settings saved',
      // Decision 3: the dialog when a save changes the address of an open shop
      moveTitle: 'Change the shop’s address?',
      moveBody:
        '{{from}} stops working as soon as you save, and so do the links to it on Facebook or in an SMS. Nothing sends shoppers on to {{to}}.',
      moveConfirm: 'Change the address',
      loadFailed: "Couldn't load the shop settings. Refresh the page to try again.",
      // Step 29d.5 (language_switch): language = the other language, in its own script
      secondLanguage: 'Let shoppers switch the shop to {{language}}',
      secondLanguageHint:
        'A button in the shop’s header. Product and category names stay as you typed them.',
      // Step 29d.5 (online_channels): Pay online split into buttons
      channels: 'Show Pay online as separate buttons',
      channelsHint:
        'Each button opens SSLCommerz’s page on that way to pay. None ticked shows one Pay online button. Tick Pay online first.',
    },
    // Step 29d.5 (delivery_slots): Shop settings → Delivery times, only in a design with a slot
    // picker. Times are whole hours in the workspace's time zone
    slots: {
      title: 'Delivery times',
      subtitle:
        'For the zones you deliver yourself: couriers do not promise a time, so leave their zones out.',
      slotDays: 'Days the checkout offers',
      slotDaysHint: 'A time closes when its day is too near, or the slot is full.',
      // count = days, today included; formatted = count in the page's digits
      days_one: 'Today only',
      days_other: '{{formatted}} days, from today',
      none: 'No delivery time yet. The checkout asks for none.',
      noZones: 'Save a delivery zone first. A time belongs to saved zones.',
      // number = the slot's place, from 1
      number: 'Time {{number}}',
      remove: 'Remove time {{number}}',
      from: 'From',
      to: 'To',
      closes: 'Closes',
      // How long before the time starts it closes: 0, then whole hours, else minutes.
      // formatted = count in the page's digits
      cutoffStart: 'When it starts',
      cutoffMinutes_one: '{{formatted}} minute before',
      cutoffMinutes_other: '{{formatted}} minutes before',
      cutoffHours_one: '{{formatted}} hour before',
      cutoffHours_other: '{{formatted}} hours before',
      capacity: 'Orders a day',
      capacityHint: 'Empty means no limit.',
      zones: 'For these zones',
      zonesHint: 'A zone added on this page shows here once it is saved.',
      add: 'Add delivery time',
      // max = SHOP_SLOTS_MAX in the page's digits
      max: 'Up to {{max}}.',
    },
    // The checklist card on the settings page, until the shop is open (decision 1)
    launch: {
      title: 'Open the shop',
      description: 'Three things before shoppers can order',
      warehouse: 'Pick the warehouse the shop sells from',
      zone: 'Add at least one delivery zone',
      listing: 'Show at least one listing in the shop, with a photo and a price',
      goToCatalog: 'Go to the catalog',
      done: 'Done',
      notDone: 'Not done yet',
      // The button waits for the first save: the checklist reads the saved settings
      saveFirst: 'Save the settings first. The checklist reads what is saved.',
      open: 'Open the shop',
      confirmTitle: 'Open {{name}}?',
      confirmBody:
        '{{url}} starts answering, and anyone can see your listings and order from them. A shop can’t be closed again, but you can take listings out of it.',
      opened: '{{name}} is open',
      openTitle: 'The shop is open',
      // date = the launch day in the workspace's time zone
      openSince: 'Open since {{date}} at {{url}}',
    },
    // Step 27d: Shop settings → Online payment (decisions 4 and 15), the tenant's own SSLCommerz
    // store. Its own form with its own footer, beside the settings form. The password never
    // comes back from the API
    gateway: {
      title: 'Online payment',
      description:
        'Your SSLCommerz store. Shoppers pay on its page, and the money goes to your SSLCommerz account.',
      // The card's pill: nothing saved, ready, or an account that no longer fits (ready: false)
      statuses: { notSaved: 'Not set up', ready: 'Ready', notReady: 'Needs an account' },
      notReady:
        'One of the two accounts is archived or no longer fits. Pick another one and save. Until then the checkout does not offer Pay online.',
      provider: 'Gateway',
      providers: { sslcommerz: 'SSLCommerz' },
      mode: 'Store',
      modes: { sandbox: 'Sandbox', live: 'Live' },
      modeHint:
        'A sandbox store takes test cards and moves no real money. Switch to live with the live store’s ID and password once SSLCommerz approves your shop.',
      storeId: 'Store ID',
      storeIdPlaceholder: 'nirvo67412bc0d9f1e',
      storeIdHint: 'From the email SSLCommerz sent when it opened your store.',
      password: 'Store password',
      passwordHint:
        'The API password from the same email, not the one you sign in to SSLCommerz with.',
      // A saved gateway: the box starts empty, and an empty box keeps the saved password
      passwordSavedPlaceholder: 'Saved',
      passwordSavedHint:
        'A password is saved and never shown. Leave this empty to keep it, or type a new one.',
      moneyAccount: 'Account the money goes into',
      moneyAccountPlaceholder: 'Pick an account',
      moneyAccountHint:
        'An account that holds money, like “SSLCommerz balance” under your bank accounts. SSLCommerz pays your bank later, in one transfer.',
      feeAccount: 'Gateway fee account',
      feeAccountPlaceholder: 'Pick an expense account',
      feeAccountHint:
        'SSLCommerz keeps its fee from each payment. The fee is posted here, so the money account shows what SSLCommerz will pay you.',
      // code · name, like the other account selects
      accountOption: '{{code}} · {{name}}',
      noMoneyAccounts:
        'No active account holds money yet. Add one under the bank accounts in the chart of accounts.',
      noFeeAccounts: 'No active expense account yet. Add one in the chart of accounts.',
      test: 'Test connection',
      testing: 'Testing…',
      // Decision 15: the test uses what is saved, so it waits while the form has changes
      testSaveFirst: 'Save your changes first. The test uses what is saved.',
      // The last test's line (lastTest). date = the date and time in the workspace's time zone
      neverTested: 'Not tested yet.',
      testWorked: 'SSLCommerz accepted the store. Tested {{date}}.',
      testRejected:
        'SSLCommerz refused the store ID or the password, or the store is not active. Check them, and that the store is Sandbox or Live as SSLCommerz says. Tested {{date}}.',
      testUnreachable: 'SSLCommerz did not answer. Try again in a few minutes. Tested {{date}}.',
      create: 'Save gateway',
      created: 'Payment gateway saved. Tick Pay online under Payment to offer it.',
      updated: 'Payment gateway saved',
      loadFailed: "Couldn't load the payment gateway. Refresh the page to try again.",
    },
    // The page of the channels a customer can write on; each channel's own words are below
    chatChannels: {
      title: 'Chat channels',
      description:
        'Where customers can write to your shop. Your team answers them all in the Inbox.',
      notSetUpTitle: 'Set up the shop first',
      notSetUpBody: 'Save the shop’s settings, then connect a channel here.',
    },
    // Step 44a: the Telegram card on Chat channels
    telegram: {
      title: 'Telegram',
      description: 'Customers write to your shop’s bot, and your team answers from the Inbox.',
      statuses: { none: 'Not connected', connected: 'Connected', problem: 'Needs attention' },
      wasConnected:
        'The bot @{{username}} was connected before. Its conversations are still in the Inbox. Paste its token to connect it again.',
      steps: {
        open: 'Open Telegram and write to @BotFather.',
        make: 'Send /newbot and give the bot your shop’s name.',
        copy: 'Copy the token it gives you and paste it here.',
      },
      token: 'Bot token',
      tokenHint: 'Whoever has it runs the bot, so Omnivo keeps it locked and never shows it again.',
      greeting: 'Greeting',
      greetingPlaceholder: 'Welcome to Rahman Fashion! Tell us what you are looking for.',
      greetingHint: 'Sent once to each new customer. Empty = no greeting.',
      connect: 'Connect bot',
      connecting: 'Connecting…',
      connected: '@{{username}} is connected',
      // Step 45: the shop's pages link to the bot
      shopButton: 'Show a Telegram button in the shop',
      shopButtonHint: 'In the footer and on every product page. Shows within about a minute.',
      save: 'Save changes',
      saved: 'Telegram settings saved',
      lastMessage: 'Last message from a customer: {{date}}',
      noMessageYet: 'No customer has written yet. Open the bot and press Start to try it.',
      check: 'Check connection',
      checking: 'Checking…',
      works: 'The bot works',
      disconnect: 'Disconnect',
      disconnected: 'The bot is disconnected',
      disconnectTitle: 'Disconnect @{{username}}?',
      disconnectBody:
        'New messages stop coming and nobody can answer. The conversations stay in the Inbox, and the bot stays in Telegram.',
      keep: 'Keep the bot',
      problems: {
        rejected:
          'Telegram does not take the token any more. Disconnect the bot, then connect it with a new token from @BotFather.',
        unreachable: 'Telegram did not answer. Check again in a minute.',
        webhook_taken:
          'Another program took over this bot, so its messages do not come here. Disconnect the bot, then connect it again.',
        webhook_failing:
          'Telegram can’t deliver messages to Omnivo right now. Check again in a few minutes.',
      },
      loadFailed: 'The Telegram bot did not load. Reload the page to try again.',
    },
    // Step 44b: the AI's part of the Telegram card
    assistant: {
      title: 'AI assistant',
      on: 'Let the AI answer customers',
      onHint:
        'It answers from your shop: products, prices, stock and delivery. It takes Cash on Delivery orders after the customer says yes, and passes the rest to your team. It stops in a chat once one of you answers. The messages go to Anthropic, the company behind the AI.',
      notes: 'What the AI should know',
      notesPlaceholder: 'We exchange a size within 3 days. Our showroom in Uttara is open 10 to 8.',
      notesHint:
        'It knows your products, prices and delivery charges already. Customers can get these words, so write no secrets.',
      save: 'Save AI settings',
      saved: 'AI settings saved',
      turnedOn: 'The AI answers your customers now',
      turnedOff: 'The AI is off. Your team answers.',
      notHere: 'The AI assistant is not available here yet. Your team answers from the Inbox.',
      stopped: 'The AI is not available right now, so every chat waits for your team.',
    },
    // Step 44a: the Inbox
    chat: {
      title: 'Inbox',
      description: 'What customers write to your shop on Telegram',
      view: 'Show',
      views: { waiting: 'Waiting', mine: 'Mine', open: 'Open', closed: 'Closed' },
      searchLabel: 'Name or @username',
      states: {
        waiting: 'Waiting',
        answered: 'Answered',
        assistant: 'With the AI',
        closed: 'Closed',
        blocked: 'Blocked the bot',
      },
      kinds: {
        text: 'Message',
        photo: 'Photo',
        voice: 'Voice message',
        audio: 'Audio file',
        video: 'Video',
        document: 'File',
        sticker: 'Sticker',
        location: 'Location',
        contact: 'Contact',
        started: 'Opened the chat',
        other: 'Something Omnivo can’t show',
      },
      youSaid: 'You: {{text}}',
      empty: {
        waiting: 'Nobody is waiting',
        mine: 'You have no conversation',
        open: 'No open conversation',
        closed: 'No closed conversation',
      },
      noChannelTitle: 'No chat channel is connected',
      noChannelBody: 'Connect your shop’s Telegram bot, and what customers write shows here.',
      connectChannel: 'Connect a channel',
      emptyBody: 'When a customer writes to your shop’s Telegram bot, the conversation shows here.',
      noMatchTitle: 'No conversation matches',
      noMatchBody: 'Try another part of the name, or another tab.',
      showMore: 'Show more',
      pickOne: 'Pick a conversation to read it.',
      loadFailed: 'The conversations did not load. Omnivo tries again by itself.',
      with: 'Conversation with {{name}}',
      messages: 'Messages',
      older: 'Show older messages',
      nobodyHasIt: 'Nobody has it',
      hasIt: '{{name}} has it',
      take: 'Take it',
      giveBack: 'Give it back',
      close: 'Close',
      reopen: 'Open again',
      reply: 'Your answer',
      replyHint: 'Enter sends it. Shift and Enter start a new line.',
      send: 'Send',
      sending: 'Sending…',
      sent: 'Sent',
      sendAgain: 'Send again',
      greeting: 'Greeting',
      member: 'Your team',
      assistant: 'AI assistant',
      takesOver: 'Your answer takes the chat over from the AI.',
      order: 'Order {{number}}',
      // Why the AI passed the chat on
      handovers: {
        asked: 'The customer asked for a person.',
        unsure: 'The AI did not know the answer, so it passed the chat to you.',
        order_problem: 'The AI could not place the order. Read the chat and help the customer.',
        not_text: 'The customer sent something the AI can’t read, like a photo or a voice message.',
        limit: 'The AI reached today’s limit, so this chat waits for you.',
        off: 'The AI can’t work right now, so this chat waits for you.',
        failed: 'The AI’s answer did not go through, so this chat waits for you.',
      },
      photoFrom: 'Photo from {{name}}',
      photoComing: 'The photo is coming…',
      photoFailed: 'The photo could not be loaded',
      blockedNotice: 'The customer blocked the bot. You can answer again once they write.',
      offNotice:
        'The Telegram bot is not connected, so nobody can answer. Connect it in Chat channels.',
      notFoundTitle: 'This conversation did not open',
    },
    // Step 29f.6 (G1, G3, G6): Shop settings' "Your own domain" card, storefront.manage. One domain
    // per shop. hostname = www.sunanshop.com; minutes and days come from the contract's constants
    domain: {
      title: 'Your own domain',
      description: 'Open the shop at your business’s own address, like www.sunanshop.com.',
      // The card's pill: no domain, waiting for the record, working, or a problem (G6)
      statuses: {
        none: 'Not added',
        pending: 'Waiting for the DNS record',
        active: 'Active',
        failed: 'Not working',
      },
      // G8: a stack without Cloudflare for SaaS (the demo, development without the fake)
      off: 'Own domains are not available here yet. The shop opens at its Omnivo address.',
      hostname: 'Domain',
      hostnamePlaceholder: 'www.sunanshop.com',
      // The plan's "bare domain" point: the card recommends www.
      hostnameHint:
        'Type the name alone, without https://. Use the www. name: most domain companies can’t point the bare name (sunanshop.com) here, so set the bare name to forward to www. at your domain company.',
      add: 'Add domain',
      adding: 'Adding…',
      added: '{{hostname}} added. Add its DNS record next.',
      // The one record (G3: a CNAME, no TXT)
      record: 'The DNS record to add',
      recordHelp:
        'Add this record where you bought the domain, in its DNS settings. Some panels want only the first part of the name, like www.',
      recordType: 'Type',
      recordName: 'Name',
      recordTarget: 'Points to',
      copy: 'Copy',
      copyLabel: 'Copy {{value}}',
      copied: 'Copied',
      pending:
        'Omnivo checks the record every {{minutes}} minutes. The shop opens at {{hostname}} once the record works and its certificate is ready, usually within an hour. A domain waits for its record up to {{days}} days.',
      active:
        'The shop opens at {{hostname}}. Its Omnivo address sends shoppers here, so old links keep working.',
      activeSince: 'Active since {{date}}.',
      // checkedAt, in the workspace's time zone
      checked: 'Last checked {{date}}.',
      notChecked: 'Not checked yet.',
      // Why a domain is failed (STOREFRONT_DOMAIN_FAILURES). Each says what to do
      failures: {
        refused:
          'Cloudflare would not take this domain. It may be set up in another Cloudflare account, or typed wrong. Remove it and add the right name, or free it there and check again.',
        timed_out:
          'The DNS record was not found in {{days}} days, so Omnivo stopped waiting. Add the record below, then check again.',
        stopped:
          'The domain stopped working: its DNS record changed, or its certificate failed. The shop opens at its Omnivo address until it works again. Put the record back, then check again.',
      },
      // Cloudflare's own words, in English
      detail: 'Cloudflare said: “{{detail}}”',
      check: 'Check again',
      checking: 'Checking…',
      checkStarted: 'Omnivo is checking {{hostname}}',
      remove: 'Remove domain',
      removeTitle: 'Remove {{hostname}}?',
      removeBody:
        'The shop opens at its Omnivo address again at once. Links to {{hostname}} stop working, so change them where you shared them.',
      keep: 'Keep the domain',
      removed: '{{hostname}} removed',
      loadFailed: "Couldn't load the shop's domain. Refresh the page to try again.",
    },
    // Step 28a: Storefront → Shop couriers (/storefront/couriers, decision 15), storefront.manage.
    // An account books with the courier's API (Steadfast) or names a courier the shop books by
    // hand (decision 14)
    couriers: {
      title: 'Shop couriers',
      description:
        'The couriers your parcels go with, and the one the Packed dialog books with first',
      add: 'Add courier account',
      view: 'Show',
      views: { active: 'Active', archived: 'Archived' },
      statuses: { active: 'Active', archived: 'Archived' },
      // A second, brand pill on the default account's row (decision 13)
      isDefault: 'Books first',
      // The line under the account's name. courier = the courier's name (names below)
      providers: {
        steadfast: '{{courier}} · books by its API',
        manual: '{{courier}} · booked by hand',
      },
      // SHOP_COURIERS. Names, so the same in Bangla, like the shop's own list
      names: {
        pathao: 'Pathao',
        steadfast: 'Steadfast',
        redx: 'RedX',
        ecourier: 'eCourier',
        paperfly: 'Paperfly',
      },
      columns: {
        account: 'Account',
        news: 'Courier’s news',
        test: 'Last test',
        // Step 28b (decision 12)
        holds: 'Holds',
        status: 'Status',
        // 28a.6: the row menu's column, read by screen readers only
        actions: 'Actions',
      },
      // The news column (lastWebhookAt, decision 16). date = the date and time in the
      // workspace's time zone
      newsAt: 'Last arrived {{date}}',
      newsNever: 'None yet',
      newsNeverHint:
        'Paste the webhook into the courier’s panel. Until then, Omnivo asks every 15 minutes.',
      newsManual: 'Moved by hand',
      // The last test column (lastTest)
      neverTested: 'Not tested',
      testWorked: 'Keys accepted {{date}}',
      testRejected: 'Keys refused {{date}}',
      testUnreachable: 'No answer {{date}}',
      // Step 28b (decision 12): what the courier holds of the shop's cash, the posted COD
      // receipts of its parcels (a voided one drops out). amount = whole taka, count = the
      // parcels
      holds_one: '{{amount}} · {{formatted}} parcel',
      holds_other: '{{amount}} · {{formatted}} parcels',
      holdsNothing: 'Nothing yet',
      // No COD account: the rider's cash is a receipt typed by hand, as before 28b
      holdsNoAccount: 'No COD account',
      // The row menu
      actionsFor: 'Actions for {{name}}',
      edit: 'Edit',
      test: 'Test connection',
      renewToken: 'New webhook token',
      // Step 28c (decision 14): a new payout of this account
      recordPayout: 'Record payout',
      archive: 'Archive',
      restore: 'Restore',
      // The test's toast. courier = the courier's name
      testedWorked: '{{courier}} accepted the keys',
      testedRejected: '{{courier}} refused the keys. Check them in Edit.',
      testedUnreachable: '{{courier}} did not answer. Try again in a few minutes.',
      emptyTitle: 'No courier account yet',
      emptyBody:
        'Add your Steadfast account to book parcels as orders are packed, or a courier you book by hand, to keep its tracking codes on the orders.',
      archivedEmptyTitle: 'No archived courier account',
      archivedEmptyBody:
        'An account you archive shows here. Its parcels on their way still get the courier’s news.',
      loadFailed: "Couldn't load the courier accounts. Refresh the page to try again.",
      // The card above the list (setDefaultCourier, decision 13)
      default: {
        title: 'Book at Packed',
        description:
          'The courier the Packed dialog starts with. Whoever packs the order can still change it.',
        label: 'Book with',
        none: 'Don’t book at Packed',
        hint: 'Only an account that books by its API. With none, a parcel is booked with Book courier, or by hand.',
        noApiAccount: 'Add a Steadfast account to book parcels as orders are packed.',
        save: 'Save',
        saved: 'Packed books with {{name}} first',
        cleared: 'Packed books with no courier first',
      },
      // The account dialog (create and update, by provider)
      form: {
        addTitle: 'Add a courier account',
        editTitle: 'Edit {{name}}',
        provider: 'How it books',
        providers: { steadfast: 'Steadfast, by its API', manual: 'Another courier, by hand' },
        providerHints: {
          steadfast:
            'Omnivo books each parcel with Steadfast, and Steadfast’s news move the order.',
          manual:
            'You book on the courier’s own website or app, then type its tracking code into the order.',
        },
        // Editing: the provider is shown, not offered (courier_provider_fixed)
        providerFixed: 'An account’s courier can’t change. Add a new account for another courier.',
        name: 'Name',
        namePlaceholder: 'Steadfast Dhaka',
        nameHint:
          'Only your team sees it. Two accounts with one courier, one per pickup point, need two names.',
        apiKey: 'API key',
        secretKey: 'Secret key',
        keysHint: 'Both are on the API page of your Steadfast panel.',
        // A saved account: the boxes start empty, and an empty box keeps its key
        keySavedPlaceholder: 'Saved',
        keysSavedHint:
          'The keys are saved and never shown. Leave a box empty to keep its key, or type a new one.',
        courier: 'Courier',
        courierPlaceholder: 'Pick a courier',
        courierHint: 'Whose website or app you book on. The tracking page names it.',
        // Step 28b (decisions 2, 3 and 20): active accounts only, code · name. Empty is a real
        // choice, so its option says what it means
        codAccount: 'COD account',
        codAccountNone: 'None: record the rider’s cash by hand',
        codAccountHint:
          'An account that holds money, like “Cash with Steadfast”. When a parcel is delivered, a money receipt for what the rider collected goes into it. Its balance is what the courier owes you.',
        // Editing an account that has one: the receipts already made stay where they went
        codAccountSavedHint:
          'A change counts for the next receipts only. The receipts already made stay in the account they went into.',
        chargeAccount: 'Courier charges account',
        chargeAccountNone: 'None yet',
        chargeAccountHint:
          'An expense account, like “Courier charges”. The courier’s delivery and return charges go here when its payout is recorded.',
        accountOption: '{{code}} · {{name}}',
        noCodAccounts:
          'No active account holds money yet. Add one, like “Cash with Steadfast”, under the cash accounts in the chart of accounts.',
        noChargeAccounts: 'No active expense account yet. Add one in the chart of accounts.',
        create: 'Add account',
        save: 'Save changes',
        created: 'Courier account {{name}} added',
        updated: 'Courier account saved',
        // Step 39 (P3): the Steadfast panel's sign-in, for the phone check on a shop order
        panelTitle: 'Steadfast panel sign-in (optional)',
        panelHint:
          'Used only for the phone check on shop orders: Omnivo signs in to your Steadfast panel and reads how many parcels a phone took or cancelled.',
        panelEmail: 'Panel email',
        panelPassword: 'Panel password',
        panelWarning:
          'The email and password you sign in to steadfast.com.bd with. Anyone with this password can use your whole Steadfast account, payouts too.',
        panelSavedHint:
          'The sign-in is saved and never shown. Leave both boxes empty to keep it, or type both again to change it.',
        panelRemove: 'Remove the saved panel sign-in',
      },
      // After an API account is added, and after New webhook token. The token is in the answer
      // once (courierAccountSavedSchema), so the dialog says so
      webhook: {
        title: 'Paste the webhook into Steadfast',
        description:
          'Steadfast sends each parcel’s news to this address. Paste both into the webhook settings of your Steadfast panel.',
        url: 'Callback URL',
        token: 'Auth token (Bearer)',
        tokenHint: 'Shown only this once. If it is lost, make a new one from the account’s menu.',
        copyUrl: 'Copy URL',
        copyToken: 'Copy token',
        copied: 'Copied',
        poll: 'Until the first news arrive, Omnivo asks Steadfast every 15 minutes, so orders still move, only later.',
        done: 'Done',
      },
      renewing: {
        title: 'Make a new webhook token for {{name}}?',
        body: 'The old token stops working at once. Steadfast’s news are refused until you paste the new one into its panel.',
        submit: 'Make new token',
      },
      archiving: {
        title: 'Archive {{name}}?',
        body: 'No new parcel goes with it. Its parcels on their way still get the courier’s news.',
        // The default account: archiving it clears the default too (28a.2)
        bodyDefault:
          'No new parcel goes with it, and Packed books with no courier first. Its parcels on their way still get the courier’s news.',
        submit: 'Archive account',
      },
      archived: '{{name}} archived',
      restored: '{{name}} restored',
      tokenRenewed: 'New webhook token made',
    },
    // Step 28c: Storefront → Shop payouts (/storefront/payouts, decision 13), with
    // storefront.payout.manage. A payout is the courier's transfer of the riders' cash to the
    // bank, its charges taken off
    payouts: {
      title: 'Shop payouts',
      description: 'The COD money your couriers send to the bank, with their charges taken off',
      new: 'Record payout',
      account: 'Courier account',
      allAccounts: 'All courier accounts',
      // An archived account keeps its payouts, and can still pay out (decision 4)
      archivedAccount: '{{name}} (archived)',
      view: 'Show',
      views: { all: 'All', posted: 'Posted', voided: 'Voided' },
      // PAYOUT_STATUSES
      statuses: { posted: 'Posted', voided: 'Voided' },
      columns: {
        number: 'Number',
        date: 'Date',
        account: 'Courier account',
        reference: 'Courier’s reference',
        parcels: 'Parcels',
        collected: 'Collected',
        charges: 'Charges',
        net: 'To the bank',
        status: 'Status',
      },
      emptyTitle: 'No payouts yet',
      emptyBody:
        'When Steadfast sends the riders’ cash to your bank, record it here: tick the parcels it paid, or match its payout file.',
      filteredEmptyTitle: 'No payout matches',
      filteredEmptyBody: 'No payout has this courier account and status.',
      showAll: 'Show every payout',
      loadFailed: "Couldn't load the payouts. Refresh the page to try again.",
    },
    // Step 28c: a new payout (/storefront/payouts/new) and a payout's page
    payout: {
      back: 'Shop payouts',
      newTitle: 'Record a courier payout',
      newDescription:
        'Tick the parcels this transfer paid. Saving posts it: the money moves out of the courier’s COD account into the bank.',
      account: 'Courier account',
      accountPlaceholder: 'Pick the courier account that paid',
      // The account select's options (payoutAccountSchema.holds), whole taka
      accountHolds_one: '{{name}} · holds {{amount}} in {{formatted}} parcel',
      accountHolds_other: '{{name}} · holds {{amount}} in {{formatted}} parcels',
      accountHoldsNothing: '{{name}} · holds nothing',
      // Disabled: with no COD account there is nothing to pay out (payout_account_no_cod)
      accountNoCod: '{{name}} · no COD account',
      date: 'Date',
      dateHint: 'The day the money reached the bank, as on the bank statement.',
      bankAccount: 'Paid into',
      bankAccountPlaceholder: 'Pick an account',
      bankAccountHint: 'The bank or mobile wallet account the courier sent the money to.',
      // The setup's bank accounts, without this courier account's own COD account (decision 7)
      noBankAccounts:
        'No other active account holds money. Tick “Holds money” on your bank account in the chart of accounts.',
      reference: 'Courier’s reference',
      referencePlaceholder: 'SFC-23618228',
      referenceHint:
        'The payment’s number in the courier’s panel, or the bank’s reference. It prints on the voucher.',
      note: 'Note',
      notePlaceholder: 'Tuesday’s Steadfast payout for the Mirpur pickup',
      // No charges account: a line with a charge is refused (payout_account_no_charges)
      noChargeAccount:
        '{{name}} has no courier charges account, so only parcels with no charge can be paid out. Pick one in Shop couriers to record the charges.',
      // The parcels card (payoutParcelsSchema)
      parcelsTitle: 'Parcels',
      parcelsDescription:
        'The parcels of {{name}} that no payout has taken yet. Tick the ones this transfer paid.',
      pickAccountFirst: 'Pick the courier account to see its parcels.',
      matchFile: 'Match a payout file',
      tickAll: 'Tick all',
      clear: 'Clear',
      columns: {
        parcel: 'Parcel',
        status: 'Status',
        receipt: 'Money receipt',
        collected: 'Collected',
        charge: 'Charge',
        net: 'To the bank',
      },
      // invoice = the courier's invoice (W-000123, W-000123-2)
      tick: 'Pay out {{invoice}}',
      chargeLabel: 'Charge for {{invoice}}',
      // PAYOUT_LINE_KINDS, under the invoice: a charge line brought no cash (decision 4)
      kinds: { cod: 'Delivered with cash', charge: 'Charge only: no cash came' },
      // The courier's own charge (courierCharge, mine 22), under the charge box. courier = its name
      courierSaid: '{{courier}} said {{amount}}',
      courierSilent: '{{courier}} has not said its charge',
      noParcelsTitle: 'Nothing to pay out',
      noParcelsBody:
        'Every parcel of {{name}} is paid out. A parcel shows here once it is delivered and its COD receipt is made, or once it came back with a charge.',
      // The totals on subtle under the table
      ticked_one: '{{formatted}} parcel ticked',
      ticked_other: '{{formatted}} parcels ticked',
      collected: 'Collected',
      charges: 'Charges',
      net: 'To the bank',
      // After a file was matched (payoutMatchSchema.fileNet): the bank figure the file gives,
      // held against the ticked lines'
      fileNet: 'The file says {{amount}} reached the bank',
      fileAgrees: 'Agrees',
      fileOutBy: 'Out by {{amount}}',
      save: 'Record payout',
      saveHint:
        'Saving posts the payout. A mistake is voided on the payout’s page, which frees its parcels again.',
      created: '{{number}} recorded',
      // The payout's own page
      facts: {
        account: 'Courier account',
        bankAccount: 'Paid into',
        date: 'Date',
        reference: 'Courier’s reference',
        codAccount: 'Out of',
        chargeAccount: 'Charges to',
        branch: 'Branch',
        note: 'Note',
      },
      linesTitle: 'Parcels paid',
      linesDescription: 'What each parcel brought, and what the courier kept',
      // The lines' total row (approved with the mockup)
      total: 'Total',
      print: 'Print voucher',
      entry: 'Journal entry',
      voidEntry: 'Reversal',
      void: 'Void payout',
      voidTitle: 'Void {{number}}',
      voidBody:
        'Its entry is reversed on the void date, and its parcels can be paid out again. The payout stays in the list with its number.',
      voidDate: 'Void date',
      voidDateHint: 'The day it turned out wrong, like the day you found it was recorded twice.',
      voidReason: 'Reason',
      voidReasonPlaceholder: 'Recorded twice: the same Steadfast payment as CPO-2026-27-0003',
      confirmVoid: 'Void payout',
      voided: '{{number}} voided',
      voidedNotice: 'Voided on {{date}}: {{reason}}. Its parcels can be paid out again.',
      notFound: "This payout doesn't exist.",
      loadFailed: "Couldn't load the payout. Refresh the page to try again.",
      // The payout file dialog (decisions 10–12, mine 18 and 19). name = the courier account
      csv: {
        title: 'Match the courier’s payout file',
        description:
          'The payout’s CSV from {{name}}’s panel. Omnivo ticks the parcels it names and takes their charges.',
        choose: 'Choose CSV file',
        fileHint:
          'One payout at a time, up to 1 MB and 5,000 rows. The file is read to tick the parcels, never kept.',
        reading: 'Reading the file…',
        matching: 'Matching…',
        // The mapping step: the saved map or the preset names a column the file lacks.
        // names = those names, in quotes, joined with commas
        mapTitle: 'Which column is which?',
        mapMissing: 'Not in the file: {{names}}. Pick the file’s own columns.',
        mapFirst: 'Pick the file’s columns once. They are kept for {{name}}’s next file.',
        key: 'Parcels are named by',
        // PAYOUT_CSV_KEYS
        keys: {
          invoice: 'Invoice (W-000123)',
          tracking_code: 'Tracking code',
          consignment_id: 'Courier’s ID',
        },
        keyColumn: 'Its column',
        collectedColumn: 'Collected column',
        collectedHint:
          'What the rider collected. Without it, a parcel with another amount can’t be found.',
        chargeColumn: 'Charge column',
        chargeHint:
          'The courier’s charge for each parcel. Without it, the charges stay what the courier’s news said.',
        columnPlaceholder: 'Pick a column',
        columnNone: 'Not in the file',
        match: 'Match the file',
        changeColumns: 'Change the columns',
        otherFile: 'Choose another file',
        // The result, one line per row of the file. row = its line, the header being 1
        row: 'Row {{row}}',
        // PAYOUT_MATCH_OUTCOMES, as pills
        outcomes: {
          matched: 'Found',
          different: 'Other amount',
          already_paid: 'Already paid out',
          not_ready: 'Not ready',
          unknown: 'Not found',
          twice: 'Twice in the file',
          invalid: 'Can’t be read',
        },
        // label = the pill's words, count = its rows
        outcomeCount: '{{label}}: {{formatted}}',
        // The line under a row. file and ours = the two collected amounts, with paisa
        different:
          'The file says {{file}} collected, the money receipt {{ours}}. If the courier keeps the difference, add it to the charge.',
        alreadyPaid: 'Paid out on {{payout}}.',
        notReady:
          'Not delivered yet, or its money receipt isn’t made. It can be paid out once it is.',
        unknown: 'None of {{name}}’s parcels has this number.',
        twice: 'An earlier row has the same number. Only the first one counts.',
        invalid: 'The row has no parcel number, or an amount that isn’t a number.',
        // Ticks the found and other-amount rows' parcels, with the file's charges
        apply_one: 'Tick {{formatted}} parcel',
        apply_other: 'Tick {{formatted}} parcels',
        applyHint: 'The charges come from the file. Parcels ticked before stay ticked.',
        noneToTick: 'No row names a parcel this payout can take.',
        applied_one: '{{formatted}} parcel ticked from the file',
        applied_other: '{{formatted}} parcels ticked from the file',
      },
    },
    categories: {
      title: 'Shop categories',
      description: 'How the shop groups its listings, in the order its menu shows them',
      add: 'Add category',
      addTo: 'Add a category to {{name}}',
      newTitle: 'Add a shop category',
      editTitle: 'Edit {{name}}',
      parent: 'Inside',
      topLevel: 'Top level',
      name: 'Name',
      namePlaceholder: 'Skin care',
      slug: 'Link name',
      // Decision 12: an empty link name is made from the name
      slugHint: 'In the shop’s address: /c/{{slug}}. Leave it empty to make it from the name.',
      slugChangeHint: 'Old links to this category stop working when the link name changes.',
      listingCount_one: '{{formatted}} listing',
      listingCount_other: '{{formatted}} listings',
      moveUpLabel: 'Move {{name}} up',
      moveDownLabel: 'Move {{name}} down',
      edit: 'Edit',
      delete: 'Delete',
      created: '{{name}} added',
      updated: '{{name}} saved',
      confirmDelete: 'Delete {{name}}?',
      deleteWarning: 'Only a category with no listings and no categories inside it can be deleted.',
      // 26g.6: the row's menu (Edit, Delete) and the search above the tree
      actions: 'Actions for {{name}}',
      searchLabel: 'Search the shop categories',
      searchPlaceholder: 'Name or link name',
      noMatchTitle: 'No shop category matches',
      noMatchBody: 'Check the spelling, or clear the search.',
      deleted: '{{name}} deleted',
      expand: 'Show the categories in {{name}}',
      collapse: 'Hide the categories in {{name}}',
      emptyTitle: 'No shop categories yet',
      emptyBody:
        'Add the groups shoppers look for, like Skin care, Baby care and Diabetic corner, then put listings in them.',
      loadFailed: "Couldn't load the shop categories. Refresh the page to try again.",
      // Step 29b: the boxes only some designs show (alt_names, category_icons)
      altName: 'Second name',
      altNamePlaceholder: 'ত্বকের যত্ন',
      altNameHint: 'Shown after the name, for example in Bangla.',
      icon: 'Icon',
      iconNone: 'No icon',
      iconHint: 'Beside the name in the shop’s category row.',
      tint: 'Color',
      // No tint: the shop gives one by the category's place in the menu
      tintAuto: 'By its place in the menu',
      tintHint: 'The soft color behind the icon and the product photos.',
      // Step 32: the product category a bulk "Add to shop" puts here
      fillsFrom: 'Fills from',
      fillsFromNone: 'None',
      fillsFromHint: 'Adding many products to the shop puts this product category’s products here.',
      fillsFromMoves: 'Now {{name}} fills from it. Saving moves it here.',
      from: 'From {{name}}',
      icons: {
        honey: 'Honey',
        oil: 'Oil',
        rice: 'Rice',
        spice: 'Spices',
        tea: 'Tea',
        nut: 'Nuts',
        fruit: 'Fruit',
        milk: 'Milk',
        bakery: 'Bakery',
        meat: 'Meat',
        fish: 'Fish',
        baby: 'Baby care',
        beauty: 'Beauty',
        medicine: 'Medicine',
        cleaning: 'Cleaning',
        phone: 'Phones',
        clothes: 'Clothes',
        shoes: 'Shoes',
        books: 'Books',
        toys: 'Toys',
        gifts: 'Gifts',
        leaf: 'Leaf',
        jar: 'Jar',
        bottle: 'Bottle',
        sack: 'Sack',
        all: 'All products',
      },
      tints: {
        green: 'Green',
        honey: 'Honey',
        amber: 'Amber',
        clay: 'Clay',
        olive: 'Olive',
        date: 'Date',
        spice: 'Spice',
        mint: 'Mint',
        walnut: 'Walnut',
      },
    },
    catalog: {
      title: 'Catalog',
      description: 'The products your shop shows, with their shop price and photos',
      add: 'Add to shop',
      searchLabel: 'Search the catalog',
      searchPlaceholder: 'Name or SKU',
      status: 'Show',
      statuses: { all: 'All', published: 'In the shop', draft: 'Drafts' },
      category: 'Category',
      allCategories: 'All categories',
      columns: {
        listing: 'Listing',
        category: 'Category',
        price: 'Shop price',
        stock: 'Stock',
        status: 'Status',
        updated: 'Changed',
        // Step 32: on the Drafts tab, in the status column's place
        needs: 'Before it can show',
        actions: 'Actions',
      },
      // packSize may be empty; the page then shows the SKU alone
      subline: '{{sku}} · {{packSize}}',
      noPhoto: 'No photo',
      noPrice: 'No price',
      inStock: 'In stock',
      outOfStock: 'Out of stock',
      // inStock = null: the shop has no warehouse yet, so stock is not known
      noWarehouse: 'No warehouse',
      // Listings need the shop's settings first (storefront_not_set_up)
      notSetUpTitle: 'Set up the shop first',
      notSetUpBody:
        'Save the shop’s address, contact and delivery details, then add products to it.',
      goToSettings: 'Go to shop settings',
      emptyTitle: 'Nothing in the shop yet',
      emptyBody:
        'Add products like Neem face wash or Napa 500 mg tablets, give each a photo and a price, then show them in the shop.',
      noMatchTitle: 'No listing matches',
      noMatchBody: 'Check the spelling, or clear the filters.',
      clearFilters: 'Clear the filters',
      loadFailed: "Couldn't load the catalog. Refresh the page to try again.",
      // Step 32: what a draft still needs, and showing many at once
      needs: { photo: 'Needs a photo', price: 'Needs a price', ready: 'Ready to show' },
      addPhoto: 'Add photo',
      addPhotoTo: 'Add a photo to {{name}}',
      photoAdded: '{{name}} has a photo now',
      setPrice: 'Set price',
      setPriceOf: 'Set the price of {{name}}',
      bulk: {
        label: 'Selected drafts',
        selectAll: 'Select every draft shown',
        selectRow: 'Select {{name}}',
        selected_one: '{{formatted}} selected',
        selected_other: '{{formatted}} selected',
        ready_one: '{{formatted}} ready',
        ready_other: '{{formatted}} ready',
        needPhoto_one: '{{formatted}} needs a photo',
        needPhoto_other: '{{formatted}} need a photo',
        needPrice_one: '{{formatted}} needs a price',
        needPrice_other: '{{formatted}} need a price',
        noneReady: 'None of these has a photo and a price yet.',
        tooMany: 'The first 100 are shown at a time.',
        clear: 'Clear',
        publish_one: 'Show {{formatted}} in the shop',
        publish_other: 'Show {{formatted}} in the shop',
        // The toast: one sentence per outcome, joined
        shown_one: '{{formatted}} shown in the shop.',
        shown_other: '{{formatted}} shown in the shop.',
        shownNone: 'Nothing was shown in the shop.',
        skipped: {
          needs_photo_one: '{{formatted}} still needs a photo.',
          needs_photo_other: '{{formatted}} still need a photo.',
          needs_price_one: '{{formatted}} still needs a price.',
          needs_price_other: '{{formatted}} still need a price.',
          archived_one: '{{formatted}} is archived in Products.',
          archived_other: '{{formatted}} are archived in Products.',
          changed_one: '{{formatted}} changed since you opened the list. Check it and try again.',
          changed_other:
            '{{formatted}} changed since you opened the list. Check them and try again.',
        },
      },
    },
    // The "Add to shop" dialog (decisions 14 and 16)
    add: {
      title: 'Add a product to the shop',
      description:
        'It starts as a draft. Add a photo and check the price, then show it in the shop.',
      product: 'Product',
      productPlaceholder: 'Pick a product',
      searchLabel: 'Search products',
      searching: 'Searching…',
      noMatch: 'No product to add matches. Products already in the shop are not listed.',
      // sku · the product's sale price, or sku alone when it has none
      detail: '{{sku}} · {{price}}',
      // Step 43: the unit the listing sells, when the product has packs
      sellAs: 'Sell as',
      sellAsHint: 'Only what is not in the shop yet. A pack shows while a whole one is in stock.',
      sellAsPack: '{{unit}} ({{quantity}} {{base}})',
      sellAsPrice: '{{unit}} · {{price}}',
      category: 'Shop category',
      categoryPlaceholder: 'Pick a category',
      noCategories: 'The shop has no categories yet.',
      addCategories: 'Add categories',
      submit: 'Add to shop',
      added: '{{name}} added as a draft',
    },
    // Step 32: the products list's "Add to shop" dialog, for many products at once
    bulk: {
      title_one: 'Add {{formatted}} product to the shop',
      title_other: 'Add {{formatted}} products to the shop',
      description:
        'They are added as drafts. Nothing shows in the shop until it has a photo and a price.',
      finding: 'Finding shop categories…',
      how: 'Shop category',
      matchEach: 'Match each product',
      oneCategory: 'One for all',
      categoryOf: 'Shop category of {{name}}',
      variants_one: '{{formatted}} variant',
      variants_other: '{{formatted}} variants',
      byName: 'Matched by name',
      noMatch: 'No shop category matches {{name}}',
      noProductCategory: 'This product has no category, so pick one here',
      remember: 'Remember: {{from}} → this category',
      alreadyIn_one: '{{formatted}} product is in the shop already.',
      alreadyIn_other: '{{formatted}} products are in the shop already.',
      cantAdd_one: '{{formatted}} product can’t be added: it is archived or a service.',
      cantAdd_other: '{{formatted}} products can’t be added: they are archived or services.',
      tooMany: 'Add up to 100 products at a time. The first 100 are here.',
      submit_one: 'Add {{formatted}} draft',
      submit_other: 'Add {{formatted}} drafts',
      done_one: '{{formatted}} draft added. Add a photo, then show it in the shop.',
      done_other: '{{formatted}} drafts added. Add photos, then show them in the shop.',
      doneNone: 'Nothing was added: these products are in the shop already, or archived.',
      missed_one: '{{formatted}} was left out: it changed while this was open.',
      missed_other: '{{formatted}} were left out: they changed while this was open.',
      openDrafts: 'Open drafts',
    },
    // A listing's editor (/storefront/listings/$id)
    listing: {
      back: 'Catalog',
      // Under the title: the product in Omnivo the listing sells
      fromProduct: 'Sells {{name}} · {{sku}}',
      // Step 43: a listing that sells a pack
      fromPack: 'Sells {{name}} · {{sku}}, by the {{unit}} ({{quantity}} {{base}})',
      publish: 'Show in the shop',
      unpublish: 'Take out of the shop',
      published: '{{name}} is in the shop',
      unpublished: '{{name}} is a draft again',
      // The publish button waits for the form: the server publishes what is saved
      saveFirst: 'Save your changes first, then show it in the shop.',
      // Step 32: why the publish button is off, before the click
      photoFirst: 'Add a photo first, then show it in the shop.',
      priceFirst: 'Set a price first, then show it in the shop.',
      viewInShop: 'View in the shop',
      // 26g.6: the header's menu button (View in the shop, Delete listing)
      moreActions: 'More actions',
      delete: 'Delete listing',
      confirmDelete: 'Delete {{name}}?',
      deleteBody:
        'It leaves the shop. Its photos and description are kept: add the product to the shop again and they are back. The product and its stock stay in Omnivo.',
      deleted: '{{name}} deleted',
      updated: 'Changes to {{name}} saved',
      draftNotice: 'This listing is a draft, so the shop does not show it.',
      // An archived product hides its listing in the shop (26f), whatever the listing says
      archivedNotice:
        '{{name}} is archived in Products, so the shop hides this listing. Restore the product to sell it again.',
      inStock: 'In stock in {{warehouse}}',
      outOfStock: 'Out of stock in {{warehouse}}',
      noWarehouse: 'The shop has no warehouse yet, so it shows no stock.',
      basicsTitle: 'Basics',
      name: 'Name in the shop',
      nameHint:
        'While it is the same as the product’s name, it changes with the product. A name you type here stays.',
      // Under the box when the two differ; saving it makes the listing follow the product again
      useProductName: 'Use the product’s name: {{name}}',
      slug: 'Link name',
      slugHint: 'In the address: /p/{{slug}}. Leave it empty to make it from the name.',
      slugChangeHint: 'Old links to this listing stop working when the link name changes.',
      packSize: 'Pack size',
      packSizePlaceholder: '150 ml',
      packSizeHint: 'Under the name on the shop’s card.',
      // Step 29b: only for a design that draws it (alt_names)
      altName: 'Second name',
      altNamePlaceholder: 'নিম ফেস ওয়াশ',
      altNameHint: 'Shown under the name, for example in Bangla.',
      category: 'Shop category',
      badges: 'Badges',
      badgesHint: 'On the photo’s corner in the shop.',
      photosTitle: 'Photos',
      // max = the most photos a listing has (storefrontImagesSchema)
      photosHint:
        'Up to {{max}}. The first is the one on the shop’s card. JPEG, PNG or WebP, under 8 MB, at least 200 pixels on each side.',
      addPhoto: 'Add photo',
      photoNumber: 'Photo {{number}}',
      uploading: 'Uploading…',
      // Decision 2: the job makes the shop's sizes; the screen asks again until it is done
      preparing: 'Preparing the photo…',
      alt: 'What the photo shows',
      altPlaceholder: 'Neem face wash, 150 ml tube',
      altHint: 'Read aloud to shoppers who can’t see the photo.',
      removePhoto: 'Remove photo {{number}}',
      movePhotoUp: 'Move photo {{number}} earlier',
      movePhotoDown: 'Move photo {{number}} later',
      noPhotos: 'No photo yet. The shop shows a listing only with at least one photo.',
      // 26g.6 (mockup approved): the first photo's tag and what the Add tile says under it
      firstPhoto: 'On the shop’s card',
      photosLeft_one: '{{formatted}} more can be added',
      photosLeft_other: '{{formatted}} more can be added',
      // A photo the job could not use: the error words say why; this drops it from the form
      dropPhoto: 'Remove it',
      priceTitle: 'Price and sale',
      price: 'Shop price',
      // price = the variant's sale price in Omnivo
      priceHint: 'Leave it empty to use the product’s sale price, {{price}}.',
      priceHintNone: 'The product has no sale price in Omnivo, so type one here.',
      useProductPrice: 'Use the product’s sale price: {{price}}',
      sale: 'Sale',
      saleKinds: {
        none: 'No sale',
        percent: 'Percent off',
        amount: 'Taka off',
        price: 'Sale price',
      },
      // The value box's label follows the kind
      saleValues: {
        percent: 'Percent off (1 to 99)',
        amount: 'Amount off',
        price: 'Price on sale',
      },
      percentPlaceholder: '10',
      // Decision 34: whole days in the workspace's time zone, the last day included
      saleFrom: 'From',
      saleUntil: 'Until',
      saleDatesHint:
        'Whole days in your workspace’s time zone, the last day included. Empty From means now; empty Until means no end.',
      preview: 'In the shop now',
      previewNoPrice: 'No price yet. Type a shop price.',
      // ribbon = the card's tag: "৳20 OFF" or "10% OFF"
      ribbonAmount: '{{amount}} OFF',
      ribbonPercent: '{{percent}}% OFF',
      previewUntil: 'The sale ends after {{date}}.',
      previewLater: 'The sale starts on {{date}}.',
      previewEnded: 'The sale ended on {{date}}.',
      // The profit card beside the price: the average cost against the shop price and the sale
      profit: {
        title: 'Buying price and profit',
        subtitle:
          'For one unit, without VAT, before coupons and the delivery charge. Only people who see stock values see this.',
        cost: 'Average buying price',
        stockCard: 'Stock card',
        atShopPrice: 'At the shop price {{price}}',
        atSalePrice: 'At the sale price {{price}}',
        saleOn: 'The sale is on now.',
        profit: '{{amount}} profit · {{percent}}%',
        loss: '{{amount}} loss · {{percent}}%',
        even: 'No profit and no loss',
        net: '{{amount}} without VAT',
        pills: { profit: 'Profit', loss: 'Loss', even: 'Break even' },
        notBought:
          'Not bought yet, so the profit is not known. It shows after the first goods receipt.',
        noPrice: 'Type a shop price to see the profit.',
        failed: "Couldn't load the buying price. Refresh the page to try again.",
      },
      share: {
        title: 'Share link',
        description:
          'For a Facebook post or a WhatsApp message. It shows the photo, name and price.',
        link: 'Link',
        add: 'Put it in the cart when the link opens',
        copy: 'Copy link',
        copied: 'Link copied',
        draft: 'Show this listing in the shop first. A draft’s link opens “page not found”.',
        notOpen:
          'Open the shop first, in Shop settings. Until then the link opens “page not found”.',
      },
      descriptionTitle: 'Description',
      descriptionHint:
        'Sections under the photos on the product page, like Benefits and How to use.',
      // Step 26h: the editor's own words moved to `sections`; these four are the listing's
      headingPlaceholder: 'Benefits',
      bodyPlaceholder: '- Clears pimples\n- Gentle enough for every day',
      noSections: 'No description. The product page then shows the photos and the price only.',
      previewCaption: 'As the product page shows it',
      seoTitle: 'Search engines',
      seoHint:
        'What Google and Facebook show for this page. Empty boxes use the listing’s own words.',
      seoPageTitle: 'Page title',
      seoPageDescription: 'Page description',
      // count and max in the page's language
      seoCount: '{{count}} of {{max}} characters',
      notFound: "This listing doesn't exist.",
      loadFailed: "Couldn't load the listing. Refresh the page to try again.",
    },
    // Step 26h: /storefront/appearance (decision 2), three cards
    appearance: {
      title: 'Shop appearance',
      description: 'Your shop’s logo, colors, hero banner and home page',
      // Every route needs the shop's settings first (storefront_not_set_up)
      notSetUpTitle: 'Set up the shop first',
      notSetUpBody: 'Save the shop’s address, contact and delivery details, then give it its look.',
      goToSettings: 'Go to shop settings',
      loadFailed: "Couldn't load the shop’s appearance. Refresh the page to try again.",
      // Step 29e: the Design card, the page's first card (docs/step-29-storefront-designs.en.md § 11)
      design: {
        title: 'Design',
        description: 'How the shop looks. Your products, categories and settings stay the same.',
        // The words of each design's card, one entry per id in SHOP_DESIGN_IDS
        names: { classic: 'Classic', bento: 'Bento' },
        lines: {
          classic: 'A teal header, product rows and picture banners.',
          bento: 'Big tiles, a category rail and a cart bar at the bottom.',
        },
        current: 'In use',
        // Step 42: the shop has one design, and the team picks it
        pickedByTeam: 'The Omnivo team picks your shop’s design. Ask us if you want another look.',
        preview: 'Preview',
        previewHint:
          'Preview opens the shop in a new tab for 30 minutes, before it is open. Only you see it.',
        previewOpened: 'The preview opened in a new tab',
        // The browser stopped the new tab (a pop-up blocker)
        previewBlocked:
          'The browser blocked the new tab. Allow pop-ups for Omnivo, then try again.',
        loadFailed: "Couldn't load the shop’s designs. Refresh the page to try again.",
      },
      theme: {
        title: 'Logo and colors',
        description: 'On every page of the shop',
        logo: 'Logo',
        logoHint:
          'In the header and the footer, next to your shop’s name. A square picture with a plain background works best.',
        noLogo: 'No logo. The shop shows the Omnivo mark.',
        // name = the shop's name: the logo's alt text, here and in the shop
        logoAlt: '{{name}} logo',
        brand: 'Brand color',
        brandHint: 'The header, titles, product names and labels.',
        accent: 'Accent color',
        accentHint: 'Add to cart, the search button, and words on the brand color.',
        contrastCream: 'Brand color on light backgrounds',
        contrastAccent: 'Brand and accent together',
        reset: 'Use the default colors',
        preview: 'In the shop',
        // The preview's own words are the shop's (shop.header, shop.card), copied: the ERP app
        // never loads the shop's words
        previewSearch: 'Search for Cosmetics, Food',
        previewChip: 'All Categories',
        previewAddToCart: 'Add to cart',
        saved: 'Logo and colors saved',
      },
      hero: {
        title: 'Hero banner',
        description: 'The big banner at the top of the home page',
        none: 'No hero banner. The home page starts with its products.',
        add: 'Add hero banner',
        edit: 'Edit hero banner',
        newTitle: 'Add the hero banner',
        editTitle: 'Edit the hero banner',
        headline: 'Headline',
        headlinePlaceholder: 'Get 10% cash-back on shopping ৳150',
        headlineHint: 'White, on the panel. About three short lines fit on a computer.',
        line: 'Line under the headline',
        linePlaceholder: 'Shop your favorite brands and save big this season.',
        lineHint: 'On phones only.',
        eyebrow: 'Tag',
        eyebrowPlaceholder: 'Exclusive offer',
        eyebrowHint: 'The small pill at the top, on phones only.',
        button: 'Button',
        buttonPlaceholder: 'Get 10% cashback',
        buttonHint: 'On computers. On phones the whole banner is the link.',
        desktopImage: 'Picture for computers',
        desktopImageHint:
          'On the right of the panel, 280 pixels high. About 1,400 × 560 pixels looks sharp.',
        phoneImage: 'Picture for phones',
        phoneImageHint:
          'Fills the banner behind the words, 220 pixels high. About 1,080 × 660 pixels looks sharp.',
        altPlaceholder: 'Make-up and skin care products',
        colorsTitle: 'Colors',
        // 26h.6: the hero page's other cards (approved with the mockup) and its preview card
        wordsTitle: 'Words',
        picturesTitle: 'Pictures',
        previewTitle: 'In the shop',
        // The segmented control's name: "Preview on Computer / Phone"
        previewLabel: 'Preview on',
        background: 'Background',
        backgroundHint: 'Behind the picture on computers.',
        panel: 'Panel',
        panelHint: 'Behind the white headline on computers.',
        buttonColor: 'Button',
        buttonText: 'Button’s words',
        contrastButton: 'Button’s words on the button',
        contrastPanel: 'White headline on the panel',
        previewDesktop: 'Computer',
        previewPhone: 'Phone',
        saved: 'Hero banner saved',
        delete: 'Delete hero banner',
        confirmDelete: 'Delete the hero banner?',
        deleteBody: 'The home page then starts with its products. You can add a new one later.',
        deleted: 'Hero banner deleted',
        // Step 33: the hero's two layouts
        layoutTitle: 'Banner type',
        layoutPanel: 'Words beside a picture',
        layoutPanelHint:
          'Your headline and button on a colored panel, with a product picture on the right.',
        layoutPicture: 'One full picture',
        layoutPictureHint: 'A banner you made with its words in it, across the whole width.',
        pictureHeadline: 'What the banner says',
        pictureHeadlinePlaceholder: '10% cash-back on every order this week',
        pictureHeadlineHint:
          'The words in your pictures, read out to people who can’t see them. Not drawn on the banner.',
        pictureDesktopHint:
          'Fills the whole banner, 1,280 × 280 pixels on a computer. Upload 2,560 × 560. Keep the words away from the edges.',
        picturePhoneHint:
          'Fills the banner on phones, 361 × 220 pixels. Upload 1,083 × 660, with bigger words than on the computer picture.',
        // P5: the button label a picture hero keeps for the panel layout
        buttonDefault: 'Shop now',
        // Step 29b: what a tile layout draws (the spotlight feature), on its own card
        tileTitle: 'Tile layout',
        tileDescription: 'This design draws the hero as a large square tile beside the others',
        headlineHighlight: 'Highlighted words',
        headlineHighlightPlaceholder: 'cash-back',
        headlineHighlightHint: 'Words from the headline, typed exactly as there, drawn in a color.',
        highlightColor: 'Highlight color',
        highlightColorHint: 'Used only while there are highlighted words.',
        contrastHighlight: 'Highlighted words on the panel',
        tileImage: 'Tile picture',
        tileImageHint:
          'A square picture in the tile, about 1,000 × 1,000 pixels. Without one the tile has words only.',
        tileAltPlaceholder: 'A jar of honey on a wooden table',
      },
      // The blocks under the product grid (decision 2: every banner and collection is on it)
      home: {
        title: 'Home page',
        description: 'The blocks under the product grid, from the top',
        // count and max in the page's language
        count: '{{count}} of {{max}} blocks',
        fixed: 'The hero banner and the product grid always come first.',
        addBanner: 'Add picture banner',
        addCollection: 'Add collection',
        // Why an Add button is disabled (decision 6)
        bannersFull: 'The home page has {{max}} picture banners, the most it can have.',
        collectionsFull: 'The home page has {{max}} collections, the most it can have.',
        full: 'The home page has {{max}} blocks, the most it can have. Delete one to add another.',
        banner: 'Picture banner',
        collection: 'Collection',
        // A collection's line: all of it in the shop, some of it, or none (the shop hides an
        // empty row)
        products_one: '{{formatted}} product',
        products_other: '{{formatted}} products',
        partlyPublished: '{{published}} of {{total}} in the shop',
        nonePublished: 'None in the shop now, so the row is hidden',
        moveUpLabel: 'Move {{name}} up',
        moveDownLabel: 'Move {{name}} down',
        actions: 'Actions for {{name}}',
        edit: 'Edit',
        delete: 'Delete',
        emptyTitle: 'Nothing under the product grid yet',
        emptyBody:
          'Add a picture banner for a sale, or a collection like Hot & Trending Right Now.',
      },
      // The picture banner's dialog
      banner: {
        newTitle: 'Add a picture banner',
        editTitle: 'Edit picture banner',
        description: 'A picture with its words in it, like a sale, across the home page.',
        desktopImageHint: 'Shown 1,280 × 280 pixels. Upload 2,560 × 560 for sharp screens.',
        phoneImageHint: 'Shown about 360 × 140 pixels. Upload 1,080 × 420.',
        altHint:
          'The banner’s words are in the picture, so type them here for shoppers who can’t see it.',
        altPlaceholder: 'Himalaya mega sale, up to 30% off',
        submit: 'Add banner',
        added: 'Picture banner added at the end of the home page',
        saved: 'Picture banner saved',
        confirmDelete: 'Delete this picture banner?',
        deleteBody: 'It leaves the home page, with its link and pictures.',
        deleted: 'Picture banner deleted',
        // A banner's name in the list and in labels: the words of its computer picture
        name: 'Picture banner: {{alt}}',
      },
      // Step 29b (tiles): small blocks some designs draw beside the hero
      tiles: {
        title: 'Tiles',
        description: 'Small blocks beside the hero banner: words on a color, a picture, a link',
        count: '{{count}} of {{max}} tiles',
        // count = how many the design draws (SHOP_DESIGNS[id].limits.tiles)
        shownRule_one: 'This design shows the first tile. The others wait.',
        shownRule_other: 'This design shows the first {{formatted}} tiles. The others wait.',
        emptyTitle: 'No tiles yet',
        emptyBody: 'Add one for a week’s offer, like Honey week, or a group like Organic staples.',
        shownLine: 'In the shop · Goes to {{href}}',
        hiddenLine: 'Not shown: this design draws fewer tiles',
        actions: 'Actions for {{headline}}',
        add: 'Add tile',
        full: 'The shop has {{max}} tiles, the most it can keep. Delete one to add another.',
        newTitle: 'Add a tile',
        editTitle: 'Edit {{headline}}',
        dialogDescription: 'Short words on a color, with an optional picture, beside the hero.',
        eyebrow: 'Small word above',
        eyebrowPlaceholder: 'This week',
        headline: 'Headline',
        headlinePlaceholder: 'Honey week',
        backgroundColor: 'Tile color',
        textColor: 'Words color',
        contrast: 'Words on the tile',
        image: 'Picture (optional)',
        imageHint: 'A square picture with a plain background, about 800 × 800 pixels.',
        altPlaceholder: 'Jars of mustard flower honey',
        submit: 'Add tile',
        added: 'Tile added',
        saved: 'Tile saved',
        delete: 'Delete tile',
        confirmDelete: 'Delete {{headline}}?',
        deleteBody: 'It leaves the shop, with its picture and link.',
        deleted: '{{headline}} deleted',
      },
      // Step 29b (spotlight): one listing some designs show large on the home page
      spotlight: {
        title: 'Spotlight',
        description: 'One product shown large beside the hero banner',
        product: 'Product',
        productHint: 'Empty: the first product of the first collection.',
        productPlaceholder: 'Pick a product',
        noMatch: 'No listing matches.',
        eyebrow: 'Word above it',
        eyebrowPlaceholder: 'Best seller',
        eyebrowHint: 'Empty: “Best seller”.',
        clear: 'Remove the product',
        draftNotice: '{{name}} is a draft, so the shop shows its own pick until it is in the shop.',
        saved: 'Spotlight saved',
      },
      // Step 29b (8.8): Bento's own options, the cards above its footer
      promises: {
        title: 'Promise cards',
        description: 'Up to four short promises above the shop’s footer',
        count: '{{count}} of {{max}} cards',
        none: 'No cards yet, so the shop shows its own facts: where it delivers, free delivery, how to pay and order tracking.',
        // number in the page's language
        card: 'Card {{number}}',
        remove: 'Remove card {{number}}',
        icon: 'Icon',
        icons: {
          origin: 'Where it comes from',
          delivery: 'Delivery',
          payment: 'Payment',
          returns: 'Returns',
          quality: 'Quality',
          support: 'Help',
        },
        cardTitle: 'Title',
        cardTitlePlaceholder: 'Straight from the farm',
        line: 'Line under it',
        linePlaceholder: 'Honey from our own hives in Sundarbans',
        add: 'Add card',
        saved: 'Promise cards saved',
      },
    },
    // Step 26h: a collection's page (/storefront/collections/$id, and .../new)
    collection: {
      back: 'Shop appearance',
      newTitle: 'New collection',
      description: 'A row of products you pick, on the home page',
      title: 'Title',
      titlePlaceholder: 'Hot & Trending Right Now',
      fire: 'Show a flame after the title',
      // Step 29b: only for a design that draws it (collection_subtitles)
      subtitle: 'Subtitle',
      subtitlePlaceholder: 'Most loved this week',
      subtitleHint: 'A short line beside the title.',
      products: 'Products',
      // max = STOREFRONT_COLLECTION_ITEMS_MAX
      productsHint: 'Up to {{max}}, in the order the row shows them.',
      count: '{{count}} of {{max}}',
      addLabel: 'Product to add',
      addPlaceholder: 'Pick a product',
      searchLabel: 'Search the catalog',
      noMatch: 'No listing matches. Products in the collection already are not listed.',
      full: 'The collection has {{max}} products, the most a row shows.',
      none: 'No products yet. Add the ones this row shows, like your best sellers.',
      remove: 'Remove {{name}}',
      moveUpLabel: 'Move {{name}} up',
      moveDownLabel: 'Move {{name}} down',
      // A draft waits in the collection and shows once it is in the shop
      draftHint: 'Drafts stay here and show in the row once they are in the shop.',
      hiddenNotice:
        'None of these products is in the shop now, so the home page hides this row until one is.',
      create: 'Add collection',
      created: '{{title}} added at the end of the home page',
      saved: '{{title}} saved',
      delete: 'Delete collection',
      confirmDelete: 'Delete {{title}}?',
      deleteBody: 'It leaves the home page. The products stay in the shop.',
      deleted: '{{title}} deleted',
      notFound: "This collection doesn't exist.",
      loadFailed: "Couldn't load the collection. Refresh the page to try again.",
    },
    // Step 26h: the four text pages (decision 5)
    pages: {
      title: 'Shop pages',
      description: 'The four pages linked from the shop’s footer',
      notSetUpTitle: 'Set up the shop first',
      notSetUpBody: 'Save the shop’s address, contact and delivery details, then write its pages.',
      goToSettings: 'Go to shop settings',
      // The footer's own words (shop.footer), copied
      names: {
        privacy: 'Privacy Policy',
        terms: 'Terms & Condition',
        about: 'About Us',
        contact: 'Contact Us',
      },
      // What each page is for, under its name in the list
      hints: {
        privacy: 'How you use the names, phone numbers and addresses shoppers give you.',
        terms: 'Your rules for delivery, returns, refunds and payment.',
        about: 'Who you are and what you sell.',
        contact: 'Your hotline, address and hours. The page has no form.',
      },
      // 26h.6: sections and the hidden name of the Edit / Write column
      columns: {
        page: 'Page',
        status: 'Status',
        sections: 'Sections',
        updated: 'Changed',
        actions: 'Actions',
      },
      written: 'In the footer',
      notWritten: 'Not written',
      sections_one: '{{formatted}} section',
      sections_other: '{{formatted}} sections',
      write: 'Write',
      edit: 'Edit',
      loadFailed: "Couldn't load the shop’s pages. Refresh the page to try again.",
    },
    // Step 26h: one text page's editor (/storefront/pages/$slug)
    page: {
      back: 'Shop pages',
      notWrittenNotice:
        'This page is not written yet. The footer leaves its link out, and its address shows “page not found”.',
      sectionsTitle: 'Sections',
      sectionsHint: 'Each with a heading and its text, like Delivery and Returns.',
      headingPlaceholder: 'Returns',
      bodyPlaceholder: '- Unopened items come back within 7 days\n- Keep the order number',
      noSections: 'No sections yet. Add the first one, then save to put the page in the shop.',
      previewCaption: 'As the shop shows it',
      viewPage: 'View page',
      // name = the page's name (pages.names)
      created: '{{name}} is in the shop',
      saved: '{{name}} saved',
      delete: 'Delete page',
      confirmDelete: 'Delete {{name}}?',
      deleteBody:
        'The footer drops its link, and its address shows “page not found”. You can write it again later.',
      deleted: '{{name}} deleted',
      loadFailed: "Couldn't load the page. Refresh the page to try again.",
    },
    // Step 27b: the shop's orders (/storefront/orders, decision 10). Reading needs
    // storefront.order.read, every button storefront.order.manage. Online only: offline the
    // pages show storefront.needsConnection, like the rest of the menu
    orders: {
      title: 'Shop orders',
      description: 'Orders from your online shop, from the checkout to the shopper’s door',
      // Step 37 (M2): the member's own choice, under the search row
      emails: {
        label: 'Email me when a new order comes in',
        hint: 'Only for you, in this workspace. Your team chooses for themselves.',
        on: 'New orders will be emailed to you',
        off: 'You will get no more emails for new orders',
        notSaved: 'Your choice was not saved. Try again.',
      },
      searchLabel: 'Search the orders',
      searchPlaceholder: 'Order number, name or phone',
      view: 'Show',
      // The tabs (STOREFRONT_ORDER_VIEWS). "New" is a confirmed order nobody has packed yet
      // (decision 13). Step 28b (mine 18): Returned, the orders received back
      views: {
        confirmed: 'New',
        packed: 'Packed',
        shipped: 'Shipped',
        delivered: 'Delivered',
        cancelled: 'Cancelled',
        returned: 'Returned',
        all: 'All',
      },
      // The status pill (STOREFRONT_ORDER_STATUSES), the tab's own word
      statuses: {
        confirmed: 'New',
        packed: 'Packed',
        shipped: 'Shipped',
        delivered: 'Delivered',
        cancelled: 'Cancelled',
        returned: 'Returned',
      },
      // A second, crit pill: the sales order could not be made (decision 16)
      needsAttention: 'Needs attention',
      // Step 28b (mine 18): a second, warn pill on a shipped order whose newest parcel did not
      // all reach the shopper (parcelStatus). The staff act once the goods are back
      parcelPills: { partly_delivered: 'Partly delivered', returning: 'Coming back' },
      // Step 34a: a new Cash on Delivery order nobody has called about yet
      callToConfirm: 'Call to confirm',
      columns: {
        order: 'Order',
        confirmed: 'Confirmed',
        customer: 'Shopper',
        zone: 'Delivery',
        payment: 'Payment',
        total: 'Total',
        status: 'Status',
      },
      // Under the number: count = itemCount, the pieces in the order
      items_one: '{{formatted}} item',
      items_other: '{{formatted}} items',
      emptyTitle: 'No shop orders yet',
      emptyBody:
        'An order shows here as soon as it is placed. Its stock is held for it until it is packed.',
      // A tab with nothing in it (no search): the title, then the tab's own line
      viewEmptyTitle: 'Nothing here',
      viewEmpty: {
        confirmed: 'No order waits to be packed. New orders show here as they come in.',
        packed: 'No packed order waits to leave the shop.',
        shipped: 'No order is on its way.',
        delivered: 'No order is delivered yet.',
        cancelled: 'No order was cancelled.',
        // Step 28b
        returned: 'No order came back.',
      },
      noMatchTitle: 'No order matches',
      noMatchBody: 'Check the number or the phone. The search looks in this tab only.',
      searchAll: 'Search every order',
      // Step 28a: the packed orders with no parcel, for a courier's bulk upload (decision 19). The
      // file's column names are the courier's, so they stay in code; its Note is `items_*`
      exportCourier: 'Export for courier',
      exporting: 'Exporting…',
      exported_one: '{{formatted}} packed order in the file',
      exported_other: '{{formatted}} packed orders in the file',
      exportedMore:
        'More orders wait than one file holds. Book these with the courier, then export again.',
      exportEmpty: 'No packed order waits for a courier.',
      // Step 29d.7: the CSV's Note with the delivery time. items = "3 items",
      // slot = "8 Dec 2026, 18:00–20:00"
      exportNoteSlot: '{{items}} · Deliver on {{slot}}',
      loadFailed: "Couldn't load the shop orders. Refresh the page to try again.",
    },
    // Step 27b: one order's page (/storefront/orders/$orderId): the next step's button, the
    // lines, the shopper, the documents and the timeline (decision 10)
    order: {
      back: 'Shop orders',
      // Under the title (the order's number)
      placedOn: 'Placed {{date}}',
      notFound:
        'This order doesn’t exist, or the shopper has not typed the phone code yet. The shop deletes an order that never gets its code.',
      loadFailed: "Couldn't load the order. Refresh the page to try again.",
      cantManage:
        'You can view shop orders. Ask a workspace owner for the storefront.order.manage permission to move them on.',
      // The next step's button, one per status (decisions 5–8, 28). Cancel is secondary
      // Step 34a: the first step of an order that waits for the call
      confirmByPhone: 'Confirmed by phone',
      makeSalesOrder: 'Make the sales order',
      pack: 'Mark packed',
      ship: 'Mark shipped',
      deliver: 'Mark delivered',
      cancel: 'Cancel order',
      // Step 28a: on a packed order with no parcel on its way (or one that was cancelled)
      book: 'Book courier',
      // Step 28b (decisions 6 and 7): on a shipped order, once the goods are back on the shelf
      recordCameBack: 'Record what came back',
      receiveReturn: 'Receive the return',
      // The toasts. number = the order's (W-000123), the others the documents' own
      phoneConfirmed: '{{number}} confirmed by phone',
      salesOrderMade: 'Sales order {{salesOrder}} made for {{number}}',
      packed: '{{number}} packed. Challan {{delivery}} posted.',
      shipped: '{{number}} shipped',
      delivered: '{{number}} delivered. Invoice {{invoice}} posted.',
      cancelled: '{{number}} cancelled. The shopper gets an SMS.',
      // Step 28a. courier = the account's name, code = the tracking code
      packedBooking:
        '{{number}} packed. Challan {{delivery}} posted. Booking the parcel with {{courier}}.',
      bookingStarted: 'Booking {{number}}’s parcel with {{courier}}',
      booked: '{{number}} booked with {{courier}}, code {{code}}',
      bookingAgain: 'Booking {{number}}’s parcel again',
      // Step 28b. receipt = the COD money receipt's number, salesReturn = the return's
      deliveredWithReceipt:
        '{{number}} delivered. Invoice {{invoice}} and money receipt {{receipt}} posted.',
      partlyDelivered:
        '{{number}} partly delivered. Sales return {{salesReturn}} and invoice {{invoice}} posted.',
      partlyDeliveredWithReceipt:
        '{{number}} partly delivered. Sales return {{salesReturn}}, invoice {{invoice}} and money receipt {{receipt}} posted.',
      returnReceived:
        '{{number}} returned. Sales return {{salesReturn}} posted. The shopper gets an SMS.',
      // The neutral document notice under the header: what the next step does
      next: {
        confirmed:
          'Pack the goods, then mark it packed. That posts the challan, takes the stock out and ends the hold.',
        packed: 'Mark it shipped when the parcel leaves the shop.',
        shipped: 'Mark it delivered when the shopper has it. That posts the invoice.',
        // Decision 7: the cash on delivery comes in as an ordinary money receipt
        delivered:
          'The invoice waits for its money. Record the cash when the rider brings it back.',
      },
      recordPayment: 'Record payment',
      // Step 27d (decision 6): a delivered order paid online. The invoice took its receipt
      deliveredPaid: 'The invoice is paid: it took the online payment’s money receipt.',
      // Step 28b (decision 4): what came in at the door. They replace next.delivered. receipt =
      // the COD receipt's number, courier = the account's name
      nextDeliveredCod:
        'The rider’s cash came in on money receipt {{receipt}}, into {{courier}}’s COD account. Its payout to your bank is recorded later.',
      nextDeliveredNothing:
        'The rider collected nothing, so no money receipt was made. Record the money when it comes.',
      // Step 27d (decision 7): money the shop has to give back. Each notice ends with "Record
      // refund", a new refund for the order's customer. amount = one payment try's amount
      paidCancelled:
        'The shopper paid {{amount}} online for this order. Pay it back from your SSLCommerz panel, then record the refund.',
      // Two paid tries: the shopper paid in two tabs. Both tries are for the same total
      paidTwice:
        'The shopper paid online twice, {{amount}} each time. Pay one back from your SSLCommerz panel, then record the refund.',
      // A cash on delivery order with a paid try: the shopper paid, then chose to pay on delivery
      paidOnCod:
        'The shopper paid {{amount}} online too, then chose cash on delivery. Tell the rider to take no cash. If the rider took it as well, pay one back.',
      // Step 28b: a partly delivered order paid online. Its invoice took only what the shopper
      // kept, so the rest of the payment is left over, to pay back
      paidPartly:
        'The shopper paid {{amount}} online, and part of the parcel came back. The invoice took only what they kept. Pay the rest back from your SSLCommerz panel, then record the refund.',
      recordRefund: 'Record refund',
      // Step 28a: the next step's line once the order has a parcel (decision 5). courier = the
      // account's name. They replace next.packed and next.shipped
      nextNoParcel: 'Book a courier, or mark it shipped when the parcel leaves the shop.',
      nextBooking: 'Omnivo is booking the parcel with {{courier}}.',
      nextBooked:
        'The order moves to Shipped by itself when {{courier}}’s rider picks the parcel up.',
      nextShipped:
        'The order moves to Delivered by itself when {{courier}} delivers it. That posts the invoice.',
      // A parcel booked by hand: the staff move the order, as before
      nextManual: 'Mark it shipped when {{courier}} picks the parcel up.',
      // Step 28b (decisions 6 and 7): a shipped order whose parcel did not all reach the
      // shopper (the newest parcel's status). They replace nextShipped
      nextPartly:
        '{{courier}} delivered part of the parcel. Once the goods that came back are on the shelf, record what came back. That posts a sales return of them and the invoice of the rest.',
      nextReturning:
        '{{courier}} is bringing the parcel back. Once it is on the shelf, receive the return. That brings the goods back into stock and texts the shopper.',
      // The crit notice of a booking that failed (decision 4). reason = the error's own words
      parcelFailed: '{{courier}} did not book the parcel. {{reason}}',
      bookAgain: 'Book again',
      // Decision 1: the crit notice. reason = the error's own words (errors.*), a whole sentence
      documentError: 'The sales order could not be made. {{reason}}',
      // Decision 29: an order confirmed before 27b has no sales order and no error
      noSalesOrder: 'This order has no sales order yet. Make it before the goods are packed.',
      // Step 34a: the line while an order waits for the call, with the call link at its end. The
      // second once it waited a day
      callFirst:
        'Call {{name}} before you pack. If they want the goods, choose Confirmed by phone; if not, cancel the order. The stock is held meanwhile.',
      callLate:
        'This order has waited more than a day for a call, and its stock is held. Call {{name}}, then confirm or cancel it.',
      // A tel: link
      callShopper: 'Call {{phone}}',
      // Under the phone: what became of this phone's other orders in this shop
      phoneHistory: {
        first: 'First order from this phone',
        // parts = "3 delivered, 2 returned"
        line: 'Other orders from this phone: {{parts}}',
        open: '{{formatted}} on the way',
        delivered: '{{formatted}} delivered',
        cancelled: '{{formatted}} cancelled',
        returned: '{{formatted}} returned',
      },
      // Step 39: what Steadfast's panel says about this phone, under the line above
      courierHistory: {
        check: 'Check with Steadfast',
        checking: 'Checking…',
        again: 'Check again',
        // total, delivered and cancelled are formatted numbers
        line: 'Steadfast: {{total}} parcels · {{delivered}} delivered · {{cancelled}} cancelled',
        noParcels: 'No Steadfast parcels yet',
        good: '{{percent}} delivered',
        risky: 'Often cancelled',
        checkedAt: 'Checked {{date}}',
        unavailable: 'Add a Steadfast panel sign-in in Shop couriers to check this phone.',
        unavailableLink: 'Shop couriers',
        unavailableNoLink: 'A Steadfast panel sign-in in Shop couriers lets you check this phone.',
        failedToLoad: 'The Steadfast check did not load.',
      },
      // The lines card
      linesTitle: 'Items',
      // packSize may be empty; the page then shows the SKU alone
      lineSubline: '{{sku}} · {{packSize}}',
      // quantity = "2 pcs" (the variant's base unit), price = the shop's unit price
      lineQuantity: '{{quantity}} × {{price}}',
      // Step 43: a pack line's quantity, "2 box (84 pcs)"
      packQuantity: '{{quantity}} {{unit}} ({{pieces}} {{base}})',
      noPhoto: 'No photo',
      subtotal: 'Subtotal',
      // code = the coupon (27c); "Discount" alone when there is none
      discountCode: 'Discount ({{code}})',
      discount: 'Discount',
      deliveryCharge: 'Delivery charge',
      free: 'Free',
      total: 'Total',
      // The shopper card: what they typed at checkout, and the customer the phone found or made
      shopperTitle: 'Deliver to',
      phone: 'Mobile number',
      address: 'Address',
      zone: 'Delivery zone',
      payment: 'Payment',
      customer: 'Customer in Omnivo',
      // Decision 2: until the sales order is made, no customer is picked
      customerNotYet: 'Found by the phone with the sales order',
      from: 'Came from',
      fromChat: 'A Telegram chat',
      // Step 29d.5: the delivery slot, and decision E6's warning
      slot: 'Delivery time',
      slotLate: 'The payment came after this time closed. Call the shopper to agree on a time.',
      // The documents card (decision 9: a number links only for someone who may read that kind)
      documentsTitle: 'Documents',
      documentsHint: 'What the order made in the books and the stock',
      documents: {
        salesOrder: 'Sales order',
        delivery: 'Challan',
        invoice: 'Invoice',
        salesReturn: 'Sales return',
      },
      // A document not made yet: when it will be. A sales return is only for a packed order
      // that is cancelled, so it has no "not yet" line
      documentsWhen: {
        salesOrder: 'When the order is confirmed',
        delivery: 'When it is packed',
        invoice: 'When it is delivered',
      },
      // The timeline card, oldest first (history)
      timelineTitle: 'Timeline',
      history: {
        pending: 'Placed in the shop',
        confirmed: 'Confirmed with the phone code',
        // Step 27d: an online order is confirmed by its payment, not by a code
        confirmedOnline: 'Confirmed when the payment arrived',
        // Step 34a: the shop has its staff call, or checks nothing
        confirmedWaits: 'Came in, to be confirmed by phone',
        confirmedUnchecked: 'Came in with no check',
        called: 'Confirmed by phone',
        packed: 'Packed',
        shipped: 'Shipped',
        delivered: 'Delivered',
        cancelled: 'Cancelled',
        returned: 'Returned',
      },
      // Under the cancelled step: what the member typed (decision 19, staff only)
      cancelReason: 'Why: {{reason}}',
      // Step 27d: the Payments card, one row per try, oldest first (storefrontOrderPaymentSchema).
      // Only for an order with a try: a cash on delivery order that never tried has no card
      payments: {
        title: 'Payments',
        description:
          'Each visit to the SSLCommerz page. Its own panel finds one by the transaction ID.',
        // number = the try's place, from 1
        try: 'Try {{number}}',
        // The pill (SHOP_PAYMENT_STATUSES)
        statuses: {
          started: 'Started',
          not_opened: 'Page did not open',
          paid: 'Paid',
          failed: 'Failed',
          cancelled: 'Cancelled',
        },
        tranId: 'Transaction ID',
        // Step 29d.5: the Pay online button the shopper tapped (storefront.channels)
        channel: 'Chosen at checkout',
        started: 'Started {{date}}',
        settled: 'Answered {{date}}',
        amount: 'Amount',
        // As SSLCommerz writes them: "BKASH-BKash", and the wallet's or the bank's own number
        cardType: 'Paid with',
        bankTranId: 'Bank’s transaction ID',
        // fee = amount − storeAmount, worked out by the page
        fee: 'Gateway fee',
        storeAmount: 'SSLCommerz pays out',
        receipt: 'Money receipt',
        // reason = the error's own words (errors.*), a whole sentence
        receiptError: 'The money receipt could not be made. {{reason}}',
        makeReceipt: 'Make the receipt',
        receiptMade: 'Money receipt {{receipt}} made',
      },
      // Decision 35: Delivered posts an invoice, so it asks first. Shipped does not
      deliverTitle: 'Mark {{number}} delivered?',
      deliverBody:
        'This posts an invoice for {{total}}, dated today. It stays unpaid until you record the money.',
      // Step 28b (decisions 4 and 5): the parcel's courier account has a COD account. courier =
      // the account's name
      deliverBodyCod:
        'This posts an invoice for {{total}}, dated today, and a money receipt into {{courier}}’s COD account for what the rider collected.',
      // An order paid online: the invoice takes that payment's receipt (27d), so it is not unpaid
      deliverBodyPaid:
        'This posts an invoice for {{total}}, dated today. It takes the online payment’s money receipt, so it is paid.',
      // The amount box: only with a COD account and something to collect. amount = the
      // parcel's codAmount, what the courier was told to collect
      collected: 'What the rider collected',
      collectedHint:
        'The rider was to collect {{amount}}. Type less if the shopper paid less: the rest stays owed on the invoice. With nothing collected, no receipt is made.',
      // Step 28a: one card per parcel, newest first (storefrontShipmentSchema)
      parcels: {
        title: 'Parcel',
        // An order booked again: number = the parcel's place, from 1
        titleNumber: 'Parcel {{number}}',
        // account = the courier account's name
        description: 'Sent with {{account}}',
        // The pill (SHIPMENT_STATUSES). The courier's steps on the card use the same words
        statuses: {
          booking: 'Booking',
          booking_failed: 'Booking failed',
          booked: 'Booked',
          picked_up: 'Picked up',
          in_transit: 'In transit',
          out_for_delivery: 'Out for delivery',
          delivered: 'Delivered',
          partly_delivered: 'Partly delivered',
          on_hold: 'On hold',
          returning: 'Going back',
          returned: 'Returned',
          cancelled: 'Cancelled',
        },
        courier: 'Courier',
        trackingCode: 'Tracking code',
        consignmentId: 'Courier’s ID',
        cod: 'Rider collects',
        codNothing: 'Nothing: paid online',
        bookedAt: 'Booked',
        lastSynced: 'Last news',
        neverSynced: 'None yet',
        // Step 28b (decision 5): from the courier's notice, or what the member typed
        collected: 'Rider collected',
        charge: 'Courier’s charge',
        receipt: 'Money receipt',
        // Step 28c (decision 14): the posted payout that paid the parcel's money out, as a link
        payout: 'Paid out on',
        // Mine 14: the COD receipt's error sits on its parcel. reason = the error's own words
        receiptError: 'The COD receipt could not be made. {{reason}}',
        makeReceipt: 'Make the receipt',
        receiptMade: 'Money receipt {{receipt}} made',
        // While booking. count = the calls made so far (attempts)
        bookingNow: 'Booking with {{courier}}…',
        bookingRetry_one: 'Tried {{formatted}} time. Omnivo tries again by itself.',
        bookingRetry_other: 'Tried {{formatted}} times. Omnivo tries again by itself.',
        // A refused parcel: the courier's own words (errorDetail), as they came
        courierSaid: 'The courier said: “{{detail}}”',
        eventsTitle: 'The courier’s news',
        noEvents: 'No news from the courier yet.',
        manual: 'Booked by hand. Move the order with its buttons.',
        printLabel: 'Print label',
      },
      // The Book courier dialog (bookShipment)
      booking: {
        title: 'Book a courier for {{number}}',
        // amount = the order's codAmount
        description:
          'The courier gets the shopper’s name, mobile number and address, and what the rider collects: {{amount}}.',
        descriptionPaid:
          'The courier gets the shopper’s name, mobile number and address. The order is paid, so the rider collects nothing.',
        account: 'Courier account',
        accountPlaceholder: 'Pick an account',
        // name = the account's, courier = the courier's name
        accountOption: '{{name}} · {{courier}}',
        apiHint:
          'Omnivo books the parcel with {{courier}} now, and the courier’s news move the order.',
        trackingCode: 'Tracking code',
        trackingCodePlaceholder: 'SFR2611120042',
        trackingCodeHint:
          'Book the parcel on the courier’s website or app first, then type the code it gave.',
        noAccounts: 'No active courier account yet. Add one in Shop couriers.',
        submit: 'Book courier',
      },
      // The parcel's label, a print sheet (one per parcel)
      label: {
        title: 'Parcel label {{number}}',
        from: 'From',
        to: 'To',
        order: 'Order',
        // amount = the parcel's codAmount, always with paisa
        collect: 'Collect {{amount}}',
        paid: 'Paid. Collect nothing.',
        courierLine: '{{courier}} · {{code}}',
        // Step 29d.7: slot = "8 Dec 2026, 18:00–20:00"
        slot: 'Deliver on {{slot}}',
      },
      // The Packed dialog (decisions 5, 14, 15, 32)
      packing: {
        title: 'Pack {{number}}',
        description:
          'The challan takes these goods out of {{warehouse}}. Check the batches, or type or scan the serial numbers.',
        // The line's header: quantity = "3 pcs"
        needs: 'Needs {{quantity}}',
        // Step 29d.5: slot = "8 Dec 2026, 18:00–20:00"
        slot: 'Deliver on {{slot}}',
        // An untracked product: one pick, nothing to choose
        untracked: 'No batch or serial number to pick.',
        batch: 'Batch',
        batchPlaceholder: 'Pick a batch',
        // available = on hand in the warehouse, with its unit ("12 pcs")
        batchOption: '{{lot}} · expires {{date}} · {{available}} here',
        batchOptionNoExpiry: '{{lot}} · {{available}} here',
        quantity: 'Quantity',
        addBatch: 'Add another batch',
        // number = the pick's place in the line, from 1
        removeBatch: 'Remove batch {{number}}',
        noBatches: 'No batch of this product has stock in {{warehouse}}.',
        // picked and quantity with the unit: "2 of 3 pcs"
        picked: '{{picked}} of {{quantity}} picked',
        serials: 'Serial numbers',
        // needed = the line's quantity
        serialsHint: 'One per line, or scan them. This line needs {{needed}}.',
        serialsCount: '{{entered}} of {{needed}} typed',
        // Step 28a (decision 13): API accounts only, starting with the default
        courier: 'Send with',
        courierNone: 'Don’t book now',
        courierHint: 'Omnivo books the parcel with {{courier}} once the challan is posted.',
        courierNoneHint: 'Book it later with Book courier, or by hand on the courier’s website.',
        submit: 'Mark packed',
        loadFailed: "Couldn't load what to pack. Close this and try again.",
      },
      // Step 28b (decision 6, mine 16): the "Record what came back" dialog (partlyDeliverOrder).
      // Its rows are the challan's lines (getReturnPlan), in the challan's order
      cameBack: {
        title: 'Record what came back of {{number}}',
        description:
          'Tick the goods that came back. A sales return brings them back into {{warehouse}}, and the invoice bills only what the shopper kept.',
        // The line's checkbox. name = the product's name
        take: 'Came back: {{name}}',
        // quantity = what the challan line took, with its unit ("3 pcs")
        sent: '{{quantity}} sent',
        batch: 'Batch {{lot}}',
        batchExpires: 'Batch {{lot}} · expires {{date}}',
        quantity: 'How many came back',
        // A serial product: one tick per serial number that left on the line
        serials: 'Serial numbers that came back',
        // Step 28b.6 (mine 49): a ticked serial line with no serial number ticked
        serialsNone: 'Tick the serial numbers that came back.',
        collected: 'What the rider collected',
        // amount = the parcel's codAmount, for the whole parcel
        collectedHint:
          'For what the shopper kept. The rider was to collect {{amount}} for the whole parcel. With nothing collected, no receipt is made.',
        // The courier's notice named it (collectedAmount), and the box starts with it
        collectedFromCourier: '{{courier}} says the rider collected {{amount}}.',
        reason: 'Why it came back',
        reasonPlaceholder: 'The shopper did not want the second face wash',
        reasonHint: 'Only your team sees this. It goes on the sales return.',
        submit: 'Record what came back',
        loadFailed: "Couldn't load what the parcel took. Close this and try again.",
      },
      // Step 28b (decision 7): the "Receive the return" dialog (returnOrder). delivery = the
      // challan's number
      receiving: {
        title: 'Receive {{number}} back?',
        body: 'A sales return brings everything on challan {{delivery}} back into stock, and the sales order is cancelled. The order moves to Returned, and the shopper gets an SMS.',
        // Decision 7: stock comes back only once the parcel is here
        check: 'Do this once the parcel is on your shelf, not on the courier’s word alone.',
        reason: 'Why it came back',
        reasonPlaceholder: 'The shopper did not answer the phone',
        reasonHint: 'Only your team sees this. It goes on the sales return.',
        keep: 'Not yet',
        submit: 'Receive the return',
      },
      // The Cancel dialog (decisions 8 and 19)
      cancelling: {
        title: 'Cancel {{number}}?',
        bodyConfirmed:
          'The stock held for it is free again, and its sales order is cancelled. The shopper gets an SMS that the order was cancelled.',
        bodyPacked:
          'A sales return brings the packed goods back into stock, and the sales order is cancelled. The shopper gets an SMS that the order was cancelled.',
        // Step 28a (decision 21): the order has a booked parcel. courier = the account's name
        parcelBooked:
          'Its parcel booked with {{courier}} is cancelled here too. Cancel it on the courier’s panel as well, so no rider comes for it.',
        reason: 'Why',
        reasonPlaceholder: 'The shopper did not answer the phone',
        reasonHint: 'Only your team sees this. The SMS does not say why.',
        keep: 'Keep the order',
        submit: 'Cancel order',
      },
    },
    // Step 27c: the shop's coupons (/storefront/coupons, decision 5), storefront.manage. Online
    // only, like the rest of the menu. The shop need not be set up: a coupon can wait for it
    coupons: {
      title: 'Coupons',
      description: 'Codes shoppers type in the promo box to take money off their order',
      add: 'Add coupon',
      searchLabel: 'Search coupons',
      searchPlaceholder: 'Code',
      view: 'Show',
      // The tabs (STOREFRONT_COUPON_VIEWS, decision 18)
      views: { current: 'Current', archived: 'Archived' },
      // The pill (STOREFRONT_COUPON_STATUSES), worked out by the API from the days and the uses
      statuses: {
        active: 'Active',
        scheduled: 'Scheduled',
        ended: 'Ended',
        archived: 'Archived',
      },
      columns: {
        code: 'Code',
        discount: 'Takes off',
        minimum: 'Minimum order',
        days: 'Days',
        used: 'Used',
        status: 'Status',
        // The row menu's column: a header for screen readers only (27c.6)
        actions: 'Actions',
      },
      // The discount column (decision 30). percent in the page's digits, upTo and amount with ৳
      percentOff: '{{percent}}% off',
      percentOffUpTo: '{{percent}}% off, up to {{upTo}}',
      amountOff: '{{amount}} off',
      // Under the code, only when it is on
      onePerPhone: 'Once per mobile number',
      // The minimum column: "From ৳500", or none
      minimumFrom: 'From {{amount}}',
      anyAmount: 'Any amount',
      // The days column, both days included (dates already formatted)
      daysBetween: '{{from}} – {{to}}',
      daysFrom: 'From {{from}}',
      daysUntil: 'Until {{to}}',
      anyDay: 'Any day',
      // The uses column: count = used for the plural, formatted/limit in the page's digits
      usedOf: '{{formatted}} of {{limit}} used',
      used_one: '{{formatted}} used',
      used_other: '{{formatted}} used',
      // The row's menu (an icon button needs a name)
      actions: 'Actions for {{code}}',
      edit: 'Edit',
      archive: 'Archive',
      restore: 'Restore',
      // Decision 31: archive asks first, restore does not
      confirmArchive: 'Archive {{code}}?',
      archiveBody:
        'The shop stops taking it at once: a shopper who types it is told the code does not exist. Orders that have it keep their discount.',
      archivedToast: '{{code}} archived',
      restoredToast: '{{code}} restored',
      emptyTitle: 'No coupons yet',
      emptyBody:
        'Make a code for a sale, like WELCOME10 for 10% off a first order, or FLAT50 for ৳50 off orders of ৳500 or more.',
      emptyArchivedTitle: 'No archived coupons',
      emptyArchivedBody:
        'Archive a coupon to stop the shop taking it. Orders that used it keep their discount.',
      noMatchTitle: 'No coupon matches',
      noMatchBody: 'Check the code. The search looks in this tab only.',
      loadFailed: "Couldn't load the coupons. Refresh the page to try again.",
    },
    // Step 27c: the coupon's dialog form (StorefrontCouponFormValues)
    coupon: {
      newTitle: 'Add a coupon',
      editTitle: 'Edit {{code}}',
      description: 'A coupon takes money off the items of the whole cart, never off delivery.',
      code: 'Code',
      codePlaceholder: 'WELCOME10',
      codeHint: 'Up to 20 letters, digits or hyphens. Shoppers may type it in small letters too.',
      // codeLocked: the box is shown read-only (storefront_coupon_code_locked)
      codeLockedHint: 'An order has used this code, so it can’t change.',
      kind: 'Discount',
      kinds: { percent: 'Percent off', amount: 'Taka off' },
      // The value box's label follows the kind (decision 17)
      values: { percent: 'Percent off (1 to 99)', amount: 'Amount off' },
      percentPlaceholder: '10',
      upTo: 'Up to',
      upToHint: 'The most it takes off one order. Empty means no limit.',
      minimum: 'Minimum order',
      minimumHint: 'What the items must cost before delivery. Empty means any amount.',
      startsOn: 'First day',
      lastDay: 'Last day',
      daysHint:
        'Whole days in your workspace’s time zone, both days included. Before the first day the shop says the code does not exist.',
      usageLimit: 'Number of orders',
      usageLimitHint:
        'How many orders may use it in all. An order waiting for its phone code holds a use; a cancelled one gives it back.',
      onePerPhone: 'Once per mobile number',
      onePerPhoneHint: 'A second order from the same number is refused with this code.',
      submitNew: 'Add coupon',
      submitEdit: 'Save changes',
      created: '{{code}} added',
      updated: 'Changes to {{code}} saved',
    },
  },
  approvals: {
    title: 'Approvals',
    description: 'Documents waiting for your decision, oldest first',
    // An ApprovalDocument kind → its name; the bell and the list put it before the number
    kinds: {
      requisition: 'Requisition',
      purchase_order: 'Purchase order',
      bill: 'Supplier bill',
      supplier_payment: 'Supplier payment',
    },
    columns: {
      document: 'Document',
      date: 'Date',
      subject: 'For',
      submittedBy: 'Submitted by',
      amount: 'Amount',
      step: 'Step',
    },
    stepOf: '{{position}} of {{count}}',
    emptyTitle: 'Nothing waits for you',
    emptyBody:
      'When someone submits a requisition, an order, a bill or a payment that needs your role, it shows up here and the bell tells you.',
    loadFailed: "Couldn't load the documents waiting for you. Refresh the page to try again.",
    cardTitle: 'Approval',
    cardSubtitle: 'Every level it reaches approves it, one after another',
    rounds: {
      pending: 'Waiting',
      approved: 'Approved',
      rejected: 'Rejected',
      reopened: 'Reopened',
    },
    round: 'Round {{number}}',
    earlierRounds: 'Earlier rounds',
    submitted: 'Submitted by {{name}} on {{date}} for {{amount}}',
    levelLine: '{{role}} · from {{amount}}',
    deletedRole: '{{name}} (a deleted role)',
    steps: {
      approved: 'Approved',
      rejected: 'Rejected',
      waiting: 'Waiting',
      notYet: 'Not yet',
      // A step after a rejection or a reopen: the round ended before it
      notDecided: 'Not decided',
    },
    decided: '{{name}}, {{date}}',
    noLevels: 'No level applied, so it was approved when it was submitted.',
    ownerSubmitted: 'An Owner submitted it, so it was approved at once.',
    // A bill and a payment: the last approval posts them (decision 7)
    noLevelsPosted: 'No level applied, so it was posted when it was submitted.',
    // Step 24c (decision C14): the plan has no approvals, so a draft lists no levels
    planOff: 'Your plan has no approvals, so submitting approves it at once.',
    planOffPosted: 'Your plan has no approvals, so submitting posts it at once.',
    ownerSubmittedPosted: 'An Owner submitted it, so it was posted at once.',
    notSubmitted:
      'Not submitted yet. Every level its amount reaches approves it, one after another.',
    waitingForYou: 'Step {{position}} waits for you.',
    waitingFor: 'Waiting for {{role}}',
    ownDocument: 'You submitted it, so someone else approves it.',
    approve: 'Approve',
    reject: 'Reject',
    approveTitle: 'Approve {{number}}',
    approveBody: 'You approve step {{position}} of {{count}}, as {{role}}.',
    approveLast: 'This is the last step: {{number}} is approved when you do.',
    approveLastPosts: 'This is the last step: {{number}} is posted in the books when you do.',
    approveNext: 'The next level is told when you do.',
    comment: 'Comment',
    approveCommentPlaceholder: 'Fine for the November production plan',
    rejectTitle: 'Reject {{number}}',
    rejectBody:
      'It goes back to draft. {{name}} sees your comment, can change it and submit it again.',
    rejectComment: 'What should change',
    rejectCommentPlaceholder: 'Order 1,500 cones, not 2,000: the October plan changed.',
    confirmApprove: 'Approve',
    confirmReject: 'Send back to draft',
    approvedToast: 'Your approval of {{number}} is saved',
    rejectedToast: '{{number}} sent back to draft',
  },
  // Settings → Approval levels (GET /approval-rules, PUT /approval-rules/:document)
  approvalRules: {
    title: 'Approval levels',
    description:
      'Who approves which documents, by amount. A document passes every level it reaches, one after another.',
    // One card per ApprovalDocument kind
    documents: {
      requisition: {
        title: 'Purchase requisitions',
        subtitle: 'By the estimated amount of the requisition',
      },
      purchase_order: {
        title: 'Purchase orders',
        subtitle: 'By the order’s total, VAT included',
      },
      bill: {
        title: 'Supplier bills',
        subtitle: 'By the bill’s total, VAT included. The last approval posts the bill.',
      },
      supplier_payment: {
        title: 'Supplier payments',
        subtitle: 'By the amount paid. The last approval posts the payment.',
      },
    },
    level: 'Level {{number}}',
    from: 'From amount',
    fromHint: 'From this amount up. 0 = every document.',
    role: 'Role',
    rolePlaceholder: 'Pick a role',
    add: 'Add a level',
    remove: 'Remove level {{number}}',
    none: 'No levels: these documents are approved as soon as they are submitted.',
    tooMany: 'Up to {{max}} levels.',
    rules:
      'Each level starts at the amount of the level above it, or higher, and each role is used once. An Owner may approve any level, and an Owner’s own documents are approved when submitted.',
    applies: 'Documents already waiting keep the levels they were submitted with.',
    save: 'Save levels',
    saved: '{{document}}: levels saved',
    readOnly:
      'You can see the levels. To change them, ask for the core.settings.manage permission.',
    loadFailed: "Couldn't load the approval levels. Refresh the page to try again.",
  },
  documentOutput: {
    // OutputDocument → name: the bell and the public page get the kind, not its words
    kinds: {
      quotation: 'Quotation',
      invoice: 'Invoice',
      receipt: 'Money receipt',
      credit_note: 'Credit note',
      purchase_order: 'Purchase order',
    },
    send: 'Send',
    downloadPdf: 'Download PDF',
    // The other language; {{language}} is its own name (English, বাংলা)
    downloadPdfIn: 'Download PDF in {{language}}',
    email: 'Email',
    share: 'Share on WhatsApp',
    preparing: 'Making the PDF…',
    pdfFailed: "Couldn't make the PDF. Try again.",
    pdfSlow: 'The PDF is taking longer than usual. Try again in a minute.',
    copyFailed: "Couldn't copy. Select the text and copy it yourself.",
    emailDialog: {
      title: 'Email {{number}}',
      replyTo: 'The PDF goes as an attachment. Replies go to {{email}}.',
      noReplyTo:
        'The PDF goes as an attachment. Add your company’s email in Settings, so that replies reach you.',
      language: 'Language',
      languageHint: 'Of the PDF and the email. Changing it writes the subject and message again.',
      to: 'To',
      cc: 'CC',
      recipientsHint: 'Up to {{max}} addresses, separated by commas',
      toPlaceholder: 'accounts@rahmantraders.com.bd',
      noCustomerEmail:
        'This customer has no email address. Type one here, or add it to the customer.',
      noSupplierEmail:
        'This supplier has no email address. Type one here, or add it to the supplier.',
      subject: 'Subject',
      message: 'Message',
      messageHint: 'Under your message, the email says what is attached and how to reply.',
      attachment: 'Attached: {{file}}',
      send: 'Send email',
      sending: 'Sending…',
      sent: 'Sending to {{to}}',
      loadFailed: "Couldn't load the email. Close it and try again.",
    },
    emails: {
      title: 'Emails',
      subtitle: 'Who this document was emailed to',
      empty: 'Not emailed yet.',
      statuses: { pending: 'Sending', sent: 'Sent', failed: 'Failed' },
      cc: 'CC {{list}}',
      sentBy: '{{name}}, {{date}}',
      failedHint: "The mail server didn't take it. Check the address and send it again.",
      loadFailed: "Couldn't load the emails. Refresh the page to try again.",
    },
    shareDialog: {
      title: 'Share {{number}}',
      description:
        'Anyone with the link can see this document and download its PDF for {{days}} days, without signing in. You can turn the link off sooner.',
      language: 'Language',
      languageHint: 'Of the page, the PDF and the message.',
      create: 'Make link',
      creating: 'Making the link…',
      link: 'Link',
      copyLink: 'Copy link',
      linkCopied: 'Link copied',
      message: 'Message',
      copyMessage: 'Copy message',
      messageCopied: 'Message copied',
      openWhatsApp: 'Open WhatsApp',
      noNumber:
        'The customer’s phone is not a mobile number, so WhatsApp will ask you to pick the contact.',
      noSupplierNumber:
        'The supplier’s phone is not a mobile number, so WhatsApp will ask you to pick the contact.',
      shownOnce: 'The link is shown only now. To send it again later, make a new one.',
    },
    shares: {
      title: 'Share links',
      subtitle: 'Each link works for {{days}} days, or until it is turned off',
      empty: 'No link made yet.',
      // Worked out by the page from expiresAt and revokedAt
      states: { active: 'Active', ended: 'Ended', revoked: 'Turned off' },
      madeBy: 'Made by {{name}}, {{date}}',
      until: 'Works until {{date}}',
      endedOn: 'Ended {{date}}',
      revokedOn: 'Turned off {{date}}',
      firstOpened: 'First opened {{date}}',
      lastOpened: 'Last opened {{date}}',
      notOpened: 'Not opened yet',
      revoke: 'Turn off',
      revokeLabel: 'Turn off the link made {{date}}',
      confirmTitle: 'Turn off this link?',
      confirmBody:
        'Whoever opens it will see that it no longer works. A link cannot be turned on again; make a new one instead.',
      confirm: 'Turn off link',
      revoked: 'Link turned off',
      loadFailed: "Couldn't load the share links. Refresh the page to try again.",
    },
  },
  // The page behind a share link (/d/:token): no login, no app shell, in the link's language
  publicDocument: {
    // A kind this version of the app does not know (a newer server)
    document: 'Document',
    pageTitle: '{{document}} {{number}} from {{company}}',
    from: 'From {{company}}',
    to: 'For {{recipient}}',
    number: 'Number',
    date: 'Date',
    total: 'Total',
    dueDate: 'Due date',
    amountDue: 'Still due',
    download: 'Download PDF',
    preparing: 'Getting the PDF ready…',
    failed: "The PDF couldn't be made. Try again in a minute.",
    private: 'Only people with this link can see this page.',
    goneTitle: 'This link no longer works',
    goneBody:
      'A link works for {{days}} days, and the sender can turn it off sooner. Ask whoever sent it for a new one.',
    loadFailed: "Couldn't open this document. Check your connection and try again.",
    poweredBy: 'Sent with Omnivo',
  },
  // The printed quotation, order, challan, invoice and receipt (A4, the browser's Print)
  print: {
    print: 'Print',
    titles: {
      quotation: 'Quotation',
      salesOrder: 'Sales order',
      delivery: 'Delivery challan',
      invoice: 'Invoice',
      receipt: 'Money receipt',
      salesReturn: 'Sales return',
      creditNote: 'Credit note',
      refund: 'Refund',
      purchaseOrder: 'Purchase order',
      supplierPayment: 'Payment voucher',
      purchaseReturn: 'Purchase return',
      debitNote: 'Debit note',
      supplierRefund: 'Supplier refund',
      // Step 28c
      storefrontPayout: 'Courier payout',
    },
    bin: 'BIN {{bin}}',
    phone: 'Phone {{phone}}',
    number: 'No.',
    date: 'Date',
    validUntil: 'Valid until',
    deliveryDate: 'Delivery date',
    dueDate: 'Due date',
    customerReference: 'Your reference',
    order: 'Order',
    vehicle: 'Vehicle',
    billTo: 'Bill to',
    shipTo: 'Ship to',
    customer: 'Customer',
    // A purchase order's words: the same as its PDF (apps/api/src/documents/copy.ts)
    supplier: 'Supplier',
    deliverBy: 'Deliver by',
    deliverTo: 'Deliver to',
    paymentTerms: 'Payment terms',
    termsDays_one: '{{count}} day',
    termsDays_other: '{{count}} days',
    onDelivery: 'On delivery',
    columns: {
      number: '#',
      item: 'Item',
      quantity: 'Quantity',
      price: 'Price',
      discount: 'Discount',
      vat: 'VAT',
      amount: 'Amount',
    },
    batch: 'Batch {{lot}}',
    expires: 'expires {{date}}',
    serials: 'Serial numbers: {{serials}}',
    receivedFrom: 'Received from',
    amountReceived: 'Amount received',
    paidBy: 'Paid by',
    reference: 'Reference',
    appliedTo: 'Applied to',
    advance: 'Kept as an advance',
    originalInvoice: 'Original invoice',
    invoiceDate: 'Invoice date',
    reason: 'Reason',
    challan: 'Challan',
    paidTo: 'Paid to',
    amountPaidBack: 'Amount paid back',
    paidBackFrom: 'Paid back from',
    // A supplier payment's voucher
    amountPaid: 'Amount paid',
    paidFrom: 'Paid from',
    toAccount: 'To account',
    routing: 'Routing {{number}}',
    billsPaid: 'Bills paid',
    supplierBill: 'Supplier’s bill',
    againstOrder: 'Against order',
    // A purchase return, a debit note and a supplier refund
    goodsReceipt: 'Goods receipt',
    sentFrom: 'Sent from',
    originalBill: 'Original bill',
    billDate: 'Bill date',
    supplierCredit: 'Their credit note',
    receivedInto: 'Received into',
    paidBackOn: 'Paid back on',
    // Step 28c: a courier payout's voucher
    courier: 'Courier',
    paidInto: 'Paid into',
    payoutColumns: {
      parcel: 'Parcel',
      trackingCode: 'Tracking code',
      collected: 'Collected',
      charge: 'Charge',
    },
    collected: 'Collected',
    charges: 'Courier’s charges',
    netToBank: 'Paid into the bank',
    signatures: {
      customer: 'Customer’s signature',
      receivedBy: 'Received by',
      preparedBy: 'Prepared by',
      authorised: 'Authorised signature',
      supplier: 'Supplier’s signature',
    },
    // Under the total of a money document; {{words}} is amountInWords() from @omnivo/contracts
    inWords: 'In words: {{words}}',
    printedAt: 'Printed {{date}}',
  },
  yearEnd: {
    title: 'Year-end close',
    description: "Move each year's profit into retained earnings and close its dates",
    lockedUntil: 'Books closed up to {{date}}',
    label: 'FY {{label}}',
    columns: {
      year: 'Fiscal year',
      profit: 'Net profit',
      status: 'Status',
    },
    statuses: {
      open: 'Open',
      closed: 'Closed',
    },
    endsOn: 'Ends {{date}}',
    drafts_one: '{{count}} draft dated in this year',
    drafts_other: '{{count}} drafts dated in this year',
    closingEntry: 'Closing entry {{number}}',
    close: 'Close year',
    reopen: 'Reopen',
    closeTitle: 'Close FY {{label}}',
    closeBody:
      'A closing entry moves the net profit of {{amount}} into retained earnings, and the books close up to {{date}}. You can reopen the year later.',
    confirmClose: 'Close year',
    reopenTitle: 'Reopen FY {{label}}',
    reopenBody:
      'The closing entry {{number}} is reversed on its own date, and the books open again from {{date}}.',
    confirmReopen: 'Reopen year',
    closed: 'FY {{label}} closed',
    reopened: 'FY {{label}} reopened',
    readOnly: 'Ask a workspace owner for the accounting.period.close permission to close a year.',
    loadFailed: "Couldn't load the fiscal years. Refresh the page to try again.",
  },
  team: {
    title: 'Team',
    description: 'People with access to this workspace, and the roles they have',
    invite: 'Invite people',
    membersTitle: 'Members',
    membersSubtitle: 'Everyone who can sign in to this workspace',
    columns: {
      member: 'Member',
      roles: 'Roles',
      joined: 'Joined',
    },
    noRole: 'No role',
    you: 'You',
    loadFailed: "Couldn't load your team. Refresh the page to try again.",
    readOnly: 'Ask a workspace owner for the core.user.read permission to see your team.',
    invitationsTitle: 'Open invitations',
    invitationsSubtitle: 'A link works for 7 days and only once. Resend to send a fresh one.',
    invitationColumns: {
      email: 'Email',
      roles: 'Roles',
      status: 'Status',
    },
    statuses: {
      sending: 'Sending',
      sent: 'Sent',
      notSent: 'Email not sent',
      expired: 'Expired',
    },
    invitedBy: 'Invited by {{name}}, {{date}}',
    actionsFor: 'Actions for {{email}}',
    resend: 'Resend',
    revoke: 'Cancel invitation',
    resent: 'Sending a new link to {{email}}',
    revoked: 'Invitation to {{email}} cancelled',
    inviteTitle: 'Invite people',
    inviteDescription: 'They get an email with a link to join {{workspace}}.',
    email: 'Email',
    roles: 'Roles',
    rolesHint: 'They can do everything these roles allow. You can change this later.',
    ownerOnly: 'Only an owner can give this role',
    cantGrant: "Includes permissions you don't have",
    send: 'Send invitation',
    sending: 'Sending…',
    invited: 'Sending the invitation to {{email}}',
    permissionCount_one: '{{count}} permission',
    permissionCount_other: '{{count}} permissions',
    allPermissions: 'Every permission',
    memberDescription: '{{email}} · joined {{date}}',
    remove: 'Remove from workspace',
    confirmRemove: 'Remove {{name}}',
    removeWarning:
      'They lose access right away, on every device. Their past work stays in the audit log.',
    rolesSaved: 'Roles of {{name}} saved',
    removed: '{{name}} removed from the workspace',
  },
  roles: {
    title: 'Roles',
    description: 'What each role can do. Tick a box to allow it, then save.',
    add: 'New role',
    matrixLabel: 'Permissions by role',
    permission: 'Permission',
    groups: {
      team: 'Team',
      workspace: 'Workspace',
      accounting: 'Accounting',
      inventory: 'Inventory',
      sales: 'Sales',
      purchase: 'Purchase',
      pos: 'POS',
      storefront: 'Online shop',
    },
    members_one: '{{count}} person',
    members_other: '{{count}} people',
    ownerLocked: 'Owners can always do everything',
    cell: '{{role}}: {{permission}}',
    edit: 'Edit {{role}}',
    unsaved_one: '{{count}} role has unsaved changes',
    unsaved_other: '{{count}} roles have unsaved changes',
    discard: 'Discard',
    saved: 'Permissions saved',
    newTitle: 'New role',
    newDescription: 'Give it a name now, then tick its permissions in the grid.',
    editTitle: 'Edit {{name}}',
    name: 'Name',
    namePlaceholder: 'Store keeper',
    about: 'Description',
    aboutPlaceholder: 'Receives goods at the Gazipur depot and records GRNs',
    create: 'Create role',
    created: '{{name}} created',
    updated: 'Changes to {{name}} saved',
    delete: 'Delete role',
    confirmDelete: 'Delete {{name}}',
    deleteWarning: 'This cannot be undone. Only a role that nobody has can be deleted.',
    deleted: '{{name}} deleted',
    readOnly: 'Ask a workspace owner for the core.role.manage permission to change roles.',
    loadFailed: "Couldn't load the roles. Refresh the page to try again.",
  },
  // matrix-এর সারি আর audit-এর ঘর: permission key → লেখা। key-র বিন্দু i18next-এ নেস্টিং, তাই
  // t(`permissions.${key}`) সরাসরি এখানে পৌঁছায়; নতুন key-র লেখা না থাকলে typecheck fail
  permissions: {
    core: {
      user: {
        read: 'See the team',
        invite: 'Invite people',
        manage: "Change members' roles and remove members",
      },
      device: { manage: 'See every device of the workspace, rename them and revoke them' },
      role: { manage: 'Create roles and choose their permissions' },
      settings: { manage: 'Edit company settings and numbering' },
      branch: { manage: 'Add, edit and archive branches' },
      audit: { read: 'See the audit log' },
      report: { schedule: 'Email reports on a schedule' },
      // Step 24
      billing: { manage: 'See the plan’s usage, and pay for and change the plan' },
    },
    accounting: {
      account: { manage: 'Add, change, archive and delete accounts' },
      journal: {
        read: 'See journal entries and ledgers',
        create: 'Write and edit draft entries',
        post: 'Post and reverse entries, set opening balances',
      },
      period: { close: 'Close the books up to a date, and close fiscal years' },
      report: { read: 'See the reports and export them' },
    },
    inventory: {
      product: {
        manage: 'Add, edit and import products, their categories and units, and set reorder levels',
      },
      warehouse: { manage: 'Add, edit and archive warehouses' },
      stock: {
        adjust: 'Write and post stock adjustments and opening stock',
        transfer: 'Send stock to another warehouse and receive it',
        value: 'See what stock costs and what it is worth',
        revalue: 'Revalue stock: give items a new average cost',
      },
      // Step 21a (decision 3)
      report: { read: 'See the stock reports, and the low stock on the Overview' },
    },
    sales: {
      customer: {
        manage: 'Add, edit and archive customers and their groups',
        balance: 'See what customers owe, and their statements',
      },
      price_list: { manage: 'Add price lists and change their prices' },
      quotation: { manage: 'Write quotations, and mark them declined' },
      order: { manage: 'Write, confirm, close and cancel sales orders' },
      delivery: { manage: 'Write and post deliveries: goods leave the warehouse' },
      invoice: { manage: 'Write and post invoices' },
      receipt: { manage: 'Record money receipts, apply them to invoices and void them' },
      credit: { override: 'Confirm orders and post invoices over a customer’s credit limit' },
      cost: { override: 'Confirm orders and post invoices with lines below their buying price' },
      return: { manage: 'Write and post sales returns: goods come back into a warehouse' },
      credit_note: { manage: 'Write and post credit notes, and apply them to invoices' },
      refund: { manage: 'Pay money back to customers, and void refunds' },
      report: { read: 'See the sales reports, and the sales and the top products on the Overview' },
    },
    purchase: {
      supplier: {
        manage: 'Add, edit and archive suppliers and their groups',
        balance: 'See what the company owes suppliers, and their statements',
      },
      requisition: {
        manage: 'Write requisitions, submit them for approval, reopen, close and cancel them',
      },
      order: {
        manage:
          'Write purchase orders, submit them for approval, send them to suppliers, reopen, close and cancel them',
      },
      receipt: {
        manage: 'Receive goods against approved purchase orders, and post goods receipts',
      },
      bill: {
        manage: 'Enter supplier bills, submit them for approval, reopen and cancel them',
      },
      payment: {
        manage: 'Pay suppliers, submit payments for approval, apply them to bills and void them',
      },
      return: { manage: 'Write and post purchase returns: goods go back to a supplier' },
      debit_note: { manage: 'Write and post debit notes, and apply them to bills' },
      refund: { manage: 'Record money suppliers pay back, and void supplier refunds' },
      report: { read: 'See the purchase reports' },
    },
    // Step 20a (decisions 11, 31)
    pos: {
      sale: {
        create: 'Sell at a POS counter: take a register, ring up sales and take the money',
        below_cost: 'At the POS, sell a line for less than what the goods cost',
      },
      price: {
        override: 'At the POS, change a price or give more discount than the register allows',
      },
      register: { manage: 'Add, edit and archive POS registers' },
      // Step 20b (decision 10)
      shift: {
        manage: 'See every register’s shifts and counts, and close a stuck shift without a count',
      },
      // Step 20c (decision 30)
      return: {
        create: 'Take goods back at a POS counter, and pay the money back or use it on a new sale',
      },
    },
    // Step 26g
    storefront: {
      manage:
        'Run the online shop: its settings, categories, listings and photos, its look and pages, and open it',
      // Step 27a
      order: {
        read: 'See the shop’s orders, with the buyers’ phones and addresses',
        manage: 'Move the shop’s orders on and cancel them',
      },
      // Step 28c
      payout: {
        manage: 'Record and void the couriers’ payouts of the shop’s COD money into the bank',
      },
      // Step 44a
      chat: {
        read: 'Read the shop’s Inbox: what customers write, and what the team answered',
        reply: 'Answer customers from the Inbox, and take, close or open a conversation',
      },
    },
  },
  invite: {
    checking: 'Checking your invitation…',
    title: 'Join {{workspace}}',
    invitedBy: '{{name}} invited you as {{email}}.',
    invitedAs: 'You were invited as {{email}}.',
    newAccount: 'Create your account to join.',
    existingAccount: 'You already have an Omnivo account. Enter its password to join.',
    fullName: 'Full name',
    password: 'Password',
    newPasswordPlaceholder: 'At least 8 characters',
    existingPasswordPlaceholder: 'Your Omnivo password',
    submit: 'Join {{workspace}}',
    submitting: 'Joining…',
    expires: 'This link works until {{date}}.',
    invalidTitle: 'This invitation link has expired',
    invalidBody:
      'A link works for 7 days and only once. Ask the person who invited you to send a new one.',
    toSignIn: 'Go to sign in',
    joined: 'Welcome to {{workspace}}',
  },
  audit: {
    title: 'Audit log',
    description: 'Who changed what in this workspace, and when',
    show: 'Show',
    everything: 'Everything',
    entityTypes: {
      workspace: 'Workspace and settings',
      user: 'Sign-ins',
      branch: 'Branches',
      number_series: 'Numbering',
      member: 'Team',
      invitation: 'Invitations',
      role: 'Roles',
      account: 'Chart of accounts',
      journal_entry: 'Journal',
      unit: 'Units',
      product_category: 'Product categories',
      custom_field: 'Custom fields',
      product: 'Products',
      product_import: 'Product imports',
      warehouse: 'Warehouses',
      stock_adjustment: 'Stock adjustments',
      stock_transfer: 'Stock transfers',
      reorder_level: 'Reorder levels',
      stock_revaluation: 'Stock revaluations',
      tax_rate: 'VAT rates',
      customer: 'Customers',
      customer_group: 'Customer groups',
      price_list: 'Price lists',
      quotation: 'Quotations',
      sales_order: 'Sales orders',
      delivery: 'Deliveries',
      invoice: 'Invoices',
      receipt: 'Money receipts',
      sales_return: 'Sales returns',
      credit_note: 'Credit notes',
      refund: 'Refunds',
      supplier: 'Suppliers',
      supplier_group: 'Supplier groups',
      requisition: 'Purchase requisitions',
      purchase_order: 'Purchase orders',
      goods_receipt: 'Goods receipts',
      bill: 'Supplier bills',
      supplier_payment: 'Supplier payments',
      purchase_return: 'Purchase returns',
      debit_note: 'Debit notes',
      supplier_refund: 'Supplier refunds',
      device: 'Devices',
      pos_register: 'POS registers',
      pos_sale: 'POS sales',
      pos_cash_reason: 'POS cash reasons',
      pos_shift: 'POS shifts',
      pos_return: 'POS returns',
      report_schedule: 'Scheduled emails',
      storefront: 'Online shop',
      storefront_category: 'Shop categories',
      storefront_listing: 'Shop listings',
      storefront_banner: 'Shop banners',
      storefront_collection: 'Shop collections',
      storefront_order: 'Shop orders',
      storefront_coupon: 'Shop coupons',
      storefront_payment_gateway: 'Shop payment gateway',
      courier_account: 'Shop couriers',
      storefront_payout: 'Courier payouts',
      chat_channel: 'Shop chat bots',
      subscription_payment: 'Plan payments',
    },
    columns: {
      when: 'When',
      who: 'Who',
      what: 'What happened',
      changes: 'Changes',
    },
    system: 'System',
    // The line under the person's name when the change came from a device's outbox (step 18b)
    fromDevice: '{{time}} · from {{device}}',
    noChanges: 'No field changed',
    emptyTitle: 'Nothing here yet',
    emptyBody:
      'Changes to settings, branches, numbering and your team show up here, with who made them.',
    // permission-এর ঘরের মান (true/false) — "true → false"-এর বদলে
    allowed: 'Allowed',
    notAllowed: 'Not allowed',
    actions: {
      workspace: {
        created: 'Created the workspace',
        setup_started: 'Started the workspace setup',
        provisioned: 'Added the starting roles and chart of accounts',
        chart_created: 'Added the chart of accounts',
        catalog_created: 'Added the starting units, categories and custom fields',
      },
      auth: {
        signed_in: 'Signed in',
        switched_in: 'Switched into this workspace',
        email_verified: 'Confirmed their email',
        password_reset: 'Set a new password with an email link',
      },
      settings: { updated: 'Changed the settings', logo_changed: 'Changed the logo' },
      branch: {
        created: 'Added a branch',
        updated: 'Edited a branch',
        archived: 'Archived a branch',
        restored: 'Restored a branch',
      },
      number_series: { updated: 'Changed a numbering format' },
      device: {
        registered: 'Set up a device',
        renamed: 'Renamed a device',
        moved: 'Moved a device to another branch',
        revoked: 'Revoked a device',
      },
      member: {
        invited: 'Invited someone',
        invitation_resent: 'Resent an invitation',
        invitation_revoked: 'Cancelled an invitation',
        joined: 'Joined the workspace',
        roles_changed: "Changed someone's roles",
        removed: 'Removed someone from the workspace',
      },
      role: {
        created: 'Created a role',
        updated: 'Edited a role',
        deleted: 'Deleted a role',
        permissions_changed: "Changed a role's permissions",
      },
      account: {
        created: 'Added an account',
        updated: 'Edited an account',
        archived: 'Archived an account',
        restored: 'Restored an account',
        deleted: 'Deleted an account',
      },
      journal: {
        created: 'Wrote a journal entry',
        updated: 'Edited a draft entry',
        deleted: 'Deleted a draft entry',
        posted: 'Posted a journal entry',
        reversed: 'Reversed a journal entry',
        opening_balances_saved: 'Posted the opening balances',
      },
      books: {
        lock_date_changed: 'Changed the lock date',
        year_closed: 'Closed a fiscal year',
        year_reopened: 'Reopened a fiscal year',
      },
      unit: {
        created: 'Added a unit',
        updated: 'Edited a unit',
        archived: 'Archived a unit',
        restored: 'Restored a unit',
        deleted: 'Deleted a unit',
      },
      product_category: {
        created: 'Added a product category',
        updated: 'Edited a product category',
        deleted: 'Deleted a product category',
      },
      custom_field: {
        created: 'Added a custom field',
        updated: 'Edited a custom field',
        archived: 'Archived a custom field',
        restored: 'Restored a custom field',
      },
      product: {
        created: 'Added a product',
        updated: 'Edited a product',
        archived: 'Archived a product',
        restored: 'Restored a product',
        deleted: 'Deleted a product',
        imported: 'Imported products from a file',
      },
      warehouse: {
        created: 'Added a warehouse',
        updated: 'Edited a warehouse',
        archived: 'Archived a warehouse',
        restored: 'Restored a warehouse',
      },
      stock_adjustment: {
        created: 'Wrote a stock adjustment',
        updated: 'Edited a draft adjustment',
        deleted: 'Deleted a draft adjustment',
        posted: 'Posted a stock adjustment',
      },
      stock_transfer: {
        created: 'Wrote a stock transfer',
        updated: 'Edited a draft transfer',
        deleted: 'Deleted a draft transfer',
        sent: 'Sent a stock transfer',
        received: 'Received a stock transfer',
      },
      reorder_level: { changed: 'Changed a reorder level' },
      stock_accounts: {
        changed: 'Changed the stock accounts',
        created: 'Added the stock accounts',
      },
      stock_revaluation: { posted: 'Posted a stock revaluation' },
      tax_rate: {
        created: 'Added a VAT rate',
        updated: 'Edited a VAT rate',
        archived: 'Archived a VAT rate',
        restored: 'Restored a VAT rate',
      },
      tax_rates: { created: 'Added the starting VAT rates' },
      customer: {
        created: 'Added a customer',
        updated: 'Edited a customer',
        archived: 'Archived a customer',
        restored: 'Restored a customer',
        deleted: 'Deleted a customer',
      },
      customer_group: {
        created: 'Added a customer group',
        updated: 'Renamed a customer group',
        deleted: 'Deleted a customer group',
      },
      price_list: {
        created: 'Added a price list',
        updated: 'Edited a price list',
        archived: 'Archived a price list',
        restored: 'Restored a price list',
        prices_changed: 'Changed prices in a price list',
      },
      quotation: {
        created: 'Wrote a quotation',
        updated: 'Edited a quotation',
        deleted: 'Deleted a quotation',
        declined: 'Marked a quotation declined',
        reopened: 'Opened a declined quotation again',
      },
      sales_order: {
        created: 'Wrote a sales order',
        updated: 'Edited a draft order',
        deleted: 'Deleted a draft order',
        confirmed: 'Confirmed a sales order',
        reopened: 'Took a sales order back to draft',
        closed: 'Closed a sales order',
        cancelled: 'Cancelled a sales order',
      },
      delivery: {
        created: 'Wrote a delivery',
        updated: 'Edited a draft delivery',
        deleted: 'Deleted a draft delivery',
        posted: 'Posted a delivery',
      },
      invoice: {
        created: 'Wrote an invoice',
        updated: 'Edited a draft invoice',
        deleted: 'Deleted a draft invoice',
        posted: 'Posted an invoice',
      },
      receipt: {
        created: 'Recorded a money receipt',
        allocated: 'Applied a money receipt to invoices',
        voided: 'Voided a money receipt',
      },
      credit_limit: { overridden: 'Went over a customer’s credit limit' },
      cost_floor: { overridden: 'Sold below the buying price' },
      sales_return: {
        created: 'Wrote a sales return',
        updated: 'Edited a draft return',
        deleted: 'Deleted a draft return',
        posted: 'Posted a sales return',
      },
      credit_note: {
        created: 'Wrote a credit note',
        updated: 'Edited a draft credit note',
        deleted: 'Deleted a draft credit note',
        posted: 'Posted a credit note',
        allocated: 'Applied a credit note to invoices',
      },
      refund: {
        created: 'Paid money back to a customer',
        voided: 'Voided a refund',
      },
      sales_accounts: { changed: 'Changed the sales returns account' },
      supplier: {
        created: 'Added a supplier',
        updated: 'Edited a supplier',
        archived: 'Archived a supplier',
        restored: 'Restored a supplier',
        deleted: 'Deleted a supplier',
      },
      supplier_group: {
        created: 'Added a supplier group',
        updated: 'Renamed a supplier group',
        deleted: 'Deleted a supplier group',
      },
      approval_rules: { changed: 'Changed the approval levels' },
      requisition: {
        created: 'Wrote a requisition',
        updated: 'Edited a draft requisition',
        deleted: 'Deleted a draft requisition',
        cancelled: 'Cancelled a requisition',
        closed: 'Closed a requisition',
      },
      purchase_order: {
        created: 'Wrote a purchase order',
        updated: 'Edited a draft purchase order',
        deleted: 'Deleted a draft purchase order',
        closed: 'Closed a purchase order',
        cancelled: 'Cancelled a purchase order',
      },
      goods_receipt: {
        created: 'Wrote a goods receipt',
        updated: 'Edited a draft goods receipt',
        deleted: 'Deleted a draft goods receipt',
        posted: 'Posted a goods receipt',
      },
      bill: {
        created: 'Entered a supplier bill',
        updated: 'Edited a draft bill',
        deleted: 'Deleted a draft bill',
        posted: 'Posted a supplier bill',
        cancelled: 'Cancelled a supplier bill',
      },
      supplier_payment: {
        created: 'Wrote a supplier payment',
        updated: 'Edited a draft payment',
        deleted: 'Deleted a draft payment',
        posted: 'Posted a supplier payment',
        cancelled: 'Cancelled a supplier payment',
        allocated: 'Applied a supplier payment to bills',
        voided: 'Voided a supplier payment',
      },
      purchase_accounts: { changed: 'Changed the purchase accounts' },
      purchase_return: {
        created: 'Wrote a purchase return',
        updated: 'Edited a draft purchase return',
        deleted: 'Deleted a draft purchase return',
        posted: 'Posted a purchase return',
      },
      debit_note: {
        created: 'Wrote a debit note',
        updated: 'Edited a draft debit note',
        deleted: 'Deleted a draft debit note',
        posted: 'Posted a debit note',
        allocated: 'Applied a debit note to bills',
      },
      supplier_refund: {
        created: 'Recorded money a supplier paid back',
        voided: 'Voided a supplier refund',
      },
      approval: {
        submitted: 'Submitted for approval',
        approved: 'Approved a step',
        rejected: 'Rejected: sent back to draft',
        reopened: 'Reopened: back to draft',
      },
      // Step 20a. claimed and released are a device taking a register and letting it go
      // (decision 14); a release by a revoke or a move writes no row (decision 51)
      pos_register: {
        created: 'Added a POS register',
        updated: 'Edited a POS register',
        archived: 'Archived a POS register',
        restored: 'Restored a POS register',
        claimed: 'Took a register on a device',
        released: 'Let go of a register on a device',
      },
      pos_sale: {
        created: 'Sold at a POS counter',
        overridden: 'Changed a price or gave more discount at the POS',
        without_permission: 'Sold at a POS counter after losing the permission',
        below_cost: 'Sold below cost at a POS counter',
      },
      // Step 20b. cash_moved: a pay in or pay out. closed_without_count: by a manager online or by
      // a device's revoke (decision 11). expected_differs: decision 22
      pos_cash_reason: {
        created: 'Added a POS cash reason',
        updated: 'Edited a POS cash reason',
        archived: 'Archived a POS cash reason',
        restored: 'Restored a POS cash reason',
      },
      pos_shift: {
        opened: 'Opened a POS shift',
        cash_moved: 'Put money into a drawer or took it out',
        closed: 'Closed a POS shift',
        closed_without_count: 'Closed a POS shift without a count',
        expected_differs: 'The device and the server expected different cash at a close',
        without_permission: 'Worked a POS shift after losing the permission',
      },
      // Step 20c (decision 20): the server takes every return, and writes what it would have
      // refused
      pos_return: {
        created: 'Took goods back at a POS counter',
        outside_window: 'Took goods back after the register’s days for returns',
        over_returned: 'Took back more of a sale line than was left',
        amounts_differ: 'The device and the server worked out different money back',
        without_permission: 'Took goods back at a POS counter after losing the permission',
      },
      // Step 21c. paused with no actor: the worker found that nobody on it may read the report
      report_schedule: {
        created: 'Scheduled a report email',
        updated: 'Changed a scheduled report email',
        paused: 'Paused a scheduled report email',
        resumed: 'Resumed a scheduled report email',
        deleted: 'Deleted a scheduled report email',
      },
      // Step 26g
      storefront: {
        created: 'Set up the online shop',
        updated: 'Changed the online shop’s settings',
        launched: 'Opened the online shop',
        // Step 26h
        theme_updated: 'Changed the shop’s logo or colors',
        // Step 28a
        default_courier_set: 'Chose the courier the shop books with first',
        home_moved: 'Moved a block on the shop’s home page',
        page_saved: 'Wrote or changed a shop page',
        page_deleted: 'Deleted a shop page',
        // Step 29b
        spotlight_updated: 'Changed the shop’s spotlight product',
        design_settings_saved: 'Changed the options of the shop’s design',
        // Step 29e
        design_changed: 'Switched the shop to another design',
        design_previewed: 'Made a link to preview the shop in a design',
        // Step 29f
        domain_added: 'Added the shop’s own domain',
        domain_removed: 'Removed the shop’s own domain',
      },
      storefront_banner: {
        created: 'Added a shop banner',
        updated: 'Edited a shop banner',
        deleted: 'Deleted a shop banner',
      },
      storefront_collection: {
        created: 'Added a shop collection',
        updated: 'Edited a shop collection',
        deleted: 'Deleted a shop collection',
      },
      storefront_category: {
        created: 'Added a shop category',
        updated: 'Edited a shop category',
        moved: 'Moved a shop category up or down',
        deleted: 'Deleted a shop category',
      },
      storefront_listing: {
        created: 'Put a product in the shop',
        // Step 32: one row for the whole click
        bulk_created: 'Added products to the shop as drafts',
        updated: 'Edited a shop listing',
        published: 'Showed a listing in the shop',
        unpublished: 'Took a listing out of the shop',
        deleted: 'Deleted a shop listing',
      },
      // Step 27b
      storefront_order: {
        sales_order_made: 'Made the sales order of a shop order',
        packed: 'Marked a shop order packed',
        shipped: 'Marked a shop order shipped',
        delivered: 'Marked a shop order delivered',
        cancelled: 'Cancelled a shop order',
        // Step 28a
        shipment_booked: 'Booked a shop order’s parcel with a courier',
        shipment_retried: 'Booked a shop order’s parcel again after it failed',
        // Step 28b
        partly_delivered: 'Recorded what came back of a partly delivered shop order',
        returned: 'Received a returned shop order back',
        cod_receipt_made: 'Made a delivered shop order’s COD receipt again',
        // Step 34a
        called: 'Confirmed a shop order by phone',
        // Step 39
        courier_history_checked: 'Checked a shop order’s phone with Steadfast',
      },
      // Step 27c
      storefront_coupon: {
        created: 'Made a shop coupon',
        updated: 'Edited a shop coupon',
        archived: 'Archived a shop coupon',
        restored: 'Gave an archived shop coupon back to the shop',
      },
      // Step 27d
      storefront_payment_gateway: {
        created: 'Saved the shop’s payment gateway',
        updated: 'Changed the shop’s payment gateway',
        tested: 'Tested the shop’s payment gateway',
      },
      // Step 28a
      courier_account: {
        created: 'Added a courier account',
        updated: 'Changed a courier account',
        tested: 'Tested a courier account',
        token_renewed: 'Made a new webhook token for a courier account',
        archived: 'Archived a courier account',
        restored: 'Restored an archived courier account',
      },
      // Step 28c
      storefront_payout: {
        created: 'Recorded a courier’s payout',
        voided: 'Voided a courier’s payout',
      },
      // Step 44a
      chat_channel: {
        connected: 'Connected the shop’s Telegram bot',
        updated: 'Changed the Telegram bot’s settings',
        disconnected: 'Disconnected the shop’s Telegram bot',
      },
      // Step 24b
      subscription_payment: {
        started: 'Started a payment for the plan',
        paid: 'Paid for the plan',
      },
    },
    // changes-এর ঘরের নাম → লেখা। তালিকায় না থাকলে কাঁচা নামই দেখায় (নতুন সার্ভারের নতুন ঘর)
    fields: {
      name: 'Name',
      slug: 'Web address',
      companyName: 'Company name',
      legalName: 'Legal name',
      bin: 'BIN',
      phone: 'Phone',
      email: 'Email',
      address: 'Address',
      baseCurrency: 'Base currency',
      fiscalYearStartMonth: 'Fiscal year start',
      timezone: 'Time zone',
      logo: 'Logo',
      code: 'Code',
      prefix: 'Prefix',
      yearStyle: 'Year',
      padding: 'Digits',
      roles: 'Roles',
      description: 'Description',
      industry: 'Business type',
      parent: 'Group',
      accounts: 'Accounts',
      date: 'Date',
      narration: 'Narration',
      total: 'Amount',
      lines: 'Lines',
      number: 'Number',
      reversal: 'Reversal',
      lockDate: 'Lock date',
      goLiveDate: 'First day on Omnivo',
      entry: 'Entry',
      year: 'Fiscal year',
      type: 'Type',
      category: 'Category',
      baseUnit: 'Base unit',
      tracking: 'Tracking',
      variants: 'Variants',
      packs: 'Packs',
      dimension: 'Measures',
      ratio: 'Size',
      decimals: 'Decimals',
      label: 'Label',
      key: 'Key',
      required: 'Required',
      options: 'Choices',
      file: 'File',
      products: 'Products',
      units: 'Units',
      categories: 'Categories',
      customFields: 'Custom fields',
      warehouse: 'Warehouse',
      branch: 'Branch',
      direction: 'Direction',
      reason: 'Reason',
      from: 'From',
      to: 'To',
      short: 'Received short',
      min: 'Reorder level',
      reorder: 'Order quantity',
      allowNegativeStock: 'Negative stock allowed',
      uses: 'Stock accounts',
      difference: 'Difference',
      in_transit: 'Goods in transit',
      found: 'Found in a count',
      damaged: 'Damaged',
      expired: 'Expired',
      lost: 'Lost or stolen',
      sample: 'Free samples',
      internal_use: 'Used in the company',
      correction: 'Correction',
      transfer_shortage: 'Received short',
      revaluation: 'Revaluation',
      kind: 'Kind',
      rate: 'Rate',
      isDefault: 'Default rate',
      rates: 'VAT rates',
      taxRate: 'VAT rate',
      pricesIncludeVat: 'Prices include VAT',
      group: 'Group',
      paymentTermsDays: 'Payment terms (days)',
      creditLimit: 'Credit limit',
      priceList: 'Price list',
      addresses: 'Addresses',
      customers: 'Customers',
      set: 'Prices set',
      removed: 'Prices removed',
      customer: 'Customer',
      validUntil: 'Valid until',
      quotation: 'Quotation',
      deliveryDate: 'Delivery date',
      customerReference: 'Customer’s reference',
      order: 'Order',
      vehicle: 'Vehicle',
      dueDate: 'Due date',
      amount: 'Amount',
      method: 'Paid by',
      invoices: 'Invoices',
      limit: 'Credit limit',
      exposure: 'Owed with orders',
      invoice: 'Invoice',
      applied: 'Applied',
      source: 'Paid back from',
      returns: 'Sales returns account',
      bankAccounts: 'Bank accounts',
      neededBy: 'Needed by',
      status: 'Status',
      steps: 'Levels',
      step: 'Step',
      role: 'Role',
      comment: 'Comment',
      requisition: 'Purchase requisitions',
      overReceiptPercent: 'Receive over the order (%)',
      minMarginPercent: 'Lowest margin (%)',
      received_not_billed: 'Goods received, not billed',
      supplier: 'Supplier',
      expectedDate: 'Deliver by',
      supplierReference: 'Supplier’s reference',
      supplierChallan: 'Supplier’s challan',
      purchase_order: 'Purchase orders',
      reference: 'Reference',
      supplierBillNumber: 'Supplier’s bill number',
      mushakNumber: 'Mushak 6.3 number',
      expenses: 'Expenses',
      bills: 'Bills',
      bill: 'Bill',
      supplierCreditNumber: 'Supplier’s credit note',
      priceDifference: 'Purchase price difference',
      services: 'Purchased services',
      revokedAt: 'Revoked at',
      // Step 20a: a register's form, and a POS sale's two rows
      cashAccount: 'Cash account',
      cardAccount: 'Card account',
      bkashAccount: 'bKash account',
      nagadAccount: 'Nagad account',
      maxDiscountPercent: 'Most discount (%)',
      paperWidth: 'Receipt paper',
      receiptFooter: 'Receipt footer',
      device: 'Device',
      register: 'Register',
      soldOn: 'Date on the device',
      paid: 'Paid',
      soldShort: 'Lines sold short',
      overrides: 'Needs pos.price.override',
      belowCost: 'Below cost',
      allowed: 'Permission',
      missing: 'Missing permission',
      // Step 20b: a register's shift settings, a reason, and a shift's rows
      overShortAccount: 'Over and short account',
      varianceAlert: 'Bell over (৳)',
      lockAfter: 'Lock after (minutes)',
      account: 'Account',
      openedOn: 'Date on the device',
      closedOn: 'Date on the device',
      on: 'Date on the device',
      opening: 'Opening count',
      comparedWith: 'The last shift left',
      floatReason: 'Brought in as',
      note: 'Note',
      shiftStatus: 'Shift status then',
      statusBefore: 'Shift status then',
      counted: 'Counted',
      deviceExpected: 'The device expected',
      expected: 'Expected',
      server: 'The server expected',
      heldDropped: 'Held bills dropped',
      kept: 'Saved on the shift',
      by: 'Closed by',
      // Step 20c: a register's return settings, and a return's rows
      exchangeAccount: 'Exchange account',
      returnDays: 'Returns allowed for (days)',
      returnedOn: 'Date on the device',
      sale: 'Sale',
      refunds: 'Paid back',
      // Step 21c: a scheduled report email
      report: 'Report',
      format: 'File',
      frequency: 'How often',
      hour: 'Hour',
      weekday: 'Day of the week',
      dayOfMonth: 'Day of the month',
      recipients: 'Sent to',
      pausedReason: 'Why it stopped',
      // Step 26g: the shop's settings, a shop category and a listing. slug above is the
      // workspace's address; a category's and a listing's link name show as "Web address" too
      subdomain: 'Shop address',
      language: 'Language',
      hotline: 'Hotline',
      facebookUrl: 'Facebook',
      instagramUrl: 'Instagram',
      xUrl: 'X',
      linkedinUrl: 'LinkedIn',
      defaultWarehouseId: 'Warehouse for the shop',
      deliveryZones: 'Delivery zones',
      freeDeliveryFrom: 'Free delivery from',
      minimumOrder: 'Minimum order',
      paymentMethods: 'Ways to pay',
      // Step 27b
      deliveryVariantId: 'Delivery charge’s service',
      // Step 27c: a coupon (code above is its code)
      discount: 'Takes off',
      upTo: 'Up to',
      minimum: 'Items worth at least',
      startsOn: 'First day',
      lastDay: 'Last day',
      usageLimit: 'Orders allowed',
      onePerPhone: 'Once per mobile number',
      launched: 'Open',
      position: 'Place in the list',
      packSize: 'Pack size',
      categoryId: 'Shop category',
      priceOverride: 'Shop price',
      badges: 'Badges',
      images: 'Photos',
      sections: 'Description sections',
      seoTitle: 'Page title',
      seoDescription: 'Page description',
      variant: 'Product',
      published: 'In the shop',
      // Step 26h: the logo and colors, a banner (the hero's words and colors too), a collection,
      // and a text page, whose change is named by the page ("Terms & Condition: Returns → …")
      logoImageId: 'Logo',
      brandColor: 'Brand color',
      accentColor: 'Accent color',
      href: 'Links to',
      desktopImage: 'Picture for computers',
      desktopAlt: 'What the computer picture shows',
      phoneImage: 'Picture for phones',
      phoneAlt: 'What the phone picture shows',
      headline: 'Headline',
      line: 'Line under the headline',
      eyebrow: 'Tag',
      buttonLabel: 'Button',
      backgroundColor: 'Background',
      panelColor: 'Panel',
      buttonColor: 'Button color',
      buttonTextColor: 'Button’s words',
      // Step 33: the hero's layout, panel or picture
      layout: 'Banner type',
      title: 'Title',
      icon: 'Icon',
      listings: 'Products',
      privacy: 'Privacy Policy',
      terms: 'Terms & Condition',
      about: 'About Us',
      contact: 'Contact Us',
      // Step 27d: the shop's payment gateway. The password's change says only "changed"
      storeId: 'Store ID',
      mode: 'Sandbox or live',
      moneyAccount: 'Account the money goes into',
      feeAccount: 'Gateway fee account',
      password: 'Password',
      testResult: 'Test result',
      // Step 28a: a courier account and a parcel. The keys' and the token's change say only
      // "changed"
      provider: 'How it books',
      courier: 'Courier',
      // Step 44a: the shop's bot. Its `provider` is shown under chatProvider (audit-log.tsx)
      chatProvider: 'App',
      bot: 'Bot',
      greeting: 'Greeting',
      // Steps 44b and 45
      assistant: 'AI answers customers',
      assistantNotes: 'What the AI knows',
      shopButton: 'Button in the shop',
      keys: 'Keys',
      webhookToken: 'Webhook token',
      defaultCourier: 'Books first',
      trackingCode: 'Tracking code',
      // Step 28b: a courier account's two accounts (by code), and what came back
      codAccount: 'COD account',
      chargeAccount: 'Courier charges account',
      cameBack: 'Lines that came back',
      // Step 28c: a payout's created entry
      courierAccount: 'Courier account',
      bankAccount: 'Paid into',
      parcels: 'Parcels',
      collected: 'Collected',
      charges: 'Charges',
      net: 'To the bank',
      // Step 29b: what only some designs show (a category's and a listing's second name, icon and
      // tint, a collection's subtitle, a tile, the hero's highlight, the spotlight), and a
      // design's own options (their change says only "changed")
      altName: 'Second name',
      tint: 'Color',
      // Step 32
      fillsFrom: 'Fills from',
      drafts: 'Drafts',
      listingIds: 'Listing IDs',
      subtitle: 'Subtitle',
      textColor: 'Words color',
      tileImage: 'Tile picture',
      tileAlt: 'What the tile picture shows',
      headlineHighlight: 'Highlighted words',
      highlightColor: 'Highlight color',
      spotlightListingId: 'Spotlight product',
      spotlightEyebrow: 'Word above the spotlight',
      design: 'Design',
      settings: 'Options',
    },
    loadFailed: "Couldn't load the audit log. Refresh the page to try again.",
  },
  // Step 24c: the app's billing screens. Setup → Workspace → Plan and billing (/billing) and the
  // plans page (/billing/plans), both for core.billing.manage (decision C1); the banner over every
  // page (C7), the locked links and pages (C9), the limit lines (C10) and the test payment page (C6)
  billing: {
    title: 'Plan and billing',
    description: 'Your plan, what it gives, how much of it is used, and what you paid',
    // By the flag's or the limit's short name: the keys themselves have dots ('feature.pos'),
    // which i18next reads as levels. lib/plan.ts maps each key to its name here
    // Step 24c (24c.4): the two pages are online only
    needsConnection:
      'Your plan and payments are on the server. Connect to the internet to see them.',
    features: {
      purchase: 'Purchase: requisitions, orders and bills',
      pos: 'Point of sale',
      approvals: 'Approvals',
      storefront: 'Online shop',
      scheduledReports: 'Reports by email on a schedule',
    },
    limits: {
      users: 'Users',
      branches: 'Branches',
      posRegisters: 'POS registers',
      invoicesPerMonth: 'Invoices a month',
    },
    intervals: { month: 'By the month', year: 'By the year' },
    // The status pill: worked out from the dates on every read, never stored (24a decision 6)
    statuses: {
      trialing: 'Trial',
      active: 'Active',
      past_due: 'Payment due',
      read_only: 'Read only',
    },
    // The "Your plan" card on /billing
    current: {
      title: 'Your plan',
      // The trial has no plan: it gives everything (TRIAL_ENTITLEMENTS)
      trial: 'Free trial',
      trialBody: 'Everything is on while the trial runs.',
      trialEnds: 'The trial ends on {{date}}.',
      // A trial with a plan already paid: the paid days start when the trial ends (24b B1)
      paidUntil: 'Paid until {{date}}.',
      free: 'The Free plan never ends.',
      ended: 'Ended on {{date}}. It becomes read only on {{readOnlyDate}}.',
      readOnly: 'Read only since {{date}}. Pay to open it again.',
      // nextPeriod (decision C8): a paid period waits to start
      next: 'Then {{plan}}, {{interval}}, from {{date}}. Already paid.',
      loading: 'Reading your plan…',
      choosePlan: 'Choose a plan',
      changePlan: 'Change plan',
      renew: 'Pay for the next period',
      gives: 'What it has',
      notIncluded: 'Not in your plan',
      loadFailed: "Couldn't load your plan. Try again.",
    },
    usage: {
      title: 'Usage',
      subtitle: 'What your plan allows, and how much of it is used now',
      // Users are members plus open invitations (24a decision 12)
      usersHint: 'Members and open invitations',
      // invoiceMonth from GET /billing/usage, as "December 2026"
      invoicesHint: 'Posted in {{month}}',
      // used = how many, limit = the plan's number; both formatted
      ofLimit: '{{used}} of {{limit}}',
      noLimit: '{{used}} · no limit',
      full: 'Full',
      over: 'Over the limit',
      overHint: 'Nothing is removed. New ones wait until there is room, or a bigger plan.',
      loading: 'Reading the usage…',
      loadFailed: "Couldn't load the usage. Try again.",
    },
    // The plans page (/billing/plans): the cards come from GET /public/v1/plans (decision C3)
    plans: {
      title: 'Choose a plan',
      description: 'Pay by the month or by the year. You see the whole price before you pay.',
      back: 'Plan and billing',
      intervalLabel: 'Pay',
      perMonth: '{{amount}} a month',
      // The yearly price as a month, to compare with the monthly one
      yearAsMonth: '{{amount}} a month, paid yearly',
      currentPlan: 'Your plan',
      choose: 'Choose {{name}}',
      noYearPrice: 'Only by the month',
      noMonthPrice: 'Only by the year',
      // A plan the team sets up with each company (contactSales)
      talkToUs: 'Talk to us',
      talkToUsHint: 'This plan is set up with each company. Call or write to the Omnivo team.',
      // A ৳0 plan is never bought (decision C3)
      freeHint:
        'Your workspace moves here by itself when its plan or trial ends and nothing is paid.',
      loading: 'Reading the plans…',
      emptyTitle: 'No plans on sale yet',
      emptyBody: 'The Omnivo team has not published its plans. Check again later.',
      loadFailed: "Couldn't load the plans. Try again.",
      addons: {
        title: 'Add-ons',
        subtitle: 'More of a limit, on top of the plan. They end with the plan’s days.',
        price: '{{amount}} each a month',
        priceYear: '{{amount}} each a year',
        quantity: 'How many: {{name}}',
        add: 'Add',
        remove: 'Remove {{name}}',
      },
      coupon: {
        label: 'Coupon',
        placeholder: 'LAUNCH50',
        apply: 'Apply',
        remove: 'Remove the coupon',
      },
      // The price card (POST /billing/quote, 300 ms after the last change: decision C4)
      quote: {
        title: 'What you pay',
        working: 'Working out the price…',
        failed: "Couldn't work out the price. Try again.",
        // By the quote's kind (SUBSCRIPTION_CHANGE_KINDS)
        starts: {
          start: 'Starts now.',
          // A first payment in the trial starts when the trial ends (24b B1)
          startAfterTrial: 'Starts when the trial ends, on {{date}}.',
          renew: 'Starts when your paid days end, on {{date}}.',
          upgrade: 'Starts now. The unused days of your plan come off the price.',
          downgrade: 'Starts when your paid days end, on {{date}}. You keep your plan until then.',
          addons: 'Starts now and ends with your plan on {{date}}: you pay for the days left only.',
        },
        period: '{{start}} – {{end}}',
        line: '{{name}} × {{quantity}}',
        prorated: 'For the days left',
        subtotal: 'Subtotal',
        coupon: 'Coupon {{code}}',
        credit: 'Unused days of your plan',
        total: 'Total',
        // A total between ৳0.01 and ৳9.99 is charged ৳10 (24b B7)
        minimumCharge: 'The smallest amount a payment can be is {{amount}}.',
        pay: 'Pay {{amount}}',
        // A total of ৳0: the coupon or the credit covers it, so no gateway (24b)
        payNothing: 'Change the plan',
        paying: 'Opening the payment page…',
        gatewayHint: 'You pay on SSLCommerz’s page: card, mobile banking or internet banking.',
        // 503 billing_payments_off: the page still shows the prices, with no Pay
        paymentsOffTitle: 'Paying is not open yet',
        changedTitle: 'The price changed',
        donePaid: 'Your plan is changed. {{plan}} starts {{date}}.',
      },
    },
    // The payments table on /billing (decision C16)
    payments: {
      title: 'Payments',
      subtitle: 'Each try to pay, newest first. A paid one has its receipt.',
      columns: {
        date: 'Date',
        plan: 'Plan',
        kind: 'What it did',
        total: 'Total',
        status: 'Status',
        receipt: 'Receipt',
      },
      planInterval: '{{plan}} · {{interval}}',
      kinds: {
        start: 'New plan',
        renew: 'Next period',
        upgrade: 'Bigger plan',
        downgrade: 'Smaller plan',
        addons: 'Add-ons',
      },
      statuses: {
        started: 'Waiting for the payment',
        not_opened: 'Page did not open',
        paid: 'Paid',
        failed: 'Failed',
        cancelled: 'Cancelled',
        expired: 'Expired',
      },
      // A paid payment whose days have not started yet
      startsOn: 'Starts {{date}}',
      // A total of ৳0 or a bank transfer: SSLCommerz never saw it
      methods: {
        none: 'Nothing to pay',
        bank_transfer: 'Bank transfer',
      },
      // The worker draws the receipt after the payment (24b); the table looks again every 5 seconds
      preparing: 'Preparing the receipt…',
      download: 'Download {{number}}',
      emptyTitle: 'No payments yet',
      emptyBody: 'When you pay for a plan, the payment and its receipt show here.',
      loadFailed: "Couldn't load the payments. Try again.",
    },
    // Back from the gateway: /billing?payment=<id> (decision C5)
    returned: {
      paid: 'Paid. Receipt {{number}} was emailed to you and every owner of the workspace.',
      paidNoReceipt: 'Paid. The receipt is being prepared and is emailed to you and every owner.',
      checking: 'Checking the payment with SSLCommerz…',
      stillWaiting:
        'SSLCommerz has not told us about this payment yet. If money left your account, it shows here as soon as SSLCommerz does.',
      checkAgain: 'Check again',
      failed: 'The payment did not go through.',
      cancelled: 'The payment was cancelled.',
      expired: 'The payment was not finished in time.',
      not_opened: 'The payment page did not open.',
      tryAgain: 'Try again',
      notFound: 'This payment is not in this workspace.',
    },
    // The fake gateway's page (/billing/test-payment, decision C6): no shell, no sign-in
    testPayment: {
      title: 'Test payment',
      notice: 'This is Omnivo’s test page, not SSLCommerz. No money moves.',
      amount: 'Amount',
      transaction: 'Transaction',
      pay: 'Pay {{amount}}',
      fail: 'Fail the payment',
      cancel: 'Cancel the payment',
      invalid:
        'This test payment link is not complete. Start the payment again on Plan and billing.',
    },
    // The banner over every page (planNotice, decision C7). count = whole days left, rounded up
    banner: {
      label: 'Plan',
      trialEnding_one: 'Your free trial ends in {{formatted}} day, on {{date}}.',
      trialEnding_other: 'Your free trial ends in {{formatted}} days, on {{date}}.',
      paidEnding_one: 'Your plan ends in {{formatted}} day, on {{date}}.',
      paidEnding_other: 'Your plan ends in {{formatted}} days, on {{date}}.',
      pastDue:
        'Your plan ended on {{date}}. Pay by {{readOnlyDate}} to keep working: after that the workspace is read only.',
      readOnly:
        'This workspace is read only since {{date}}. You can read and export, but nothing new can be saved.',
      choosePlan: 'Choose a plan',
      pay: 'Pay now',
      // Without core.billing.manage there is no link (decision C2)
      askOwner: 'Ask a workspace owner to choose a plan.',
    },
    // A feature the plan does not have (decision C9). feature = its name from billing.features
    locked: {
      notice:
        '{{feature}} is not in your plan. What was started here can still be opened and finished.',
      seePlans: 'See plans',
      askOwner: 'Ask a workspace owner for a plan that has it.',
      // A page that only sets the feature up: the locked empty state
      title: '{{feature}} is not in your plan',
      body: 'Choose a plan that has it to use this page.',
      // The POS with no shift open (decision C13)
      posTitle: 'The point of sale is not in your plan',
      posBody:
        'Choose a plan with the point of sale to open a shift. Sales already saved on this device still sync.',
    },
    // The early limit lines (decision C10). count = the plan's limit
    limitLine: {
      users_one: '{{used}} of {{formatted}} user',
      users_other: '{{used}} of {{formatted}} users',
      branches_one: '{{used}} of {{formatted}} branch',
      branches_other: '{{used}} of {{formatted}} branches',
      posRegisters_one: '{{used}} of {{formatted}} POS register',
      posRegisters_other: '{{used}} of {{formatted}} POS registers',
      // At the limit the button is disabled and the line says why
      usersFull: 'Full. Remove someone or cancel an invitation to invite another.',
      branchesFull: 'Full. Archive a branch to add another.',
      posRegistersFull: 'Full. Archive a register to add another.',
    },
  },
  onboarding: {
    title: 'Set up {{company}}',
    stepsLabel: 'Setup steps',
    steps: {
      business: 'Business type',
      company: 'Company details',
      team: 'Invite team',
    },
    stepOf: 'Step {{current}} of {{total}}',
    continue: 'Continue',
    starting: 'Starting…',
    skip: 'Skip for now',
    back: 'Back',
    business: {
      title: 'What does {{company}} do?',
      subtitle:
        'We start you with the roles and the chart of accounts such a company usually needs. You can change them any time.',
      label: 'Business type',
    },
    industries: {
      garments: { name: 'Garments & textiles', description: 'Buyer POs, LCs, cutting and sewing' },
      pharma: { name: 'Pharmaceuticals', description: 'Batches, expiry dates and depots' },
      distribution: { name: 'Distribution', description: 'Depots, deliveries and retailer credit' },
      manufacturing: {
        name: 'Manufacturing',
        description: 'Production orders and raw material stock',
      },
      retail: { name: 'Retail', description: 'Shops, counters and daily cash' },
      other: { name: 'Something else', description: 'A general start you can shape yourself' },
    },
    company: {
      title: 'Company details',
      subtitle: 'Printed on invoices and Mushak 6.3. You can change them later in Settings.',
      locked: 'The business type is fixed after this step. To change it, go back now.',
    },
    team: {
      title: 'Invite your team',
      subtitle: 'Add your accountant and managers now, or later from the Team page.',
      preparing: 'Preparing the roles and chart of accounts for {{industry}}…',
      ready_one: 'Roles ready: {{roles}}. Chart of accounts: {{count}} account.',
      ready_other: 'Roles ready: {{roles}}. Chart of accounts: {{count}} accounts.',
      failed: "The setup didn't finish. Try again — nothing you entered is lost.",
      retry: 'Try again',
      invite: 'Invite people',
      invited: 'Invited',
      finish: 'Go to dashboard',
    },
  },
  notifications: {
    title: 'Notifications',
    markAllRead: 'Mark all as read',
    unread: 'Unread',
    emptyTitle: 'No notifications yet',
    emptyBody:
      'You hear here when someone joins from your invitation, when a document waits for your approval, or when an email could not be sent.',
    loadFailed: "Couldn't load your notifications. Try again in a moment.",
    // type → text. The type's dot nests in i18next, so t(`notifications.types.${type}`) lands here;
    // a type without text here does not type-check
    types: {
      workspace: {
        ready:
          'Your workspace is set up. The starting roles and chart of accounts are ready to use.',
      },
      member: { joined: '{{name}} joined the workspace' },
      invitation: {
        failed: "The invitation email to {{email}} couldn't be sent. Resend it from the Team page.",
      },
      // {{report}} and {{format}} arrive as keys (trial_balance, xlsx); the bell puts their words in
      report: {
        ready: '{{report}} ({{format}}) is ready to download.',
        failed: "{{report}} ({{format}}) couldn't be made. Try the export again.",
        // Step 21c: to the person who made the schedule (decision 12). {{count}} is a number of
        // people, so no plural keys: the sentence reads right for 1 and for many
        schedule_skipped:
          '{{report}} went out, but not to everyone: some may no longer read it. People left out: {{count}}.',
        schedule_paused:
          '{{report}} stopped going out: nobody on it may read it any more. Add someone who may, then resume it.',
        schedule_failed:
          "The scheduled {{report}} ({{format}}) couldn't be made or sent to one person. The next email tries again.",
      },
      import: {
        done: '{{file}}: {{count}} products imported.',
        failed: '{{file}} was not imported: {{count}} problems to fix. Nothing was saved.',
      },
      stock: {
        low: '{{warehouse}}: {{count}} items fell to their reorder level. Time to order more.',
      },
      // {{document}} arrives as a kind (invoice); the bell puts its name in
      document: {
        email_failed:
          "{{document}} {{number}} couldn't be emailed. Check the address and send it again.",
      },
      // {{document}} arrives as an approval kind (requisition); the bell puts its name in
      approval: {
        requested: '{{document}} {{number}} is waiting for your approval.',
        approved: '{{document}} {{number}} is approved.',
        rejected: '{{document}} {{number}} was sent back to draft. Open it to see why.',
      },
      // Step 20a (decision 30). {{count}} is the number of items, so no plural keys: the sentence
      // reads right for 1 and for many
      pos: {
        sold_short:
          '{{number}} sold more than {{warehouse}} had. Items below zero: {{count}}. Count them and put the stock right.',
        // Step 20b (decision 29). {{difference}} arrives signed; the bell turns it into
        // posShifts.over / posShifts.short ("৳520 short"), so one sentence reads right both ways
        shift_variance:
          '{{number}} on {{register}} closed {{difference}}. Open the shift to see the count.',
        // Cost floor. {{count}} is the number of lines, no plural keys, like sold_short
        sold_below_cost: '{{number}} sold below the buying price. Lines: {{count}}.',
      },
      // Step 27a: a shop order got its phone code. {{total}} arrives as money ("৳578")
      storefront: {
        order_confirmed: 'New shop order {{number}} for {{total}}.',
        // Step 28a: {{courier}} is the account's name ("Steadfast")
        shipment_failed:
          '{{courier}} did not book the parcel of {{number}}. Open the order to book it again.',
        // Step 28b: {{courier}} is the account's name, as above
        cod_receipt_failed:
          '{{number}} was delivered by {{courier}}, but its COD receipt could not be made. Open the order to make it.',
        // Step 29f: {{hostname}} is the domain as typed ("www.sunanshop.com")
        domain_active: 'Your shop now opens at {{hostname}}.',
        domain_failed: '{{hostname}} is not working for your shop. Open Shop settings to see why.',
        // Step 44a: {{name}} is what the customer calls themselves on Telegram
        chat_waiting: '{{name}} wrote to your shop. Open the Inbox to answer.',
      },
    },
  },
  // API-র error code → লেখা। satisfies: contracts-এর ERROR_CODES-এ নতুন code এলে এখানে না লেখা
  // পর্যন্ত compile error, আর তালিকায় নেই এমন key লিখলেও error
  errors: {
    invalid_input: 'Check the highlighted fields and try again.',
    required: 'Fill in this field.',
    too_short: 'This is too short.',
    too_long: 'This is too long. Shorten it and try again.',
    too_small: 'Enter a larger number.',
    too_large: 'Enter a smaller number.',
    too_many: 'Too many at once. Pick fewer and try again.',
    invalid_format: 'Check the format and try again.',
    invalid_value: 'Enter a valid value.',
    company_name_required: 'Enter your company name.',
    full_name_required: 'Enter your full name.',
    email_invalid: 'Enter an email like name@company.com.',
    email_taken: 'An account with this email already exists. Sign in instead.',
    password_required: 'Enter your password.',
    password_too_short: 'Use at least 8 characters.',
    password_too_long: 'Use 128 characters or fewer.',
    slug_too_short: 'Use at least 3 letters or numbers.',
    slug_too_long: 'Use 32 characters or fewer.',
    slug_format: 'Use lowercase letters, numbers and single hyphens, like rahman-garments.',
    slug_reserved: 'This address is reserved. Try adding your city, like rahman-gazipur.',
    slug_taken: 'This address is taken. Try adding your city, like rahman-gazipur.',
    bin_format: 'Enter the 13-digit BIN, like 000123456-0101.',
    timezone_invalid: 'Pick a time zone from the list.',
    branch_code_format: 'Use 2–10 capital letters or digits, like GZP.',
    branch_code_taken: 'Another branch already uses this code. Pick a different one.',
    branch_name_required: 'Enter the branch name.',
    branch_last_active: 'Keep at least one branch active. Add or restore another branch first.',
    prefix_format: 'Start with a letter and use up to 8 capital letters or digits, like INV.',
    file_type_not_allowed: 'Use a PNG, JPG or WebP image.',
    file_too_large: 'This file is too large. Pick one under 2 MB.',
    role_name_required: 'Enter the role name.',
    role_name_taken: 'Another role already has this name. Pick a different one.',
    role_required: 'Pick at least one role.',
    already_member:
      'This person is already in the workspace. Change their roles from the team list.',
    already_invited: 'This person already has an open invitation. Resend it from the list instead.',
    invalid_credentials: 'Email or password is incorrect. Check them and try again.',
    // Step 3b: sign-in names no workspace any more, so the words say what to do instead
    not_a_member:
      "This account isn't in any workspace yet. Ask a workspace owner to invite you, or create a workspace.",
    // The sign-in also sends a new link, so the words say where to look
    email_not_verified:
      'Confirm your email first. We sent a new link to your email: open it to sign in.',
    // Step 31a (P3): said only after the right password. No address: the website's contact page
    // is where the team is reached, and an address written here would go stale
    account_disabled:
      "This account is turned off, so it can't sign in. If you think this is a mistake, contact the Omnivo team.",
    verification_link_invalid:
      'This link no longer works. Sign in with your email and password to get a new one.',
    // Step 30: the reset page offers "Ask for a new link" under it
    password_reset_link_invalid:
      'This link no longer works. It works for one hour and only once. Ask for a new link.',
    sign_in_required: 'Sign in to continue.',
    session_ended: 'Your session has ended. Sign in again.',
    access_revoked: 'You no longer have access to this workspace. Sign in again.',
    switch_denied: "You aren't a member of that workspace.",
    permission_missing:
      'You need the {{permissions}} permission. Ask a workspace owner to grant it.',
    invitation_invalid: 'This invitation link has expired or was already used. Ask for a new one.',
    cannot_grant:
      'You can only give roles and permissions you have yourself. Ask a workspace owner.',
    owner_role_locked: "The Owner role always has every permission and can't be changed.",
    last_owner: 'Keep at least one owner. Make someone else an owner first.',
    own_membership: "You can't change your own roles or remove yourself. Ask another admin.",
    role_in_use:
      'Someone has this role, an open invitation gives it, an approval level uses it, or a document waits for its approval. Change that first: their roles, the invitation, Settings → Approval levels, or the document.',
    setup_started: 'The setup has already started. Reload the page to see how far it is.',
    setup_not_failed: "The setup hasn't failed. Reload the page to see how far it is.",
    account_code_format: 'Use digits, like 1121. Dots or hyphens may split them, like 1-1-21.',
    account_code_taken: 'Another account already uses this code. Pick a different one.',
    account_name_required: 'Enter the account name.',
    account_parent_required: 'Pick the group this account goes under.',
    account_parent_invalid: 'Pick an active group of the same type from the list.',
    account_parent_loop: "A group can't go under one of its own accounts. Pick a group outside it.",
    account_parent_archived: 'The group above this account is archived. Restore the group first.',
    account_locked:
      "Top-level groups and system accounts can't be archived or deleted. You can rename them.",
    account_has_children: 'Move or delete the accounts under this group first.',
    account_has_active_children: 'Archive the accounts under this group first.',
    account_in_use: 'Entries use this account, so it stays in the books. Archive it instead.',
    money_format: 'Enter an amount like 18500 or 18500.50.',
    journal_date_required: 'Pick the date of the entry.',
    journal_account_required: 'Pick an account.',
    journal_line_amount: 'Enter the amount as a debit or a credit, not both.',
    journal_lines_too_few: 'An entry needs at least two lines.',
    journal_unbalanced: 'Make the debits and credits equal, then post.',
    journal_account_invalid: 'Pick an active account that is not a group.',
    journal_branch_invalid: 'Pick an active branch, or no branch.',
    journal_period_locked: 'The books are closed for this date. Pick a date after the lock date.',
    journal_not_draft: "This entry is posted and can't change. Reverse it instead.",
    journal_not_posted: 'Only a posted entry can be reversed. Delete the draft instead.',
    journal_is_reversal: "A reversal can't be reversed. Post a new entry instead.",
    // Step 20b (decision 28)
    journal_is_pos:
      'A POS shift’s entry can’t be reversed. A wrong count is put right by the next shift’s count, and a wrong pay in or pay out by one the other way.',
    journal_already_reversed: 'This entry has been reversed already. Reload to see the reversal.',
    journal_reversal_date: "Pick a date on or after the entry's own date.",
    opening_date_required: 'Pick your first day on Omnivo.',
    opening_account_invalid:
      'Only active asset, liability and equity accounts take an opening balance.',
    opening_account_twice: 'Enter each account once.',
    period_lock_future: 'Pick today or an earlier date.',
    base_currency_locked: "Entries are posted in this currency, so it can't change any more.",
    journal_is_year_close:
      'A closing entry is undone by reopening its year on the Year-end close page.',
    report_range_invalid: 'Pick an end date on or after the start date.',
    report_compare_incomplete: 'Pick both dates of the comparison, or neither.',
    report_sort_invalid: 'Only the report by product sorts by quantity. Pick another column.',
    // Step 21c: scheduled report emails
    report_schedule_limit:
      'A workspace has up to 20 scheduled emails. Delete one you no longer need, then try again.',
    report_schedule_recipients_needed: 'Pick at least one person to send it to.',
    report_schedule_recipients_too_many: 'Pick up to 10 people. Make a second email for the rest.',
    report_schedule_recipient_invalid: 'Pick only members who may read this report.',
    report_schedule_no_recipients:
      'Nobody on this email may read the report now. Add someone who may, then resume it.',
    year_end_invalid: 'Pick the last day of a fiscal year.',
    year_not_ended: "This year hasn't ended yet. Close it after its last day.",
    year_already_closed: 'This year is closed already. Reload to see it.',
    year_not_closed: "This year isn't closed. Reload to see it.",
    year_has_drafts: 'Drafts dated in this year: {{count}}. Post or delete them first.',
    year_nothing_to_close:
      'Nothing was posted to income or expenses, so there is nothing to close.',
    year_earlier_open: 'Close the earlier fiscal year first.',
    year_later_closed: 'Reopen the later fiscal year first.',
    export_not_ready: "The file isn't ready yet. Wait for the notification, then try again.",
    factor_format: 'Enter a number above 0 with up to 6 decimals, like 24 or 0.9144.',
    unit_code_format: 'Use up to 12 letters or digits without spaces, like pcs, kg or sq.ft.',
    unit_code_taken: 'Another unit already uses this code. Pick a different one.',
    unit_name_required: 'Enter the unit name.',
    unit_in_use: 'Products use this unit, so it stays. Archive it instead.',
    category_name_required: 'Enter the category name.',
    category_name_taken: 'This place already has a category with this name.',
    category_parent_invalid: 'Pick a category from the list, or the top level.',
    category_parent_loop: "A category can't go under one of its own sub-categories.",
    category_has_children: 'Move or delete the categories under this one first.',
    category_in_use: 'Products are in this category. Move them to another category first.',
    custom_field_key_format:
      'Start with a small letter and use small letters, digits and _, like generic_name.',
    custom_field_key_taken: 'Another field already uses this key. Pick a different one.',
    custom_field_label_required: 'Enter the label people will see.',
    custom_field_option_twice: 'This choice is in the list already.',
    custom_field_options_required: 'Add at least one choice.',
    custom_field_unknown: 'This field is not in the workspace any more. Reload the page.',
    number_format: 'Enter a number, like 180 or 12.5.',
    product_code_format: 'Use letters and digits without spaces, like P-00042 or ST-2026/118.',
    product_code_taken: 'Another product already uses this code. Pick a different one.',
    product_sku_format: 'Use letters and digits without spaces, like ST-118-M-NAVY.',
    product_sku_taken: 'Another product already uses this SKU. Pick a different one.',
    product_sku_twice: 'Two variants have this SKU. Give each its own.',
    product_name_required: 'Enter the product name.',
    product_unit_required: 'Pick a unit.',
    product_unit_invalid: 'Pick an active unit from the list.',
    product_unit_is_base: 'This is the base unit already. Pick a bigger unit for the pack.',
    product_unit_twice: 'This unit is in the list already.',
    product_unit_in_shop:
      'The online shop sells the pack you removed. Delete its listing in the Catalog first.',
    product_default_unit_invalid: 'Pick the base unit or one of the packs below.',
    product_factor_standard:
      'This unit converts at a fixed rate, like 1 dozen = 12 pcs. Use that number.',
    product_option_name_required: 'Name the option, like Size or Colour.',
    product_option_values_required: 'Enter at least one value, like S, M, L.',
    product_option_twice: 'This option is in the list already.',
    product_option_value_twice: 'This value is in the list already.',
    product_variants_simple: 'A product without options has exactly one version.',
    product_variant_values:
      "This variant's values don't match the options. Create the variants again.",
    product_variant_twice: 'Two variants have the same values. Remove one.',
    product_variant_last_active: 'Keep at least one variant active, or archive the whole product.',
    product_variant_unknown: 'A variant changed while you were editing. Reload the page.',
    product_variant_in_use: 'Documents use this variant, so it stays. Archive it instead.',
    product_pack_barcode_variants:
      'Products with variants keep their barcodes on the variants, not on the packs.',
    product_pack_price_variants:
      'Products with variants keep their prices on the variants. Leave the pack price empty.',
    product_tracking_service: "A service isn't stocked, so it isn't tracked. Pick None.",
    product_expiry_needs_batch: 'Expiry dates are kept per batch. Pick batch tracking first.',
    product_category_invalid: 'Pick a category from the list.',
    product_in_use: 'Documents use this product, so it stays. Archive it instead.',
    barcode_format: 'Use letters, digits and symbols without spaces.',
    barcode_check_digit: 'The last digit is wrong for this barcode. Check the number on the pack.',
    barcode_taken: 'Another product already uses this barcode.',
    barcode_twice: 'This barcode is used twice in this product.',
    import_file_type: 'Pick a CSV file. In Excel: File → Save as → CSV UTF-8.',
    import_not_uploaded: "The file didn't finish uploading. Pick it again.",
    import_not_pending: 'This file was started already. Reload the page to see how far it is.',
    import_encoding:
      'Save the file as CSV UTF-8 (Excel: File → Save as → CSV UTF-8) and try again.',
    import_csv_malformed: 'A quote is not closed in this row. Check the cells with " in them.',
    import_empty: 'The file has no product rows under the header.',
    import_too_many_rows: 'The file has more than {{max}} rows. Split it into smaller files.',
    import_column_missing:
      'Add the column "{{column}}". Download the template to see every column.',
    import_column_unknown:
      'Remove the column "{{column}}", or fix its name. The template lists them.',
    import_row_conflict:
      'This row says something else than the first row of the product. Make them the same, or leave this cell empty.',
    import_unit_unknown: 'No unit "{{value}}". Use a code from the Units page.',
    import_category_invalid: 'Write the category as a path, like Fabrics > Knit.',
    import_value_invalid: 'Use one of: {{allowed}}.',
    warehouse_code_format: 'Use 2 to 10 capital letters or digits, like FG or CTG.',
    warehouse_code_taken: 'Another warehouse uses this code. Pick a different one.',
    warehouse_name_required: 'Enter the warehouse name.',
    warehouse_branch_invalid: 'Pick an active branch.',
    warehouse_branch_locked:
      'This warehouse has stock history, so it stays in its branch. Add a new warehouse instead.',
    warehouse_has_stock:
      'This warehouse still holds stock. Transfer it or adjust it out, then archive the warehouse.',
    warehouse_has_transfers:
      'Stock is on its way to or from this warehouse. Receive those transfers first.',
    branch_has_warehouses: 'Archive or move this branch’s warehouses first.',
    quantity_format: 'Enter a number above zero, with up to 4 decimals.',
    serial_number_format: 'A serial number is letters, digits and dashes, without spaces.',
    stock_date_required: 'Pick the date.',
    stock_date_future: 'Stock cannot move on a day that has not come yet. Pick today or earlier.',
    stock_warehouse_invalid: 'Pick an active warehouse.',
    stock_lines_required: 'Add at least one item.',
    stock_variant_required: 'Pick a product.',
    stock_variant_invalid: 'Pick a stocked product. Archived products can only go out.',
    stock_unit_invalid: 'Pick the base unit or one of this product’s packs.',
    stock_quantity_decimals: 'This unit does not take that many decimals. Enter a whole number.',
    stock_lot_required: 'Enter the lot number printed on the goods.',
    stock_expiry_required: 'This lot is new: enter its expiry date.',
    stock_batch_dates: 'The expiry date must come after the manufacturing date.',
    stock_batch_required: 'Pick the batch the goods come from.',
    stock_batch_invalid: 'Pick a batch of this product.',
    stock_batch_expiry_mismatch:
      'This lot already has another expiry date. Check the lot number, or leave the date empty.',
    stock_serial_count: 'Enter one serial number for each item.',
    stock_serial_twice: 'This serial number is entered twice.',
    stock_serial_in_stock: 'One of these serial numbers is already in stock.',
    stock_serial_not_here: 'One of these serial numbers is not in this warehouse.',
    stock_insufficient: 'Not enough stock here. Lower the quantity or pick another batch.',
    stock_not_draft: 'Only a draft can be changed. Post another document to correct it.',
    adjustment_reason_direction: 'This reason does not fit the direction. Pick another reason.',
    transfer_same_warehouse: 'Pick a different warehouse to send to.',
    transfer_not_in_transit: 'This transfer is not on its way any more. Reload the page.',
    transfer_lines_mismatch: 'Receive every line of the transfer.',
    transfer_receive_too_many: 'More than was sent. Enter what actually arrived.',
    transfer_receive_date: 'It cannot arrive before the day it was sent.',
    transfer_serial_not_sent: 'This serial number was not sent on this transfer.',
    reorder_level_required: 'Enter the reorder level before the order quantity.',
    product_base_unit_locked:
      'This product has stock, so its base unit stays. Add a pack for the other unit instead.',
    product_tracking_locked: 'This product has stock, so its tracking stays as it is.',
    product_type_locked: 'This product has stock, so it stays goods.',
    stock_cost_required: 'This item has no cost yet. Enter what it cost.',
    stock_account_missing:
      'Choose the stock accounts in Settings → Inventory first: this posting needs one that is not chosen, or is archived.',
    stock_account_invalid: 'Pick an active account of the right type.',
    stock_account_inventory: 'Pick another account: this one is the inventory account itself.',
    journal_account_stock:
      'Only stock documents post to this account, like inventory, goods in transit or goods received not billed. Use a stock adjustment, a revaluation, a goods receipt, a purchase return, a supplier bill or a debit note instead.',
    journal_is_stock:
      'A stock document made this entry. Post another stock document to correct it.',
    revaluation_no_stock: 'There is no stock of this item to revalue.',
    revaluation_variant_twice: 'This item is on another line already.',
    account_used_by_stock:
      'Stock documents post to this account. Choose another one in Settings → Inventory first.',
    customer_code_format: 'Use letters and digits without spaces, like C-00042.',
    customer_code_taken:
      'Another customer has this code. Pick another, or leave it empty for the next number.',
    customer_name_required: "Enter the customer's name, at least 2 characters.",
    customer_address_required: 'Enter the address, at least 5 characters.',
    customer_billing_twice: 'A customer has one billing address. Make this one a shipping address.',
    customer_group_invalid: 'Pick a group from the list. This one was deleted.',
    customer_in_use: 'Entries use this customer, so it cannot be deleted. Archive it instead.',
    customer_group_name_required: 'Enter a name, at least 2 characters.',
    customer_group_name_taken: 'Another group has this name.',
    customer_group_in_use: 'Customers are in this group. Move them to another group first.',
    tax_rate_name_required: 'Enter a name, at least 2 characters.',
    tax_rate_name_taken: 'Another VAT rate has this name.',
    tax_rate_format: 'Enter a percentage below 100 with at most 2 decimals, like 7.5.',
    tax_rate_kind_rate:
      'Standard and reduced rates are above 0%. Zero-rated and exempt rates are 0%.',
    tax_rate_default_archived:
      'The default rate cannot be archived. Make another rate the default first.',
    tax_rate_default_needed:
      'One rate is always the default. Make another rate the default instead.',
    tax_rate_invalid: 'Pick an active VAT rate, or the workspace default.',
    price_list_name_required: 'Enter a name, at least 2 characters.',
    price_list_name_taken: 'Another price list has this name.',
    price_list_invalid: 'Pick an active price list. This one is archived.',
    price_list_item_twice: 'This item and unit are here twice. Keep one.',
    price_list_unit_invalid:
      "This unit is not one of the product's units any more. Remove the row.",
    journal_party_required:
      'Pick who this amount belongs to: the customer on the receivable, the supplier on the payable.',
    journal_party_not_allowed:
      'Only lines on the receivable or the payable account take a customer or a supplier. Remove it.',
    journal_party_invalid:
      'Pick an active customer on the receivable, or an active supplier on the payable.',
    opening_balance_twice:
      'This account is here twice. Put the amount on one line, or pick another customer or supplier.',
    sales_customer_required: 'Pick the customer.',
    sales_customer_invalid:
      'Pick an active customer. An order that has a number, or comes from a quotation, keeps its customer.',
    sales_date_required: 'Enter the date.',
    sales_lines_required: 'Add at least one item.',
    sales_price_required: 'Enter a price. Type 0 for a free item.',
    sales_discount_too_large:
      'The discount is more than the line: at most 100%, or the line’s amount.',
    sales_address_invalid: 'Pick one of this customer’s addresses.',
    sales_not_draft: 'This is no longer a draft. Reload the page to see it as it is now.',
    sales_item_invalid: 'Pick an active product. This one is archived or was deleted.',
    quotation_valid_until: 'The offer cannot end before the quotation’s date.',
    quotation_not_open:
      'Only an open quotation can be changed, declined or made an order. Reload the page to see it as it is now.',
    quotation_not_declined: 'Only a declined quotation can be opened again.',
    order_delivery_date: 'The delivery date cannot be before the order date.',
    order_not_confirmed:
      'Only a confirmed order can be delivered, closed or cancelled. Reload the page to see where it is now.',
    order_has_deliveries:
      'This order has a delivery, so it stays confirmed. Delete its draft deliveries first; if goods went out, close it and write a new order.',
    order_nothing_delivered: 'Nothing is delivered yet. Cancel the order instead.',
    order_partly_delivered: 'Part of this order is delivered. Close it instead.',
    order_numbered:
      'This order has a number, so it cannot be deleted. Confirm it again, then cancel it.',
    order_quotation_invalid: 'Pick an open quotation of this customer.',
    delivery_order_invalid: 'Pick a confirmed order of this customer.',
    delivery_order_line_required:
      'This item is not on the order. Remove the line, or deliver it without an order.',
    delivery_order_line_invalid:
      'This line does not match the chosen order. Remove it, and add it again from the order.',
    delivery_over_order: 'This is more than the order has left to deliver. Lower the quantity.',
    sales_branch_invalid: 'Pick an active branch.',
    invoice_due_date: 'The due date cannot be before the invoice date.',
    invoice_warehouse_required:
      'Pick the warehouse the goods leave from: the items that are not on a challan are delivered by this invoice.',
    invoice_line_source:
      'A line bills a challan line or an order line, not both. Remove it and add it again.',
    invoice_stock_not_allowed:
      'This line comes from a challan or an order, so its batch and serial numbers come from there. Clear them.',
    invoice_delivery_line_invalid:
      'This challan line is not a posted line of this customer, or its item, unit or quantity changed. Remove it and add it again from the challan.',
    invoice_line_twice: 'This line is on the invoice twice. Remove one of them.',
    invoice_delivery_line_billed:
      'Another invoice already bills this challan line. Remove it from this invoice.',
    invoice_order_line_invalid: 'Pick a service line of a confirmed order of this customer.',
    invoice_order_line_billed:
      'Another invoice already bills this order line. Remove it from this invoice.',
    invoice_vat_mixed:
      'These orders write their prices differently, some with VAT and some before VAT. Bill them on separate invoices.',
    order_has_invoices:
      'Invoices bill this order. Delete their drafts first; once one is posted, the order can only be closed.',
    receipt_amount_required: 'Enter an amount above 0.',
    receipt_account_invalid:
      'Pick an active account that holds money, like Cash in hand or a bank account.',
    receipt_over_allocated:
      'This applies more than the receipt’s amount. Lower the amounts on the invoices.',
    receipt_invoice_invalid: 'Pick a posted invoice of this customer.',
    receipt_invoice_twice: 'This invoice is on the list twice. Remove one of them.',
    receipt_over_invoice:
      'This is more than the invoice still owes. Another receipt may have paid it: reload and lower the amount.',
    receipt_voided: 'This receipt is voided and can no longer change. Reload the page.',
    receipt_void_reason_required: 'Say why it is voided, like "Cheque bounced".',
    receipt_void_date: 'The void date cannot be before the day the money was paid.',
    credit_limit_exceeded:
      'This takes the customer to {{exposure}}, over their credit limit of {{limit}}. Record a payment first, or ask someone who may go over the limit.',
    credit_override_forbidden:
      'Going over a credit limit needs the {{permissions}} permission. Ask a workspace owner to grant it.',
    sales_below_cost: 'Below the buying price. Raise the price or lower the discount.',
    cost_override_forbidden: 'Selling below the buying price needs the {{permissions}} permission.',
    journal_is_sales:
      'A sales document made this entry, so it is not reversed here. Void a receipt or a refund on its own page; take back an invoice with a credit note.',
    account_money_type:
      'Only an asset account can hold money. Clear the tick, or move the account under an asset group.',
    return_delivery_line_invalid:
      'This challan line is not a posted line of this customer, or its item changed. Remove it and add it again from the challan.',
    return_line_twice: 'This challan line is on the return twice. Put what came back on one line.',
    return_batch_not_allowed:
      'Goods from a challan come back in the challan’s own batch. Clear the batch.',
    return_serial_invalid:
      'One of these serial numbers did not leave on this challan line, or it came back already. Enter the numbers on the goods that came back.',
    return_over_delivered:
      'This is more than can still come back from this challan line. Another return may have taken some back: reload and lower the quantity.',
    return_cost_unknown:
      'This item has no cost in the books yet, so it cannot come back on its own. Take it back from its challan, or enter its opening stock first.',
    credit_note_invoice_required: 'Pick the invoice this credit note takes back.',
    credit_note_invoice_invalid: 'Pick a posted invoice. A draft has nothing to take back yet.',
    credit_note_date: 'A credit note cannot be dated before its invoice.',
    credit_note_line_invalid:
      'This line is not a line of the chosen invoice. Remove it and add it again from the invoice.',
    credit_note_over_quantity: 'This is more than the invoice line billed. Lower the quantity.',
    credit_note_over_line:
      'This takes back more than is left on the invoice line. Lower the price or the quantity; if another credit note took some back, reload to see what is left.',
    credit_note_return_invalid: 'Pick a posted return of goods that this invoice line billed.',
    credit_note_return_twice:
      'These returned goods are on the credit note twice. Remove one of the lines.',
    credit_note_over_return:
      'This is more than came back on the return, less what is credited already. Lower the quantity.',
    credit_note_not_posted: 'Post the credit note before you apply its money.',
    credit_note_amount_required: 'Enter an amount above 0.',
    credit_note_allocation_invalid: 'Pick a posted invoice of this customer.',
    credit_note_invoice_twice: 'This invoice is on the list twice. Remove one of them.',
    credit_note_over_allocated:
      'This applies more than the credit note has left. Lower the amounts on the invoices.',
    credit_note_over_invoice:
      'This is more than the invoice still owes. A receipt or another credit note may have paid it: reload and lower the amount.',
    refund_amount_required: 'Enter the amount paid back, above 0.',
    refund_account_invalid:
      'Pick an active account that holds money, like Cash in hand or a bank account.',
    refund_source: 'Pick the money receipt or the credit note this money is paid back from.',
    refund_source_invalid: 'Pick a posted money receipt or credit note of this customer.',
    refund_over_source:
      'This is more than is left to pay back from it. Another refund or an invoice may have used some: reload and lower the amount.',
    refund_voided: 'This refund is voided and can no longer change. Reload the page.',
    receipt_has_refunds:
      'Some of this money was paid back to the customer. Void the refund first, then the receipt.',
    sales_account_invalid:
      'The sales returns account must be an active income account, not a group. Pick another one in Settings → Sales.',
    account_used_by_sales:
      'Credit notes post to this account. Choose another sales returns account in Settings → Sales first.',
    document_not_issued:
      "This document can't be downloaded or sent yet. Post it, or wait for its approval. A voided or cancelled one is not sent.",
    email_to_required: 'Type at least one address to send it to.',
    // 5 = MAX_EMAIL_RECIPIENTS; the schema's issue carries no number to put in
    email_too_many: 'Up to 5 addresses in a box. Send a second email to the rest.',
    email_subject_required: 'Type a subject.',
    share_link_not_found: 'This link no longer works. Ask whoever sent it for a new one.',
    supplier_code_format: 'Use letters and digits without spaces, like S-00042.',
    supplier_code_taken:
      'Another customer or supplier has this code. Pick another, or leave it empty for the next number.',
    supplier_name_required: "Enter the supplier's name, at least 2 characters.",
    supplier_group_invalid: 'Pick a group from the list. This one was deleted.',
    supplier_in_use:
      'Entries or purchase documents use this supplier, so it cannot be deleted. Archive it instead.',
    supplier_group_name_required: 'Enter a name, at least 2 characters.',
    supplier_group_name_taken: 'Another group has this name.',
    supplier_group_in_use: 'Suppliers are in this group. Move them to another group first.',
    supplier_bank_name_required: 'Enter the bank, at least 2 characters.',
    supplier_account_name_required: 'Enter the name the account is in, at least 2 characters.',
    bank_account_number_format: 'Enter the account number: 6 to 20 digits.',
    routing_number_format: 'Enter the 9-digit routing number, or leave it empty.',
    party_role_exists: 'It is already a customer and a supplier. Reload the page.',
    approval_level_order: 'Start this level at the amount of the level above it, or higher.',
    approval_role_twice: 'This role is on another level. Use each role once.',
    approval_role_invalid: 'Pick a role from the list. This one was deleted.',
    approval_not_pending:
      'This document is no longer waiting for this approval. Reload it to see where it is now.',
    approval_not_allowed:
      'This step needs another role. Someone with that role, or an Owner, decides it.',
    approval_own_document: 'You submitted this document, so someone else approves it.',
    approval_comment_required: 'Say what should change, at least 2 characters.',
    purchase_warehouse_required: 'Pick the warehouse.',
    purchase_warehouse_invalid: 'Pick an active warehouse. This one is archived or was deleted.',
    purchase_date_required: 'Enter the date.',
    purchase_lines_required: 'Add at least one item.',
    purchase_item_invalid: 'Pick an active product. This one is archived or was deleted.',
    purchase_not_draft:
      'This is no longer a draft, so it cannot change. Reopen it first if it waits for approval; a posted document stays as it is.',
    purchase_was_submitted:
      'This was submitted once, so its approval history stays. Cancel it instead.',
    purchase_cannot_reopen:
      'Only a document that waits or is approved can be reopened, and only before a later document uses it.',
    purchase_cannot_cancel:
      'Only a draft or an approved document can be cancelled. Reopen a waiting one first.',
    requisition_needed_by: 'Pick a day on or after the requisition date.',
    requisition_cost_required: 'Enter the estimated cost. 0 is fine for a free item.',
    purchase_supplier_required: 'Pick the supplier.',
    purchase_supplier_invalid:
      'Pick an active supplier. A numbered order, bill or payment keeps its supplier: write a new one for another supplier.',
    purchase_expected_date: 'Pick a day on or after the order date.',
    purchase_requisition_line_invalid:
      'This line can no longer buy for that requisition: it must be approved, for this warehouse and for the same item. Pick it again from the lines still to order.',
    purchase_requisition_line_twice:
      'Another line of this order buys for the same requisition line. Change that line’s quantity instead.',
    purchase_close_instead:
      'A later document uses this one, so it cannot be reopened or cancelled. Close it instead.',
    purchase_cancel_instead:
      'Nothing was ordered or received against this yet, so there is nothing to close. Cancel it instead.',
    purchase_delete_instead: 'This draft was never submitted and has no number. Delete it instead.',
    purchase_receipt_draft:
      'A draft goods receipt is waiting on this order. Delete that draft first, or post it and close the order.',
    purchase_not_approved:
      'This document is no longer approved: someone reopened, closed or cancelled it. Reload it to see where it is now.',
    grn_order_invalid: 'Pick an approved purchase order.',
    grn_order_line_invalid:
      'This line is not on the purchase order, or is for another item. Add it again from the order.',
    grn_over_order:
      'This is more than the order allows, even with the over-receipt percent in Settings. Accept less, and enter the rest as rejected.',
    grn_line_empty: 'Enter what was accepted, what was rejected, or both.',
    grn_rejection_reason: 'Say why the goods were rejected, like "wet" or "wrong shade".',
    over_receipt_percent_format: 'Enter a percent from 0 to 100, with up to 2 decimals.',
    min_margin_percent_format: 'Enter a percent from 0 to 100, with up to 2 decimals.',
    purchase_branch_invalid: 'Pick an active branch.',
    purchase_account_invalid:
      'A purchase account must be an active expense account, not a group. Pick another one in Settings → Purchase accounts.',
    account_used_by_purchase:
      'Supplier bills post to this account. Choose another one in Settings → Purchase accounts first.',
    purchase_order_billed:
      'A bill bills a service on this order, so it cannot be reopened or cancelled. Cancel that bill first if it is not posted; otherwise close the order.',
    bill_supplier_number_required: 'Enter the number on the supplier’s bill.',
    bill_supplier_number_taken:
      'This supplier already has a bill with this number. Open that bill instead, or check the number on the paper.',
    bill_due_date: 'The due date cannot be before the bill date.',
    bill_mushak_number_required: 'Enter the Mushak 6.3 number, or clear its date.',
    bill_line_source:
      'A line bills a goods receipt line or an order’s service, not both. Remove it and add it again.',
    bill_stock_not_allowed:
      'This line comes from a goods receipt or is a service, so it takes no lot, expiry or serial numbers. Clear them.',
    bill_account_required:
      'Pick an expense account. A service line may leave it empty only when a purchased services account is chosen in Settings → Purchase accounts.',
    bill_account_not_allowed:
      'Goods post to stock, so their line takes no account. Clear the account.',
    bill_account_invalid:
      'Pick an active expense or asset account that is not a group. Accounts the system posts to by itself, like payables, VAT, stock, cash and bank, cannot be picked.',
    bill_receipt_line_invalid:
      'This goods receipt line is not a posted line of this supplier, or its item changed. Remove it and add it again from the goods receipt.',
    bill_receipt_line_billed:
      'Another bill already bills this goods receipt line. Remove it from this bill.',
    bill_receipt_line_quantity:
      'A goods receipt line is billed whole, in its own unit and quantity. Remove the line and add it again from the goods receipt.',
    bill_order_line_invalid:
      'Pick a service line of an approved, received or closed purchase order of this supplier.',
    bill_order_line_billed: 'Another bill already bills this service. Remove it from this bill.',
    bill_line_twice: 'This line is on the bill twice. Remove one of them.',
    bill_vat_mixed:
      'These orders write their prices differently, some with VAT and some before VAT. Bill them on separate bills.',
    bill_warehouse_required:
      'Pick the warehouse the goods come into: the items that are not on a goods receipt are received by this bill.',
    bill_expense_description_required: 'Say what the expense is for, at least 2 characters.',
    bill_expense_amount_required: 'Enter an amount above 0.',
    payment_amount_required: 'Enter an amount above 0.',
    payment_account_invalid:
      'Pick an active account that holds money, like Cash in hand or a bank account.',
    payment_bank_account_invalid:
      'Pick one of this supplier’s bank accounts. This one was removed from the supplier.',
    payment_order_invalid: 'Pick an approved, received or closed purchase order of this supplier.',
    payment_bill_invalid: 'Pick a posted bill of this supplier.',
    payment_bill_twice: 'This bill is on the list twice. Remove one of them.',
    payment_over_allocated:
      'This applies more than the payment’s amount. Lower the amounts on the bills.',
    payment_over_bill:
      'This is more than the bill still owes. Another payment may have paid it: reload and lower the amount.',
    payment_not_posted:
      'Only a posted payment can be applied again or voided. Change a draft’s bills on its form.',
    payment_void_reason_required: 'Say why it is voided, like "Cheque stopped".',
    payment_void_date: 'The void date cannot be before the payment’s or the refund’s own date.',
    journal_is_purchase:
      'A purchase document made this entry, so it is not reversed here. Void a supplier payment or a supplier refund on its own page; take money off a posted bill with a debit note.',
    purchase_return_receipt_line_invalid:
      'This goods receipt line is not a posted line of this supplier, or its item changed, or a bill billed it while you wrote. Reload, then add it again from the goods receipt.',
    purchase_return_line_twice:
      'This goods receipt line is on the return twice. Put what goes back on one line.',
    purchase_return_batch_not_allowed:
      'Goods from a goods receipt go back in the receipt’s own batch. Clear the batch.',
    purchase_return_serial_invalid:
      'One of these serial numbers did not come in on this goods receipt line, or it went back already. Enter the numbers on the goods that go back.',
    purchase_return_over_received:
      'This is more than can still go back from this goods receipt line. Another return may have sent some back: reload and lower the quantity.',
    purchase_return_cost_unknown:
      'This item has no cost in the books yet, so it cannot go back on its own. Send it back from its goods receipt, or enter its opening stock first.',
    debit_note_bill_invalid:
      'Pick a posted bill of this supplier. A draft, a bill waiting for approval or a cancelled bill has nothing to take off.',
    debit_note_date: 'A debit note cannot be dated before its bill.',
    debit_note_line_invalid:
      'This line does not fit the debit note. With a bill, add it again from the bill’s lines; without a bill, add it from the returned goods.',
    debit_note_return_required:
      'Without a bill, each line debits goods sent back on a return. Add it from the returned goods.',
    debit_note_tax_rate_not_allowed:
      'A line of the bill keeps the VAT the bill charged. Clear the VAT rate.',
    debit_note_expense_invalid:
      'This is not an expense of the chosen bill. Add it again from the bill. A debit note without a bill takes no expenses.',
    debit_note_expense_twice: 'This expense is on the debit note twice. Remove one of them.',
    debit_note_over_quantity: 'This is more than the bill line billed. Lower the quantity.',
    debit_note_over_line:
      'This takes off more than is left on this line of the bill. Lower the amount, the price or the quantity; if another debit note took some off, reload to see what is left.',
    debit_note_return_invalid:
      'Pick goods sent back on a posted return of this supplier: with a bill, goods this bill line billed; without one, goods that came from no goods receipt.',
    debit_note_return_twice:
      'These returned goods are on the debit note twice. Remove one of the lines.',
    debit_note_over_return:
      'This is more than went back on the return, less what is debited already. Lower the quantity; if another debit note took some, reload.',
    debit_note_supplier_credit_required:
      'Enter the number on the supplier’s credit note, or clear its date.',
    debit_note_not_posted: 'Post the debit note before you apply its money.',
    debit_note_amount_required: 'Enter an amount above 0.',
    debit_note_allocation_invalid: 'Pick a posted bill of this supplier.',
    debit_note_bill_twice: 'This bill is on the list twice. Remove one of them.',
    debit_note_over_allocated:
      'This applies more than the debit note has left. Lower the amounts on the bills.',
    debit_note_over_bill:
      'This is more than the bill still owes. A payment or another debit note may have settled it: reload and lower the amount.',
    supplier_refund_amount_required: 'Enter the amount paid back, above 0.',
    supplier_refund_account_invalid:
      'Pick an active account that holds money, like Cash in hand or a bank account.',
    supplier_refund_source:
      'Pick the debit note or the supplier payment this money is paid back on.',
    supplier_refund_source_invalid:
      'Pick a posted debit note or supplier payment of this supplier.',
    supplier_refund_over_source:
      'This is more than is left to pay back on it. Another refund or a bill may have used some: reload and lower the amount.',
    supplier_refund_voided: 'This refund is voided and can no longer change. Reload the page.',
    payment_has_refunds:
      'The supplier paid some of this payment back. Void that supplier refund first, then the payment.',
    import_options_without_code:
      'Give rows with options a code: rows with the same code are one product.',
    device_id_invalid: "This device's id is already taken. Reload the page to set it up again.",
    device_name_required: 'Give this device a name, like Counter 1.',
    device_branch_invalid: 'Pick an active branch.',
    device_not_found: "This device isn't set up in this workspace. Reload the page to set it up.",
    device_revoked:
      'This device was removed from the workspace and no longer syncs. Ask a workspace owner about it.',
    sync_protocol_mismatch: 'Omnivo was updated. Reload the page to keep syncing.',
    sync_id_taken:
      'Something on the server already has the id of this change. Discard it and enter it again.',
    sync_command_invalid:
      "The server can't read this change. Reload the page, and discard the change if it is still refused.",
    sync_customer_gone:
      'This customer was deleted, or is no longer a customer. Discard the change.',
    // params.count = the active devices in the branch (decision 20)
    branch_has_devices:
      'Active devices in this branch: {{count}}. Change their branch on each device, or revoke them, first.',
    // Step 20a: POS registers and sales
    pos_register_code_format:
      'Use a capital letter, then 1 to 7 capital letters or digits, like POS1.',
    pos_register_code_taken: 'Another register uses this code. Pick another one, like POS2.',
    pos_register_name_required: 'Give the register a name, like Front counter.',
    pos_register_warehouse_invalid: 'Pick an active warehouse for the register’s goods.',
    pos_register_cash_required:
      'Pick the cash account. Every register takes cash, because change is given in cash.',
    pos_register_account_invalid:
      'Pick an active account that holds money. Tick "Holds money" on it in the chart of accounts.',
    pos_discount_limit_format: 'Type a percent from 0 to 100, with up to 2 decimals.',
    pos_register_in_use:
      'Another device holds this register. Sign out on that device first, or revoke it if it is lost.',
    pos_register_archived: 'This register is archived. Restore it, or pick another one.',
    pos_register_branch:
      'A register and the device that holds it are in the same branch. Pick a register, or a warehouse, of that branch.',
    pos_device_has_register:
      'This device holds another register. Let go of it first with "Change register" on the POS screen.',
    pos_register_not_held:
      'This device no longer holds this register. Open the POS and take a register again.',
    pos_payments_required: 'Add how the customer paid.',
    pos_payment_amount_required: 'Type an amount above zero, or remove this payment.',
    pos_payment_short: 'The payments are less than the total. Add what is still to pay.',
    pos_change_not_cash:
      'Change is given only from cash. Lower the card or wallet amount to what is still to pay.',
    pos_method_not_set:
      'The register has no account for this payment method now. Someone with pos.register.manage sets one in Settings → POS registers, then retry the sale.',
    pos_number_taken:
      'Another sale of this register has this number. This should not happen: keep the paper receipt and tell your Omnivo administrator.',
    // Step 20b: shifts
    pos_over_short_required:
      'Pick the account a difference in the drawer goes to, like 5350 Cash over and short.',
    pos_over_short_invalid: 'Pick an active income or expense account that is not a group.',
    pos_variance_alert_format:
      'Type whole taka, like 500. Leave it empty for a bell at any difference.',
    pos_reason_name_required: 'Give the reason a name, like Bank deposit.',
    pos_reason_name_taken:
      'Another reason has this name, maybe an archived one. Pick another name, or restore that reason.',
    pos_reason_account_invalid:
      'Pick an active account that is not a group, a stock account, or the account of what customers owe or what you owe suppliers.',
    pos_reason_required: 'Pick why the money moves.',
    pos_cash_amount_required: 'Type an amount above zero.',
    pos_count_required: 'Type what you counted. Type 0 if the drawer is empty.',
    pos_count_total_mismatch: 'The total is not what the notes add up to. Count the notes again.',
    pos_pay_out_too_large:
      'The drawer should not hold this much. Count what is there, and pay out no more than that.',
    pos_float_reason_required:
      'This is the register’s first shift. Pick where the cash comes from, like Float from the safe.',
    // Decision 32: letting go of the register, moving the device, signing out
    pos_shift_still_open:
      'A shift is open on this register. Close it on the POS screen first. If its device is lost, someone with pos.shift.manage closes it without a count.',
    pos_shift_closed: 'This shift is closed already. Reload the page to see how it closed.',
    // Bugs (decision 25): never a cashier's mistake
    pos_shift_already_open:
      'The server still has the last shift of this register open. This should not happen: keep the drawer as it is and tell your Omnivo administrator.',
    pos_shift_unknown:
      'The server doesn’t know this shift. This should not happen: keep the paper receipts and tell your Omnivo administrator.',
    // Step 20c: returns
    pos_return_days_format: 'Type whole days from 0 to 365, like 7. 0 means the same day only.',
    pos_exchange_account_invalid:
      'Pick an active liability account that is not a group, like 2190 POS exchange clearing.',
    // The cashier's return screen (decision 33)
    pos_return_sale_not_found:
      'No sale has this receipt number. Check the number on the paper. Offline, this device finds only its own register’s recent sales: connect to find another counter’s.',
    pos_return_too_old:
      'This sale is older than this register takes goods back for. Someone with pos.register.manage can allow more days in Settings → POS registers.',
    pos_return_nothing_left:
      'Everything on this receipt came back already. The sale’s page lists its returns.',
    pos_return_quantity_too_large:
      'That is more than is left to return. Type no more than the line shows.',
    pos_return_lines_required: 'Tick at least one item that came back.',
    pos_refund_amount_required: 'Type an amount above zero, or remove this row.',
    pos_refund_mismatch:
      'The money back must add up to the return’s total. Change an amount until nothing is left to give back.',
    pos_exchange_not_set:
      'This register has no exchange account now. Someone with pos.register.manage picks one in Settings → POS registers; then send the return again from the Sync page.',
    // Bugs: never a cashier's mistake
    pos_exchange_invalid:
      'This exchange does not match its return. This should not happen: keep the paper receipts and tell your Omnivo administrator.',
    pos_return_unknown:
      'The server doesn’t know the return this sale pays with. This should not happen: keep the paper receipts and tell your Omnivo administrator.',
    pos_return_number_taken:
      'Another return of this register has this number. This should not happen: keep the paper slip and tell your Omnivo administrator.',
    pos_return_line_twice:
      'A line of the sale is on this return twice. This should not happen: keep the paper slip and tell your Omnivo administrator.',
    pos_return_line_unknown:
      'A line of this return is not on its sale. This should not happen: keep the paper slip and tell your Omnivo administrator.',
    pos_return_serial_invalid:
      'A serial number on this return is not one the sale sold. This should not happen: keep the paper slip and tell your Omnivo administrator.',
    invalid_cursor: 'This list has changed. Reload the page and try again.',
    version_conflict:
      'Someone else saved changes while you were editing. Reload to see them, then make your change again.',
    upload_incomplete: "The file didn't finish uploading. Try again.",
    attachment_not_ready: 'Wait for the upload to finish, then try again.',
    malformed_request: "The server couldn't read this request. Reload the page and try again.",
    not_found: "We couldn't find what you were looking for.",
    request_failed: "The server couldn't complete this request. Try again.",
    internal_error: 'Something went wrong on our side. Try again in a moment.',
    network_error: 'Could not reach the server. Check your connection and try again.',
    unexpected_response:
      "The server sent a reply this version of the app can't read. Reload the page.",
    unknown_error: 'Something went wrong. Try again in a moment.',
    // Step 19b: the PIN form (decision 29)
    pin_format: 'Use exactly 6 digits.',
    pin_too_easy: 'Pick a PIN that is harder to guess than 123456 or 000000.',
    pin_mismatch: 'The two PINs are different. Type the same 6 digits in both boxes.',
    password_mismatch: 'The two passwords are different. Type the same password in both boxes.',
    // Step 26c: the shop's checkout and phone code
    shop_coupon_format: 'A code has only letters, digits and dashes, up to 20.',
    shop_coupon_unknown: 'This code does not exist. Check how it is spelled.',
    shop_coupon_expired: 'This code has expired.',
    shop_coupon_minimum: 'This code needs items worth {{minimum}} or more.',
    shop_phone_format: 'Type a Bangladeshi mobile number, like 01786 120356.',
    shop_address_too_short: 'Write the house, the road and the area, so the courier can find you.',
    shop_terms_required: 'Tick the box to agree with the terms.',
    shop_code_format: 'Type the 6 digits from the SMS.',
    shop_cart_empty: 'Your cart is empty. Add a product first.',
    shop_zone_unknown: 'Pick a delivery location.',
    shop_payment_unavailable: 'This payment method is not offered now. Pick another one.',
    shop_order_below_minimum: 'Orders start at {{minimum}}. Add more items to order.',
    shop_order_changed: 'A price or the stock changed. Check the new total, then confirm again.',
    shop_code_wrong: 'That code is wrong. Check the SMS and type it again.',
    shop_code_too_many: 'Too many wrong codes. Place the order again to get a new code.',
    shop_code_resend_wait: 'Wait a little, then ask for a new code.',
    shop_code_no_order: 'No order is waiting for a code. Place the order again.',
    // Step 27a: the API's limits on orders and codes
    shop_order_limit: 'Too many orders from here. Wait {{minutes}} minutes, then try again.',
    shop_code_expired: 'This code has expired. Ask for a new code.',
    shop_code_sends_used: 'No more codes can be sent for this order. Place the order again.',
    shop_slot_required: 'Pick a delivery time.',
    shop_slot_closed: 'This delivery time is closed now. Pick another one.',
    shop_slot_full: 'This delivery time is full. Pick another one.',
    shop_order_no_format: 'Type the order number from the SMS, like W-000123.',
    shop_track_not_found: 'No order has this number and mobile number. Check both, then try again.',
    shop_track_too_many: 'Too many tries. Wait {{minutes}} minutes, then try again.',
    // Step 35a: a shopper's account
    shop_accounts_off: 'This shop has no customer accounts.',
    shop_account_signed_out: 'You are signed out. Sign in again.',
    shop_account_code_limit:
      'Too many codes were asked for. Wait {{minutes}} minutes, then try again.',
    shop_account_code_format: 'Type the 6 digits from the email.',
    shop_account_code_wrong: 'That code is wrong. Check the email and type it again.',
    shop_account_code_ended: 'That code no longer works. Ask for a new one.',
    shop_account_addresses_full: 'You can save {{max}} addresses. Delete one to add another.',
    shop_account_order_taken:
      'This order is already in another account. Sign in with that email to see it.',
    storefront_not_found:
      'This address is not a shop. Check the address, or ask the shop for its link.',
    storefront_shop_key_invalid:
      'The shop’s server sent no key or a wrong key. Check SHOP_API_KEY.',
    storefront_sale_percent: 'Type a whole percent from 1 to 99.',
    storefront_sale_zero: 'Type an amount above ৳0.',
    storefront_sale_dates: 'Pick an end after the start, or leave the end empty.',
    // Step 26g
    storefront_subdomain_format:
      'Use lowercase letters, numbers and single hyphens, like nirvor-pharmacy.',
    storefront_subdomain_reserved: 'Omnivo keeps this address. Try your shop’s name, like nirvor.',
    storefront_subdomain_taken:
      'Another shop has this address. Try adding your city, like nirvor-sylhet.',
    storefront_link_https: 'Paste the whole link, starting with https://.',
    storefront_slug_format:
      'Use lowercase letters, numbers and single hyphens, like neem-face-wash.',
    storefront_slug_required:
      'Type a link name in English letters, like neem-face-wash. The name has none to make it from.',
    storefront_slug_taken: 'Something else in the shop has this link name. Change it a little.',
    storefront_zone_name_taken: 'Two zones have this name. Give each zone its own name.',
    storefront_payment_required: 'Tick at least one way to pay.',
    storefront_sms_code_not_ready:
      'The SMS codes do not reach phones yet. Pick another way to check orders.',
    storefront_slot_times: 'The slot must end after it starts, on the same day.',
    storefront_slot_zone_required: 'Tick at least one zone for this slot.',
    storefront_slot_zone_unknown: 'Save the new zone first, then add it to a slot.',
    storefront_warehouse_invalid: 'Pick an active warehouse from the list.',
    storefront_not_set_up: 'The shop is not set up yet. Save its settings first.',
    storefront_set_up_already:
      'The shop was set up in another tab or by someone else. Reload the page to see it.',
    storefront_launch_not_ready:
      'The shop can’t open yet. Do everything on the checklist, then open it.',
    storefront_category_in_use:
      'Listings are in this category. Move them to another category first.',
    storefront_category_invalid: 'Pick a shop category from the list.',
    storefront_variant_listed: 'This product is in the shop already. Open its listing instead.',
    storefront_pack_invalid: 'Pick the piece or one of the product’s packs.',
    storefront_variant_archived: 'This product is archived. Restore it in Products first.',
    storefront_listing_needs_photo: 'Add at least one photo, then show it in the shop.',
    storefront_listing_no_price:
      'Type a shop price, or give the product a sale price, then show it in the shop.',
    storefront_sale_not_lower: 'The sale must take something off the regular price. Lower it.',
    storefront_image_twice: 'This photo is on the listing twice. Remove one.',
    storefront_image_not_ready: 'A photo is still being prepared. Wait for it, then save again.',
    storefront_image_file_too_large: 'This photo is too large. Pick one under 8 MB.',
    storefront_image_unreadable:
      'This file can’t be read as a photo. Pick a JPEG, PNG or WebP photo.',
    storefront_image_too_small:
      'This photo is too small. Pick one at least 200 pixels on each side.',
    storefront_image_too_many_pixels:
      'This photo has too many pixels. Pick one under 40 megapixels, or make it smaller first.',
    // Step 26h
    storefront_slug_reserved:
      'The shop uses “all” for its All Products page. Pick another link name, like all-items.',
    storefront_color_format: 'Type a color as # and six letters or digits, like #005859.',
    storefront_link_format:
      'Type a page of the shop, starting with /, like /c/skin-care, or a whole link starting with https://.',
    storefront_brand_contrast:
      'Names and titles in this color are hard to read on the shop’s light backgrounds. Pick a darker color.',
    storefront_accent_contrast:
      'This color is too close to the brand color. Buttons need 4.5:1 between the two. Pick a lighter or darker one.',
    storefront_button_contrast:
      'The button’s words are hard to read on it. Make one of the two colors lighter or darker.',
    storefront_panel_contrast:
      'The white headline is hard to read on this panel. Pick a darker panel color.',
    storefront_tile_contrast:
      'The tile’s words are hard to read on its color. Make one of the two colors lighter or darker.',
    storefront_highlight_contrast:
      'The highlighted words are hard to read on the panel. Pick a lighter or darker highlight color.',
    storefront_highlight_not_in_headline:
      'Type words that are in the headline, exactly as they are written there.',
    storefront_banners_full: 'The home page has 6 picture banners already. Remove one first.',
    storefront_collections_full: 'The home page has 8 collections already. Remove one first.',
    storefront_home_full: 'The home page has 12 blocks already. Remove one first.',
    storefront_tiles_full: 'The shop has 4 tiles already. Remove one first.',
    // Step 29e: choosing a design
    storefront_design_unknown: 'This design is not known here. Reload the page to see the designs.',
    storefront_design_not_granted:
      'This is not your shop’s design. The Omnivo team picks it: reload the page to see it.',
    shop_preview_invalid: 'This preview link has ended. Open a new one from Shop appearance.',
    shop_preview_no_orders:
      'Orders are off in a preview. Open the shop’s own address to place an order.',
    // Step 29f: the shop's own domain
    storefront_domain_format:
      'Type the domain name alone, like www.sunanshop.com, with no https:// and no / at the end.',
    storefront_domain_ours: 'This is an Omnivo address. Type a domain your business owns.',
    storefront_domain_taken: 'Another shop on Omnivo uses this domain already.',
    storefront_domain_exists: 'The shop has a domain already. Remove it first to add another.',
    storefront_domain_missing: 'The shop has no domain now. Reload the page to see the card again.',
    storefront_domains_off: 'Own domains are not available here yet.',
    chat_token_format:
      'This does not look like a bot token. Copy the whole line from @BotFather, like 123456789:AAE…',
    chat_greeting_token:
      'This is a bot token, and every new customer would get it. Remove it from the greeting. To change the token, disconnect the bot and connect it again.',
    chat_notes_token:
      'This is a bot token, and the AI could tell it to a customer. Remove it from the notes.',
    chat_token_rejected:
      'Telegram does not know this token. Copy it again from @BotFather, or make a new one there.',
    chat_provider_unreachable: 'Telegram did not answer. Try again in a minute.',
    chat_bot_taken:
      'Another shop on Omnivo uses this bot. Make a new bot in @BotFather for this shop.',
    chat_channel_exists: 'A bot is connected already. Disconnect it first to connect another.',
    chat_key_missing:
      'Chat bots can’t be connected yet: this Omnivo server has no key to keep the token safe.',
    chat_blocked: 'The customer blocked the bot, so nothing reaches them until they write again.',
    chat_channel_off: 'The Telegram bot is not connected. Connect it in Chat channels.',
    chat_send_failed: 'Not sent: Telegram did not take it after several tries.',
    chat_send_refused: 'Telegram refused this message.',
    chat_send_unsure:
      'The connection broke while sending, so the customer may have it already. Sending again may send it twice.',
    chat_assistant_off: 'The AI is not available here yet.',
    chat_assistant_shop_closed: 'Open the shop first. The AI sells only what shoppers can see.',
    chat_not_failed: 'This message is not a failed one. Reload the page to see where it stands.',
    chat_webhook_token_invalid: 'This webhook’s secret is not correct.',
    storefront_collection_empty: 'Add at least one product to the collection.',
    storefront_listing_twice: 'This product is in the collection twice. Remove one.',
    storefront_listing_invalid: 'Pick a product from the shop’s catalog.',
    storefront_page_empty:
      'Write at least one section. To take the page out of the shop, delete it.',
    storefront_order_step_invalid:
      'This order has moved on since you opened it. Reload the page to see where it is now.',
    storefront_order_call_first:
      'Call the shopper first, then choose Confirmed by phone on the order.',
    storefront_order_no_sales_order:
      'This order has no sales order yet. Choose Make the sales order first.',
    storefront_order_line_missing: 'Pack every line of the order, and only its own lines.',
    storefront_order_line_twice: 'This line is in the list twice. Remove one.',
    storefront_order_pick_total:
      'The batches and quantities must add up to what the shopper ordered for this line.',
    storefront_delivery_product_invalid: 'Pick an active service, like Delivery charge.',
    storefront_delivery_product_required:
      'Orders already use a delivery charge service. Pick one; it can be another service.',
    shop_coupon_used_up: 'This code has been used as many times as the shop allows.',
    shop_coupon_used_by_phone:
      'This code works once per mobile number, and this number has used it. Remove the code to order.',
    storefront_coupon_code_taken: 'Another coupon has this code. Type a different one.',
    storefront_coupon_code_locked:
      'An order has used this code, so it can’t change. Make a new coupon for a new code.',
    storefront_coupon_dates: 'Pick a last day on or after the first day, or leave it empty.',
    storefront_coupon_up_to: 'Only a percent coupon has an “up to” amount. Leave it empty.',
    storefront_coupon_limit_format:
      'Type a whole number of orders from 1 to 1,000,000, or leave it empty for no limit.',
    // Step 27d
    shop_payment_no_order: 'No order is waiting for a payment. Place the order again.',
    shop_payment_tries_used:
      'This order has used its three tries to pay online. Pay on delivery, or place the order again.',
    shop_payment_settled: 'This order is paid already, or it is now cash on delivery.',
    storefront_gateway_store_id_format:
      'Type the store ID as SSLCommerz sent it: letters and digits, with no spaces.',
    storefront_gateway_password_required: 'Type the store password SSLCommerz sent you.',
    storefront_gateway_money_account_invalid:
      'Pick an active account that holds money, like a bank account for SSLCommerz.',
    storefront_gateway_fee_account_invalid: 'Pick an active expense account for the gateway’s fee.',
    storefront_gateway_set_up_already:
      'The payment gateway is saved already. Reload the page to change it.',
    storefront_gateway_not_set_up: 'Save the payment gateway first.',
    storefront_online_not_ready:
      'Save the Online payment card with both of its accounts before you tick Pay online.',
    storefront_gateway_key_missing:
      'This server cannot keep a gateway password yet. Ask whoever runs Omnivo for you to set CREDENTIALS_KEY.',
    account_used_by_shop:
      'The shop’s online payments use this account. Choose another one in Shop settings → Online payment first, or archive it.',
    // Step 28a
    courier_key_format:
      'Type the key as the courier’s panel shows it: letters and digits, with no spaces.',
    courier_key_required: 'Type both keys from the courier’s panel.',
    courier_pick_one: 'Pick the courier you book these parcels with.',
    courier_key_missing:
      'This server cannot keep a courier’s keys yet. Ask whoever runs Omnivo for you to set CREDENTIALS_KEY.',
    courier_account_not_bookable:
      'Pick an active courier account that books by its API. A manual one is booked with Book courier, once the courier gives you its code.',
    courier_account_archived: 'This courier account is archived. Restore it to change it.',
    courier_provider_fixed:
      'A courier account’s courier can’t change. Add a new account for the other courier.',
    courier_pick_account: 'Pick the courier account to send the parcel with.',
    courier_tracking_code_required: 'Type the tracking code the courier gave for this parcel.',
    courier_tracking_code_format:
      'Type the tracking code as the courier shows it: letters, digits and dashes.',
    storefront_order_not_bookable: 'Only a packed order goes to a courier. Mark it packed first.',
    storefront_order_has_parcel:
      'This order’s parcel is on its way already. Reload the page to see it.',
    storefront_shipment_not_failed: 'This parcel did not fail. Reload the page to see where it is.',
    storefront_order_parcel_on_its_way:
      'The courier has the parcel now, so the order can’t be cancelled. Ask the courier to return it.',
    storefront_order_parcel_booking:
      'The parcel is being booked with the courier. Cancel once it is booked or its booking failed.',
    courier_rejected_keys:
      'The courier refused the account’s keys. Check them in Shop couriers, then book again.',
    courier_rejected_parcel: 'The courier refused the parcel. Fix what it says, then book again.',
    courier_unreachable: 'The courier did not answer. Book again in a few minutes.',
    courier_panel_login_half: 'Type both the panel email and the password.',
    courier_panel_login_failed:
      'Steadfast refused the panel sign-in. Check it in Shop couriers, then try again.',
    courier_panel_unreadable:
      'Steadfast’s panel answered in a way Omnivo can’t read. Try again later.',
    courier_panel_unreachable: 'Steadfast did not answer. Try again in a minute.',
    courier_history_limit: 'Too many phone checks this hour. Try again later.',
    courier_invoice_taken:
      'The courier already has a parcel with this order’s number. Find it on the courier’s panel and cancel it there, then book again.',
    courier_webhook_token_invalid:
      'This webhook token is not right. Paste the token from Shop couriers.',
    // Step 28b
    courier_cod_account_invalid:
      'Pick an active account that holds money, like Cash with Steadfast, or none.',
    courier_charge_account_invalid:
      'Pick an active expense account, like Courier charges, or none.',
    storefront_order_collected_over:
      'The rider collects at most {{amount}} for this parcel. Type what the courier says was collected.',
    storefront_order_collected_required:
      'Type what the rider collected. The courier has not said it yet.',
    storefront_order_return_nothing:
      'Tick what came back. If the shopper kept everything, use Mark delivered.',
    storefront_order_return_everything: 'Everything came back. Use Receive the return instead.',
    storefront_cod_receipt_not_failed: 'This parcel’s COD receipt did not fail. Reload the order.',
    // Step 28c
    payout_pick_account: 'Pick the courier account that paid.',
    payout_bank_account_invalid:
      'Pick the active bank or cash account the money went into, not the courier’s own COD account.',
    payout_lines_required: 'Tick at least one parcel this payout paid.',
    payout_too_many_lines:
      'A payout takes at most 500 parcels. Record the rest as a second payout.',
    payout_line_twice: 'This parcel is on the payout twice. Remove one of the lines.',
    payout_charge_required: 'Type the courier’s charge for this parcel, or 0.',
    payout_account_no_cod:
      'This courier account has no COD account, so it holds no money to pay out. Pick one in Shop couriers.',
    payout_account_no_charges:
      'This payout has charges, and the courier account has no charges account. Pick one in Shop couriers.',
    payout_parcel_unavailable:
      'A parcel can’t be paid out any more: another payout took it, or it changed. Reload the parcels.',
    payout_charge_line_zero:
      'A parcel that brought no cash is here only for its charge. Type the charge, or untick it.',
    payout_below_zero:
      'The charges are more than the cash on these parcels. Tick the delivered parcels this payout paid too.',
    payout_date_before_receipt:
      'Pick a date on or after the COD receipts of these parcels: the money wasn’t with the courier before.',
    payout_csv_unreadable:
      'This file isn’t a CSV with a header row. Download the payout as CSV again.',
    payout_csv_too_big: 'This file is too big. Download one payout at a time.',
    payout_csv_too_many_rows: 'The file has more than 5,000 rows. Download one payout at a time.',
    payout_csv_column_required: 'Pick the column.',
    journal_is_payout:
      'A courier payout’s entry can’t be reversed here. Void the payout on its own page: that frees its parcels too.',
    payout_voided: 'This payout is voided and can no longer change. Reload the page.',
    receipt_paid_out:
      'A courier payout paid this COD money out to the bank. Void the payout first, then this receipt.',
    plan_text_required: 'Type it in English. The Bangla may wait.',
    plan_code_format:
      'Use 2 to 40 lower-case letters, digits or underscores, starting with a letter, like growth or payroll_addon.',
    plan_code_taken: 'Another product has this code. Pick another.',
    plan_code_locked:
      'This product was published, so its code can’t change: links and subscriptions name it.',
    plan_price_required: 'Type a price for a month or a year, or tick “Talk to us”.',
    plan_price_not_allowed:
      'A “Talk to us” product has no price. Empty the box, or untick “Talk to us”.',
    plan_entitlement_twice: 'This feature is in the list already. Remove one of the two.',
    plan_flag_limit: 'This feature is on or off, so it takes no number. Empty the box.',
    plan_too_many: 'There are 100 products already, archived ones too. Change one instead.',
    plan_archived: 'This product is archived. Restore it first.',
    plan_not_archived: 'This product is not archived. Reload the page.',
    plan_move_edge: 'It can’t move that way: it is at the end already.',
    plan_release_conflict:
      'Someone published the plans while you were looking. Reload, check the changes again, then publish.',
    plan_release_unchanged: 'The website shows this already, so there is nothing to publish.',
    plan_preview_invalid: 'This preview link has ended. Make a new one in the Admin console.',
    staff_only: 'Only the Omnivo team signs in here. Sign in with your staff account.',
    staff_permission_missing:
      'Your staff role can’t do this. Ask a super admin to change your role.',
    two_step_code_format: 'Type the 6 digits the authenticator app shows.',
    recovery_code_format: 'Type a recovery code of 12 letters and digits, like 7KQ2-M9XD-4PRT.',
    two_step_code_wrong:
      'This code is not right. Type the newest code the app shows. Tries left: {{triesLeft}}.',
    recovery_code_wrong:
      'This recovery code does not work. Each code works once. Tries left: {{triesLeft}}.',
    staff_challenge_ended: 'This sign-in has ended. Sign in again with your password.',
    staff_sign_in_too_many: 'Too many tries. Wait {{minutes}} minutes, then sign in again.',
    admin_console_off:
      'The Admin console is not set up on this server yet. Ask whoever runs the server.',
    staff_origin_refused: 'Sign in from the Admin console’s own address.',
    staff_self: 'You can’t change your own staff account here. Ask another super admin.',
    staff_last_super_admin: 'The team needs at least one super admin. Make someone else one first.',
    staff_not_found: 'This person is not on the Omnivo team any more. Reload the list.',
    // Step 24. params.feature = the flag's key; the app names it with billing.features.<key>
    plan_feature_missing:
      'Your plan does not include this. The workspace owner can choose a bigger plan on Plan and billing.',
    // params.limit = the plan's number, params.key = the limit's key
    plan_limit_reached:
      'Your plan allows {{limit}} of these. Archive one, or ask the workspace owner for a bigger plan.',
    workspace_read_only:
      'This workspace is read only because its plan has ended. You can still read and export. The owner can pay on Plan and billing to open it again.',
    // The shopper reads this, not the owner: it says nothing about plans or payments
    shop_not_taking_orders: 'This shop is not taking orders right now. Please try again later.',
    // Step 24b: paying for the plan
    billing_payments_off:
      'Paying online is not set up on this server yet. Ask whoever runs the server, or pay by bank transfer.',
    billing_plan_unavailable:
      'This plan or add-on can’t be bought now. Reload the page to see the plans on sale today.',
    billing_addons_free_plan: 'Add-ons come with a paid plan. Choose a paid plan first.',
    billing_addon_twice: 'This add-on is in the list twice. Change its number instead.',
    billing_period_ahead:
      'A paid period already waits to start. You can buy the next one after it begins.',
    billing_nothing_to_buy: 'You have this plan already. Choose another plan or add-on.',
    billing_quote_changed:
      'The price changed while you were deciding. Check the new total, then pay.',
    billing_coupon_format: 'A coupon code has 3 to 20 letters, digits or hyphens.',
    billing_coupon_unknown: 'No coupon has this code. Check its spelling.',
    billing_coupon_not_active: 'This coupon can’t be used today.',
    billing_coupon_used_up: 'This coupon has been used as many times as it allows.',
    billing_coupon_not_for_plan: 'This coupon is not for this plan.',
    billing_coupon_used_before: 'Your workspace has already used what this coupon gives.',
    billing_coupon_not_for_addons: 'Coupons take money off a plan, not off add-ons bought later.',
    // Step 24d: the Admin console (the console reads these words too)
    console_extend_days: 'Type a whole number of days from 1 to 30.',
    console_reason_short: 'Say why in a few more words. The audit log keeps it.',
    console_not_in_trial:
      'This workspace is not in its trial. Give grace days instead, or record a payment.',
    console_not_in_grace:
      'This workspace’s days have not ended, so it has no grace to extend. Reload the page.',
    console_period_waiting:
      'A paid period starts when these days end. Its start can’t move, so no days can be added.',
    console_custom_price_format: 'Type the price in taka, above 0, with at most 2 decimals.',
    console_custom_price_required: 'This plan has no price of its own. Type the price you agreed.',
    console_custom_price_not_allowed:
      'This plan has its own price. Leave the price empty, or use a coupon for a discount.',
    console_received_on_range:
      'Pick the day the money reached the bank: today or up to {{days}} days before.',
    console_bank_transfer_zero:
      'This choice costs ৳0, so no bank transfer is needed. The owner can choose it in the app.',
    console_dates_order: 'The last day must be on or after the first day.',
    // Step 31a: People
    console_person_is_staff:
      'This person is on the Omnivo team. Change their account on the Team page.',
    console_person_disabled: 'This account is turned off. Turn it on first.',
    console_email_confirmed: 'This email is confirmed already.',
    console_no_email_link:
      'This person joined by an invitation, so there is no confirmation link to send.',
    console_link_limit: 'A link was sent a moment ago. Wait a minute, then send it again.',
    console_person_not_deletable:
      'This person can’t be deleted now. Open the delete again to see why.',
    console_delete_email_mismatch: 'Type the person’s email exactly as it is shown.',
    plan_coupon_percent: 'Type a whole percent from 1 to 100.',
    plan_coupon_amount: 'Type an amount in taka above 0, with at most 2 decimals.',
    plan_coupon_months: 'Type a number of months from 1 to 36.',
    plan_coupon_plan_twice: 'This plan is in the list twice.',
    plan_coupon_dates: 'The last day must be on or after the first day.',
    plan_coupon_max_uses:
      'Type a whole number from 1 to 1,000,000, or leave it empty for no limit.',
    plan_coupon_code_taken: 'Another coupon has this code. Choose another code.',
    plan_coupon_locked:
      'A payment has used this coupon, so its code and what it takes off can’t change. Make a new coupon instead.',
    plan_coupon_archived: 'This coupon is archived. Restore it first.',
    plan_coupon_not_archived: 'This coupon is not archived. Reload the list.',
    plan_coupon_plan_unknown: 'No plan has this code. Pick the plans from the list.',
    unsupported_media_type: 'This address takes another kind of request.',
  } satisfies Record<ErrorCode, string>,
  ui: {
    dataTable: {
      sortBy: 'Sort by {{column}}',
      // count বাছে এক/বহুবচন; formatted = ভাষা-অনুযায়ী গোছানো সংখ্যা (10,000 / ১০,০০০)
      rowCount_one: '{{formatted}} row',
      rowCount_other: '{{formatted}} rows',
    },
    datePicker: {
      placeholder: 'Pick a date',
    },
    combobox: {
      placeholder: 'Choose',
      search: 'Search',
      loading: 'Searching…',
      empty: 'Nothing matches',
    },
    discountInput: {
      type: 'Discount in percent or taka',
    },
  },
};
