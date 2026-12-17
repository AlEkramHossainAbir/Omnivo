import {
  listingQueryFromParams,
  publicHomeParamsSchema,
  publicListingParamsSchema,
  SHOP_CLIENT_ADDRESS_HEADER,
  SHOP_DESIGN_PREVIEW_HEADER,
  SHOP_HOST_HEADER,
  SHOP_KEY_HEADER,
  shopCartQuoteRequestSchema,
  shopDesignPreviewInputSchema,
  shopOrderNoSchema,
  shopOrderRequestSchema,
  shopOrderTokenSchema,
  shopPaymentSettleRequestSchema,
  shopTrackingTokenSchema,
  shopTrackRequestSchema,
  shopVerifyCodeRequestSchema,
  type ShopTextPageSlug,
} from '@omnivo/contracts';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import { mockDemoOrders } from '../mock/demo-orders';
import { MOCK_PREVIEW_TOKENS, mockOpenPreview, mockPreviewDesign } from '../mock/design-preview';
import { fakePageOf, pressOnFakePage } from '../mock/fake-payment';
import { mockHome } from '../mock/home';
import { createMockSource, mockPreviewSource } from '../mock/mock-source';
import { MOCK_CODE } from '../mock/orders';
import { mockCategories, mockShop } from '../mock/shop';
import type { ShopSource, SourceResult } from '../types';
import { createAnswerCache } from './answer-cache';
import { createApiSource } from './api-source';
import { createShopApi, ShopApiError, ShopMissingError, ShopPreviewEndedError } from './shop-api';

// The tests' ERP API: the mock shop's data behind the /public/v1 routes, for one host. The mock
// matches the public contract (mock.spec.ts), so the answers are real ones in shape. Every request
// is written down, so a test can see what the shop sent
const HOST = 'nirvor.omnivo.test';
const API = 'http://api.test';
// Step 27a: the shop server's key (SHOP_API_KEY) and the shopper's address
const KEY = 'test-shop-key-0123456789abcdef0123456789';
const ADDRESS = '203.0.113.7';
// Step 27d: the shop's own address, for the mock's fake gateway page (ShopSource.placeOrder)
const ORIGIN = 'http://shop.test';
const STEVIA = 'lst-zero-cal-stevia-30-sachets';
const NEEM = 'himalaya-purifying-neem-face-wash-150ml';

function problem(status: number, code: string, params?: Record<string, string | number>): Response {
  return Response.json(
    { title: 'Refused', status, detail: code, code, ...(params ? { params } : {}) },
    { status },
  );
}

// Step 27a: a source's refusal as the API sends it, with the API's statuses
// (shop-orders.service.ts)
const STATUS: Record<string, number> = {
  shop_order_changed: 409,
  shop_order_limit: 429,
  shop_code_resend_wait: 429,
  shop_track_too_many: 429,
  shop_code_no_order: 404,
  shop_track_not_found: 404,
  // Step 27d (shop-payments.service.ts)
  shop_payment_no_order: 404,
  shop_payment_settled: 409,
};

function answered<T>(result: SourceResult<T, string>, status = 200): Response {
  if (result.ok) return Response.json(result.value, { status });
  return problem(STATUS[result.code] ?? 422, result.code, result.params);
}

const tokenBody = z.object({ token: shopOrderTokenSchema });

function fakeApi(shopData: ShopSource = createMockSource()) {
  const requests: Request[] = [];
  let failNext: Response | null = null;

  async function answer(request: Request): Promise<Response> {
    const url = new URL(request.url);
    if (request.headers.get(SHOP_HOST_HEADER) !== HOST) return problem(404, 'storefront_not_found');
    const path = url.pathname.replace(/^\/public\/v1/, '');
    // Step 29e: the link's one check (POST /public/v1/design-preview), with the mock's tokens
    if (request.method === 'POST' && path === '/design-preview') {
      const { token } = shopDesignPreviewInputSchema.parse(await request.json());
      const preview = mockOpenPreview(token, new Date());
      return preview === null ? problem(404, 'shop_preview_invalid') : Response.json(preview);
    }
    // Step 29e: a token in the header, as the API reads it (ShopDb.read): a token it does not hold
    // is 404 on every route, and one it holds answers in its design
    const previewHeader = request.headers.get(SHOP_DESIGN_PREVIEW_HEADER);
    if (previewHeader !== null && mockPreviewDesign(previewHeader) === null) {
      return problem(404, 'shop_preview_invalid');
    }
    const data = previewHeader === null ? shopData : mockPreviewSource(previewHeader);
    const slug = /^\/(?:products|pages)\/(.+)$/.exec(path)?.[1] ?? '';

    if (request.method === 'POST' && path === '/cart/quote') {
      const body = shopCartQuoteRequestSchema.parse(await request.json());
      return Response.json(await data.quote(body));
    }
    // Step 27a: the order routes, behind the key like the API's ShopKeyGuard. The mock behind them
    // keeps the API's rules for the code (data/mock/orders.ts)
    if (
      request.method === 'POST' &&
      /^\/(?:orders|tracking|track|payments\/settle)(?:\/|$)/.test(path)
    ) {
      if (request.headers.get(SHOP_KEY_HEADER) !== KEY) {
        return problem(401, 'storefront_shop_key_invalid');
      }
      // Step 29e (decision F3): ShopKeyGuard refuses an order route that carries a token
      if (previewHeader !== null) return problem(403, 'shop_preview_no_orders');
      return orderRoute(path, request, data);
    }
    if (path === '/shop') return Response.json(await data.shop());
    if (path === '/categories') return Response.json(await data.categories());
    // Step 29b.6: the home page's one query, read with the route's own schema like /listings
    if (path === '/home') {
      const params = publicHomeParamsSchema.parse(Object.fromEntries(url.searchParams));
      return Response.json(await data.home({ group: params.group === 'product' }));
    }
    if (path === '/checkout-settings') return Response.json(await data.checkoutSettings());
    if (path === '/listings') {
      const params = publicListingParamsSchema.parse(Object.fromEntries(url.searchParams));
      const page = await data.listings(listingQueryFromParams(params));
      return page === null ? problem(400, 'invalid_cursor') : Response.json(page);
    }
    if (path.startsWith('/products/')) {
      const page = await data.product(slug);
      return page === null ? problem(404, 'not_found') : Response.json(page);
    }
    // Step 36
    if (path === '/sitemap') return Response.json(await data.sitemap());
    if (path.startsWith('/pages/')) {
      // The route's own schema lets only the four slugs in; the test asks for those only
      const page = await data.textPage(slug as ShopTextPageSlug);
      return page === null ? problem(404, 'not_found') : Response.json(page);
    }
    return problem(404, 'not_found');
  }

  async function orderRoute(path: string, request: Request, data: ShopSource): Promise<Response> {
    const json: unknown = await request.json();
    const address = request.headers.get(SHOP_CLIENT_ADDRESS_HEADER) ?? 'no address';
    switch (path) {
      case '/orders':
        // Step 27d: the API builds the fake gateway's page on the shop's address; so does the mock
        return answered(
          await data.placeOrder(shopOrderRequestSchema.parse(json), address, `http://${HOST}`),
          201,
        );
      // Step 27d
      case '/payments/settle': {
        const settled = await data.settlePayment(shopPaymentSettleRequestSchema.parse(json));
        return settled === null ? problem(404, 'not_found') : Response.json(settled);
      }
      case '/orders/payment': {
        const wait = await data.paymentWait(tokenBody.parse(json).token);
        return wait === null ? problem(404, 'shop_payment_no_order') : Response.json(wait);
      }
      case '/orders/payment/retry':
        return answered(await data.retryPayment(tokenBody.parse(json).token, `http://${HOST}`));
      case '/orders/payment/cod':
        return answered(await data.payOnDelivery(tokenBody.parse(json).token));
      case '/orders/code-wait': {
        const wait = await data.codeWait(tokenBody.parse(json).token);
        return wait === null ? problem(404, 'shop_code_no_order') : Response.json(wait);
      }
      case '/orders/verify': {
        const body = tokenBody.extend(shopVerifyCodeRequestSchema.shape).parse(json);
        return answered(await data.verifyCode(body.token, body.code));
      }
      case '/orders/resend':
        return answered(await data.resendCode(tokenBody.parse(json).token));
      case '/orders/find': {
        const body = tokenBody.extend({ orderNo: shopOrderNoSchema }).parse(json);
        const order = await data.order(body.orderNo, body.token);
        return order === null ? problem(404, 'not_found') : Response.json(order);
      }
      case '/tracking': {
        const body = z.object({ token: shopTrackingTokenSchema }).parse(json);
        const tracking = await data.tracking(body.token);
        return tracking === null ? problem(404, 'not_found') : Response.json(tracking);
      }
      case '/track':
        return answered(await data.track(shopTrackRequestSchema.parse(json), address));
      default:
        return problem(404, 'not_found');
    }
  }

  const fetch: typeof globalThis.fetch = async (input, init) => {
    const request = new Request(input, init);
    requests.push(request.clone());
    const failure = failNext;
    failNext = null;
    return failure ?? answer(request);
  };

  return {
    fetch,
    requests,
    // The next request gets this answer in place of the real one
    failWith(response: Response) {
      failNext = response;
    },
    paths: () =>
      requests.map((request) => new URL(request.url).pathname + new URL(request.url).search),
  };
}

// A shop source on the fake API, with its own cache, as data/source.ts makes one. Step 29e:
// `preview` is the cookie's token, as sourceFor() passes it
function setup({
  host = HOST,
  api = fakeApi(),
  key = KEY,
  preview,
}: {
  host?: string;
  api?: ReturnType<typeof fakeApi>;
  key?: string;
  preview?: string;
} = {}) {
  const cache = createAnswerCache({ freshMs: 30_000, keptMs: 60_000, maxEntries: 100 });
  const source = createApiSource(
    createShopApi({ apiUrl: API, host, key, cache, preview, fetch: api.fetch }),
  );
  return { source, api, cache };
}

describe('the API source', () => {
  it('reads the shop the host names, and says which one in every request', async () => {
    const { source, api } = setup();
    expect(await source.shop()).toEqual(mockShop);
    expect(await source.categories()).toEqual(mockCategories);
    expect(await source.home({ group: false })).toEqual(mockHome);
    expect(api.paths()).toEqual(['/public/v1/shop', '/public/v1/categories', '/public/v1/home']);
    expect(api.requests.every((request) => request.headers.get(SHOP_HOST_HEADER) === HOST)).toBe(
      true,
    );
  });

  // Step 29f: the active own domain comes through, so the middleware can send the subdomain on to
  // it (server/own-domain.ts)
  it('passes on the shop’s own domain', async () => {
    const data = createMockSource();
    const api = fakeApi({
      ...data,
      shop: async () => ({ ...(await data.shop()), ownDomain: 'www.sunanshop.com' }),
    });
    const { source } = setup({ api });
    expect((await source.shop()).ownDomain).toBe('www.sunanshop.com');
  });

  it('sends a listing query with only what is set', async () => {
    const { source, api } = setup();
    const first = await source.listings({
      category: null,
      q: null,
      sort: 'newest',
      minPrice: null,
      maxPrice: null,
      inStock: false,
      offer: false,
      badge: null,
      group: false,
      cursor: null,
    });
    expect(first?.items).toHaveLength(20);
    await source.listings({
      category: 'cosmetics',
      q: 'নিম',
      sort: 'price_asc',
      minPrice: '100',
      maxPrice: null,
      inStock: true,
      offer: false,
      badge: null,
      group: false,
      cursor: null,
    });
    expect(api.paths()).toEqual([
      // The first page of /c/all is the plain address, one cache entry for every shopper
      '/public/v1/listings',
      `/public/v1/listings?category=cosmetics&q=${encodeURIComponent('নিম')}&sort=price_asc&minPrice=100&inStock=1`,
    ]);
  });

  // Step 29b.6: what a design with variant_chips (or the badge chips) sends. A plain home page and
  // a plain list keep their plain addresses (the tests above), so a Classic shop's cache entries
  // are the ones it always had
  it('asks for grouped cards and a badge only when the query says so', async () => {
    const { source, api } = setup();
    const home = await source.home({ group: true });
    // The grid's cards came back with their sizes
    expect(home.featured.some((card) => card.options.length > 1)).toBe(true);
    await source.listings({
      category: null,
      q: null,
      sort: 'newest',
      minPrice: null,
      maxPrice: null,
      inStock: false,
      offer: false,
      badge: 'most_picked',
      group: true,
      cursor: null,
    });
    expect(api.paths()).toEqual([
      '/public/v1/home?group=product',
      '/public/v1/listings?badge=most_picked&group=product',
    ]);
  });

  it('starts a list again for a cursor the API did not make', async () => {
    const { source } = setup();
    const page = await source.listings({
      category: null,
      q: null,
      sort: 'newest',
      minPrice: null,
      maxPrice: null,
      inStock: false,
      offer: false,
      badge: null,
      group: false,
      cursor: 'not-a-cursor',
    });
    expect(page).toBeNull();
  });

  it('answers null for a product or page the shop does not have', async () => {
    const { source, api } = setup();
    expect((await source.product(NEEM))?.product.slug).toBe(NEEM);
    expect(await source.product('no-such-product')).toBeNull();
    // An address the ERP could never have made is not even asked for
    expect(await source.product('Neem Face Wash')).toBeNull();
    expect(api.paths()).not.toContain('/public/v1/products/Neem%20Face%20Wash');
    expect((await source.textPage('terms'))?.slug).toBe('terms');
  });

  // Step 36: the sitemap's products, as the API answers them
  it('reads the sitemap’s products', async () => {
    const { source, api } = setup();
    const sitemap = await source.sitemap();
    expect(sitemap).toEqual(await createMockSource().sitemap());
    expect(sitemap.listings.map((listing) => listing.slug)).toContain(NEEM);
    expect(api.paths()).toEqual(['/public/v1/sitemap']);
  });

  it('throws ShopMissingError for a host that is no launched shop', async () => {
    const { source } = setup({ host: 'nobody.omnivo.test' });
    await expect(source.shop()).rejects.toBeInstanceOf(ShopMissingError);
    // Every route, not only shop(): a product of no shop is not "no such product"
    await expect(source.product(NEEM)).rejects.toBeInstanceOf(ShopMissingError);
  });

  it('keeps answers per host for 30 seconds, and never a quote', async () => {
    const api = fakeApi();
    const cache = createAnswerCache({ freshMs: 30_000, keptMs: 60_000, maxEntries: 100 });
    const sourceOf = (host: string) =>
      createApiSource(createShopApi({ apiUrl: API, host, key: KEY, cache, fetch: api.fetch }));
    await sourceOf(HOST).shop();
    await sourceOf(HOST).shop();
    // Another host is another shop: never the first one's answer
    await expect(sourceOf('other.omnivo.test').shop()).rejects.toBeInstanceOf(ShopMissingError);
    // "No such product" is kept as well
    await sourceOf(HOST).product('no-such-product');
    await sourceOf(HOST).product('no-such-product');
    const cart = { lines: [{ listingId: STEVIA, quantity: 1 }] };
    await sourceOf(HOST).quote(cart);
    await sourceOf(HOST).quote(cart);
    expect(api.paths()).toEqual([
      '/public/v1/shop',
      '/public/v1/shop',
      '/public/v1/products/no-such-product',
      '/public/v1/cart/quote',
      '/public/v1/cart/quote',
    ]);
    expect(api.requests.map((request) => request.headers.get(SHOP_HOST_HEADER))).toEqual([
      HOST,
      'other.omnivo.test',
      HOST,
      HOST,
      HOST,
    ]);
  });

  it('fails when the API fails, and asks again next time', async () => {
    const { source, api } = setup();
    api.failWith(new Response('<html>Bad gateway</html>', { status: 502 }));
    await expect(source.shop()).rejects.toBeInstanceOf(ShopApiError);
    expect(await source.shop()).toEqual(mockShop);
    expect(api.paths()).toEqual(['/public/v1/shop', '/public/v1/shop']);
  });

  it('fails on an answer that breaks the contract', async () => {
    const { source, api } = setup();
    api.failWith(Response.json({ ...mockShop, theme: { brand: 'red', accent: 'lime' } }));
    await expect(source.shop()).rejects.toThrow(/broke its contract/);
  });

  it('fails when no answer comes, or it comes too late', async () => {
    const down = createShopApi({
      apiUrl: API,
      host: HOST,
      key: KEY,
      cache: createAnswerCache({ freshMs: 30_000, keptMs: 60_000, maxEntries: 10 }),
      fetch: () => Promise.reject(new TypeError('fetch failed')),
    });
    await expect(createApiSource(down).shop()).rejects.toMatchObject({
      name: 'ShopApiError',
      status: 0,
    });

    // A fetch that answers only when it is aborted, as a hung API does
    const hung = createShopApi({
      apiUrl: API,
      host: HOST,
      key: KEY,
      cache: createAnswerCache({ freshMs: 30_000, keptMs: 60_000, maxEntries: 10 }),
      timeoutMs: 20,
      fetch: (_input, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            reject(new DOMException('The operation timed out.', 'TimeoutError'));
          });
        }),
    });
    await expect(createApiSource(hung).home({ group: false })).rejects.toBeInstanceOf(ShopApiError);
  });
});

describe('orders on the API source', () => {
  const order = {
    lines: [{ listingId: STEVIA, quantity: 3 }],
    zoneId: 'inside_dhaka',
    name: 'Sumi Akter',
    phone: '01786120356',
    address: 'House 12, Road 5, Mirpur 10, Dhaka',
    paymentMethod: 'cod' as const,
    termsAccepted: true as const,
  };

  // What the checkout saw: the mock's total for the same cart, which is what the fake API answers
  async function expectedTotal() {
    return (await createMockSource().quote({ lines: order.lines, zoneId: order.zoneId })).total;
  }

  async function place(source: ShopSource) {
    const placed = await source.placeOrder(
      { ...order, expectedTotal: await expectedTotal() },
      ADDRESS,
      ORIGIN,
    );
    if (!placed.ok) throw new Error(`refused: ${placed.code}`);
    return placed.value;
  }

  const sentTo = (api: ReturnType<typeof fakeApi>, path: string) =>
    api.requests.filter((request) => new URL(request.url).pathname === `/public/v1${path}`);

  it('places an order with the API, and sends the key and the address on order routes only', async () => {
    const { source, api } = setup();
    await source.shop();
    await source.quote({ lines: order.lines });
    const placed = await place(source);
    expect(placed.answer).toEqual({
      next: 'verify',
      maskedPhone: '+880 17•• ••• 356',
      resendInSeconds: 45,
    });

    // The whole order goes to the API in one request: no quote first (the API prices it itself)
    const [sent] = sentTo(api, '/orders');
    expect(await sent?.json()).toMatchObject({ name: 'Sumi Akter', phone: '01786120356' });
    expect(sent?.headers.get(SHOP_KEY_HEADER)).toBe(KEY);
    expect(sent?.headers.get(SHOP_CLIENT_ADDRESS_HEADER)).toBe(ADDRESS);
    expect(sentTo(api, '/cart/quote')).toHaveLength(1);
    // A read route carries neither
    for (const path of ['/shop', '/cart/quote']) {
      const [read] = sentTo(api, path);
      expect(read?.headers.get(SHOP_KEY_HEADER)).toBeNull();
      expect(read?.headers.get(SHOP_CLIENT_ADDRESS_HEADER)).toBeNull();
    }
  });

  it('confirms with the code and opens the order with its token', async () => {
    const { source, api } = setup();
    const { token } = await place(source);
    expect((await source.codeWait(token))?.listingIds).toEqual([STEVIA]);

    // A real shop shows no code: it goes only to the phone (the fake API is the mock, which takes
    // MOCK_CODE)
    expect(source.testCode).toBeNull();
    expect(await source.verifyCode(token, MOCK_CODE)).toEqual({
      ok: true,
      value: { orderNo: 'W-000001', phone: '01786120356', codCheck: 'sms_code' },
    });
    expect(await source.codeWait(token)).toBeNull();
    expect((await source.order('W-000001', token))?.total).toBe(await expectedTotal());
    // Another browser's token finds nothing
    expect(await source.order('W-000001', 'A'.repeat(22))).toBeNull();
    // Every token went in a body, never in an address (27a's decision 15)
    expect(api.paths().some((path) => path.includes(token))).toBe(false);
  });

  // Step 27d: the four payment routes, with the token in the body as for the code
  it('pays online through the API, and turns an order into Cash on Delivery', async () => {
    const { source, api } = setup();
    const placed = await source.placeOrder(
      { ...order, paymentMethod: 'online', expectedTotal: await expectedTotal() },
      ADDRESS,
      ORIGIN,
    );
    if (!placed.ok || placed.value.answer.next !== 'pay') throw new Error('not an online order');
    const { token } = placed.value;
    const { paymentUrl } = placed.value.answer;
    expect(paymentUrl).toMatch(/^http:\/\/nirvor\.omnivo\.test\/checkout\/fake-gateway\?/);
    expect(await source.paymentWait(token)).toMatchObject({ state: 'unpaid', triesLeft: 2 });

    const second = await source.retryPayment(token, ORIGIN);
    if (!second.ok) throw new Error(second.code);
    expect(await pressOnFakePage(source, second.value.paymentUrl, 'failed')).toEqual({
      status: 'failed',
    });
    expect(await source.paymentWait(token)).toMatchObject({ problem: 'failed', triesLeft: 1 });
    expect(await pressOnFakePage(source, paymentUrl)).toEqual({ status: 'paid' });
    expect(await source.paymentWait(token)).toMatchObject({ state: 'paid', orderNo: 'W-000001' });
    expect(await source.retryPayment(token, ORIGIN)).toEqual({
      ok: false,
      code: 'shop_payment_no_order',
    });
    // An id no try has is null, not an error: a made-up post is normal traffic
    expect(await source.settlePayment({ tranId: 'Z'.repeat(20), valId: null })).toBeNull();
    expect(sentTo(api, '/payments/settle')[0]?.headers.get(SHOP_KEY_HEADER)).toBe(KEY);

    const other = await source.placeOrder(
      { ...order, paymentMethod: 'online', expectedTotal: await expectedTotal() },
      ADDRESS,
      ORIGIN,
    );
    if (!other.ok) throw new Error(other.code);
    expect(await source.payOnDelivery(other.value.token)).toMatchObject({
      ok: true,
      value: { next: 'verify', listingIds: [STEVIA] },
    });
    expect(await source.retryPayment(other.value.token, ORIGIN)).toEqual({
      ok: false,
      code: 'shop_payment_settled',
    });
    expect(await source.paymentWait(other.value.token)).toBeNull();
    // The tokens went in bodies only
    expect(api.paths().some((path) => path.includes(token))).toBe(false);
    expect(fakePageOf(paymentUrl).amount).toBe(await expectedTotal());
  });

  it('passes on the refusals the pages know, with their params', async () => {
    const { source, api } = setup();
    expect(await source.placeOrder({ ...order, expectedTotal: '1.0000' }, ADDRESS, ORIGIN)).toEqual(
      {
        ok: false,
        code: 'shop_order_changed',
      },
    );
    const { token } = await place(source);
    expect(await source.verifyCode(token, '000000')).toEqual({
      ok: false,
      code: 'shop_code_wrong',
      params: { triesLeft: 4 },
    });
    expect(await source.resendCode(token)).toMatchObject({
      ok: false,
      code: 'shop_code_resend_wait',
      params: { seconds: 45 },
    });
    api.failWith(problem(429, 'shop_order_limit', { minutes: 12 }));
    expect(await source.placeOrder({ ...order, expectedTotal: '1' }, ADDRESS, ORIGIN)).toEqual({
      ok: false,
      code: 'shop_order_limit',
      params: { minutes: 12 },
    });
  });

  // Step 27c: the API's 422 for a once-per-number coupon is an answer the checkout has words for,
  // not a mistake. The fake API is the mock, which keeps the same rule
  it('passes on a coupon this mobile number has had', async () => {
    const { source } = setup();
    const welcome = {
      ...order,
      couponCode: 'WELCOME10',
      expectedTotal: (
        await createMockSource().quote({
          lines: order.lines,
          zoneId: order.zoneId,
          couponCode: 'WELCOME10',
        })
      ).total,
    };
    expect((await source.placeOrder(welcome, ADDRESS, ORIGIN)).ok).toBe(true);
    expect(await source.placeOrder(welcome, ADDRESS, ORIGIN)).toEqual({
      ok: false,
      code: 'shop_coupon_used_by_phone',
    });
  });

  it('throws on a refusal the page has no words for', async () => {
    const { source, api } = setup();
    const { token } = await place(source);
    // An order limit is not an answer to a code: a mistake on one side, not a shopper's
    api.failWith(problem(429, 'shop_order_limit', { minutes: 12 }));
    await expect(source.verifyCode(token, MOCK_CODE)).rejects.toBeInstanceOf(ShopApiError);
  });

  it('names the setting to fix when the API refuses the key', async () => {
    const { source } = setup({ key: 'not-the-api-key-0123456789abcdef01234' });
    await expect(
      source.placeOrder({ ...order, expectedTotal: await expectedTotal() }, ADDRESS, ORIGIN),
    ).rejects.toThrow(/SHOP_API_KEY/);
    // The read routes need no key, so the shop's pages still work
    expect(await source.shop()).toEqual(mockShop);
  });

  it('does not ask for an order number the API would refuse', async () => {
    const { source, api } = setup();
    // From an edited cookie: the same "not found" as a wrong number, not a 500
    expect(await source.order('abc', 'A'.repeat(22))).toBeNull();
    expect(sentTo(api, '/orders/find')).toHaveLength(0);
  });

  it('tracks by link and by the form, with the API’s limit', async () => {
    const { source, api } = setup({ api: fakeApi(createMockSource(undefined, mockDemoOrders)) });
    expect((await source.tracking('C2etI9zQb8E5ZugpwzVWyA'))?.orderNo).toBe('W-000123');
    expect(await source.tracking('A'.repeat(22))).toBeNull();

    const sylhet = shopTrackRequestSchema.parse({ phone: '01786120356', orderNo: 'W-000123' });
    expect(await source.track(sylhet, ADDRESS)).toMatchObject({
      ok: true,
      value: { orderNo: 'W-000123' },
    });
    const wrong = shopTrackRequestSchema.parse({ phone: '01711284519', orderNo: 'W-000123' });
    expect(await source.track(wrong, ADDRESS)).toEqual({
      ok: false,
      code: 'shop_track_not_found',
    });
    // The form's misses count under the shopper's address, which only the API sees this way
    expect(sentTo(api, '/track')[0]?.headers.get(SHOP_CLIENT_ADDRESS_HEADER)).toBe(ADDRESS);
    api.failWith(problem(429, 'shop_track_too_many', { minutes: 14 }));
    expect(await source.track(sylhet, ADDRESS)).toEqual({
      ok: false,
      code: 'shop_track_too_many',
      params: { minutes: 14 },
    });
    // A real shop offers no demo orders on /track
    expect(source.testTracking).toBeNull();
  });
});

// Step 29e (11.2): the shop's side of a design preview, against the API's rules
describe('design previews on the API source', () => {
  const BENTO = MOCK_PREVIEW_TOKENS.bento;
  const headerOf = (request: Request) => request.headers.get(SHOP_DESIGN_PREVIEW_HEADER);

  it('opens a link once, with the token in the body and never in a header', async () => {
    const { source, api } = setup();
    const preview = await source.openPreview(BENTO);
    expect(preview?.design).toBe('bento');
    expect(Date.parse(preview?.expiresAt ?? '') - Date.now()).toBeGreaterThan(29 * 60_000);
    // Ended, made up or another shop's: the same null, so the page shows the shop as it is
    expect(await source.openPreview('A'.repeat(22))).toBeNull();
    const [opened] = api.requests;
    expect(new URL(opened?.url ?? '').pathname).toBe('/public/v1/design-preview');
    expect(await opened?.json()).toEqual({ token: BENTO });
    expect(api.requests.map(headerOf)).toEqual([null, null]);
  });

  it('reads in the previewed design, with the token on every read and nothing kept', async () => {
    const api = fakeApi();
    const { source, cache } = setup({ api, preview: BENTO });
    const shop = await source.shop();
    expect(shop.preview).toBe(true);
    expect(shop.design.id).toBe('bento');
    await source.shop();
    await source.quote({ lines: [{ listingId: STEVIA, quantity: 1 }] });
    // Twice: a preview never reads the cache, and never fills it
    expect(api.paths()).toEqual(['/public/v1/shop', '/public/v1/shop', '/public/v1/cart/quote']);
    expect(api.requests.map(headerOf)).toEqual([BENTO, BENTO, BENTO]);
    expect(cache.size).toBe(0);

    // The real shop on the same server, with the same cache: its own design, never the preview's
    const real = createApiSource(
      createShopApi({ apiUrl: API, host: HOST, key: KEY, cache, fetch: api.fetch }),
    );
    expect(await real.shop()).toEqual(mockShop);
    expect(api.requests.at(-1)?.headers.get(SHOP_DESIGN_PREVIEW_HEADER)).toBeNull();
  });

  it('never sends the token on an order route', async () => {
    // The middleware stops orders in a preview first (server/design-preview.ts); this is the net
    // under it. Without the token the API takes the order route as the real shop's
    const { source, api } = setup({ preview: BENTO });
    await source.tracking('x'.repeat(22));
    const [sent] = api.requests;
    expect(new URL(sent?.url ?? '').pathname).toBe('/public/v1/tracking');
    expect(sent?.headers.get(SHOP_KEY_HEADER)).toBe(KEY);
    expect(headerOf(sent ?? new Request(API))).toBeNull();
  });

  it('throws ShopPreviewEndedError once the API stops taking the token', async () => {
    // A token of the right shape that the API does not hold: ended, or made for another shop
    const { source } = setup({ preview: 'B'.repeat(22) });
    await expect(source.shop()).rejects.toBeInstanceOf(ShopPreviewEndedError);
    await expect(source.categories()).rejects.toBeInstanceOf(ShopPreviewEndedError);
  });
});
