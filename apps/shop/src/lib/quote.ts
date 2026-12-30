import type { ShopCartQuote, ShopCartQuoteLine } from '@omnivo/contracts';

import { MAX_QUANTITY, type CartLine } from './cart';

// Step 26b: the cart drawer's one request. The browser sends the cart's ids and counts and gets
// today's prices back (system design §14.4); it never adds money itself.

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

// Hand-written like cart.ts's isCartLine, for the same reason: Zod would add 25 KB gz to every page.
// The answer comes from our own route, so this is not a full check of the contract. It checks what
// the drawer draws and links to, so a broken answer shows "Try again", never "undefined" or a
// link to somewhere else.
const MONEY = /^\d+(\.\d{1,4})?$/;
// Step 27a.6: the contract's own rule for a picture (imageUrlSchema in @omnivo/contracts): a path,
// an https address, or plain http on this computer. Step 26f let the API send MinIO's
// http://localhost:9000 address in dev, and this copy kept only https, so with SHOP_SOURCE=api the
// drawer refused every quote in dev and showed "Try again". Production still has https only: the
// API refuses to start with an http STOREFRONT_MEDIA_URL (config.ts)
const IMAGE_URL = /^(\/(?!\/)|https:\/\/|http:\/\/(localhost|127\.0\.0\.1)(:\d{1,5})?\/)/;

function isMoney(value: unknown): value is string {
  return typeof value === 'string' && MONEY.test(value);
}

function isQuoteLine(value: unknown): value is ShopCartQuoteLine {
  if (!isRecord(value) || typeof value.listingId !== 'string') return false;
  if (value.status === 'unavailable') return true;
  if (value.status !== 'available' && value.status !== 'out_of_stock') return false;

  const { slug, name, packSize, originCountry, image, quantity, maxQuantity } = value;
  const shown =
    typeof slug === 'string' &&
    typeof name === 'string' &&
    typeof packSize === 'string' &&
    // Step 46: null = no badge
    (originCountry === null || typeof originCountry === 'string') &&
    isRecord(image) &&
    typeof image.url === 'string' &&
    IMAGE_URL.test(image.url) &&
    typeof image.alt === 'string' &&
    typeof quantity === 'number' &&
    Number.isInteger(quantity) &&
    typeof maxQuantity === 'number' &&
    Number.isInteger(maxQuantity);
  if (value.status === 'out_of_stock') return shown;
  return shown && isMoney(value.unitPrice) && isMoney(value.lineTotal);
}

// What a line says about its stock, for the count the cart has now. Worked out from the count and not
// from the line's `status`, because a click changes the count at once and the answer comes later:
// - none: nothing to sell, so the count cannot change and only delete works
// - over: the cart asks for more than there are. One less takes it down to what there is
// - limit: every piece there is; the plus stops
// - enough: anything else, the cart's own 99 included (that limit is not about the stock)
export type LineStock = 'none' | 'over' | 'limit' | 'enough';

export function lineStock(maxQuantity: number, quantity: number): LineStock {
  if (maxQuantity <= 0) return 'none';
  if (quantity > maxQuantity) return 'over';
  return quantity === maxQuantity && maxQuantity < MAX_QUANTITY ? 'limit' : 'enough';
}

// The minus: one less, or straight to what there is when the cart asks for more
export function oneLess(maxQuantity: number, quantity: number): number {
  return Math.min(quantity - 1, maxQuantity);
}

export function isCartQuote(value: unknown): value is ShopCartQuote {
  return (
    isRecord(value) &&
    Array.isArray(value.lines) &&
    value.lines.every(isQuoteLine) &&
    typeof value.itemCount === 'number' &&
    isMoney(value.subtotal)
  );
}

// Any answer the drawer cannot draw: no network, a 4xx/5xx problem, or a body that is not a quote.
// The drawer shows one message for all of them with "Try again"; the details are for the console.
export class QuoteFailedError extends Error {
  override name = 'QuoteFailedError';
}

// Step 29d.7: `zoneId`, Bento's delivery area (lib/delivery-zone.ts), so the cart bar's answer has
// the zone's charge. Classic's drawer sends none, as before
export async function fetchQuote(
  lines: CartLine[],
  signal: AbortSignal,
  zoneId: string | null = null,
): Promise<ShopCartQuote> {
  // An AbortError (the shopper changed the cart again, or closed the drawer) is passed on as it
  // is: the drawer ignores it, because a newer request is already on its way or nobody is looking
  const response = await fetch('/api/cart/quote', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(zoneId === null ? { lines } : { lines, zoneId }),
    signal,
  });
  if (!response.ok) {
    throw new QuoteFailedError(`quote answered ${String(response.status)}`);
  }
  const body: unknown = await response.json();
  if (!isCartQuote(body)) throw new QuoteFailedError('quote answer has the wrong shape');
  return body;
}
