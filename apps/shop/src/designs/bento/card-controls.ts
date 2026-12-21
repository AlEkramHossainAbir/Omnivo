import { formatNumber } from '@omnivo/i18n/format';
import { navigate } from 'astro:transitions/client';

import { $cart, ensureInCart, stepInCart, type CartLine } from '../../lib/cart';
import { photoTransitionName } from '../../lib/photo';

// Step 29c.4: what makes Bento's cards work (designs/bento/ProductCard.astro): the size chips, Add
// and the stepper. Started once per visit by Layout.astro. A module script runs once (the router
// never loads it again, spec § 1.4), so everything here is one listener on `document` that serves
// the cards of every page, and a sync that runs after every swap and every cart change. A card
// holds no state the cart does not: what it shows is worked out from $cart each time, so a change
// in another tab, in the cart drawer or on another card of the same size shows on every card.
// Step 29c.5: the product page's Add and stepper are a "card" here too (ProductInfo.astro marks its
// buttons with the same data attributes), so they need no script of their own.

// The page's language, for the count's digits (৩ in a Bangla shop). Read each time: the router
// swaps <html>'s attributes too, and a shop's language can change between two pages (29d)
function language(): 'en' | 'bn' {
  return document.documentElement.lang === 'bn' ? 'bn' : 'en';
}

interface CardParts {
  add: HTMLButtonElement;
  stepper: HTMLElement;
  quantity: HTMLElement;
  soldOut: HTMLButtonElement;
}

// The card's buttons, or null for markup that is not a whole card (never thrown: one broken card
// must not stop the others)
function partsOf(card: HTMLElement): CardParts | null {
  const add = card.querySelector<HTMLButtonElement>('[data-card-add]');
  const stepper = card.querySelector<HTMLElement>('[data-card-stepper]');
  const quantity = card.querySelector<HTMLElement>('[data-card-qty]');
  const soldOut = card.querySelector<HTMLButtonElement>('[data-card-sold-out]');
  return add && stepper && quantity && soldOut ? { add, stepper, quantity, soldOut } : null;
}

// Shows the one of Add, the stepper and Out of stock that fits the chosen size and the cart
function syncCard(card: HTMLElement, lines: readonly CartLine[]): void {
  const parts = partsOf(card);
  if (!parts) return;
  const soldOut = card.hasAttribute('data-sold-out');
  const count = lines.find((line) => line.listingId === card.dataset.listing)?.quantity ?? 0;
  parts.soldOut.hidden = !soldOut;
  parts.add.hidden = soldOut || count > 0;
  parts.stepper.hidden = soldOut || count === 0;
  if (count === 0) return;

  const text = formatNumber(count, language());
  if (parts.quantity.textContent === text) return;
  parts.quantity.textContent = text;
  // The count's pop (bento.css → bento-pop). A class taken off and put back in the same frame does
  // not start the animation again, so it goes back on in the next frame
  const { quantity } = parts;
  quantity.classList.remove('bento-pop');
  requestAnimationFrame(() => {
    quantity.classList.add('bento-pop');
  });
}

// Step 29c.5: exported for list-controls.ts, which adds "Load more"'s cards after the cart was read
export function syncCards(lines: readonly CartLine[]): void {
  for (const card of document.querySelectorAll<HTMLElement>('[data-bento-card]')) {
    syncCard(card, lines);
  }
}

// A chip: the card now shows and buys that size. Everything it needs was written on the chip by
// the server (its address, its prices already formatted, its stock), so nothing is fetched
function choose(card: HTMLElement, chip: HTMLButtonElement): void {
  const { cardOption, href, price, was, wasLabel, off, inStock } = chip.dataset;
  if (cardOption === undefined) return;
  card.dataset.listing = cardOption;
  card.toggleAttribute('data-sold-out', inStock !== 'true');
  for (const other of card.querySelectorAll<HTMLButtonElement>('[data-card-option]')) {
    other.setAttribute('aria-pressed', String(other === chip));
  }

  const link = card.querySelector<HTMLAnchorElement>('[data-card-link]');
  if (link && href !== undefined) link.href = href;
  const priceText = card.querySelector('[data-card-price]');
  if (priceText && price !== undefined) priceText.textContent = price;
  const wasBox = card.querySelector<HTMLElement>('[data-card-was-box]');
  const wasText = card.querySelector('[data-card-was]');
  const wasSpoken = card.querySelector('[data-card-was-label]');
  if (wasBox && wasText && wasSpoken) {
    wasBox.hidden = was === undefined || was === '';
    wasText.textContent = was ?? '';
    wasSpoken.textContent = wasLabel ?? '';
  }
  const offPill = card.querySelector<HTMLElement>('[data-card-off]');
  if (offPill) {
    offPill.hidden = off === undefined || off === '';
    offPill.textContent = off ?? '';
  }
  syncCard(card, $cart.get());
}

// Step 29c.5 (spec § 1.7, D7): the card's photo moves into the product page's gallery. The View
// Transitions API pairs two elements by their view-transition-name, and a name must be on one
// element only, or the browser skips the whole animation. A product can be on a page twice (a
// collection row and "Shop everything"), so no card has a name until its link is clicked; then only
// that card gets its listing's name, the one the gallery always has (ProductBody.astro). The click
// comes before the router takes its picture of the old page, so the name is there in time
function namePhoto(card: HTMLElement): void {
  const box = card.querySelector<HTMLElement>('[data-card-photo]');
  const listingId = card.dataset.listing;
  if (box && listingId !== undefined) box.style.viewTransitionName = photoTransitionName(listingId);
}

export function startCardControls(): void {
  document.addEventListener('click', (event) => {
    if (!(event.target instanceof Element)) return;

    // Step 29c.5: the product page's "Order now": the size goes into the cart once (never a second
    // piece, as Classic's Place Order), then the checkout opens through the router, not a full load
    const orderNow = event.target.closest<HTMLButtonElement>('[data-order-now]');
    const orderId = orderNow?.dataset.orderNow;
    if (orderId !== undefined && orderId !== '') {
      ensureInCart(orderId);
      void navigate('/checkout');
      return;
    }

    const card = event.target.closest<HTMLElement>('[data-bento-card]');
    const listingId = card?.dataset.listing;
    if (!card || listingId === undefined) return;

    if (event.target.closest('[data-card-link]')) {
      namePhoto(card);
      return;
    }

    const chip = event.target.closest<HTMLButtonElement>('[data-card-option]');
    if (chip) {
      choose(card, chip);
      return;
    }

    const step = event.target.closest<HTMLButtonElement>('[data-card-add], [data-card-step]');
    if (!step || card.hasAttribute('data-sold-out')) return;
    stepInCart(listingId, step.dataset.cardStep === '-1' ? -1 : 1);

    // The button pressed may have just been hidden (Add turns into the stepper, the minus at one
    // turns back into Add). The focus then goes to what took its place, never to <body>, so a
    // keyboard shopper can press again where they were. `closest('[hidden]')`, not `step.hidden`:
    // the minus is never hidden itself, the stepper around it is
    const parts = partsOf(card);
    if (!parts || step.closest('[hidden]') === null) return;
    const next = parts.add.hidden
      ? parts.stepper.querySelector<HTMLButtonElement>('[data-card-step="1"]')
      : parts.add;
    next?.focus();
  });

  // subscribe, not listen: it runs at once too, with the stored cart (its first subscriber loads
  // it), so the first page's cards show their steppers without waiting for a change. Every later
  // change (this tab or another) runs it again
  $cart.subscribe((lines) => {
    syncCards(lines);
  });
  // After a swap the cards are new elements, drawn by the server with Add showing
  document.addEventListener('astro:page-load', () => {
    syncCards($cart.get());
  });
}
