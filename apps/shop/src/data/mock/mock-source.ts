import {
  addressKey,
  designHas,
  SHOP_TRACK_TRIES,
  SHOP_TRACK_WINDOW_MINUTES,
  type ShopCodCheck,
  shopDesignIdOf,
  shopDesignOf,
  type ShopHome,
  type ShopListing,
  type ShopSitemap,
} from '@omnivo/contracts';

import { ShopPreviewEndedError } from '../api/shop-api';
import type { ShopSource } from '../types';
import { createMockAccounts } from './accounts';
import { bentoCategories, bentoHome, bentoListings, bentoProductPage, withAltName } from './bento';
import { listListings, type BrowseContext } from './browse';
import {
  type MockCheckout,
  mockCheckoutAnswer,
  mockCheckoutFor,
  mockCheckoutSettings,
  mockCoupons,
  mockSavedSlots,
} from './checkout';
import { withMockCountry } from './countries';
import { mockDemoOrders } from './demo-orders';
import { mockOpenPreview, mockPreviewDesign } from './design-preview';
import { mockHomeOf } from './home';
import { createOrderBook, MOCK_CODE, type MockDemoOrder } from './orders';
import { mockTextPages } from './pages';
import { mockCatalog, mockGrouping, mockProductPage, mockSkus } from './products';
import { quoteCart, type QuoteContext } from './quote';
import { createRateLimiter } from './rate-limit';
import { mockCategories, mockShop } from './shop';

// Step 26c: everything the mock prices a cart with, at one moment. Exported for the tests, which
// price carts without a source. Step 27c: `used` counts a code's orders; a test without an order
// book has none
export function mockQuoteContext(
  now: Date,
  used: (code: string) => number = () => 0,
): QuoteContext {
  return {
    catalog: mockCatalog,
    settings: mockCheckoutSettings,
    coupons: mockCoupons,
    used,
    timeZone: mockShop.timeZone,
    now,
  };
}

// Step 26d: what the category and search pages read. Exported for the tests, like the quote's
export const mockBrowseContext: BrowseContext = {
  catalog: mockCatalog,
  categories: mockCategories,
  skus: mockSkus,
  // Step 29b.6
  grouping: mockGrouping,
};

// Step 36: one fixed date for every listing, not now(), so a test can expect the exact <lastmod>
export const MOCK_SITEMAP_UPDATED_AT = '2026-11-01T00:00:00.000Z';

// Step 36: the sitemap's products, as the API answers them: every listing of the catalog, or, for a
// design with size chips (`oneSizePerProduct`), only each product's first size, the one the
// product's page names as its canonical (options[0]). Exported for the tests
export function mockSitemap(oneSizePerProduct: boolean): ShopSitemap {
  const listings = oneSizePerProduct
    ? mockCatalog.filter((listing) => mockGrouping.siblingsOf(listing)[0]?.id === listing.id)
    : mockCatalog;
  return {
    listings: listings.map((listing) => ({
      slug: listing.slug,
      updatedAt: MOCK_SITEMAP_UPDATED_AT,
    })),
  };
}

// Step 46: every card of the home page, the grid's and the collections'
function homeMade(home: ShopHome, made: (listing: ShopListing) => ShopListing): ShopHome {
  return {
    ...home,
    featured: home.featured.map(made),
    blocks: home.blocks.map((block) =>
      block.kind === 'collection'
        ? {
            ...block,
            collection: { ...block.collection, listings: block.collection.listings.map(made) },
          }
        : block,
    ),
  };
}

// Step 26c: a mock source with its own order book and clock. The shop uses one (mockSource below);
// a test makes its own, so its orders and its time are its own and no test sees another's orders.
// Step 26e: `demo` are the orders its book starts with. A test passes them only when it tracks
// orders, so the checkout's tests still get W-000001 for their first order.
// Step 29d.6: `checkout` is what its checkout offers and its order book checks: Classic's by
// default (no buttons, no times); designedMockSource() gives a Bento shop its own, and a test of a
// full slot passes slots with a capacity
// Step 46: `countries` puts a country on some products (countries.ts). In here and not in a wrapper
// like withMockChats: the search, the quote and the orders read the catalog itself, so a badge added
// to the answers afterwards would be on the cards and missing from the cart
export function createMockSource(
  now: () => Date = () => new Date(),
  demo: readonly MockDemoOrder[] = [],
  checkout: MockCheckout = mockCheckoutFor('classic'),
  countries = false,
): ShopSource {
  const orders = createOrderBook(now, demo);
  const made = <T extends ShopListing>(listing: T): T =>
    countries ? withMockCountry(listing) : listing;
  const catalog = mockCatalog.map(made);
  const browse: BrowseContext = { ...mockBrowseContext, catalog };
  // Step 27c: each quote counts the coupon's orders in this source's own book
  const context = () => ({ ...mockQuoteContext(now(), orders.couponUses), catalog });
  // Step 35a: the accounts stand on this source's own orders
  const accounts = createMockAccounts(now, orders, checkout.settings.zones);
  // Step 27a: the /track form's misses, moved here from server/track.ts. The source's own clock, so
  // a test that moves time moves the window too
  const trackLimiter = createRateLimiter({
    tries: SHOP_TRACK_TRIES,
    windowMs: SHOP_TRACK_WINDOW_MINUTES * 60 * 1000,
    now: () => now().getTime(),
  });

  // The mock answers at once. Still a promise, so the pages are written for the real source, which
  // waits for the network
  return {
    shop: () => Promise.resolve(mockShop),
    categories: () => Promise.resolve(mockCategories),
    home: ({ group }) => Promise.resolve(homeMade(mockHomeOf(group, browse), made)),
    product: (slug) => {
      const page = mockProductPage(slug, now());
      return Promise.resolve(
        page && { product: made(page.product), related: page.related.map(made) },
      );
    },
    quote: (request) => Promise.resolve(quoteCart(request, context())),
    listings: (query) => Promise.resolve(listListings(query, browse)),
    // Step 29d.7: as the API answers it, the published listings in the order asked. The mock's
    // catalog has only published ones, so an id not in it is the deleted one
    lookup: (ids) =>
      Promise.resolve(ids.flatMap((id) => catalog.find((listing) => listing.id === id) ?? [])),

    // Step 29d.6: the open slots at this moment, marked full by this book's own orders
    checkoutSettings: () =>
      Promise.resolve(mockCheckoutAnswer(checkout, now(), orders.slotTaken())),
    // The order is priced again here from its own lines, zone and coupon, never from anything the
    // browser says it costs (decision 10). The shopper's address is not used: the mock has no order
    // limits (data/mock/orders.ts)
    placeOrder(request, _address, origin) {
      const quote = quoteCart(request, context());
      const result = orders.place(request, quote, checkout, mockCoupons, origin);
      // Step 35a: a signed-in shopper's order is in their account from the start
      if (result.ok && request.session !== undefined) {
        accounts.ordered(request.session, result.value.token, request);
      }
      return Promise.resolve(result);
    },
    codeWait: (token) => Promise.resolve(orders.codeWait(token)),
    verifyCode: (token, code) => Promise.resolve(orders.verify(token, code)),
    resendCode: (token) => Promise.resolve(orders.resend(token)),
    order: (orderNo, token) => Promise.resolve(orders.find(orderNo, token)),
    testCode: MOCK_CODE,

    // Step 27d: paying online, against the fake gateway (decision 8). The shop's settings decide
    // which buttons /checkout/paid offers, as the API's do
    settlePayment: (request) => Promise.resolve(orders.settle(request)),
    paymentWait: (token) => Promise.resolve(orders.paymentWait(token, checkout)),
    retryPayment: (token, origin) =>
      Promise.resolve(orders.retry(token, checkout.settings, origin)),
    payOnDelivery: (token) => Promise.resolve(orders.payOnDelivery(token, checkout)),

    // Step 26e
    tracking: (token) => Promise.resolve(orders.trackByLink(token)),
    // Step 27a: the limit first, as 26e's form did: once it is reached, nothing is looked up, so a
    // guesser learns nothing more until the window ends, however right the next guess is. Only a
    // miss counts (26e's decision 3), as in the API
    track(request, address) {
      const key = addressKey(address);
      const wait = trackLimiter.waitFor(key);
      if (wait > 0) {
        return Promise.resolve({
          ok: false,
          code: 'shop_track_too_many',
          params: { minutes: Math.ceil(wait / 60) },
        });
      }
      const tracking = orders.track(request);
      if (tracking === null) {
        trackLimiter.miss(key);
        return Promise.resolve({ ok: false, code: 'shop_track_not_found' });
      }
      return Promise.resolve({ ok: true, value: tracking });
    },
    textPage: (slug) => Promise.resolve(mockTextPages[slug] ?? null),
    // Step 36: the mock's own design is Classic, so every listing
    sitemap: () => Promise.resolve(mockSitemap(false)),
    // What the /track page offers a tester: the demo orders' numbers, phones and links. null
    // without them, so the page does not offer links that lead nowhere
    testTracking:
      demo.length === 0
        ? null
        : demo.map(({ order, trackingToken }) => ({
            orderNo: order.orderNo,
            phone: order.phone,
            token: trackingToken,
          })),
    // Step 29e: the fixed tokens of design-preview.ts, 30 minutes from now
    openPreview: (token) => Promise.resolve(mockOpenPreview(token, now())),
    accounts: accounts.source,
  };
}

// The one the shop uses (data/source.ts). Its orders live as long as the server process; it starts
// with the demo orders (step 26e), so tracking has something to show after every restart
export const mockSource: ShopSource = createMockSource(undefined, mockDemoOrders);

// Step 29d.6: the shop server's own mock (data/source.ts), in the design it was started with
// (SHOP_MOCK_DESIGN). A new order book, not mockSource's: a book checks orders with its design's
// checkout (Bento's times and buttons), so a Bento server needs one made with Bento's. Unset or
// empty is the mock's own design, as in withMockDesign
// Step 34a: `codCheck` is how its Cash on Delivery orders are checked (SHOP_MOCK_COD_CHECK)
// Step 46: `countries` is SHOP_MOCK_COUNTRIES
export function designedMockSource(
  design: string | undefined,
  codCheck: ShopCodCheck = 'sms_code',
  countries = false,
): ShopSource {
  const id = design === undefined || design === '' ? mockShop.design.id : shopDesignIdOf(design);
  return withMockDesign(
    createMockSource(
      undefined,
      mockDemoOrders,
      mockCheckoutFor(id, mockSavedSlots, codCheck),
      countries,
    ),
    design,
  );
}

// Step 29a: the same source with its shop in another design (SHOP_MOCK_DESIGN, data/source.ts).
// Unset or empty keeps the mock's own design; an id this code does not know is Classic, as the API
// reads one (shopDesignIdOf)
export function withMockDesign(source: ShopSource, design: string | undefined): ShopSource {
  if (design === undefined || design === '') return source;
  const id = shopDesignIdOf(design);
  const designed: ShopSource = {
    ...source,
    // Step 29b: the design's default settings, as the API sends a shop with no settings row
    // Step 29d.7: with the language switch on when the design has it, as a tenant who turned it on
    // would see it (the API sends it only for such a design, decision E2's rule)
    shop: async () => ({
      ...(await source.shop()),
      design: shopDesignOf(id, {}),
      languageSwitch: designHas(id, 'language_switch'),
    }),
    // Step 36: one address per product for a design with size chips, as the API sends it. Asked by
    // the feature, never by the design's id
    sitemap: () => Promise.resolve(mockSitemap(designHas(id, 'variant_chips'))),
  };
  if (id !== 'bento') return designed;
  // Step 29c.4: a Bento shop gets the shared data only Bento draws (bento.ts), so its pages show
  // every part. The settings stay the defaults: no promise cards, so the strip says the shop's facts
  return {
    ...designed,
    categories: async () => bentoCategories(await source.categories()),
    home: async (params) => bentoHome(await source.home(params)),
    listings: async (query) => bentoListings(await source.listings(query)),
    product: async (slug) => bentoProductPage(await source.product(slug)),
    // Step 29d.7: the saved page's cards with their second names, like the list's
    lookup: async (ids) => (await source.lookup(ids)).map(withAltName),
  };
}

// Step 33: the same source with its hero as one full picture (SHOP_MOCK_HERO=picture,
// data/source.ts), for the e2e tests of that layout. Unset or anything else keeps the mock's panel
// hero, so the Classic and Bento suites see what they saw. The pictures are the Mega Sale banner's:
// a picture with its words in it, at the shapes a full-picture hero takes (1280:280, 361:140)
export function withMockHero(source: ShopSource, layout: string | undefined): ShopSource {
  if (layout !== 'picture') return source;
  return {
    ...source,
    home: async (params) => {
      const home = await source.home(params);
      if (home.hero === null) return home;
      return {
        ...home,
        hero: {
          ...home.hero,
          layout: 'picture',
          headline: 'Himalaya mega sale: up to 30% off',
          desktopImage: {
            url: '/mock/banners/mega-sale-desktop.png',
            alt: 'Himalaya mega sale: up to 30% off',
          },
          phoneImage: {
            url: '/mock/banners/mega-sale-phone.jpg',
            alt: 'Himalaya mega sale: up to 30% off',
          },
        },
      };
    },
  };
}

// Step 35a: the same source with the shoppers' accounts on (SHOP_MOCK_ACCOUNTS=on, data/source.ts),
// as a shop whose owner ticked the box. Off by default, so the other e2e suites see what they saw
export function withMockAccounts(source: ShopSource, on: boolean): ShopSource {
  if (!on) return source;
  return { ...source, shop: async () => ({ ...(await source.shop()), accounts: true }) };
}

// Step 45: the same source with a Telegram bot the owner ticked (SHOP_MOCK_CHATS=on)
export function withMockChats(source: ShopSource, on: boolean): ShopSource {
  if (!on) return source;
  return {
    ...source,
    shop: async () => ({
      ...(await source.shop()),
      chats: [{ provider: 'telegram', url: 'https://t.me/omnivo_mock_bot' }],
    }),
  };
}

// Step 29e: the mock seen through a design preview cookie (data/source.ts), as the API answers one:
// the token's design, with `preview` true, so every page draws the preview bar and the checkout
// takes no order. A new source per design, made once: a preview has its own order book, which
// never gets an order (the middleware refuses them, decision F3).
// A cookie with no mock token in it (edited by hand) is an ended preview, as the API answers any
// token it does not hold: the shop's first read throws, and the middleware drops the cookie
const previewSources = new Map<string, ShopSource>();

export function mockPreviewSource(token: string): ShopSource {
  const design = mockPreviewDesign(token);
  if (design === null) {
    const ended = () => Promise.reject(new ShopPreviewEndedError('the mock shop'));
    return { ...mockSource, shop: ended };
  }
  const kept = previewSources.get(design);
  if (kept !== undefined) return kept;
  const designed = designedMockSource(design);
  const source: ShopSource = {
    ...designed,
    shop: async () => ({ ...(await designed.shop()), preview: true }),
  };
  previewSources.set(design, source);
  return source;
}
