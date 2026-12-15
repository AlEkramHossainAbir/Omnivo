import { expect, test, type Page } from '@playwright/test';

import { expectNoSideScroll } from '../helpers.js';

// Step 29c.4: Bento's home page (docs/step-29c-bento-pages.en.md § 2, CLAUDE.md → Bento design):
// the category rail, the bento grid, the cards' size chips, Add and the stepper, the collection
// rows, "Shop everything" and the promise strip. The mock's Bento shop (data/mock/bento.ts) has
// the hero's highlight, two tiles, no spotlight of its own (so the fallback shows) and no promise
// cards (so the shop's facts show).

const CLASSIC = 'http://127.0.0.1:4331';
const VITAMIN_C = 'Himalaya Brightening Vitamin-C Orange Face Wash';

// What the cart holds, as the shop keeps it on the device (lib/cart.ts)
async function cartLines(page: Page): Promise<{ listingId: string; quantity: number }[]> {
  return page.evaluate(() => {
    const stored = localStorage.getItem('omnivo.shop.cart');
    return stored === null ? [] : (JSON.parse(stored) as { listingId: string; quantity: number }[]);
  });
}

// The spotlight: the grid's card, the first collection's first card when the tenant picked none
function spotlight(page: Page) {
  return page.getByRole('region', { name: 'Offers and picks' }).getByRole('article');
}

test('the rail lists All and the top categories, each a link to its list', async ({ page }) => {
  await page.goto('/');
  const rail = page.getByRole('navigation', { name: 'Categories' });
  await expect(rail.getByRole('link', { name: 'All' })).toHaveAttribute('href', '/c/all');
  // The second name follows the first (data/mock/bento.ts), in Bangla
  const food = rail.getByRole('link', { name: /Food/ });
  await expect(food).toContainText('খাবার');
  await expect(food).toHaveAttribute('href', '/c/food');
  // The home page is no category's page, so no chip is marked
  await expect(rail.locator('[aria-current="page"]')).toHaveCount(0);
});

test('the grid draws the hero, the spotlight and two tiles', async ({ page }) => {
  await page.goto('/');
  const grid = page.getByRole('region', { name: 'Offers and picks' });
  await expect(grid.getByRole('heading', { level: 2 }).first()).toContainText('10% Cash-back');
  // No spotlight of the tenant's own: the first collection's first card, with Bento's own word
  await expect(spotlight(page)).toHaveCount(1);
  await expect(spotlight(page)).toContainText('Best seller');
  await expect(spotlight(page)).toContainText(VITAMIN_C);
  await expect(grid.locator('a[href="/c/tea"]')).toBeVisible();
  await expect(grid.locator('a[href="/c/beverages"]')).toBeVisible();
});

test('a size chip changes the price, the link and what Add puts in the cart', async ({ page }) => {
  await page.goto('/');
  const card = spotlight(page);
  const sizes = card.getByRole('group', { name: `Sizes of ${VITAMIN_C}` });
  await expect(sizes.getByRole('button', { name: '100ml', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );

  await sizes.getByRole('button', { name: '50ml', exact: true }).click();
  await expect(sizes.getByRole('button', { name: '50ml', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(sizes.getByRole('button', { name: '100ml', exact: true })).toHaveAttribute(
    'aria-pressed',
    'false',
  );
  await expect(card.locator('[data-card-price]')).toHaveText('৳85');
  // The 100ml's "৳10 off" pill goes: the 50ml has no sale
  await expect(card.locator('[data-card-off]')).toBeHidden();
  await expect(card.getByRole('link', { name: VITAMIN_C })).toHaveAttribute(
    'href',
    '/p/himalaya-vitamin-c-face-wash-50ml',
  );

  await card.getByRole('button', { name: `Add ${VITAMIN_C} to the basket` }).click();
  expect(await cartLines(page)).toEqual([
    { listingId: 'lst-himalaya-vitamin-c-face-wash-50ml', quantity: 1 },
  ]);
});

test('Add turns into the stepper, and the stepper back into Add at zero', async ({ page }) => {
  await page.goto('/');
  const card = spotlight(page);
  await card.getByRole('button', { name: `Add ${VITAMIN_C} to the basket` }).click();

  const stepper = card.getByRole('group', { name: `${VITAMIN_C} in the basket` });
  const more = stepper.getByRole('button', { name: `One more ${VITAMIN_C}` });
  await expect(stepper).toContainText('1');
  // The focus goes where the hidden Add was, never to the page
  await expect(more).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(stepper).toContainText('2');
  // The same size's card in the collection row shows the same count
  const rowCard = page
    .getByRole('region', { name: 'Refresh with Himalaya' })
    .getByRole('article')
    .first();
  await expect(rowCard.getByRole('group', { name: `${VITAMIN_C} in the basket` })).toContainText(
    '2',
  );

  const less = stepper.getByRole('button', { name: `One less ${VITAMIN_C}` });
  await less.click();
  await less.click();
  const add = card.getByRole('button', { name: `Add ${VITAMIN_C} to the basket` });
  await expect(add).toBeVisible();
  await expect(add).toBeFocused();
  expect(await cartLines(page)).toEqual([]);
});

test('the cards show the cart again after a page change and Back', async ({ page }) => {
  await page.goto('/');
  await spotlight(page)
    .getByRole('button', { name: `Add ${VITAMIN_C} to the basket` })
    .click();
  await page
    .getByRole('navigation', { name: 'Categories' })
    .getByRole('link', { name: 'All' })
    .click();
  await expect(page).toHaveURL('/c/all');
  await page.goBack();
  await expect(page).toHaveURL('/');
  // The server drew Add; the sync after the swap shows the stepper
  await expect(
    spotlight(page).getByRole('group', { name: `${VITAMIN_C} in the basket` }),
  ).toContainText('1');
});

test('an out-of-stock card can’t be added', async ({ page }) => {
  await page.goto('/');
  const card = page.getByRole('article').filter({ hasText: 'Dano Daily Pushti Milk' }).first();
  await expect(card.getByRole('button', { name: 'Out of stock' })).toBeDisabled();
  await expect(card.getByRole('button', { name: /^Add / })).toBeHidden();
});

test('a collection row moves with its arrows', async ({ page }) => {
  await page.goto('/');
  // Five cards: one more than the desktop row shows, so Next is on (a row that fits has both off)
  const row = page.getByRole('region', { name: 'Refresh with Himalaya' });
  const track = row.locator('[data-row-track]');
  expect(await track.evaluate((element) => element.scrollLeft)).toBe(0);
  await expect(row.getByRole('button', { name: 'Previous products' })).toBeDisabled();
  await row.getByRole('button', { name: 'Next products' }).click();
  await expect.poll(() => track.evaluate((element) => element.scrollLeft)).toBeGreaterThan(0);
});

test('Shop everything has the filter chips as links, and the promise strip says the shop’s facts', async ({
  page,
  isMobile,
}) => {
  await page.goto('/');
  const everything = page.getByRole('region', { name: 'Shop everything' });
  await expect(everything.getByRole('link', { name: 'Organic' })).toHaveAttribute(
    'href',
    '/c/all?badge=organic',
  );
  // A computer goes on to the whole list; a phone's grid grows in place (the test below)
  if (!isMobile) {
    await expect(everything.getByRole('link', { name: 'Load more' })).toHaveAttribute(
      'href',
      '/c/all',
    );
  }

  const promises = page.getByRole('region', { name: 'Why shop with us' });
  await expect(promises.getByRole('listitem')).toHaveCount(4);
  await expect(promises).toContainText('Inside Dhaka ৳80 · Outside Dhaka ৳120');
  await expect(promises).toContainText('On orders from ৳1,000');
});

test('the home page fits a phone', async ({ page, isMobile }) => {
  // Step 29c.8: drawn by the bento-phone project (Pixel 7 at 390px)
  test.skip(!isMobile, 'drawn by the bento-phone project');
  await page.goto('/');
  await expect(page.getByRole('region', { name: 'Offers and picks' })).toBeVisible();
  await expectNoSideScroll(page);
});

test('on a phone Shop everything grows as the shopper scrolls, and Back finds it so', async ({
  page,
  isMobile,
}) => {
  test.skip(!isMobile, 'drawn by the bento-phone project');
  await page.goto('/');
  const everything = page.getByRole('region', { name: 'Shop everything' });
  const cards = everything.getByRole('article');
  // The mock's 27 products: five on the page, then 20, then the last two, each one once
  await expect(cards).toHaveCount(5);
  await everything.getByRole('heading', { name: 'Shop everything' }).scrollIntoViewIfNeeded();
  await cards.last().scrollIntoViewIfNeeded();
  await expect.poll(() => cards.count()).toBeGreaterThanOrEqual(25);
  await cards.last().scrollIntoViewIfNeeded();
  await expect(cards).toHaveCount(27);
  const links = await cards
    .locator('[data-card-link]')
    .evaluateAll((all) => all.map((link) => link.getAttribute('href')));
  expect(new Set(links).size).toBe(27);
  await expect(everything.getByRole('link', { name: 'Load more' })).toHaveCount(0);
  await expectNoSideScroll(page);

  await cards.last().locator('[data-card-link]').click();
  await expect(page).toHaveURL(/\/p\//);
  await page.goBack();
  await expect(page).toHaveURL('/');
  await expect(cards).toHaveCount(27);
});

test('a Classic shop’s home page has none of it', async ({ page }) => {
  await page.goto(CLASSIC);
  await expect(page.locator('[data-bento-card]')).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Offers and picks' })).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Why shop with us' })).toHaveCount(0);
});
