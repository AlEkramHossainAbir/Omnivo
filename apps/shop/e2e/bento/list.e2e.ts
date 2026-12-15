import { expect, test, type Page } from '@playwright/test';

import { expectNoSideScroll } from '../helpers.js';

// Step 29c.5: Bento's list page (docs/step-29c-bento-pages.en.md § 3.1 and § 1.8): the rail, the
// title and its trail, the sub-categories, the filter chips that keep the place and the focus,
// "Load more" in place (fetched ahead), Back that finds the cards "Load more" added, and the empty
// states. The mock's Bento shop groups by product: /c/all has 27 cards, 20 then 7.

const ALL_CARDS = 27;
const PAGE_SIZE = 20;

// A value on `window` that a full page load would wipe out. A swap keeps the same window
async function markWindow(page: Page): Promise<void> {
  await page.evaluate(() => {
    Object.assign(window, { bentoMarker: 1 });
  });
}

async function windowKept(page: Page): Promise<boolean> {
  return page.evaluate(() => 'bentoMarker' in window);
}

function cards(page: Page) {
  return page.getByRole('main').getByRole('article');
}

function loadMore(page: Page) {
  return page.getByRole('main').getByRole('link', { name: 'Load more' });
}

test('a sub-category marks its top category on the rail and has a trail', async ({ page }) => {
  await page.goto('/c/skin-care');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Skin care');
  const rail = page.getByRole('navigation', { name: 'Categories' });
  await expect(rail.getByRole('link', { name: /Cosmetics/ })).toHaveAttribute(
    'aria-current',
    'page',
  );
  const trail = page.getByRole('navigation', { name: 'Where you are' });
  await expect(trail.getByRole('link', { name: 'All' })).toHaveAttribute('href', '/c/all');
  await expect(trail.getByRole('link', { name: 'Cosmetics' })).toHaveAttribute(
    'href',
    '/c/cosmetics',
  );
  await expect(trail.locator('[aria-current="page"]')).toHaveText('Skin care');
  // A leaf has no kinds of its own
  await expect(page.getByRole('navigation', { name: /^Kinds of/ })).toHaveCount(0);
});

test('a top category shows its second name and its kinds, and a kind opens without a load', async ({
  page,
}) => {
  await page.goto('/c/cosmetics');
  // The second name after the name, in Bangla (data/mock/bento.ts)
  await expect(page.getByRole('heading', { level: 1 })).toContainText('প্রসাধনী');
  // A top category's way up is the rail: no trail
  await expect(page.getByRole('navigation', { name: 'Where you are' })).toHaveCount(0);
  const kinds = page.getByRole('navigation', { name: 'Kinds of Cosmetics' });
  await expect(kinds.getByRole('link', { name: 'All of Cosmetics' })).toHaveAttribute(
    'aria-current',
    'page',
  );
  await markWindow(page);
  await kinds.getByRole('link', { name: 'Hair care' }).click();
  await expect(page).toHaveURL('/c/hair-care');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Hair care');
  expect(await windowKept(page)).toBe(true);
});

test('a filter chip swaps the list, keeps the row in view and the focus on the chip', async ({
  page,
}) => {
  await page.goto('/c/all');
  await markWindow(page);
  const filters = page.getByRole('navigation', { name: 'Filter the products' });
  await filters.getByRole('link', { name: 'Offer' }).click();

  await expect(page).toHaveURL('/c/all?offer=1#bento-filters');
  expect(await windowKept(page)).toBe(true);
  // The chip that is on says so, and has the focus again after the swap
  const offer = filters.getByRole('link', { name: 'Offer, on' });
  await expect(offer).toBeFocused();
  // The row is at the top of the screen, under the sticky header (shorter on a phone), not
  // scrolled away. Whole pixels: the header's height has a fraction on a phone
  const box = await filters.boundingBox();
  const header = await page.locator('bento-header').boundingBox();
  const headerEnd = Math.floor((header?.y ?? 0) + (header?.height ?? 0));
  expect(Math.ceil(box?.y ?? 0)).toBeGreaterThanOrEqual(headerEnd);
  expect(box?.y).toBeLessThan(200);
  // Every card on the list has a sale
  for (const card of await cards(page).all()) await expect(card).toContainText('off');

  // Sort is a menu; the focus goes back to its button
  await filters.getByRole('button', { name: 'Sort', exact: true }).click();
  await page.getByRole('link', { name: 'Price: low to high' }).click();
  await expect(page).toHaveURL('/c/all?sort=price_asc&offer=1#bento-filters');
  await expect(filters.getByRole('button', { name: 'Sort', exact: true })).toBeFocused();
  expect(await windowKept(page)).toBe(true);
});

test('"Load more" is fetched ahead and adds the cards in place', async ({ page, isMobile }) => {
  // On a phone the scroll loads them before any click: the tests in "on a phone" below
  test.skip(isMobile, 'desktop only');
  await page.goto('/c/all');
  await expect(cards(page)).toHaveCount(PAGE_SIZE);
  await markWindow(page);

  // Coming near the screen fetches the next cards before any click (spec § 1.5, D11)
  const ahead = page.waitForRequest((request) => request.url().includes('/c/all/more?cursor='));
  await loadMore(page).scrollIntoViewIfNeeded();
  await ahead;

  await loadMore(page).click();
  await expect(cards(page)).toHaveCount(ALL_CARDS);
  expect(await windowKept(page)).toBe(true);
  await expect(page).toHaveURL('/c/all');
  // The last page: the button goes, the focus moves to the first new card, the count is said
  await expect(loadMore(page)).toHaveCount(0);
  await expect(cards(page).nth(PAGE_SIZE).locator('[data-card-link]')).toBeFocused();
  await expect(page.locator('[data-listing-status]')).toHaveText(
    `${String(ALL_CARDS - PAGE_SIZE)} more products`,
  );
});

test('Back from a product finds the cards "Load more" added, at the same place', async ({
  page,
  isMobile,
}) => {
  await page.goto('/c/all');
  if (isMobile) await cards(page).last().scrollIntoViewIfNeeded();
  else await loadMore(page).click();
  await expect(cards(page)).toHaveCount(ALL_CARDS);
  await markWindow(page);

  const card = cards(page).nth(ALL_CARDS - 2);
  await card.scrollIntoViewIfNeeded();
  // The scroll place at the click itself, which is what the router keeps for Back. Not read before
  // the click: while the new cards still rise in (markArrived()), Playwright waits for the card to
  // be stable and may scroll again before it clicks, and the test would then compare an old place
  await page.evaluate(() => {
    document.addEventListener(
      'click',
      () => {
        Object.assign(window, { bentoClickY: window.scrollY });
      },
      { capture: true, once: true },
    );
  });
  await card.locator('[data-card-link]').click();
  await expect(page).toHaveURL(/\/p\//);

  await page.goBack();
  await expect(page).toHaveURL('/c/all');
  await expect(cards(page)).toHaveCount(ALL_CARDS);
  expect(await windowKept(page)).toBe(true);
  // The same window after the swap, so the place kept at the click is still there
  const clickY = await page.evaluate(() => {
    const y: unknown = Reflect.get(window, 'bentoClickY');
    return typeof y === 'number' ? y : Number.NaN;
  });
  // The router put the scroll place back, which it can only do on a page that is long enough
  expect(Math.abs((await page.evaluate(() => window.scrollY)) - clickY)).toBeLessThan(4);

  // A new visit to the list (not Back) starts from its first page
  await page
    .getByRole('navigation', { name: 'Categories' })
    .getByRole('link', { name: 'All' })
    .click();
  await expect(cards(page)).toHaveCount(PAGE_SIZE);
});

test('the empty states say why and offer the way out', async ({ page }) => {
  await page.goto('/c/all?min=999999');
  await expect(page.getByRole('heading', { name: 'Nothing matches these filters' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Clear the filters' })).toHaveAttribute(
    'href',
    '/c/all',
  );

  await page.goto('/search?q=zzqx');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Results for “zzqx”');
  await expect(page.getByRole('heading', { name: 'Nothing found for “zzqx”' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'See all products' })).toHaveAttribute(
    'href',
    '/c/all',
  );
  // A search across every category marks no chip on the rail
  await expect(
    page.getByRole('navigation', { name: 'Categories' }).locator('[aria-current="page"]'),
  ).toHaveCount(0);
});

test('a Classic shop’s list has none of it', async ({ page }) => {
  await page.goto('http://127.0.0.1:4331/c/all');
  await expect(page.getByRole('navigation', { name: 'Categories' })).toHaveCount(0);
  await expect(page.locator('a[data-bento-more]')).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Load More' })).toBeVisible();
});

test.describe('on a phone', () => {
  // Step 29c.8: the bento-phone project (Pixel 7 at 390px) draws these; the desktop one skips them
  test.skip(({ isMobile }) => !isMobile, 'drawn by the bento-phone project');

  test('the list loads as the shopper scrolls, with one request and the focus not moved', async ({
    page,
  }) => {
    let asked = 0;
    page.on('request', (request) => {
      if (request.url().includes('/c/all/more')) asked += 1;
    });
    await page.goto('/c/all');
    await expect(cards(page)).toHaveCount(PAGE_SIZE);
    await markWindow(page);
    await cards(page).last().scrollIntoViewIfNeeded();
    await expect(cards(page)).toHaveCount(ALL_CARDS);
    await expect(loadMore(page)).toHaveCount(0);
    // The prefetch leaves the button alone while the scroll loads it
    expect(asked).toBe(1);
    expect(await windowKept(page)).toBe(true);
    await expect(page).toHaveURL('/c/all');
    await expect(page.locator('[data-listing-status]')).toHaveText(
      `${String(ALL_CARDS - PAGE_SIZE)} more products`,
    );
    const focused = cards(page).locator(':focus');
    await expect(focused).toHaveCount(0);
  });

  test('the scroll loads three times, then the button waits for a press', async ({ page }) => {
    // Every load answers with the list's first page, which always has a next one: no end
    await page.route('**/c/all/more?*', async (route) => {
      const url = new URL('/c/all/more', page.url()).href;
      await route.fulfill({ response: await route.fetch({ url }) });
    });
    await page.goto('/c/all');
    for (const count of [40, 60, 80]) {
      await cards(page).last().scrollIntoViewIfNeeded();
      await expect(cards(page)).toHaveCount(count);
    }
    await loadMore(page).scrollIntoViewIfNeeded();
    await page.waitForTimeout(500);
    await expect(cards(page)).toHaveCount(80);
    await loadMore(page).click();
    await expect(cards(page)).toHaveCount(100);
  });

  test('a load that fails while scrolling keeps the page and gives the button back', async ({
    page,
  }) => {
    let fail = true;
    let asked = 0;
    await page.route('**/c/all/more?*', async (route) => {
      asked += 1;
      if (fail) await route.fulfill({ status: 503, body: '' });
      else await route.continue();
    });
    await page.goto('/c/all');
    await markWindow(page);
    await cards(page).last().scrollIntoViewIfNeeded();
    await expect.poll(() => asked).toBe(1);
    await expect(loadMore(page)).not.toHaveAttribute('aria-busy', 'true');
    await expect(cards(page)).toHaveCount(PAGE_SIZE);
    fail = false;
    await loadMore(page).click();
    await expect(cards(page)).toHaveCount(ALL_CARDS);
    expect(await windowKept(page)).toBe(true);
  });

  test('cards that come after the shopper opened a product are dropped', async ({ page }) => {
    let release = (): void => undefined;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route('**/c/all/more?*', async (route) => {
      await held;
      await route.continue();
    });
    await page.goto('/c/all');
    const asked = page.waitForRequest((request) => request.url().includes('/c/all/more'));
    await cards(page).last().scrollIntoViewIfNeeded();
    await asked;
    await cards(page).last().locator('[data-card-link]').click();
    await expect(page).toHaveURL(/\/p\//);
    await expect(page.locator('[data-listing-grid]')).toHaveCount(0);
    const answered = page.waitForResponse((response) => response.url().includes('/c/all/more'));
    release();
    await answered;
    await page.waitForTimeout(200);
    // Still on the product, and nothing kept under the product's address
    await expect(page).toHaveURL(/\/p\//);
    expect(await page.evaluate(() => sessionStorage.getItem('omnivo.shop.bento.lists'))).toBeNull();
  });

  test('the list has two cards a row and never scrolls sideways', async ({ page }) => {
    await page.goto('/c/all');
    const first = await cards(page).nth(0).boundingBox();
    const second = await cards(page).nth(1).boundingBox();
    expect(first?.y).toBe(second?.y);
    await expectNoSideScroll(page);
    await page.goto('/c/cosmetics');
    await expectNoSideScroll(page);
  });
});
