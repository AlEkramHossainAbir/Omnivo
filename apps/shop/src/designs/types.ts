import type {
  PublicShop,
  ShopCategory,
  ShopCheckoutSettings,
  ShopCodeWait,
  ShopHome,
  ShopListingPage,
  ShopListingQuery,
  ShopOrder,
  ShopPaymentWait,
  ShopProduct,
  ShopShipment,
  ShopListing,
  ShopTextPage,
  ShopTracking,
} from '@omnivo/contracts';

import type { ShopTestTracking } from '../data/types';
import type { CheckoutContact } from '../lib/contact';
import type { ShopLocale } from '../lib/locale';
import type { PaymentWaitWordKey } from '../lib/payment-wait-element';
import type { ProductShare } from '../lib/product-share';
import type { JsonLd } from '../lib/structured-data';
import type { VerifyWordKey } from '../lib/verify-code-element';

// Step 29a: what each part of a page receives, whatever the shop's design
// (docs/step-29-storefront-designs.en.md). The page files in src/pages load the data once and pass
// it through a dispatcher in this folder, which draws the shop's design. Each design's part declares
// `type Props = <one of these>`, so a design can never be handed less than the page loaded, and a
// page can never forget a prop one design needs.

// The frame of every page. A page passes the shop and its locale, worked out once in the page
export interface LayoutProps {
  shop: PublicShop;
  locale: ShopLocale;
  title: string;
  // Step 26f.5: the page's line for search engines and link previews (product.seo.description).
  // An empty one is left out: it would say nothing, and without the tag a search engine writes its
  // own line from the page's text
  description?: string;
  // Step 29b.6: the whole address (https://…) search engines should keep for this page. Only the
  // product page of a design with size chips sends one: each size has its own page, and they point
  // to the product's first one (decision 2). Left out, the layout uses the page's own path without
  // its query string (step 36).
  // `| undefined` because exactOptionalPropertyTypes is on: the product page passes the value it
  // worked out, which is undefined for a Classic shop, rather than leaving the attribute out
  canonical?: string | undefined;
  // What Facebook, WhatsApp and the like draw for a link to this page (components/ShareTags.astro).
  // Only the product page sends it; without it the page's <head> has no share tags
  share?: ProductShare | undefined;
  // Step 36: the page's schema.org data (lib/structured-data.ts, drawn by components/JsonLd.astro).
  // Left out: none. `| undefined` for the category page, which sends none on a search
  jsonLd?: JsonLd[] | undefined;
  // Step 26d.3: the words of the search on screen, which the header's box shows again
  search?: string | null;
  // Step 26d.4: every category, for the category drawer. Required, not fetched here: the layout
  // stays free of the data source, and most pages have the list already (the filter row, the
  // product's trail). A page that forgets it fails the type check instead of drawing an empty drawer
  categories: ShopCategory[];
  // The slug of the list on screen ('all' on /c/all), so the drawer marks it and opens its group.
  // Left out on a page that is not a category's list
  currentList?: string | null;
}

// The home page inside the frame
export interface HomeBodyProps {
  shop: PublicShop;
  locale: ShopLocale;
  categories: ShopCategory[];
  home: ShopHome;
  // The filter row works from the defaults on the home page, so every chip leads to /c/all
  query: ShopListingQuery;
  // Step 29c.4: loaded only when the design asks for them (designs/needs.ts): Bento's promise strip
  // says the shop's facts with them. null on every Classic page
  checkout: ShopCheckoutSettings | null;
}

// A category's list, /c/all and a search, inside the frame
export interface ListBodyProps {
  shop: PublicShop;
  locale: ShopLocale;
  title: string;
  query: ShopListingQuery;
  page: ShopListingPage;
  categories: ShopCategory[];
  // Step 29c.5: the list's category, null on /c/all and /search. Bento's list draws its second
  // name, its trail and its sub-categories with it (Classic's finds what it needs in `query`)
  category: ShopCategory | null;
}

// Step 29c.5: one page of cards and its "Load more", drawn by the list page and by the partial that
// "Load more" fetches (designs/ListGrid.astro). The categories give Bento's cards their tints
export interface ListGridProps {
  shop: PublicShop;
  locale: ShopLocale;
  query: ShopListingQuery;
  page: ShopListingPage;
  categories: ShopCategory[];
}

// One product's page inside the frame
export interface ProductBodyProps {
  shop: PublicShop;
  locale: ShopLocale;
  product: ShopProduct;
  related: ShopListing[];
  // The product's own category, for "Load More" under the related row. Missing when the category
  // was taken away between the two reads
  category: ShopCategory | undefined;
  // Step 29c.5: every category. Bento's page draws the rail with the product's top category chosen,
  // and gives the photo and the related cards their tints
  categories: ShopCategory[];
  // The end of a sale still running, else null: worked out once in the page, so every part agrees
  // on "now"
  saleUntil: Date | null;
}

// Step 29c.6: the checkout's body (designs/CheckoutBody.astro). The cart is in the browser, so the
// page passes only what the island needs before its first quote: the zones, the payment methods
// and the amounts the page explains
export interface CheckoutBodyProps {
  shop: PublicShop;
  locale: ShopLocale;
  settings: ShopCheckoutSettings;
  // Step 29d.7: the delivery area the header's cookie names among settings.zones, null when none
  // (or the design has no delivery area button). Only a design that draws the button reads it
  zoneId: string | null;
  // Step 35a: the signed-in shopper's saved addresses, the first one to start with. Empty for a guest
  contacts: CheckoutContact[];
}

// Step 29c.7: the flow pages (docs/step-29c-bento-pages.en.md § 4). Each page still finds its order
// by its cookie, its token or its form, exactly as before; it passes what it found to a dispatcher
// in this folder, and the shop's design draws it. The words the pages' elements read
// (lib/verify-code-element.ts, lib/payment-wait-element.ts) are built once in the page, so both
// designs say the same things; a design may only restyle one (Bento's "Confirm order")

// /checkout/verify: the order that waits for its phone code
export interface VerifyBodyProps {
  shop: PublicShop;
  locale: ShopLocale;
  wait: ShopCodeWait;
  // The mock's code, shown on the page because it sends no SMS (ShopSource.testCode)
  testCode: string | null;
  words: Record<VerifyWordKey, string>;
}

// /checkout/paid: where an online order's payment is
export interface PaidBodyProps {
  shop: PublicShop;
  locale: ShopLocale;
  wait: ShopPaymentWait;
  words: Record<PaymentWaitWordKey, string>;
}

// /order/<no>: one order of this browser's. Step 35a: /account/orders/<no> too, one of the signed-in
// shopper's. An order they added by its number and phone has no name, phone or address (decision
// A2), and the body leaves those lines out. The slot is what the page offers under it
export interface OrderBodyProps {
  shop: PublicShop;
  locale: ShopLocale;
  order: Omit<ShopOrder, 'name' | 'phone' | 'address'> & {
    name: string | null;
    phone: string | null;
    address: string | null;
  };
  // Only the account's page has them; left out, the page draws no parcels, as before
  shipments?: ShopShipment[];
}

// /t/<token>: a tracking link, or null for one that does not work (the page answers 404 then)
export interface TrackingLinkBodyProps {
  shop: PublicShop;
  locale: ShopLocale;
  tracking: ShopTracking | null;
}

// One box of the /track form, worked out by the page from its answer (src/server/track.ts, which
// only the page may import): what the shopper typed, and the first thing to fix in it
export interface TrackField {
  name: 'phone' | 'orderNo';
  label: string;
  placeholder: string;
  value: string;
  // The words of the first error code of the box, or null
  error: string | null;
  // The first box with an error takes the focus when the page opens
  autofocus: boolean;
  // The keyboard and autofill attributes of the box (type, inputmode, autocomplete…)
  attributes: Readonly<Record<string, string>>;
}

// /track: the form, or the order it found
export interface TrackBodyProps {
  shop: PublicShop;
  locale: ShopLocale;
  // The order the form found, else null (the form is drawn, with `fields` and `refusal`)
  found: ShopTracking | null;
  fields: readonly TrackField[];
  // "No order has this number and mobile number", "Too many tries…": about both boxes
  refusal: string | null;
  // The mock's demo orders, shown because it sends no SMS (ShopSource.testTracking)
  testTracking: readonly ShopTestTracking[] | null;
}

// /pages/<slug>: one of the four text pages
export interface TextPageBodyProps {
  shop: PublicShop;
  locale: ShopLocale;
  page: ShopTextPage;
  // The footer's word for the page, which is its title
  title: string;
  // "Last updated 1 Nov 2026", or null for a page with no date
  updated: string | null;
}

// Page not found. The categories give Bento's rail, so a shopper can go on at once
export interface NotFoundBodyProps {
  shop: PublicShop;
  locale: ShopLocale;
  categories: ShopCategory[];
}

// Step 29d.7 (wishlist): /saved. The page has no data of its own: the list is on the device, and the
// body's script asks /saved/cards for its cards (SavedCards below)
export interface SavedBodyProps {
  shop: PublicShop;
  locale: ShopLocale;
  categories: ShopCategory[];
}

// The cards the saved page's script fetches, in the order asked
export interface SavedCardsProps {
  shop: PublicShop;
  locale: ShopLocale;
  categories: ShopCategory[];
  listings: ShopListing[];
}
