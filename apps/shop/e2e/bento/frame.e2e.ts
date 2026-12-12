import { expect, test, type Page } from '@playwright/test';

import { expectNoSideScroll } from '../helpers.js';

// Step 29c.3: Bento's frame (docs/step-29c-bento-pages.en.md § 1 and § 2): the router, the
// persisted header, intent prefetch, the progress line and the footer. Since 29c.4 the home page is
// Bento's own; the other bodies are Classic's inside this frame until 29c.5–29c.7, so these tests
// use only what every body has: a product card's link and a search.

const CLASSIC = 'http://127.0.0.1:4331';

// A value on `window` that a full page load would wipe out. A swap keeps the same window
async function markWindow(page: Page): Promise<void> {
  await page.evaluate(() => {
    Object.assign(window, { bentoMarker: 1 });
  });
}

async function windowKept(page: Page): Promise<boolean> {
  return page.evaluate(() => 'bentoMarker' in window);
}

function firstCardLink(page: Page) {
  return page.getByRole('main').getByRole('article').first().getByRole('link').first();
}

test('a click inside the shop swaps the page, and Back swaps it back', async ({ page }) => {
  await page.goto('/');
  await markWindow(page);
  const header = await page.locator('bento-header').elementHandle();

  const link = firstCardLink(page);
  const href = await link.getAttribute('href');
  await link.click();
  await expect(page).toHaveURL(href ?? '');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  // The same window (no full load) and the same header element (persisted, never drawn again)
  expect(await windowKept(page)).toBe(true);
  expect(await page.evaluate((old) => old === document.querySelector('bento-header'), header)).toBe(
    true,
  );

  await page.goBack();
  await expect(page).toHaveURL('/');
  await expect(page.getByRole('main').getByRole('article').first()).toBeVisible();
  expect(await windowKept(page)).toBe(true);
});

test('the mouse resting on a link fetches its page ahead', async ({ page }) => {
  await page.goto('/');
  const link = firstCardLink(page);
  const href = await link.getAttribute('href');
  const fetched = page.waitForRequest((request) => new URL(request.url()).pathname === href);
  await link.hover();
  await fetched;
});

test('the header searches through the router and keeps the words', async ({ page, isMobile }) => {
  // A phone's search box is behind its button: "on a phone" below
  test.skip(isMobile, 'the phone opens its search with a button');
  await page.goto('/');
  await markWindow(page);
  const box = page.getByRole('searchbox', { name: 'Search the shop' });
  await box.fill('sprite');
  await box.press('Enter');
  await expect(page).toHaveURL('/search?q=sprite');
  await expect(page.getByRole('main').getByRole('article').first()).toBeVisible();
  expect(await windowKept(page)).toBe(true);
  await expect(box).toHaveValue('sprite');
});

test('a slow page change shows the progress line, and it goes once the page is in', async ({
  page,
}) => {
  await page.goto('/');
  const link = firstCardLink(page);
  const href = (await link.getAttribute('href')) ?? '';
  // The product page answers after 1.5 s, as on a slow network with no prefetch
  await page.route(`**${href}`, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    await route.continue();
  });
  const line = page.locator('[data-nav-progress]');
  await expect(line).not.toHaveAttribute('data-active');
  await link.click();
  await expect(line).toHaveAttribute('data-active', '');
  await expect(page).toHaveURL(href);
  await expect(line).not.toHaveAttribute('data-active');
});

test('the footer lists the top categories, the written pages and the tracking page', async ({
  page,
}) => {
  await page.goto('/');
  const footer = page.getByRole('contentinfo');
  const shop = footer.getByRole('navigation', { name: 'Shop' });
  await expect(shop.getByRole('link')).toHaveText(['Food', 'Cosmetics', 'Beverages', 'Household']);
  const help = footer.getByRole('navigation', { name: 'Help' });
  await expect(help.getByRole('link', { name: 'Track your order' })).toHaveAttribute(
    'href',
    '/track',
  );
  await expect(help.getByRole('link', { name: 'Privacy Policy' })).toBeVisible();
  await expect(footer.getByRole('link', { name: '+880 1786 120356' })).toHaveAttribute(
    'href',
    'tel:+8801786120356',
  );
  // "Made with Omnivo" leads to Omnivo's website, in a new tab so the shop stays open
  const madeWith = footer.getByRole('link', { name: 'Made with Omnivo' });
  await expect(madeWith).toHaveAttribute('href', 'https://omnivosoft.com');
  await expect(madeWith).toHaveAttribute('target', '_blank');
  await expect(madeWith).toHaveAttribute('rel', 'noopener');
});

test('a Classic shop has no router and loads every page', async ({ page }) => {
  await page.goto(CLASSIC);
  await expect(page.locator('meta[name="astro-view-transitions-enabled"]')).toHaveCount(0);
  await expect(page.locator('bento-header')).toHaveCount(0);
  await markWindow(page);
  await firstCardLink(page).click();
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  expect(await windowKept(page)).toBe(false);
});

test.describe('on a phone', () => {
  // Step 29c.8: the bento-phone project (Pixel 7 at 390px) draws these; the desktop one skips them
  test.skip(({ isMobile }) => !isMobile, 'drawn by the bento-phone project');

  test('the search button opens a row under the header, and a search closes it', async ({
    page,
  }) => {
    await page.goto('/');
    await expectNoSideScroll(page);
    const open = page.getByRole('button', { name: 'Open search' });
    const box = page.locator('#bento-search-phone');
    await expect(box).toBeHidden();
    await open.click();
    await expect(open).toHaveAttribute('aria-expanded', 'true');
    await expect(box).toBeFocused();
    // Escape shuts it and gives the focus back to the button
    await page.keyboard.press('Escape');
    await expect(box).toBeHidden();
    await expect(open).toBeFocused();

    await open.click();
    await box.fill('sprite');
    await box.press('Enter');
    await expect(page).toHaveURL('/search?q=sprite');
    // The header stayed (persisted), and its row shut once the results were in
    await expect(box).toBeHidden();
    await expect(open).toHaveAttribute('aria-expanded', 'false');
  });
});
