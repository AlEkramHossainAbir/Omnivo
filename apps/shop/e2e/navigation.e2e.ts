import { expect, test, type Page } from '@playwright/test';

// Step 38: fast navigation on Classic (docs/step-38-classic-fast-nav.en.md). A shopper's way through
// the shop with no page load, the prefetch used by the click, and the three places Classic's own
// scripts broke under the router: the cart drawer's stepper, a product row's arrows and Back to a
// list after Load More. It runs at 1440px and at 390px, except where it says why not.

const SHAMPOO = {
  slug: 'himalaya-anti-dandruff-shampoo-180ml',
  name: 'Himalaya Anti-Dandruff Soothing & Moisturizing Shampoo',
};

// A value on `window` that a full page load would wipe out. A swap keeps the same window
async function markWindow(page: Page): Promise<void> {
  await page.evaluate(() => {
    Object.assign(window, { classicMarker: 1 });
  });
}

async function windowKept(page: Page): Promise<boolean> {
  return page.evaluate(() => 'classicMarker' in window);
}

function cards(page: Page) {
  return page.getByRole('main').getByRole('article');
}

// The category drawer's "All Products": a link every Classic page reaches from the header
async function openAllProducts(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Categories', exact: true }).click();
  await page
    .getByRole('dialog', { name: 'Categories' })
    .getByRole('link', { name: 'All Products' })
    .click();
  await expect(page).toHaveURL('/c/all');
}

test('a shopper’s way through the shop never loads a page, Back and Forward included', async ({
  page,
}) => {
  await page.goto('/');
  await markWindow(page);
  const header = await page.locator('[data-shop-header]').elementHandle();

  await openAllProducts(page);
  // The drawer was drawn again with the new page (P1): closed, with All Products marked
  await expect(page.getByRole('dialog', { name: 'Categories' })).toBeHidden();

  const link = cards(page).first().getByRole('link');
  const href = (await link.getAttribute('href')) ?? '';
  await link.click();
  await expect(page).toHaveURL(href);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

  await page.goBack();
  await expect(page).toHaveURL('/c/all');
  await page.goForward();
  await expect(page).toHaveURL(href);

  // The same window all the way, and the same header element (persisted, never drawn again)
  expect(await windowKept(page)).toBe(true);
  expect(
    await page.evaluate((old) => old === document.querySelector('[data-shop-header]'), header),
  ).toBe(true);
});

test('a page fetched ahead is used by the click', async ({ page, isMobile }) => {
  // On a phone the fetch starts at the touch itself; the desktop project checks the hover
  test.skip(isMobile, 'hover prefetch is for a mouse');
  await page.goto('/c/all');
  const link = cards(page).first().getByRole('link');
  const href = (await link.getAttribute('href')) ?? '';
  // Chrome's own record of each answer for the product's address: from the network or from the
  // prefetch cache (Playwright's events do not say)
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Network.enable');
  const answers: boolean[] = [];
  cdp.on('Network.responseReceived', (event) => {
    if (new URL(event.response.url).pathname === href) {
      answers.push(event.response.fromPrefetchCache ?? false);
    }
  });
  const fetched = page.waitForResponse((response) => new URL(response.url()).pathname === href);
  await link.hover();
  await (await fetched).finished();
  await link.click();
  await expect(page).toHaveURL(href);
  // The prefetch's answer from the server, then the click's from the prefetch cache. Without
  // fast_navigation (P5) both came from the server
  expect(answers).toEqual([false, true]);
});

test('the cart drawer adds one piece per press after the page changed', async ({ page }) => {
  await page.goto(`/p/${SHAMPOO.slug}`);
  await page.getByRole('button', { name: 'Add to cart', exact: true }).click();
  // Two swaps: the persisted drawer is moved twice. Before § 5.3 each move added its listeners again
  await openAllProducts(page);
  await cards(page).first().getByRole('link').click();
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

  await page.getByRole('button', { name: 'Cart, 1 item' }).click();
  const drawer = page.getByRole('dialog', { name: 'Your Cart' });
  await drawer.getByRole('button', { name: `One more ${SHAMPOO.name}` }).click();
  await expect(drawer.getByRole('textbox', { name: `How many ${SHAMPOO.name}` })).toHaveValue('2');

  // Checkout from the drawer swaps the checkout in, and the drawer closes behind it
  await drawer.getByRole('link', { name: 'Checkout' }).click();
  await expect(page).toHaveURL('/checkout');
  await expect(drawer).toBeHidden();
});

test('a product row’s arrows work on a page the router swapped in', async ({ page, isMobile }) => {
  // The mock's rows have 5 cards, which all fit at 1440px (the arrows are disabled there). At 1024px
  // (lg: 4 cards) they do not, so Next has somewhere to go
  if (!isMobile) await page.setViewportSize({ width: 1024, height: 900 });
  // Start on a page with rows, so the row's script has run once before the swap. The router never
  // runs a script a second time: started on /c/all (no row), the old top-level loop ran for the
  // first time on the swapped-in home page and this test passed with it (§ 16.4)
  await page.goto('/');
  await openAllProducts(page);
  await page.getByRole('link', { name: / home$/ }).click();
  await expect(page).toHaveURL('/');
  // The first row of the home page, on its second visit. Before § 6.1 its arrows had no listener
  const next = page.getByRole('button', { name: 'Next products' }).first();
  const previous = page.getByRole('button', { name: 'Previous products' }).first();
  await expect(previous).toBeDisabled();
  await next.click();
  await expect(previous).toBeEnabled();
});

test('Back to a list keeps the cards Load More added', async ({ page }, testInfo) => {
  // On a phone the cards come by themselves as the shopper scrolls; the click is the desktop's
  test.skip(testInfo.project.name === 'phone', 'desktop only');
  await page.goto('/c/all');
  await expect(cards(page)).toHaveCount(20);
  await page.getByRole('link', { name: 'Load More' }).click();
  await expect(cards(page)).toHaveCount(40);

  const link = cards(page).nth(30).getByRole('link');
  const href = (await link.getAttribute('href')) ?? '';
  await link.click();
  await expect(page).toHaveURL(href);

  await page.goBack();
  await expect(page).toHaveURL('/c/all');
  await expect(cards(page)).toHaveCount(40);
  // Load More points at the page after the 40, not at the second page again
  await page.getByRole('link', { name: 'Load More' }).click();
  await expect(cards(page)).toHaveCount(60);
});

test('the phone’s search row closes once the results are in', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'the search row is the phone’s');
  await page.goto('/');
  await page.getByRole('button', { name: 'Open search' }).click();
  await page.getByRole('searchbox', { name: 'Search the shop' }).fill('neem');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL('/search?q=neem');
  await expect(page.getByRole('button', { name: 'Close search' })).toBeHidden();
  // The persisted header keeps the words (P2): the row, opened again, still holds them
  await page.getByRole('button', { name: 'Open search' }).click();
  await expect(page.getByRole('searchbox', { name: 'Search the shop' })).toHaveValue('neem');
});
