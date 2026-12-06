import { expect, expectNoSideScroll, listItem, openFromNav, test, toastShown } from './helpers.js';

// Step 24d.6: Payments and one payment's page (24d.5, D8). The mock's payments (console-data.ts):
// five paid (by SSLCommerz ৳900, ৳1,680 and ৳15,000, a ৳900 bank transfer, and ৳0 covered by
// PARTNER100), one failed, one expired, one whose page did not open, and Rahman Garments' try
// that is still on SSLCommerz's page.

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1, name: 'Workspaces' })).toBeVisible();
  await openFromNav(page, 'Payments');
});

test('the totals count the paid payments the filters keep, and the filters are in the address', async ({
  page,
}) => {
  await expect(page.getByText('৳18,480')).toBeVisible();
  await expect(page.getByText('5 payments')).toBeVisible();
  await expect(listItem(page, /Nirvor Shop/)).toContainText('Page did not open');
  await expectNoSideScroll(page);

  await page.getByLabel('Paid with').selectOption({ label: 'Bank transfer' });
  await expect(page).toHaveURL(/\/payments\?method=bank_transfer$/);
  await expect(listItem(page, /Sylhet Pharma Distribution/)).toBeVisible();
  await expect(listItem(page, /Nirvor Shop/)).toHaveCount(0);
  await expect(page.getByText('1 payment', { exact: true }).first()).toBeVisible();

  // The search takes a gateway's transaction ID too
  await page.getByLabel('Paid with').selectOption({ label: 'Every way' });
  await page.getByLabel('Search', { exact: true }).fill('K7Q2M9');
  await expect(page).toHaveURL(/search=K7Q2M9/);
  await expect(listItem(page, /Sylhet Pharma Distribution/)).toHaveCount(1);
  await expect(listItem(page, /Chattogram Traders/)).toHaveCount(0);
});

test('a last day before the first asks nothing and says what to fix', async ({ page }) => {
  // Typed in the address, as a link a colleague sent could be
  await page.goto('/payments?from=2026-12-10&to=2026-12-01');
  await expect(page.getByText('The last day must be on or after the first day.')).toBeVisible();
  await expect(page.getByRole('table', { name: 'Payments' })).toBeHidden();
  await expect(page.getByText('Paid', { exact: true })).toBeHidden();
});

test('a paid payment shows the gateway’s facts and takes a note; a started one is asked again', async ({
  page,
}) => {
  await listItem(page, /Sylhet Pharma Distribution/)
    .filter({ hasText: 'SSLCommerz' })
    .click();
  await expect(page.getByRole('heading', { level: 1, name: /^OMN-/ })).toBeVisible();
  await expect(page.getByText('K7Q2M9XPA4RT8VB3N6CD')).toBeVisible();
  await expect(page.getByText('BKASH-BKash')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Download receipt' })).toHaveAttribute(
    'href',
    /\/receipts\/OMN-.+\.pdf$/,
  );
  await expectNoSideScroll(page);

  await page.getByLabel('Add a note').fill('The owner asked for a receipt with the BIN on it');
  await page.getByRole('button', { name: 'Add note' }).click();
  await toastShown(page, 'Note added');
  await expect(page.getByText('The owner asked for a receipt with the BIN on it')).toBeVisible();

  await openFromNav(page, 'Payments');
  await page.getByLabel('Status').selectOption({ label: 'Waiting for the payment' });
  await listItem(page, /Rahman Garments/).click();
  await page.getByRole('button', { name: 'Check with SSLCommerz' }).click();
  await toastShown(page, 'SSLCommerz has nothing on it yet. The owner may still be on its page.');
});

test.describe('support', () => {
  test.use({ signedInAs: 'support' });

  test('reads a payment and its notes, and adds none', async ({ page }) => {
    await listItem(page, /Sylhet Pharma Distribution/)
      .filter({ hasText: 'Bank transfer' })
      .click();
    await expect(page.getByText('DBBL-FT-2611-48213')).toBeVisible();
    await expect(page.getByText(/The owner asked to move to Starter/)).toBeVisible();
    await expect(page.getByLabel('Add a note')).toBeHidden();
  });
});
