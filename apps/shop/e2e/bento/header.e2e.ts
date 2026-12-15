import { expect, test, type Page } from '@playwright/test';

import { expectNoSideScroll } from '../helpers.js';

// Step 29d.8: Bento's header from 29d.7 (the guide's § 10.3–10.5): the delivery area, the language
// switch and the saved items, and the /saved page. The mock Bento shop has every feature on
// (mock-source.ts: the switch follows designHas), two zones (Inside Dhaka ৳80, Outside Dhaka ৳120)
// and free delivery from ৳1,000.

const SHAMPOO = {
  path: '/p/himalaya-anti-dandruff-shampoo-180ml',
  name: 'Himalaya Anti-Dandruff Soothing & Moisturizing Shampoo',
};
const ZONE_COOKIE = 'omnivo_shop_zone';
const SAVED_KEY = 'omnivo.shop.saved';

function header(page: Page) {
  return page.locator('bento-header');
}

function shampooCard(page: Page) {
  return page.locator('[data-bento-card]').filter({ hasText: SHAMPOO.name }).first();
}

async function cookieValue(page: Page, name: string): Promise<string | undefined> {
  const cookies = await page.context().cookies();
  return cookies.find((cookie) => cookie.name === name)?.value;
}

test.describe('delivery area', () => {
  // The button is drawn from md up: on a phone the zone is picked in the checkout (29d.7)
  test.skip(({ isMobile }) => isMobile, 'the area button is desktop only');

  test('a picked zone is kept in a cookie, prices the bar with delivery and starts the checkout', async ({
    page,
  }) => {
    await page.goto(SHAMPOO.path);
    const area = header(page).getByRole('button', { name: 'Delivery area' });
    // E9: nothing is picked before the shopper picks
    await expect(area).toHaveText('Delivery area');

    await area.click();
    const menu = page.locator('#bento-area-menu');
    await expect(menu).toBeVisible();
    await menu.getByRole('button', { name: 'Inside Dhaka · ৳80' }).click();
    await expect(menu).toBeHidden();
    // The menu is gone, so the focus is back on the button, which now names the zone
    const picked = header(page).getByRole('button', { name: 'Delivery area: Inside Dhaka' });
    await expect(picked).toBeFocused();
    await expect(picked).toHaveText('Inside Dhaka');
    expect(await cookieValue(page, ZONE_COOKIE)).toBe('inside_dhaka');

    // The bar's amount is what the shopper pays: ৳229 + ৳80
    await page.getByRole('button', { name: 'Add to basket' }).click();
    await expect(page.locator('bento-cart-bar')).toContainText('৳309 with delivery');

    // The checkout is drawn by the server, which reads the cookie: the zone is already picked
    await page.locator('bento-cart-bar').getByRole('link', { name: 'Checkout' }).click();
    await expect(page).toHaveURL('/checkout');
    const main = page.getByRole('main');
    await expect(main.locator('form')).not.toHaveAttribute('inert');
    await expect(main.getByRole('radio', { name: /Inside Dhaka/ })).toBeChecked();

    // A full load draws the header from the cookie too
    await page.goto('/c/all');
    await expect(
      header(page).getByRole('button', { name: 'Delivery area: Inside Dhaka' }),
    ).toHaveText('Inside Dhaka');
    await area.click();
    await expect(
      page.locator('#bento-area-menu').getByRole('button', { name: 'Inside Dhaka · ৳80' }),
    ).toHaveAttribute('aria-pressed', 'true');
  });

  test('a cookie that names no zone of the shop picks nothing', async ({ page }) => {
    await page.goto(SHAMPOO.path);
    // A zone the tenant deleted since, or a hand-edited cookie (decision E9)
    await page.context().addCookies([{ name: ZONE_COOKIE, value: 'old-zone', url: page.url() }]);
    await page.reload();
    await expect(header(page).getByRole('button', { name: 'Delivery area' })).toHaveText(
      'Delivery area',
    );

    // No charge in the bar: the items alone
    await page.getByRole('button', { name: 'Add to basket' }).click();
    const bar = page.locator('bento-cart-bar');
    await expect(bar.locator('p').first()).toHaveText('1 item · ৳229');
    await expect(bar).not.toContainText('with delivery');

    await bar.getByRole('link', { name: 'Checkout' }).click();
    const main = page.getByRole('main');
    await expect(main.locator('form')).not.toHaveAttribute('inert');
    await expect(main.getByRole('radio', { name: /Inside Dhaka/ })).not.toBeChecked();
    await expect(main.getByRole('radio', { name: /Outside Dhaka/ })).not.toBeChecked();
  });
});

test('the language button reloads the page on screen in the other language, and back', async ({
  page,
}) => {
  await page.goto('/c/all');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');

  // To a product with the router first: the header is persisted, so the page it returns to must
  // be the one on screen, not the one the header was drawn on
  await shampooCard(page).getByRole('link', { name: SHAMPOO.name }).click();
  await expect(page).toHaveURL(SHAMPOO.path);

  const toBangla = header(page).getByRole('button', { name: 'Read this shop in Bangla' });
  await expect(toBangla).toHaveText('বাংলা');
  await toBangla.click();
  await expect(page).toHaveURL(SHAMPOO.path);
  await expect(page.locator('html')).toHaveAttribute('lang', 'bn');
  // The persisted parts are drawn again in the new language: the full load (decision E7)
  const toEnglish = header(page).getByRole('button', { name: 'দোকানটি ইংরেজিতে পড়ুন' });
  await expect(toEnglish).toHaveText('English');
  await expect(header(page).getByRole('link', { name: 'সেভ করা পণ্য' })).toBeVisible();
  // The cookie is the server's (httpOnly): the browser's script never reads it
  const cookies = await page.context().cookies();
  const language = cookies.find((cookie) => cookie.name === 'omnivo_shop_lang');
  expect(language?.value).toBe('bn');
  expect(language?.httpOnly).toBe(true);

  // A page opened later in the visit is in Bangla too
  await page.goto('/c/all');
  await expect(page.locator('html')).toHaveAttribute('lang', 'bn');

  await toEnglish.click();
  await expect(page).toHaveURL('/c/all');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(
    header(page).getByRole('button', { name: 'Read this shop in Bangla' }),
  ).toBeVisible();
  await expectNoSideScroll(page);
});

test('a heart saves the card, the header counts it, and /saved shows it until it is taken out', async ({
  page,
}) => {
  await page.goto('/c/all');
  const savedLink = header(page).getByRole('link', { name: 'Saved items' });
  await expect(savedLink).toBeVisible();
  const badge = header(page).locator('[data-saved-count]');
  await expect(badge).toBeHidden();

  const heart = shampooCard(page).getByRole('button', { name: `Save ${SHAMPOO.name}` });
  await expect(heart).toHaveAttribute('aria-pressed', 'false');
  await heart.click();
  await expect(heart).toHaveAttribute('aria-pressed', 'true');
  await expect(badge).toHaveText('1');
  await expect(header(page).getByRole('link', { name: 'Saved items, 1 saved' })).toBeVisible();
  // A heart is not the card's link: the page stays
  await expect(page).toHaveURL('/c/all');

  // To /saved with the router: the page's element asks for the cards each time it connects
  await header(page).getByRole('link', { name: 'Saved items, 1 saved' }).click();
  await expect(page).toHaveURL('/saved');
  await expect(page.getByRole('heading', { level: 1, name: 'Saved items' })).toBeVisible();
  const card = shampooCard(page);
  await expect(card).toBeVisible();
  await expect(card.getByRole('button', { name: `Save ${SHAMPOO.name}` })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expectNoSideScroll(page);

  // Taken out here: the card goes, the last one leaves the empty state, and the count goes
  await card.getByRole('button', { name: `Save ${SHAMPOO.name}` }).click();
  await expect(page.locator('[data-bento-card]')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Nothing saved yet' })).toBeVisible();
  await expect(badge).toBeHidden();
  await expect(header(page).getByRole('link', { name: 'Saved items' })).toBeVisible();
});

test('/saved drops an id the shop no longer shows, and keeps nothing for a search engine', async ({
  page,
}) => {
  // The shampoo's listing id, from its card, then a list with an id the shop does not have (a
  // listing taken out of the shop since it was saved) in front of it
  await page.goto('/c/all');
  const listingId = await shampooCard(page).getAttribute('data-listing');
  expect(listingId).not.toBeNull();
  await page.evaluate(
    ([key, ids]) => {
      localStorage.setItem(key, JSON.stringify(ids));
    },
    [SAVED_KEY, ['gone-listing', listingId ?? '']] as const,
  );

  const response = await page.goto('/saved');
  expect(response?.headers()['x-robots-tag']).toBe('noindex');
  await expect(page.locator('[data-bento-card]')).toHaveCount(1);
  await expect(shampooCard(page)).toBeVisible();
  // The missing id left the device, so the header counts the one card on screen
  await expect(header(page).locator('[data-saved-count]')).toHaveText('1');
  const stored = await page.evaluate((key) => localStorage.getItem(key), SAVED_KEY);
  expect(JSON.parse(stored ?? '[]')).toEqual([listingId]);
});

test('/saved with nothing saved is the empty state, and its cards route is POST only', async ({
  page,
  request,
}) => {
  await page.goto('/saved');
  await expect(page.getByRole('heading', { name: 'Nothing saved yet' })).toBeVisible();
  await page.getByRole('link', { name: 'Shop everything' }).click();
  await expect(page).toHaveURL('/c/all');

  // The partial takes the ids in a POST body only, and refuses what is not the contract's shape
  expect((await request.get('/saved/cards')).status()).toBe(405);
  const bad = await request.post('/saved/cards', {
    data: { ids: 'not a list' },
    headers: { Origin: new URL(page.url()).origin },
  });
  expect(bad.status()).toBe(400);
});

// Step 35a: accounts are off until the owner turns them on, and then nothing of them is in the shop
test('a shop without accounts has no account button and no account page', async ({ page }) => {
  await page.goto('/');
  await expect(header(page).getByRole('link', { name: 'Account' })).toHaveCount(0);
  for (const path of ['/account', '/account/sign-in', '/account/orders/W-000123']) {
    const response = await page.goto(path);
    expect(response?.status(), path).toBe(404);
  }
});
