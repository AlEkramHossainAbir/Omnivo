import { expect, test, type Page } from '@playwright/test';

// A product shared on Facebook: the tags its crawler reads, and the ?add=1 link. Classic here;
// Bento's is in e2e/bento/share.e2e.ts

const SHAMPOO = '/p/himalaya-anti-dandruff-shampoo-180ml';

function tag(page: Page, property: string) {
  return page.locator(`head meta[property="${property}"]`);
}

test('the product page has a link preview with whole addresses', async ({ page, baseURL }) => {
  await page.goto(`${SHAMPOO}?fbclid=abc`);
  await expect(tag(page, 'og:type')).toHaveAttribute('content', 'product');
  await expect(tag(page, 'og:title')).toHaveAttribute('content', /Shampoo/);
  await expect(tag(page, 'og:url')).toHaveAttribute('content', `${baseURL ?? ''}${SHAMPOO}`);
  await expect(tag(page, 'og:image')).toHaveAttribute('content', /^https?:\/\/[^/]+\/.+/);
  await expect(tag(page, 'product:price:amount')).toHaveAttribute('content', '229');
  await expect(tag(page, 'product:price:currency')).toHaveAttribute('content', 'BDT');

  // Only a product has a card of its own
  await page.goto('/');
  await expect(tag(page, 'og:type')).toHaveCount(0);
});

test('a link with ?add=1 adds the product once', async ({ page }) => {
  await page.goto(`${SHAMPOO}?add=1&fbclid=abc`);
  await expect(page.getByRole('button', { name: 'Cart, 1 item' })).toBeVisible();
  await expect(page).toHaveURL(`${SHAMPOO}?fbclid=abc`);
  await page.reload();
  await expect(page.getByRole('button', { name: 'Cart, 1 item' })).toBeVisible();
  // The same link again: still one piece
  await page.goto(`${SHAMPOO}?add=1`);
  await expect(page).toHaveURL(SHAMPOO);
  await expect(page.getByRole('button', { name: 'Cart, 1 item' })).toBeVisible();
});

test('a link to a product out of stock adds nothing', async ({ page }) => {
  await page.goto('/p/dano-daily-pushti-milk-1kg?add=1');
  await expect(page).toHaveURL('/p/dano-daily-pushti-milk-1kg');
  await expect(page.getByRole('button', { name: 'Cart, empty' })).toBeVisible();
});
