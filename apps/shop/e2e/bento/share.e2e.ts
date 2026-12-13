import { expect, test } from '@playwright/test';

// A shared link on Bento (e2e/share.e2e.ts has Classic's): the size in the address is the one in the
// preview and in the basket, and Astro's router keeps working after the address changes.

const NEEM = '/p/himalaya-purifying-neem-face-wash-150ml';

test('?add=1 puts the size in the basket once, and Back still works', async ({ page }) => {
  await page.goto(`${NEEM}?add=1`);
  // og:url keeps add=1: Facebook may open it in place of the posted address
  await expect(page.locator('head meta[property="og:url"]')).toHaveAttribute(
    'content',
    new RegExp(`${NEEM}\\?add=1$`),
  );
  await expect(page).toHaveURL(NEEM);
  const main = page.getByRole('main');
  await expect(main.locator('[data-card-qty]').first()).toHaveText('1');
  await page.reload();
  await expect(main.locator('[data-card-qty]').first()).toHaveText('1');

  await page.goto(`${NEEM}?add=1`);
  await expect(page).toHaveURL(NEEM);
  await page.getByRole('navigation', { name: 'Categories' }).getByRole('link').first().click();
  await expect(page).not.toHaveURL(NEEM);
  await page.goBack();
  await expect(page).toHaveURL(NEEM);
  await expect(main.locator('[data-card-qty]').first()).toHaveText('1');
});
