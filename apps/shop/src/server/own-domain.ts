// Step 29f (decision G5): once a shop's own domain is active, its subdomain sends every visit on
// to the same address on that domain with a 301, so a shopper and a search engine see one address.
// A plain function of the request and the shop's answer, so the tests check the rules without
// Astro (src/middleware.ts calls it).

// How long a browser may keep the 301. A 301 with no Cache-Control is kept for good by most
// browsers, so a shopper who once followed it would still be sent to the domain after it stopped
// working, and G6 promises the subdomain works again then. One hour: short enough for that, long
// enough that a returning shopper does not ask the subdomain on every click. `private` keeps it
// out of Cloudflare's cache: the answer depends on the shop's state, not on the address alone.
export const REDIRECT_KEEP_SECONDS = 3600;

// The paths that stay on the address they were asked on. Each of them reads something the browser
// keeps for this one host (a cookie, or the cart and saved items in localStorage), which the own
// domain does not have:
// - /checkout and everything under it: the cart (localStorage), the checkout cookie of the phone
//   code and the payment (/checkout/verify, /checkout/paid), and the fake gateway's page, whose
//   form posts back to this host. A payment that left from the subdomain comes back to it (the
//   API's checkoutAddress()), then goes on to /checkout/paid with a GET: a 301 there would lose
//   the order
// - /order/<no>: the cookie that says this browser placed the order
// - /account and everything under it (step 35a): the sign-in's cookies, and the orders cookie whose
//   orders join the account
// - /saved and its cards: the saved items (localStorage)
// /api/* is never sent on either (G5): a script's fetch, the language switch's POST and the
// gateway's notice. /health answers before the middleware looks at a shop at all.
const STAYS = [/^\/api\//, /^\/checkout(\/|$)/, /^\/order\//, /^\/saved(\/|$)/, /^\/account(\/|$)/];

// The 301, or null when the request stays here. `url` is the request's own address as Astro sees
// it (Astro.url: the shopper's host and https, behind the proxy too), and `ownDomain` is the shop
// answer's ownDomain: the active domain, or null while there is none (pending, failed: G6).
export function ownDomainRedirect(
  request: Request,
  url: URL,
  ownDomain: string | null,
): Response | null {
  if (ownDomain === null) return null;
  // Already on the domain. URL has made the host lower case, and the API sends it lower case
  if (url.hostname === ownDomain) return null;
  // GET and HEAD only (G5). A POST that is sent on comes back as a GET with no body, so a form
  // posted to the old address would be lost
  if (request.method !== 'GET' && request.method !== 'HEAD') return null;
  if (STAYS.some((pattern) => pattern.test(url.pathname))) return null;
  // The same address with only the host changed: the path, the query (a filter, ?add=1) and the
  // scheme stay. The port too, which is empty behind the proxy and kept in development
  const target = new URL(url.href);
  target.hostname = ownDomain;
  return new Response(null, {
    status: 301,
    headers: {
      Location: target.href,
      'Cache-Control': `private, max-age=${String(REDIRECT_KEEP_SECONDS)}`,
    },
  });
}
