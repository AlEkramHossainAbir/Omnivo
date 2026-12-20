import type { APIRoute } from 'astro';

// Browsers and some crawlers ask for /favicon.ico on their own, whatever the page says. The site
// has no .ico file: the PNG in public/ is the same mark, so the ask goes there. 301: the site's own
// icon never moves (a new one would get a new file name)
export const GET: APIRoute = ({ redirect }) => {
  const response = redirect('/favicon-192.png', 301);
  response.headers.set('cache-control', 'public, max-age=86400');
  return response;
};
