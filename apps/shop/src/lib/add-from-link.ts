import { ensureInCart } from './cart';

// A shared link, /p/<slug>?add=1: the product is in the cart when the page opens. Facebook's
// crawler runs no script, so it never adds anything.

// How long Classic's "Add to cart" button shows its tick, as after a click on it
const ADDED_FOR = 1400;

// The address without `add`, or null when it does not ask for an add. Other parameters stay
export function addressWithoutAdd(address: string): string | null {
  const url = new URL(address);
  if (url.searchParams.get('add') !== '1') return null;
  url.searchParams.delete('add');
  return `${url.pathname}${url.search}${url.hash}`;
}

function addFromLink(): void {
  const address = addressWithoutAdd(window.location.href);
  if (address === null) return;

  // The page's own buy button names the listing: Classic's "Place Order" or Bento's "Order now".
  // Out of stock it is disabled (Classic) or not there (Bento), so nothing is added
  const buy = document.querySelector<HTMLButtonElement>(
    '[data-place-order]:enabled, [data-order-now]:enabled',
  );
  const listingId = buy?.dataset.placeOrder ?? buy?.dataset.orderNow;
  if (listingId !== undefined && listingId !== '') {
    // Never a second piece: the shopper may open the same link again
    ensureInCart(listingId);
    // Bento's button turns into its stepper by itself
    const button = document.querySelector(`[data-add-to-cart="${CSS.escape(listingId)}"]`);
    button?.setAttribute('data-added', '');
    window.setTimeout(() => {
      button?.removeAttribute('data-added');
    }, ADDED_FOR);
  }

  // Without `add`, a reload after the shopper took the product out does not bring it back. The
  // history entry keeps its state: Astro's router (Bento) keeps its place in the history there
  window.history.replaceState(window.history.state, '', address);
}

export function startAddFromLink(): void {
  // After every module script has run: the cart button must be listening already, or it takes the
  // new count for the stored cart and does not say "Added to cart"
  if (document.readyState === 'loading' || document.readyState === 'interactive') {
    document.addEventListener('DOMContentLoaded', addFromLink, { once: true });
  } else {
    addFromLink();
  }
}
