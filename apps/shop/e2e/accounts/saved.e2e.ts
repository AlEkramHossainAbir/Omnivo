import { expect, test, type Page } from '@playwright/test';

import { newEmail, SHAMPOO, signIn } from './helpers.js';

// Step 35a: Bento's saved items live in the account of a signed-in shopper: they go with a sign-out
// and come back with the next sign-in. Bento only: Classic has no hearts.

const SAVED_KEY = 'omnivo.shop.saved';

async function onDevice(page: Page): Promise<number> {
  const raw = await page.evaluate((key) => localStorage.getItem(key), SAVED_KEY);
  const ids: unknown = JSON.parse(raw ?? '[]');
  return Array.isArray(ids) ? ids.length : -1;
}

test('the saved items follow the account', async ({ page }) => {
  const email = newEmail();
  // Saved as a guest
  await page.goto('/c/all');
  const card = page.locator('[data-bento-card]').filter({ hasText: SHAMPOO.name }).first();
  const kept = page.waitForResponse('**/api/account/saved');
  await card.getByRole('button', { name: /^Save / }).click();
  expect(await onDevice(page)).toBe(1);

  await signIn(page, email);
  expect((await kept).ok()).toBe(true);
  expect(await onDevice(page)).toBe(1);

  // Signed out: the next person at this browser sees none of it
  await page.getByRole('main').getByRole('button', { name: 'Sign out' }).click();
  await expect(page).toHaveURL('/');
  await expect.poll(() => onDevice(page)).toBe(0);

  await signIn(page, email);
  await expect.poll(() => onDevice(page)).toBe(1);
  await page.goto('/saved');
  await expect(page.getByRole('main')).toContainText(SHAMPOO.name);
});
