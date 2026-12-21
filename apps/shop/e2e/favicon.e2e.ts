import { expect, test } from '@playwright/test';

// Shop favicons: every address a browser or a search engine asks for stays on the shop's own host.
// The mock shop has no logo, so /favicon.png sends it to the mark; reading a logo's icon is covered
// by src/server/favicon-file.spec.ts

test('the page links the favicon on the shop’s own host', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('head link[rel="icon"]')).toHaveAttribute(
    'href',
    /^\/favicon\.svg\?c=/,
  );
});

test('/favicon.png and /favicon.ico send a shop with no logo to its mark', async ({ request }) => {
  for (const path of ['/favicon.png?v=1', '/favicon.ico']) {
    const answer = await request.get(path, { maxRedirects: 0 });
    expect(answer.status()).toBe(302);
    expect(answer.headers()['location']).toMatch(/^\/favicon\.svg\?c=[0-9a-f]{12}$/);
  }
});

test('the mark is an SVG search engines may use', async ({ request }) => {
  const answer = await request.get('/favicon.svg?c=005859b8ef69');
  expect(answer.status()).toBe(200);
  expect(answer.headers()['content-type']).toContain('image/svg+xml');
  expect(answer.headers()['x-robots-tag']).toBeUndefined();
});
