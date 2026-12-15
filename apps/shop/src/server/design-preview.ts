import {
  SHOP_DESIGN_PREVIEW_PARAM,
  shopDesignPreviewTokenSchema,
  type ShopDesignPreview,
} from '@omnivo/contracts';

import type { ShopSource } from '../data/types';
import { readCookie, type CookieOptions } from './cookies';
import { problemResponse } from './problem';

// Step 29e (docs/step-29-storefront-designs.en.md § 11.2): the shop's half of a design preview.
// The ERP's "Preview" button opens the shop at /?design-preview=<token>. The middleware
// (src/middleware.ts) swaps the token for this cookie and sends the browser on to the same page
// without it; from then on every request of this browser reads the shop in the previewed design,
// until the cookie ends (30 minutes) or the shopper presses "Leave preview".

export const PREVIEW_COOKIE = 'shop_design_preview';

// httpOnly like the order cookies: a script on the page has no reason to read the token, and an
// injected one could carry it away. SameSite=Lax: the link from the ERP is a top-level visit from
// another site, which Lax lets through on the redirect's GET. The cookie ends when the token does,
// so the browser drops it at the same moment the API stops taking it
function serialize(value: string, maxAge: number, options: CookieOptions): string {
  const parts = [
    `${PREVIEW_COOKIE}=${value}`,
    'Path=/',
    `Max-Age=${String(maxAge)}`,
    'HttpOnly',
    'SameSite=Lax',
  ];
  if (options.secure) parts.push('Secure');
  return parts.join('; ');
}

export function previewCookie(
  token: string,
  expiresAt: string,
  now: Date,
  options: CookieOptions,
): string {
  // Whole seconds, never below 1: Max-Age=0 would delete the cookie at once
  const seconds = Math.max(1, Math.floor((Date.parse(expiresAt) - now.getTime()) / 1000));
  return serialize(token, seconds, options);
}

export function clearPreviewCookie(options: CookieOptions): string {
  return serialize('', 0, options);
}

// The token in the cookie, or null. The shape is checked here, so a cookie edited by hand never
// reaches the API's header (it would only be refused there, one request later)
export function previewToken(request: Request): string | null {
  const value = readCookie(request, PREVIEW_COOKIE);
  return value !== null && shopDesignPreviewTokenSchema.safeParse(value).success ? value : null;
}

// The token in the address, or null when the address has none. Any value counts, even one of the
// wrong shape: the answer is the same redirect, so the address never keeps it
export function previewLinkToken(url: URL): string | null {
  return url.searchParams.get(SHOP_DESIGN_PREVIEW_PARAM);
}

// The same page without the token: a path, never a whole address, so the redirect can only stay
// on this shop. The other parameters stay (a preview link to /c/skin-care?sort=price_asc works)
export function withoutPreviewLink(url: URL): string {
  const search = new URLSearchParams(url.search);
  search.delete(SHOP_DESIGN_PREVIEW_PARAM);
  const query = search.toString();
  return query === '' ? url.pathname : `${url.pathname}?${query}`;
}

// The answer to a preview link: 303 to the page without the token, with the cookie set (the API
// took the token) or cleared (it did not: an ended link, or one for another shop). No page is drawn
// with the token in the address, so it never reaches the browser's history, a Referer header or
// the shop's access log twice. A wrong link shows the shop as it is: a launched shop's own look, or
// "No shop has this address" for one that is not open
export async function answerPreviewLink(
  url: URL,
  token: string,
  source: ShopSource,
  options: CookieOptions,
  now: Date = new Date(),
): Promise<Response> {
  const preview: ShopDesignPreview | null = shopDesignPreviewTokenSchema.safeParse(token).success
    ? await source.openPreview(token)
    : null;
  const headers = new Headers({
    Location: withoutPreviewLink(url),
    'Cache-Control': 'no-store',
    'Referrer-Policy': 'no-referrer',
  });
  headers.append(
    'Set-Cookie',
    preview === null
      ? clearPreviewCookie(options)
      : previewCookie(token, preview.expiresAt, now, options),
  );
  return new Response(null, { status: 303, headers });
}

// The cookie's token ended while the browser still had it (the API answered shop_preview_invalid:
// the clock of the two servers, or the ERP made the shop forget it). The cookie goes, and a page
// is asked again without it; a script's call gets the code, as any other refusal
export function previewEnded(request: Request, url: URL, options: CookieOptions): Response {
  const clear = clearPreviewCookie(options);
  if (
    (request.method === 'GET' || request.method === 'HEAD') &&
    !url.pathname.startsWith('/api/')
  ) {
    const headers = new Headers({ Location: `${url.pathname}${url.search}` });
    headers.append('Set-Cookie', clear);
    headers.set('Cache-Control', 'no-store');
    return new Response(null, { status: 303, headers });
  }
  return problemResponse(404, 'shop_preview_invalid', 'The design preview has ended.', {
    headers: { 'Set-Cookie': clear },
  });
}

// Decision F3: a preview never places an order, and never moves one. The routes that start or
// move an order answer 403 before the API is asked (the API refuses them too: ShopKeyGuard, the
// net under this one). The pages of an order (the phone code, the payment's wait, the order's
// details, the tracking pages) are the real shop's, not part of a look: in a preview they are
// "Page not found". The gateway's return and notice stay open: a payment started before the
// preview was opened is real money, and settling it never depends on a cookie
const ORDER_ROUTES = new Set([
  '/api/orders',
  '/api/orders/verify',
  '/api/orders/resend',
  '/api/payments/retry',
  '/api/payments/cod',
  // Step 35a: an account holds real orders, which are not part of a look
  '/api/account/reorder',
  '/api/account/saved',
]);
const ORDER_PAGES = [
  /^\/checkout\/(verify|paid|fake-gateway)$/,
  /^\/order\/[^/]+$/,
  /^\/t\/[^/]+$/,
  /^\/track$/,
  /^\/account(\/|$)/,
];

export type PreviewBlock = 'route' | 'page' | null;

export function previewBlock(pathname: string): PreviewBlock {
  if (ORDER_ROUTES.has(pathname)) return 'route';
  return ORDER_PAGES.some((pattern) => pattern.test(pathname)) ? 'page' : null;
}

export function previewNoOrders(): Response {
  return problemResponse(403, 'shop_preview_no_orders', 'Orders are off in a design preview.');
}

// What a preview's answers carry: never kept by the browser or any cache (it is one person's
// look, and the next request may be the real shop), never indexed (an unlaunched shop's pages must
// not reach a search engine). A new Response, because some answers (a redirect) come with headers
// that can't be changed
export function previewAnswer(response: Response): Response {
  const answer = new Response(response.body, response);
  answer.headers.set('Cache-Control', 'no-store');
  answer.headers.set('X-Robots-Tag', 'noindex');
  return answer;
}

// "Leave preview" (pages/api/design-preview.ts): the cookie goes, and the browser goes back to the
// page it was on, now the real shop's
export function leavePreview(back: string, options: CookieOptions): Response {
  const headers = new Headers({ Location: back, 'Cache-Control': 'no-store' });
  headers.append('Set-Cookie', clearPreviewCookie(options));
  return new Response(null, { status: 303, headers });
}
