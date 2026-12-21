import { prefetch } from 'astro:prefetch';

import { loadsByScroll } from './auto-load';
import { LIST_GREW, prefetchTarget } from './prefetch-target';

// Step 29c: layer B of fast navigation (docs/step-29c-bento-pages.en.md § 1.5). Fetches the next
// page while the pointer or the finger is on its link, so the router's swap (layer A) has the page
// already when the click comes. astro.config.ts turns Astro's prefetch on with prefetchAll: false,
// so nothing is fetched ahead unless this script asks; only Bento's layout runs it.
// Astro's prefetch() does the fetching: it skips an address it fetched before, and on Save-Data or
// a 2G connection it fetches nothing unless told to (ignoreSlowConnection).
// Shared by both designs since step 38 (src/designs/bento/ until then); Classic's layout runs it too.

// The mouse must rest on a link this long. A shopper's mouse reaches a link 200–300ms before the
// click; a link the mouse only crosses on its way somewhere is left alone
const HOVER_MS = 60;
// On a touch screen, a card fetched ahead once it has been on the screen this long, at most this
// many per page (about two screens of the phone's two-column grid)
const VISIBLE_MS = 400;
const VISIBLE_MAX = 6;
// "Load more": the next page of the list is fetched when the button comes this close to the screen
const NEAR = '600px 0px';

// The address to fetch for whatever is under the pointer, or null. A link that must load the whole
// page (data-astro-reload: the payment forms' links, the language switch), opens another tab or
// downloads a file is never fetched ahead
function targetOf(target: EventTarget | null): string | null {
  const anchor = target instanceof Element ? target.closest('a[href]') : null;
  if (!(anchor instanceof HTMLAnchorElement)) return null;
  if (anchor.hasAttribute('data-astro-reload') || anchor.hasAttribute('download')) return null;
  if (anchor.target !== '' && anchor.target !== '_self') return null;
  return prefetchTarget(anchor.href, new URL(window.location.href));
}

// The watchers of one page's cards and "Load more". Made after the first load and after every swap,
// and stopped before the next swap, so a card of the old page never starts a fetch from the new one
function watchPage(): () => void {
  const observers: IntersectionObserver[] = [];
  const timers = new Map<Element, number>();

  // Cards only on a screen with no hover (a phone): with a mouse, hover is enough and costs nothing
  if (window.matchMedia('(hover: none)').matches) {
    const fetched = new Set<string>();
    const cards = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const card = entry.target;
          if (!entry.isIntersecting) {
            window.clearTimeout(timers.get(card));
            timers.delete(card);
            continue;
          }
          const url = targetOf(card);
          if (url === null || timers.has(card)) continue;
          timers.set(
            card,
            window.setTimeout(() => {
              timers.delete(card);
              cards.unobserve(card);
              if (fetched.size >= VISIBLE_MAX || fetched.has(url)) return;
              fetched.add(url);
              // Without ignoreSlowConnection: on Save-Data or 2G, Astro fetches nothing here
              prefetch(url);
            }, VISIBLE_MS),
          );
        }
      },
      // Half the card on the screen counts as "on the screen"
      { threshold: 0.5 },
    );
    // A card marks its own link (Bento 29c.4, Classic 38.5). An attribute, so a link elsewhere
    // never joins in
    for (const card of document.querySelectorAll('a[data-prefetch-visible]')) cards.observe(card);
    observers.push(cards);
  }

  // "Load more" names the next page's address itself (its partial, /c/<slug>/more?cursor=…), which
  // is not the link's href (that one loads the whole next page when the script has not run)
  const near = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting || !(entry.target instanceof HTMLElement)) continue;
        near.unobserve(entry.target);
        // On a phone the scroll loads these cards now (list-controls.ts): no second request
        if (loadsByScroll(entry.target)) continue;
        const url = prefetchTarget(
          entry.target.dataset.prefetchNear ?? '',
          new URL(window.location.href),
        );
        if (url !== null) prefetch(url);
      }
    },
    { rootMargin: NEAR },
  );
  for (const button of document.querySelectorAll('[data-prefetch-near]')) near.observe(button);
  observers.push(near);

  return () => {
    for (const observer of observers) observer.disconnect();
    for (const timer of timers.values()) window.clearTimeout(timer);
    timers.clear();
  };
}

// Called once per visit by Bento's layout. A module script runs once, not once per page (spec
// § 1.4), so the listeners here are on `document` and live for the whole visit; only the page's own
// watchers are made again after each swap
export function startIntentPrefetch(): void {
  let hovered: Element | null = null;
  let hoverTimer = 0;

  const leave = (): void => {
    window.clearTimeout(hoverTimer);
    hovered = null;
  };

  // Pointer events, mouse only: a finger also sends a pointerover, and its own rule is below
  document.addEventListener(
    'pointerover',
    (event) => {
      if (event.pointerType !== 'mouse' || !(event.target instanceof Element)) return;
      const anchor = event.target.closest('a[href]');
      // Moving from a card's photo to its name stays on the same link: the timer keeps running
      if (anchor === hovered) return;
      leave();
      const url = targetOf(anchor);
      if (anchor === null || url === null) return;
      hovered = anchor;
      hoverTimer = window.setTimeout(() => {
        prefetch(url);
      }, HOVER_MS);
    },
    { passive: true },
  );
  document.addEventListener(
    'pointerout',
    (event) => {
      if (event.pointerType !== 'mouse' || hovered === null) return;
      // Still inside the link (from the photo to the name): not a leave
      if (event.relatedTarget instanceof Node && hovered.contains(event.relatedTarget)) return;
      leave();
    },
    { passive: true },
  );

  // A finger on a link: the click follows in 80–150ms, so fetch now, even on a slow connection
  // (the page is about to be asked for anyway)
  document.addEventListener(
    'touchstart',
    (event) => {
      const url = targetOf(event.target);
      if (url !== null) prefetch(url, { ignoreSlowConnection: true });
    },
    { passive: true },
  );

  // The page's own watchers. astro:page-load comes after the first load and after every swap, but
  // this module may run after the first one was sent, so the watchers are made now too; making them
  // twice is harmless, because each time the old ones are stopped first
  let stop = watchPage();
  document.addEventListener('astro:page-load', () => {
    stop();
    stop = watchPage();
  });
  // Step 29c.5: "Load more" added cards in place (list-controls.ts) and now points at the next page.
  // The page did not change, so astro:page-load does not come: the watchers are made again here,
  // for the button's new address and the new cards. Astro's prefetch() skips what it fetched before
  document.addEventListener(LIST_GREW, () => {
    stop();
    stop = watchPage();
  });
  // Before the old page's elements go: their timers and observers stop with them
  document.addEventListener('astro:before-swap', () => {
    leave();
    stop();
    stop = () => undefined;
  });
}
