import type { TransitionBeforeSwapEvent } from 'astro:transitions/client';

import { markArrived } from './arrive';
import { watchAutoLoad } from './auto-load';
import { forgetList, keepMore, keptList, type NextPage } from './list-memory';
import { LIST_GREW } from './prefetch-target';

// Step 38: what Classic's list does in the browser: "Load More" (LoadMore.astro) adds the next cards
// in place from the partial, the phone's scroll presses it, and Back to a list puts back the cards it
// added (list-memory.ts). It was LoadMore.astro's own script until step 38; under the router it must
// be started once per visit (ClassicLayout.astro), so everything here listens on `document`.
// Bento's list-controls.ts does the same for Bento's markup.

// The list's address in the memory: path and search, never the #part
function addressOf(url: URL | Location): string {
  return `${url.pathname}${url.search}`;
}

// The tab's storage, or null where the browser refuses it (a sandboxed frame): Back then shows the
// first page, as with no memory
function storage(): Storage | null {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

// How long the live region stays empty before the words go in. A screen reader says a status when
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
  // A link cannot be disabled; aria-disabled says it, and the click handler ignores it
  if (loading) link.setAttribute('aria-disabled', 'true');
  else link.removeAttribute('aria-disabled');
}

// Points "Load More" at the page after the cards just added, or takes it away after the last page.
// Used on the page on screen and on the page the router is about to swap in (Back)
function pointAt(link: HTMLAnchorElement, next: NextPage | null): void {
  if (next === null) {
    link.closest('[data-load-more-box]')?.remove();
    return;
  }
  link.setAttribute('href', next.href);
  link.dataset.loadMore = next.more;
  link.dataset.prefetchNear = next.more;
}

// 'scroll': the shopper only scrolled, so nothing may take them off the page or move the focus
type Trigger = 'click' | 'scroll';

// True when the cards were added and there are more to come
async function loadMore(
  link: HTMLAnchorElement,
  partial: string,
  trigger: Trigger,
): Promise<boolean> {
  // A click follows the link instead. A scroll gives the button back, for the shopper to press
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
    // The page itself knows what to do: the next cards, or the first page of a changed list
    return link.isConnected ? giveUp() : false;
  }
  // The shopper opened a product while the cards were on their way: this list is gone, and its
  // cards must not be kept or announced on the page that took its place
  if (!link.isConnected) return false;

  // A <template> parses the HTML without running it or loading its pictures: the cards' images
  // start loading when they join the page, lazily like the others
  const template = document.createElement('template');
  template.innerHTML = html;
  const cards = template.content.querySelector('[data-listing-grid]');
  if (!cards) return giveUp();
  const items = [...cards.children];
  grid.append(...items);

  // The partial's own Load More: the page after these cards. getAttribute, not .href: a link in a
  // template belongs to a document with no address, so .href would not be this site's
  const nextLink = template.content.querySelector<HTMLAnchorElement>('a[data-load-more]');
  const nextHref = nextLink?.getAttribute('href');
  const nextMore = nextLink?.dataset.loadMore;
  const next: NextPage | null = nextHref && nextMore ? { href: nextHref, more: nextMore } : null;

  const store = storage();
  if (store) {
    keepMore(
      store,
      address,
      items.map((item) => item.outerHTML),
      next,
    );
  }
  // After keepMore: the kept HTML must not carry the marks, or Back would play the rise again
  markArrived(items);

  const hadFocus = trigger === 'click' || document.activeElement === link;
  pointAt(link, next);
  if (next === null) {
    // The last page. The focus was on the link that went away, so it moves to the first new card's
    // name, where the shopper reads on. After a scroll the focus was elsewhere and stays there
    if (hadFocus) items[0]?.querySelector<HTMLAnchorElement>('h3 a')?.focus();
  } else {
    setLoading(link, false);
    // The prefetch fetched the old partial and stopped watching the button. The page did not
    // change, so it is told to watch the new cards and the button's new address
    document.dispatchEvent(new Event(LIST_GREW));
  }
  announce(link, items.length);
  return next !== null;
}

// Back to a list: the router has fetched the list's first page and is about to swap it in. The kept
// cards go into that new page now, before the swap: the router puts the scroll place back right
// after the swap, so cards added later would come too late, and the shopper would land at the first
// page's end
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
  const link = event.newDocument.querySelector<HTMLAnchorElement>('a[data-load-more]');
  if (link) pointAt(link, kept.next);
}

// Called once per visit by ClassicLayout.astro
export function startClassicListControls(): void {
  // A full load of a list (the first page of a visit, a reload) shows the first page, so what an
  // earlier visit kept for it is stale
  const store = storage();
  if (store) forgetList(store, addressOf(window.location));

  document.addEventListener('click', (event) => {
    if (!(event.target instanceof Element)) return;
    const link = event.target.closest<HTMLAnchorElement>('a[data-load-more]');
    const partial = link?.dataset.loadMore;
    if (!link || partial === undefined || partial === '') return;
    // Ctrl, ⌘ or Shift opens the next page in a new tab or window: the browser's job, not ours
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
      return;
    }
    event.preventDefault();
    // A second click while the cards are on their way would add them twice
    if (link.hasAttribute('data-loading')) return;
    void loadMore(link, partial, 'click');
  });

  document.addEventListener('astro:before-swap', restore);

  // On a phone the scroll presses "Load More". Watched again on every page the router swaps in,
  // and stopped before the swap, so a button of the old page never loads into the new one
  let stopWatching: (() => void)[] = [];
  const stopAll = (): void => {
    for (const stop of stopWatching) stop();
    stopWatching = [];
  };
  const watch = (): void => {
    stopAll();
    stopWatching = [
      ...document.querySelectorAll<HTMLAnchorElement>('a[data-load-more][data-auto-load]'),
    ].map((link) =>
      watchAutoLoad(link, async () => {
        const partial = link.dataset.loadMore;
        return partial ? loadMore(link, partial, 'scroll') : false;
      }),
    );
  };
  document.addEventListener('astro:before-swap', stopAll);
  document.addEventListener('astro:page-load', watch);
  // This module may run after the first page's astro:page-load was sent. Watching twice is
  // harmless: watch() stops the old watchers first
  watch();
}
