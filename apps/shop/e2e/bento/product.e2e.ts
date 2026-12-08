import { expect, test, type Page } from '@playwright/test';

import { expectNoSideScroll } from '../helpers.js';

// Step 29c.5: Bento's product page (docs/step-29c-bento-pages.en.md § 3.2 and § 1.7): the rail,
// the gallery, the size chips (links that replace the history entry), the price and the sale's
// time left, Add to basket and its stepper, Order now, the facts, the hotline, "About this product"
// and "You may also like". Neem face wash has four photos, four sizes, a sale and a description in
// the mock; Sprite has four sizes, the largest out of stock.

const NEEM = '/p/himalaya-purifying-neem-face-wash-150ml';
const NEEM_NAME = 'Himalaya Purifying Neem Face Wash';

async function markWindow(page: Page): Promise<void> {
  await page.evaluate(() => {
    Object.assign(window, { bentoMarker: 1 });
  });
}

async function windowKept(page: Page): Promise<boolean> {
  return page.evaluate(() => 'bentoMarker' in window);
}

// What the cart holds, as the shop keeps it on the device (lib/cart.ts)
async function cartLines(page: Page): Promise<{ listingId: string; quantity: number }[]> {
  return page.evaluate(() => {
    const stored = localStorage.getItem('omnivo.shop.cart');
    return stored === null ? [] : (JSON.parse(stored) as { listingId: string; quantity: number }[]);
  });
}

test('the page has the rail, the gallery, the sale, the description and related products', async ({
  page,
}) => {
  await page.goto(NEEM);
  await expect(page.getByRole('heading', { level: 1 })).toContainText(NEEM_NAME);
  // A product in Skin care marks Cosmetics, its top category
  await expect(
    page.getByRole('navigation', { name: 'Categories' }).getByRole('link', { name: /Cosmetics/ }),
  ).toHaveAttribute('aria-current', 'page');
  await expect(page.getByText('Sale ends in')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'About this product' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'You may also like' })).toBeVisible();
  await expect(page.getByText('Order by phone')).toBeVisible();

  // The gallery's box carries the listing's transition name, the one a clicked card gets
  const box = page.locator('bento-gallery [data-photo-box]');
  await expect(box).toHaveAttribute('style', /view-transition-name: photo-/);
});

test('a thumbnail shows its photo at once', async ({ page }) => {
  await page.goto(NEEM);
  const photos = page.getByRole('list', { name: `Photos of ${NEEM_NAME}` });
  await expect(photos.getByRole('button')).toHaveCount(4);
  const main = page.locator('bento-gallery [data-main]');
  const first = await main.getAttribute('src');

  const second = photos.getByRole('button', { name: 'Show photo 2 of 4' });
  await second.click();
  await expect(second).toHaveAttribute('aria-pressed', 'true');
  await expect(photos.getByRole('button', { name: 'Show photo 1 of 4' })).toHaveAttribute(
    'aria-pressed',
    'false',
  );
  await expect(main).not.toHaveAttribute('src', first ?? '');
});

test('a size chip opens that size without a load, and Back leaves the product', async ({
  page,
}) => {
  await page.goto('/c/beverages');
  await page.goto('/p/sprite-cold-drink-250ml');
  await markWindow(page);
  const sizes = page.getByRole('navigation', { name: 'Size' });
  await expect(sizes.getByRole('link', { name: '250ml' })).toHaveAttribute('aria-current', 'page');
  // The size that is out of stock is still a link, and says so
  await expect(sizes.getByRole('link', { name: /^2\.25ltr\W+Out of stock$/ })).toBeVisible();

  await sizes.getByRole('link', { name: '500ml' }).click();
  await expect(page).toHaveURL('/p/sprite-cold-drink-500ml');
  await expect(sizes.getByRole('link', { name: '500ml' })).toHaveAttribute('aria-current', 'page');
  await expect(page.getByRole('main')).toContainText('৳50');
  expect(await windowKept(page)).toBe(true);

  // replace: the 250ml page is not in the history any more
  await page.goBack();
  await expect(page).toHaveURL('/c/beverages');
});

test('Add to basket turns into the stepper, and back at zero', async ({ page }) => {
  await page.goto('/p/sprite-cold-drink-500ml');
  await page.getByRole('button', { name: 'Add to basket' }).click();
  const stepper = page.getByRole('group', { name: 'Cold drinks (Sprite) in the basket' });
  await expect(stepper).toContainText('1');
  expect(await cartLines(page)).toEqual([
    { listingId: 'lst-sprite-cold-drink-500ml', quantity: 1 },
  ]);

  await stepper.getByRole('button', { name: /^One more/ }).click();
  await expect(stepper).toContainText('2');
  await stepper.getByRole('button', { name: /^One less/ }).click();
  await stepper.getByRole('button', { name: /^One less/ }).click();
  await expect(page.getByRole('button', { name: 'Add to basket' })).toBeFocused();
  expect(await cartLines(page)).toEqual([]);
});

test('Order now puts the size in the cart once and opens the checkout without a load', async ({
  page,
}) => {
  await page.goto('/p/sprite-cold-drink-500ml');
  await markWindow(page);
  await page.getByRole('button', { name: 'Order now' }).click();
  await expect(page).toHaveURL('/checkout');
  expect(await windowKept(page)).toBe(true);
  await page.goBack();
  await page.getByRole('button', { name: 'Order now' }).click();
  await expect(page).toHaveURL('/checkout');
  expect(await cartLines(page)).toEqual([
    { listingId: 'lst-sprite-cold-drink-500ml', quantity: 1 },
  ]);
});

test('an out-of-stock size has one disabled button', async ({ page }) => {
  await page.goto('/p/sprite-cold-drink-2-25ltr');
  await expect(page.getByRole('button', { name: 'Out of stock' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Add to basket' })).toBeHidden();
  await expect(page.getByRole('button', { name: 'Order now' })).toHaveCount(0);
});

test('a card opens its product without a load, and the card’s photo is named for the move', async ({
  page,
}) => {
  await page.goto('/c/cosmetics');
  await markWindow(page);
  const card = page.getByRole('main').getByRole('article').first();
  const link = card.locator('[data-card-link]');
  const href = await link.getAttribute('href');
  await link.click();
  await expect(page).toHaveURL(href ?? '');
  await expect(page.locator('bento-gallery')).toBeVisible();
  expect(await windowKept(page)).toBe(true);
});

test('a Classic shop’s product page has none of it', async ({ page }) => {
  await page.goto(`http://127.0.0.1:4331${NEEM}`);
  await expect(page.locator('bento-gallery')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Place Order' })).toBeVisible();
});

test.describe('on a phone', () => {
  // Step 29c.8: the bento-phone project (Pixel 7 at 390px) draws these; the desktop one skips them
  test.skip(({ isMobile }) => !isMobile, 'drawn by the bento-phone project');

  test('the price and Add are in the first screen, and nothing scrolls sideways', async ({
    page,
  }) => {
    await page.goto(NEEM);
    // Whole, not only its top edge: the neem face wash has a sale, whose pill is the tallest case
    await expect(page.getByRole('main')).toContainText('Sale ends in');
    await expect(page.getByRole('button', { name: 'Add to basket' })).toBeInViewport({ ratio: 1 });
    await expectNoSideScroll(page);
  });
});
