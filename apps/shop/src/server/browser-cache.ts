import { designHas, type ShopDesignId } from '@omnivo/contracts';

// Step 29c.8: how long the browser may keep a browsing page of a shop with fast navigation. Astro's
// prefetch puts the page in the browser's HTTP cache, and the router's click asks for it again with
// fetch(); with no Cache-Control the browser goes to the server a second time, so the prefetch
// saved nothing. Chrome reuses the prefetched answer only while it is fresh (max-age=0 is not
// enough), so it gets a few seconds. Ten: enough for a hover, a touch or Load more ahead to be
// used, short enough that "changes show in the shop within a minute" stays close to true (the
// server's answers are at most 60 seconds old, plus these 10).
export const BROWSER_KEEP_SECONDS = 10;

// The pages a shopper browses, and the partials Load more and the search box fetch. Never the checkout, an order, a
// tracking link or /track: their answers are the shopper's own and must always be new. Page not
// found is a 404 and is never kept (the status check below).
const BROWSING = [
  /^\/$/,
  /^\/c\/[^/]+(\/more)?$/,
  /^\/search(\/(more|suggest))?$/,
  /^\/p\/[^/]+$/,
  /^\/pages\/[^/]+$/,
];

export function keepsInBrowser(design: ShopDesignId, method: string, pathname: string): boolean {
  return (
    designHas(design, 'fast_navigation') &&
    method === 'GET' &&
    BROWSING.some((pattern) => pattern.test(pathname))
  );
}

// Adds the header to a page's answer when keepsInBrowser() says so. `private`: only this
// browser, never Cloudflare or any shared cache (another shopper's cookies, another tenant's
// host). `Vary: Cookie`: an answer is used again only with the same cookies, so the language
// cookie (29d) or a placed order never brings back a page drawn for the old ones. A page that set
// its own Cache-Control keeps it.
export function addBrowserCache(
  design: ShopDesignId,
  request: Request,
  pathname: string,
  response: Response,
): void {
  if (!keepsInBrowser(design, request.method, pathname)) return;
  if (response.status !== 200 || response.headers.has('Cache-Control')) return;
  if (!(response.headers.get('Content-Type') ?? '').startsWith('text/html')) return;
  response.headers.set('Cache-Control', `private, max-age=${String(BROWSER_KEEP_SECONDS)}`);
  response.headers.append('Vary', 'Cookie');
}
