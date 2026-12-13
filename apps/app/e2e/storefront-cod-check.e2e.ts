import type { Page } from '@playwright/test';

import {
  actAs,
  expect,
  expectNoSideScroll,
  listItem,
  openFromNav,
  test,
  toastShown,
  withCodCalls,
} from './helpers.js';

// Step 34a: how a Cash on Delivery order is checked. withCodCalls() makes Rahman Fashion's staff
// call about every order and leaves two that wait: W-000012 from Farhana, whose phone has ordered
// here before, and W-000013, which has waited more than a day. The SMS reach no phone there.
test.use({ shopOrders: true });

async function openOrder(page: Page, number: string): Promise<void> {
  await listItem(page, new RegExp(number)).click();
  await expect(page.getByRole('heading', { level: 1, name: number })).toBeVisible();
}

test('an order that waits for a call is called about, then packed', async ({ page }) => {
  await withCodCalls(page);
  await page.goto('/');
  await openFromNav(page, 'Shop orders');
  await expect(listItem(page, /W-000012/)).toContainText('Call to confirm');
  await expect(listItem(page, /W-000005/)).not.toContainText('Call to confirm');

  await openOrder(page, 'W-000012');
  const main = page.getByRole('main');
  await expect(main).toContainText('Call Farhana Islam before you pack.');
  await expect(main.getByRole('link', { name: 'Call 01711223344' })).toHaveAttribute(
    'href',
    'tel:01711223344',
  );
  // W-000001 delivered and W-000005 new, from the same phone
  await expect(main).toContainText('Other orders from this phone: 1 delivered, 1 on the way');
  await expect(main).toContainText('Came in, to be confirmed by phone');
  await expect(page.getByRole('button', { name: 'Mark packed' })).toHaveCount(0);
  await expectNoSideScroll(page);

  await page.getByRole('button', { name: 'Confirmed by phone' }).click();
  await toastShown(page, 'W-000012 confirmed by phone');
  // The sales order came with it, so the next step is the packer's
  await expect(page.getByRole('button', { name: 'Mark packed' })).toBeVisible();
  await expect(main.getByText('Call to confirm')).toHaveCount(0);
  // The timeline's own step, with who called
  await expect(main.getByText('Confirmed by phone', { exact: true })).toBeVisible();
  await expect(main).toContainText('· Farhana Rahman');
});

test('a late one says so, and one nobody wants is cancelled', async ({ page }) => {
  await withCodCalls(page);
  await page.goto('/');
  await openFromNav(page, 'Shop orders');
  await openOrder(page, 'W-000013');
  const main = page.getByRole('main');
  await expect(main).toContainText('This order has waited more than a day for a call');
  await expect(main).toContainText('First order from this phone');
  await page.getByRole('button', { name: 'Cancel order' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel order' }).click();
  await toastShown(page, 'W-000013 cancelled');
  await expect(main.getByText('Call to confirm')).toHaveCount(0);
});

test('someone who only reads the orders gets no button', async ({ page }) => {
  await withCodCalls(page);
  await actAs(page, { name: 'Packer', permissions: ['storefront.order.read'] });
  await page.goto('/');
  await openFromNav(page, 'Shop orders');
  await openOrder(page, 'W-000012');
  await expect(page.getByRole('button', { name: 'Confirmed by phone' })).toHaveCount(0);
});

test('the owner picks the check on Shop settings', async ({ page }) => {
  await withCodCalls(page);
  await page.goto('/');
  await openFromNav(page, 'Shop settings');
  const checks = page.getByRole('group', { name: 'Check Cash on Delivery orders' });
  await expect(checks.getByRole('radio', { name: /Your team calls/ })).toBeChecked();
  // Where the SMS reach no phone the code is not offered, and a line says why
  await expect(checks.getByRole('radio', { name: /SMS code/ })).toHaveCount(0);
  await expect(page.getByText('The SMS code shows here once Omnivo can send SMS')).toBeVisible();

  await checks.getByText('No check', { exact: true }).click();
  await page.getByRole('button', { name: 'Save changes' }).click();
  await toastShown(page, 'Shop settings saved');
  await expect(checks.getByRole('radio', { name: /No check/ })).toBeChecked();
  await expectNoSideScroll(page);
});

test('a shop on the SMS code keeps it, and sees the three ways', async ({ page }) => {
  await page.goto('/');
  await openFromNav(page, 'Shop settings');
  const checks = page.getByRole('group', { name: 'Check Cash on Delivery orders' });
  await expect(checks.getByRole('radio')).toHaveCount(3);
  await expect(checks.getByRole('radio', { name: /SMS code/ })).toBeChecked();
});
