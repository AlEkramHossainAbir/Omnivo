import { expect, test } from '@playwright/test';

import { expectNoSideScroll } from '../helpers.js';

// Step 34a: a Bento shop that checks nothing (SHOP_MOCK_COD_CHECK=none), on a phone. The order is
// confirmed as it is placed, so no page says anything about a call or a code.

test('Place order is the end: confirmed, with no code and no call', async ({ page }) => {
  await page.goto('/p/himalaya-anti-dandruff-shampoo-180ml');
  await page.getByRole('button', { name: 'Add to basket' }).click();
  await page.getByRole('button', { name: /^One more/ }).click();
  await page.locator('bento-cart-bar').getByRole('link', { name: 'Checkout' }).click();
  const main = page.getByRole('main');
  await expect(main.locator('form')).not.toHaveAttribute('inert');
  await main.getByRole('textbox', { name: 'Your name' }).fill('Nusrat Jahan');
  await main.getByRole('textbox', { name: 'Mobile number' }).fill('1786120356');
  await main.getByRole('textbox', { name: 'Delivery address' }).fill('House 12, Road 5, Dhanmondi');
  await main.getByRole('radio', { name: /Inside Dhaka/ }).check();
  await main
    .getByRole('group', { name: 'Tomorrow' })
    .getByRole('radio', { name: /^10:00/ })
    .check();
  await main.getByRole('radio', { name: /Cash on Delivery/ }).check();
  await main
    .getByRole('checkbox', { name: 'I agree with the Terms and Conditions' })
    .press('Space');
  await main.getByRole('button', { name: 'Place order ৳538' }).click();

  const dialog = page.getByRole('dialog', { name: 'Order confirmed' });
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText('Track it any time with its number and 01786 120356.');
  await expectNoSideScroll(page);
  await dialog.getByRole('link', { name: 'View order details' }).click();
  await expect(page).toHaveURL(/\/order\/W-\d{6}$/);
  await expect(page.getByRole('main')).not.toContainText('call you');
});
