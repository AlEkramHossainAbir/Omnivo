import {
  listingParamsFromQuery,
  publicDesignPreviewRoutes,
  publicStorefrontRoutes as routes,
  type ShopCartQuoteRequest,
} from '@omnivo/contracts';

import type { ShopSource } from '../types';
import { createApiAccounts } from './api-accounts';
import { answerOf, must, orNull } from './api-answers';
import type { ShopApi } from './shop-api';

// Step 26f.5: the shop's data from the ERP's public API, for the one shop the ShopApi asks for.
// Step 27a: everything comes from the API now, orders, the phone code and tracking too. The mock
// order book is gone from this source: an order placed here is a real one, in the ERP's tables.

export function createApiSource(api: ShopApi): ShopSource {
  return {
    shop: async () => must(await api.get(routes.shop), 'shop'),
    categories: async () => must(await api.get(routes.categories), 'categories'),
    // Step 29b.6: group=product only when asked. A Classic shop sends the plain address, so its
    // home page stays one cache entry with the answer it always had (decision 13)
    home: async ({ group }) =>
      must(await api.get(routes.home, { query: group ? { group: 'product' } : {} }), 'home'),

    async product(slug) {
      // An address the ERP could never have made ("Neem", "a b") is not asked for: it can only be
      // a typo, and the API would refuse it with 400, which is not "no such product"
      if (!routes.product.params.shape.slug.safeParse(slug).success) return null;
      const result = await api.get(routes.product, { params: { slug } });
      if (!result.ok && result.code === 'not_found') return null;
      return must(result, 'product');
    },

    // Only what the quote asks: the lines, the zone and the coupon. The checkout's island sends its
    // whole form to the shop's own route, and the name, phone and address have no reason to reach
    // the API's quote (or its logs). Only placeOrder sends them, to store them
    async quote(request: ShopCartQuoteRequest) {
      const body: ShopCartQuoteRequest = { lines: request.lines };
      if (request.zoneId !== undefined) body.zoneId = request.zoneId;
      if (request.couponCode !== undefined) body.couponCode = request.couponCode;
      return must(await api.post(routes.quote, body), 'cart quote');
    },

    async listings(query) {
      // Only what is set (decision 13), so the first page of /c/all is one cache entry for every
      // shopper
      const result = await api.get(routes.listings, { query: listingParamsFromQuery(query) });
      // A cursor the API did not make, or made for another sort: the page starts again from the
      // first page (ShopSource.listings)
      if (!result.ok && result.code === 'invalid_cursor') return null;
      return must(result, 'listings');
    },

    checkoutSettings: async () => must(await api.get(routes.checkoutSettings), 'checkout settings'),

    // Step 29d.7: a POST (the API's lookup route, 29d.4), so the shop's answer cache never keeps it:
    // a list of ids is one shopper's, and keeping it would only fill the cache
    lookup: async (ids) =>
      must(await api.post(routes.lookup, { ids: [...ids] }), 'listings lookup').items,

    // Step 27a: the API prices the order again from its own lines, zone and coupon (26c's decision
    // 10), holds its stock and sends the code. The shop's server no longer asks for a quote first:
    // the price that counts is the one the API takes in the same transaction as the hold
    async placeOrder(request, address) {
      const result = await api.post(routes.placeOrder, request, { clientAddress: address });
      return answerOf(
        result,
        [
          'shop_zone_unknown',
          'shop_payment_unavailable',
          'shop_order_below_minimum',
          'shop_order_changed',
          'shop_order_limit',
          // Step 27c: without it here, the API's 422 would be a mistake (internal_error), and the
          // shopper would never learn to take the code out
          'shop_coupon_used_by_phone',
          // Step 24a: the shop's workspace takes no new orders now (read only, or no online shop
          // on its plan). The form says so above the button, like the orders-per-hour limit
          'shop_not_taking_orders',
          // Step 29d.6: the delivery time. Without them a slot that filled while the shopper typed
          // would be "something went wrong", not "pick another time"
          'shop_slot_required',
          'shop_slot_closed',
          'shop_slot_full',
        ],
        'place order',
      );
    },
    async codeWait(token) {
      return orNull(await api.post(routes.codeWait, { token }), 'shop_code_no_order', 'code wait');
    },
    async verifyCode(token, code) {
      return answerOf(
        await api.post(routes.verifyCode, { token, code }),
        ['shop_code_no_order', 'shop_code_expired', 'shop_code_wrong', 'shop_code_too_many'],
        'verify code',
      );
    },
    async resendCode(token) {
      return answerOf(
        await api.post(routes.resendCode, { token }),
        ['shop_code_no_order', 'shop_code_sends_used', 'shop_code_resend_wait'],
        'resend code',
      );
    },
    async order(orderNo, token) {
      // The number comes from the orders cookie, which the browser can edit. One the API would
      // refuse with 400 ("abc") cannot be an order of this browser's: the same null as a wrong one,
      // as product() does for a slug, and the page answers 404
      if (!routes.order.body.shape.orderNo.safeParse(orderNo).success) return null;
      return orNull(await api.post(routes.order, { orderNo, token }), 'not_found', 'order');
    },
    // A real shop's code goes only to the phone, by SMS
    testCode: null,

    // Step 27d. not_found: no try of this shop has the transaction id (ShopSource.settlePayment)
    async settlePayment(request) {
      return orNull(await api.post(routes.settlePayment, request), 'not_found', 'settle payment');
    },
    async paymentWait(token) {
      return orNull(
        await api.post(routes.paymentWait, { token }),
        'shop_payment_no_order',
        'payment wait',
      );
    },
    async retryPayment(token) {
      return answerOf(
        await api.post(routes.retryPayment, { token }),
        [
          'shop_payment_no_order',
          'shop_payment_tries_used',
          'shop_payment_settled',
          'shop_payment_unavailable',
        ],
        'retry payment',
      );
    },
    async payOnDelivery(token) {
      return answerOf(
        await api.post(routes.payOnDelivery, { token }),
        ['shop_payment_no_order', 'shop_payment_settled', 'shop_payment_unavailable'],
        'pay on delivery',
      );
    },

    async tracking(token) {
      return orNull(await api.post(routes.tracking, { token }), 'not_found', 'tracking');
    },
    async track(request, address) {
      const result = await api.post(routes.track, request, { clientAddress: address });
      return answerOf(result, ['shop_track_not_found', 'shop_track_too_many'], 'track');
    },
    async textPage(slug) {
      const result = await api.get(routes.textPage, { params: { slug } });
      if (!result.ok && result.code === 'not_found') return null;
      return must(result, 'text page');
    },
    // Step 36: a GET, so the answer cache keeps it 30 seconds per host. Google asks for the sitemap
    // a few times a day; the cache only matters when several crawlers come at once. No refusal is
    // normal here (no 404 like an unknown product), so any refusal throws and the page answers 500
    sitemap: async () => must(await api.get(routes.sitemap), 'sitemap'),
    // A real shop has no demo orders: their numbers and links would lead nowhere
    testTracking: null,

    // Step 29e: a POST with the token in its body, never kept by the answer cache. A wrong token is
    // 404 shop_preview_invalid, the same for an ended one, a made-up one and another shop's
    async openPreview(token) {
      return orNull(
        await api.post(publicDesignPreviewRoutes.openPreview, { token }),
        'shop_preview_invalid',
        'open design preview',
      );
    },

    accounts: createApiAccounts(api),
  };
}
