import { randomBytes } from 'node:crypto';

import { expect, type Page } from '@playwright/test';

// Step 35a: what the account tests share. They run on a Classic shop (desktop) and on a Bento shop
// (phone), so a name that differs between the two is a pattern that matches both.

export const SHAMPOO = {
  path: '/p/himalaya-anti-dandruff-shampoo-180ml',
  name: 'Himalaya Anti-Dandruff Soothing & Moisturizing Shampoo',
};

// The mock's sign-in code (src/data/mock/accounts.ts → MOCK_ACCOUNT_CODE), which the page shows
const CODE = '654321';

// An email and a phone of its own for each test: the mock keeps its accounts while it runs
export function newEmail(): string {
  return `shopper-${randomBytes(4).toString('hex')}@example.com`;
}

export function newPhone(): string {
  return `017${String(randomBytes(4).readUInt32BE() % 100_000_000).padStart(8, '0')}`;
}

// From the sign-in page (or the page a click on it opened) to /account
export async function signIn(page: Page, email: string): Promise<void> {
  if (!page.url().endsWith('/account/sign-in')) await page.goto('/account/sign-in');
  const main = page.getByRole('main');
  await main.getByRole('textbox', { name: 'Email' }).fill(email);
  await main.getByRole('button', { name: 'Email me a code' }).click();
  await expect(main).toContainText(`We sent a 6-digit code to ${email}`);
  await main.getByRole('textbox', { name: 'Code' }).fill(CODE);
  await main.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { name: 'Your Account' })).toBeVisible();
}

// Two shampoos into an empty cart, and the checkout open with its form ready
export async function openCheckout(page: Page): Promise<void> {
  await page.goto(SHAMPOO.path);
  await page
    .getByRole('button', { name: /^Add to (cart|basket)$/ })
    .first()
    .click();
  await page.goto('/checkout');
  const main = page.getByRole('main');
  await expect(main.locator('form')).not.toHaveAttribute('inert');
  // One shampoo is under the shop's smallest order (৳300)
  await main.getByRole('button', { name: /^One more/ }).click();
}

// The header's account button. Bento's header is an element of its own, with no banner role
export function accountButton(page: Page) {
  return page.locator('header, bento-header').getByRole('link', { name: 'Account', exact: true });
}

export function checkoutBoxes(page: Page) {
  const main = page.getByRole('main');
  return {
    name: main.getByRole('textbox', { name: /^(Full Name|Your name)$/ }),
    phone: main.getByRole('textbox', { name: /^Mobile Number$/i }),
    address: main.getByRole('textbox', { name: /^Delivery Address$/i }),
    inside: main.getByRole('radio', { name: /^Inside Dhaka/ }),
    outside: main.getByRole('radio', { name: /^Outside Dhaka/ }),
  };
}

// The rest of the checkout, then the order's page. Gives its number
export async function placeOrder(page: Page): Promise<string> {
  const main = page.getByRole('main');
  // Bento's shop asks for a delivery time
  const tomorrow = main.getByRole('group', { name: 'Tomorrow' });
  if ((await tomorrow.count()) > 0) {
    await tomorrow.getByRole('radio', { name: /^10:00/ }).check();
  }
  await main.getByText('Cash on Delivery', { exact: true }).first().click();
  await main
    .getByRole('checkbox', { name: 'I agree with the Terms and Conditions' })
    .press('Space');
  await main.getByRole('button', { name: /^(Confirm Order|Place order)/ }).click();
  const dialog = page.getByRole('dialog', { name: /Order confirmed/i });
  await dialog.getByRole('link', { name: /View order details/i }).click();
  await expect(page).toHaveURL(/\/order\/W-\d{6}$/);
  return page.url().split('/').pop() ?? '';
}

export async function orderAsGuest(page: Page, phone: string): Promise<string> {
  await openCheckout(page);
  const boxes = checkoutBoxes(page);
  await boxes.name.fill('Farhana Rahman');
  await boxes.phone.fill(phone);
  await boxes.address.fill('House 7, Road 2, Dhanmondi');
  // Classic's radio is drawn over its own input: the card is what a shopper presses
  await boxes.inside.check();
  return placeOrder(page);
}
