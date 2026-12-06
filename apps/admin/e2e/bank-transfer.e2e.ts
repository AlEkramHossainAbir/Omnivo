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

// Step 24d.6: Record bank transfer (24d.5, D6), on a workspace's page. The price comes from the
// mock's release 2 by the checkout's own rules (console-data.ts → priceTransfer): Starter ৳900 a
// month, Growth ৳1,500, Enterprise "Talk to us" with no price.

// Mitu (Finance) records them; the last test is a super admin's, who publishes too
test.use({ signedInAs: 'finance' });

async function openTransfer(page: Page, workspace: string) {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1, name: 'Workspaces' })).toBeVisible();
  await listItem(page, new RegExp(workspace)).click();
  await expect(page.getByRole('heading', { level: 1, name: workspace })).toBeVisible();
  await page.getByRole('button', { name: 'Record bank transfer' }).click();
  return page.getByRole('dialog', { name: `Record a bank transfer for ${workspace}` });
}

test('a transfer for a priced plan is recorded at the quoted total and moves the plan', async ({
  page,
}) => {
  const dialog = await openTransfer(page, 'Chattogram Traders');
  // It starts on the workspace's own plan and interval, quoted from now: its days ended
  await expect(dialog.getByLabel('Plan')).toHaveValue('starter');
  await expect(dialog.getByText(/Its days run from .+ to .+\./)).toBeVisible();
  const record = dialog.getByRole('button', { name: 'Record ৳900' });
  await expect(record).toBeEnabled();
  await expectNoSideScroll(page);

  // The bank reference is needed, under its box
  await record.click();
  await expect(dialog.getByLabel('Bank reference')).toHaveAttribute('aria-invalid', 'true');
  await dialog.getByLabel('Bank reference').fill('DBBL-FT-2612-55120');
  // Once saved, the dialog asks for no new price on its way out: the page's refresh leaves its
  // quote alone, so a price for the plan that now runs never flashes under the saved transfer
  const quotesAfter: string[] = [];
  await record.click();
  page.on('request', (request) => {
    if (request.url().includes('/bank-transfers/quote')) quotesAfter.push(request.url());
  });

  await toastShown(page, /৳900 recorded, receipt OMN-\d{4}-\d{2}-\d{5}/);
  await expect(page.getByText('Active', { exact: true }).first()).toBeVisible();
  await expect(readOnlyItem(page, 'Recorded a bank transfer')).toContainText('Mitu Akter');
  // Its payments list it at once, paid, by bank transfer
  await expect(listItem(page, /Bank transfer/).first()).toContainText('Paid');
  expect(quotesAfter).toEqual([]);
});

test('a "Talk to us" plan waits for the agreed price, and a coupon that is not taken says why', async ({
  page,
}) => {
  const dialog = await openTransfer(page, 'Chattogram Traders');
  await dialog.getByLabel('Plan').selectOption({ label: 'Enterprise · Talk to us' });
  await expect(dialog.getByText('Type the agreed price to see what the owner pays.')).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Record transfer' })).toBeDisabled();

  await dialog.getByLabel('Agreed price, By the month').fill('25000');
  await expect(dialog.getByRole('button', { name: 'Record ৳25,000' })).toBeEnabled();

  // LAUNCH20 is for the first paid payment, and Chattogram paid before: the quote says so, and
  // nothing can be recorded until the coupon is taken off
  await dialog.getByLabel('Coupon').fill('LAUNCH20');
  await expect(
    dialog.getByText('Your workspace has already used what this coupon gives.'),
  ).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Record transfer' })).toBeDisabled();
  await dialog.getByLabel('Coupon').fill('');
  await expect(dialog.getByRole('button', { name: 'Record ৳25,000' })).toBeEnabled();
});

test.describe('a super admin', () => {
  test.use({ signedInAs: 'super_admin' });

  test('a total that changed since the quote is not recorded: the new one shows', async ({
    page,
  }) => {
    let dialog = await openTransfer(page, 'Rahman Garments');
    // Signed up from Growth: the dialog starts on it, at release 2's price, from the trial's end
    await expect(dialog.getByLabel('Plan')).toHaveValue('growth');
    await expect(dialog.getByRole('button', { name: 'Record ৳1,500' })).toBeEnabled();
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(dialog).toBeHidden();

    // Release 3 (Growth at ৳1,800) goes on the website while the old quote is still on this tab
    await openFromNav(page, 'Publish');
    await page.getByRole('button', { name: 'Publish', exact: true }).click();
    const publish = page.getByRole('dialog', { name: 'Publish release 3?' });
    await publish.getByLabel('Note').fill('Growth costs ৳1,800 a month from December');
    await publish.getByRole('button', { name: 'Publish release 3' }).click();
    await toastShown(page, 'Release 3 is published');

    await openFromNav(page, 'Workspaces');
    await listItem(page, /Rahman Garments/).click();
    await page.getByRole('button', { name: 'Record bank transfer' }).click();
    dialog = page.getByRole('dialog', { name: 'Record a bank transfer for Rahman Garments' });
    await dialog.getByLabel('Bank reference').fill('BRAC-NPSB-77120');
    // The quote of a minute ago is still the one on screen; the API refuses it
    await dialog.getByRole('button', { name: 'Record ৳1,500' }).click();
    await expect(
      dialog.getByText(
        'The price changed since you saw it. Look at the new total, then record it.',
      ),
    ).toBeVisible();
    await dialog.getByRole('button', { name: 'Record ৳1,800' }).click();

    await toastShown(page, /৳1,800 recorded, receipt OMN-/);
    // Paid in the trial: it starts when the trial ends (24b's B1)
    await expect(page.getByText(/Then Growth, .+, from .+\. Already paid\./)).toBeVisible();
  });
});
