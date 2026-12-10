import type { Page } from '@playwright/test';

import {
  expect,
  expectNoSideScroll,
  openFromNav,
  test,
  toastShown,
  waitForCopy,
} from './helpers.js';

// Step 29f.6 (decisions G1, G3, G6): the "Your own domain" card on Shop settings. Rahman Fashion's
// shop is open on http://rahman-fashion.localhost:4321 (mocks/storefront-data.ts → shopUrl) and
// has no domain. The mock plays the worker when "Check again" is clicked, by the name's first
// label (mocks/storefront-domain-data.ts): refused., pending. and stopped. say how it goes,
// anything else goes active.

const SUBDOMAIN_URL = 'http://rahman-fashion.localhost:4321';

async function openSettings(page: Page): Promise<void> {
  await page.goto('/');
  await waitForCopy(page);
  await openFromNav(page, 'Shop settings');
  await expect(page.getByRole('heading', { name: 'The shop is open' })).toBeVisible();
}

function domainCard(page: Page) {
  return page
    .locator('section')
    .filter({ has: page.getByRole('heading', { name: 'Your own domain', exact: true }) });
}

// The page header's "View shop" (a real link to a new tab)
function viewShop(page: Page) {
  return page.getByRole('main').getByRole('link', { name: 'View shop' }).first();
}

async function addDomain(page: Page, hostname: string): Promise<void> {
  const card = domainCard(page);
  await card.getByRole('textbox', { name: 'Domain' }).fill(hostname);
  await card.getByRole('button', { name: 'Add domain' }).click();
}

test('adding a domain shows its CNAME, Check again makes it the shop’s address, and remove asks first', async ({
  page,
}) => {
  await openSettings(page);
  const card = domainCard(page);
  await expect(card.getByText('Not added')).toBeVisible();
  await expect(viewShop(page)).toHaveAttribute('href', SUBDOMAIN_URL);

  // Typed as a person types it: capitals and spaces are forgiven (the contract's schema)
  await addDomain(page, '  WWW.SunanShop.test ');
  await toastShown(page, 'www.sunanshop.test added. Add its DNS record next.');
  await expect(card.getByText('Waiting for the DNS record')).toBeVisible();
  // G3: one record, a CNAME from the name to our fallback origin
  const record = card.getByRole('definition');
  await expect(record.filter({ hasText: /^CNAME$/ })).toBeVisible();
  await expect(record.filter({ hasText: /^www\.sunanshop\.test$/ })).toBeVisible();
  await expect(record.filter({ hasText: /^shops\.localhost$/ })).toBeVisible();
  await expect(card.getByText('Not checked yet.')).toBeVisible();
  // Waiting changes nothing for shoppers yet
  await expect(viewShop(page)).toHaveAttribute('href', SUBDOMAIN_URL);

  await card.getByRole('button', { name: 'Check again' }).click();
  await toastShown(page, 'Omnivo is checking www.sunanshop.test');
  await expect(card.getByText('Active', { exact: true })).toBeVisible();
  await expect(card.getByRole('link', { name: 'www.sunanshop.test' })).toHaveAttribute(
    'href',
    'https://www.sunanshop.test',
  );
  // An active domain is checked by the worker every day: nothing to ask for
  await expect(card.getByRole('button', { name: 'Check again' })).toHaveCount(0);
  // The card read the settings again: View shop now opens the domain
  await expect(viewShop(page)).toHaveAttribute('href', 'https://www.sunanshop.test');
  await expectNoSideScroll(page);

  await card.getByRole('button', { name: 'Remove domain' }).click();
  const dialog = page.getByRole('dialog', { name: 'Remove www.sunanshop.test?' });
  await expect(dialog.getByText(/opens at its Omnivo address again at once/)).toBeVisible();
  await dialog.getByRole('button', { name: 'Keep the domain' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(card.getByText('Active', { exact: true })).toBeVisible();

  await card.getByRole('button', { name: 'Remove domain' }).click();
  await page
    .getByRole('dialog', { name: 'Remove www.sunanshop.test?' })
    .getByRole('button', { name: 'Remove domain' })
    .click();
  await toastShown(page, 'www.sunanshop.test removed');
  await expect(card.getByText('Not added')).toBeVisible();
  await expect(card.getByRole('textbox', { name: 'Domain' })).toHaveValue('');
  await expect(viewShop(page)).toHaveAttribute('href', SUBDOMAIN_URL);
});

test('a name the API refuses says why under the box', async ({ page }) => {
  await openSettings(page);
  const card = domainCard(page);

  // The browser's own check (the contract's regex), before any request
  await addDomain(page, 'https://www.sunanshop.test/');
  await expect(card.getByText(/Type the domain name alone/)).toBeVisible();

  // The API's: one of Omnivo's own names, then another workspace's domain
  await addDomain(page, 'shop.localhost');
  await expect(
    card.getByText('This is an Omnivo address. Type a domain your business owns.'),
  ).toBeVisible();
  await addDomain(page, 'www.nirvorshop.com');
  await expect(card.getByText('Another shop on Omnivo uses this domain already.')).toBeVisible();
  await expect(card.getByText('Not added')).toBeVisible();
});

test('a refused or stopped domain shows the problem in warn, and the shop keeps its address', async ({
  page,
}) => {
  await openSettings(page);
  const card = domainCard(page);

  await addDomain(page, 'refused.sunanshop.test');
  await card.getByRole('button', { name: 'Check again' }).click();
  await expect(card.getByText('Not working')).toBeVisible();
  await expect(card.getByText(/Cloudflare would not take this domain/)).toBeVisible();
  await expect(
    card.getByText('Cloudflare said: “The custom hostname is blocked (fake).”'),
  ).toBeVisible();
  await expect(viewShop(page)).toHaveAttribute('href', SUBDOMAIN_URL);

  // A failed domain can be checked again, or removed to type another name
  await expect(card.getByRole('button', { name: 'Check again' })).toBeEnabled();
  await card.getByRole('button', { name: 'Remove domain' }).click();
  await page
    .getByRole('dialog', { name: 'Remove refused.sunanshop.test?' })
    .getByRole('button', { name: 'Remove domain' })
    .click();
  await expect(card.getByText('Not added')).toBeVisible();

  // G6: a domain that worked and stopped
  await addDomain(page, 'stopped.sunanshop.test');
  await card.getByRole('button', { name: 'Check again' }).click();
  await expect(card.getByText('Not working')).toBeVisible();
  await expect(card.getByText(/The domain stopped working/)).toBeVisible();
  await expect(viewShop(page)).toHaveAttribute('href', SUBDOMAIN_URL);
  await expectNoSideScroll(page);
});
