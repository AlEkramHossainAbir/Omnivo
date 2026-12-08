import type { ShopDesignId } from '@omnivo/contracts';
import { defineMiddleware } from 'astro:middleware';

import { ShopMissingError } from './data/api/shop-api';
import { sourceFor } from './data/source';
import { addBrowserCache } from './server/browser-cache';
import { crossSiteForbidden, isForbiddenCrossSite } from './server/origin-check';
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

  const source = sourceFor(context.url);
  context.locals.source = source;

  let design: ShopDesignId;
  try {
    // The page asks for the shop again; the API source's cache answers that one, and the mock
    // answers at once, so the check costs one request per host every 30 seconds
    design = (await source.shop()).design.id;
    context.locals.shopMissing = false;
  } catch (error) {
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
  // Step 29c.8: a browsing page of a shop with fast navigation may stay in the browser for a few
  // seconds, so the router uses the page its prefetch fetched (server/browser-cache.ts)
  const response = await next();
  addBrowserCache(design, context.request, context.url.pathname, response);
  return response;
});
