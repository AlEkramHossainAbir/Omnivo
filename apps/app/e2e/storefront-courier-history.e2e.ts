import type { Page } from '@playwright/test';

import {
  actAs,
  expect,
  expectNoSideScroll,
  listItem,
  openFromNav,
  test,
  toastShown,
} from './helpers.js';

// Step 39: the Steadfast phone check on a shop order, on the mock (mocks/courier-history-data.ts).
// Rahman Fashion's default courier account, Steadfast Dhaka, has a panel sign-in; Steadfast
// Chattogram has none. The mock answers like the API's FakePhoneHistory, by the phone's last three
// digits: W-000005 is Farhana's new order (01711223344), so Steadfast says 18 delivered and 2
// cancelled. Moving between pages goes through the menu: a reload starts the mock again, and with it
// what was checked.
test.use({ shopOrders: true });

async function openOrder(page: Page, number: string): Promise<void> {
  await openFromNav(page, 'Shop orders');
  await listItem(page, new RegExp(number)).click();
  await expect(page.getByRole('heading', { level: 1, name: number })).toBeVisible();
}

// The account's row menu (exact: on a phone the row is a card whose name holds the button's too)
async function editAccount(page: Page, account: string) {
  await openFromNav(page, 'Shop couriers');
  await page.getByRole('button', { name: `Actions for ${account}`, exact: true }).click();
  await page.getByRole('menuitem', { name: 'Edit' }).click();
  return page.getByRole('dialog', { name: `Edit ${account}` });
}

test('checks the phone with Steadfast, and keeps the answer', async ({ page }) => {
  await page.goto('/');
  await openOrder(page, 'W-000005');
  const main = page.getByRole('main');

  // Nothing is asked of Steadfast until someone presses the button
  await main.getByRole('button', { name: 'Check with Steadfast' }).click();
  await expect(main).toContainText('Steadfast: 20 parcels · 18 delivered · 2 cancelled');
  await expect(main.getByText('90% delivered')).toBeVisible();
  await expect(main.getByText(/^Checked /)).toBeVisible();
  await expect(main.getByRole('button', { name: 'Check with Steadfast' })).toHaveCount(0);
  await expectNoSideScroll(page);

  // Another visit reads the kept answer, with no button to press first
  await openOrder(page, 'W-000005');
  await expect(main).toContainText('Steadfast: 20 parcels · 18 delivered · 2 cancelled');
  await main.getByRole('button', { name: 'Check again' }).click();
  await expect(main.getByText('90% delivered')).toBeVisible();
});

test('without a panel sign-in the order says where to add one', async ({ page }) => {
  await page.goto('/');

  // Remove Steadfast Dhaka's sign-in, the only one saved
  const dhaka = await editAccount(page, 'Steadfast Dhaka');
  await expect(dhaka.getByLabel('Panel password')).toHaveAttribute('placeholder', 'Saved');
  await dhaka.getByLabel('Remove the saved panel sign-in').check();
  await dhaka.getByRole('button', { name: 'Save changes' }).click();
  await toastShown(page, 'Courier account saved');

  await openOrder(page, 'W-000005');
  const main = page.getByRole('main');
  await expect(main).toContainText(
    'Add a Steadfast panel sign-in in Shop couriers to check this phone.',
  );
  await expect(main.getByRole('button', { name: 'Check with Steadfast' })).toHaveCount(0);

  // The link goes to Shop couriers. A sign-in needs both boxes
  await main.getByRole('link', { name: 'Shop couriers' }).click();
  await page.getByRole('button', { name: 'Actions for Steadfast Chattogram', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Edit' }).click();
  const chattogram = page.getByRole('dialog', { name: 'Edit Steadfast Chattogram' });
  await chattogram.getByLabel('Panel email').fill('ctg@rahmanfashion.com.bd');
  await chattogram.getByRole('button', { name: 'Save changes' }).click();
  await expect(chattogram.getByText('Type both the panel email and the password.')).toBeVisible();
  await chattogram.getByLabel('Panel password').fill('ctg-panel');
  await chattogram.getByRole('button', { name: 'Save changes' }).click();
  await toastShown(page, 'Courier account saved');

  // Now the order can be checked again, with the other account's sign-in
  await openOrder(page, 'W-000005');
  await main.getByRole('button', { name: 'Check with Steadfast' }).click();
  await expect(main.getByText('90% delivered')).toBeVisible();
});

test('someone who only reads the orders gets no button', async ({ page }) => {
  await actAs(page, { name: 'Packer', permissions: ['storefront.order.read'] });
  await page.goto('/');
  await openOrder(page, 'W-000005');
  const main = page.getByRole('main');
  await expect(main.getByText('Farhana Islam').first()).toBeVisible();
  await expect(main.getByRole('button', { name: 'Check with Steadfast' })).toHaveCount(0);
  await expect(main.getByText(/^Steadfast:/)).toHaveCount(0);
});
