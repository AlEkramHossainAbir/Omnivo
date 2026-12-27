import type { Page } from '@playwright/test';

import {
  expect,
  expectNoSideScroll,
  openFromNav,
  pickSearchSelect,
  test,
  toastShown,
  waitForCopy,
} from './helpers.js';

// Step 43: "Sell as" on the mock's garments shop. The poly mailer bag is ৳6 a piece and comes in
// cartons of 500 with no price of their own; it is not in the shop yet.

async function pickProduct(page: Page, search: string, name: RegExp) {
  await page.getByRole('button', { name: 'Add to shop' }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Add a product to the shop' });
  await dialog.getByRole('button', { name: /^Product/ }).click();
  await page.getByRole('combobox', { name: 'Search products' }).fill(search);
  await page.getByRole('option', { name }).click();
  return dialog;
}

test('adds a carton to the shop, then the piece of the same product', async ({ page }) => {
  await page.goto('/');
  await waitForCopy(page);
  await openFromNav(page, 'Catalog');

  const carton = await pickProduct(page, 'mailer', /Poly mailer bag/);
  const sellAs = carton.getByLabel('Sell as');
  await expect(sellAs.getByRole('option')).toHaveText(['pcs · ৳6', 'carton (500 pcs) · ৳3,000']);
  await sellAs.selectOption({ label: 'carton (500 pcs) · ৳3,000' });
  await expectNoSideScroll(page);
  await pickSearchSelect(page, carton.getByLabel('Shop category'), 'Kids');
  await carton.getByRole('button', { name: 'Add to shop' }).click();
  await toastShown(page, 'Poly mailer bag 10x14 added as a draft');

  // The editor says what it sells, and its price is the carton's
  await expect(
    page.getByText(/Sells Poly mailer bag 10x14 · .*by the carton \(500 pcs\)/),
  ).toBeVisible();
  await expect(
    page.getByText('Leave it empty to use the product’s sale price, ৳3,000.'),
  ).toBeVisible();
  await expect(page.getByLabel('Pack size')).toHaveValue('Carton (500 pcs)');

  // Only the piece is left, so there is nothing to choose
  await openFromNav(page, 'Catalog');
  const piece = await pickProduct(page, 'mailer', /Poly mailer bag/);
  await expect(piece.getByLabel('Sell as')).toHaveCount(0);
  await pickSearchSelect(page, piece.getByLabel('Shop category'), 'Kids');
  await piece.getByRole('button', { name: 'Add to shop' }).click();
  await expect(page.getByText('Leave it empty to use the product’s sale price, ৳6.')).toBeVisible();
  await expect(page.getByLabel('Pack size')).toHaveValue('');
});
