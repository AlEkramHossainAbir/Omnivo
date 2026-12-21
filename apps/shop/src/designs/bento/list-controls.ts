import type { TransitionBeforeSwapEvent } from 'astro:transitions/client';

import { markArrived } from '../../lib/arrive';
import { watchAutoLoad } from '../../lib/auto-load';
import { $cart } from '../../lib/cart';
import { syncCards } from './card-controls';
import { forgetList, keepMore, keptList, type NextPage } from '../../lib/list-memory';
import { LIST_GREW } from '../../lib/prefetch-target';

// Step 29c.5: what Bento's list page does in the browser (docs/step-29c-bento-pages.en.md § 3.1,
// § 1.8). Started once per visit by Layout.astro: a module script runs once (spec § 1.4), so
// everything here is a listener on `document` that serves the list of every page.
// - "Load more" (LoadMore.astro) adds the next cards in place from the partial, as Classic's does;
//   prefetch-intent.ts has usually fetched that partial already, so the cards come at once.
// - Back to a list puts back the cards "Load more" added (list-memory.ts).
// - A filter chip keeps the focus on the chip the shopper pressed (FilterRow.astro).

// The list's address in the memory: path and search, never the #part (a chip's link ends in
// #bento-filters, the same list)
function addressOf(url: URL | Location): string {
  return `${url.pathname}${url.search}`;
}

// The tab's storage, or null where the browser refuses it (a sandboxed frame): the list then works
// as Classic's, and Back shows the first page
function storage(): Storage | null {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

// How long the live region stays empty before the words go in: a screen reader says a status when
// its text changes, so two loads of "20 more products" need a change in between
const ANNOUNCE_DELAY = 100;

function announce(link: HTMLAnchorElement, count: number): void {
  const status = document.querySelector<HTMLElement>('[data-listing-status]');
  if (!status) return;
  const { loadedOne = '', loadedOther = '', numberLocale = 'en-IN' } = link.dataset;
  const one = new Intl.PluralRules(numberLocale).select(count) === 'one';
  const text = (one ? loadedOne : loadedOther).replace(
    '{{count}}',
    new Intl.NumberFormat(numberLocale).format(count),
  );
  status.textContent = '';
  window.setTimeout(() => {
    status.textContent = text;
  }, ANNOUNCE_DELAY);
}

function setLoading(link: HTMLAnchorElement, loading: boolean): void {
  link.toggleAttribute('data-loading', loading);
  // A link cannot be disabled: aria-busy says it is working, and the click handler ignores it
  if (loading) link.setAttribute('aria-busy', 'true');
  else link.removeAttribute('aria-busy');
}

// Points "Load more" at the page after the cards just added, or takes it away after the last page.
// Used on the page on screen and on the page the router is about to swap in (Back)
function pointAt(link: HTMLAnchorElement, next: NextPage | null): void {
  if (next === null) {
    link.closest('[data-load-more-box]')?.remove();
    return;
  }
  link.setAttribute('href', next.href);
  link.dataset.bentoMore = next.more;
  link.dataset.prefetchNear = next.more;
}

// 'scroll': the shopper only scrolled (lib/auto-load.ts), so nothing may take them off the page or
// move the focus
type Trigger = 'click' | 'scroll';

// True when the cards were added and there are more to come
async function loadMore(
  link: HTMLAnchorElement,
  partial: string,
  trigger: Trigger,
): Promise<boolean> {
  // A click loads the next page itself. A scroll gives the button back, for the shopper to press
  const giveUp = (): false => {
    if (trigger === 'click') window.location.assign(link.href);
    else setLoading(link, false);
    return false;
  };
  // Read now: by the time the cards come, the router may have opened another page
  const address = addressOf(window.location);
  const grid = document.querySelector<HTMLUListElement>('[data-listing-grid]');
  if (!grid) return giveUp();

  setLoading(link, true);
  let html: string;
  try {
    const response = await fetch(partial, { headers: { accept: 'text/html' } });
    if (!response.ok) throw new Error(`load more: ${String(response.status)}`);
    html = await response.text();
  } catch {
    // The page knows what to do: the next cards, or the first page of a list that changed. A full
    // load, not the router: the router would keep this page's scroll place on a page that is new
    return link.isConnected ? giveUp() : false;
  }
  // The shopper opened a product while the cards were on their way: this list is gone, and its
  // cards must not be kept or announced on the page that took its place
  if (!link.isConnected) return false;

  // A <template> parses the HTML without running it or loading its pictures: the cards' photos
  // start loading (lazily, like the others) when they join the page
  const template = document.createElement('template');
  template.innerHTML = html;
  const cards = template.content.querySelector('[data-listing-grid]');
  if (!cards) return giveUp();
  const items = [...cards.children];
  grid.append(...items);
  // The new cards were drawn with Add showing; a size already in the basket shows its stepper
  syncCards($cart.get());

  // The partial's own "Load more": the page after these cards. getAttribute, not .href: a link in
  // a template belongs to a document with no address, so .href would not be this site's
  const nextLink = template.content.querySelector<HTMLAnchorElement>('a[data-bento-more]');
  const nextHref = nextLink?.getAttribute('href');
  const nextMore = nextLink?.dataset.bentoMore;
  const next = nextHref && nextMore ? { href: nextHref, more: nextMore } : null;

  const store = storage();
  if (store) {
    keepMore(
      store,
      address,
      items.map((item) => item.outerHTML),
      next,
    );
  }
  // After keepMore: the kept HTML must not carry the marks, or Back would play the fade again
  markArrived(items);

  const hadFocus = trigger === 'click' || document.activeElement === link;
  pointAt(link, next);
  if (next === null) {
    // The last page. The focus was on the button that went away, so it moves to the first new
    // card's link, where the shopper reads on. After a scroll the focus was elsewhere and stays
    // there: moving it would also make the page jump
    if (hadFocus) items[0]?.querySelector<HTMLAnchorElement>('[data-card-link]')?.focus();
  } else {
    setLoading(link, false);
    // prefetch-intent.ts fetched the old address and stopped watching the button. The button is
    // still near the screen, so the event makes it watch again and fetch the page after these
    document.dispatchEvent(new Event(LIST_GREW));
  }
  announce(link, items.length);
  return next !== null;
}

// Back to a list (spec § 1.8): the router has fetched the list's first page and is about to swap it
// in. The kept cards go into that new page now, before the swap: the router puts the scroll place
// back right after the swap and before astro:after-swap, so cards added later would come too late
// and the shopper would land at the first page's end
function restore(event: TransitionBeforeSwapEvent): void {
  const store = storage();
  if (!store) return;
  const address = addressOf(event.to);
  if (event.navigationType !== 'traverse') {
    // A visit that is not Back starts from the first page; what an earlier visit kept goes
    forgetList(store, address);
    return;
  }
  const kept = keptList(store, address);
  const grid = event.newDocument.querySelector('[data-listing-grid]');
  if (kept === null || grid === null) return;
  const template = event.newDocument.createElement('template');
  template.innerHTML = kept.cards.join('');
  grid.append(template.content);
  const link = event.newDocument.querySelector<HTMLAnchorElement>('a[data-bento-more]');
  if (link) pointAt(link, kept.next);
}

export function startListControls(): void {
  // A full load of a list (the first page of a visit, a reload) shows the first page, so what an
  // earlier visit kept for it is stale
  const store = storage();
  if (store) forgetList(store, addressOf(window.location));

  // The filter chip pressed last, until the page it opens has loaded
  let pressedChip: string | null = null;

  document.addEventListener('click', (event) => {
    if (!(event.target instanceof Element)) return;

    // A filter chip or a sort: remember which, so its twin on the new page gets the focus
    const chip = event.target.closest<HTMLElement>('[data-filter-chip]');
    if (chip?.tagName === 'A') pressedChip = chip.dataset.filterChip ?? null;

    const link = event.target.closest<HTMLAnchorElement>('a[data-bento-more]');
    const partial = link?.dataset.bentoMore;
    if (!link || partial === undefined || partial === '') return;
    // Ctrl, ⌘ or Shift opens the next page in a new tab or window: the browser's job
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
      return;
    }
    event.preventDefault();
    // A second click while the cards are on their way would add them twice
    if (link.hasAttribute('data-loading')) return;
    void loadMore(link, partial, 'click');
  });

  document.addEventListener('astro:before-swap', restore);

  // On a phone the scroll presses "Load more". Watched again on every page the router swaps in
  let stopWatching: (() => void)[] = [];
  document.addEventListener('astro:before-swap', () => {
    for (const stop of stopWatching) stop();
    stopWatching = [];
  });
  document.addEventListener('astro:page-load', () => {
    for (const stop of stopWatching) stop();
    stopWatching = [
      ...document.querySelectorAll<HTMLAnchorElement>('a[data-bento-more][data-auto-load]'),
    ].map((link) =>
      watchAutoLoad(link, async () => {
        const partial = link.dataset.bentoMore;
        return partial ? loadMore(link, partial, 'scroll') : false;
      }),
    );
  });

  // The router moves the focus to the new page's top. After a filter chip the shopper is still on
  // the same list, at the same row (the link's #bento-filters), so the focus goes back to that chip.
  // preventScroll: the router has already put the row where it belongs
  document.addEventListener('astro:page-load', () => {
    const key = pressedChip;
    pressedChip = null;
    if (key === null) return;
    document
      .querySelector<HTMLElement>(`[data-filter-chip="${CSS.escape(key)}"]`)
      ?.focus({ preventScroll: true });
  });
}
