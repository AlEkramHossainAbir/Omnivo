// A list's Load More pressed by the scroll, on a phone: the next cards come when the button is
// near the screen. Shared by Classic's LoadMore.astro and Bento's list-controls.ts, so both designs
// follow one rule; each keeps its own way to add the cards (`load`).

// 60 cards, then the button: with no end to the list the footer (the hotline, the policies) could
// never be reached
const AUTO_LOADS = 3;
// Less than a phone's screen ahead, so the cards are there before the shopper is
const NEAR = '600px 0px';
// Below Tailwind's md, where the phone layout applies
const PHONE = '(max-width: 767px)';

// The scroll may load this button's cards now. Bento's prefetch asks too: a button that is about to
// load its cards needs no second request for them
export function loadsByScroll(link: Element): boolean {
  return link.hasAttribute('data-auto-load') && window.matchMedia(PHONE).matches;
}

// `load` answers true when it added cards and there are more to come. The attribute goes with the
// last load the scroll may start, or with one that failed: the button then waits for a press.
// Returns the way to stop watching, for a page that is swapped away
export function watchAutoLoad(link: HTMLAnchorElement, load: () => Promise<boolean>): () => void {
  // An old browser without the observer keeps the button alone
  if (!('IntersectionObserver' in window)) return () => undefined;
  let loads = 0;
  const observer = new IntersectionObserver(
    (entries) => {
      // The last entry is how things are now; the ones before it are already history
      if (entries.at(-1)?.isIntersecting !== true || !loadsByScroll(link)) return;
      // The shopper pressed the button first: that load is on its way
      if (link.hasAttribute('data-loading')) return;
      loads += 1;
      if (loads >= AUTO_LOADS) link.removeAttribute('data-auto-load');
      void load().then((hasNext) => {
        if (!hasNext) link.removeAttribute('data-auto-load');
        // The observer speaks only when something changes, and a button still near the screen has
        // not changed. Watching it again makes it say where the button is now
        observer.unobserve(link);
        if (link.isConnected && link.hasAttribute('data-auto-load')) observer.observe(link);
      });
    },
    { rootMargin: NEAR },
  );
  observer.observe(link);
  return () => {
    observer.disconnect();
  };
}
