import {
  shopAccountSavedChangeSchema,
  shopTrackRequestSchema,
  type ShopOrderLine,
} from '@omnivo/contracts';

import type { ShopSource } from '../data/types';
import type { Reorder } from '../lib/reorder';
import { endsSession } from './account';
import { accountSession, clearAccountCookie, orderTokens, type CookieOptions } from './cookies';
import { problemResponse, readBody, sourceFailed } from './problem';

// Step 35a: the two account routes a script calls: "Order again" and the saved items.

function signedOut(options: CookieOptions): Response {
  return problemResponse(404, 'shop_account_signed_out', 'Nobody is signed in in this browser.', {
    headers: { 'Set-Cookie': clearAccountCookie(options) },
  });
}

// The /track form's order number, without its phone: the cookies say whose order it is
const reorderBody = shopTrackRequestSchema.pick({ orderNo: true });

// The order's lines, when this browser may see it: it is in the signed-in shopper's account, or this
// browser placed it. null for anything else, as on /order/<no>
async function linesOf(
  request: Request,
  source: ShopSource,
  orderNo: string,
): Promise<ShopOrderLine[] | null> {
  const session = accountSession(request);
  if (session !== null) {
    const result = await source.accounts.order(session, orderNo);
    if (result.ok) return result.value.lines;
  }
  const token = orderTokens(request).get(orderNo);
  return token === undefined ? null : ((await source.order(orderNo, token))?.lines ?? null);
}

// What an old order puts in the cart today: the listings the shop still sells and has in stock, and
// the names of the others, so the shopper is told instead of finding them missing. No prices: the
// cart's own quote asks for today's
export async function answerReorder(request: Request, source: ShopSource): Promise<Response> {
  const body = await readBody(request, reorderBody);
  if (!body.ok) return body.response;
  try {
    const lines = await linesOf(request, source, body.data.orderNo);
    if (lines === null) return problemResponse(404, 'not_found', 'This browser has no such order.');
    const listings = await source.lookup(lines.map((line) => line.listingId));
    const inStock = new Set(listings.filter((found) => found.inStock).map((found) => found.id));
    const answer: Reorder = {
      lines: lines
        .filter((line) => inStock.has(line.listingId))
        .map(({ listingId, quantity }) => ({ listingId, quantity })),
      missing: lines.filter((line) => !inStock.has(line.listingId)).map((line) => line.name),
    };
    return Response.json(answer, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    return sourceFailed('order again', error);
  }
}

// The saved items (lib/saved-account.ts): what the device changed, answered with the whole list
export async function answerSaved(
  request: Request,
  source: ShopSource,
  options: CookieOptions,
): Promise<Response> {
  const session = accountSession(request);
  if (session === null) return signedOut(options);
  const body = await readBody(request, shopAccountSavedChangeSchema);
  if (!body.ok) return body.response;
  try {
    const result = await source.accounts.saved(session, body.data);
    if (result.ok) {
      return Response.json(result.value, { headers: { 'Cache-Control': 'no-store' } });
    }
    if (endsSession(result)) return signedOut(options);
    throw new Error(`the saved items were refused (${result.code})`);
  } catch (error) {
    return sourceFailed('saved items', error);
  }
}
