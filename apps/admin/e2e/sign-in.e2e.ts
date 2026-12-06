import { type Page } from '@playwright/test';

import {
  MOCK_NEW_RECOVERY_CODES,
  MOCK_PASSWORD,
  MOCK_RECOVERY_CODE,
  MOCK_TWO_STEP_CODE,
  SETUP_EMAIL,
  STAFF_BY_ROLE,
} from '../src/mocks/fixtures.js';
import { expect, expectNoSideScroll, openFromNav, test } from './helpers.js';

// Step 23b.8: the two-step sign-in (decisions 1–3) on the mock API. The mock takes one code for
// every app (123456, fixtures.ts); the real TOTP, the 5-minute end and the origin check are the
// API's integration tests (staff-auth.int.spec.ts).

// No refresh cookie: every test here starts at the sign-in page
test.use({ signedInAs: null });

const NUSRAT = STAFF_BY_ROLE.super_admin;

async function typePassword(page: Page, email: string, password = MOCK_PASSWORD): Promise<void> {
  await page.getByLabel('Email').fill(email);
  // exact: the eye button's name, "Show password", has the word in it too
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Continue' }).click();
}

async function typeCode(page: Page, code: string): Promise<void> {
  await page.getByLabel('Code', { exact: true }).fill(code);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
}

// The desktop has the account menu at the sidebar's foot, the phone in the top bar: the visible one
async function signOut(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Account menu' }).filter({ visible: true }).click();
  await page.getByRole('menuitem', { name: 'Sign out' }).click();
  await expect(page.getByRole('heading', { name: 'Sign in to the Admin console' })).toBeVisible();
}

test.beforeEach(async ({ page }) => {
  // A signed-out address of the console goes to the sign-in page
  await page.goto('/plans');
  await expect(page).toHaveURL(/\/sign-in$/);
  await expect(page.getByRole('heading', { name: 'Sign in to the Admin console' })).toBeVisible();
});

test('the password, then the app’s code, opens the console, and a reload keeps it open', async ({
  page,
}) => {
  await typePassword(page, NUSRAT);
  await expect(page.getByRole('heading', { name: 'Two-step check' })).toBeVisible();
  await typeCode(page, MOCK_TWO_STEP_CODE);

  // `/` opens the first page the role may open: Workspaces for a super admin, support and Finance
  // since 24d (D29)
  await expect(page.getByRole('heading', { level: 1, name: 'Workspaces' })).toBeVisible();
  await expect(page).toHaveURL(/\/workspaces$/);
  await expectNoSideScroll(page);

  // The refresh cookie brings a new token after a reload: no password again
  await page.reload();
  await expect(page.getByRole('heading', { level: 1, name: 'Workspaces' })).toBeVisible();

  await signOut(page);
  // The cookie is gone with the sign-in: a reload stays out
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Sign in to the Admin console' })).toBeVisible();
});

test('a wrong password and an email not on the team get the same answer', async ({ page }) => {
  const refused = page.getByRole('alert').filter({ hasText: 'Email or password is incorrect' });

  await typePassword(page, NUSRAT, 'not-the-password');
  await expect(refused).toBeVisible();

  // Someone with an Omnivo account who is not on the team learns nothing more (decision 2)
  await typePassword(page, 'farhana@rahmangarments.com');
  await expect(refused).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Two-step check' })).toBeHidden();
});

test('a wrong code says how many tries are left, and the right one still signs in', async ({
  page,
}) => {
  await typePassword(page, NUSRAT);
  await typeCode(page, '654321');
  await expect(
    page.getByText('This code is not right. Type the newest code the app shows. Tries left: 4.'),
  ).toBeVisible();
  // The box is emptied for the next code
  await expect(page.getByLabel('Code', { exact: true })).toHaveValue('');

  await typeCode(page, MOCK_TWO_STEP_CODE);
  await expect(page.getByRole('heading', { level: 1, name: 'Workspaces' })).toBeVisible();
});

test('the fifth wrong code ends the sign-in, and the limit then stops the password too', async ({
  page,
}) => {
  await typePassword(page, NUSRAT);
  for (const tries of [4, 3, 2, 1]) {
    await typeCode(page, '000000');
    await expect(page.getByText(`Tries left: ${String(tries)}.`)).toBeVisible();
  }
  await typeCode(page, '000000');

  // Back to the password, with the reason, and the email still in its box
  await expect(page.getByRole('heading', { name: 'Sign in to the Admin console' })).toBeVisible();
  await expect(page.getByRole('alert')).toHaveText(
    'This sign-in has ended. Sign in again with your password.',
  );
  await expect(page.getByLabel('Email')).toHaveValue(NUSRAT);

  // Five misses for one email in 15 minutes: even the right password waits (decision 51)
  await page.getByLabel('Password', { exact: true }).fill(MOCK_PASSWORD);
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByRole('alert')).toHaveText(
    'Too many tries. Wait 15 minutes, then sign in again.',
  );
});

test('a recovery code signs in once, typed as it is printed or in small letters', async ({
  page,
}) => {
  await typePassword(page, NUSRAT);
  await page.getByRole('button', { name: 'Use a recovery code instead' }).click();
  await expect(page.getByRole('heading', { name: 'Use a recovery code' })).toBeVisible();
  await page.getByLabel('Recovery code').fill(MOCK_RECOVERY_CODE.toLowerCase());
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Workspaces' })).toBeVisible();

  // One of her ten is used
  await openFromNav(page, 'Your account');
  await expect(page.getByText('9 of 10 recovery codes left')).toBeVisible();

  // The same code again is refused: each works once
  await signOut(page);
  await typePassword(page, NUSRAT);
  await page.getByRole('button', { name: 'Use a recovery code instead' }).click();
  await page.getByLabel('Recovery code').fill(MOCK_RECOVERY_CODE);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(
    page.getByText('This recovery code does not work. Each code works once. Tries left: 4.'),
  ).toBeVisible();

  // The app's code is one click away again
  await page.getByRole('button', { name: 'Use the authenticator app instead' }).click();
  await typeCode(page, MOCK_TWO_STEP_CODE);
  await expect(page.getByRole('heading', { level: 1, name: 'Workspaces' })).toBeVisible();
});

test('the first sign-in sets up the app and shows the recovery codes once', async ({ page }) => {
  // Sabbir was added by the staff command and has never signed in
  await typePassword(page, SETUP_EMAIL);
  await expect(page.getByRole('heading', { name: 'Set up two-step' })).toBeVisible();
  await expect(page.getByRole('img', { name: 'QR code for the authenticator app' })).toBeVisible();
  // The key for an app that can't scan, in groups of four
  await expect(page.getByLabel('Setup key')).toHaveText('JBSW Y3DP EHPK 3PXP');
  await expectNoSideScroll(page);

  await page.getByLabel('Code', { exact: true }).fill('111111');
  await page.getByRole('button', { name: 'Turn on two-step' }).click();
  await expect(page.getByText('Tries left: 4.')).toBeVisible();

  await page.getByLabel('Code', { exact: true }).fill(MOCK_TWO_STEP_CODE);
  await page.getByRole('button', { name: 'Turn on two-step' }).click();

  await expect(page.getByRole('heading', { name: 'Save your recovery codes' })).toBeVisible();
  const codes = page.getByRole('list', { name: 'Recovery codes' }).getByRole('listitem');
  await expect(codes).toHaveText(MOCK_NEW_RECOVERY_CODES);
  await expectNoSideScroll(page);

  // The console opens only once the person says they kept them (decision 58)
  const open = page.getByRole('button', { name: 'Open the console' });
  await expect(open).toBeDisabled();
  await page.getByLabel('I saved these codes somewhere safe').check();
  await open.click();

  // Support: the plans, read only
  await expect(page.getByRole('heading', { level: 1, name: 'Workspaces' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Add product' })).toBeHidden();
  await openFromNav(page, 'Your account');
  await expect(page.getByText('10 of 10 recovery codes left')).toBeVisible();
});
