import { expect, test, type Page } from '@playwright/test';

import { expectNoSideScroll } from './helpers.js';

// Step 46: a shop with countries on some products (SHOP_MOCK_COUNTRIES=on: Himalaya from India, Dano
// from Denmark). The same tests in both designs. A shop with none is every other file.
const SHAMPOO = '/p/himalaya-anti-dandruff-shampoo-180ml';

const isBento = async (page: Page) =>
  (await page.locator('html').getAttribute('data-design')) === 'bento';

test('a card shows its country under the name, and a product without one shows none', async ({
  page,
}) => {
  await page.goto('/search?q=himalaya');
  const badges = page.getByRole('main').locator('[data-origin]');
  await expect(badges.first()).toBeVisible();
  await expect(badges.first()).toHaveText(/Made in: India/);
  await expectNoSideScroll(page);

  await page.goto('/search?q=sprite');
  await expect(
    page
      .getByRole('main')
      .getByRole('link', { name: /Sprite/ })
      .first(),
  ).toBeVisible();
  await expect(page.getByRole('main').locator('[data-origin]')).toHaveCount(0);
});

test('the search finds products by their country', async ({ page }) => {
  await page.goto('/search?q=indian');
  const main = page.getByRole('main');
  await expect(main.getByRole('link', { name: /Himalaya/ }).first()).toBeVisible();
  await expect(main.getByRole('link', { name: /Dano/ })).toHaveCount(0);
});

test('the country goes with the product to the cart and the checkout', async ({ page }) => {
  await page.goto(`${SHAMPOO}?add=1`);
  const main = page.getByRole('main');
  await expect(main.locator('[data-origin]').first()).toHaveText(/India/);
  await expect(page).toHaveURL(SHAMPOO);

  if (await isBento(page)) {
    await page.locator('bento-cart-bar').getByRole('button').first().click();
  } else {
    await page.getByRole('button', { name: 'Cart, 1 item' }).click();
  }
  const drawer = page.getByRole('dialog');
  await expect(drawer.locator('[data-origin]:visible')).toHaveText(/India/);
  // The drawer itself, not the page: while it is open the page keeps an empty scrollbar gutter
  // (shop.css), which is 15px on Linux and 0 on a Mac.
  expect(await drawer.evaluate((box) => box.scrollWidth - box.clientWidth)).toBe(0);

  await page.goto('/checkout');
  await expect(page.getByRole('main').locator('[data-origin]')).toHaveText(/India/);
  await expectNoSideScroll(page);
});
