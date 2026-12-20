import type { APIRoute } from 'astro';

import { markSvg } from '../lib/favicon';

// Shop favicons: the Omnivo mark in the shop's own two colors, for a shop with no logo
// (lib/favicon.ts). Made on each request, not a file in public/, because one shop server answers
// for every tenant's host and each has its own colors. The page links it with the colors in the
// query, so a day in the browser's cache can't keep old colors on a page that has new ones
export const GET: APIRoute = async ({ locals }) => {
  const shop = await locals.source.shop();
  return new Response(markSvg(shop.theme), {
    headers: {
      'content-type': 'image/svg+xml; charset=utf-8',
      'cache-control': 'public, max-age=86400',
      // A picture of the shop's colors only, nothing to list
      'x-robots-tag': 'noindex',
    },
  });
};
