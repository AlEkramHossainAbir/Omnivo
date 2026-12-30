import {
  type CourierProvider,
  type CourierTestProblem,
  type ErrorCode,
  type PaymentGatewayMode,
  type PaymentGatewayProvider,
  type PaymentGatewayTestProblem,
  type PayoutCsvMap,
  type ShipmentStatus,
  SHOP_SLOT_DAYS_DEFAULT,
  type ShopCourier,
  type ShopDesignId,
  type ShopCouponRule,
  type ShopOnlineChannel,
  type ShopCodCheck,
  type ShopPaymentMethod,
  type ShopPaymentStatus,
  type ShopShipmentStatus,
  type ShopTextPageSlug,
  slugFromName,
  STOREFRONT_DEFAULT_THEME,
  STOREFRONT_HERO_DEFAULT_COLORS,
  STOREFRONT_HIGHLIGHT_DEFAULT_COLOR,
  STOREFRONT_TILE_DEFAULT_COLORS,
  type StorefrontBanner,
  type StorefrontCategory,
  type StorefrontCollectionSummary,
  type StorefrontDomain,
  type StorefrontHero,
  type StorefrontImage,
  type StorefrontListing,
  type StorefrontOrder,
  type StorefrontSale,
  type StorefrontSection,
  type StorefrontSettings,
  type StorefrontTile,
  type StorefrontUpload,
} from '@omnivo/contracts';

import type { MockChat } from './storefront-chat-data';
import { mockCodCalls, mockShopDesign } from './fixtures';
import { findVariant } from './stock-data';
import type { MockPayouts } from './storefront-payout-data';
import type { WorkspaceData } from './workspace-data';

// Step 26g: what the mock keeps of the online shop, and the garments workspace's open shop. A file
// of its own with a type import only of workspace-data.ts, which makes and seeds the shop: the
// rules (storefront-data.ts) import workspace-data.ts's record(), so one file would be an import
// cycle (21c's report-schedule-seed.ts does the same).
//
// The garments workspace has Rahman Fashion, open for 12 days: Men (Polo shirts, T-shirts), Women
// (empty) and Kids; two navy polo shirts and a T-shirt in the shop, a white polo shirt as a draft
// with no photo, and two kids' styles with no stock in the Main store. The pharma workspace has
// no shop, so a test can set one up from the start and open it.
//
// Step 26h adds the shop's look: a drawn logo and the default colors, an Eid hero, and under the
// product grid a winter sale banner and three collections (one all in the shop, one partly, one
// with only the draft, so the shop hides it); Terms & Condition and About Us are written.

// The settings row, as the table keeps it: readiness and the shop's address are worked out on read
export type MockShop = Omit<StorefrontSettings, 'shopUrl' | 'readiness'>;

// Step 26h: the logo and the two colors. In the API they are columns of the settings row and share
// its version (decision 12); kept beside it here, so Shop settings' answer stays as it was, and a
// save of either one raises MockShop's version
export interface MockTheme {
  logoImageId: string | null;
  brandColor: string;
  accentColor: string;
}

export type MockCategory = Omit<StorefrontCategory, 'listingCount'>;

export interface MockListing {
  id: string;
  productId: string;
  variantId: string;
  // Step 43: the pack it sells, null = the base unit
  unitId: string | null;
  categoryId: string;
  slug: string;
  name: string;
  packSize: string;
  // Step 29b (alt_names): the second name, null = none
  altName: string | null;
  // 4 decimals, as Postgres keeps money ("299.0000"); null = the variant's sale price
  priceOverride: string | null;
  sale: StorefrontSale | null;
  badges: StorefrontListing['badges'];
  images: StorefrontImage[];
  descriptionSections: StorefrontSection[];
  seoTitle: string | null;
  seoDescription: string | null;
  publishedAt: string | null;
  version: number;
  updatedAt: string;
}

// One uploaded photo, from its upload address to the job's answer (26g.2's storefront_images row
// plus the attachment). `url` is the uploaded file itself, standing in for the job's small WebP;
// `outcome` is what the pretend job found when the file arrived, shown once readyAt has passed
export interface MockPhoto {
  id: string;
  contentType: string;
  sizeBytes: number;
  url: string | null;
  outcome:
    | { kind: 'ready'; width: number; height: number }
    | { kind: 'failed'; code: Extract<StorefrontUpload, { status: 'failed' }>['code'] }
    | null;
  // null until "complete": the attachment is still pending, and the screen sees "uploading"
  readyAt: number | null;
}

// Step 26h: a banner as storefront_banners keeps it: the pictures without their files' addresses,
// which are worked out on read (viewOf). The hero has its words and colors too
interface KeptPictures {
  desktopImage: StorefrontImage;
  phoneImage: StorefrontImage;
}
export type MockBanner = Omit<StorefrontBanner, 'desktopImage' | 'phoneImage'> & KeptPictures;
// Step 29b: the hero's tile picture is kept the same way, and may be empty
export type MockHero = Omit<StorefrontHero, 'desktopImage' | 'phoneImage' | 'tileImage'> &
  KeptPictures & { tileImage: StorefrontImage | null };

// Step 29b: a tile (storefront_banners, kind tile), its picture kept the same way
export type MockTile = Omit<StorefrontTile, 'image'> & { image: StorefrontImage | null };

// Step 29b: the spotlight's two columns of storefront_settings
export interface MockSpotlight {
  listingId: string | null;
  eyebrow: string | null;
}

// Step 29b: one design's row of storefront_design_settings as it is stored; it is read through
// the design's schema on the way out, like the API
export interface MockDesignSettings {
  settings: unknown;
  version: number;
  updatedAt: string;
}

// A collection with its listings in their order (storefront_collection_items); the counts are
// worked out on read
export type MockCollection = Omit<
  StorefrontCollectionSummary,
  'listingCount' | 'publishedCount'
> & {
  listingIds: string[];
};

// One block of the home page, in storefront_home_blocks' order: what it shows, by id
export interface MockHomeBlock {
  kind: 'banner' | 'collection';
  id: string;
}

// A written text page (storefront_pages). A page not written has no entry
export interface MockPage {
  sections: StorefrontSection[];
  version: number;
  updatedAt: string;
}

// Step 27b: a shop order as the ERP keeps it: 27a's storefront_orders row with its lines, and the
// four documents 27b links to it. The mock never has a pending one: an order waiting for its phone
// code is the shopper's (apps/shop), and the ERP never lists it. Each line keeps the listing's copy
// as the shopper saw it (name, pack size, photo, price); the timeline is kept as it grows, the
// shape the page reads (the API works it out from the row's *_at columns)
export interface MockShopOrderLine {
  position: number;
  listingId: string;
  name: string;
  packSize: string;
  // Step 46: the product's country on that day
  originCountry: string | null;
  image: StorefrontImage | null;
  productId: string;
  variantId: string;
  quantity: number;
  unitPrice: string;
  lineTotal: string;
}

export interface MockShopOrder {
  id: string;
  orderNo: string;
  status: StorefrontOrder['status'];
  history: StorefrontOrder['history'];
  customerName: string;
  // 11 digits, as the shop's checkout keeps it (01711223344)
  phone: string;
  address: string;
  zoneName: string;
  paymentMethod: ShopPaymentMethod;
  lines: MockShopOrderLine[];
  subtotal: string;
  discount: string;
  couponCode: string | null;
  deliveryCharge: string;
  total: string;
  // The warehouse the stock is held in (27a copied the shop's onto each hold)
  warehouseId: string;
  cancelReason: string | null;
  salesOrderId: string | null;
  deliveryId: string | null;
  invoiceId: string | null;
  salesReturnId: string | null;
  documentError: ErrorCode | null;
  // Step 27d: the order's visits to the payment page, oldest first (27d.2's storefront_payments).
  // Empty for a Cash on Delivery order that never tried to pay online
  payments: MockShopPayment[];
  // Step 28a: the order's parcels, oldest first (28a.2's storefront_shipments)
  shipments: MockShipment[];
  // Step 34a: how it was checked when it was placed (null: paid online), and the call
  codCheck: ShopCodCheck | null;
  calledAt: string | null;
  calledBy: string | null;
  // Step 29d.5: the slot the shopper picked, with `late` worked out as the API's erpSlotOf() does
  deliverySlot: StorefrontOrder['deliverySlot'];
  version: number;
  updatedAt: string;
}

// Step 27d: one try, as the API's row keeps it. The receipt is kept by id, like the order's other
// documents, and looked up on read
export interface MockShopPayment {
  id: string;
  tranId: string;
  status: ShopPaymentStatus;
  amount: string;
  startedAt: string;
  settledAt: string | null;
  cardType: string | null;
  bankTranId: string | null;
  storeAmount: string | null;
  receiptId: string | null;
  receiptError: ErrorCode | null;
  // Step 29d.5: the Pay online button the shopper tapped (storefront_payments.channel)
  channel: ShopOnlineChannel | null;
}

// Step 27d: the shop's SSLCommerz account, as the API's storefront_payment_gateways row keeps it.
// The mock keeps the password in plain text: it has no key to seal it with, and it never answers it
// (storefront-payment-data.ts → toGateway)
export interface MockGateway {
  provider: PaymentGatewayProvider;
  storeId: string;
  mode: PaymentGatewayMode;
  password: string;
  moneyAccountId: string;
  feeAccountId: string;
  lastTest: { at: string; problem: PaymentGatewayTestProblem | null } | null;
  version: number;
  updatedAt: string;
}

// Step 28a: a courier account, as the API's courier_accounts row keeps it. The mock keeps the keys
// in plain text, as it keeps the gateway's password: it has no key to seal them with, and it never
// answers them (storefront-shipping-data.ts → toCourierAccount). Step 28b: the webhook token too,
// in plain text where the API keeps only its hash: the mock's webhook (handlers.ts) compares the
// token a test posts with, and the page still sees only whether there is one
export interface MockCourierAccount {
  id: string;
  provider: CourierProvider;
  name: string;
  courier: ShopCourier;
  // null for a manual account
  keys: { apiKey: string; secretKey: string } | null;
  // null for a manual account
  webhookToken: string | null;
  // Step 39: the Steadfast panel's sign-in for the phone check (null = none). Never answered
  panelLogin: { email: string; password: string } | null;
  // Step 28b: where the rider's cash goes, and where the courier's charges will (null = none)
  codAccountId: string | null;
  chargeAccountId: string | null;
  isDefault: boolean;
  archivedAt: string | null;
  lastWebhookAt: string | null;
  lastTest: { at: string; problem: CourierTestProblem | null } | null;
  // Step 28c: the payout file's columns, saved by the first file matched with a map (decision 11)
  payoutCsvMap: PayoutCsvMap | null;
  version: number;
  updatedAt: string;
}

// Step 28a: one parcel, as the API's storefront_shipments row keeps it, with its steps. A parcel in
// `booking` has bookUntil: when the pretend worker answers (storefront-shipping-data.ts)
export interface MockShipment {
  id: string;
  accountId: string;
  parcelNo: number;
  invoice: string;
  courier: ShopCourier;
  status: ShipmentStatus;
  consignmentId: string | null;
  trackingCode: string | null;
  codAmount: string;
  bookedAt: string | null;
  attempts: number;
  error: ErrorCode | null;
  errorDetail: string | null;
  events: { status: ShopShipmentStatus; at: string; note: string | null }[];
  lastSyncedAt: string | null;
  bookUntil: string | null;
  // Step 28b: what the rider collected and the courier's charge, as its notice said or a member
  // typed at Delivered; the COD receipt made for it (looked up by id, like the order's documents),
  // or why it could not be made
  collectedAmount: string | null;
  courierCharge: string | null;
  receiptId: string | null;
  receiptError: ErrorCode | null;
  // Step 28c: the posted payout that paid it out (storefront-payout-data.ts); null again when it is
  // voided
  payoutId: string | null;
}

// Step 27c: a coupon as the table keeps it (storefront-coupon-data.ts has the rules). The mock has
// no shop checkout, so the orders that have a code are not real orders here:
// - used: how many orders hold a use now (the API counts them with storefront_coupon_uses())
// - codeLocked: an order has had the code (the API's first_ordered_at)
export interface MockCoupon extends ShopCouponRule {
  id: string;
  used: number;
  codeLocked: boolean;
  archivedAt: string | null;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface MockStorefront {
  shop: MockShop | null;
  categories: MockCategory[];
  listings: MockListing[];
  // storefront_kept_listings: a deleted listing's photos and description, by `variant id|unit id`
  keptListings: Map<string, Pick<MockListing, 'images' | 'descriptionSections'>>;
  photos: Map<string, MockPhoto>;
  // Step 26h
  theme: MockTheme;
  hero: MockHero | null;
  banners: MockBanner[];
  collections: MockCollection[];
  home: MockHomeBlock[];
  pages: Map<ShopTextPageSlug, MockPage>;
  // Step 29b: the tiles oldest first, the spotlight, and each design's own options
  tiles: MockTile[];
  spotlight: MockSpotlight;
  designSettings: Map<ShopDesignId, MockDesignSettings>;
  // Step 27b: the shop's confirmed orders, newest first (storefront-order-data.ts)
  orders: MockShopOrder[];
  // Step 27c: the shop's coupons, archived ones too, in the order they were made
  coupons: MockCoupon[];
  // Step 27d: null until the Online payment card is saved the first time
  gateway: MockGateway | null;
  // Step 28a: the shop's courier accounts, archived ones too, in the order they were made
  couriers: MockCourierAccount[];
  // Step 28c: the couriers' payouts (storefront-payout-data.ts)
  payouts: MockPayouts;
  // Step 29f.6: the shop's own domain, null until one is added (storefront-domain-data.ts)
  domain: StorefrontDomain | null;
  // Step 44a: the Telegram bot and its chats (storefront-chat-data.ts)
  chat: MockChat;
}

export function emptyStorefront(): MockStorefront {
  return {
    shop: null,
    categories: [],
    listings: [],
    keptListings: new Map(),
    photos: new Map(),
    // The table's defaults: the Figma colors and no logo (the Omnivo mark)
    theme: { logoImageId: null, ...STOREFRONT_DEFAULT_THEME },
    hero: null,
    banners: [],
    collections: [],
    home: [],
    pages: new Map(),
    tiles: [],
    spotlight: { listingId: null, eyebrow: null },
    designSettings: new Map(),
    orders: [],
    coupons: [],
    gateway: null,
    couriers: [],
    payouts: { items: [], counter: 0 },
    domain: null,
    chat: { channel: null, conversations: [] },
  };
}

// A drawn packshot for a seeded photo: the garment's colour behind its name. A data: address, so it
// needs no file and no network; an uploaded photo has the file itself
function packshot(label: string, colour: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="600" viewBox="0 0 600 600"><rect width="600" height="600" fill="#F1F3F6"/><path d="M210 140l-90 50 40 90 40-20v220h200V260l40 20 40-90-90-50c-10 30-40 50-90 50s-80-20-90-50z" fill="${colour}"/><text x="300" y="560" font-family="sans-serif" font-size="30" text-anchor="middle" fill="#475467">${label}</text></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

// What a listing without a known photo shows (a seeded listing's photo is always known)
export const PLACEHOLDER = packshot('', '#D0D5DD');

// A drawn picture kept like an uploaded one that the job has prepared
function seedPicture(
  data: WorkspaceData,
  url: string,
  size: { width: number; height: number },
  alt: string,
): StorefrontImage {
  const id = crypto.randomUUID();
  data.storefront.photos.set(id, {
    id,
    contentType: 'image/svg+xml',
    sizeBytes: 0,
    url,
    outcome: { kind: 'ready', ...size },
    readyAt: 0,
  });
  return { id, alt };
}

// Step 27b: exported for the shop orders' two extra listings (storefront-order-data.ts)
export function seedPhoto(
  data: WorkspaceData,
  label: string,
  colour: string,
  alt: string,
): StorefrontImage {
  return seedPicture(data, packshot(label, colour), { width: 600, height: 600 }, alt);
}

// Step 26h: a drawn banner picture, its words in it like a real sale banner, so a test can see
// which picture is where. Plain shapes, no photo: the mock needs no file
function drawnBanner(
  size: { width: number; height: number },
  background: string,
  words: string,
  ink: string,
): string {
  const { width, height } = size;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${String(width)}" height="${String(height)}" viewBox="0 0 ${String(width)} ${String(height)}"><rect width="${String(width)}" height="${String(height)}" fill="${background}"/><circle cx="${String(width * 0.78)}" cy="${String(height / 2)}" r="${String(height * 0.32)}" fill="${ink}" opacity=".18"/><text x="${String(width * 0.06)}" y="${String(height * 0.58)}" font-family="sans-serif" font-weight="700" font-size="${String(Math.round(height * 0.16))}" fill="${ink}">${words}</text></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

// The shop's own mark, drawn: two letters in the brand color on cream, so it shows on the brand
// colored header and on the white footer alike
function drawnLogo(): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400" viewBox="0 0 400 400"><rect width="400" height="400" rx="80" fill="#F4F5EC"/><text x="200" y="250" font-family="sans-serif" font-weight="700" font-size="150" text-anchor="middle" fill="${STOREFRONT_DEFAULT_THEME.brandColor}">RF</text></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

function daysAgo(days: number): string {
  return new Date(Date.now() - days * 24 * 60 * 60_000).toISOString();
}

const POLO_SECTIONS: StorefrontSection[] = [
  {
    heading: 'Fabric',
    body: '- 100% combed cotton pique, 220 GSM\n- Knitted and dyed at our Gazipur factory',
  },
  {
    heading: 'Care',
    body: 'Machine wash cold with like colours. Do not bleach. **Iron on the reverse.**',
  },
];

export function seedStorefront(data: WorkspaceData, garments: boolean): void {
  if (!garments) return;
  const main = data.stock.warehouses.find((place) => place.code === 'MAIN');
  // Step 27d: Cash on Delivery only. Pay online needs the Online payment card saved first (the API
  // refuses it otherwise, storefront_online_not_ready), and a new shop has not connected SSLCommerz
  // yet. The shop orders' seed connects it (storefront-payment-data.ts → seedGateway), because its
  // orders were paid online
  const payments: ShopPaymentMethod[] = ['cod'];
  const logo = seedPicture(data, drawnLogo(), { width: 400, height: 400 }, 'Rahman Fashion logo');
  // Step 29d.5: a Bento shop has its extras saved (three buttons, two delivery times inside Dhaka:
  // the evening one closes two hours before and takes 40 orders a day); a Classic one has none, as
  // every shop before 29d
  const bento = mockShopDesign() === 'bento';
  data.storefront.shop = {
    subdomain: 'rahman-fashion',
    name: 'Rahman Fashion',
    language: 'en',
    hotline: '09612-345678',
    address: 'House 42, Road 11, Banani, Dhaka 1213',
    // Step 36b: none, as in most shops
    seoDescription: null,
    facebookUrl: 'https://facebook.com/rahmanfashion',
    instagramUrl: 'https://instagram.com/rahmanfashion',
    xUrl: null,
    linkedinUrl: null,
    defaultWarehouseId: main?.id ?? null,
    deliveryZones: [
      { id: 'zone-1a2b3c4d', name: 'Inside Dhaka', charge: '80.0000' },
      { id: 'zone-5e6f7a8b', name: 'Outside Dhaka', charge: '120.0000' },
    ],
    freeDeliveryFrom: '2000.0000',
    minimumOrder: null,
    paymentMethods: payments,
    deliveryVariantId: null,
    codCheck: mockCodCalls() ? 'call' : 'sms_code',
    accountsOn: false,
    onlineChannels: bento ? ['bkash', 'nagad', 'card'] : [],
    deliverySlots: bento
      ? [
          {
            id: 'slot-0a1b2c3d',
            from: '10:00',
            to: '12:00',
            zoneIds: ['zone-1a2b3c4d'],
            cutoffMinutes: 60,
            capacity: null,
          },
          {
            id: 'slot-4e5f6a7b',
            from: '18:00',
            to: '20:00',
            zoneIds: ['zone-1a2b3c4d'],
            cutoffMinutes: 120,
            capacity: 40,
          },
        ]
      : [],
    slotDays: SHOP_SLOT_DAYS_DEFAULT,
    secondLanguageOn: false,
    launchedAt: daysAgo(12),
    // Step 29a: the demo shop draws Classic, like every shop until it picks another design.
    // Step 29b: a test of the design editors asks for Bento (fixtures.ts → MOCK_SHOP_DESIGN_KEY)
    design: mockShopDesign(),
    version: 4,
    updatedAt: daysAgo(3),
  };
  data.storefront.theme = { logoImageId: logo.id, ...STOREFRONT_DEFAULT_THEME };

  const category = (
    name: string,
    slug: string,
    position: number,
    parentId: string | null = null,
  ) => {
    const item: MockCategory = {
      id: crypto.randomUUID(),
      parentId,
      slug,
      name,
      position,
      altName: null,
      icon: null,
      tint: null,
      // Step 32: no link yet, so a bulk "Add to shop" goes by the name
      productCategoryId: null,
      version: 1,
      updatedAt: daysAgo(12),
    };
    data.storefront.categories.push(item);
    return item;
  };
  // Men holds two categories (it cannot be deleted); Kids holds listings (nor can it); Women is
  // empty, the one a test can delete
  const men = category('Men', 'men', 1);
  const polos = category('Polo shirts', 'polo-shirts', 1, men.id);
  const tees = category('T-shirts', 't-shirts', 2, men.id);
  category('Women', 'women', 2);
  const kids = category('Kids', 'kids', 3);
  // Step 29b: one of each design-only value, whatever the shop's design. Classic shows no box for
  // them, so its tests see nothing new, and a save there must send them back unchanged (the
  // design e2e test checks the bodies); Bento's editors start from them
  kids.altName = 'বাচ্চাদের';
  kids.icon = 'clothes';
  kids.tint = 'mint';

  const byCode = (code: string) => data.catalog.products.find((product) => product.code === code);
  const polo = byCode('ST-118');
  const tee = byCode('P-00001');
  const listing = (
    variantId: string | undefined,
    fields: Partial<MockListing> & Pick<MockListing, 'name' | 'slug' | 'categoryId'>,
    minutesAgo: number,
  ) => {
    const found = variantId === undefined ? undefined : findVariant(data, variantId);
    if (!found) return;
    data.storefront.listings.push({
      id: crypto.randomUUID(),
      productId: found.product.id,
      variantId: found.variant.id,
      unitId: null,
      packSize: '',
      altName: null,
      priceOverride: null,
      sale: null,
      badges: [],
      images: [],
      descriptionSections: [],
      seoTitle: null,
      seoDescription: null,
      publishedAt: daysAgo(12),
      version: 3,
      updatedAt: new Date(Date.now() - minutesAgo * 60_000).toISOString(),
      ...fields,
    });
  };
  // The polo's variant of a size and a colour (its options are Size, then Colour)
  const poloIn = (size: string, colour: string) =>
    polo?.variants.find((item) => item.optionValues.join('|') === `${size}|${colour}`)?.id;
  listing(
    poloIn('M', 'Navy blue'),
    {
      name: 'Pique polo shirt · Navy blue · M',
      slug: 'pique-polo-navy-m',
      categoryId: polos.id,
      packSize: 'Size M',
      sale: { kind: 'percent', value: '10', startsAt: null, endsAt: null },
      badges: ['most_picked'],
      images: [
        seedPhoto(data, 'Pique polo · Navy', '#1F2A44', 'Navy blue pique polo shirt, front'),
        seedPhoto(data, 'Pique polo · Back', '#1F2A44', 'Navy blue pique polo shirt, back'),
      ],
      descriptionSections: POLO_SECTIONS,
    },
    20,
  );
  listing(
    poloIn('L', 'Navy blue'),
    {
      name: 'Pique polo shirt · Navy blue · L',
      slug: 'pique-polo-navy-l',
      categoryId: polos.id,
      packSize: 'Size L',
      images: [seedPhoto(data, 'Pique polo · Navy', '#1F2A44', 'Navy blue pique polo shirt')],
      descriptionSections: POLO_SECTIONS,
    },
    45,
  );
  // A draft with no photo yet: it cannot be shown until one is added
  listing(
    poloIn('M', 'White'),
    {
      name: 'Pique polo shirt · White · M',
      slug: 'pique-polo-white-m',
      categoryId: polos.id,
      packSize: 'Size M',
      publishedAt: null,
      version: 1,
    },
    5,
  );
  listing(
    tee?.variants[0]?.id,
    {
      name: 'Basic crew-neck T-shirt',
      slug: 'basic-crew-neck-t-shirt',
      categoryId: tees.id,
      packSize: '160 GSM cotton',
      priceOverride: '299.0000',
      // Step 29b: a second name and an extra badge, both Bento's only
      altName: 'বেসিক টি-শার্ট',
      badges: ['new', 'seasonal'],
      images: [seedPhoto(data, 'Crew-neck T-shirt', '#8A94A6', 'Grey crew-neck T-shirt')],
    },
    90,
  );
  // Two kids' styles with no stock in the Main store: "Out of stock" in the catalog
  for (const [code, colour, minutes] of [
    ['ST-20003', '#B25E09', 120],
    ['ST-20007', '#0A7A4B', 150],
  ] as const) {
    const product = byCode(code);
    if (!product) continue;
    listing(
      product.variants[0]?.id,
      {
        name: product.name,
        slug: slugFromName(product.name),
        categoryId: kids.id,
        images: [seedPhoto(data, product.name, colour, product.name)],
      },
      minutes,
    );
  }

  seedAppearance(data, { polos: polos.slug, kids: kids.id });
}

// Step 26h: the hero, the blocks under the product grid and two written pages
function seedAppearance(data: WorkspaceData, place: { polos: string; kids: string }): void {
  const store = data.storefront;
  const desktop = { width: 1400, height: 560 };
  const phone = { width: 1080, height: 660 };
  store.hero = {
    id: crypto.randomUUID(),
    layout: 'panel',
    href: `/c/${place.polos}`,
    headline: 'Eid collection: 20% off polo shirts',
    line: 'Combed cotton pique, knitted in Gazipur.',
    eyebrow: 'Eid offer',
    buttonLabel: 'Shop polo shirts',
    desktopImage: seedPicture(
      data,
      drawnBanner(desktop, '#EEE0D8', 'Polo shirts', '#54260A'),
      desktop,
      'Navy and white pique polo shirts on a rail',
    ),
    phoneImage: seedPicture(
      data,
      // No words: the phone hero writes its headline over the picture
      drawnBanner(phone, '#54260A', '', '#EEE0D8'),
      phone,
      'A navy pique polo shirt, folded',
    ),
    ...STOREFRONT_HERO_DEFAULT_COLORS,
    // Step 29b: what a tile layout draws (seeded on every design, see the categories)
    headlineHighlight: '20% off',
    highlightColor: STOREFRONT_HIGHLIGHT_DEFAULT_COLOR,
    tileImage: null,
    version: 2,
    updatedAt: daysAgo(5),
  };

  const wide = { width: 2560, height: 560 };
  const narrow = { width: 1080, height: 420 };
  const sale: MockBanner = {
    id: crypto.randomUUID(),
    href: '/c/all?offer=1',
    desktopImage: seedPicture(
      data,
      drawnBanner(wide, '#1F2A44', 'WINTER SALE · UP TO 30% OFF', '#FFFFFF'),
      wide,
      'Winter sale, up to 30% off',
    ),
    phoneImage: seedPicture(
      data,
      drawnBanner(narrow, '#1F2A44', 'UP TO 30% OFF', '#FFFFFF'),
      narrow,
      'Winter sale, up to 30% off',
    ),
    version: 1,
    updatedAt: daysAgo(4),
  };
  store.banners.push(sale);

  // The listings by their link name; a seed that lost one leaves it out
  const ids = (...slugsWanted: string[]) =>
    slugsWanted.flatMap((slug) => {
      const found = store.listings.find((listing) => listing.slug === slug);
      return found === undefined ? [] : [found.id];
    });
  const kids = store.listings.filter((listing) => listing.categoryId === place.kids);
  const collection = (title: string, icon: 'fire' | null, listingIds: string[]) => {
    const item: MockCollection = {
      id: crypto.randomUUID(),
      title,
      subtitle: null,
      icon,
      listingIds,
      version: 1,
      updatedAt: daysAgo(4),
    };
    store.collections.push(item);
    return item;
  };
  // All three in the shop; the kids' styles are in the shop too, out of stock; the last one holds
  // only the draft, so the shop hides it and the Home page card says so
  const trending = collection(
    'Hot & Trending Right Now',
    'fire',
    ids('pique-polo-navy-m', 'basic-crew-neck-t-shirt', 'pique-polo-navy-l'),
  );
  const forKids = collection(
    'For the kids',
    null,
    kids.map((listing) => listing.id),
  );
  const coming = collection('Coming soon', null, ids('pique-polo-white-m'));
  // Step 29b: a subtitle, one tile and the spotlight (seeded on every design, see the categories)
  forKids.subtitle = 'Ready for Eid';
  store.tiles.push({
    id: crypto.randomUUID(),
    href: '/c/all?offer=1',
    eyebrow: 'This week',
    headline: 'Winter week',
    ...STOREFRONT_TILE_DEFAULT_COLORS,
    image: null,
    version: 1,
    updatedAt: daysAgo(4),
  });
  store.spotlight = { listingId: ids('pique-polo-navy-m')[0] ?? null, eyebrow: 'Eid pick' };
  store.home = [
    { kind: 'collection', id: trending.id },
    { kind: 'banner', id: sale.id },
    { kind: 'collection', id: forKids.id },
    { kind: 'collection', id: coming.id },
  ];

  store.pages.set('terms', {
    sections: [
      {
        heading: 'Delivery',
        body: '- Inside Dhaka in 2 days, ৳80\n- Outside Dhaka in 3 to 5 days, ৳120\n- Free on orders over ৳2,000',
      },
      {
        heading: 'Returns',
        body: 'Unworn items with their tags come back within **7 days**. Keep the order number.',
      },
    ],
    version: 1,
    updatedAt: daysAgo(10),
  });
  store.pages.set('about', {
    sections: [
      {
        heading: 'Who we are',
        body: 'Rahman Fashion knits, dyes and sews its own shirts at its Gazipur factory since 2009.',
      },
    ],
    version: 1,
    updatedAt: daysAgo(10),
  });
}
