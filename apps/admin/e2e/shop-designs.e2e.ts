import type { Page } from '@playwright/test';

import { expect, expectNoSideScroll, listItem, readOnlyItem, test, toastShown } from './helpers.js';

// Step 29e.7 (F1): the "Shop designs" card on a workspace's page. The mock's shops
// (console-data.ts): Nirvor Shop draws Classic and was given nothing; Karim Electronics was given
// Bento by Nusrat and draws it; Rahman Garments never set its shop up.

async function openWorkspace(page: Page, name: string): Promise<void> {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1, name: 'Workspaces' })).toBeVisible();
  await listItem(page, new RegExp(name)).click();
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
}

// The card's one row per granted design (only Bento today)
function designRow(page: Page, design: string) {
  return page.getByRole('listitem').filter({ has: page.getByText(design, { exact: true }) });
}

test.describe('a super admin', () => {
  test('gives Bento to a shop, then takes it back, and the history says both', async ({ page }) => {
    await openWorkspace(page, 'Nirvor Shop');
    await expect(page.getByText('Its shop draws Classic.')).toBeVisible();
    const bento = designRow(page, 'Bento');
    await expect(bento).toContainText('Not given');
    await expectNoSideScroll(page);

    // Give asks nothing first: it only adds a choice to the owner's Design card
    await page.getByRole('button', { name: 'Give Bento to Nirvor Shop' }).click();
    await toastShown(page, 'Bento given to Nirvor Shop. An owner picks it in Shop appearance.');
    await expect(bento).toContainText('Given by Nusrat Jahan');
    const given = readOnlyItem(page, 'Gave a shop design');
    await expect(given).toContainText('Nusrat Jahan');
    // The design by its name, never its id
    await expect(given).toContainText('Design: Bento');

    // Take back asks first, and Cancel changes nothing
    const takeBack = page.getByRole('button', { name: 'Take back Bento from Nirvor Shop' });
    await takeBack.click();
    const dialog = page.getByRole('dialog', { name: 'Take Bento back from Nirvor Shop?' });
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(dialog).toBeHidden();
    await expect(bento).toContainText('Given by Nusrat Jahan');

    await takeBack.click();
    await dialog.getByRole('button', { name: 'Take back' }).click();
    await toastShown(page, 'Bento taken back from Nirvor Shop');
    await expect(bento).toContainText('Not given');
    await expect(readOnlyItem(page, 'Took a shop design back')).toContainText('Nusrat Jahan');
  });

  test('can’t take back the design a shop draws', async ({ page }) => {
    await openWorkspace(page, 'Karim Electronics');
    await expect(page.getByText('Its shop draws Bento.')).toBeVisible();
    const bento = designRow(page, 'Bento');
    await expect(bento).toContainText('Given by Nusrat Jahan');
    await expect(bento.getByText('In use', { exact: true })).toBeVisible();
    await expect(bento).toContainText('The owner switches to another design first.');
    await expect(page.getByRole('button', { name: /^Take back Bento/ })).toBeHidden();
    // The seed's grant is in its history too
    await expect(readOnlyItem(page, 'Gave a shop design')).toContainText('Design: Bento');
  });
});

test.describe('support', () => {
  test.use({ signedInAs: 'support' });

  test('sees the shop designs but gives none', async ({ page }) => {
    await openWorkspace(page, 'Karim Electronics');
    await expect(designRow(page, 'Bento').getByText('In use', { exact: true })).toBeVisible();
    // Only the one who can act reads why there is no button
    await expect(page.getByText('The owner switches to another design first.')).toBeHidden();

    await page.goto('/');
    await listItem(page, /Rahman Garments/).click();
    await expect(page.getByText('Its shop is not set up yet.', { exact: false })).toBeVisible();
    await expect(designRow(page, 'Bento')).toContainText('Not given');
    await expect(page.getByRole('button', { name: /^Give Bento/ })).toBeHidden();
  });
});
