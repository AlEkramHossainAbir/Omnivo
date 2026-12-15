import { expect, test, type Page } from '@playwright/test';

import { expectNoSideScroll, newVisitor } from '../helpers.js';
import {
  accountButton,
  checkoutBoxes,
  newEmail,
  newPhone,
  openCheckout,
  orderAsGuest,
  placeOrder,
  SHAMPOO,
  signIn,
} from './helpers.js';

// Step 35a: a shop whose owner turned customer accounts on (SHOP_MOCK_ACCOUNTS=on). The same tests
// in both designs. A shop with the switch off is in extras.e2e.ts and bento/header.e2e.ts.

function main(page: Page) {
  return page.getByRole('main');
}

test('a shopper signs in from the header, with a code and no password', async ({ page }) => {
  await page.goto('/');
  await accountButton(page).click();
  await expect(page).toHaveURL('/account/sign-in');
  // Nobody should think an account is needed to buy
  await expect(main(page)).toContainText('You can always order without an account.');
  await expectNoSideScroll(page);

  await main(page).getByRole('textbox', { name: 'Email' }).fill('farhana');
  await main(page).getByRole('button', { name: 'Email me a code' }).click();
  await expect(main(page).getByRole('textbox', { name: 'Email' })).toHaveValue('farhana');
  await expect(main(page).getByRole('textbox', { name: 'Email' })).toHaveAttribute(
    'aria-invalid',
    'true',
  );

  const email = newEmail();
  await main(page).getByRole('textbox', { name: 'Email' }).fill(email);
  await main(page).getByRole('button', { name: 'Email me a code' }).click();
  const code = main(page).getByRole('textbox', { name: 'Code' });
  await code.fill('000000');
  await main(page).getByRole('button', { name: 'Sign in' }).click();
  await expect(code).toHaveAttribute('aria-invalid', 'true');
  await expect(main(page)).toContainText('4 tries left');
  await code.fill('৬৫৪৩২১');
  await main(page).getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL('/account');
  await expect(main(page)).toContainText(email);
  await expect(main(page)).toContainText('No orders yet.');
  // The email is never in an address
  expect(page.url()).not.toContain('example.com');
  await expectNoSideScroll(page);

  // The header's button now opens the account itself
  await page.goto('/');
  await accountButton(page).click();
  await expect(page).toHaveURL('/account');

  await main(page).getByRole('button', { name: 'Sign out' }).click();
  await expect(page).toHaveURL('/');
  await page.goto('/account');
  await expect(page).toHaveURL('/account/sign-in');
});

test('a guest saves the order to an account, then orders again', async ({ page }) => {
  const phone = newPhone();
  const orderNo = await orderAsGuest(page, phone);
  await main(page).getByRole('link', { name: 'Save this order to an account' }).click();
  await signIn(page, newEmail());
  await expect(main(page).getByRole('status')).toContainText(
    '1 order from this browser is in your account now.',
  );
  await main(page).getByRole('link', { name: orderNo }).click();
  await expect(page).toHaveURL(`/account/orders/${orderNo}`);
  await expect(main(page)).toContainText('House 7, Road 2, Dhanmondi');
  await expectNoSideScroll(page);

  await main(page).getByRole('button', { name: 'Order again' }).click();
  await expect(main(page).getByRole('status')).toContainText('Added to your cart.');
  await main(page).getByRole('link', { name: 'Go to checkout' }).click();
  await expect(page).toHaveURL('/checkout');
  await expect(main(page)).toContainText(SHAMPOO.name);

  // The order taught the account its address, so the second one is only a tick and a button
  const boxes = checkoutBoxes(page);
  await expect(boxes.name).toHaveValue('Farhana Rahman');
  await expect(boxes.address).toHaveValue('House 7, Road 2, Dhanmondi');
  await expect(boxes.inside).toBeChecked();
  const second = await placeOrder(page);
  expect(second).not.toBe(orderNo);
  await expect(main(page).getByRole('link', { name: 'Save this order to an account' })).toHaveCount(
    0,
  );
  await page.goto('/account');
  // Newest first, and the second went into the account by itself
  await expect(main(page).getByRole('list', { name: 'Your orders' }).getByRole('link')).toHaveText([
    second,
    orderNo,
  ]);
});

test('the details and two addresses fill the checkout', async ({ page }) => {
  await signIn(page, newEmail());
  const consent = main(page).getByRole('checkbox', {
    name: /Email me about offers and new products/,
  });
  await expect(consent).not.toBeChecked();
  await consent.check();
  const details = main(page).getByRole('form', { name: 'Your details' });
  await details.getByRole('textbox', { name: 'Full name' }).fill('Farhana');
  await details.getByRole('textbox', { name: 'Mobile number' }).fill('123');
  await details.getByRole('button', { name: 'Save details' }).click();
  // Wrong: everything typed is still there, the tick too
  await expect(details.getByRole('textbox', { name: 'Mobile number' })).toHaveAttribute(
    'aria-invalid',
    'true',
  );
  await expect(consent).toBeChecked();
  await details.getByRole('textbox', { name: 'Mobile number' }).fill('01812 345678');
  await details.getByRole('button', { name: 'Save details' }).click();
  await expect(main(page).getByRole('status')).toContainText('Your details are saved.');
  await expect(consent).toBeChecked();

  for (const [name, address, zone] of [
    ['Home', 'House 7, Road 2, Dhanmondi', 'Inside Dhaka'],
    ['Office', 'Level 4, GEC Circle, Chattogram', 'Outside Dhaka'],
  ] as const) {
    await main(page).getByRole('link', { name: 'Add an address' }).click();
    const form = main(page).getByRole('form', { name: 'Add an address' });
    await form.getByRole('textbox', { name: 'Full name' }).fill(name);
    // The phone starts with the account's own
    await expect(form.getByRole('textbox', { name: 'Mobile number' })).toHaveValue(
      /^01812.?345678$/,
    );
    await form.getByRole('textbox', { name: 'Address' }).fill(address);
    await form.getByRole('combobox', { name: 'Delivery area' }).selectOption({ label: zone });
    await form.getByRole('button', { name: 'Save address' }).click();
    await expect(main(page).getByRole('status')).toContainText('The address is saved.');
  }
  await expectNoSideScroll(page);

  await openCheckout(page);
  const boxes = checkoutBoxes(page);
  await expect(boxes.name).toHaveValue('Home');
  await expect(boxes.inside).toBeChecked();
  await main(page)
    .getByRole('combobox', { name: 'Saved address' })
    .selectOption({ label: 'Office · Level 4, GEC Circle, Chattogram' });
  await expect(boxes.name).toHaveValue('Office');
  await expect(boxes.address).toHaveValue('Level 4, GEC Circle, Chattogram');
  await expect(boxes.outside).toBeChecked();
  await expectNoSideScroll(page);

  await page.goto('/account');
  await main(page)
    .getByRole('button', { name: /^Delete the address House 7/ })
    .click();
  await expect(main(page).getByRole('status')).toContainText('The address is deleted.');
  // The one that is left is the checkout's first now
  await expect(
    main(page).getByRole('list', { name: 'Saved addresses' }).getByRole('listitem'),
  ).toHaveText([/Office\s*Used first/]);
});

test('an older order joins by its number and phone, and tells nothing private', async ({
  page,
}) => {
  await page.setExtraHTTPHeaders(newVisitor());
  const phone = newPhone();
  const orderNo = await orderAsGuest(page, phone);
  // Another browser: none of the first one's cookies
  await page.context().clearCookies();
  await signIn(page, newEmail());
  const add = async (number: string, mobile: string) => {
    const form = main(page).locator('form').filter({ hasText: 'type its number' });
    if (!(await form.isVisible())) await main(page).getByText('Add an older order').click();
    await form.getByRole('textbox', { name: 'Order Number' }).fill(number);
    await form.getByRole('textbox', { name: 'Mobile Number' }).fill(mobile);
    await form.getByRole('button', { name: 'Add the order' }).click();
  };
  await add(orderNo, newPhone());
  await expect(main(page).getByRole('alert')).toContainText('No order has this number');
  await add(orderNo, phone);
  await expect(main(page).getByRole('status')).toContainText('The order is in your account now.');
  await main(page).getByRole('link', { name: orderNo }).click();
  await expect(main(page)).toContainText('so it shows no name, phone or address here');
  await expect(main(page)).not.toContainText('Dhanmondi');
  await expect(main(page)).not.toContainText('Farhana');
});

test('deleting the account signs out and leaves nothing to come back to', async ({ page }) => {
  const email = newEmail();
  const orderNo = await orderAsGuest(page, newPhone());
  await signIn(page, email);
  await expect(main(page).getByRole('link', { name: orderNo })).toBeVisible();
  await main(page).getByText('Delete the account').click();
  await main(page).getByRole('button', { name: 'Delete account' }).click();
  // Without the tick the browser stops it
  await expect(page).toHaveURL(/\/account(\?.*)?$/);
  await main(page).getByRole('checkbox', { name: 'Yes, delete my account' }).check();
  await main(page).getByRole('button', { name: 'Delete account' }).click();
  await expect(page).toHaveURL('/');

  // The order is still this browser's, as any guest's is
  await page.goto(`/order/${orderNo}`);
  await expect(main(page)).toContainText(orderNo);
  await page.context().clearCookies();
  await signIn(page, email);
  await expect(main(page)).toContainText('No orders yet.');
});
