import { expect, test, type BrowserContext, type Page } from '@playwright/test';

import { expectNoSideScroll } from './helpers.js';

// Step 29e (docs/step-29-storefront-designs.en.md § 11.2): a design preview on the Classic mock
// shop. The mock takes one fixed token per design (src/data/mock/design-preview.ts), where the
// API makes a random one; everything after the token is the same code for both sources.

const BENTO_TOKEN = 'mock-preview-bento0000';
const SHAMPOO = '/p/himalaya-anti-dandruff-shampoo-180ml';

async function previewCookie(context: BrowserContext) {
  return (await context.cookies()).find((cookie) => cookie.name === 'shop_design_preview');
}

const bar = (page: Page) => page.getByRole('region', { name: 'Design preview' });

test('a preview link opens the shop in Bento for this browser only', async ({
  page,
  context,
  browser,
}) => {
  const response = await page.goto(`/c/all?design-preview=${BENTO_TOKEN}&sort=price_asc`);
  // The token left the address at once, and the rest of the address stayed
  await expect(page).toHaveURL('/c/all?sort=price_asc');
  await expect(page.locator('html')).toHaveAttribute('data-design', 'bento');
  await expect(bar(page)).toContainText('Preview of Bento. Only you see this.');
  // Never kept by a cache, never indexed, though Bento keeps its pages for 10 seconds (29c.8)
  expect(response?.headers()['cache-control']).toBe('no-store');
  expect(response?.headers()['x-robots-tag']).toBe('noindex');
  const cookie = await previewCookie(context);
  expect(cookie?.httpOnly).toBe(true);
  expect(cookie?.sameSite).toBe('Lax');
  await expectNoSideScroll(page);

  // Every page after it, until the cookie ends
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('data-design', 'bento');
  await expect(bar(page)).toBeVisible();

  // Another shopper, at the same moment, sees the shop as it is
  const other = await browser.newPage();
  await other.goto('/');
  await expect(other.locator('html')).toHaveAttribute('data-design', 'classic');
  await expect(bar(other)).toHaveCount(0);
  await other.close();
});

test('Leave preview brings the page back as the real shop', async ({ page, context }) => {
  await page.goto(`${SHAMPOO}?design-preview=${BENTO_TOKEN}`);
  await expect(bar(page)).toBeVisible();
  await bar(page).getByRole('button', { name: 'Leave preview' }).click();
  await expect(page).toHaveURL(SHAMPOO);
  await expect(page.locator('html')).toHaveAttribute('data-design', 'classic');
  await expect(bar(page)).toHaveCount(0);
  expect(await previewCookie(context)).toBeUndefined();
});

test('the checkout works up to its last button, and no order can be placed', async ({
  page,
  request,
}) => {
  await page.goto(`${SHAMPOO}?design-preview=${BENTO_TOKEN}`);
  await page.getByRole('button', { name: 'Add to basket' }).click();
  await page.getByRole('button', { name: /^One more/ }).click();
  await page.locator('bento-cart-bar').getByRole('link', { name: 'Checkout' }).click();
  const main = page.getByRole('main');
  await expect(main.locator('form')).not.toHaveAttribute('inert');
  await main.getByRole('textbox', { name: 'Your name' }).fill('Nusrat Jahan');
  await main.getByRole('textbox', { name: 'Mobile number' }).fill('01786120356');
  await main.getByRole('textbox', { name: 'Delivery address' }).fill('House 12, Road 5, Dhanmondi');
  await main.getByRole('radio', { name: /Inside Dhaka/ }).check();
  await main
    .getByRole('group', { name: 'Tomorrow' })
    .getByRole('radio', { name: /^10:00/ })
    .check();
  await main.getByRole('radio', { name: /Cash on Delivery/ }).check();
  await main
    .getByRole('checkbox', { name: 'I agree with the Terms and Conditions' })
    .press('Space');
  // The prices came (the button says the total), and still it stays off, with the reason above it
  await expect(main.getByRole('button', { name: 'Place order ৳538' })).toBeDisabled();
  await expect(main).toContainText(
    'Orders are off in a preview. Shoppers order at the shop’s own address.',
  );

  // A post by hand gets the same answer, before the API is asked (decision F3)
  const cookie = `shop_design_preview=${BENTO_TOKEN}`;
  const origin = new URL(page.url()).origin;
  const placed = await request.post('/api/orders', {
    data: {},
    headers: { Cookie: cookie, Origin: origin },
  });
  expect(placed.status()).toBe(403);
  expect(await placed.json()).toMatchObject({ code: 'shop_preview_no_orders' });

  // An order's pages are the real shop's, not part of a look
  const tracking = await page.goto('/track');
  expect(tracking?.status()).toBe(404);
  await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible();
  await expect(bar(page)).toBeVisible();
});

test('a wrong link and an ended cookie show the shop as it is', async ({ page, context }) => {
  // Made up, or ended: the token still leaves the address, and no cookie is set
  await page.goto('/?design-preview=AAAAAAAAAAAAAAAAAAAAAA');
  await expect(page).toHaveURL('/');
  await expect(page.locator('html')).toHaveAttribute('data-design', 'classic');
  expect(await previewCookie(context)).toBeUndefined();

  // A cookie the shop does not take any more (the API answers shop_preview_invalid): it goes, and
  // the page comes as the real shop's
  const url = new URL(page.url());
  await context.addCookies([
    {
      name: 'shop_design_preview',
      value: 'BBBBBBBBBBBBBBBBBBBBBB',
      domain: url.hostname,
      path: '/',
    },
  ]);
  await page.goto('/c/all');
  await expect(page).toHaveURL('/c/all');
  await expect(page.locator('html')).toHaveAttribute('data-design', 'classic');
  await expect(bar(page)).toHaveCount(0);
  expect(await previewCookie(context)).toBeUndefined();
});
