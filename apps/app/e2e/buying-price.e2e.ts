import type { Page } from '@playwright/test';

import { actAs, expect, listItem, openFromNav, test, waitForCopy } from './helpers.js';

// The buying price on the product page and the profit card on a shop listing. Both read the
// stock's average cost (step 14), so both need inventory.stock.value. The mock signs in as the
// owner, who has it. The garments workspace's Basic crew-neck T-shirt cost ৳185 a piece, sells at
// ৳299 in the shop, and has the 15% VAT rate.

async function start(page: Page): Promise<void> {
  await page.goto('/');
  await waitForCopy(page);
}

function card(page: Page, title: string) {
  return page.locator('section').filter({ has: page.getByRole('heading', { name: title }) });
}

async function openProduct(page: Page): Promise<void> {
  await openFromNav(page, 'Products');
  await page.getByRole('searchbox', { name: 'Search products' }).fill('crew-neck');
  // On the name, not the middle of the row: with storefront.manage the Shop column's pill sits
  // beside the name and is a link to the listing, and the middle of a narrow row can land on it
  await listItem(page, /Basic crew-neck T-shirt/)
    .getByText('Basic crew-neck T-shirt', { exact: true })
    .click();
  await expect(page.getByRole('heading', { level: 1, name: /^Edit / })).toBeVisible();
}

async function openListing(page: Page): Promise<void> {
  await openFromNav(page, 'Catalog');
  await listItem(page, /Basic crew-neck T-shirt/).click();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Basic crew-neck T-shirt' }),
  ).toBeVisible();
}

test('the product page shows what one piece cost, with a link to its stock card', async ({
  page,
}) => {
  await start(page);
  await openProduct(page);
  const cost = card(page, 'Buying price');
  await expect(cost).toContainText('৳185.00');
  await expect(cost).toContainText('per pcs');
  // The cost is read from the books: there is no box to type it in
  await expect(cost.getByRole('textbox')).toHaveCount(0);
  await cost.getByRole('link', { name: 'Stock card' }).click();
  await expect(page).toHaveURL(/\/stock\/[0-9a-f-]+$/);
});

test('a listing shows the profit at the shop price, and a loss at a sale price', async ({
  page,
}) => {
  await start(page);
  await openListing(page);
  const profit = card(page, 'Buying price and profit');
  await expect(profit).toContainText('Average buying price');
  await expect(profit).toContainText('৳185.00');
  // ৳299 holds ৳39 of VAT: ৳260 − ৳185 = ৳75
  await expect(profit).toContainText('At the shop price ৳299');
  await expect(profit).toContainText('৳75.00 profit · 28.8%');
  await expect(profit).toContainText('৳260.00 without VAT');

  // It follows the sale as it is typed, before anything is saved
  await page.getByLabel('Sale', { exact: true }).selectOption({ label: 'Sale price' });
  await page.getByLabel('Price on sale').fill('150');
  await expect(profit).toContainText('At the sale price ৳150');
  await expect(profit).toContainText('৳54.57 loss · 41.8%');
  await expect(profit.getByText('Loss', { exact: true })).toBeVisible();
  await expect(profit).toContainText('The sale is on now.');

  // A sale that starts later still says what it will earn
  await page.getByLabel('Price on sale').fill('250');
  await page.getByLabel('Sale', { exact: true }).selectOption({ label: 'Percent off' });
  await page.getByLabel('Percent off (1 to 99)').fill('10');
  await expect(profit).toContainText('At the sale price ৳269.10');
});

test('without inventory.stock.value neither card shows', async ({ page }) => {
  await actAs(page, {
    name: 'Shop manager',
    permissions: ['storefront.manage', 'inventory.product.manage'],
  });
  await start(page);
  await openListing(page);
  await expect(page.getByRole('heading', { name: 'In the shop now' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Buying price and profit' })).toHaveCount(0);
  await openProduct(page);
  await expect(page.getByRole('heading', { name: 'Buying price', exact: true })).toHaveCount(0);
});
