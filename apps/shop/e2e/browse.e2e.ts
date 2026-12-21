import { expect, test } from '@playwright/test';

import { expectNoSideScroll } from './helpers.js';

// Step 26d, walked once in a real browser: the category page, a sub-category from a chip's menu,
// the sort in the address, Load More, search, and the category drawer

test('a category chip’s menu leads to a sub-category, and Sort By puts the sort in the address', async ({
  page,
}, testInfo) => {
  // The phone has no chips with menus and no Sort By (Figma home_page_mobile): the next test
  test.skip(testInfo.project.name === 'phone', 'desktop only');
  await page.goto('/c/all');
  await expect(page.getByRole('heading', { level: 1, name: 'All Products' })).toBeVisible();
  const filters = page.getByRole('navigation', { name: 'Filter the products' });
  await filters.getByRole('button', { name: 'Cosmetics' }).click();
  await page.getByRole('link', { name: 'Hair care' }).click();
  await expect(page).toHaveURL('/c/hair-care');
  await expect(page.getByRole('heading', { level: 1, name: 'Hair care' })).toBeVisible();

  await filters.getByRole('button', { name: 'Sort By' }).click();
  await page.getByRole('link', { name: 'Price: low to high' }).click();
  await expect(page).toHaveURL('/c/hair-care?sort=price_asc');
});

test('on a phone the categories are pills that lead to their page', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'phone', 'phone only');
  await page.goto('/c/all');
  await page
    .getByRole('navigation', { name: 'Filter the products' })
    .getByRole('link', { name: 'Cosmetics' })
    .click();
  await expect(page).toHaveURL('/c/cosmetics');
  await expect(page.getByRole('heading', { level: 1, name: 'Cosmetics' })).toBeVisible();
  await expectNoSideScroll(page);
});

test('the sort in the address orders the cards', async ({ page }) => {
  await page.goto('/c/all?sort=price_asc');
  // Each card's price, read from the card. The price is the paragraph that is only an amount:
  // the discount ribbon ("৳10 off") also starts with ৳
  const prices = await page
    .getByRole('main')
    .getByRole('article')
    .evaluateAll((cards) =>
      cards.map((card) => {
        const price = [...card.querySelectorAll('p')]
          .map((p) => p.textContent.trim())
          .find((text) => /^৳[\d,]+(\.\d+)?$/.test(text));
        return Number((price ?? '').replace(/[৳,]/g, ''));
      }),
    );
  expect(prices).toHaveLength(20);
  // A card whose price was not found would be 0 (Number('')) and still sort; none may be
  expect(prices.every((price) => price > 0)).toBe(true);
  expect(prices).toEqual(prices.toSorted((a, b) => a - b));
});

test('Load More adds the next twenty and says so', async ({ page }, testInfo) => {
  // On a phone the cards come by themselves before the button is pressed: the tests below
  test.skip(testInfo.project.name === 'phone', 'desktop only');
  await page.goto('/c/all');
  const cards = page.getByRole('main').getByRole('article');
  await expect(cards).toHaveCount(20);
  await page.getByRole('link', { name: 'Load More' }).click();
  await expect(cards).toHaveCount(40);
  // The live region speaks, and the address stays (the next page is the link's, for no script)
  await expect(page.getByRole('main').getByRole('status')).toHaveText('20 more products');
  await expect(page).toHaveURL('/c/all');
  await expectNoSideScroll(page);
});

test('on a phone the list loads as the shopper scrolls, three times, then waits for the button', async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== 'phone', 'phone only');
  // The mock has 62 products, which end with the third load. So every load answers with the list's
  // first page, which always has a next one: a list with no end
  await page.route('**/c/all/more?*', async (route) => {
    await route.fulfill({
      response: await route.fetch({ url: new URL('/c/all/more', page.url()).href }),
    });
  });
  await page.goto('/c/all');
  const cards = page.getByRole('main').getByRole('article');
  // Nothing comes before the shopper scrolls
  await expect(cards).toHaveCount(20);
  for (const count of [40, 60, 80]) {
    await cards.last().scrollIntoViewIfNeeded();
    await expect(cards).toHaveCount(count);
  }
  await expect(page.getByRole('main').getByRole('status')).toHaveText('20 more products');
  // The fourth page waits for a press, so the footer can be reached
  const button = page.getByRole('link', { name: 'Load More' });
  await button.scrollIntoViewIfNeeded();
  await page.waitForTimeout(500);
  // Step 38: counted in cards, not requests (as Bento's test does). Once the scroll stops, the
  // prefetch asks for the fourth page ahead (data-prefetch-near), so the press adds it at once
  await expect(cards).toHaveCount(80);
  await button.click();
  await expect(cards).toHaveCount(100);
  await expect(page).toHaveURL('/c/all');
  await expectNoSideScroll(page);
});

test('on a phone the list ends by scrolling, with no button left and the focus not moved', async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== 'phone', 'phone only');
  await page.goto('/c/all');
  const cards = page.getByRole('main').getByRole('article');
  const button = page.getByRole('link', { name: 'Load More' });
  for (const count of [20, 40, 60]) {
    await expect.poll(() => cards.count()).toBeGreaterThanOrEqual(count);
    await cards.last().scrollIntoViewIfNeeded();
  }
  await expect(button).toHaveCount(0);
  expect(await cards.count()).toBeGreaterThan(60);
  // Moving the focus to a new card would make the page jump under the shopper's finger
  expect(await page.evaluate(() => document.activeElement === document.body)).toBe(true);
});

test('on a phone the home page ends with every product, loading on scroll', async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== 'phone', 'phone only');
  await page.goto('/');
  const all = page.getByRole('region', { name: 'All Products' });
  const cards = all.getByRole('article');
  await expect(cards).toHaveCount(0);
  await all.getByRole('heading', { name: 'All Products' }).scrollIntoViewIfNeeded();
  await expect(cards).toHaveCount(20);
  await cards.last().scrollIntoViewIfNeeded();
  await expect(cards).toHaveCount(40);
  await expect(page).toHaveURL('/');
  await expectNoSideScroll(page);
});

test('on a phone a load that fails while scrolling keeps the page and gives the button back', async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== 'phone', 'phone only');
  let fail = true;
  let asked = 0;
  await page.route('**/c/all/more*', async (route) => {
    asked += 1;
    if (fail) await route.fulfill({ status: 503, body: '' });
    else await route.continue();
  });
  await page.goto('/');
  const all = page.getByRole('region', { name: 'All Products' });
  const button = all.getByRole('link', { name: 'Load More' });
  await all.getByRole('heading', { name: 'All Products' }).scrollIntoViewIfNeeded();
  await expect.poll(() => asked).toBe(1);
  await expect(button).not.toHaveAttribute('aria-disabled', 'true');
  await expect(page).toHaveURL('/');
  // The connection is back: the button adds the cards in place
  fail = false;
  await button.click();
  await expect(all.getByRole('article')).toHaveCount(20);
  await expect(page).toHaveURL('/');
});

test('on a desktop the home page keeps its link to the whole list', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === 'phone', 'desktop only');
  await page.goto('/');
  await expect(page.getByRole('region', { name: 'All Products' })).toBeHidden();
  await page.getByRole('main').getByRole('link', { name: 'Load More' }).click();
  await expect(page).toHaveURL('/c/all');
});

test('search finds by name, and a search that finds nothing says what to do', async ({ page }) => {
  await page.goto('/search?q=neem');
  await expect(page.getByRole('heading', { level: 1, name: 'Results for “neem”' })).toBeVisible();
  await expect(page.getByRole('main').getByRole('article').first()).toContainText(/neem/i);

  await page.goto('/search?q=zzzz');
  await expect(page.getByRole('heading', { name: 'Nothing matches “zzzz”' })).toBeVisible();
  await page.getByRole('link', { name: 'See all products' }).click();
  await expect(page).toHaveURL('/c/all');
});

test('the category drawer opens from the header and leads to a category', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('banner').getByRole('button', { name: 'Categories' }).click();
  const drawer = page.getByRole('dialog', { name: 'Categories' });
  await drawer.getByRole('button', { name: 'Show the categories in Beverages' }).click();
  await drawer.getByRole('link', { name: 'Tea' }).click();
  await expect(page).toHaveURL('/c/tea');
  await expect(page.getByRole('heading', { level: 1, name: 'Tea' })).toBeVisible();
  await expectNoSideScroll(page);
});
