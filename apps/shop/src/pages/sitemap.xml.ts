import type { APIRoute } from 'astro';

import { ALL_SLUG } from '../lib/listing-query';
import { canonicalAddress, isListedHost, sitemapXml, type SitemapEntry } from '../lib/seo';

// Step 36: the pages search engines may list (decision O2), only on the shop's own domain
export const GET: APIRoute = async ({ locals, url }) => {
  const { source } = locals;
  const shop = await source.shop();
  // Not a listed host: no sitemap at all. A plain 404, not the shop's 404 page: a crawler reads
  // only the status
  if (!isListedHost(shop, url)) return new Response(null, { status: 404 });

  const [categories, sitemap] = await Promise.all([source.categories(), source.sitemap()]);
  // Every <loc> through the canonical's own function, so the sitemap and the pages never disagree
  // on the scheme or the host
  const at = (path: string): string => canonicalAddress(url, path);

  const entries: SitemapEntry[] = [
    { loc: at('/'), lastmod: null },
    { loc: at(`/c/${ALL_SLUG}`), lastmod: null },
    ...categories.map((category) => ({ loc: at(`/c/${category.slug}`), lastmod: null })),
    ...sitemap.listings.map((listing) => ({
      loc: at(`/p/${listing.slug}`),
      lastmod: listing.updatedAt,
    })),
    // Only the text pages the owner has written, so no "page not found" is listed
    ...shop.pages.map((slug) => ({ loc: at(`/pages/${slug}`), lastmod: null })),
  ];

  return new Response(sitemapXml(entries), {
    headers: {
      'content-type': 'application/xml; charset=utf-8',
      // An hour, like robots.txt
      'cache-control': 'public, max-age=3600',
    },
  });
};
