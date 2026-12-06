import type { Page } from '@playwright/test';

import { expect, expectNoSideScroll, listItem, readOnlyItem, test, toastShown } from './helpers.js';

// Step 24d.6: Coupons (24d.5, D9), as the catalog manager. The mock's
// coupons (console-data.ts): LAUNCH20 (active, named by a payment, so locked), EID500 (scheduled),
// PARTNER100 (its one use taken) and PUJA15 (its last day passed), and WINTER10, archived.

test.use({ signedInAs: 'catalog_manager' });

// By the address: Finance reads them too, and lands on Workspaces (workspaces.e2e.ts checks the
// catalog manager's landing)
test.beforeEach(async ({ page }) => {
  await page.goto('/coupons');
  await expect(page.getByRole('heading', { level: 1, name: 'Coupons' })).toBeVisible();
});

// A coupon's row (a card on a phone), by the code its name starts with: "Actions for LAUNCH20",
// the menu's button, has the code too
function couponItem(page: Page, code: string) {
  return listItem(page, new RegExp(`^${code}`));
}

// The row's menu: an icon button on the row (and inside the card on a phone)
async function rowAction(page: Page, code: string, action: string) {
  await page.getByRole('button', { name: `Actions for ${code}`, exact: true }).click();
  await page.getByRole('menuitem', { name: action }).click();
}

test('the list says what each coupon takes off and whether it is taken now', async ({ page }) => {
  await expect(couponItem(page, 'LAUNCH20')).toContainText('20% off');
  await expect(couponItem(page, 'LAUNCH20')).toContainText('1 of 100 used');
  await expect(couponItem(page, 'LAUNCH20')).toContainText('Active');
  await expect(couponItem(page, 'EID500')).toContainText('Scheduled');
  await expect(couponItem(page, 'EID500')).toContainText('For the first 3 months');
  await expect(couponItem(page, 'PARTNER100')).toContainText('Ended');
  await expect(couponItem(page, 'WINTER10')).toHaveCount(0);
  await expectNoSideScroll(page);

  await page.getByRole('radio', { name: 'Archived' }).check({ force: true });
  await expect(couponItem(page, 'WINTER10')).toContainText('Archived');
  await expect(couponItem(page, 'LAUNCH20')).toHaveCount(0);
});

test('a new coupon is added, and a code already given is refused under its box', async ({
  page,
}) => {
  await page.getByRole('button', { name: 'Add coupon' }).click();
  const dialog = page.getByRole('dialog', { name: 'Add a coupon' });
  // Typed in small letters: the code is saved in capitals
  await dialog.getByLabel('Code').fill('launch20');
  await dialog.getByLabel('Percent off (1 to 100)').fill('25');
  await dialog.getByRole('button', { name: 'Add coupon' }).click();
  await expect(
    dialog.getByText('Another coupon has this code. Choose another code.'),
  ).toBeVisible();

  await dialog.getByLabel('Code').fill('newshop25');
  await dialog.getByRole('button', { name: 'Add coupon' }).click();
  await toastShown(page, 'NEWSHOP25 added');
  await expect(couponItem(page, 'NEWSHOP25')).toContainText('25% off');
  await expect(couponItem(page, 'NEWSHOP25')).toContainText('Active');
});

test('a coupon a payment named keeps what it takes off, and its uses can still change', async ({
  page,
}) => {
  await rowAction(page, 'LAUNCH20', 'Edit');
  const dialog = page.getByRole('dialog', { name: 'Edit LAUNCH20' });
  await expect(
    dialog.getByText('A payment has named this code, so what it takes off can’t change.', {
      exact: false,
    }),
  ).toBeVisible();
  await expect(dialog.getByLabel('Percent off (1 to 100)')).not.toBeEditable();

  await dialog.getByLabel('Number of uses').fill('200');
  await dialog.getByRole('button', { name: 'Save changes' }).click();
  await toastShown(page, 'LAUNCH20 saved');
  await expect(couponItem(page, 'LAUNCH20')).toContainText('1 of 200 used');
});

test('archive asks first, and restore gives the code back', async ({ page }) => {
  await rowAction(page, 'EID500', 'Archive');
  const dialog = page.getByRole('dialog', { name: 'Archive EID500?' });
  await expect(dialog.getByText(/The app stops taking the code at once\./)).toBeVisible();
  await dialog.getByRole('button', { name: 'Archive' }).click();
  await toastShown(page, 'EID500 is archived');
  await expect(couponItem(page, 'EID500')).toHaveCount(0);

  await page.getByRole('radio', { name: 'Archived' }).check({ force: true });
  await rowAction(page, 'EID500', 'Restore');
  await toastShown(page, 'EID500 is back');
  await expect(couponItem(page, 'EID500')).toHaveCount(0);
  await page.getByRole('radio', { name: 'Current' }).check({ force: true });
  await expect(couponItem(page, 'EID500')).toContainText('Scheduled');
});

test.describe('finance', () => {
  test.use({ signedInAs: 'finance' });

  test('reads the coupons and changes none', async ({ page }) => {
    // A row nothing opens: a plain list item on a phone, not a button
    await expect(readOnlyItem(page, /^LAUNCH20/)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Add coupon' })).toBeHidden();
    await expect(page.getByRole('button', { name: 'Actions for LAUNCH20' })).toBeHidden();
  });
});
