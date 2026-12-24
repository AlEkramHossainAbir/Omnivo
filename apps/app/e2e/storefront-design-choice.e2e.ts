import type { Page } from '@playwright/test';

import {
  expect,
  expectNoSideScroll,
  openFromNav,
  test,
  waitForCopy,
  withShopDesign,
} from './helpers.js';

// Step 42: the Design card on Shop appearance shows the shop's one design. The Omnivo team picks it
// in the console, so an owner sees no other and has nothing to switch.

async function openAppearance(page: Page): Promise<void> {
  await page.goto('/');
  await waitForCopy(page);
  await openFromNav(page, 'Shop appearance');
  await expect(page.getByRole('heading', { level: 1, name: 'Shop appearance' })).toBeVisible();
}

function designCard(page: Page) {
  return page
    .locator('section')
    .filter({ has: page.getByRole('heading', { name: 'Design', exact: true }) });
}

async function expectOnly(page: Page, own: string, other: string): Promise<void> {
  const card = designCard(page);
  await expect(card.getByText(own, { exact: true })).toBeVisible();
  await expect(card.getByText('In use')).toBeVisible();
  await expect(card).not.toContainText(other);
  await expect(card.getByText(/The Omnivo team picks your shop’s design/)).toBeVisible();
  // Nothing to pick, and View shop already shows an open shop
  await expect(card.getByRole('radio')).toHaveCount(0);
  await expect(card.getByRole('button')).toHaveCount(0);
  await expectNoSideScroll(page);
}

test('a Classic shop sees Classic alone', async ({ page }) => {
  await openAppearance(page);
  await expectOnly(page, 'Classic', 'Bento');
});

test('a Bento shop sees Bento alone, with its editors', async ({ page }) => {
  await withShopDesign(page, 'bento');
  await openAppearance(page);
  await expectOnly(page, 'Bento', 'Classic');
  await expect(page.getByRole('heading', { name: 'Tiles', exact: true })).toBeVisible();
});
