import type { APIRoute } from 'astro';

import { markHref } from '../lib/favicon';
import { readFaviconFile } from '../server/favicon-file';

// Shop favicons: the logo's icon, sent from the shop's own host (lib/favicon.ts says why). The page
// links it as /favicon.png?v=<picture id>; the query is only for the caches.
// With no logo (a page cached from before the logo was removed), or when the file can't be read
// (not made yet, the storage down), it sends the shop to its mark: never a 404, which is the grey
// globe. That answer is kept only 5 minutes, so the icon shows soon after the image job makes it.
// No X-Robots-Tag: a search engine must be free to use this picture
export const GET: APIRoute = async ({ locals, redirect, url }) => {
  const shop = await locals.source.shop();
  // The contract allows a path too, which the server can only fetch as a whole address
  const bytes = shop.icon === null ? null : await readFaviconFile(new URL(shop.icon, url).href);
  if (bytes === null) {
    const response = redirect(markHref(shop.theme), 302);
    response.headers.set('cache-control', 'public, max-age=300');
    return response;
  }
  return new Response(bytes, {
    headers: {
      'content-type': 'image/png',
      // A day, not a year: someone may ask without ?v=, and a new logo must show within a day
      'cache-control': 'public, max-age=86400',
    },
  });
};
