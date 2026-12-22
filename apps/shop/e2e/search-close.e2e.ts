import { expect, test, type Page } from '@playwright/test';

import { expectNoSideScroll } from './helpers.js';

// Step 40: the search by sound and by close words on a Classic shop (docs/step-40-shop-fuzzy-search.en.md).
// Bento's are in e2e/bento/search-close.e2e.ts

function cards(page: Page) {
  return page.getByRole('main').getByRole('article');
}

test('a close word finds its products, and the page says they are close', async ({ page }) => {
  await page.goto('/search?q=dalo');
  await expect(page.getByText('Nothing has “dalo”. These are close to it.')).toBeVisible();
  await expect(cards(page).first()).toContainText('Dano');
  await expectNoSideScroll(page);
});

test('another spelling, Banglish and Bangla find by the sound, with no note', async ({ page }) => {
  await page.goto('/search?q=pusti');
  // "Pusti Plus" by the text, "Dano Daily Pushti" by the sound
  await expect(cards(page).filter({ hasText: 'Pusti Plus' }).first()).toBeVisible();
  await expect(cards(page).filter({ hasText: 'Pushti' }).first()).toBeVisible();
  await expect(page.getByText(/These are close to it/)).toHaveCount(0);

  // হলুদ: the Bangla name, and the English names that say "Holud"
  await page.goto(`/search?q=${encodeURIComponent('হলুদ')}`);
  await expect(cards(page).filter({ hasText: 'Turmeric (Holud)' }).first()).toBeVisible();
  await expect(cards(page).filter({ hasText: 'হলুদ গুঁড়া' }).first()).toBeVisible();
});

test('the suggestions say when they are close words', async ({ page, isMobile }) => {
  await page.goto('/');
  if (isMobile) await page.getByRole('button', { name: 'Open search' }).click();
  await page.getByRole('searchbox', { name: 'Search the shop' }).fill('dalo');
  const panel = page.locator('[data-search-panel]');
  await expect(panel.getByText('Close to “dalo”')).toBeVisible();
  await expect(panel.getByRole('link').first()).toContainText('Dano');
});
