import type { Page } from '@playwright/test';

import { mockPaymentId } from '../src/mocks/fixtures.js';
import {
  actAs,
  expect,
  expectNoSideScroll,
  listItem,
  openFromNav,
  openModule,
  pinAnswered,
  readOnlyItem,
  test,
  toastShown,
  waitForCopy,
  withPlan,
} from './helpers.js';

// Step 24c: the workspace's plan on the screen. The mock's plan comes from withPlan()
// (src/mocks/subscription-data.ts): its catalog has Free (৳0), Starter (৳1,500 a month or ৳15,000
// a year, the POS only), Growth (৳3,500 or ৳35,000, everything, highlighted), Enterprise ("Talk to
// us") and two add-ons; its coupons are LAUNCH50 (half the first payment), FIRSTMONTH (a free
// first month), EID2026 (ended in April) and GROWTH1000 (Growth only). The real gateway is not
// here: SSLCommerz's page posts the browser to the API, which MSW never sees, so a test stops at
// the test payment page's form. The round trip through it is the real API's (24c.6).

const PLAN_REGION = { name: 'Plan' } as const;

// A day as the app writes it ("15 Dec 2026"), for sentences that name one
const DAY = String.raw`\d{1,2} [A-Z][a-z]{2} \d{4}`;

async function openPlans(page: Page): Promise<void> {
  await openFromNav(page, 'Plan and billing');
  await page
    .getByRole('link', { name: /^(Choose a plan|Change plan|Pay for the next period)$/ })
    .click();
  await expect(page.getByRole('heading', { level: 1, name: 'Choose a plan' })).toBeVisible();
}

// The price card on the right (under the plans on a phone): a card is a section with no name of
// its own, so it is found by its title
function quote(page: Page) {
  return page
    .locator('section')
    .filter({ has: page.getByRole('heading', { name: 'What you pay' }) });
}

async function applyCoupon(page: Page, code: string): Promise<void> {
  await page.getByLabel('Coupon').fill(code);
  await page.getByRole('button', { name: 'Apply' }).click();
}

test('the trial’s banner counts its last days and leads to the plans', async ({ page }) => {
  // 4.5 days: the banner counts whole days, rounded up
  await withPlan(page, { periodKind: 'trial', endsInDays: 4.5 });
  await page.goto('/');
  const banner = page.getByRole('region', PLAN_REGION);
  await expect(banner).toContainText(new RegExp(`Your free trial ends in 5 days, on ${DAY}\\.`));
  await pinAnswered(page);
  await banner.getByRole('link', { name: 'Choose a plan' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Choose a plan' })).toBeVisible();
  // The banner stays on every page until the plan is paid
  await expect(banner).toBeVisible();
  await expectNoSideScroll(page);
});

test('no banner while the trial has more than 7 days, or when the next period is paid', async ({
  page,
}) => {
  await withPlan(page, { periodKind: 'paid', planCode: 'starter', endsInDays: 2, next: true });
  await page.goto('/');
  await openFromNav(page, 'Plan and billing');
  // The paid period waiting is on the plan card, so nobody is asked to pay twice
  await expect(
    page.getByText(new RegExp(`Then Starter, By the month, from ${DAY}\\. Already paid\\.`)),
  ).toBeVisible();
  await expect(page.getByRole('region', PLAN_REGION)).toHaveCount(0);
});

test('someone who cannot pay is told to ask an owner, with no link', async ({ page }) => {
  await withPlan(page, { periodKind: 'trial', endsInDays: 2 });
  await actAs(page, { name: 'Sales officer', permissions: ['sales.customer.manage'] });
  await page.goto('/');
  const banner = page.getByRole('region', PLAN_REGION);
  await expect(banner).toContainText('Your free trial ends in 2 days');
  await expect(banner).toContainText('Ask a workspace owner to choose a plan.');
  await expect(banner.getByRole('link')).toHaveCount(0);
});

test('a plan that ended asks to pay, and the days start at once', async ({ page }) => {
  await withPlan(page, { periodKind: 'paid', planCode: 'starter', endsInDays: -2 });
  await page.goto('/');
  const banner = page.getByRole('region', PLAN_REGION);
  await expect(banner).toContainText(
    new RegExp(`Your plan ended on ${DAY}\\. Pay by ${DAY} to keep working`),
  );
  await pinAnswered(page);
  await banner.getByRole('link', { name: 'Pay now' }).click();
  // The plan it had is chosen first, and nothing is left to wait for
  await expect(page.getByRole('radio', { name: 'Choose Starter' })).toBeChecked();
  await expect(quote(page)).toContainText('Starts now.');
  await expect(quote(page).getByRole('button', { name: 'Pay ৳1,500' })).toBeEnabled();
});

test('a read-only workspace refuses new work with the API’s words', async ({ page }) => {
  // No branch limit, so the button is not held back by Starter's one branch: the API refuses
  await withPlan(page, {
    periodKind: 'paid',
    planCode: 'starter',
    endsInDays: -10,
    limits: { 'limit.branches': null },
  });
  await page.goto('/');
  await expect(page.getByRole('region', PLAN_REGION)).toContainText(
    new RegExp(`This workspace is read only since ${DAY}\\.`),
  );
  await openFromNav(page, 'Branches');
  await page.getByRole('button', { name: 'Add branch' }).click();
  const dialog = page.getByRole('dialog', { name: 'Add branch' });
  await dialog.getByLabel('Code').fill('MYM');
  await dialog.getByLabel('Name').fill('Mymensingh sales office');
  await dialog.getByRole('button', { name: 'Add branch' }).click();
  await expect(
    dialog.getByText('This workspace is read only because its plan has ended.'),
  ).toBeVisible();
});

test('a plan without purchase locks its links and pages, and keeps what was started', async ({
  page,
}) => {
  await withPlan(page, { periodKind: 'paid', planCode: 'starter', endsInDays: 200 });
  await page.goto('/');
  await pinAnswered(page);
  await openModule(page, 'Buy');
  await expect(
    page
      .getByRole('navigation')
      .getByRole('link', { name: /^Purchase orders\s*, not in your plan$/ }),
  ).toBeVisible();

  await openFromNav(page, 'Purchase orders');
  await expect(
    page.getByText(
      'Purchase: requisitions, orders and bills is not in your plan. What was started here can still be opened and finished.',
    ),
  ).toBeVisible();
  await expect(page.getByRole('link', { name: 'See plans' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'New purchase order' })).toHaveCount(0);

  // A page that only sets the feature up has nothing to do without it
  await openFromNav(page, 'Approval levels');
  await expect(page.getByText('Approvals is not in your plan')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Save' })).toHaveCount(0);
});

test('without the POS in the plan, the counter opens no register', async ({ page }) => {
  await withPlan(page, { periodKind: 'paid', planCode: 'starter', endsInDays: 200, features: [] });
  await page.goto('/');
  await waitForCopy(page);
  await pinAnswered(page);
  await openModule(page, 'Sell');
  await page
    .getByRole('navigation')
    .getByRole('link', { name: /^POS\b/ })
    .first()
    .click();
  await expect(page.getByText('The point of sale is not in your plan')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Use this register' })).toHaveCount(0);
});

test('at the plan’s limit, the button waits and the line says why', async ({ page }) => {
  // The garments workspace has three active branches
  await withPlan(page, {
    periodKind: 'paid',
    planCode: 'starter',
    endsInDays: 200,
    limits: { 'limit.branches': 3 },
  });
  await page.goto('/');
  await openFromNav(page, 'Branches');
  await expect(page.getByText('3 of 3 branches')).toBeVisible();
  await expect(page.getByText('Full. Archive a branch to add another.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Add branch' })).toBeDisabled();

  // Archiving one frees a place at once
  await listItem(page, /Chattogram depot/).click();
  await page
    .getByRole('dialog', { name: 'Edit CTG' })
    .getByRole('button', { name: 'Archive' })
    .click();
  await toastShown(page, 'Chattogram depot archived');
  await expect(page.getByText('2 of 3 branches')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Add branch' })).toBeEnabled();
});

test('the plans page prices each choice and opens the test payment page', async ({ page }) => {
  await page.goto('/');
  await openFromNav(page, 'Plan and billing');
  await expect(page.getByText('Free trial', { exact: true })).toBeVisible();
  await expect(page.getByText('No payments yet')).toBeVisible();
  await expectNoSideScroll(page);

  await page.getByRole('link', { name: 'Choose a plan' }).click();
  // Nothing named at sign-up and no plan yet: the highlighted one is chosen first. In the trial
  // the paid days start when the trial ends (24b B1)
  await expect(page.getByRole('radio', { name: 'Choose Growth' })).toBeChecked();
  await expect(quote(page)).toContainText(new RegExp(`Starts when the trial ends, on ${DAY}\\.`));
  await expect(quote(page).getByRole('button', { name: 'Pay ৳3,500' })).toBeVisible();
  // "Talk to us" and the Free plan can't be chosen here
  await expect(page.getByRole('radio', { name: 'Choose Enterprise' })).toHaveCount(0);
  await expect(page.getByRole('radio', { name: 'Choose Free' })).toHaveCount(0);

  await page.getByText('By the year', { exact: true }).click();
  await expect(quote(page).getByRole('button', { name: 'Pay ৳35,000' })).toBeVisible();
  await page.getByText('Starter', { exact: true }).click();
  await expect(quote(page).getByRole('button', { name: 'Pay ৳15,000' })).toBeVisible();

  // A coupon that has ended: the price stays without it, and Pay waits until it is removed
  await applyCoupon(page, 'eid2026');
  await expect(quote(page).getByText('This coupon can’t be used today.')).toBeVisible();
  await expect(quote(page).getByRole('button', { name: /^Pay / })).toBeDisabled();
  await page.getByRole('button', { name: 'Remove the coupon' }).click();

  await applyCoupon(page, 'LAUNCH50');
  // The coupon is a line of the quote, with what it takes off
  await expect(quote(page).getByText('Coupon LAUNCH50')).toBeVisible();
  await expect(quote(page).getByText('−৳7,500')).toBeVisible();
  await expectNoSideScroll(page);
  await quote(page).getByRole('button', { name: 'Pay ৳7,500' }).click();

  // The API's fake gateway answers the app's own test page; the mock does the same
  await expect(page).toHaveURL(/\/billing\/test-payment\?tranId=[A-Z0-9]{20}&amount=7500/);
  // Pay loads the page anew (window.location.assign, as for SSLCommerz), so the app boots again:
  // the same wait as a test's first load (pinAnswered), not the default 5 seconds
  await expect(page.getByRole('heading', { name: 'Test payment' })).toBeVisible({
    timeout: 25_000,
  });
  const tranId = new URL(page.url()).searchParams.get('tranId') ?? '';
  // One real form to the API's return path, as SSLCommerz's page posts; each button is its answer
  const form = page.locator('form');
  await expect(form).toHaveAttribute(
    'action',
    'http://localhost:3000/public/v1/billing/sslcommerz/return',
  );
  await expect(form.locator('input[name="tran_id"]')).toHaveValue(tranId);
  await expect(page.getByRole('button', { name: 'Pay ৳7,500' })).toHaveAttribute(
    'value',
    // The address says 7500.0000; the router reads it as a number, so the page sends 7500, which
    // the API compares as money (compareMoney), not as text
    `FAKE_${tranId}_7500`,
  );
  await expect(page.getByRole('button', { name: 'Fail the payment' })).toHaveAttribute(
    'value',
    `FAKE_${tranId}_FAILED`,
  );
  await expect(page.getByRole('button', { name: 'Cancel the payment' })).toHaveAttribute(
    'value',
    `FAKE_${tranId}_CANCELLED`,
  );
});

test('a free first month changes the plan with no gateway', async ({ page }) => {
  await page.goto('/');
  await openPlans(page);
  await page.getByText('Starter', { exact: true }).click();
  await applyCoupon(page, 'FIRSTMONTH');
  await expect(quote(page).getByText('Coupon FIRSTMONTH')).toBeVisible();
  await expect(quote(page).getByText('−৳1,500')).toBeVisible();
  await quote(page).getByRole('button', { name: 'Change the plan' }).click();

  await toastShown(page, new RegExp(`Your plan is changed\\. Starter starts ${DAY}\\.`));
  await expect(page).toHaveURL(/\/billing\?payment=/);
  await expect(
    page.getByText(
      'Paid. Receipt OMN-2026-27-00001 was emailed to you and every owner of the workspace.',
    ),
  ).toBeVisible();
  // Paid in the trial: the trial's days run on, and Starter waits for them (24b B1). The trial
  // still ends on the day Starter starts, though the access now runs to Starter's end (decision 52)
  const next = page.getByText(
    new RegExp(`Then Starter, By the month, from ${DAY}\\. Already paid\\.`),
  );
  await expect(next).toBeVisible();
  const starts = new RegExp(`from (${DAY})`).exec((await next.textContent()) ?? '')?.[1] ?? '';
  await expect(page.getByText(`The trial ends on ${starts}.`)).toBeVisible();
  const row = readOnlyItem(page, /Starter · By the month/);
  await expect(row).toContainText('Paid');
  await expect(row).toContainText(new RegExp(`Starts ${DAY}`));
  // The receipt's PDF comes from the worker a moment later; the table looks again by itself
  await expect(row.getByRole('link', { name: 'Download OMN-2026-27-00001' })).toBeVisible();
});

test('back from the gateway, each answer has its notice', async ({ page }) => {
  await withPlan(page, {
    periodKind: 'paid',
    planCode: 'starter',
    endsInDays: 20,
    tries: ['failed', 'started'],
  });
  await page.goto(`/billing?payment=${mockPaymentId(0)}`);
  await expect(page.getByText('The payment did not go through.')).toBeVisible();
  await expect(readOnlyItem(page, /Starter · By the month/).first()).toContainText('Failed');

  // "Try again" opens the plans with the choice of the try that failed
  await pinAnswered(page);
  await page.getByRole('link', { name: 'Try again' }).click();
  await expect(page).toHaveURL(new RegExp(`/billing/plans\\?from=${mockPaymentId(0)}`));
  await expect(page.getByRole('radio', { name: 'Choose Starter' })).toBeChecked();

  // Still started: the page asks the gateway once, and says it is checking. The fake gateway knows
  // no try by its transaction id, so it stays started, as on a development server
  const check = page.waitForRequest(
    (request) =>
      request.method() === 'POST' && request.url().endsWith(`/${mockPaymentId(1)}/check`),
  );
  await page.goto(`/billing?payment=${mockPaymentId(1)}`);
  await check;
  await expect(
    page.getByRole('status').filter({ hasText: 'Checking the payment with SSLCommerz…' }),
  ).toBeVisible();

  // Another workspace's payment, or an id typed by hand
  await page.goto('/billing?payment=0b9e6f52-7d1a-4c3e-9f8b-2a6d4e1c5b70');
  await expect(page.getByText('This payment is not in this workspace.')).toBeVisible();
});

test('a server with no SSLCommerz store shows no Pay', async ({ page }) => {
  await withPlan(page, { periodKind: 'trial', paymentsOff: true });
  await page.goto('/');
  await openPlans(page);
  await expect(quote(page)).toContainText('Paying is not open yet');
  await expect(quote(page).getByRole('button', { name: /^Pay / })).toHaveCount(0);
});

test('a form on the device saves nothing while the kept plan is read only', async ({
  page,
  context,
}) => {
  await withPlan(page, { periodKind: 'paid', planCode: 'starter', endsInDays: -10 });
  await page.goto('/');
  await waitForCopy(page);
  await expect(page.getByRole('region', PLAN_REGION)).toBeVisible();
  await context.setOffline(true);
  await openFromNav(page, 'Customers');
  await page.getByRole('button', { name: 'Add customer' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'New customer' })).toBeVisible();
  await expect(
    page.getByText("This workspace is read only, so this device can't save new work."),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Save on this device' })).toHaveCount(0);
  await context.setOffline(false);
});

test('sign-up sends the plan the website’s button named', async ({ page }) => {
  await page.goto('/');
  await waitForCopy(page);
  await page
    .getByRole('button', { name: /Farhana Rahman/ })
    .or(page.getByRole('button', { name: 'Account' }))
    .filter({ visible: true })
    .click();
  await page.getByRole('menuitem', { name: 'Sign out' }).click();
  await page.getByRole('link', { name: 'Create a workspace' }).click();
  await expect(page).toHaveURL(/\/sign-up$/);
  // The website's button opens /sign-up?plan=growth. A reload would start the mock signed in
  // again, so the address changes in the page, the way the router's own history does
  await page.evaluate(() => {
    // The router's own entry state is kept (the DOM types it as any)
    const state: unknown = window.history.state;
    window.history.replaceState(state, '', '/sign-up?plan=growth');
    window.dispatchEvent(new PopStateEvent('popstate', { state }));
  });
  await expect(page).toHaveURL(/\/sign-up\?plan=growth$/);

  await page.getByLabel('Company name').fill('Karim Knitwear Ltd.');
  await page.getByLabel('Full name').fill('Karim Uddin');
  await page.getByLabel('Work email').fill('karim@karimknitwear.com');
  await page.getByLabel('Password').fill('Ashulia-knit-2026');
  const sent = page.waitForRequest(
    (request) => request.method() === 'POST' && request.url().endsWith('/auth/sign-up'),
  );
  await page.getByRole('button', { name: 'Create workspace' }).click();
  // unknown, not the any Playwright types it as: only its shape is checked
  const body: unknown = (await sent).postDataJSON();
  expect(body).toMatchObject({ plan: 'growth' });
});
