import { expect, test, type Page } from '@playwright/test';

import { expectNoSideScroll } from './helpers.js';

// The search box's suggestions on a Classic shop. Bento's are in e2e/bento/search-suggest.e2e.ts

async function openBox(page: Page, isMobile: boolean) {
  if (isMobile) await page.getByRole('button', { name: 'Open search' }).click();
  return page.getByRole('searchbox', { name: 'Search the shop' });
}

test('typing shows products, and a click opens one', async ({ page, isMobile }) => {
  await page.goto('/');
  const box = await openBox(page, isMobile);
  const panel = page.locator('[data-search-panel]');
  // One letter is too few
  await box.pressSequentially('n');
  await expect(panel).toBeHidden();
  await box.pressSequentially('eem');
  const first = panel.getByRole('link').first();
  await expect(first).toContainText(/neem/i);
  await expect(panel.getByRole('button')).toHaveCount(0);
  await expectNoSideScroll(page);
  await first.click();
  await expect(page).toHaveURL(/\/p\/.*neem/);
});

test('Escape shuts the panel and keeps the words, the arrows walk the links', async ({
  page,
  isMobile,
}) => {
  await page.goto('/');
  const box = await openBox(page, isMobile);
  const panel = page.locator('[data-search-panel]');
  await box.fill('himalaya');
  const links = panel.getByRole('link');
  await expect(links).not.toHaveCount(0);
  await box.press('ArrowDown');
  await expect(links.first()).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(links.nth(1)).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
  await expect(box).toBeFocused();
  await expect(box).toHaveValue('himalaya');
  // A click in the box brings it back, a press outside shuts it
  await box.click();
  await expect(panel).toBeVisible();
  await page.getByRole('contentinfo').dispatchEvent('pointerdown');
  await expect(panel).toBeHidden();
});

test('Enter and "See all results" open the whole search', async ({ page, isMobile }) => {
  await page.goto('/');
  let box = await openBox(page, isMobile);
  // Six long rows do not fit the panel: the link stays in sight at its foot
  await box.fill('himalaya');
  const all = page.getByRole('link', { name: 'See all results' });
  await expect(all).toBeInViewport({ ratio: 1 });
  await all.click();
  await expect(page).toHaveURL('/search?q=himalaya');
  await page.goto('/');
  box = await openBox(page, isMobile);
  await box.fill('neem');
  await box.press('Enter');
  await expect(page).toHaveURL('/search?q=neem');
});

test('a search that finds nothing says so', async ({ page, isMobile }) => {
  await page.goto('/');
  const box = await openBox(page, isMobile);
  await box.fill('zzqx');
  await expect(page.locator('[data-search-panel]')).toContainText('No products match “zzqx”');
});

test('a slow answer for earlier words never replaces the newer one', async ({ page, isMobile }) => {
  await page.goto('/');
  await page.route('**/search/suggest?q=himalaya', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1000));
    // The page dropped this request, so there may be nothing left to answer
    await route.continue().catch(() => undefined);
  });
  const box = await openBox(page, isMobile);
  const asked = page.waitForRequest('**/search/suggest?q=himalaya');
  await box.fill('himalaya');
  await asked;
  await box.fill('sprite');
  const panel = page.locator('[data-search-panel]');
  await expect(panel).toContainText('Sprite');
  await page.waitForTimeout(1200);
  await expect(panel).toContainText('Sprite');
  await expect(panel).not.toContainText('Himalaya');
});

test('the partial answers nothing without words', async ({ request }) => {
  expect((await request.get('/search/suggest?q=%20')).status()).toBe(204);
  const answer = await request.get('/search/suggest?q=neem');
  expect(answer.headers()['x-robots-tag']).toBe('noindex');
});
