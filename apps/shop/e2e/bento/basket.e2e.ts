import { expect, test, type Page } from '@playwright/test';

import { expectNoSideScroll } from '../helpers.js';

// Step 29c.6: Bento's cart bar, cart drawer and checkout sheet (docs/step-29c-bento-pages.en.md
// § 2.3, § 3.3, § 3.4). The shampoo is ৳229 in the mock, and the shop's free delivery starts at
// ৳1,000, so one in the basket is "৳771 more for free delivery".

const SHAMPOO = {
  path: '/p/himalaya-anti-dandruff-shampoo-180ml',
  name: 'Himalaya Anti-Dandruff Soothing & Moisturizing Shampoo',
};

async function addShampoo(page: Page): Promise<void> {
  await page.goto(SHAMPOO.path);
  await page.getByRole('button', { name: 'Add to basket' }).click();
}

function bar(page: Page) {
  return page.locator('bento-cart-bar');
}

// The bar's first line, "2 items · ৳458". Its text, not the bar's: the bar also holds the hidden
// "Free delivery" for when the order reaches it
function barLine(page: Page) {
  return bar(page).locator('p').first();
}

test('the bar shows once the basket has a line, with the server’s amount and the way to free delivery', async ({
  page,
}) => {
  await page.goto(SHAMPOO.path);
  // An empty basket has nothing to open: no bar
  await expect(bar(page)).toBeHidden();

  await page.getByRole('button', { name: 'Add to basket' }).click();
  await expect(bar(page)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Basket, 1 item' })).toBeVisible();
  await expect(barLine(page)).toHaveText('1 item · ৳229');
  await expect(bar(page).getByText('৳771 more for free delivery')).toBeVisible();

  // The count changes at once with the card's stepper; the amount follows the answer
  await page.getByRole('button', { name: /^One more/ }).click();
  await expect(page.getByRole('button', { name: 'Basket, 2 items' })).toBeVisible();
  await expect(barLine(page)).toHaveText('2 items · ৳458');
});

test('the bar is the same element after a click, and stays off the checkout', async ({ page }) => {
  await addShampoo(page);
  await expect(bar(page)).toContainText('৳229');
  // A mark on the element itself: a full load or a new bar would not have it
  await bar(page).evaluate((element) => {
    element.setAttribute('data-test-mark', '1');
  });

  await page
    .getByRole('navigation', { name: 'Categories' })
    .getByRole('link', { name: /^All/ })
    .click();
  await expect(page).toHaveURL('/c/all');
  await expect(bar(page)).toHaveAttribute('data-test-mark', '1');
  await expect(bar(page)).toBeVisible();

  await bar(page).getByRole('link', { name: 'Checkout' }).click();
  await expect(page).toHaveURL('/checkout');
  await expect(bar(page)).toBeHidden();

  // Back to a page a shopper browses: the bar comes back, with no new request needed to draw it
  await page.goBack();
  await expect(page).toHaveURL('/c/all');
  await expect(bar(page)).toBeVisible();
  await expect(barLine(page)).toHaveText('1 item · ৳229');
});

test('the drawer opens from the bar, changes the basket and closes back to the button', async ({
  page,
}) => {
  await addShampoo(page);
  const basket = page.getByRole('button', { name: 'Basket, 1 item' });
  await basket.click();

  const drawer = page.getByRole('dialog', { name: 'Your basket' });
  await expect(drawer).toBeVisible();
  await expect(drawer).toContainText('1 item');
  await expect(drawer).toContainText('Subtotal৳229');
  await expect(drawer).toContainText('৳771 more for free delivery');
  await expect(drawer).toContainText('Delivery is added at checkout');

  await drawer.getByRole('button', { name: `One more ${SHAMPOO.name}` }).click();
  await expect(drawer).toContainText('2 items');
  await expect(drawer).toContainText('Subtotal৳458');

  // At 1 the minus is the delete button
  await drawer.getByRole('button', { name: `One less ${SHAMPOO.name}` }).click();
  await expect(drawer).toContainText('Subtotal৳229');
  await drawer.getByRole('button', { name: `Remove ${SHAMPOO.name}` }).click();
  await expect(drawer).toContainText('Your basket is empty');
  const keepShopping = drawer.getByRole('button', { name: 'Continue shopping' });
  await expect(keepShopping).toBeFocused();
  await keepShopping.click();
  await expect(drawer).toBeHidden();
  // Nothing in the basket: the bar went too
  await expect(bar(page)).toBeHidden();
});

test('Escape closes the drawer and gives the focus back to the basket button', async ({ page }) => {
  await addShampoo(page);
  const basket = page.getByRole('button', { name: 'Basket, 1 item' });
  await basket.click();
  const drawer = page.getByRole('dialog', { name: 'Your basket' });
  await expect(drawer).toContainText('Subtotal৳229');
  await page.keyboard.press('Escape');
  await expect(drawer).toBeHidden();
  await expect(basket).toBeFocused();
});

test('a product link in the drawer swaps the page in behind it, and the drawer closes', async ({
  page,
}) => {
  await addShampoo(page);
  await page.goto('/c/all');
  await page.getByRole('button', { name: 'Basket, 1 item' }).click();
  const drawer = page.getByRole('dialog', { name: 'Your basket' });
  await drawer.getByRole('link', { name: SHAMPOO.name }).click();
  await expect(page).toHaveURL(SHAMPOO.path);
  await expect(drawer).toBeHidden();
});

test('a failed quote says so in the drawer and tries again', async ({ page }) => {
  await addShampoo(page);
  await expect(bar(page)).toContainText('৳229');
  let fail = true;
  await page.route('**/api/cart/quote', (route) =>
    fail ? route.fulfill({ status: 503, body: '' }) : route.continue(),
  );
  await page.getByRole('button', { name: 'Basket, 1 item' }).click();
  const drawer = page.getByRole('dialog', { name: 'Your basket' });
  await expect(drawer.getByRole('alert')).toContainText('The prices did not load');
  fail = false;
  await drawer.getByRole('button', { name: 'Try again' }).click();
  await expect(drawer).toContainText('Subtotal৳229');
});

test('the checkout sheet takes a number after +880 and goes to the phone code', async ({
  page,
}) => {
  await addShampoo(page);
  // Two: the mock shop's orders start at ৳300
  await page.getByRole('button', { name: /^One more/ }).click();
  await bar(page).getByRole('link', { name: 'Checkout' }).click();
  await expect(page).toHaveURL('/checkout');
  const main = page.getByRole('main');
  await expect(main.getByRole('heading', { level: 1, name: 'Checkout' })).toBeVisible();
  // The form is inert until its island runs (as Classic's): fill() before then would be lost
  await expect(main.locator('form')).not.toHaveAttribute('inert');

  await expect(main).toContainText(SHAMPOO.name);
  await main.getByRole('textbox', { name: 'Your name' }).fill('Nusrat Jahan');
  // Typed after the box's +880, without the first 0
  await main.getByRole('textbox', { name: 'Mobile number' }).fill('1786120356');
  await main.getByRole('textbox', { name: 'Delivery address' }).fill('House 12, Road 5, Dhanmondi');
  await main.getByRole('radio', { name: /Inside Dhaka/ }).check();
  await expect(main).toContainText('Delivery৳80');
  await expect(main).toContainText('Total৳538');
  const place = main.getByRole('button', { name: 'Place order ৳538' });
  // The terms first (Classic's rule)
  await expect(place).toBeDisabled();
  await main
    .getByRole('checkbox', { name: 'I agree with the Terms and Conditions' })
    .press('Space');
  await expect(place).toBeEnabled();
  await expectNoSideScroll(page);
  // No delivery time yet (the mock Bento shop has them, 29d.6): refused on the spot, and the focus
  // goes to the first time, so a keyboard shopper lands where the fix is
  await place.click();
  const times = main.getByRole('group', { name: 'Tomorrow' });
  await expect(main).toContainText('Pick a delivery time.');
  await expect(main.locator('input[name="deliverySlot"]').first()).toBeFocused();
  await times.getByRole('radio', { name: /^10:00/ }).check();
  await expect(main).not.toContainText('Pick a delivery time.');
  await place.click();

  await expect(page).toHaveURL('/checkout/verify');
  await expect(page.getByRole('main')).toContainText('+880 17•• ••• 356');
});

test('the checkout’s stepper changes the basket, and the last line empties it', async ({
  page,
}) => {
  await addShampoo(page);
  await page.goto('/checkout');
  const main = page.getByRole('main');
  await expect(main.locator('form')).not.toHaveAttribute('inert');
  await main.getByRole('button', { name: `One more ${SHAMPOO.name}` }).click();
  await expect(main).toContainText('Subtotal৳458');
  await main.getByRole('button', { name: `One less ${SHAMPOO.name}` }).click();
  await expect(main).toContainText('Subtotal৳229');
  await main.getByRole('button', { name: `Remove ${SHAMPOO.name}` }).click();
  await expect(main.getByRole('heading', { name: 'Your basket is empty' })).toBeVisible();
});

test.describe('on a phone', () => {
  // Step 29c.8: the bento-phone project (Pixel 7 at 390px) draws these; the desktop one skips them
  test.skip(({ isMobile }) => !isMobile, 'drawn by the bento-phone project');

  test('the bar, the drawer and the checkout fit the screen', async ({ page }) => {
    await addShampoo(page);
    await expect(bar(page)).toContainText('৳229');
    await expectNoSideScroll(page);
    const box = await bar(page).boundingBox();
    // The screen minus 12px on each side
    expect(box?.width).toBe(366);

    await page.getByRole('button', { name: 'Basket, 1 item' }).click();
    const drawer = page.getByRole('dialog', { name: 'Your basket' });
    await expect(drawer).toContainText('Subtotal৳229');
    // Close to 390, not equal: the drawer's entrance (translate) can leave a sub-pixel width
    expect((await drawer.boundingBox())?.width).toBeCloseTo(390, 0);
    await drawer.getByRole('link', { name: 'Checkout' }).click();

    await expect(page).toHaveURL('/checkout');
    await expect(page.getByRole('main').locator('form')).not.toHaveAttribute('inert');
    await expectNoSideScroll(page);
  });
});

// The mock has two of this one (Classic's test is in e2e/shopping.e2e.ts)
test('the steppers stop at the stock, and too many comes back down', async ({ page }) => {
  await page.goto('/p/tresemme-hair-fall-defense-1ltr');
  await page.getByRole('button', { name: 'Add to basket' }).click();
  // The card's stepper does not know the stock
  const main = page.getByRole('main');
  await main
    .getByRole('button', { name: /^One more/ })
    .first()
    .click();
  await main
    .getByRole('button', { name: /^One more/ })
    .first()
    .click();
  await page.getByRole('button', { name: 'Basket, 3 items' }).click();

  const drawer = page.getByRole('dialog', { name: 'Your basket' });
  await expect(drawer).toContainText('Only 2 in stock: lower the quantity to order');
  await drawer.getByRole('button', { name: /^One less/ }).click();
  await expect(drawer).toContainText('2 items');
  await expect(drawer).not.toContainText('lower the quantity');
  await expect(drawer.getByRole('button', { name: /^One more/ })).toBeDisabled();

  await page.goto('/checkout');
  await expect(main.locator('form')).not.toHaveAttribute('inert');
  await expect(main).toContainText('Only 2 in stock');
  await expect(main.getByRole('button', { name: /^One more/ })).toBeDisabled();
  await main.getByRole('button', { name: /^One less/ }).click();
  await expect(main).not.toContainText('in stock');
  await expect(main.getByRole('button', { name: /^One more/ })).toBeEnabled();
});
