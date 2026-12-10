import type { ShopCartQuote } from '@omnivo/contracts';
import { atom, onMount } from 'nanostores';

import { $cart, removeFromCart, type CartLine } from '../../lib/cart';
import { $deliveryZone } from '../../lib/delivery-zone';
import { fetchQuote } from '../../lib/quote';
import { cartKey } from './basket';

// Step 29c.6: the prices of the cart, for Bento's cart bar and cart drawer together
// (docs/step-29c-bento-pages.en.md § 2.3 and § 3.3). Classic's drawer asks for its own quote while
// it is open; Bento's bar shows the amount on every page, so the two would ask twice for the same
// cart. One store asks once, and both draw its answer.
// It asks only while someone listens: the bar listens while it shows, the drawer while it is open.
// A module runs once per visit (the router never loads it again), so the answer stays across page
// changes, and a click to another page asks for nothing.

export type BasketQuote =
  // An empty cart, or nobody has asked yet
  | { status: 'none' }
  // The first answer is on its way; nothing can be drawn
  | { status: 'loading' }
  // No answer could be drawn. Old prices could be wrong now, so they are gone
  | { status: 'failed' }
  // `fresh`: the quote answers the cart as it is now. While a newer cart is being priced it is
  // false, and the amounts are drawn faded (60%). `removed` counts the listings this answer said the
  // shop no longer sells, which have left the cart (the drawer says so to a screen reader)
  | { status: 'ready'; quote: ShopCartQuote; fresh: boolean; removed: number };

export const $basketQuote = atom<BasketQuote>({ status: 'none' });

// The same pause as Classic's drawer: five quick clicks on "one more" make one request, not five
const QUOTE_DELAY = 250;

// The cart the quote on screen answers. '' means "none": the next change asks at once
let quotedKey = '';
let timer: ReturnType<typeof setTimeout> | undefined;
let controller: AbortController | undefined;

function stopAsking(): void {
  clearTimeout(timer);
  // An answer for a cart that no longer exists, or for nobody, is never drawn
  controller?.abort();
  controller = undefined;
}

function ask(delay: number): void {
  clearTimeout(timer);
  timer = setTimeout(() => {
    void load();
  }, delay);
}

async function load(): Promise<void> {
  const lines = $cart.get();
  if (lines.length === 0) return;
  // One request at a time: the older one's answer is for a cart that no longer exists
  controller?.abort();
  const mine = new AbortController();
  controller = mine;

  let quote: ShopCartQuote;
  try {
    // Step 29d.7: with the delivery area the header picked, so the answer has its charge
    quote = await fetchQuote(lines, mine.signal, $deliveryZone.get());
  } catch (error) {
    if (mine.signal.aborted) return;
    console.error(error);
    quotedKey = '';
    $basketQuote.set({ status: 'failed' });
    return;
  }
  if (mine !== controller) return;

  // Listings the shop no longer sells leave the stored cart. The rest of the answer is still right
  // without them (they add nothing to the subtotal), so it counts as the answer for the cart that is
  // left, and removing them asks for nothing again (Classic's drawer does the same)
  const gone = new Set(
    quote.lines.filter((line) => line.status === 'unavailable').map((line) => line.listingId),
  );
  quotedKey = cartKey(lines.filter((line) => !gone.has(line.listingId)));
  $basketQuote.set({
    status: 'ready',
    quote,
    fresh: cartKey($cart.get()) === quotedKey,
    removed: gone.size,
  });
  if (gone.size > 0) removeFromCart(gone);
}

// The cart changed: a click on a card, the stepper in the drawer, another tab. The count on screen
// follows $cart at once; this only says whether the amounts are today's answer, and asks again
function cartChanged(lines: readonly CartLine[]): void {
  if (lines.length === 0) {
    stopAsking();
    quotedKey = '';
    $basketQuote.set({ status: 'none' });
    return;
  }
  const key = cartKey(lines);
  const current = $basketQuote.get();
  if (current.status === 'ready') {
    const fresh = key === quotedKey;
    if (current.fresh !== fresh) $basketQuote.set({ ...current, fresh });
  } else if (current.status === 'none') {
    $basketQuote.set({ status: 'loading' });
  }
  // A failure stays on screen until "Try again" or a newer cart is being priced
  if (key === quotedKey) return;
  ask(quotedKey === '' ? 0 : QUOTE_DELAY);
}

// The first listener starts the asking; a second after the last one leaves (nanostores waits that
// long before it calls the cleanup), it stops. So the bar moving from one page to the next, which
// takes it out of the page and puts it back, never asks again
onMount($basketQuote, () => {
  // subscribe, not listen: it runs at once with the cart as it is, so the first answer is asked
  // for without waiting for a change
  const stop = $cart.subscribe(cartChanged);
  // Step 29d.7: a new delivery area changes the charge, not the cart: the same cart is priced again.
  // listen, not subscribe: the zone as it is now is already in the first request
  const stopZone = $deliveryZone.listen(() => {
    askAgain();
  });
  return () => {
    stop();
    stopZone();
    stopAsking();
    // Nobody saw the prices for a while: the next listener asks again, and never trusts this one
    quotedKey = '';
    $basketQuote.set({ status: 'none' });
  };
});

// Opening the drawer, and "Try again": the shop may have changed a price since the last answer, so
// the cart is priced again at once. The old answer stays on screen, faded, until the new one comes
export function askAgain(): void {
  if ($cart.get().length === 0) return;
  quotedKey = '';
  const current = $basketQuote.get();
  if (current.status === 'ready') $basketQuote.set({ ...current, fresh: false });
  else $basketQuote.set({ status: 'loading' });
  ask(0);
}
