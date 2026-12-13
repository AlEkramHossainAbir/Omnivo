import { expect, test, type Page } from '@playwright/test';

import { expectNoSideScroll, newVisitor } from '../helpers.js';

// Step 34a: a shop whose staff call every Cash on Delivery shopper (SHOP_MOCK_COD_CHECK=call). No
// phone code anywhere: Confirm Order is the end, and the pages say "we'll call you" until somebody
// has. The other suites run on the SMS code, unchanged.

const SHAMPOO = {
  slug: 'himalaya-anti-dandruff-shampoo-180ml',
  name: 'Himalaya Anti-Dandruff Soothing & Moisturizing Shampoo',
};

async function checkout(page: Page, phone: string, payment: 'cod' | 'online'): Promise<void> {
  await page.goto(`/p/${SHAMPOO.slug}`);
  await page.getByRole('button', { name: 'Add to cart', exact: true }).click();
  await page.goto('/checkout');
  await page.getByRole('button', { name: `One more ${SHAMPOO.name}` }).click();
  await expect(page.getByRole('main').locator('form')).not.toHaveAttribute('inert');
  await page.getByRole('textbox', { name: 'Full Name' }).fill('Nusrat Jahan');
  await page.getByRole('textbox', { name: 'Mobile Number' }).fill(phone);
  await page.getByRole('textbox', { name: 'Delivery Address' }).fill('House 12, Road 5, Dhanmondi');
  await page.getByRole('radio', { name: 'Inside Dhaka — ৳80' }).check();
  if (payment === 'online') await page.getByText('Pay online', { exact: true }).click();
  await page
    .getByRole('checkbox', { name: 'I agree with the Terms and Conditions' })
    .press('Space');
  await expect(page.getByRole('main')).toContainText('Total৳538');
  await page.getByRole('button', { name: 'Confirm Order' }).click();
}

const WAITS = 'We’ll call you to confirm this order before we pack it.';

test('the order is in with no code, and waits for the call on every page', async ({ page }) => {
  await page.setExtraHTTPHeaders(newVisitor());
  await checkout(page, '01786120356', 'cod');
  const dialog = page.getByRole('dialog', { name: 'Order Received' });
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText('We’ll call 01786 120356 to confirm it.');
  await expect(page.getByRole('button', { name: 'Cart, empty' })).toBeAttached();

  await dialog.getByRole('link', { name: 'View Order Details' }).click();
  await expect(page).toHaveURL(/\/order\/W-\d{6}$/);
  const orderNo = page.url().split('/').pop() ?? '';
  await expect(page.getByRole('main')).toContainText(WAITS);
  await expectNoSideScroll(page);

  await page.goto('/track');
  await page.getByRole('textbox', { name: 'Mobile Number' }).fill('01786120356');
  await page.getByRole('textbox', { name: 'Order Number' }).fill(orderNo);
  await page.getByRole('button', { name: 'Track Order' }).click();
  await expect(page.getByRole('main')).toContainText(orderNo);
  await expect(page.getByRole('main')).toContainText(WAITS);
});

test('"Pay on delivery" after a failed payment goes straight to the order', async ({ page }) => {
  await checkout(page, '01711284519', 'online');
  await page.getByRole('button', { name: 'Fail the payment' }).click();
  await expect(page).toHaveURL('/checkout/paid');
  await page.getByRole('button', { name: 'Pay on delivery instead' }).click();
  await expect(page).toHaveURL(/\/order\/W-\d{6}$/);
  await expect(page.getByRole('main')).toContainText(WAITS);
  await expect(page.getByRole('main')).toContainText('Cash on Delivery');
  await expect(page.getByRole('button', { name: 'Cart, empty' })).toBeAttached();
});
