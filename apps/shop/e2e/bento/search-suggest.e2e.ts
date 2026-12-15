import { expect, test, type Page } from '@playwright/test';

import { expectNoSideScroll } from '../helpers.js';

// The search box's suggestions on Bento: the header stays across page changes, so the panel must
// shut with the swap and work again on the next page

async function openBox(page: Page, isMobile: boolean) {
  if (isMobile) await page.getByRole('button', { name: 'Open search' }).click();
  return page.getByRole('searchbox', { name: 'Search the shop' });
}

test('typing shows products, and it works again after a page change', async ({
  page,
  isMobile,
}) => {
  await page.goto('/');
  const panel = page.locator('[data-search-panel]:visible');
  let box = await openBox(page, isMobile);
  await box.fill('sprite');
  const first = panel.getByRole('link').first();
  await expect(first).toContainText(/sprite/i);
  await expectNoSideScroll(page);
  await first.click();
  await expect(page).toHaveURL(/\/p\/.*sprite/);
  await expect(panel).toHaveCount(0);

  box = await openBox(page, isMobile);
  await box.fill('himalaya');
  await expect(panel.getByRole('link').first()).toContainText(/himalaya/i);
  await panel.getByRole('link', { name: 'See all results' }).click();
  await expect(page).toHaveURL('/search?q=himalaya');
  await expect(panel).toHaveCount(0);
});

test('the first Escape shuts the panel only', async ({ page, isMobile }) => {
  await page.goto('/');
  const panel = page.locator('[data-search-panel]:visible');
  const box = await openBox(page, isMobile);
  await box.fill('sprite');
  await expect(panel).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(panel).toHaveCount(0);
  await expect(box).toBeVisible();
  await expect(box).toHaveValue('sprite');
});
