// Step 26a: the tenant's public online shop (apps/shop). Its buttons keep the design's Title Case
// ("Load More", "Sort By"), as CLAUDE.md → Storefront design system says.
// Step 26d: its own file, out of en.ts. The ERP app loads en.ts at start, and none of its screens
// shows these words; here they reach only the shop, through '@omnivo/i18n/shop' (../../shop.ts).
// The keys stay under `shop.*`: the shop calls t('shop.cart.title') as before
export const shopEn = {
  skipToContent: 'Skip to content',
  // Step 29e (11.2): the bar on every page of a design preview, and the checkout's line. The
  // design's name is its own word below, never the id
  preview: {
    label: 'Design preview',
    bar: 'Preview of {{design}}. Only you see this.',
    leave: 'Leave preview',
    // Decision F3: the checkout works up to its last button, and this says why that one is off
    ordersOff: 'Orders are off in a preview. Shoppers order at the shop’s own address.',
    designs: {
      classic: 'Classic',
      bento: 'Bento',
    },
  },
  header: {
    home: '{{shop}} home',
    search: 'Search',
    searchLabel: 'Search the shop',
    searchPlaceholder: 'Search for Cosmetics, Food',
    openSearch: 'Open search',
    closeSearch: 'Close search',
    // The products the search box shows while the shopper types
    suggestAll: 'See all results',
    suggestNone: 'No products match “{{q}}”',
    // Step 40: the search found nothing exactly; these are close words
    suggestSimilar: 'Close to “{{q}}”',
    suggestCount_one: '{{count}} product shown',
    suggestCount_other: '{{count}} products shown',
    categories: 'Categories',
    cart_one: 'Cart, {{count}} item',
    cart_other: 'Cart, {{count}} items',
    cartEmpty: 'Cart, empty',
    added: 'Added to cart',
    account: 'Account',
  },
  home: {
    title: '{{shop}}: shop online',
    // Step 36: the first step of the trail Google shows under a result ("Home › Skin care")
    breadcrumb: 'Home',
    // Step 36: the home page's line in search results (meta description). The shop's facts only:
    // nothing here may promise what a shop does not offer
    description: 'Shop {{shop}} online and get your order at your door. Call {{hotline}} for help.',
    allCategory: 'All Category',
    allCategories: 'All Categories',
    categoryFilters: 'Filter the products',
    all: 'All',
    offer: 'Offer',
    // Step 29b (extra_badges): chips of a design that filters by the two new badges (badge=)
    organic: 'Organic',
    seasonal: 'Seasonal',
    allFilter: 'All Filter',
    sortBy: 'Sort By',
    featured: 'Featured Products',
    viewAll: 'View All',
    loadMore: 'Load More',
    previous: 'Previous products',
    next: 'Next products',
  },
  card: {
    addToCart: 'Add to cart',
    addToCartLabel: 'Add {{name}} to cart',
    outOfStock: 'Out of Stock',
    // The ribbon's two lines: "৳10" over "OFF"
    off: 'OFF',
    // What a screen reader says for the ribbon
    discount: '{{amount}} off',
    badge: {
      most_picked: 'Most Picked',
      new: 'NEW',
      buy_one_get_one: 'Buy 1 Get 1',
      // Step 29b: Classic's badge draws any badge by its key, so every badge needs one. Classic
      // never gets these two: the ERP offers them only to a design with `extra_badges`
      organic: 'Organic',
      seasonal: 'Seasonal',
    },
  },
  // The product page (/p/<slug>)
  product: {
    title: '{{name}} | {{shop}}',
    gallery: 'Photos of {{name}}',
    showPhoto: 'Show photo {{index}} of {{count}}',
    // The countdown's words for a screen reader, read once: a clock that changes every second
    // is not read out
    saleEnds: 'Sale ends {{date}}',
    size: 'Size',
    // Step 46: before the country's badge ("India"), for a screen reader
    madeIn: 'Made in',
    // Before the struck-out price, for a screen reader: <s> alone is not read as "was"
    wasPrice: 'Was {{price}}',
    perUnit: 'Per {{unit}}',
    // Step 43: a pack listing, "Per Box (42 Piece)"
    perPack: 'Per {{unit}} ({{quantity}} {{base}})',
    placeOrder: 'Place Order',
    inStock: 'Available in stock',
    outOfStock: 'Out of stock',
    sku: 'SKU: {{sku}}',
    hotline: 'Hotline:',
    callHotline: 'Call {{phone}}',
    details: 'Product details',
    overview: 'Overview',
    related: 'Related Products',
  },
  // The cart drawer, opened from the header's cart button
  cart: {
    title: 'Your Cart',
    close: 'Close cart',
    loading: 'Getting today’s prices…',
    failed: 'The prices did not load. Check the connection, then try again.',
    retry: 'Try again',
    decrease: 'One less {{name}}',
    increase: 'One more {{name}}',
    quantity: 'How many {{name}}',
    remove: 'Remove {{name}}',
    outOfStock: 'Out of stock: not in the subtotal',
    // A line that has all there is, and one that asks for more. `max`, not `count`: no plural here
    stockLimit: 'Only {{max}} in stock',
    overStock: 'Only {{max}} in stock: lower the quantity to order',
    // Said when the answer drops listings the shop no longer sells
    removed_one: '{{count}} item is no longer sold, so it left your cart.',
    removed_other: '{{count}} items are no longer sold, so they left your cart.',
    subtotal: 'Subtotal',
    checkout: 'Checkout',
    emptyTitle: 'Your cart is empty',
    emptyText: 'Add products with “Add to cart” and they wait for you here.',
    continueShopping: 'Continue shopping',
  },
  // Step 26c: /checkout (Figma checkout_process). The words of the React island come from here
  // too: the page translates them on the server and hands them over as props
  checkout: {
    title: 'Checkout',
    // The browser tab: the page, then the shop
    pageTitle: 'Checkout | {{shop}}',
    heading: 'Shipping & Contact Details',
    name: 'Full Name',
    phone: 'Mobile Number',
    address: 'Delivery Address',
    zone: 'Delivery Location',
    zoneOption: '{{name}} — {{charge}}',
    freeDeliveryFrom: 'Free delivery on orders over {{amount}}',
    items: 'Your items',
    outOfStock: 'Out of stock: remove it to order',
    // Under a line whose price changed after Confirm Order was refused (shop_order_changed)
    priceChanged: 'Was {{old}}',
    deliveryCharge: 'Delivery Charge',
    free: 'Free',
    // In the Delivery Charge row before a location is picked
    pickZone: 'Pick a location',
    discount: 'Discount ({{code}})',
    total: 'Total',
    promo: 'Promo code',
    promoPlaceholder: 'Add Promo',
    apply: 'Apply Coupon',
    applying: 'Applying…',
    removeCoupon: 'Remove the code',
    couponApplied: '{{code}} applied: {{off}} off',
    // Step 27c: a percent coupon with a most it takes off ("10%, up to ৳200")
    couponAppliedUpTo: '{{code}} applied: {{off}} off, up to {{upTo}}',
    payment: 'Payment Method',
    cod: 'Cash on Delivery',
    // Step 27d (decision 9): SSLCommerz's page takes cards and internet banking too
    online: 'Pay online',
    // Under the two cards while Pay online is picked
    onlineHint: 'You pay on SSLCommerz’s page with bKash, Nagad, a card or internet banking.',
    // Three parts, because the link sits inside the sentence and Bangla puts it first
    termsBefore: 'I agree with the ',
    termsLink: 'Terms and Conditions',
    termsAfter: '',
    confirm: 'Confirm Order',
    placing: 'Placing the order…',
    // Step 27d: the button's words while an online order goes to the payment page
    openingPayment: 'Opening the payment page…',
    // Step 29d.6: Pay online's buttons (SHOP_ONLINE_CHANNELS), as the shop names them. Bento's
    // checkout and the fake gateway's page say them
    channels: { bkash: 'bKash', nagad: 'Nagad', card: 'Card' },
    // No answer from the server: the order may not have reached it
    orderFailed: 'The order was not sent. Check the connection, then try again.',
    belowMinimum: 'Orders start at {{minimum}}. Add {{more}} more to order.',
    emptyTitle: 'Your cart is empty',
    emptyText: 'Add products to your cart, then come back here to order them.',
  },
  // Step 26c: /checkout/verify, the phone code for Cash on Delivery
  verify: {
    title: 'Verify Your Phone',
    pageTitle: 'Verify your phone | {{shop}}',
    sent: 'We sent a 6-digit code to {{phone}}',
    code: '6-digit code',
    triesLeft_one: '{{count}} try left.',
    triesLeft_other: '{{count}} tries left.',
    resend: 'Resend code',
    resendIn: 'in {{time}}',
    resent: 'A new code is on its way.',
    checking: 'Checking the code…',
    // No answer from the server: the code may not have reached it
    failed: 'The code was not sent. Check the connection, then try again.',
    // Only in the mock shop, which sends no SMS
    mockCode: 'Test shop: no SMS is sent. The code is {{code}}.',
    startAgain: 'Back to checkout',
  },
  // Step 26c: the dialog after the order (Figma confirmation_status)
  confirmed: {
    title: 'Order Confirmed',
    // The phone sits between two parts, in weight 500
    textBefore: 'We have received your order. We’ll send updates by SMS to ',
    textAfter: '.',
    // Step 34a: the shop's staff call before they work on the order, so it is not confirmed yet
    call: {
      title: 'Order Received',
      textBefore: 'We have received your order. We’ll call ',
      textAfter: ' to confirm it.',
    },
    // Step 34a: a shop that checks nothing. No SMS is promised
    none: {
      textBefore: 'We have received your order. Track it any time with its number and ',
      textAfter: '.',
    },
    close: 'Close',
    details: 'View Order Details',
    continueShopping: 'Continue shopping',
  },
  // Step 26c: /order/<no>
  order: {
    // Step 27d: how a placed order was paid. An online order is confirmed only once it is paid
    paymentMethods: { cod: 'Cash on Delivery', online: 'Paid online' },
    title: 'Order Details',
    // The browser tab: the number, then the shop
    pageTitle: 'Order {{orderNo}} | {{shop}}',
    placedOn: 'Placed on {{date}}',
    timeline: 'Order status',
    // Step 34a: above the timeline until a member has spoken to the shopper. No phone in it: the
    // tracking page says it too
    waitsForCall: 'We’ll call you to confirm this order before we pack it.',
    statuses: {
      pending: 'Order placed',
      confirmed: 'Confirmed',
      packed: 'Packed',
      shipped: 'On the way',
      delivered: 'Delivered',
      cancelled: 'Cancelled',
      returned: 'Returned',
    },
    delivery: 'Delivery details',
    payment: 'Payment',
    items: 'Items',
    lineQuantity: '{{quantity}} × {{price}}',
    // Step 43: a line sold by the pack, "2 Box (84 Piece) × ৳750"
    linePack: '{{quantity}} {{unit}} ({{pieces}} {{base}}) × {{price}}',
    // Step 29d.6: when the shop said it would come (the order's delivery time)
    slot: 'Delivery time',
    subtotal: 'Subtotal',
    // The Delivery Charge row of an order that went out for free
    free: 'Free',
  },
  // Step 27d: /checkout/paid, where the gateway sends the shopper back (found by the order's
  // cookie). Paid opens the "Order Confirmed" dialog (`confirmed`); these are the other states
  paid: {
    pageTitle: 'Payment | {{shop}}',
    checkingTitle: 'Checking your payment',
    checkingText:
      'SSLCommerz is telling us about your payment. This page looks again by itself in a few seconds.',
    // Without a script the page cannot look again by itself, so it has a link to itself
    checkAgain: 'Check again',
    // The unpaid state's title and line, by why the last try did not pay (SHOP_PAYMENT_PROBLEMS)
    titles: {
      failed: 'The payment did not go through',
      cancelled: 'The payment was cancelled',
      not_opened: 'The payment page did not open',
      not_finished: 'The payment is not finished',
    },
    texts: {
      failed: 'SSLCommerz says your bank or wallet refused the payment.',
      cancelled: 'You cancelled on the payment page, so nothing was paid.',
      not_opened: 'SSLCommerz did not answer just now, so nothing was paid.',
      not_finished:
        'SSLCommerz has no payment for this order yet. If its page is still open in another tab, finish there.',
    },
    // total = the order's total, which never changes on this page
    kept: 'Your order for {{total}} is still here, and its items are set aside for you.',
    triesLeft_one: 'You can try {{count}} more time.',
    triesLeft_other: 'You can try {{count}} more times.',
    noTriesLeft: 'You have used all three tries to pay online.',
    tryAgain: 'Try again',
    opening: 'Opening the payment page…',
    // Decision 3: the order becomes cash on delivery and gets its phone code
    payOnDelivery: 'Pay on delivery instead',
    // Step 34a: by how the shop checks a Cash on Delivery order (SHOP_COD_CHECKS)
    payOnDeliveryHints: {
      sms_code: 'We send a code to your phone, and you pay the rider in cash.',
      call: 'We call you to confirm the order, and you pay the rider in cash.',
      none: 'You pay the rider in cash.',
    },
    sendingCode: 'Sending the code…',
    // Nothing left to press: no tries, and the shop does not take cash on delivery now
    startAgain: 'Back to checkout',
    // No answer from the server: the press may not have reached it
    failed: 'That did not reach the shop. Check the connection, then try again.',
  },
  // Step 27d: the fake gateway's page (SHOP_FAKE_GATEWAY_PATH) in development, CI and the demo
  // shop (decision 8). It stands where SSLCommerz's page stands, so it says plainly what it is
  fakeGateway: {
    pageTitle: 'Test payment | {{shop}}',
    title: 'Test payment',
    notice: 'This is a test page, not SSLCommerz. No money moves, whichever button you press.',
    amount: 'Amount',
    tranId: 'Transaction',
    // Step 29d.6 (decision E3): the Pay online button the try was opened with
    channel: 'Opened from',
    pay: 'Pay {{amount}}',
    fail: 'Fail the payment',
    cancel: 'Cancel the payment',
  },
  // Step 29d.6: a delivery time, in 24 hours like every time the shop shows ("Today", "18:00 –
  // 20:00"). day = a weekday and its date ("Thu 10 Dec"); when = a day and the hours, on an order
  slots: {
    today: 'Today',
    tomorrow: 'Tomorrow',
    day: '{{weekday}} {{date}}',
    hours: '{{from}} – {{to}}',
    when: '{{day}}, {{hours}}',
  },
  // Step 26e: tracking. The /track form, and the view it shares with a tracking link (/t/<token>)
  track: {
    title: 'Track Order',
    pageTitle: 'Track order | {{shop}}',
    // The browser tab of a tracking link: the number, then the shop
    linkPageTitle: 'Order {{orderNo}} | {{shop}}',
    intro: 'Type the mobile number you ordered with and the order number from the SMS.',
    phone: 'Mobile Number',
    phonePlaceholder: '01786 120356',
    orderNo: 'Order Number',
    orderNoPlaceholder: 'W-000123',
    submit: 'Track Order',
    another: 'Track another order',
    // Only in the mock shop, which sends no SMS: its demo orders, to try the form and the links
    mockOrders: 'Test shop: no SMS is sent. Try one of these orders.',
    // "W-000123 with 01786 120356"
    mockOrder: '{{orderNo}} with {{phone}}',
    mockLink: 'Tracking link of {{orderNo}}',
    items_one: '{{count}} item',
    items_other: '{{count}} items',
    total: 'Total',
    // Cash on Delivery, until it is delivered: what to keep ready for the rider
    payOnDelivery: 'Keep {{amount}} ready in cash for the rider.',
    paidOnline: 'Paid online.',
    // Step 29d.6: when the shop said it would come; when = "Thu 10 Dec, 18:00 – 20:00"
    slot: 'Delivery time: {{when}}',
    parcel: 'Parcel',
    // "Steadfast · SFR2611120042"
    courierLine: '{{courier}} · {{code}}',
    openCourier: 'See it on the {{courier}} site',
    noParcel:
      'The shop has not handed the parcel to a courier yet. Its way shows here once it has.',
    // The second parcel, when the shop booked the order again with another courier
    earlierParcel: 'Earlier parcel',
    // A tracking link is a key: anyone who has it sees this page
    linkPrivate:
      'Anyone with this link can see this page. It shows no address and no phone number.',
    linkGoneTitle: 'This tracking link does not work',
    linkGoneText:
      'Check that the whole link was copied, or track the order with its number and your phone.',
    linkGoneAction: 'Track with the number',
    shipmentStatuses: {
      booked: 'Booked with the courier',
      picked_up: 'Picked up',
      in_transit: 'Moving between hubs',
      out_for_delivery: 'Out for delivery',
      delivered: 'Delivered',
      partly_delivered: 'Partly delivered',
      on_hold: 'Could not deliver: they will try again',
      returning: 'Going back to the shop',
      returned: 'Back at the shop',
      cancelled: 'Booking cancelled',
    },
    couriers: {
      pathao: 'Pathao',
      steadfast: 'Steadfast',
      redx: 'RedX',
      ecourier: 'eCourier',
      paperfly: 'Paperfly',
    },
  },
  // Step 35a: a shopper's account (/account). Optional: nothing here is ever in a guest's way
  account: {
    signInTitle: 'Sign in',
    signInPageTitle: 'Sign in | {{shop}}',
    signInIntro:
      'Type your email and we’ll send you a 6-digit code. There is no password, and a new email gets its account by itself.',
    // Said on the page itself, so nobody thinks an account is needed to buy
    optional: 'You can always order without an account.',
    email: 'Email',
    emailPlaceholder: 'farhana@example.com',
    sendCode: 'Email me a code',
    codeTitle: 'Check your email',
    codeIntro: 'We sent a 6-digit code to {{email}}. It works for 10 minutes.',
    code: 'Code',
    signIn: 'Sign in',
    newCode: 'Send a new code',
    otherEmail: 'Use another email',
    mockCode: 'Test shop: no email is sent. The code is {{code}}.',
    title: 'Your Account',
    pageTitle: 'Your account | {{shop}}',
    // The line after a sign-in that brought this browser's orders along
    joined_one: '{{count}} order from this browser is in your account now.',
    joined_other: '{{count}} orders from this browser are in your account now.',
    done: {
      details: 'Your details are saved.',
      address: 'The address is saved. The checkout fills it in for you.',
      'address-deleted': 'The address is deleted.',
      'order-added': 'The order is in your account now.',
    },
    orders: 'Your orders',
    noOrders: 'No orders yet. The next one you place here shows up by itself.',
    olderOrders: 'Older orders',
    newestOrders: 'Newest orders',
    // The line under an order's number: "3 items · ৳578"
    orderLine: '{{items}} · {{total}}',
    backToOrders: 'All your orders',
    addOrder: 'Add an older order',
    addOrderIntro:
      'An order you placed on another phone or before you had an account: type its number and the mobile number it was placed with.',
    addOrderSubmit: 'Add the order',
    // On an order added by its number and phone (decision A2)
    addedOrder: 'You added this order by its number, so it shows no name, phone or address here.',
    details: 'Your details',
    name: 'Full name',
    phone: 'Mobile number',
    marketing: 'Email me about offers and new products',
    marketingHint: 'You can turn this off here at any time.',
    save: 'Save details',
    addresses: 'Saved addresses',
    noAddresses: 'No address yet. Your next order saves one by itself.',
    addAddress: 'Add an address',
    editAddress: 'Edit the address',
    edit: 'Edit',
    // The same two links' and buttons' names for a screen reader, one per address
    editNamed: 'Edit the address {{address}}',
    deleteAddress: 'Delete',
    deleteNamed: 'Delete the address {{address}}',
    address: 'Address',
    zone: 'Delivery area',
    pickZone: 'Pick an area',
    zoneGone: 'Pick the area again',
    isDefault: 'Start the checkout with this address',
    defaultBadge: 'Used first',
    saveAddress: 'Save address',
    cancel: 'Cancel',
    signOut: 'Sign out',
    deleteTitle: 'Delete the account',
    deleteText:
      'Your name, email, addresses and saved items are deleted at once and can’t be brought back. The shop keeps your past orders for its books.',
    deleteSure: 'Yes, delete my account',
    deleteSubmit: 'Delete account',
    // On /order/<no>, for a guest
    saveOrder: 'Save this order to an account',
    saveOrderHint: 'To see your orders on any phone and order again quickly. It is optional.',
    orderAgain: 'Order again',
    orderAgainWorking: 'Adding to your cart…',
    orderAgainHint: 'Puts these items in your cart at today’s prices.',
    orderAgainDone: 'Added to your cart.',
    orderAgainMissing: 'Not added, because the shop has none now: {{names}}.',
    orderAgainNone: 'The shop has none of these items now.',
    orderAgainFailed: 'That did not work. Check your connection and try again.',
    orderAgainCheckout: 'Go to checkout',
    // The checkout's select, when the shopper saved two addresses or more
    savedAddresses: 'Saved address',
  },
  // Step 26d: the category and search pages (/c/<slug>, /search)
  listing: {
    pageTitle: '{{title}} | {{shop}}',
    // Step 36: a category page's line in search results (meta description)
    description: 'Buy {{title}} online from {{shop}}. See prices and order for home delivery.',
    all: 'All Products',
    searchTitle: 'Results for “{{q}}”',
    // The first item of a category chip's menu: the category itself, with what is under it
    allOf: 'All of {{category}}',
    // A chip that is a switch (Offer, In stock) says its state to a screen reader
    on: '{{filter}}, on',
    filter: {
      title: 'Filter the products',
      price: 'Price',
      from: 'From',
      to: 'To',
      inStock: 'In stock only',
      apply: 'Apply',
      clear: 'Clear',
    },
    sort: {
      title: 'Sort the products',
      newest: 'Newest',
      price_asc: 'Price: low to high',
      price_desc: 'Price: high to low',
      name: 'Name: A to Z',
    },
    loading: 'Loading',
    // Said by the live region when Load More has added the cards
    loaded_one: '{{count}} more product',
    loaded_other: '{{count}} more products',
    noResultsTitle: 'Nothing matches “{{q}}”',
    noResultsText: 'Check the spelling, or try a shorter word, like “neem”.',
    // Step 40: above a search's cards when they are close words, not exact matches
    similarNote: 'Nothing has “{{q}}”. These are close to it.',
    noMatchTitle: 'No products match these filters',
    noMatchText: 'Clear the filters to see every product here.',
    clearFilters: 'Clear filters',
    emptyTitle: 'No products here yet',
    emptyText: 'New products come soon. Until then, look in another category.',
    seeAll: 'See all products',
  },
  // Step 26d: the category drawer, opened by the header's menu button
  drawer: {
    title: 'Categories',
    close: 'Close categories',
    all: 'All Products',
    // A top category's button that shows or hides the ones under it
    toggle: 'Show the categories in {{category}}',
  },
  // Step 26e: the footer's text pages (/pages/<slug>). Their titles are the footer's own words
  pages: {
    pageTitle: '{{title}} | {{shop}}',
    updatedOn: 'Last updated {{date}}',
  },
  // Step 26e: any address the shop has no page for
  notFound: {
    pageTitle: 'Page not found | {{shop}}',
    title: 'Page not found',
    text: 'The link may have a typo, or the page has moved. Start again from the home page.',
    action: 'Go to the home page',
  },
  // Step 26f.5: an address that is no launched shop (a typo in the subdomain, or a shop not open
  // yet). No shop's name, colors or menu: there is no shop to take them from
  noShop: {
    pageTitle: 'No shop here',
    title: 'No shop has this address',
    text: 'Check the address for a typo. A shop that is still being set up opens here once it is launched.',
  },
  // Step 29c: words only Bento's frame uses (docs/step-29c-bento-pages.en.md § 2). The header and
  // footer reuse header.* and footer.* where the words are the same
  bento: {
    searchPlaceholder: 'Search for honey, ghee, dates…',
    shop: 'Shop',
    help: 'Help',
    track: 'Track your order',
    hotline: 'Hotline',
    copyright: '© {{year}} {{shop}}',
    madeWith: 'Made with Omnivo',
    // Step 29c.4: the home page (docs/step-29c-bento-pages.en.md, CLAUDE.md → Bento design)
    rail: 'Categories',
    railAll: 'All',
    gridLabel: 'Offers and picks',
    // The spotlight's word when the tenant typed none
    spotlight: 'Best seller',
    everything: 'Shop everything',
    inStock: 'In stock',
    sort: 'Sort',
    loadMore: 'Load more',
    promisesTitle: 'Why shop with us',
    card: {
      add: 'Add',
      addLabel: 'Add {{name}} to the basket',
      // The stepper's group and its two buttons; the count is said on its own after each press
      inBasket: '{{name}} in the basket',
      less: 'One less {{name}}',
      more: 'One more {{name}}',
      outOfStock: 'Out of stock',
      sizes: 'Sizes of {{name}}',
      // The discount pill on the photo: "10% off", "৳10 off"
      off: '{{amount}} off',
    },
    // The promise strip's cards when the tenant wrote none: the shop's own facts
    promise: {
      delivery: 'Home delivery',
      freeDelivery: 'Free delivery',
      freeDeliveryLine: 'On orders from {{amount}}',
      cod: 'Cash on Delivery',
      codLine: 'Pay the rider when your order comes',
      codAndOnline: 'Or pay online when you order',
      online: 'Pay online',
      onlineLine: 'Card or mobile banking, when you order',
      track: 'Track your order',
      trackLine: 'With the order number and your mobile number',
      hotline: 'Hotline',
    },
    // Step 29c.5: the list page (docs/step-29c-bento-pages.en.md § 3.1)
    list: {
      // The names of two navigation landmarks: the way up from a sub-category, and its kinds
      trail: 'Where you are',
      kinds: 'Kinds of {{category}}',
      noMatchTitle: 'Nothing matches these filters',
      noMatchText: 'Clear the filters to see everything here.',
      clearFilters: 'Clear the filters',
      noResultsTitle: 'Nothing found for “{{q}}”',
      noResultsText: 'Check the spelling, or try a shorter word, like “honey”.',
      emptyTitle: 'Nothing here yet',
      emptyText: 'New products come soon. Until then, look in another category.',
    },
    // Step 29c.5: the product page (§ 3.2)
    product: {
      // Before the ticking time left, "01 : 12 : 10 : 32"
      saleEndsIn: 'Sale ends in',
      addToBasket: 'Add to basket',
      orderNow: 'Order now',
      orderByPhone: 'Order by phone',
      about: 'About this product',
      related: 'You may also like',
    },
    // Step 29c.6: the cart bar and the cart drawer (docs/step-29c-bento-pages.en.md § 2.3, § 3.3).
    // Bento calls the cart a basket, as Option C does
    basket: {
      // The bar's round button, for a screen reader: what it is and how much is in it
      open_one: 'Basket, {{count}} item',
      open_other: 'Basket, {{count}} items',
      items_one: '{{count}} item',
      items_other: '{{count}} items',
      moreForFree: '{{amount}} more for free delivery',
      freeDelivery: 'Free delivery',
      checkout: 'Checkout',
      title: 'Your basket',
      close: 'Close the basket',
      outOfStock: 'Out of stock: not in the total',
      subtotal: 'Subtotal',
      deliveryLater: 'Delivery is added at checkout',
      failed: 'The prices did not load. Check the connection and try again.',
      emptyTitle: 'Your basket is empty',
      emptyText: 'Add something you like from the shop.',
      removed_one: '{{count}} item is no longer sold, so it left your basket.',
      removed_other: '{{count}} items are no longer sold, so they left your basket.',
    },
    // Step 29c.6: the checkout sheet (CLAUDE.md → Bento design → Checkout). The form's checks, its
    // errors and the coupon's lines are Classic's words (shop.checkout.*, errors.*)
    checkout: {
      title: 'Checkout',
      basket: 'Your basket',
      details: 'Your details',
      name: 'Your name',
      phone: 'Mobile number',
      // The box's prefix says the country code; a screen reader hears it with the label
      phoneHint: 'With or without +880',
      address: 'Delivery address',
      addressPlaceholder: 'House, road, area',
      area: 'Delivery area',
      payment: 'Payment',
      codLine: 'Pay the rider when your order comes',
      onlineLine: 'bKash, Nagad, a card or internet banking',
      promoPlaceholder: 'Promo code',
      apply: 'Apply',
      delivery: 'Delivery',
      placeOrder: 'Place order {{amount}}',
      placeOrderPlain: 'Place order',
      // Step 29d.6: the times of the picked area (only when it has some), and the Pay online
      // buttons' lines under their names
      time: 'Delivery time',
      full: 'Full',
      channelLines: {
        bkash: 'Pay from your bKash account',
        nagad: 'Pay from your Nagad account',
        card: 'A debit or credit card',
      },
    },
    // Step 29c.7: the flow pages in the sheet (docs/step-29c-bento-pages.en.md § 4). Their rules,
    // errors and the rest of their words are Classic's (verify.*, paid.*, order.*, track.*); these
    // are the ones Bento says in sentence case or in other words
    flow: {
      verifyTitle: 'Check your phone',
      sent: 'We sent a 6-digit code to {{phone}}.',
      confirm: 'Confirm order',
      confirmedTitle: 'Order confirmed',
      // The phone sits between two parts, in bold
      confirmedBefore: 'We’ve got your order. We’ll send updates by SMS to ',
      confirmedAfter: '.',
      // Step 34a: as confirmed.call and confirmed.none
      receivedTitle: 'Order received',
      callBefore: 'We’ve got your order. We’ll call ',
      callAfter: ' to confirm it.',
      noneBefore: 'We’ve got your order. Track it any time with its number and ',
      noneAfter: '.',
      details: 'View order details',
      trackTitle: 'Track your order',
      phone: 'Mobile number',
      orderNo: 'Order number',
      trackSubmit: 'Track order',
      notFoundText: 'The link may have a typo, or the product is no longer sold.',
    },
    // Step 29d.7: the header's right side (delivery area, language, saved items)
    header: {
      // The button before a zone is picked (decision E9)
      area: 'Delivery area',
      // Its name for a screen reader once one is: zone = "Inside Dhaka"
      areaPicked: 'Delivery area: {{zone}}',
      areaMenu: 'Where should we deliver?',
      // A zone in the menu: charge = "৳80"
      areaOption: '{{zone}} · {{charge}}',
      // The button says the other language in its own script; its name says what it does
      languageName: { en: 'English', bn: 'বাংলা' },
      languageTo: { en: 'Read this shop in English', bn: 'Read this shop in Bangla' },
      saved: 'Saved items',
      savedCount_one: 'Saved items, {{count}} saved',
      savedCount_other: 'Saved items, {{count}} saved',
    },
    // Step 29d.7: the card's heart (aria-pressed says whether it is saved)
    save: 'Save {{name}}',
    // Step 29d.7: the cart bar's amount once a delivery area is picked: amount = "৳1,320"
    withDelivery: '{{amount}} with delivery',
    // Step 29d.7: the saved items page (/saved)
    saved: {
      title: 'Saved items',
      pageTitle: 'Saved items · {{shop}}',
      onDevice: 'Kept on this device. Tap a heart to take one out.',
      loading: 'Getting your saved items…',
      emptyTitle: 'Nothing saved yet',
      emptyText: 'Tap the heart on a product to keep it here for later.',
      emptyAction: 'Shop everything',
      failed: 'Your saved items did not load. Check the connection, then try again.',
      retry: 'Try again',
    },
    // Step 29d.7 (decision E8): the footer's ways to pay, as words
    weTake: 'We take',
    cod: 'Cash on Delivery',
    payOnline: 'Pay online',
  },
  // Step 45: one line per app (CHAT_PROVIDERS), so a new app does not compile without its words
  chat: {
    telegram: 'Message us on Telegram',
  },
  footer: {
    pages: 'Shop pages',
    social: '{{shop}} on social media',
    privacy: 'Privacy Policy',
    terms: 'Terms & Condition',
    about: 'About Us',
    contact: 'Contact Us',
    copyright: '©{{year}} All rights reserved by {{shop}}',
    facebook: 'Facebook',
    instagram: 'Instagram',
    x: 'X',
    linkedin: 'LinkedIn',
  },
};
