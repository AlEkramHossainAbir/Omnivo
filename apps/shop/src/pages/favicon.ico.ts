import type { APIRoute } from 'astro';

import { faviconOf } from '../lib/favicon';

// Shop favicons: browsers and some crawlers ask for /favicon.ico on their own, whatever the page
// says. Before this every such ask drew the whole "Page not found" page. It now points to the
// shop's real icon (lib/favicon.ts), on the shop's own host: /favicon.png or /favicon.svg, never
// the file storage's host. 302, not 301: the icon changes when the owner changes the logo or the
// colors, and a 301 is kept by browsers for good. An hour of cache keeps it cheap
export const GET: APIRoute = async ({ locals, redirect }) => {
  const shop = await locals.source.shop();
  const response = redirect(faviconOf(shop).href, 302);
  response.headers.set('cache-control', 'public, max-age=3600');
  return response;
};
