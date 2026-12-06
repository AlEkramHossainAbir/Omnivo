import type { Page } from '@playwright/test';

import { expect, expectNoSideScroll, listItem, test, toastShown } from './helpers.js';

// Step 23b.8: the plans list and a product's page (23b.6), signed in as a super admin. The mock's
// draft differs from release 2 in two products: Growth's new prices and Payroll, a new module
// (plan-data.ts).

// Step 24d.6: the Plans page by its address, since `/` opens Workspaces for a super admin (D29)
test.beforeEach(async ({ page }) => {
  await page.goto('/plans');
  await expect(page.getByRole('heading', { level: 1, name: 'Plans' })).toBeVisible();
});

// An icon button by its whole name. On a phone a product is a card that is itself a button, and
// its name holds the names of the buttons inside it ("Free free Plan Move Free up")
function iconButton(page: Page, name: string) {
  return page.getByRole('button', { name, exact: true });
}

// The price box: by its role, since "Invoices a month" (a feature's checkbox) has the words too
function monthPrice(page: Page) {
  return page.getByRole('textbox', { name: 'A month (optional)' });
}

// The draft's line above the list, by how many products differ
function draftLine(count: number) {
  return `${String(count)} products differ from release 2, the one on the website.`;
}

test('the list shows the draft in its order, its prices, and what differs from the website', async ({
  page,
}) => {
  await expect(page.getByText(draftLine(2))).toBeVisible();
  await expect(page.getByRole('link', { name: 'Review and publish' })).toBeVisible();

  const growth = listItem(page, /^Growth/);
  await expect(growth).toContainText('৳1,800 a month');
  await expect(growth).toContainText('৳18,000 a year');
  await expect(growth).toContainText('Shown, highlighted');
  await expect(listItem(page, /^Enterprise/)).toContainText('Talk to us');
  await expect(listItem(page, /^Payroll/)).toContainText('Not released yet');

  // The ends of the order can't move further
  await expect(iconButton(page, 'Move Free up')).toBeDisabled();
  await expect(iconButton(page, 'Move Payroll down')).toBeDisabled();
  await expectNoSideScroll(page);

  // Basic left the pricing page in release 2: it waits under Archived
  await page.getByRole('radio', { name: 'Archived' }).check({ force: true });
  await expect(listItem(page, /^Basic/)).toContainText('Archived 28 Oct 2026');
  await expect(listItem(page, /^Growth/)).toBeHidden();
});

test('a new module goes into the draft, last in the order', async ({ page }) => {
  await page.getByRole('button', { name: 'Add product' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'New product' })).toBeVisible();

  await page.getByRole('radio', { name: /^Module/ }).check({ force: true });
  await page.getByLabel('Code', { exact: true }).fill('manufacturing');
  await page.getByLabel('Name in English').fill('Manufacturing');
  await page
    .getByLabel('Who it is for, in English')
    .fill('Bills of materials and production orders');
  await monthPrice(page).fill('1200');
  await page.getByRole('button', { name: 'Add product' }).click();

  await toastShown(page, 'Manufacturing is in the draft');
  await expect(page.getByRole('heading', { level: 1, name: 'Manufacturing' })).toBeVisible();
  await expect(page).toHaveURL(/\/plans\/[0-9a-f-]{36}$/);

  await page.getByRole('link', { name: 'Plans' }).first().click();
  await expect(listItem(page, /^Manufacturing/)).toContainText('৳1,200 a month');
  await expect(iconButton(page, 'Move Manufacturing down')).toBeDisabled();
  await expect(page.getByText(draftLine(3))).toBeVisible();
});

test('a code another product has, archived ones too, is refused under its box', async ({
  page,
}) => {
  await page.getByRole('button', { name: 'Add product' }).click();
  await page.getByLabel('Code', { exact: true }).fill('basic');
  await page.getByLabel('Name in English').fill('Basic again');
  await page.getByLabel('Who it is for, in English').fill('For a small trader');
  await monthPrice(page).fill('400');
  await page.getByRole('button', { name: 'Add product' }).click();

  await expect(page.getByText('Another product has this code. Pick another.')).toBeVisible();
  await expect(page.getByRole('heading', { level: 1, name: 'New product' })).toBeVisible();
});

test('a new price is a new row, and the price the website sells stays in the history', async ({
  page,
}) => {
  await listItem(page, /^Growth/).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Growth' })).toBeVisible();
  // Released: links name it, so its code is fixed
  await expect(
    page.getByText('A release has had this product, so its code can’t change.'),
  ).toBeVisible();

  const history = (amount: string) => page.getByRole('listitem').filter({ hasText: amount });
  await expect(history('৳1,800 a month')).toContainText('In the draft');
  await expect(history('৳1,500 a month')).toContainText('On the website');

  await monthPrice(page).fill('2000');
  await expect(page.getByText('Changes not saved yet')).toBeVisible();
  await page.getByRole('button', { name: 'Save changes' }).click();

  await toastShown(page, 'Growth saved in the draft');
  await expect(page.getByText('Changes not saved yet')).toBeHidden();
  await expect(history('৳2,000 a month')).toContainText('In the draft');
  // The row the draft had is kept, no longer the draft's: a price row never changes
  await expect(history('৳1,800 a month')).not.toContainText('In the draft');
  await expect(history('৳1,500 a month')).toContainText('On the website');
  await expectNoSideScroll(page);
});

test('moving and archiving from the list change what Publish would do', async ({ page }) => {
  await iconButton(page, 'Move Starter up').click();
  await expect(iconButton(page, 'Move Starter up')).toBeDisabled();
  await expect(iconButton(page, 'Move Free up')).toBeEnabled();
  // Free and Starter swapped places on the pricing page: both differ now
  await expect(page.getByText(draftLine(4))).toBeVisible();

  // Archive asks first
  await iconButton(page, 'Actions for Payroll').click();
  await page.getByRole('menuitem', { name: 'Archive' }).click();
  const dialog = page.getByRole('dialog', { name: 'Archive Payroll?' });
  await dialog.getByRole('button', { name: 'Archive' }).click();
  await toastShown(page, 'Payroll is archived');
  await expect(listItem(page, /^Payroll/)).toBeHidden();
  // Payroll was never on the website, so archiving it takes one change away
  await expect(page.getByText(draftLine(3))).toBeVisible();

  await page.getByRole('radio', { name: 'Archived' }).check({ force: true });
  await iconButton(page, 'Actions for Payroll').click();
  await page.getByRole('menuitem', { name: 'Restore' }).click();
  await toastShown(page, 'Payroll is back in the draft, at the end of the order');
  await expect(listItem(page, /^Payroll/)).toBeHidden();
});

test.describe('a role that may only read the plans', () => {
  test.use({ signedInAs: 'support' });

  test('sees the same pages with nothing to change', async ({ page }) => {
    await expect(page.getByRole('button', { name: 'Add product' })).toBeHidden();
    await expect(iconButton(page, 'Move Starter up')).toBeHidden();
    await expect(page.getByRole('link', { name: 'See the changes' })).toBeVisible();

    await iconButton(page, 'Actions for Growth').click();
    await expect(page.getByRole('menuitem', { name: 'Archive' })).toBeHidden();
    await page.getByRole('menuitem', { name: 'Open' }).click();

    await expect(page.getByText('Your role can see the plans but not change them.')).toBeVisible();
    await expect(page.getByLabel('Name in English')).toBeDisabled();
    await expect(monthPrice(page)).toBeDisabled();

    // A typed address of the new product's page goes back to the list (23b.6's smoke run)
    await page.goto('/plans/new');
    await expect(page).toHaveURL(/\/plans$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Plans' })).toBeVisible();
  });
});
