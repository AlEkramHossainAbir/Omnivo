import {
  expect,
  expectNoSideScroll,
  listItem,
  openFromNav,
  readOnlyItem,
  test,
} from './helpers.js';

// Step 23b.8: the platform's audit log (23b.7). The mock's log has the team's last month (a sign-in
// on most days), the plans' history and the two releases: more than one page of 50 (staff-data.ts,
// plan-data.ts).

test.beforeEach(async ({ page }) => {
  // `/` opens Workspaces for a super admin since 24d (D29)
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1, name: 'Workspaces' })).toBeVisible();
});

test('the log is newest first, and its filter is in the address', async ({ page }) => {
  await openFromNav(page, 'Audit log');
  // The newest rows are the team's sign-ins: the releases are weeks old
  await expect(readOnlyItem(page, 'Signed in').first()).toBeVisible();
  await expectNoSideScroll(page);

  await page.getByLabel('Show').selectOption({ label: 'Releases' });
  await expect(page).toHaveURL(/\/audit\?entityType=plan_release$/);
  await expect(
    readOnlyItem(page, 'Published a release').filter({ hasText: 'Release 1' }),
  ).toBeVisible();
  await expect(
    readOnlyItem(page, 'Published a release').filter({ hasText: 'Release 2' }),
  ).toBeVisible();
  await expect(readOnlyItem(page, 'Signed in')).toHaveCount(0);

  // Back undoes the filter, as the address changed
  await page.goBack();
  await expect(page).toHaveURL(/\/audit$/);
  await expect(readOnlyItem(page, 'Signed in').first()).toBeVisible();

  // A typed address the API would refuse shows everything, never an error page (decision 79).
  // Not "workspace": since 24d that is a kind of entry the log has
  await page.goto('/audit?entityType=customer');
  await expect(page.getByLabel('Show')).toHaveValue('all');
  await expect(readOnlyItem(page, 'Signed in').first()).toBeVisible();
});

test('a product’s history opens from its page', async ({ page }) => {
  await openFromNav(page, 'Plans');
  await listItem(page, /^Growth/).click();
  await page.getByRole('button', { name: 'More actions' }).click();
  await page.getByRole('menuitem', { name: 'History in the audit log' }).click();

  await expect(page.getByText('The history of Growth')).toBeVisible();
  const change = readOnlyItem(page, 'Changed a product');
  await expect(change).toContainText('Price a month: ৳1,500 → ৳1,800');
  await expect(change).toContainText('Price a year: ৳15,000 → ৳18,000');
  await expect(readOnlyItem(page, 'Added a product')).toBeVisible();
  await expect(readOnlyItem(page, 'Signed in')).toHaveCount(0);

  await page.getByRole('link', { name: 'Show everything' }).click();
  await expect(readOnlyItem(page, 'Signed in').first()).toBeVisible();
});

test('the next page loads at the end of the list', async ({ page }) => {
  await openFromNav(page, 'Audit log');
  // Nusrat was the first one on the team: her row is the oldest, on the second page
  const oldest = readOnlyItem(page, 'Put someone on the team').filter({ hasText: 'Nusrat Jahan' });
  await expect(readOnlyItem(page, 'Signed in').first()).toBeVisible();
  await expect(oldest).toHaveCount(0);
  // The table scrolls inside its own box on a desktop and with the page on a phone, and draws only
  // the rows near the screen: the last row drawn, brought into view, draws the next ones, and the
  // end of the first page asks for the second. Each step moves about one screen, and the oldest row
  // is about ten screens down on a phone: short tries at an even pace leave room for many steps
  // (the default backoff of toPass allowed only six or seven in 15 s, and failed on 2026-12-10).
  // The text is checked inside the same try: once the cards are measured, the list's height changes
  // and the virtualizer may drop the row again, so a separate check after the loop found nothing on
  // a slow CI machine. Each try scrolls the last row back into view first.
  await expect(async () => {
    await readOnlyItem(page, /./).last().scrollIntoViewIfNeeded();
    // Put there by the server's command, not by a person
    await expect(oldest).toContainText('The staff command', { timeout: 500 });
  }).toPass({ intervals: [100], timeout: 30_000 });
});

test.describe('finance', () => {
  test.use({ signedInAs: 'finance' });

  test('reads the audit log and the plans, and changes nothing', async ({ page }) => {
    const nav = page.getByRole('navigation', { name: 'Admin console' });
    await expect(nav.getByRole('link', { name: 'Team' })).toBeHidden();
    await expect(page.getByRole('button', { name: 'Add product' })).toBeHidden();
    await openFromNav(page, 'Audit log');
    // The team list is a super admin's: the log names the products, not the people done to
    await expect(readOnlyItem(page, 'Signed in').first()).toBeVisible();
  });
});
