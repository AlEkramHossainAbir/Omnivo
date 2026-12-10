import { $saved, toggleSaved } from '../../lib/saved';

// Step 29d.7 (wishlist, the guide's § 10.4): the heart on every Bento card. Like card-controls.ts,
// one listener on `document` for every card of every page (spec § 1.4: a module script runs once
// per visit), and the hearts follow the saved list after each change and each swap.
// The heart saves the card's chosen size (its data-listing, which a size chip changes), so a card
// shows "saved" only while the size on screen is the one saved.

function syncHearts(ids: readonly string[]): void {
  const saved = new Set(ids);
  for (const card of document.querySelectorAll<HTMLElement>('[data-bento-card]')) {
    const heart = card.querySelector<HTMLButtonElement>('[data-card-save]');
    const listingId = card.dataset.listing;
    if (!heart || listingId === undefined) continue;
    heart.setAttribute('aria-pressed', String(saved.has(listingId)));
  }
}

export function startSavedControls(): void {
  document.addEventListener('click', (event) => {
    if (!(event.target instanceof Element)) return;
    const card = event.target.closest<HTMLElement>('[data-bento-card]');
    if (!card) return;
    if (event.target.closest('[data-card-save]')) {
      const listingId = card.dataset.listing;
      if (listingId !== undefined) toggleSaved(listingId);
      return;
    }
    // A size chip changed the card's listing (card-controls.ts, whose listener ran first): the
    // heart now speaks for the new size
    if (event.target.closest('[data-card-option]')) syncHearts($saved.get());
  });

  // subscribe: at once with the stored list too, then on every change (this tab or another)
  $saved.subscribe((ids) => {
    syncHearts(ids);
  });
  // After a swap the cards are new elements, drawn by the server with every heart empty
  document.addEventListener('astro:page-load', () => {
    syncHearts($saved.get());
  });
}

// The saved page adds cards after the page loaded (its lookup); they get their hearts from here
export function markHearts(): void {
  syncHearts($saved.get());
}
