import type { Page } from '@playwright/test';

import {
  expect,
  expectNoSideScroll,
  listItem,
  openFromNav,
  readOnlyItem,
  test,
  toastShown,
} from './helpers.js';

// Step 24d.6: Workspaces and one workspace's page (24d.5), with More trial days and More grace
// days. The mock has six workspaces, one per state the console shows (console-data.ts): Rahman
// Garments (trial, signed up from Growth), Sylhet Pharma Distribution (Growth with add-ons, a
// smaller plan paid to follow), Chattogram Traders (payment due, its user limit full), Nirvor Shop
// (read only), Dhaka Fabrics (Free plan, no owner) and Karim Electronics (trial with a yearly plan
// paid to start after it).

// A workspace's row (a card on a phone), then its page
async function openWorkspace(page: Page, name: string): Promise<void> {
  await listItem(page, new RegExp(name)).click();
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
}

test.describe('a super admin', () => {
  test.beforeEach(async ({ page }) => {
    // `/` opens Workspaces for a super admin (D29)
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1, name: 'Workspaces' })).toBeVisible();
  });

  test('the list says who owns each workspace and when its days end, and filters by the address', async ({
    page,
  }) => {
    await expect(listItem(page, /Sylhet Pharma Distribution/)).toContainText(
      'shamim@sylhetpharma.com.bd and 2 more owners',
    );
    await expect(listItem(page, /Dhaka Fabrics/)).toContainText('No owner');
    await expect(listItem(page, /Dhaka Fabrics/)).toContainText('Never ends');
    await expect(listItem(page, /Rahman Garments/)).toContainText('Trial ends');
    await expect(listItem(page, /Nirvor Shop/)).toContainText('Read only since');
    await expectNoSideScroll(page);

    // The status is worked out from the dates on every read, and kept in the address
    await page.getByLabel('Plan status').selectOption({ label: 'Payment due' });
    await expect(page).toHaveURL(/\/workspaces\?state=past_due$/);
    await expect(listItem(page, /Chattogram Traders/)).toContainText('Read only from');
    await expect(listItem(page, /Rahman Garments/)).toHaveCount(0);
    // A reload (or a link sent to a colleague) opens the same list
    await page.reload();
    await expect(page.getByLabel('Plan status')).toHaveValue('past_due');
    await expect(listItem(page, /Chattogram Traders/)).toBeVisible();

    // The search finds an owner's email too, and keeps the status
    await page.getByLabel('Plan status').selectOption({ label: 'Every status' });
    await page.getByLabel('Search', { exact: true }).fill('rokeya@');
    await expect(page).toHaveURL(/search=rokeya%40/);
    await expect(listItem(page, /Sylhet Pharma Distribution/)).toBeVisible();
    await expect(listItem(page, /Rahman Garments/)).toHaveCount(0);

    // Nothing found: the empty state's button shows every workspace again
    await page.getByLabel('Search', { exact: true }).fill('no-such-shop');
    await expect(page.getByText('No workspace matches')).toBeVisible();
    await page.getByRole('button', { name: 'Show every workspace' }).click();
    await expect(page).toHaveURL(/\/workspaces$/);
    await expect(listItem(page, /Rahman Garments/)).toBeVisible();
  });

  test('a trial gets more days, and the history says who gave them and why', async ({ page }) => {
    await openWorkspace(page, 'Rahman Garments');
    await expect(page.getByText('Signed up from the website’s growth button.')).toBeVisible();
    // In its trial: no grace days to give
    await expect(page.getByRole('button', { name: 'More grace days' })).toBeHidden();
    await expect(page.getByText('Nothing yet.')).toBeVisible();
    await expectNoSideScroll(page);

    await page.getByRole('button', { name: 'More trial days' }).click();
    const dialog = page.getByRole('dialog', { name: 'More trial days for Rahman Garments' });
    // A short reason is refused under its box, before anything is sent
    await dialog.getByLabel('Days').fill('7');
    await dialog.getByLabel('Why').fill('Bank');
    await dialog.getByRole('button', { name: 'Give more trial days' }).click();
    await expect(
      dialog.getByText('Say why in a few more words. The audit log keeps it.'),
    ).toBeVisible();
    // The new end shows while typing
    await expect(dialog.getByText(/The trial ends on .+, and it goes read only on/)).toBeVisible();
    await dialog.getByLabel('Why').fill('The owner is waiting for the bank to open an account');
    await dialog.getByRole('button', { name: 'Give more trial days' }).click();

    await toastShown(page, /Rahman Garments’s trial ends on .+ now/);
    const entry = readOnlyItem(page, 'Gave more trial days');
    await expect(entry).toContainText('Nusrat Jahan');
    await expect(entry).toContainText('The owner is waiting for the bank to open an account');
  });

  test('a read-only workspace gets more grace days and can work again at once', async ({
    page,
  }) => {
    await openWorkspace(page, 'Nirvor Shop');
    await expect(page.getByText('Read only', { exact: true }).first()).toBeVisible();
    // The week Rafiq gave it before (the mock's seed)
    await expect(readOnlyItem(page, 'Gave more trial days')).toContainText('Rafiq Islam');

    await page.getByRole('button', { name: 'More grace days' }).click();
    const dialog = page.getByRole('dialog', { name: 'More grace days for Nirvor Shop' });
    await dialog.getByLabel('Days').fill('3');
    await dialog.getByLabel('Why').fill('The owner sent the transfer; the bank shows it tomorrow');
    await dialog.getByRole('button', { name: 'Give more grace days' }).click();

    await toastShown(page, /Nirvor Shop goes read only on .+ now/);
    await expect(page.getByText('Payment due', { exact: true }).first()).toBeVisible();
    await expect(readOnlyItem(page, 'Gave more grace days')).toContainText('Nusrat Jahan');
  });

  test('a trial with a paid plan waiting gets no more trial days, and usage shows full limits', async ({
    page,
  }) => {
    // The list ends the trial on the day the paid year starts, not on the year's own end, which
    // is the end the row stores (24b, decision 52)
    const row = listItem(page, /Karim Electronics/);
    await expect(row).toContainText('Trial ends');
    const ends = /Trial ends (\d{1,2} \w{3} \d{4})/.exec(await row.innerText())?.[1] ?? 'none';
    await openWorkspace(page, 'Karim Electronics');
    await expect(
      page.getByText(new RegExp(`Then Growth, .+, from ${ends}\\. Already paid\\.`)),
    ).toBeVisible();
    // The paid year starts when the trial ends: more trial days would be lost (24b's B1)
    await expect(page.getByRole('button', { name: 'More trial days' })).toBeHidden();

    await openFromNav(page, 'Workspaces');
    await openWorkspace(page, 'Chattogram Traders');
    // Starter gives 5 users, and it has 5; it names no invoice limit, so its 12 are over 0
    const usage = page.getByRole('list').filter({ hasText: 'Posted in' });
    await expect(usage.getByRole('listitem').filter({ hasText: 'Users' })).toContainText('Full');
    await expect(usage.getByRole('listitem').filter({ hasText: 'Invoices a month' })).toContainText(
      'Over the limit',
    );
    await expectNoSideScroll(page);
  });
});

test.describe('support', () => {
  test.use({ signedInAs: 'support' });

  test('gives days but records no bank transfer', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1, name: 'Workspaces' })).toBeVisible();
    await openWorkspace(page, 'Rahman Garments');
    await expect(page.getByRole('button', { name: 'More trial days' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Record bank transfer' })).toBeHidden();
    // Support reads the payments (D2), to answer "did my payment go through?"
    await expect(page.getByRole('heading', { name: 'Payments' })).toBeVisible();
  });
});

test.describe('a catalog manager', () => {
  test.use({ signedInAs: 'catalog_manager' });

  test('lands on Coupons and has no Workspaces, even typed in the address', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1, name: 'Coupons' })).toBeVisible();
    const nav = page.getByRole('navigation', { name: 'Admin console' });
    await expect(nav.getByRole('link', { name: 'Workspaces' })).toBeHidden();
    await expect(nav.getByRole('link', { name: 'Payments' })).toBeHidden();

    await page.goto('/workspaces');
    await expect(page).toHaveURL(/\/coupons$/);
  });
});
