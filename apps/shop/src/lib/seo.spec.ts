import { describe, expect, it } from 'vitest';

import { canonicalAddress, homeDescription, isListedHost, robotsText, sitemapXml } from './seo';

// Step 36 (docs/step-36-shop-seo.en.md, 12.1): the rules of what the shop tells search engines

const DOMAIN = 'www.sunanshop.com';

describe('isListedHost', () => {
  const shop = { ownDomain: DOMAIN, preview: false };

  it('lists the shop’s own domain', () => {
    expect(isListedHost(shop, new URL(`https://${DOMAIN}/`))).toBe(true);
  });

  it('never lists the subdomain of a shop with a domain', () => {
    expect(isListedHost(shop, new URL('https://sunan.omnivosoft.com/'))).toBe(false);
  });

  it('never lists a shop with no domain', () => {
    const noDomain = { ownDomain: null, preview: false };
    expect(isListedHost(noDomain, new URL('https://sunan.omnivosoft.com/'))).toBe(false);
  });

  it('never lists a preview, even on the own domain', () => {
    expect(isListedHost({ ...shop, preview: true }, new URL(`https://${DOMAIN}/`))).toBe(false);
  });
});

describe('canonicalAddress', () => {
  it('drops the query string', () => {
    expect(canonicalAddress(new URL(`https://${DOMAIN}/c/all?sort=price_asc&cursor=abc`))).toBe(
      `https://${DOMAIN}/c/all`,
    );
  });

  it('forces https outside this machine', () => {
    expect(canonicalAddress(new URL(`http://${DOMAIN}/p/neem`))).toBe(`https://${DOMAIN}/p/neem`);
  });

  it('keeps http and the port on this machine', () => {
    expect(canonicalAddress(new URL('http://localhost:4331/c/all?sort=name'))).toBe(
      'http://localhost:4331/c/all',
    );
  });

  it('uses the path it is given', () => {
    expect(canonicalAddress(new URL(`https://${DOMAIN}/p/neem-100ml?x=1`), '/p/neem-50ml')).toBe(
      `https://${DOMAIN}/p/neem-50ml`,
    );
  });
});

describe('robotsText', () => {
  it('keeps every crawler out of an unlisted host', () => {
    expect(robotsText(null)).toBe('User-agent: *\nDisallow: /\n');
  });

  it('opens a listed host and names its sitemap', () => {
    const text = robotsText(`https://${DOMAIN}/sitemap.xml`);
    expect(text.endsWith(`Sitemap: https://${DOMAIN}/sitemap.xml\n`)).toBe(true);
    // The worst bug this step can have: a listed shop that blocks itself from Google
    expect(text.split('\n')).not.toContain('Disallow: /');
    expect(text).toContain('Disallow: /checkout');
    expect(text).toContain('Disallow: /search');
    // Google draws the page with its CSS and scripts
    expect(text).not.toContain('/_astro');
  });
});

describe('sitemapXml', () => {
  const xml = sitemapXml([
    { loc: `https://${DOMAIN}/`, lastmod: null },
    { loc: `https://${DOMAIN}/p/a?b=1&c=2`, lastmod: '2026-11-01T00:00:00.000Z' },
  ]);

  it('is a urlset with one url per entry', () => {
    expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>\n')).toBe(true);
    expect(xml).toContain('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">');
    expect(xml.match(/<url>/g)).toHaveLength(2);
    expect(xml.match(/<\/url>/g)).toHaveLength(2);
    expect(xml.trimEnd().endsWith('</urlset>')).toBe(true);
  });

  it('escapes & in an address', () => {
    expect(xml).toContain(`<loc>https://${DOMAIN}/p/a?b=1&amp;c=2</loc>`);
    expect(xml).not.toMatch(/&(?!amp;)/);
  });

  it('leaves out lastmod when it is not known', () => {
    expect(xml).toContain(`<url><loc>https://${DOMAIN}/</loc></url>`);
    expect(xml).toContain('<lastmod>2026-11-01T00:00:00.000Z</lastmod>');
  });

  it('is still a urlset with no entries', () => {
    expect(sitemapXml([])).not.toContain('<url>');
    expect(sitemapXml([])).toContain('</urlset>');
  });
});

// Step 36b (decision R2): the owner's line only on a page in the language they wrote it in
describe('homeDescription', () => {
  const FALLBACK = 'Shop Sunan Mart online and get your order at your door.';
  const LINE = 'Original Indian and Thai cosmetics.';

  it('keeps the shop’s own sentence when the owner wrote none', () => {
    expect(homeDescription({ language: 'bn', seoDescription: null }, 'bn', FALLBACK)).toBe(
      FALLBACK,
    );
  });

  it('uses the owner’s line on a page in the shop’s main language', () => {
    expect(homeDescription({ language: 'bn', seoDescription: LINE }, 'bn', FALLBACK)).toBe(LINE);
  });

  it('keeps the shop’s own sentence on a page in the other language', () => {
    expect(homeDescription({ language: 'bn', seoDescription: LINE }, 'en', FALLBACK)).toBe(
      FALLBACK,
    );
  });
});
