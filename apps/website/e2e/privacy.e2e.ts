import { expect, test } from '@playwright/test';

import { expectNoSideScroll } from './helpers.js';
import { siteUrl } from './sites.js';

test('the footer leads to the privacy policy, which names who gets the data', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('contentinfo').getByRole('link', { name: 'Privacy policy' }).click();
  await expect(page).toHaveURL(/\/privacy$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Privacy policy' })).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'The AI that answers a shop’s chat' }),
  ).toBeVisible();
  for (const company of ['Cloudflare', 'Resend', 'SSLCommerz', 'Telegram', 'Anthropic']) {
    await expect(page.getByRole('listitem').filter({ hasText: company }).first()).toBeVisible();
  }
  await expectNoSideScroll(page);
});

test('the policy opens while the API is down', async ({ page }) => {
  const response = await page.goto(`${siteUrl('down')}/privacy`);
  expect(response?.status()).toBe(200);
  expect(response?.headers()['cache-control']).toBe('public, max-age=0, s-maxage=300');
});
