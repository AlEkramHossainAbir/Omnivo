import type { APIRoute } from 'astro';

import { isListedHost, robotsText, siteAddress } from '../lib/seo';

// Step 36: the rules for crawlers, per host (decision O1). Made on each request, not a file in
// public/, because one shop server answers for every tenant's host
export const GET: APIRoute = async ({ locals, url }) => {
  const shop = await locals.source.shop();
  const sitemap = isListedHost(shop, url) ? new URL('/sitemap.xml', siteAddress(url)).href : null;
  return new Response(robotsText(sitemap), {
    headers: {
      'content-type': 'text/plain; charset=utf-8',
      // An hour: Google reads robots.txt about once a day, and a domain that stops working must
      // not keep its "come in" for long
      'cache-control': 'public, max-age=3600',
    },
  });
};
