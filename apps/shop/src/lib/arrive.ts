// Cards that Load More adds fade in one after another (shop.css → card-arrive), so a long list
// grows smoothly instead of jumping. Shared by Classic's LoadMore and Bento's list-controls.
//
// The marks come off when the card's own animation ends: Bento keeps the cards' HTML for Back
// (list-controls.ts), and a card put back must not play it again. The check on the target matters
// because animationend bubbles: a child's animation (the stepper's pop) would end it early.
// Under reduced motion no animation runs and no event comes; the marks then stay, doing nothing.

const MAX_STEP = 7;

export function markArrived(items: readonly Element[]): void {
  items.forEach((item, index) => {
    if (!(item instanceof HTMLElement)) return;
    item.style.setProperty('--arrive-step', String(Math.min(index, MAX_STEP)));
    item.dataset.arrived = '';
    const done = (event: AnimationEvent): void => {
      if (event.target !== item) return;
      item.removeEventListener('animationend', done);
      delete item.dataset.arrived;
      item.style.removeProperty('--arrive-step');
    };
    item.addEventListener('animationend', done);
  });
}
