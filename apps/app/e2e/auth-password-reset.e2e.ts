import { expect, expectNoSideScroll, test, waitForCopy } from './helpers.js';

// Step 30: "Forgot password?". The mock sends no email: any token opens the reset form
// (/reset-password#mock-link), "not-a-real-token" is a link that no longer works, and
// "offline-check" answers like a dead network (mocks/handlers.ts).

test('"Forgot password?" carries the typed email and never says whether it has an account', async ({
  page,
}) => {
  // The mock starts signed in, and /forgot-password sends a signed-in person to the app: sign out
  // through the menu first (client-side, so the mock keeps its state)
  await page.goto('/');
  await waitForCopy(page);
  await page
    .getByRole('button', { name: /Farhana Rahman/ })
    .or(page.getByRole('button', { name: 'Account' }))
    .filter({ visible: true })
    .click();
  await page.getByRole('menuitem', { name: 'Sign out' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Sign in' })).toBeVisible();

  await page.getByLabel('Email').fill('farhana@rahmangarments.com');
  await page.getByRole('link', { name: 'Forgot password?' }).click();

  // The address came along in the history's state, never in the address bar
  await expect(page).toHaveURL(/\/forgot-password$/);
  await expect(
    page.getByRole('heading', { level: 1, name: 'Forgot your password?' }),
  ).toBeVisible();
  await expect(page.getByLabel('Email')).toHaveValue('farhana@rahmangarments.com');
  await expectNoSideScroll(page);

  // The schema's own check first
  await page.getByLabel('Email').fill('farhana');
  await page.getByRole('button', { name: 'Email me a link' }).click();
  await expect(page.getByText('Enter an email like name@company.com.')).toBeVisible();

  await page.getByLabel('Email').fill('Farhana@RahmanGarments.com ');
  await page.getByRole('button', { name: 'Email me a link' }).click();
  await expect(page.getByRole('heading', { name: 'Check your email' })).toBeVisible();
  // The address after the schema's trim and lower case, and an "if": the page can't know
  await expect(
    page.getByText(
      'If farhana@rahmangarments.com has an Omnivo account, we sent it a link to set a new password.',
    ),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: /Send the link again in \d+ s/ })).toBeDisabled();
  await expectNoSideScroll(page);

  await page.getByRole('link', { name: 'Back to sign in' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Sign in' })).toBeVisible();
});

test('the email’s link sets a new password, then the sign-in page says to use it', async ({
  page,
}) => {
  // Signed in when the link opens (the mock starts so): the reset signs this browser out too
  await page.goto('/reset-password#mock-link');
  await expect(page.getByRole('heading', { level: 1, name: 'Set a new password' })).toBeVisible();
  // The token left the address at once
  await expect(page).toHaveURL(/\/reset-password$/);
  await expectNoSideScroll(page);

  // The page's own checks: the sign-up's length rule, and the two boxes must agree
  await page.getByLabel('New password').fill('short');
  await page.getByLabel('Type it again').fill('short');
  await page.getByRole('button', { name: 'Set new password' }).click();
  await expect(page.getByText('Use at least 8 characters.')).toBeVisible();

  await page.getByLabel('New password').fill('Ashulia-knit-2027');
  await page.getByLabel('Type it again').fill('Ashulia-knit-2028');
  await page.getByRole('button', { name: 'Set new password' }).click();
  await expect(page.getByText('The two passwords are different.')).toBeVisible();

  // One show button shows both boxes, so the two can be compared
  await page.getByRole('button', { name: 'Show password' }).click();
  await expect(page.getByLabel('Type it again')).toHaveAttribute('type', 'text');

  await page.getByLabel('Type it again').fill('Ashulia-knit-2027');
  await page.getByRole('button', { name: 'Set new password' }).click();

  // Decision H3: no sign-in, the sign-in page with the notice
  await expect(page).toHaveURL(/\/login$/);
  await expect(
    page.getByText('Your password was changed, and every device was signed out.'),
  ).toBeVisible();

  // Back does not return to the form: the link worked once and the entry was replaced
  await page.getByLabel('Email').fill('farhana@rahmangarments.com');
  await page.getByLabel('Password', { exact: true }).fill('Ashulia-knit-2027');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/$/);
  // A new sign-in clears the notice (session-store.ts)
  await expect(page.getByText('Your password was changed')).toHaveCount(0);
});

test('a link that no longer works offers a new one, and a failed check offers Retry', async ({
  page,
}) => {
  await page.goto('/reset-password#not-a-real-token');
  await expect(page.getByRole('heading', { name: 'This link no longer works' })).toBeVisible();
  await expect(page.getByRole('textbox')).toHaveCount(0);
  await page.getByRole('link', { name: 'Ask for a new link' }).click();
  // Signed in (the mock starts so), so the forgot page sends the person to the app
  await expect(page).toHaveURL(/\/$/);

  // No token at all is the same page, without asking the server
  await page.goto('/reset-password');
  await expect(page.getByRole('heading', { name: 'This link no longer works' })).toBeVisible();

  // No answer: the link may still be good, so Retry, never "no longer works". about:blank first: a
  // change of the # alone is no new page load, and an email's link always is one
  await page.goto('about:blank');
  await page.goto('/reset-password#offline-check');
  await expect(
    page.getByRole('heading', { name: 'The link could not be checked yet' }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Retry' })).toBeVisible();
});

// Step 31a: an account a super admin turned off in the console. The page has no code of its own
// for it: the refusal's words come from errors.account_disabled, like every other sign-in error
test.describe('A turned-off account', () => {
  test('the sign-in says the account is turned off and stays on the page', async ({ page }) => {
    await page.goto('/');
    await waitForCopy(page);
    await page
      .getByRole('button', { name: /Farhana Rahman/ })
      .or(page.getByRole('button', { name: 'Account' }))
      .filter({ visible: true })
      .click();
    await page.getByRole('menuitem', { name: 'Sign out' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Sign in' })).toBeVisible();

    await page.getByLabel('Email').fill('farhana@rahmangarments.com');
    await page.getByLabel('Password', { exact: true }).fill('turned-off-password');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByText(/This account is turned off, so it can.t sign in\./)).toBeVisible();
    await expect(page).toHaveURL(/\/login/);
  });
});
