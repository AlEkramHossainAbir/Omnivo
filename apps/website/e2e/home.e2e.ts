import { expect, type Page, test } from '@playwright/test';

import { expectNoSideScroll } from './helpers.js';
import { APP_URL, siteUrl } from './sites.js';

// Step 23c.4: the home page's pricing section, drawn by the website's server from what the API
// answers. Each test opens the server of its scenario (sites.ts).

const FRESH = 'public, max-age=0, s-maxage=300';

// One plan's card: the list item with the plan's name as its heading. The card's own bullets are
// list items too, but they hold no heading
function card(page: Page, name: string) {
  return page
    .locator('#pricing')
    .getByRole('listitem')
    .filter({ has: page.getByRole('heading', { level: 3, name, exact: true }) });
}

test('the newest release draws its plans, the add-ons and a Monthly / Yearly switch', async ({
  page,
}) => {
  const response = await page.goto('/');
  // The CDN keeps the page 5 minutes; Publish clears it before then (decision 2)
  expect(response?.headers()['cache-control']).toBe(FRESH);

  // WebGL is off in these tests (playwright.config.ts), so the page falls back to plain text and
  // cards. If the flag goes, the book loads again and this says so
  await expect(page.locator('html')).toHaveClass(/no-stage/);

  const pricing = page.locator('#pricing');
  await expect(pricing.getByRole('heading', { name: 'Plans for every counter' })).toBeVisible();
  // A ৳0 plan lets the intro say so
  await expect(pricing.getByText('Start free. Move up when you add people')).toBeVisible();

  const starter = card(page, 'Starter');
  await expect(starter.getByText('৳1,500', { exact: true })).toBeVisible();
  await expect(starter.getByText('Billed monthly')).toBeVisible();
  await expect(starter.getByRole('link', { name: 'Choose Starter' })).toHaveAttribute(
    'href',
    `${APP_URL}/sign-up?plan=starter`,
  );
  await expect(card(page, 'Free').getByRole('link', { name: 'Start free' })).toHaveAttribute(
    'href',
    `${APP_URL}/sign-up?plan=free`,
  );
  const growth = card(page, 'Growth');
  await expect(growth.getByText('Most popular')).toBeVisible();
  await expect(growth.getByRole('link', { name: 'Choose Growth' })).toHaveAttribute(
    'href',
    `${APP_URL}/sign-up?plan=growth`,
  );
  // A plan with one price (or none, "Talk to us") holds the same line on both sides of the switch;
  // CSS shows one side at a time, so only the visible one is looked at
  const enterprise = card(page, 'Enterprise');
  await expect(
    enterprise.getByText('Custom', { exact: true }).filter({ visible: true }),
  ).toBeVisible();
  await expect(enterprise.getByRole('link', { name: 'Talk to us' })).toHaveAttribute(
    'href',
    /^mailto:/,
  );

  // The add-on is a row of the list under the cards, not a card
  await expect(pricing.getByRole('heading', { name: 'Modules and add-ons' })).toBeVisible();
  await expect(pricing.getByText('Online shop')).toBeVisible();
  await expect(pricing.getByText('৳800', { exact: true })).toBeVisible();

  // Yearly: a year's price per month, the year's sum under it. Both plans save exactly 2 months,
  // so the switch says it once and no card repeats it (decision 7)
  await expect(page.getByText('2 months free')).toBeVisible();
  // The radio itself is sr-only inside its label, so a visitor clicks the label's words
  await pricing.locator('label', { hasText: 'Yearly' }).click();
  await expect(page.getByRole('radio', { name: /Yearly/ })).toBeChecked();
  await expect(starter.getByText('৳1,250', { exact: true })).toBeVisible();
  await expect(starter.getByText('Billed ৳15,000 a year')).toBeVisible();
  await expect(starter.getByText('৳1,500', { exact: true })).toBeHidden();
  await expect(starter.getByText(/^Save /)).toHaveCount(0);
  // ৳8,000 a year is ৳666.67 a month, shown to the whole taka
  await expect(pricing.getByText('৳667', { exact: true })).toBeVisible();
  // A plan with a month's price only shows the same on both sides
  await expect(
    card(page, 'Free').getByText('৳0', { exact: true }).filter({ visible: true }),
  ).toBeVisible();

  await expectNoSideScroll(page);
});

test('the header and the footer link to the pricing section, and the app buttons go to the app', async ({
  page,
}) => {
  await page.goto('/');
  // Two links: the header's nav and the footer's. The header's nav is hidden on a phone, so the
  // count is of the links in the page, not of the ones on screen
  await expect(page.locator('a[href="#pricing"]')).toHaveCount(2);
  await expect(page.getByRole('link', { name: 'Sign in' })).toHaveAttribute(
    'href',
    `${APP_URL}/login`,
  );
  await expect(page.getByRole('link', { name: 'Start free trial' })).toHaveAttribute(
    'href',
    `${APP_URL}/sign-up`,
  );
});

test('before the first publish the page has no pricing section and no links to it', async ({
  page,
}) => {
  const response = await page.goto(`${siteUrl('unpublished')}/`);
  // The API answered, so the page is kept as long as a page with prices: a Publish clears it
  expect(response?.headers()['cache-control']).toBe(FRESH);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.locator('#pricing')).toHaveCount(0);
  await expect(page.locator('a[href="#pricing"]')).toHaveCount(0);
  await expectNoSideScroll(page);
});

test('with the API down and nothing kept, the page still draws, without pricing, and the CDN asks again soon', async ({
  page,
}) => {
  const response = await page.goto(`${siteUrl('down')}/`);
  expect(response?.status()).toBe(200);
  // 30 seconds, not 5 minutes: the prices come back soon after the API does
  expect(response?.headers()['cache-control']).toBe('public, max-age=0, s-maxage=30');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.locator('#pricing')).toHaveCount(0);
  await expect(page.locator('a[href="#pricing"]')).toHaveCount(0);
});

test('/health answers ok without asking the API', async ({ request }) => {
  // The API-down server: a health check that asked the API would fail here and restart a website
  // that has nothing wrong with it
  const response = await request.get(`${siteUrl('down')}/health`);
  expect(response.status()).toBe(200);
  expect(await response.text()).toBe('ok');
  expect(response.headers()['cache-control']).toBe('no-store');
});

test('the customers section names the shops and links to them, with no reviews until there are some', async ({
  page,
}) => {
  // Every scenario draws it: it does not depend on the API
  await page.goto(`${siteUrl('down')}/`);
  const customers = page.locator('#customers');
  await expect(customers.getByRole('heading', { name: 'Shops that sell on Omnivo' })).toBeVisible();
  for (const [name, shop] of [
    ['Sunan Mart', 'www.sunanshop.com'],
    ['nirvorshop', 'www.nirvorshopbd.com'],
  ] as const) {
    await expect(customers.getByRole('heading', { level: 3, name, exact: true })).toBeVisible();
    const link = customers.getByRole('link', { name: new RegExp(`Visit ${name}'s shop`) });
    await expect(link).toHaveAttribute('href', `https://${shop}`);
    await expect(link).toHaveAttribute('target', '_blank');
  }
  // src/data/customers.ts has no review yet, so no heading promises one
  await expect(customers.getByRole('heading', { name: 'What the owners say' })).toHaveCount(0);
  await expect(page.locator('header a[href="#customers"]')).toHaveCount(1);
  await expect(page.locator('footer a[href="#customers"]')).toHaveCount(1);
  await expectNoSideScroll(page);
});
