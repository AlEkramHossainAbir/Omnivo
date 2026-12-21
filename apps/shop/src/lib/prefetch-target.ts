// Step 29c: which addresses Bento's intent prefetch may ask for (docs/step-29c-bento-pages.en.md
// § 1.5). Its own file with no browser or Astro import, so the rules run in the unit tests;
// prefetch-intent.ts does the listening. Shared by both designs since step 38.

// After Load More added cards in place: the page did not change, so astro:page-load does not come.
// The list's code sends this, and the prefetch watches the new cards and the button's new address
export const LIST_GREW = 'shop:list-grew';

// Never fetched ahead: the API's routes (a quote, an order), the checkout and its steps, and the
// order pages. They answer no-store, they belong to one shopper, and a request made only because a
// finger passed over a link must never start anything
const NEVER = ['/api', '/checkout', '/order'];

// The address to prefetch for a link's href, or null when it must not be prefetched. `here` is the
// page on screen: the href is read against it, as the browser reads a relative link
export function prefetchTarget(href: string, here: URL): string | null {
  let url: URL;
  try {
    url = new URL(href, here);
  } catch {
    return null;
  }
  // Another site (a social page, the courier's tracking page): the router does not handle it, and
  // fetching it would only tell that site the shopper was looking
  if (url.origin !== here.origin) return null;
  // The page on screen. A link to #reviews on the same page is the same page too
  if (url.pathname === here.pathname && url.search === here.search) return null;
  if (NEVER.some((path) => url.pathname === path || url.pathname.startsWith(`${path}/`))) {
    return null;
  }
  // Without the #part: /p/neem and /p/neem#photos are one page, fetched once
  url.hash = '';
  return url.href;
}
