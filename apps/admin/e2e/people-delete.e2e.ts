import type { Page } from '@playwright/test';

import { expect, listItem, openFromNav, test, toastShown } from './helpers.js';

// Step 31b: delete a person who never confirmed their email, with the workspace they made. The
// mock's people (people-data.ts): Farhana Rahman (confirmed), Abdul Karim (not confirmed, but
// Karim Electronics has payments and a design), and Rafiq Uddin (not confirmed, Bogura Mart has
// nothing in it: the one who can go).

const REASON = 'A fake sign-up: the company and the email do not exist.';

async function openPerson(page: Page, search: string, name: string): Promise<void> {
  await openFromNav(page, 'People');
  await page.getByRole('searchbox', { name: 'Search' }).fill(search);
  // The box writes the address 300ms after the last key
  await expect(page).toHaveURL(new RegExp(`search=${search}`));
  await listItem(page, new RegExp(name)).click();
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
}

test.describe('a super admin', () => {
  test('is told why a confirmed person can’t be deleted', async ({ page }) => {
    await page.goto('/');
    await openPerson(page, 'farhana', 'Farhana Rahman');
    await page.getByRole('button', { name: 'Delete account' }).click();
    const dialog = page.getByRole('dialog', { name: 'Delete Farhana Rahman’s account?' });
    await expect(
      dialog.getByText('Their email is confirmed, so they may have used Omnivo.', { exact: false }),
    ).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Delete for good' })).toBeHidden();
  });

  test('is told about a workspace with records', async ({ page }) => {
    await page.goto('/');
    await openPerson(page, 'karim', 'Abdul Karim');
    await page.getByRole('button', { name: 'Delete account' }).click();
    const dialog = page.getByRole('dialog', { name: 'Delete Abdul Karim’s account?' });
    await expect(dialog.getByText('Their workspace has records', { exact: false })).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Delete for good' })).toBeHidden();
  });

  test('deletes Rafiq and Bogura Mart once the email is typed again', async ({ page }) => {
    await page.goto('/');
    await openPerson(page, 'rafiq', 'Rafiq Uddin');
    await page.getByRole('button', { name: 'Delete account' }).click();
    const dialog = page.getByRole('dialog', { name: 'Delete Rafiq Uddin’s account?' });
    await expect(dialog.getByText('boguramart', { exact: true })).toBeVisible();
    await expect(dialog.getByText(/rows in 8 tables · 0 files/)).toBeVisible();

    const submit = dialog.getByRole('button', { name: 'Delete for good' });
    await expect(submit).toBeDisabled();
    await dialog.getByLabel('Type their email to confirm').fill('RAFIQ@BOGURAMART.COM');
    await expect(submit).toBeEnabled();

    await dialog.getByLabel('Why').fill('Fake');
    await submit.click();
    await expect(dialog.getByText('Say why in a few more words.', { exact: false })).toBeVisible();

    await dialog.getByLabel('Why').fill(REASON);
    await submit.click();
    await toastShown(page, 'Rafiq Uddin and Bogura Mart deleted');
    await expect(page).toHaveURL(/\/people$/);
    await expect(page.getByRole('heading', { level: 1, name: 'People' })).toBeVisible();
    await expect(listItem(page, /Rafiq Uddin/)).toHaveCount(0);
  });

  test('deletes from the workspace page too', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1, name: 'Workspaces' })).toBeVisible();
    // A workspace whose owner confirmed has no button
    await listItem(page, /Rahman Garments/).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Rahman Garments' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Delete workspace' })).toBeHidden();
    await page.goBack();

    await listItem(page, /Bogura Mart/).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Bogura Mart' })).toBeVisible();
    await page.getByRole('button', { name: 'Delete workspace' }).click();
    const dialog = page.getByRole('dialog', { name: 'Delete Rafiq Uddin’s account?' });
    await dialog.getByLabel('Type their email to confirm').fill('rafiq@boguramart.com');
    await dialog.getByLabel('Why').fill(REASON);
    await dialog.getByRole('button', { name: 'Delete for good' }).click();
    await toastShown(page, 'Rafiq Uddin and Bogura Mart deleted');
    await expect(page.getByRole('heading', { level: 1, name: 'Workspaces' })).toBeVisible();
    await expect(listItem(page, /Bogura Mart/)).toHaveCount(0);
  });
});

test.describe('support', () => {
  test.use({ signedInAs: 'support' });

  test('sees no delete button on a workspace', async ({ page }) => {
    await page.goto('/');
    await listItem(page, /Bogura Mart/).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Bogura Mart' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Delete workspace' })).toBeHidden();
  });
});
