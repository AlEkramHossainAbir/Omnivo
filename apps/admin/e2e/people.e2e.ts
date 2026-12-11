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

// Step 31a: the People pages. The mock's people (people-data.ts): Farhana Rahman, the only owner
// of Rahman Garments; Abdul Karim, who never opened his link (sent 20 hours ago); Sumi Akter, who
// joined by an invitation; Jahid Hasan, turned off by Nusrat; Tahmina Khatun, in no workspace;
// and Nusrat herself, on the team.

const REASON = 'The owner wrote to support from this address.';

async function openPerson(page: Page, search: string, name: string): Promise<void> {
  await openFromNav(page, 'People');
  await page.getByRole('searchbox', { name: 'Search' }).fill(search);
  // The box writes the address 300ms after the last key: a click before that would be undone by
  // the late write, which takes the page back to the list
  await expect(page).toHaveURL(new RegExp(`search=${search}`));
  await listItem(page, new RegExp(name)).click();
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
}

test.describe('a super admin', () => {
  test('finds a person who never opened the link, sends it again and confirms by hand', async ({
    page,
  }) => {
    await page.goto('/');
    await openPerson(page, 'karim', 'Abdul Karim');
    await expect(page.getByText('Not confirmed', { exact: true }).first()).toBeVisible();
    await expectNoSideScroll(page);

    // Send the link again: no question, a toast; a second at once hits the limit
    const send = page.getByRole('button', { name: 'Send the link again' });
    await send.click();
    await toastShown(page, 'Link sent to karim@karimelectronics.com.bd.');
    await expect(page.getByText('Not confirmed. The link is on its way.')).toBeVisible();
    await send.click();
    await toastShown(page, 'A link was sent a moment ago. Wait a minute, then send it again.');

    // Mark as confirmed needs a reason of ten characters
    await page.getByRole('button', { name: 'Mark as confirmed' }).click();
    const dialog = page.getByRole('dialog', { name: 'Confirm Abdul Karim’s email?' });
    await dialog.getByLabel('Why').fill('Short');
    await dialog.getByRole('button', { name: 'Mark as confirmed' }).click();
    await expect(dialog.getByText('Say why in a few more words.', { exact: false })).toBeVisible();

    await dialog.getByLabel('Why').fill(REASON);
    await dialog.getByRole('button', { name: 'Mark as confirmed' }).click();
    await toastShown(page, 'Abdul Karim’s email is confirmed');
    await expect(page.getByText('Confirmed', { exact: true }).first()).toBeVisible();
    // The email card's buttons go once the email is confirmed
    await expect(page.getByRole('button', { name: 'Send the link again' })).toBeHidden();
    await expect(page.getByRole('button', { name: 'Mark as confirmed' })).toBeHidden();
    const entry = readOnlyItem(page, 'Marked an email as confirmed');
    await expect(entry).toContainText('Nusrat Jahan');
    await expect(entry).toContainText(REASON);
  });

  test('turns an only owner off with a warning, then on again', async ({ page }) => {
    await page.goto('/');
    await openPerson(page, 'farhana', 'Farhana Rahman');

    await page.getByRole('button', { name: 'Turn off account' }).click();
    const off = page.getByRole('dialog', { name: 'Turn off Farhana Rahman’s account?' });
    await expect(
      off.getByText('Rahman Garments will have no owner who can sign in.'),
    ).toBeVisible();
    await off.getByLabel('Why').fill('The owner asked us to lock the account while abroad.');
    await off.getByRole('button', { name: 'Turn off account' }).click();
    await toastShown(page, 'Farhana Rahman’s account is turned off');
    await expect(page.getByText('Turned off', { exact: true }).first()).toBeVisible();
    await expect(page.getByText(/by Nusrat Jahan\. They can’t sign in\./)).toBeVisible();

    await page.getByRole('button', { name: 'Turn on account' }).click();
    const on = page.getByRole('dialog', { name: 'Turn on Farhana Rahman’s account?' });
    // The only-owner warning is for a turn-off only
    await expect(on.getByText('will have no owner')).toBeHidden();
    await on.getByLabel('Why').fill('The owner is back and called from the office number.');
    await on.getByRole('button', { name: 'Turn on account' }).click();
    await toastShown(page, 'Farhana Rahman’s account is turned on');
    await expect(page.getByText('Active', { exact: true }).first()).toBeVisible();
    await expect(readOnlyItem(page, 'Turned an account off')).toContainText('Nusrat Jahan');
    await expect(readOnlyItem(page, 'Turned an account on')).toContainText('Nusrat Jahan');
  });

  test('can’t change a team member’s account', async ({ page }) => {
    await page.goto('/');
    await openPerson(page, 'nusrat', 'Nusrat Jahan');
    await expect(
      page.getByText('This person is on the Omnivo team. Change their account on the Team page.'),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'Turn off account' })).toBeHidden();
    await expect(page.getByRole('button', { name: 'Mark as confirmed' })).toBeHidden();
  });

  test('filters the turned-off accounts', async ({ page }) => {
    await page.goto('/');
    await openFromNav(page, 'People');
    await page.getByLabel('Show').selectOption('disabled');
    await expect(listItem(page, /Jahid Hasan/)).toBeVisible();
    await expect(listItem(page, /Farhana Rahman/)).toBeHidden();
    await expectNoSideScroll(page);
  });

  test('opens an owner from the workspace page', async ({ page }) => {
    await page.goto('/');
    await listItem(page, /Rahman Garments/).click();
    await page.getByRole('link', { name: 'Farhana Rahman' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Farhana Rahman' })).toBeVisible();
  });
});

test.describe('support', () => {
  test.use({ signedInAs: 'support' });

  test('has no People page', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1, name: 'Workspaces' })).toBeVisible();
    await expect(
      page.getByRole('navigation', { name: 'Admin console' }).getByRole('link', { name: 'People' }),
    ).toBeHidden();
    await page.goto('/people');
    await expect(page.getByRole('heading', { level: 1, name: 'Workspaces' })).toBeVisible();
    // An owner's name is plain text for Support
    await listItem(page, /Rahman Garments/).click();
    await expect(page.getByText('Farhana Rahman', { exact: true })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Farhana Rahman' })).toBeHidden();
  });
});
