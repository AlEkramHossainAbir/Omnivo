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

// Step 23b.8: Publish and the releases (23b.7). The website shows release 2; the draft has Growth's
// new prices and Payroll, a new module (plan-data.ts).

// Step 24d.6: the Plans page by its address, since `/` opens Workspaces for a super admin (D29)
test.beforeEach(async ({ page }) => {
  await page.goto('/plans');
  await expect(page.getByRole('heading', { level: 1, name: 'Plans' })).toBeVisible();
});

// One product's lines in the change list (the page's, or the dialog's over it)
function changeOf(page: Page, name: string) {
  return page
    .getByRole('list', { name: 'What the next release changes' })
    .first()
    .getByRole('listitem')
    .filter({ hasText: name })
    .first();
}

test('Publish lists what the next release changes, and publishing it makes release 3', async ({
  page,
}) => {
  await openFromNav(page, 'Publish');
  await expect(
    page.getByText(/On the website: release 2, published .+ by Tanvir Ahmed\./),
  ).toBeVisible();

  const growth = changeOf(page, 'Growth');
  await expect(growth).toContainText('Changed');
  await expect(growth).toContainText('Changes its price.');
  await expect(growth).toContainText('A month: ৳1,500 → ৳1,800');
  await expect(growth).toContainText('A year: ৳15,000 → ৳18,000');
  const payroll = changeOf(page, 'Payroll');
  await expect(payroll).toContainText('New');
  await expect(payroll).toContainText('Comes onto the website.');
  await expectNoSideScroll(page);

  // The draft is asked for again, and the dialog shows that answer (decision 74)
  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Publish release 3?' });
  await expect(dialog.getByRole('listitem').filter({ hasText: 'Payroll' }).first()).toBeVisible();
  await dialog.getByLabel('Note').fill('Growth costs ৳1,800 a month from December');
  await dialog.getByRole('button', { name: 'Publish release 3' }).click();

  await toastShown(page, 'Release 3 is published');
  await expect(page.getByRole('heading', { level: 1, name: 'Release 3' })).toBeVisible();
  await expect(page.getByText('Growth costs ৳1,800 a month from December')).toBeVisible();
  await expect(page.getByText('This is the release on the website now.')).toBeVisible();

  await openFromNav(page, 'Publish');
  await expect(page.getByText('Nothing to publish')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Publish', exact: true })).toBeDisabled();

  // Payroll's code is fixed now, and the Plans list has no draft line
  await openFromNav(page, 'Plans');
  await expect(listItem(page, /^Payroll/)).toContainText('Released');
  await expect(page.getByText(/differs? from release/)).toBeHidden();
});

test.describe('when someone else publishes first', () => {
  test.use({ otherPublisher: true });

  test('the publish is refused, never made over a release the person did not see', async ({
    page,
  }) => {
    await openFromNav(page, 'Publish');
    await page.getByRole('button', { name: 'Publish', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Publish release 3?' });
    // Tanvir publishes the same draft a moment before this click arrives (fixtures.ts)
    await dialog.getByRole('button', { name: 'Publish release 3' }).click();
    await expect(dialog.getByRole('alert')).toHaveText(
      'Someone published the plans while you were looking. Reload, check the changes again, then publish.',
    );

    await dialog.getByRole('button', { name: 'Cancel' }).click();
    // The page was asked again: his release is the website's, and nothing is left to publish
    await expect(
      page.getByText(/On the website: release 3, published .+ by Tanvir Ahmed\./),
    ).toBeVisible();
    await expect(page.getByText('Nothing to publish')).toBeVisible();
  });
});

test.describe('a role that may not publish', () => {
  test.use({ signedInAs: 'support' });

  test('sees what the next release would change, without the button', async ({ page }) => {
    await openFromNav(page, 'Publish');
    await expect(
      page.getByText('Your role can see the changes but not publish them.'),
    ).toBeVisible();
    await expect(changeOf(page, 'Growth')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Publish', exact: true })).toBeHidden();
  });
});

test('an earlier release can be put back once, as a new release', async ({ page }) => {
  await openFromNav(page, 'Releases');
  await expect(listItem(page, /^Release 2/)).toContainText('On the website');
  await expect(listItem(page, /^Release 1/)).toContainText('6 products');
  await expectNoSideScroll(page);

  await listItem(page, /^Release 1/).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Release 1' })).toBeVisible();
  // Basic was on the website then
  await expect(readOnlyItem(page, 'Basic')).toBeVisible();

  await page.getByRole('button', { name: 'Put this release back' }).click();
  const dialog = page.getByRole('dialog', { name: 'Put release 1 back?' });
  await dialog.getByRole('button', { name: 'Put it back as release 3' }).click();
  await toastShown(page, 'Release 3 is published, with the plans of release 1');
  await expect(page.getByRole('heading', { level: 1, name: 'Release 3' })).toBeVisible();
  await expect(page.getByText('The plans of release 1')).toBeVisible();
  // The live one has no button: putting it back would change nothing
  await expect(page.getByRole('button', { name: 'Put this release back' })).toBeHidden();

  await openFromNav(page, 'Releases');
  await expect(listItem(page, /^Release 3/)).toContainText('Release 1 put back');
  await expect(listItem(page, /^Release 3/)).toContainText('On the website');

  // Release 1 again: the website shows it already
  await listItem(page, /^Release 1/).click();
  await page.getByRole('button', { name: 'Put this release back' }).click();
  await page
    .getByRole('dialog', { name: 'Put release 1 back?' })
    .getByRole('button', { name: 'Put it back as release 4' })
    .click();
  await expect(page.getByRole('dialog').getByRole('alert')).toHaveText(
    'The website shows this already, so there is nothing to publish.',
  );

  // The draft did not change: Publish now lists it against release 3, where Basic is back
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click();
  await openFromNav(page, 'Publish');
  await expect(changeOf(page, 'Basic')).toContainText('Leaves');
  await expect(changeOf(page, 'Growth')).toContainText('A month: ৳1,500 → ৳1,800');
});
