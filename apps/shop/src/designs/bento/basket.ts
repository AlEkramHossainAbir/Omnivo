import type { ShopCartQuote } from '@omnivo/contracts';

import type { CartLine } from '../../lib/cart';

// Step 29c.6: the pure rules of Bento's cart bar and cart drawer (docs/step-29c-bento-pages.en.md
// § 2.3 and § 3.3). No DOM and no request here, so the unit tests run them as they are.

// The cart as a string, to tell whether the quote on screen answers the cart as it is now. The
// cart keeps its lines in the order they were added, so the same cart is always the same string
export function cartKey(lines: readonly CartLine[]): string {
  return JSON.stringify(lines);
}

// The pages the bar stays off (spec § 2.3): the checkout has its own totals and button, and the
// order pages are about an order already placed, not the cart. `/checkout/` and not `/checkout`
// alone: a page like `/checkout-help` (none today) is not the checkout
const NO_BAR = [/^\/checkout(\/|$)/, /^\/order\//, /^\/t\//, /^\/track\/?$/];

export function basketBarShows(pathname: string): boolean {
  return !NO_BAR.some((rule) => rule.test(pathname));
}

// The free-delivery bar under the bar's amount and at the top of the drawer. The money comes from
// the server: `left` is the quote's own amount, never worked out here. Only the bar's width is a
// sum in the browser, and it is a share of the bar, not money: a rounding there moves a line by a
// pixel and charges nobody
export interface FreeDeliveryProgress {
  // The order reached the shop's threshold
  free: boolean;
  // What is still missing, as the quote sent it ('0.0000' once it is free)
  left: string;
  // How much of the bar is filled, 0 to 100, whole
  percent: number;
}

export function freeDeliveryProgress(quote: ShopCartQuote): FreeDeliveryProgress | null {
  const from = quote.freeDeliveryFrom;
  const left = quote.freeDeliveryLeft;
  // The shop has no free delivery (or an API from before step 29c.2, whose answer the contract's
  // default turns into null): no bar at all, rather than one that never fills
  if (from === null || left === null) return null;
  const whole = Number(from);
  const missing = Number(left);
  const free = quote.freeDelivery || missing <= 0;
  if (free || !(whole > 0)) return { free: true, left, percent: 100 };
  const percent = Math.round(((whole - missing) / whole) * 100);
  // Never a full bar before it is free (99.6% would round to 100), and never below an empty one
  return { free: false, left, percent: Math.min(99, Math.max(0, percent)) };
}
