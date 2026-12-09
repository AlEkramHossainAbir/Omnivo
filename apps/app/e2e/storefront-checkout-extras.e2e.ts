import type { Page, Request } from '@playwright/test';

import {
  expect,
  expectNoSideScroll,
  listItem,
  openFromNav,
  test,
  toastShown,
  waitForCopy,
  withShopDesign,
} from './helpers.js';

// Step 29d.8: the ERP's editors from 29d.5 (the guide's § 10, decisions E2 and E6). Rahman
// Fashion's shop is Classic unless withShopDesign() makes it Bento; a Bento shop's seed has three
// Pay online buttons and two delivery times inside Dhaka (10:00–12:00, and 18:00–20:00 that closes
// two hours before and takes 40 orders a day), and its orders carry the extras
// (mocks/storefront-order-data.ts → seedExtras): W-000001 paid with bKash, W-000004 a time whose
// money came after it closed, W-000005 a time tomorrow evening.
// Saves wait for their toast to close (toastShown), so the tests that save get more time.

async function start(page: Page): Promise<void> {
  await page.goto('/');
  await waitForCopy(page);
}

function nextSettingsPut(page: Page): Promise<Request> {
  return page.waitForRequest(
    (request) =>
      request.method() === 'PUT' &&
      new URL(request.url()).pathname.endsWith('/storefront/settings'),
  );
}

function slot(page: Page, number: number) {
  return page.getByRole('group', { name: `Time ${String(number)}`, exact: true });
}

// The orders list's tabs: a segmented control whose radios are hidden (storefront-orders.e2e.ts)
async function showTab(page: Page, name: string): Promise<void> {
  await page.getByRole('group', { name: 'Show' }).getByText(name, { exact: true }).click();
}

async function openOrder(page: Page, number: string): Promise<void> {
  await listItem(page, new RegExp(number)).click();
  await expect(page.getByRole('heading', { level: 1, name: number })).toBeVisible();
}

test('a Classic shop shows none of the extras, and its save sends none of them', async ({
  page,
}) => {
  test.slow();
  await start(page);
  await openFromNav(page, 'Shop settings');
  await expect(page.getByRole('heading', { name: 'The shop is open' })).toBeVisible();

  await expect(page.getByRole('heading', { name: 'Delivery times' })).toHaveCount(0);
  await expect(
    page.getByRole('group', { name: 'Show Pay online as separate buttons' }),
  ).toHaveCount(0);
  await expect(page.getByRole('checkbox', { name: /^Let shoppers switch the shop/ })).toHaveCount(
    0,
  );

  // Left out means "keep what is saved" (29d.1): the body is the one a shop sent before 29d
  await page.getByLabel('Hotline').fill('09612-777888');
  const put = nextSettingsPut(page);
  await page.getByRole('button', { name: 'Save changes' }).click();
  const body: unknown = (await put).postDataJSON();
  expect(body).not.toHaveProperty('onlineChannels');
  expect(body).not.toHaveProperty('deliverySlots');
  expect(body).not.toHaveProperty('slotDays');
  expect(body).not.toHaveProperty('secondLanguageOn');
  await toastShown(page, 'Shop settings saved');
});

test('a Bento shop sets its buttons, its language switch and its delivery times', async ({
  page,
}) => {
  test.slow();
  await withShopDesign(page, 'bento');
  await start(page);
  await openFromNav(page, 'Shop settings');

  const channels = page.getByRole('group', { name: 'Show Pay online as separate buttons' });
  await expect(channels.getByRole('checkbox', { name: 'bKash' })).toBeChecked();
  await expect(channels.getByRole('checkbox', { name: 'Card' })).toBeChecked();

  // The saved times, as the editor reads them back
  await expect(page.getByRole('heading', { name: 'Delivery times' })).toBeVisible();
  await expect(slot(page, 2).getByLabel('From')).toHaveValue('18:00');
  await expect(slot(page, 2).getByLabel('Closes')).toHaveValue('120');
  await expect(slot(page, 2).getByLabel('Closes').locator('option:checked')).toHaveText(
    '2 hours before',
  );
  await expect(slot(page, 2).getByLabel(/^Orders a day/)).toHaveValue('40');

  // A new time starts with no zone: a courier's zone would promise a time no courier keeps
  await page.getByRole('button', { name: 'Add delivery time' }).click();
  const added = slot(page, 3);
  await added.getByLabel('From').selectOption('14:00');
  await added.getByLabel('To').selectOption('16:00');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(added.getByText('Tick at least one zone for this slot.')).toBeVisible();
  await added.getByRole('checkbox', { name: 'Inside Dhaka' }).check();

  await channels.getByRole('checkbox', { name: 'Nagad' }).uncheck();
  await page.getByRole('checkbox', { name: 'Let shoppers switch the shop to বাংলা' }).check();
  await expectNoSideScroll(page);

  const put = nextSettingsPut(page);
  await page.getByRole('button', { name: 'Save changes' }).click();
  expect((await put).postDataJSON()).toMatchObject({
    onlineChannels: ['bkash', 'card'],
    secondLanguageOn: true,
    slotDays: 2,
    deliverySlots: [
      { id: 'slot-0a1b2c3d', from: '10:00', to: '12:00' },
      { id: 'slot-4e5f6a7b', from: '18:00', cutoffMinutes: 120, capacity: 40 },
      // A new one has no id: the API (and the mock) gives it one
      { id: null, from: '14:00', to: '16:00', zoneIds: ['zone-1a2b3c4d'], capacity: null },
    ],
  });
  await toastShown(page, 'Shop settings saved');
  // The answer is the saved list, in time order: the new one is the second time now
  await expect(slot(page, 2).getByLabel('From')).toHaveValue('14:00');
  await expect(slot(page, 3).getByLabel('From')).toHaveValue('18:00');
  await expect(page.getByRole('button', { name: 'Save changes' })).toHaveCount(0);
});

test('a deleted zone leaves the times that named it, before anything is sent', async ({ page }) => {
  await withShopDesign(page, 'bento');
  await start(page);
  await openFromNav(page, 'Shop settings');
  await expect(slot(page, 1).getByRole('checkbox', { name: 'Inside Dhaka' })).toBeChecked();

  // Both times are for Inside Dhaka only: with the zone gone, each has none
  await page.getByRole('button', { name: 'Remove zone 1' }).click();
  await expect(slot(page, 1).getByRole('checkbox', { name: 'Inside Dhaka' })).toHaveCount(0);
  let sent = false;
  page.on('request', (request) => {
    if (request.method() === 'PUT' && request.url().endsWith('/storefront/settings')) sent = true;
  });
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(slot(page, 1).getByText('Tick at least one zone for this slot.')).toBeVisible();
  await expect(slot(page, 2).getByText('Tick at least one zone for this slot.')).toBeVisible();
  expect(sent).toBe(false);
});

test.describe('a Bento shop order', () => {
  // The shop orders are seeded only when a test asks (fixtures.ts → MOCK_NO_SHOP_ORDERS_KEY)
  test.use({ shopOrders: true });

  test('a Bento order shows its delivery time, a late payment and the button tapped', async ({
    page,
  }) => {
    await withShopDesign(page, 'bento');
    await start(page);
    await openFromNav(page, 'Shop orders');

    // W-000004: paid after its evening time closed. It keeps the time, and the packer is told
    await showTab(page, 'Packed');
    await openOrder(page, 'W-000004');
    const deliverTo = page
      .locator('section')
      .filter({ has: page.getByRole('heading', { name: 'Deliver to' }) });
    await expect(deliverTo.getByText('Delivery time')).toBeVisible();
    await expect(deliverTo.getByText(/, 18:00–20:00$/)).toBeVisible();
    await expect(
      deliverTo.getByText(
        'The payment came after this time closed. Call the shopper to agree on a time.',
      ),
    ).toBeVisible();
    // Its tries say the button the shopper tapped (Nagad), besides what SSLCommerz says paid
    const payments = page
      .locator('section')
      .filter({ has: page.getByRole('heading', { name: 'Payments' }) });
    await expect(payments.getByText('Chosen at checkout').first()).toBeVisible();
    await expect(payments.getByText('Nagad', { exact: true }).first()).toBeVisible();
    await expectNoSideScroll(page);

    // W-000005: the Packed dialog's first line is the time, where the packer decides what goes first
    await page.getByRole('link', { name: 'Shop orders' }).first().click();
    await showTab(page, 'New');
    await openOrder(page, 'W-000005');
    await page.getByRole('button', { name: 'Mark packed' }).click();
    const dialog = page.getByRole('dialog', { name: 'Pack W-000005' });
    await expect(dialog.getByText(/^Deliver on .+, 18:00–20:00$/)).toBeVisible();
  });
});
