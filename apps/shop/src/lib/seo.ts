import type { PublicShop } from '@omnivo/contracts';
import type { Language } from '@omnivo/i18n';

// Step 36: what the shop tells search engines (docs/step-36-shop-seo.en.md). Plain functions, so the
// unit tests check the rules without Astro.

const LOCAL_HOST = /^(localhost|.+\.localhost|127\.0\.0\.1)$/;

// The address of this request's own host, always https outside this machine: the shops are served
// over https only, and a proxy that stops passing X-Forwarded-Proto on must not put http addresses
// into previews (Facebook keeps them for weeks) or into Google (which sees http and https as two
// pages). The canonical, the sitemap and the share tags all use it, so they agree on the scheme
export function siteAddress(pageUrl: URL): URL {
  const site = new URL('/', pageUrl);
  if (!LOCAL_HOST.test(site.hostname)) site.protocol = 'https:';
  return site;
}

// Decision O1: a search engine may list this host only when it is the shop's active own domain.
// The subdomain answers 301 to the domain anyway (server/own-domain.ts), and a shop with no
// domain stays unlisted (Caddy's noindex on *.omnivosoft.com). A preview is never listed
export function isListedHost(shop: Pick<PublicShop, 'ownDomain' | 'preview'>, url: URL): boolean {
  return !shop.preview && shop.ownDomain !== null && url.hostname === shop.ownDomain;
}

// Decision O4: the page's own path on this host, with no query string. `path` is for a page whose
// canonical is another page (a size page of a design with size chips)
export function canonicalAddress(pageUrl: URL, path: string = pageUrl.pathname): string {
  return new URL(path, siteAddress(pageUrl)).href;
}

// Decision O5: the paths a crawler has no reason to visit. Each one is also `noindex` on the page
// itself (or is not a page), so a crawler that ignores robots.txt still lists none of them.
// /_astro/ is left open on purpose: Google draws the page with its CSS and scripts
const DISALLOWED = [
  '/api/',
  '/checkout',
  '/order/',
  '/account',
  '/saved',
  '/track',
  '/t/',
  '/search',
  '/c/*/more',
] as const;

// The whole robots.txt. `sitemap` is the sitemap's whole address on a listed host, else null:
// an unlisted host asks crawlers to stay away completely
export function robotsText(sitemap: string | null): string {
  if (sitemap === null) return 'User-agent: *\nDisallow: /\n';
  const lines = [
    'User-agent: *',
    ...DISALLOWED.map((path) => `Disallow: ${path}`),
    '',
    `Sitemap: ${sitemap}`,
  ];
  return `${lines.join('\n')}\n`;
}

export interface SitemapEntry {
  // A whole address
  loc: string;
  // ISO date and time, or null when we can't say honestly (a category page)
  lastmod: string | null;
}

// XML's five special characters. A slug is only letters, digits and hyphens today, but the
// address is still escaped: a sitemap that does not parse is ignored as a whole
function xmlText(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

// No changefreq and no priority: Google ignores both
export function sitemapXml(entries: readonly SitemapEntry[]): string {
  const urls = entries.map((entry) => {
    const lastmod = entry.lastmod === null ? '' : `<lastmod>${xmlText(entry.lastmod)}</lastmod>`;
    return `<url><loc>${xmlText(entry.loc)}</loc>${lastmod}</url>`;
  });
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...urls,
    '</urlset>',
    '',
  ].join('\n');
}

// Step 36b (decision R2): the home page's meta description. The owner's own line only on a page in
// the shop's main language, the language they wrote it in; elsewhere (and when they wrote none)
// the shop's own sentence, which comes in the page's language
export function homeDescription(
  shop: Pick<PublicShop, 'language' | 'seoDescription'>,
  pageLanguage: Language,
  fallback: string,
): string {
  if (shop.seoDescription === null || pageLanguage !== shop.language) return fallback;
  return shop.seoDescription;
}
