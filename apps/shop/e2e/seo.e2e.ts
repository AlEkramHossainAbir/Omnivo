import { expect, test } from '@playwright/test';

// Step 36 (docs/step-36-shop-seo.en.md, 12.2): what a search engine finds on a shop. The mock shop
// has no own domain, so this is the unlisted side; the listed side (robots.txt with a sitemap, the
// sitemap's XML) is in src/lib/seo.spec.ts and the API source's tests

const SHAMPOO = '/p/himalaya-anti-dandruff-shampoo-180ml';

test('an unlisted shop keeps every crawler out and has no sitemap', async ({ request }) => {
  const robots = await request.get('/robots.txt');
  expect(robots.status()).toBe(200);
  expect(robots.headers()['content-type']).toContain('text/plain');
  expect(await robots.text()).toBe('User-agent: *\nDisallow: /\n');

  const sitemap = await request.get('/sitemap.xml');
  expect(sitemap.status()).toBe(404);
});

test('a page’s canonical is its own address without the query', async ({ page, baseURL }) => {
  await page.goto('/c/all?sort=price_asc');
  const canonical = page.locator('head link[rel="canonical"]');
  await expect(canonical).toHaveCount(1);
  await expect(canonical).toHaveAttribute('href', `${baseURL ?? ''}/c/all`);
});

test('a product page describes the product in JSON-LD', async ({ page }) => {
  await page.goto(`${SHAMPOO}?fbclid=abc`);
  const blocks = await page.locator('script[type="application/ld+json"]').allTextContents();
  const found = blocks.flatMap((text): unknown[] => {
    const parsed: unknown = JSON.parse(text);
    return Array.isArray(parsed) ? parsed : [parsed];
  });
  const products = found.filter(
    (entry) =>
      typeof entry === 'object' && entry !== null && Reflect.get(entry, '@type') === 'Product',
  );
  expect(products).toHaveLength(1);
  expect(products[0]).toMatchObject({ offers: { priceCurrency: 'BDT' } });
});

test('private pages tell search engines not to list them', async ({ request }) => {
  for (const path of ['/search?q=neem', '/checkout']) {
    const answer = await request.get(path, { maxRedirects: 0 });
    expect(answer.status(), path).toBe(200);
    expect(answer.headers()['x-robots-tag'], path).toBe('noindex');
  }
});
