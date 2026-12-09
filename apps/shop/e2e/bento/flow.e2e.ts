import { expect, test, type Page } from '@playwright/test';

import { expectNoSideScroll, newVisitor } from '../helpers.js';

// Step 29c.7: Bento's flow pages in the sheet (docs/step-29c-bento-pages.en.md § 4): the phone code,
// the order confirmed dialog, back from the payment, the order's page, the tracking link, /track, a
// text page and page not found. Their rules are Classic's and tested there (shopping, payments,
// tracking, pages); these check Bento's markup with them, and that the shopper moves between them
// without a page load, except where a load belongs (the gateway's pages).

const SHAMPOO = {
  path: '/p/himalaya-anti-dandruff-shampoo-180ml',
  name: 'Himalaya Anti-Dandruff Soothing & Moisturizing Shampoo',
};
// The mock's code (data/mock/orders.ts → MOCK_CODE) and its demo orders (tracking.e2e.ts)
const CODE = '123456';
const ON_HOLD = { orderNo: 'W-000123', phone: '01786120356', token: 'C2etI9zQb8E5ZugpwzVWyA' };

// A value on `window` that a full page load would wipe out. A swap keeps the same window
async function markWindow(page: Page): Promise<void> {
  await page.evaluate(() => {
    Object.assign(window, { bentoMarker: 1 });
  });
}

async function windowKept(page: Page): Promise<boolean> {
  return page.evaluate(() => 'bentoMarker' in window);
}

// The page's element (<verify-code>, <payment-wait>) has run its connectedCallback. Its module
// script runs after the markup shows, and a press before that does nothing (on Classic too), so a
// test that pressed at once would fail now and then on a busy machine
async function ready(page: Page, tag: string): Promise<void> {
  await expect(page.locator(`${tag}:defined`)).toBeAttached();
}

// Two shampoos (৳458, over the mock shop's ৳300 minimum) and the sheet filled in, up to its button
async function fillCheckout(page: Page, payment: 'Cash on Delivery' | 'Nagad', phone: string) {
  await page.goto(SHAMPOO.path);
  await page.getByRole('button', { name: 'Add to basket' }).click();
  await page.getByRole('button', { name: /^One more/ }).click();
  await page.locator('bento-cart-bar').getByRole('link', { name: 'Checkout' }).click();
  const main = page.getByRole('main');
  await expect(main.locator('form')).not.toHaveAttribute('inert');
  await main.getByRole('textbox', { name: 'Your name' }).fill('Nusrat Jahan');
  await main.getByRole('textbox', { name: 'Mobile number' }).fill(phone);
  await main.getByRole('textbox', { name: 'Delivery address' }).fill('House 12, Road 5, Dhanmondi');
  await main.getByRole('radio', { name: /Inside Dhaka/ }).check();
  // The mock Bento shop has delivery times (29d.6). Tomorrow's morning, because today's may have
  // closed by the hour the test runs
  await main
    .getByRole('group', { name: 'Tomorrow' })
    .getByRole('radio', { name: /^10:00/ })
    .check();
  await main.getByRole('radio', { name: new RegExp(payment) }).check();
  await main
    .getByRole('checkbox', { name: 'I agree with the Terms and Conditions' })
    .press('Space');
  return main.getByRole('button', { name: 'Place order ৳538' });
}

test('the phone code swaps in, a wrong code says so, and the right one opens the dialog', async ({
  page,
}) => {
  const place = await fillCheckout(page, 'Cash on Delivery', '1786120356');
  await markWindow(page);
  await place.click();

  await expect(page).toHaveURL('/checkout/verify');
  const main = page.getByRole('main');
  await expect(main.getByRole('heading', { level: 1, name: 'Check your phone' })).toBeVisible();
  await expect(main).toContainText('We sent a 6-digit code to +880 17•• ••• 356.');
  // The router swapped the page in: no page load between the checkout and the code
  expect(await windowKept(page)).toBe(true);
  // No cart bar on a flow page
  await expect(page.locator('bento-cart-bar')).toBeHidden();
  await ready(page, 'verify-code');

  const box = main.getByRole('textbox', { name: '6-digit code' });
  await box.fill('000000');
  await main.getByRole('button', { name: 'Confirm order' }).click();
  await expect(main.getByRole('alert')).toContainText('4 tries left.');
  await expect(box).toHaveAttribute('aria-invalid', 'true');
  await expectNoSideScroll(page);

  // Bangla digits become ASCII as they are typed (the shared element's rule)
  await box.pressSequentially('১২৩৪৫৬');
  await expect(box).toHaveValue(CODE);
  await main.getByRole('button', { name: 'Confirm order' }).click();

  const dialog = page.getByRole('dialog', { name: 'Order confirmed' });
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText(
    'We’ve got your order. We’ll send updates by SMS to 01786 120356.',
  );
  const keepShopping = dialog.getByRole('link', { name: 'Continue shopping' });
  await expect(keepShopping).toBeFocused();

  // "View order details" swaps the order's page in, the number as its title
  await dialog.getByRole('link', { name: 'View order details' }).click();
  await expect(page).toHaveURL(/\/order\/W-\d{6}$/);
  const orderNo = page.url().split('/').pop() ?? '';
  await expect(page.getByRole('heading', { level: 1, name: orderNo })).toBeVisible();
  expect(await windowKept(page)).toBe(true);
  const order = page.getByRole('main');
  await expect(order.getByRole('list', { name: 'Order status' })).toBeVisible();
  await expect(order).toContainText('House 12, Road 5, Dhanmondi');
  await expect(order).toContainText(SHAMPOO.name);
  await expect(order).toContainText('Total৳538');
  await expectNoSideScroll(page);
});

test('closing the dialog any way is "Continue shopping", with no page load', async ({ page }) => {
  const place = await fillCheckout(page, 'Cash on Delivery', '1711284519');
  await place.click();
  await expect(page).toHaveURL('/checkout/verify');
  await ready(page, 'verify-code');
  await page.getByRole('textbox', { name: '6-digit code' }).fill(CODE);
  await page.getByRole('button', { name: 'Confirm order' }).click();
  await expect(page.getByRole('dialog', { name: 'Order confirmed' })).toBeVisible();

  await markWindow(page);
  await page.keyboard.press('Escape');
  await expect(page).toHaveURL('/');
  expect(await windowKept(page)).toBe(true);
  // The ordered lines left the basket, so the bar is gone too
  await expect(page.locator('bento-cart-bar')).toBeHidden();
  await expect(page.getByRole('dialog', { name: 'Order confirmed' })).toHaveCount(0);
});

test('paying online: the gateway is a page load, and the payment opens the dialog', async ({
  page,
}) => {
  const place = await fillCheckout(page, 'Nagad', '1911223344');
  await place.click();
  // The gateway's page is another site's in real life: a page load, never a swap. The button the
  // shopper pressed goes with it, and the test page says so (29d.6)
  await expect(page).toHaveURL(
    /\/checkout\/fake-gateway\?tranId=[A-Z0-9]{20}&amount=538(\.0+)?&channel=nagad/,
  );
  await expect(page.getByRole('main')).toContainText('Opened fromNagad');
  await page.getByRole('button', { name: 'Fail the payment' }).click();

  await expect(page).toHaveURL('/checkout/paid');
  const main = page.getByRole('main');
  await expect(
    main.getByRole('heading', { level: 1, name: 'The payment did not go through' }),
  ).toBeVisible();
  await expect(main).toContainText('You can try 2 more times.');
  await expectNoSideScroll(page);
  await ready(page, 'payment-wait');

  await markWindow(page);
  await main.getByRole('button', { name: 'Try again' }).click();
  await expect(page).toHaveURL(/\/checkout\/fake-gateway\?/);
  // "Try again" left the window, as a press that goes to SSLCommerz must
  expect(await windowKept(page)).toBe(false);
  await page.getByRole('button', { name: 'Pay ৳538' }).click();

  await expect(page).toHaveURL('/checkout/paid');
  const dialog = page.getByRole('dialog', { name: 'Order confirmed' });
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText('01911 223344');
});

test('a tracking link draws the order in the sheet; a broken one is its own 404', async ({
  page,
}) => {
  const response = await page.goto(`/t/${ON_HOLD.token}`);
  expect(response?.status()).toBe(200);
  const main = page.getByRole('main');
  await expect(main.getByRole('heading', { level: 1, name: ON_HOLD.orderNo })).toBeVisible();
  await expect(main.getByRole('list', { name: 'Order status' })).toBeVisible();
  await expect(main).toContainText('It shows no address and no phone number.');
  // It names no person
  await expect(main).not.toContainText('01786');
  await expectNoSideScroll(page);

  const gone = await page.goto(`/t/${ON_HOLD.token.slice(0, -1)}x`);
  expect(gone?.status()).toBe(404);
  await expect(
    page.getByRole('heading', { level: 1, name: 'This tracking link does not work' }),
  ).toBeVisible();
});

test('/track answers in place: a miss, then the order, with no page load', async ({ page }) => {
  await page.setExtraHTTPHeaders(newVisitor());
  await page.goto('/track');
  const main = page.getByRole('main');
  await expect(main.getByRole('heading', { level: 1, name: 'Track your order' })).toBeVisible();
  await markWindow(page);

  await main.getByRole('textbox', { name: 'Mobile number' }).fill('01700000000');
  await main.getByRole('textbox', { name: 'Order number' }).fill(ON_HOLD.orderNo);
  await main.getByRole('button', { name: 'Track order' }).click();
  // The router posted the form and swapped the answer in; the answer takes the focus
  await expect(main.getByRole('alert')).toContainText('No order has this number and mobile number');
  expect(await windowKept(page)).toBe(true);
  // What was typed comes back
  await expect(main.getByRole('textbox', { name: 'Order number' })).toHaveValue(ON_HOLD.orderNo);

  await main.getByRole('textbox', { name: 'Mobile number' }).fill(ON_HOLD.phone);
  await main.getByRole('button', { name: 'Track order' }).click();
  await expect(main.getByRole('heading', { level: 1, name: ON_HOLD.orderNo })).toBeVisible();
  expect(await windowKept(page)).toBe(true);
  // The phone stayed in the post's body, never in the address
  await expect(page).toHaveURL('/track');
  await expectNoSideScroll(page);

  await main.getByRole('link', { name: 'Track another order' }).click();
  await expect(main.getByRole('heading', { level: 1, name: 'Track your order' })).toBeVisible();
});

test('a text page sits in the sheet, its title the footer’s word', async ({ page }) => {
  await page.goto('/pages/terms');
  const main = page.getByRole('main');
  await expect(main.getByRole('heading', { level: 1, name: 'Terms & Condition' })).toBeVisible();
  await expect(main).toContainText('Last updated');
  await expectNoSideScroll(page);
});

test('page not found keeps the rail, with the 404 status', async ({ page }) => {
  const response = await page.goto('/no-such-page');
  expect(response?.status()).toBe(404);
  await expect(page.getByRole('heading', { level: 1, name: 'Page not found' })).toBeVisible();
  const rail = page.getByRole('navigation', { name: 'Categories' });
  await expect(rail).toBeVisible();

  // The rail goes on at once, with no page load
  await markWindow(page);
  await rail.getByRole('link', { name: /^All/ }).click();
  await expect(page).toHaveURL('/c/all');
  expect(await windowKept(page)).toBe(true);
});
