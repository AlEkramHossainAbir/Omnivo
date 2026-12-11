import { expect, test, type Page } from '@playwright/test';

import { expectNoSideScroll } from './helpers.js';

// Step 33 (docs/step-33-full-picture-hero.en.md § 13): the hero as one full picture. This file
// runs only on its own server (SHOP_MOCK_HERO=picture, port 4333, the `hero-picture` projects), so
// the Classic and Bento suites keep the mock's panel hero. Bento is opened through the mock's
// design preview token, on the same server.

const NAME = 'Himalaya mega sale: up to 30% off';
const BENTO_TOKEN = 'mock-preview-bento0000';

const banner = (page: Page) => page.locator('[data-hero-picture]');

// The box keeps the picture's own shape, so object-cover cuts none of its words
async function expectPictureShape(page: Page, isMobile: boolean) {
  const box = await banner(page).boundingBox();
  if (box === null) throw new Error('The banner has no box');
  const ratio = box.width / box.height;
  const want = isMobile ? 361 / 220 : 1280 / 280;
  expect(Math.abs(ratio - want) / want).toBeLessThan(0.01);
}

test('Classic draws the hero as one link of one picture, at its own shape', async ({
  page,
  isMobile,
}) => {
  await page.goto('/');
  const link = page.getByRole('link', { name: NAME });
  await expect(link).toBeVisible();
  await expect(link).toHaveAttribute('data-hero-picture', '');
  // No panel: no headline drawn, no button; the picture is named by the link, not twice
  await expect(link.locator('h2')).toHaveCount(0);
  await expect(link.locator('img')).toHaveAttribute('alt', '');
  await expect(page.getByRole('link', { name: 'Get 10% Cashback' })).toHaveCount(0);
  await expectPictureShape(page, isMobile);
  await expectNoSideScroll(page);
});

test('Bento draws it above its grid, across the whole width', async ({ page, isMobile }) => {
  await page.goto(`/?design-preview=${BENTO_TOKEN}`);
  await expect(page.locator('html')).toHaveAttribute('data-design', 'bento');
  const grid = page.getByRole('region', { name: 'Offers and picks' });
  // The banner is the grid block's first link; the spotlight and the tiles come under it
  await expect(grid.getByRole('link').first()).toHaveAccessibleName(NAME);
  expect(await grid.getByRole('link').count()).toBeGreaterThan(1);
  await expect(banner(page).locator('img')).toHaveAttribute('alt', '');
  await expectPictureShape(page, isMobile);
  await expectNoSideScroll(page);
});
