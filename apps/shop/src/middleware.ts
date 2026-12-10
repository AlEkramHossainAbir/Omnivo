import type { PublicShop } from '@omnivo/contracts';
import { defineMiddleware } from 'astro:middleware';

import { ShopMissingError, ShopPreviewEndedError } from './data/api/shop-api';
import { sourceFor } from './data/source';
import { addBrowserCache } from './server/browser-cache';
import {
  answerPreviewLink,
  previewAnswer,
  previewBlock,
  previewEnded,
  previewLinkToken,
  previewNoOrders,
  previewToken,
} from './server/design-preview';
import { crossSiteForbidden, isForbiddenCrossSite } from './server/origin-check';
import { ownDomainRedirect } from './server/own-domain';
import { problemResponse } from './server/problem';

// Step 26f.5: runs before every page and API route. It gives the request its data source (the one
// for the shop its host names), and stops a host that is no launched shop before any page runs,
// because every page draws the shop's header and footer and would fail without a shop.
export const onRequest = defineMiddleware(async (context, next) => {
  // The health check (pages/health.ts) needs no shop and no API, so it answers before both
  if (context.url.pathname === '/health') return next();

  // Step 27d: Astro's origin check, with the gateway's two paths let through (decision 2). First,
  // so a refused post costs no request to the API
  if (isForbiddenCrossSite(context.request, context.url)) {
    return crossSiteForbidden(context.request);
  }

  // Step 29e: Secure in a production build only, like the order cookies (pages/api/orders/index.ts)
  const cookies = { secure: import.meta.env.PROD };

  // Step 29e (11.2): a preview link from the ERP. Before the "No shop" check, because the shop it
  // opens may not be launched yet (decision F2): the API finds the shop through the token. Only a
  // GET: a link is always one
  const linkToken = previewLinkToken(context.url);
  if (linkToken !== null && context.request.method === 'GET') {
    return answerPreviewLink(context.url, linkToken, sourceFor(context.url, null), cookies);
  }

  // Step 29e: the preview cookie, when this browser has one. The source then reads every answer in
  // the previewed design, and the API opens the shop even before it is launched
  const source = sourceFor(context.url, previewToken(context.request));
  context.locals.source = source;

  let shop: PublicShop;
  try {
    // The page asks for the shop again; the API source's cache answers that one, and the mock
    // answers at once, so the check costs one request per host every 30 seconds
    shop = await source.shop();
    context.locals.shopMissing = false;
  } catch (error) {
    // Step 29e: the cookie outlived its token (server/design-preview.ts → previewEnded). The cookie
    // goes, and the browser asks for the page again as the real shop
    if (error instanceof ShopPreviewEndedError) {
      return previewEnded(context.request, context.url, cookies);
    }
    // Any other failure (the API down) is the page's normal 500: only "no such shop" is answered
    // here
    if (!(error instanceof ShopMissingError)) throw error;
    context.locals.shopMissing = true;
    // A script (the cart drawer, the checkout) reads problem JSON, like every other refusal
    if (context.url.pathname.startsWith('/api/')) {
      return problemResponse(404, 'storefront_not_found', 'No shop has this address.');
    }
    // 26f.5's decision c: the 404 page, without a shop's frame (pages/404.astro). A rewrite, not a
    // redirect: the address stays the one the shopper typed, and Astro answers its 404 page with
    // the 404 status, so a search engine keeps nothing. A rewrite from `next()` does not run this
    // middleware again, so it cannot loop
    return next('/404');
  }

  // Step 29e: `shop.preview` is the API's word, not the cookie's: only a token the API took makes
  // a preview
  if (shop.preview) {
    // Decision F3: no order starts or moves in a preview
    const block = previewBlock(context.url.pathname);
    if (block === 'route') return previewNoOrders();
    // An order's page is the 404 page, in the preview's frame (pages/404.astro draws the shop's
    // layout while there is a shop)
    const response = block === 'page' ? await next('/404') : await next();
    // Never the browser cache of 29c.8: a preview's pages must never come back after it ended
    return previewAnswer(response);
  }

  // Step 29f (G5): on the subdomain of a shop whose own domain is active, a page is sent on to the
  // same address there. After the preview, which never moves: its cookie belongs to this host
  const redirect = ownDomainRedirect(context.request, context.url, shop.ownDomain);
  if (redirect !== null) return redirect;

  // Step 29c.8: a browsing page of a shop with fast navigation may stay in the browser for a few
  // seconds, so the router uses the page its prefetch fetched (server/browser-cache.ts)
  const response = await next();
  addBrowserCache(shop.design.id, context.request, context.url.pathname, response);
  return response;
});
