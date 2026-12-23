import {
  expect,
  expectNoSideScroll,
  listItem,
  openFromNav,
  readOnlyItem,
  test,
} from './helpers.js';

// Step 41 (41.5): the Cleanup page. The mock (console-data.ts → cleanupOf) answers in dry_run with
// Narayanganj Knit (warned 3 days ago, deleted in 4), Comilla Traders (its warning goes next) and
// Monirul Haque, who signed up 9 days ago and never confirmed the email.

test.describe('a super admin', () => {
  test('sees what the cleanup will warn about and delete', async ({ page }) => {
    await page.goto('/');
    await openFromNav(page, 'Cleanup');
    await expect(
      page.getByText('Dry run. This is what would happen; nothing is sent or deleted.'),
    ).toBeVisible();

    const warned = listItem(page, /Narayanganj Knit/);
    await expect(warned.getByText('Warned', { exact: true })).toBeVisible();
    await expect(warned.getByText('94 days ago')).toBeVisible();
    const due = listItem(page, /Comilla Traders/);
    await expect(due.getByText('Warning goes next')).toBeVisible();
    await expect(due.getByText('7 days after the warning')).toBeVisible();

    const signup = readOnlyItem(page, 'monir@jashorepharma.com');
    await expect(signup.getByText('Jashore Pharma')).toBeVisible();
    await expect(page.getByText('Deleted on the next run.', { exact: false })).toBeVisible();
    await expectNoSideScroll(page);

    // A workspace opens its own page, which says it was warned
    await warned.click();
    await expect(page.getByRole('heading', { level: 1, name: 'Narayanganj Knit' })).toBeVisible();
    await expect(page.getByText('Its owners were warned on', { exact: false })).toBeVisible();
  });

  test('a workspace with no warning has no notice', async ({ page }) => {
    await page.goto('/');
    await openFromNav(page, 'Cleanup');
    await listItem(page, /Comilla Traders/).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Comilla Traders' })).toBeVisible();
    await expect(page.getByText('Its owners were warned on', { exact: false })).toBeHidden();
  });
});

test.describe('support', () => {
  test.use({ signedInAs: 'support' });

  test('reads the cleanup too', async ({ page }) => {
    await page.goto('/');
    await openFromNav(page, 'Cleanup');
    await expect(listItem(page, /Comilla Traders/)).toBeVisible();
  });
});

test.describe('a catalog manager', () => {
  test.use({ signedInAs: 'catalog_manager' });

  test('has no Cleanup page', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1, name: 'Coupons' })).toBeVisible();
    await expect(
      page
        .getByRole('navigation', { name: 'Admin console' })
        .getByRole('link', { name: 'Cleanup' }),
    ).toBeHidden();
    await page.goto('/cleanup');
    await expect(page.getByRole('heading', { level: 1, name: 'Coupons' })).toBeVisible();
  });
});
