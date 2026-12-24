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

// Step 42: each workspace has one shop template, and only a super admin picks it, on the Templates
// page or on the workspace's own. The mock's shops (console-data.ts): Nirvor Shop is on Classic;
// Karim Electronics was given Bento by Nusrat; Rahman Garments never set its shop up.

async function openWorkspace(page: Page, name: string): Promise<void> {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1, name: 'Workspaces' })).toBeVisible();
  await listItem(page, new RegExp(name)).click();
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
}

function templateCard(page: Page) {
  return page
    .locator('section')
    .filter({ has: page.getByRole('heading', { name: 'Shop template', exact: true }) });
}

test.describe('a super admin', () => {
  test('changes a template from the Templates page, with a reason', async ({ page }) => {
    await page.goto('/');
    await openFromNav(page, 'Templates');
    await expect(page.getByRole('heading', { level: 2, name: 'Classic' })).toBeVisible();
    await expect(page.getByRole('heading', { level: 2, name: 'Bento' })).toBeVisible();
    await expect(page.getByText('1 workspace', { exact: true })).toBeVisible();
    await expectNoSideScroll(page);

    // Only the shops on Bento
    await page.getByRole('combobox', { name: 'Template' }).selectOption('bento');
    await expect(page.getByRole('link', { name: 'Karim Electronics' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Nirvor Shop' })).toHaveCount(0);
    await page.getByRole('combobox', { name: 'Template' }).selectOption('all');

    await page.getByRole('button', { name: 'Change template of Nirvor Shop' }).click();
    const dialog = page.getByRole('dialog', { name: 'Change the template of Nirvor Shop' });
    const save = dialog.getByRole('button', { name: 'Change template' });
    // Its own template is no change
    await expect(dialog.getByRole('radio', { name: /Classic/ })).toBeChecked();
    await expect(save).toBeDisabled();

    await dialog.getByText('Bento', { exact: true }).click();
    await expect(dialog.getByText(/orders, logo and colors stay as they are/)).toBeVisible();
    // No reason, no change
    await save.click();
    await expect(dialog.getByRole('textbox', { name: 'Why' })).toHaveAttribute(
      'aria-invalid',
      'true',
    );
    await dialog.getByRole('textbox', { name: 'Why' }).fill('The owner asked for it by phone');
    await save.click();
    await toastShown(page, 'Nirvor Shop is on Bento now');
    await expect(dialog).toBeHidden();
    await expect(page.getByText('2 workspaces', { exact: true })).toBeVisible();
  });

  test('changes it from the workspace’s page, and the history says why', async ({ page }) => {
    await openWorkspace(page, 'Karim Electronics');
    const card = templateCard(page);
    await expect(card).toContainText('Bento');
    await expect(card).toContainText('Given by Nusrat Jahan');

    await card.getByRole('button', { name: 'Change template' }).click();
    const dialog = page.getByRole('dialog', { name: 'Change the template of Karim Electronics' });
    await dialog.getByText('Classic', { exact: true }).click();
    await dialog.getByRole('textbox', { name: 'Why' }).fill('They liked the old look more');
    await dialog.getByRole('button', { name: 'Change template' }).click();
    await toastShown(page, 'Karim Electronics is on Classic now');
    await expect(card).toContainText('Classic');
    await expect(card).not.toContainText('Bento');

    const change = readOnlyItem(page, 'Changed the shop template');
    await expect(change).toContainText('Nusrat Jahan');
    await expect(change).toContainText('They liked the old look more');
    await expectNoSideScroll(page);
  });
});

test.describe('support', () => {
  test.use({ signedInAs: 'support' });

  test('sees the template but can’t change it', async ({ page }) => {
    await openWorkspace(page, 'Karim Electronics');
    await expect(templateCard(page)).toContainText('Bento');
    await expect(page.getByRole('button', { name: 'Change template' })).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Templates' })).toHaveCount(0);

    await openWorkspace(page, 'Rahman Garments');
    await expect(templateCard(page)).toContainText('It starts with this template.');
  });
});
