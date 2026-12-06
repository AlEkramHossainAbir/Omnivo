import {
  expect,
  expectNoSideScroll,
  openFromNav,
  readOnlyItem,
  test,
  toastShown,
} from './helpers.js';

// Step 23b.8: the team page (23b.7), super admins only. Nusrat is signed in; the mock's team is one
// person per role, plus Sabbir, who has not set up the app yet (fixtures.ts).

// Step 24d.6: the Plans page by its address, since `/` opens Workspaces for a super admin (D29)
test.beforeEach(async ({ page }) => {
  await page.goto('/plans');
  await expect(page.getByRole('heading', { level: 1, name: 'Plans' })).toBeVisible();
});

test('a super admin changes a role, resets two-step and takes someone off the team', async ({
  page,
}) => {
  await openFromNav(page, 'Team');
  await expectNoSideScroll(page);

  // Her own row says so and has no menu: the API refuses a change to oneself (staff_self)
  await expect(readOnlyItem(page, 'nusrat@omnivosoft.com')).toContainText('You');
  await expect(page.getByRole('button', { name: 'Actions for Nusrat Jahan' })).toBeHidden();
  await expect(readOnlyItem(page, 'sabbir@omnivosoft.com')).toContainText('Not set up');
  await expect(readOnlyItem(page, 'rafiq@omnivosoft.com')).toContainText(
    '2 of 10 recovery codes left',
  );

  await page.getByRole('button', { name: 'Actions for Tanvir Ahmed' }).click();
  await page.getByRole('menuitem', { name: 'Change role' }).click();
  const roleDialog = page.getByRole('dialog', { name: 'Change Tanvir Ahmed’s role' });
  // The same role would change nothing
  await expect(roleDialog.getByRole('button', { name: 'Change role' })).toBeDisabled();
  await roleDialog.getByLabel('Role').selectOption({ label: 'Support' });
  await roleDialog.getByRole('button', { name: 'Change role' }).click();
  await toastShown(page, 'Tanvir Ahmed’s role is Support now');
  await expect(readOnlyItem(page, 'tanvir@omnivosoft.com')).toContainText('Support');

  // A reset asks first: it signs the person out of the console at once
  await page.getByRole('button', { name: 'Actions for Rafiq Islam' }).click();
  await page.getByRole('menuitem', { name: 'Reset two-step' }).click();
  await page
    .getByRole('dialog', { name: 'Reset Rafiq Islam’s two-step?' })
    .getByRole('button', { name: 'Reset two-step' })
    .click();
  await toastShown(page, 'Rafiq Islam’s two-step is reset');
  await expect(readOnlyItem(page, 'rafiq@omnivosoft.com')).toContainText('Not set up');
  // Not set up: nothing to reset until the next sign-in sets the app up
  await page.getByRole('button', { name: 'Actions for Rafiq Islam' }).click();
  await expect(page.getByRole('menuitem', { name: 'Reset two-step' })).toBeHidden();
  await page.keyboard.press('Escape');

  await page.getByRole('button', { name: 'Actions for Mitu Akter' }).click();
  await page.getByRole('menuitem', { name: 'Take off the team' }).click();
  await page
    .getByRole('dialog', { name: 'Take Mitu Akter off the team?' })
    .getByRole('button', { name: 'Take off the team' })
    .click();
  await toastShown(page, 'Mitu Akter is off the team');
  await expect(readOnlyItem(page, 'mitu@omnivosoft.com')).toBeHidden();

  // Each change is in the audit log, with the old and the new role
  await openFromNav(page, 'Audit log');
  const roleChange = readOnlyItem(page, 'Changed a role').filter({ hasText: 'Tanvir Ahmed' });
  await expect(roleChange).toContainText('Catalog manager → Support');
  await expect(readOnlyItem(page, 'Took someone off the team').first()).toBeVisible();
});

test.describe('a catalog manager', () => {
  test.use({ signedInAs: 'catalog_manager' });

  test('has no team page and no audit log, even typed in the address', async ({ page }) => {
    const nav = page.getByRole('navigation', { name: 'Admin console' });
    await expect(nav.getByRole('link', { name: 'Plans' })).toBeVisible();
    await expect(nav.getByRole('link', { name: 'Team' })).toBeHidden();
    await expect(nav.getByRole('link', { name: 'Audit log' })).toBeHidden();
    // But Add product: plans.manage is the catalog manager's own work
    await expect(page.getByRole('button', { name: 'Add product' })).toBeVisible();

    // A page the role may not open goes to its first page: Coupons for a catalog manager (D29)
    await page.goto('/team');
    await expect(page).toHaveURL(/\/coupons$/);
    await page.goto('/audit');
    await expect(page).toHaveURL(/\/coupons$/);
  });
});
