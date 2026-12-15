import { shopOrderRequestSchema, shopVerifyCodeRequestSchema } from '@omnivo/contracts';

import type { ShopRefusalCode, ShopSource, SourceResult } from '../data/types';
import {
  accountSession,
  checkoutCookie,
  checkoutToken,
  clearCheckoutCookie,
  ordersCookie,
  type CookieOptions,
} from './cookies';
import { problemResponse, readBody, sourceFailed, type ProblemStatus } from './problem';

// Step 26c: POST /api/orders, /api/orders/verify and /api/orders/resend, without Astro around
// them, like cart-quote.ts. The route files pass the request, the source and whether the cookies
// are Secure.

// Each refusal's HTTP status. `satisfies Record<ShopRefusalCode, …>` makes a new refusal in
// data/types.ts fail the type check here until it has one.
// - 409: the cart changed under the shopper; asking again with a new quote can work
// - 422: the request is well formed but breaks a rule (no such zone, under the minimum, wrong code)
// - 429: asked for a new code too soon, or (step 27a) too many orders; Retry-After says when
// - 404: no order waits for a code (step 27d: or for its payment) in this browser
// Step 27a: the API answers the same statuses (shop-orders.service.ts), so a shopper's browser
// gets the same answer from either source
const REFUSALS = {
  shop_zone_unknown: [422, 'The delivery zone is not one the shop has.'],
  shop_payment_unavailable: [422, 'The shop does not take this payment method.'],
  shop_order_below_minimum: [422, 'The order is under the shop’s minimum.'],
  shop_order_changed: [409, 'The cart’s prices or stock changed since the last quote.'],
  shop_code_wrong: [422, 'The code is wrong.'],
  shop_code_too_many: [422, 'Too many wrong codes; the order was dropped.'],
  shop_code_resend_wait: [429, 'A new code cannot be sent yet.'],
  shop_code_no_order: [404, 'No order waits for a code in this browser.'],
  shop_order_limit: [429, 'Too many orders from this phone or connection.'],
  shop_code_expired: [422, 'The code has expired. Ask for a new one.'],
  shop_code_sends_used: [422, 'This order has had all its codes.'],
  shop_coupon_used_by_phone: [422, 'This mobile number has an order with this coupon already.'],
  // Step 27d: the API's statuses for the two buttons on /checkout/paid (shop-payments.service.ts)
  shop_payment_no_order: [404, 'No online order waits for its payment in this browser.'],
  shop_payment_tries_used: [422, 'This order has used all its tries.'],
  shop_payment_settled: [409, 'The order is paid, or it is cash on delivery now.'],
  // Step 24a: the API's answer while the shop's workspace takes no new orders
  shop_not_taking_orders: [422, 'The shop is not taking orders now.'],
  // Step 29d.6: the API's statuses (shop-orders.service.ts). Closed and full are 409, like a changed
  // price: the same request can work with another time picked
  shop_slot_required: [422, 'Pick a delivery time.'],
  shop_slot_closed: [409, 'This delivery time is not open any more.'],
  shop_slot_full: [409, 'This delivery time is full.'],
} as const satisfies Record<ShopRefusalCode, readonly [ProblemStatus, string]>;

// Step 27d: exported for the payment routes (server/payments.ts), which answer the same way
export function refused(
  result: Extract<SourceResult<unknown>, { ok: false }>,
  headers: Headers = new Headers(),
): Response {
  const [status, detail] = REFUSALS[result.code];
  // The standard header for "try again in N seconds", next to the same number in params
  if (result.code === 'shop_code_resend_wait' && typeof result.params?.seconds === 'number') {
    headers.set('Retry-After', String(result.params.seconds));
  }
  if (result.code === 'shop_order_limit' && typeof result.params?.minutes === 'number') {
    headers.set('Retry-After', String(result.params.minutes * 60));
  }
  return problemResponse(status, result.code, detail, {
    headers,
    ...(result.params ? { params: result.params } : {}),
  });
}

function noOrder(options: CookieOptions): Response {
  // The cookie is cleared with the answer, so the verify page stops offering a form that can only
  // fail. Harmless when there was no cookie
  const headers = new Headers({ 'Set-Cookie': clearCheckoutCookie(options) });
  return refused({ ok: false, code: 'shop_code_no_order' }, headers);
}

// Confirm Order. Step 27a: `address` is the shopper's (Astro's clientAddress), which the API
// counts orders under. Step 27d: `origin` is the shop's own (ShopSource.placeOrder)
export async function answerPlaceOrder(
  request: Request,
  source: ShopSource,
  address: string,
  origin: string,
  options: CookieOptions,
): Promise<Response> {
  const body = await readBody(request, shopOrderRequestSchema);
  if (!body.ok) return body.response;

  let result;
  try {
    // Step 35a: the signed-in shopper's order goes into their account. The session comes from the
    // cookie only: the body's schema has no such field, so a script cannot put one there
    const session = accountSession(request);
    result = await source.placeOrder(
      session === null ? body.data : { ...body.data, session },
      address,
      origin,
    );
  } catch (error) {
    return sourceFailed('place order', error);
  }
  if (!result.ok) return refused(result);

  const { answer, token } = result.value;
  const headers = new Headers({ 'Cache-Control': 'no-store' });
  if (answer.next === 'verify' || answer.next === 'pay') {
    // The order waits for its code, or (step 27d) for its payment. /checkout/verify and
    // /checkout/paid find it by this cookie. The gateway's own post back to the shop does not
    // bring it (it comes from another site, and the cookie is SameSite=Lax): the return path
    // settles by the transaction id and sends the browser on to /checkout/paid, whose plain GET
    // does bring it (server/payments.ts)
    headers.append('Set-Cookie', checkoutCookie(token, options));
  } else {
    // Confirmed at once (the API never answers this since step 27d; the type keeps it, see
    // shopOrderPlacedSchema): this browser may now open /order/<no>.
    // An older order that was still waiting for its code is forgotten: the shopper chose to start
    // again, and the verify page must not offer the old one. Step 27a: the number comes from the
    // answer, the only place a confirmed order's number is
    headers.append('Set-Cookie', ordersCookie(request, answer.orderNo, token, options));
    headers.append('Set-Cookie', clearCheckoutCookie(options));
  }
  // 201: an order was made. The body says which page comes next; the token is only in the cookie
  return Response.json(answer, { status: 201, headers });
}

// The six digits on /checkout/verify
export async function answerVerifyCode(
  request: Request,
  source: ShopSource,
  options: CookieOptions,
): Promise<Response> {
  // The cookie first: without it no code can be right, whatever the body says
  const token = checkoutToken(request);
  if (token === null) return noOrder(options);

  const body = await readBody(request, shopVerifyCodeRequestSchema);
  if (!body.ok) return body.response;

  let result;
  try {
    result = await source.verifyCode(token, body.data.code);
  } catch (error) {
    return sourceFailed('verify code', error);
  }
  if (!result.ok) {
    // Too many wrong codes ends the order, so its cookie goes with it
    if (result.code === 'shop_code_too_many' || result.code === 'shop_code_no_order') {
      return refused(result, new Headers({ 'Set-Cookie': clearCheckoutCookie(options) }));
    }
    return refused(result);
  }

  // The order moves from "waiting" to "this browser's orders": the same token, now in the cookie
  // that /order/<no> reads
  const headers = new Headers({ 'Cache-Control': 'no-store' });
  headers.append('Set-Cookie', ordersCookie(request, result.value.orderNo, token, options));
  headers.append('Set-Cookie', clearCheckoutCookie(options));
  return Response.json(result.value, { headers });
}

// "Resend code". No body: the cookie says which order
export async function answerResendCode(
  request: Request,
  source: ShopSource,
  options: CookieOptions,
): Promise<Response> {
  const token = checkoutToken(request);
  if (token === null) return noOrder(options);

  let result;
  try {
    result = await source.resendCode(token);
  } catch (error) {
    return sourceFailed('resend code', error);
  }
  if (!result.ok) {
    if (result.code === 'shop_code_no_order') return noOrder(options);
    return refused(result);
  }
  return Response.json(result.value, { headers: { 'Cache-Control': 'no-store' } });
}
