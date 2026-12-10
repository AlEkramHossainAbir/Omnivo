import type { Page, Request } from '@playwright/test';

import {
  expect,
  expectNoSideScroll,
  openFromNav,
  test,
  toastShown,
  waitForCopy,
  withShopGrants,
} from './helpers.js';

// Step 29e (11.1, decisions F4–F6): the Design card on Shop appearance. Rahman Fashion's shop is
// launched, Classic, with the Figma colors (mocks/storefront-seed.ts). Without a grant it has
// Classic alone; withShopGrants() gives it Bento, as the Omnivo team's console would.

// The mock's address for the shop (mocks/storefront-data.ts → shopUrl). Nothing runs there in
// these tests, so the preview tab gets a plain answer instead of a connection error
const SHOP_ORIGIN = 'http://rahman-fashion.localhost:4321';

async function openAppearance(page: Page): Promise<void> {
  await page.goto('/');
  await waitForCopy(page);
  await openFromNav(page, 'Shop appearance');
  await expect(page.getByRole('heading', { level: 1, name: 'Shop appearance' })).toBeVisible();
}

function designCard(page: Page) {
  return page
    .locator('section')
    .filter({ has: page.getByRole('heading', { name: 'Design', exact: true }) });
}

function nextDesignPut(page: Page): Promise<Request> {
  return page.waitForRequest(
    (request) =>
      request.method() === 'PUT' && new URL(request.url()).pathname.endsWith('/storefront/design'),
  );
}

test('a shop with no granted design sees Classic alone, in use', async ({ page }) => {
  await openAppearance(page);
  const card = designCard(page);

  const classic = card.getByRole('radio', { name: /Classic/ });
  await expect(classic).toBeChecked();
  await expect(card.getByRole('radio')).toHaveCount(1);
  await expect(card.getByText('In use')).toBeVisible();
  await expect(card.getByText('More designs come from the Omnivo team.')).toBeVisible();
  // One design and an open shop: nothing to switch to, and View shop already shows it
  await expect(card.getByRole('button', { name: 'Use this design' })).toHaveCount(0);
  await expect(card.getByRole('button', { name: 'Preview' })).toHaveCount(0);
  await expectNoSideScroll(page);
});

test('switching to Bento asks first, can take its colors, and brings its editors', async ({
  page,
}) => {
  test.slow();
  await withShopGrants(page, ['bento']);
  await page
    .context()
    .route(`${SHOP_ORIGIN}/**`, (route) =>
      route.fulfill({ contentType: 'text/html', body: '<title>Shop</title>' }),
    );
  await openAppearance(page);
  const card = designCard(page);
  const use = card.getByRole('button', { name: 'Use this design' });

  await expect(card.getByRole('radio', { name: /Classic/ })).toBeChecked();
  await expect(use).toBeDisabled();
  // Classic's shop shows no Bento-only card yet (29b: useDesignHas)
  await expect(page.getByRole('heading', { name: 'Tiles', exact: true })).toHaveCount(0);

  // Preview: a new tab on the shop's own address with the link's token (the mock shop's own)
  await card.getByText('Bento', { exact: true }).click();
  await expect(card.getByRole('radio', { name: /Bento/ })).toBeChecked();
  const popup = page.waitForEvent('popup');
  await card.getByRole('button', { name: 'Preview' }).click();
  const tab = await popup;
  await tab.waitForURL(`${SHOP_ORIGIN}/?design-preview=mock-preview-bento0000`);
  await tab.close();
  await toastShown(page, 'The preview opened in a new tab');

  // The question. The shop still has Classic's own colors, so the box starts ticked
  await use.click();
  const dialog = page.getByRole('dialog', { name: 'Use the Bento design?' });
  await expect(dialog.getByText(/Shoppers see the Bento design within a minute/)).toBeVisible();
  const colors = dialog.getByRole('checkbox', { name: 'Use Bento’s colors too' });
  await expect(colors).toBeChecked();
  const put = nextDesignPut(page);
  await dialog.getByRole('button', { name: 'Use Bento' }).click();
  expect((await put).postDataJSON()).toMatchObject({ design: 'bento', useDesignColors: true });
  await expect(dialog).toBeHidden();
  await expect(page.getByText('The shop is on Bento now')).toBeVisible();

  // Bento is in use, the colors are its greens, and its own cards came in
  await expect(card.getByRole('radio', { name: /Bento/ })).toBeChecked();
  await expect(card.getByRole('radio', { name: /Bento/ }).locator('..')).toContainText('In use');
  await expect(page.getByRole('textbox', { name: 'Brand color', exact: true })).toHaveValue(
    '#0b3b24',
  );
  await expect(page.getByRole('textbox', { name: 'Accent color', exact: true })).toHaveValue(
    '#2bb24c',
  );
  await expect(page.getByRole('heading', { name: 'Tiles', exact: true })).toBeVisible();

  // Back to Classic, keeping the greens: unticked, the request says so and the colors stay
  await card.getByText('Classic', { exact: true }).click();
  await use.click();
  const back = page.getByRole('dialog', { name: 'Use the Classic design?' });
  await back.getByRole('checkbox', { name: 'Use Classic’s colors too' }).click();
  const second = nextDesignPut(page);
  await back.getByRole('button', { name: 'Use Classic' }).click();
  expect((await second).postDataJSON()).toMatchObject({
    design: 'classic',
    useDesignColors: false,
  });
  await expect(page.getByText('The shop is on Classic now')).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Brand color', exact: true })).toHaveValue(
    '#0b3b24',
  );
  await expect(page.getByRole('heading', { name: 'Tiles', exact: true })).toHaveCount(0);
  await expectNoSideScroll(page);
});
