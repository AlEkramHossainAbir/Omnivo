import { expect, test, type Page } from '@playwright/test';

// Step 29c.8: fast navigation as a whole (docs/step-29c-bento-pages.en.md § 7). The other Bento
// files check one page each; this one walks a shopper's way through the shop and checks what the
// router promises: no page load anywhere on the way (Back and Forward too), a prefetched page that
// paints at once, a cart bar that never redraws, and no view-transition motion under reduced
// motion. It runs in both Bento projects (1440px and 390px), except where it says why not.

const SPRITE_250 = '/p/sprite-cold-drink-250ml';
const SPRITE_500 = '/p/sprite-cold-drink-500ml';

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

function rail(page: Page) {
  return page.getByRole('navigation', { name: 'Categories' });
}

// The most view-transition animations running at once, from now until `ms` later. The browser
// names them by their pseudo-element (::view-transition-group(photo-…), …-old(root), …). A loop of
// animation frames sees every one, however short; the result is read with `seenTransitions()`
async function watchTransitions(page: Page, ms: number): Promise<void> {
  await page.evaluate((span) => {
    const until = performance.now() + span;
    const state = { most: 0 };
    Object.assign(window, { bentoTransitions: state });
    const tick = (): void => {
      const running = document.getAnimations().filter((animation) => {
        const effect = animation.effect;
        return (
          effect instanceof KeyframeEffect &&
          (effect.pseudoElement ?? '').startsWith('::view-transition')
        );
      }).length;
      state.most = Math.max(state.most, running);
      if (performance.now() < until) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }, ms);
}

async function seenTransitions(page: Page): Promise<number> {
  return page.evaluate(() => {
    const state: unknown = Reflect.get(window, 'bentoTransitions');
    return typeof state === 'object' && state !== null && 'most' in state ? Number(state.most) : -1;
  });
}

test('a shopper’s way through the shop never loads a page, Back and Forward included', async ({
  page,
}) => {
  await page.goto('/');
  await markWindow(page);

  // A rail chip
  await rail(page)
    .getByRole('link', { name: /^Beverages/ })
    .click();
  await expect(page).toHaveURL('/c/beverages');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Beverages');

  // A filter chip
  const filters = page.getByRole('navigation', { name: 'Filter the products' });
  await filters.getByRole('link', { name: 'In stock' }).click();
  await expect(page).toHaveURL(/\/c\/beverages\?stock=1#bento-filters$/);
  await expect(filters.getByRole('link', { name: 'In stock, on' })).toBeVisible();

  // A card. Sprite's card opens the size its chips have chosen, so the test reads where it goes
  const sprite = cards(page).filter({ hasText: 'Sprite' }).first().locator('[data-card-link]');
  const opened = (await sprite.getAttribute('href')) ?? '';
  await sprite.click();
  await expect(page).toHaveURL(opened);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Sprite');

  // A size chip, the other size (it replaces the card's entry in the history)
  const [other, otherSize] = opened === SPRITE_500 ? [SPRITE_250, '250ml'] : [SPRITE_500, '500ml'];
  const sizes = page.getByRole('navigation', { name: 'Size' });
  await sizes.getByRole('link', { name: otherSize }).click();
  await expect(page).toHaveURL(other);
  await expect(sizes.getByRole('link', { name: otherSize })).toHaveAttribute(
    'aria-current',
    'page',
  );
  expect(await windowKept(page)).toBe(true);

  // Back: the filtered list, then the category; Forward: the list again, then the product
  await page.goBack();
  await expect(page).toHaveURL(/\/c\/beverages\?stock=1#bento-filters$/);
  await expect(filters.getByRole('link', { name: 'In stock, on' })).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL('/c/beverages');
  await expect(filters.getByRole('link', { name: 'In stock', exact: true })).toBeVisible();
  await page.goForward();
  await expect(page).toHaveURL(/\/c\/beverages\?stock=1#bento-filters$/);
  await page.goForward();
  await expect(page).toHaveURL(other);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Sprite');
  // The same window all the way: not one page load since the home page
  expect(await windowKept(page)).toBe(true);
});

test('a page fetched ahead is used by the click and paints at once', async ({ page, isMobile }) => {
  // Fetching ahead on a phone starts at the touch itself (no hover), so there is nothing to wait for
  // before the click; the desktop project checks the swap
  test.skip(isMobile, 'hover prefetch is for a mouse');
  await page.goto('/c/all');
  const link = cards(page).first().locator('[data-card-link]');
  const href = (await link.getAttribute('href')) ?? '';
  // Chrome's own record of every answer for the product's address: whether the network gave it or
  // the prefetch cache did (Playwright's events do not say)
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

  // Timed inside the page, from the click to the router's swap (the new page is in the document),
  // so Playwright's own steps between the click and the check do not count. Not astro:page-load:
  // that waits for the photo's 250ms move to end
  await page.evaluate(() => {
    const times = { click: 0, loaded: 0 };
    Object.assign(window, { bentoTimes: times });
    document.addEventListener(
      'click',
      () => {
        times.click = performance.now();
      },
      { capture: true, once: true },
    );
    document.addEventListener(
      'astro:after-swap',
      () => {
        times.loaded = performance.now();
      },
      { once: true },
    );
  });
  await link.click();
  await expect(page).toHaveURL(href);
  await expect(page.locator('bento-gallery')).toBeVisible();
  const took = await page.evaluate(() => {
    const times: unknown = Reflect.get(window, 'bentoTimes');
    return typeof times === 'object' && times !== null && 'click' in times && 'loaded' in times
      ? Number(times.loaded) - Number(times.click)
      : Number.NaN;
  });
  // Two answers for the address: the prefetch's from the server, then the click's from the
  // prefetch cache (server/browser-cache.ts). Without the shop's Cache-Control both came from the
  // server, and the prefetch saved nothing
  expect(answers).toEqual([false, true]);
  // The swap happened after the click. No upper bound on the time: the proof is `answers` above.
  // The swap itself (parsing and drawing the page) depends on the machine's load: 220ms on a slow
  // CI runner and over a second on a busy laptop, with the prefetch cache answering every time
  expect(took).toBeGreaterThan(0);
});

test('the cart bar is never drawn again, and its count never flashes', async ({ page }) => {
  await page.goto(SPRITE_250);
  await page.getByRole('button', { name: 'Add to basket' }).click();
  const bar = page.locator('bento-cart-bar');
  const line = bar.locator('[data-bar-items]');
  await expect(line).toHaveText('1 item');
  const before = await bar.elementHandle();

  // Every text the count shows from now on, kept on the element itself
  await line.evaluate((element) => {
    const seen: string[] = [];
    Object.assign(window, { bentoCounts: seen });
    new MutationObserver(() => {
      seen.push(element.textContent);
    }).observe(element, { childList: true, characterData: true, subtree: true });
  });

  await rail(page).getByRole('link', { name: /^All/ }).click();
  await expect(page).toHaveURL('/c/all');
  await cards(page).nth(1).locator('[data-card-link]').click();
  await expect(page.locator('bento-gallery')).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL('/c/all');

  expect(
    await page.evaluate((old) => old === document.querySelector('bento-cart-bar'), before),
  ).toBe(true);
  await expect(line).toHaveText('1 item');
  // Whatever the count wrote on the way, it never showed anything but one item (no "0", no blank)
  const counts = await page.evaluate(() => {
    const seen: unknown = Reflect.get(window, 'bentoCounts');
    return Array.isArray(seen) ? seen.map(String) : ['(not watched)'];
  });
  for (const text of counts) expect(text).toBe('1 item');
});

test('the card’s photo moves into the gallery', async ({ page }) => {
  // The other side of the next test: without reduced motion the move runs, so the watcher sees it
  await page.goto('/c/cosmetics');
  await watchTransitions(page, 800);
  await cards(page).first().locator('[data-card-link]').click();
  await expect(page.locator('bento-gallery')).toBeVisible();
  await expect.poll(() => seenTransitions(page)).toBeGreaterThan(0);
});

test.describe('with reduced motion', () => {
  test.use({ reducedMotion: 'reduce' });

  test('no view-transition animation runs', async ({ page }) => {
    await page.goto('/c/cosmetics');
    await markWindow(page);
    await watchTransitions(page, 800);
    await cards(page).first().locator('[data-card-link]').click();
    await expect(page.locator('bento-gallery')).toBeVisible();
    // Still a swap, only without the motion
    expect(await windowKept(page)).toBe(true);
    // Wait out the watcher, then nothing was seen
    await page.waitForTimeout(900);
    expect(await seenTransitions(page)).toBe(0);
  });
});
