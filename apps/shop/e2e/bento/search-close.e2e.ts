import { expect, test, type Page } from '@playwright/test';

import { expectNoSideScroll } from '../helpers.js';

// Step 40 on Bento: the same two passes, on its grouped cards and with its category second names
// (docs/step-40-shop-fuzzy-search.en.md)

function cards(page: Page) {
  return page.getByRole('main').getByRole('article');
}

test('a close word finds its products, and the page says they are close', async ({ page }) => {
  await page.goto('/search?q=dalo');
  await expect(page.getByText('Nothing has “dalo”. These are close to it.')).toBeVisible();
  await expect(cards(page).first()).toContainText('Dano');
  await expectNoSideScroll(page);
});

test('another spelling finds by the sound, with no note', async ({ page }) => {
  // "Pusti Plus" by the text, "Dano Daily Pushti" by the sound. (Bento's mock draws its Bangla
  // second names on the answer, after the search, so a Banglish second name is tested on the API:
  // public-storefront.int.spec.ts)
  await page.goto('/search?q=pusti');
  await expect(cards(page).filter({ hasText: 'Pusti Plus' }).first()).toBeVisible();
  await expect(cards(page).filter({ hasText: 'Pushti' }).first()).toBeVisible();
  await expect(page.getByText(/These are close to it/)).toHaveCount(0);
});

test('the suggestions say when they are close words', async ({ page, isMobile }) => {
  await page.goto('/');
  if (isMobile) await page.getByRole('button', { name: 'Open search' }).click();
  await page.getByRole('searchbox', { name: 'Search the shop' }).fill('dalo');
  const panel = page.locator('[data-search-panel]:visible');
  await expect(panel.getByText('Close to “dalo”')).toBeVisible();
  await expect(panel.getByRole('link').first()).toContainText('Dano');
});
