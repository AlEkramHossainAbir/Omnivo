import { expect, test } from '@playwright/test';

import { DRAFT_STARTER, OTHER_STARTER, SLOW_STARTER } from './fake-api.js';
import { expectNoSideScroll, previewHash } from './helpers.js';
import { APP_URL } from './sites.js';

// Step 23c.4: the preview page (decision 5). The console opens /pricing/preview#<token>; the page's
// script posts the token to the website's own server, which asks the API and answers with the
// draft's pricing section or a block that says why not.

const PREVIEW = '/pricing/preview';
const DRAFT = '/pricing/preview/draft';

test('a working link draws the draft’s pricing section under the preview banner', async ({
  page,
}) => {
  const response = await page.goto(`${PREVIEW}${previewHash('draft')}`);
  // Never kept anywhere and never indexed, whatever the token
  expect(response?.headers()['cache-control']).toBe('no-store');
  expect(response?.headers()['x-robots-tag']).toBe('noindex');
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex');

  await expect(page.getByText('Preview of the draft.')).toBeVisible();
  const pricing = page.locator('#pricing');
  await expect(pricing.getByRole('heading', { name: DRAFT_STARTER })).toBeVisible();
  await expect(pricing.getByText('৳1,800', { exact: true })).toBeVisible();
  // The same component and rules as the home page: the buttons go to the app's sign-up
  await expect(pricing.getByRole('link', { name: `Choose ${DRAFT_STARTER}` })).toHaveAttribute(
    'href',
    `${APP_URL}/sign-up?plan=starter`,
  );
  // The token stays in the address, so a reload draws the newest draft (decision 106)
  expect(new URL(page.url()).hash).toMatch(/^#draft-/);
  await expectNoSideScroll(page);
});

test('an ended link says so and offers no Try again', async ({ page }) => {
  await page.goto(`${PREVIEW}${previewHash('ended')}`);
  const alert = page.getByRole('alert');
  await expect(
    alert.getByRole('heading', { name: 'This preview link no longer works' }),
  ).toBeVisible();
  // Trying the same link again cannot help: the console makes a new one
  await expect(alert.getByRole('button', { name: 'Try again' })).toHaveCount(0);
  await expect(page.locator('#pricing')).toHaveCount(0);
  await expectNoSideScroll(page);
});

test('an address with no token is an ended link', async ({ page }) => {
  await page.goto(PREVIEW);
  await expect(
    page.getByRole('heading', { name: 'This preview link no longer works' }),
  ).toBeVisible();
});

test('when the API fails, Try again asks again and moves the focus to the answer', async ({
  page,
}) => {
  // "flaky": the API fails this token's first ask and answers the next
  await page.goto(`${PREVIEW}${previewHash('flaky')}`);
  const alert = page.getByRole('alert');
  await expect(alert.getByRole('heading', { name: 'The draft could not load' })).toBeVisible();
  await expect(alert.getByText('could not get it from the API')).toBeVisible();
  await alert.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('heading', { name: DRAFT_STARTER })).toBeVisible();
  // Not back at the top of the page: the keyboard goes on from the new answer
  await expect(page.locator('#preview-slot')).toBeFocused();
});

test('when the browser cannot reach the website, the page says so and Try again works', async ({
  page,
}) => {
  // The request never leaves the browser, as with no connection
  await page.route(`**${DRAFT}`, (route) => route.abort('internetdisconnected'));
  await page.goto(`${PREVIEW}${previewHash('draft')}`);
  const alert = page.getByRole('alert');
  await expect(alert.getByText('Your browser could not reach the website')).toBeVisible();
  await page.unroute(`**${DRAFT}`);
  await alert.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('heading', { name: DRAFT_STARTER })).toBeVisible();
});

test('a draft with nothing to show says how to put a plan on the pricing page', async ({
  page,
}) => {
  await page.goto(`${PREVIEW}${previewHash('empty')}`);
  // Nothing failed: a status, not an alert
  await expect(
    page.getByRole('status').getByRole('heading', {
      name: 'The draft has nothing for the pricing page',
    }),
  ).toBeVisible();
});

test('a second link opened in the same tab draws its own draft', async ({ page }) => {
  await page.goto(`${PREVIEW}${previewHash('ended')}`);
  await expect(
    page.getByRole('heading', { name: 'This preview link no longer works' }),
  ).toBeVisible();
  // Only the "#" part changes, so no page loads: the script draws again on hashchange
  await page.goto(`${PREVIEW}${previewHash('other')}`);
  await expect(page.getByRole('heading', { name: OTHER_STARTER })).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'This preview link no longer works' }),
  ).toHaveCount(0);
});

test('an answer that comes after a newer link’s answer is dropped', async ({ page }) => {
  const slowAnswer = page.waitForResponse(
    (response) =>
      response.url().endsWith(DRAFT) && (response.request().postData() ?? '').includes('"slow-'),
  );
  await page.goto(`${PREVIEW}${previewHash('slow')}`);
  // Opened while the slow one still waits for the API
  await page.goto(`${PREVIEW}${previewHash('other')}`);
  await expect(page.getByRole('heading', { name: OTHER_STARTER })).toBeVisible();
  // The slow answer arrives after the other one was drawn, and must not be drawn over it
  await slowAnswer;
  await expect(page.getByRole('heading', { name: OTHER_STARTER })).toBeVisible();
  await expect(page.getByRole('heading', { name: SLOW_STARTER })).toHaveCount(0);
});

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false });

  test('the page says the preview needs it', async ({ page }) => {
    await page.goto(`${PREVIEW}${previewHash('draft')}`);
    // toBeVisible waits for the block; a check of isVisible() right after goto can run first
    await expect(page.getByRole('heading', { name: 'The preview needs JavaScript' })).toBeVisible();
    await expect(page.locator('#pricing')).toHaveCount(0);
  });
});

// The draft route itself, without a browser: what the page's script and the logs rely on
test.describe('the draft route', () => {
  // One run is enough: a request has no screen size (the phone project is the mobile one)
  test.skip(({ isMobile }) => isMobile, 'desktop only');

  test('answers a working token with the section, an ended one with 404 and a failure with 502', async ({
    request,
  }) => {
    const ask = (word: 'draft' | 'ended' | 'down') =>
      request.post(DRAFT, { data: { token: previewHash(word).slice(1) } });

    const draft = await ask('draft');
    expect(draft.status()).toBe(200);
    expect(draft.headers()['content-type']).toMatch(/^text\/html/);
    expect(await draft.text()).toContain(DRAFT_STARTER);

    const ended = await ask('ended');
    expect(ended.status()).toBe(404);
    expect(await ended.text()).toContain('This preview link no longer works');

    const failed = await ask('down');
    expect(failed.status()).toBe(502);
    expect(await failed.text()).toContain('The draft could not load');

    for (const response of [draft, ended, failed]) {
      expect(response.headers()['cache-control']).toBe('no-store');
      expect(response.headers()['x-robots-tag']).toBe('noindex');
    }
  });

  test('takes a JSON POST only', async ({ request }) => {
    // Someone opening the address: the token never travels in one
    const get = await request.get(DRAFT);
    expect(get.status()).toBe(405);
    expect(get.headers().allow).toBe('POST');

    // A body a plain HTML form can send. Without an Origin (a tool, not a browser) Astro's origin
    // check lets it through, and the page's own rule refuses it
    const token = previewHash('draft').slice(1);
    const plain = await request.post(DRAFT, {
      headers: { 'content-type': 'text/plain' },
      data: `token=${token}`,
    });
    expect(plain.status()).toBe(415);
    // The same post from another site's page: Astro refuses it before the page runs
    const crossSite = await request.post(DRAFT, {
      headers: { 'content-type': 'text/plain', origin: 'https://elsewhere.example' },
      data: `token=${token}`,
    });
    expect(crossSite.status()).toBe(403);
  });
});
