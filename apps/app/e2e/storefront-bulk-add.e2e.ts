import type { Locator, Page } from '@playwright/test';

import {
  actAs,
  expect,
  expectNoSideScroll,
  listItem,
  openFromNav,
  png,
  test,
  toastShown,
  waitForCopy,
  withPlan,
} from './helpers.js';

// Step 32: many products into the shop at once, as drafts, and many drafts shown at once, on the
// mock (mocks/storefront-data.ts). Rahman Fashion has the shop categories Men › Polo shirts and
// Men › T-shirts, so a polo style finds its place by name; the mailer bag's "Packing materials"
// matches nothing, and the Juki machine has no category at all.

const JUKI = 'Juki DDL-8000A lockstitch machine';

async function openProducts(page: Page): Promise<void> {
  await page.goto('/');
  await waitForCopy(page);
  await openFromNav(page, 'Products');
}

function tick(page: Page, name: string): Locator {
  return page.getByRole('checkbox', { name: `Select ${name}`, exact: true });
}

// A draft's row or card. Its own buttons name the listing too ("Add a photo to Kids polo shirt"),
// so the name starts with it, or with the box before it
function draft(page: Page, name: string): Locator {
  return listItem(page, new RegExp(`^(Select )?${name}`));
}

test('adds products as drafts, then shows the ones that are ready', async ({ page }) => {
  // Two pages, a photo the job prepares and four toasts: more than 30 seconds on a busy machine
  test.slow();
  await openProducts(page);
  const products = page.getByRole('region', { name: 'Selected products' });
  await expect(products).toHaveCount(0);

  // All of it is in the shop: nothing to add
  await expect(tick(page, 'Basic crew-neck T-shirt')).toBeDisabled();
  await expect(listItem(page, /Basic crew-neck T-shirt/)).toContainText('In the shop');

  await tick(page, JUKI).click();
  await tick(page, 'Kids polo shirt 20019').click();
  await expect(products.getByRole('status')).toHaveText('2 selected');
  await expectNoSideScroll(page);

  await products.getByRole('button', { name: 'Add to shop' }).click();
  const dialog = page.getByRole('dialog', { name: 'Add 2 products to the shop' });
  const polo = dialog.getByLabel('Shop category of Kids polo shirt 20019');
  await expect(polo.locator('option:checked')).toHaveText(/Polo shirts$/);
  await expect(dialog.getByText('Matched by name')).toHaveCount(1);
  // The machine has no category, so its place is asked for, and there is nothing to remember
  await expect(dialog.getByText('This product has no category, so pick one here')).toBeVisible();
  const submit = dialog.getByRole('button', { name: 'Add 2 drafts' });
  await expect(submit).toBeDisabled();
  await dialog.getByLabel(`Shop category of ${JUKI}`).selectOption({ label: 'Women' });
  await expect(dialog.getByRole('checkbox')).toHaveCount(0);
  await submit.click();

  await expect(page.getByText(/^2 drafts added\./)).toBeVisible();
  // The way on is in the toast
  await page.getByRole('button', { name: 'Open drafts' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Catalog' })).toBeVisible();
  await expect(page).toHaveURL(/\/storefront\/listings\?status=draft$/);
  await page.mouse.move(0, 0);
  await expect(page.getByText(/^2 drafts added\./)).toBeHidden({ timeout: 10_000 });
  await expectNoSideScroll(page);

  // Each says what it still needs, both when it needs both
  await expect(draft(page, 'Juki DDL-8000A')).toContainText('Needs a photo');
  await expect(draft(page, 'Juki DDL-8000A')).toContainText('Needs a price');
  await expect(draft(page, 'Kids polo shirt 20019')).not.toContainText('Needs a price');

  const drafts = page.getByRole('region', { name: 'Selected drafts' });
  await tick(page, 'Kids polo shirt 20019').click();
  await expect(drafts.getByRole('status')).toHaveText('1 selected · 1 needs a photo');
  await expect(drafts.getByRole('button', { name: 'Show in the shop' })).toBeDisabled();
  await drafts.getByRole('button', { name: 'Clear' }).click();
  await expect(drafts).toHaveCount(0);

  // A photo from the row, without opening the editor
  const chooser = page.waitForEvent('filechooser');
  await page
    .getByRole('button', { name: 'Add a photo to Kids polo shirt 20019', exact: true })
    .click();
  await (
    await chooser
  ).setFiles({ name: 'polo.png', mimeType: 'image/png', buffer: png(400, 300) });
  await toastShown(page, 'Kids polo shirt 20019 has a photo now', 15_000);
  await expect(page.getByRole('heading', { level: 1, name: 'Catalog' })).toBeVisible();
  await expect(draft(page, 'Kids polo shirt 20019')).toContainText('Ready to show');

  // Everything ticked: the ready one goes into the shop, and the toast says why the others stay
  await page.getByRole('checkbox', { name: 'Select every draft shown' }).click();
  await expect(drafts.getByRole('status')).toHaveText(
    '3 selected · 1 ready · 2 need a photo · 1 needs a price',
  );
  await drafts.getByRole('button', { name: 'Show 1 in the shop' }).click();
  await toastShown(page, '1 shown in the shop. 2 still need a photo.');
  await expect(draft(page, 'Kids polo shirt 20019')).toHaveCount(0);
  // The others stay ticked, for the next try
  await expect(drafts.getByRole('status')).toHaveText(
    '2 selected · 2 need a photo · 1 needs a price',
  );

  // And the products list knows
  await openFromNav(page, 'Products');
  await expect(listItem(page, /Kids polo shirt 20019/)).toContainText('In the shop');
  await expect(listItem(page, /Juki DDL-8000A/)).toContainText('Draft');
});

test('remembers where a product category goes', async ({ page }) => {
  await openProducts(page);
  await page.getByRole('searchbox', { name: 'Search products' }).fill('poly mailer');
  await tick(page, 'Poly mailer bag 10x14').click();
  await page
    .getByRole('region', { name: 'Selected products' })
    .getByRole('button', { name: 'Add to shop' })
    .click();
  const dialog = page.getByRole('dialog', { name: 'Add 1 product to the shop' });
  await expect(dialog.getByText('No shop category matches Packing materials')).toBeVisible();
  await dialog
    .getByLabel('Shop category of Poly mailer bag 10x14')
    .selectOption({ label: 'Women' });
  await expect(
    dialog.getByRole('checkbox', { name: 'Remember: Packing materials → this category' }),
  ).toBeChecked();
  await dialog.getByRole('button', { name: 'Add 1 draft' }).click();
  await expect(page.getByText(/^1 draft added\./)).toBeVisible();

  // The same link, on the shop category's own form
  await openFromNav(page, 'Shop categories');
  await page.getByRole('button', { name: 'Women', exact: true }).click();
  await expect(
    page
      .getByRole('dialog')
      .getByLabel(/^Fills from/)
      .locator('option:checked'),
  ).toHaveText(/Packing materials$/);
});

test('puts every product in one category when asked', async ({ page }) => {
  await openProducts(page);
  await tick(page, JUKI).click();
  await tick(page, 'Kids polo shirt 20019').click();
  await page
    .getByRole('region', { name: 'Selected products' })
    .getByRole('button', { name: 'Add to shop' })
    .click();
  const dialog = page.getByRole('dialog', { name: 'Add 2 products to the shop' });
  await dialog.getByText('One for all', { exact: true }).click();
  await expect(dialog.getByRole('button', { name: 'Add 2 drafts' })).toBeDisabled();
  await dialog.getByRole('combobox', { name: 'Shop category' }).selectOption({ label: 'Kids' });
  await dialog.getByRole('button', { name: 'Add 2 drafts' }).click();
  await page.getByRole('button', { name: 'Open drafts' }).click();
  await page.getByLabel('Category', { exact: true }).selectOption({ label: 'Kids' });
  await expect(draft(page, 'Juki DDL-8000A')).toBeVisible();
  await expect(draft(page, 'Kids polo shirt 20019')).toBeVisible();
});

test('takes 100 products at a time and keeps the others ticked', async ({ page }) => {
  test.slow();
  await openProducts(page);
  const bar = page.getByRole('region', { name: 'Selected products' });
  const all = page.getByRole('checkbox', { name: 'Select every product shown' });
  // The end of the first 100 brings the next 100, and only those. The last row: a card on a phone
  // scrolls the page, a row on a desktop the table's own box
  await expect(async () => {
    await page
      .getByRole('checkbox', { name: /^Select / })
      .last()
      .scrollIntoViewIfNeeded();
    await all.evaluate((box: HTMLElement) => {
      if (box.getAttribute('aria-checked') !== 'true') box.click();
    });
    const ticked = Number((await bar.getByRole('status').textContent())?.replace(' selected', ''));
    expect(ticked).toBeGreaterThan(150);
    expect(ticked).toBeLessThanOrEqual(200);
  }).toPass({ timeout: 40_000 });
  const before = Number((await bar.getByRole('status').textContent())?.replace(' selected', ''));

  await bar.getByRole('button', { name: 'Add to shop' }).click();
  const dialog = page.getByRole('dialog', { name: 'Add 100 products to the shop' });
  await expect(dialog.getByText(/^Add up to 100 products at a time\./)).toBeVisible();
  await dialog.getByText('One for all', { exact: true }).click();
  await dialog.getByRole('combobox', { name: 'Shop category' }).selectOption({ label: 'Kids' });
  await dialog.getByRole('button', { name: /^Add \d+ drafts$/ }).click();
  await expect(page.getByText(/ drafts added\./)).toBeVisible();
  await expect(bar.getByRole('status')).toHaveText(`${String(before - 100)} selected`);
});

test('ticks with the keyboard without opening the product', async ({ page }) => {
  await openProducts(page);
  await tick(page, JUKI).focus();
  await page.keyboard.press('Space');
  await expect(tick(page, JUKI)).toBeChecked();
  await expect(page.getByRole('heading', { level: 1, name: 'Products' })).toBeVisible();

  // Another search starts with nothing ticked: nobody adds what they can't see
  await page.getByRole('searchbox', { name: 'Search products' }).fill('poly mailer');
  await expect(tick(page, 'Poly mailer bag 10x14')).toBeVisible();
  await expect(page.getByRole('region', { name: 'Selected products' })).toHaveCount(0);

  // The shop's pill opens the listing, not the product
  await page.getByRole('searchbox', { name: 'Search products' }).fill('basic crew');
  await page.getByRole('link', { name: 'In the shop' }).focus();
  await page.keyboard.press('Enter');
  await expect(
    page.getByRole('heading', { level: 1, name: 'Basic crew-neck T-shirt' }),
  ).toBeVisible();
  await expect(page).toHaveURL(/\/storefront\/listings\//);
});

test('leaves the list as it was offline, and without the shop in the plan', async ({
  page,
  context,
}) => {
  await withPlan(page, { periodKind: 'paid', planCode: 'starter', endsInDays: 20 });
  await openProducts(page);
  await expect(listItem(page, /Basic crew-neck T-shirt/)).toBeVisible();
  await expect(page.getByRole('checkbox')).toHaveCount(0);
  await context.setOffline(true);
  await expect(page.getByText('Buying prices need a connection.').first()).toBeVisible();
  await expect(page.getByRole('link', { name: 'In the shop' })).toHaveCount(0);
  await context.setOffline(false);
});

test('shows no ticks and no Shop column to a role that does not run the shop', async ({ page }) => {
  await actAs(page, { name: 'Store keeper', permissions: ['inventory.product.manage'] });
  await openProducts(page);
  await expect(listItem(page, /Basic crew-neck T-shirt/)).toBeVisible();
  await expect(page.getByRole('checkbox')).toHaveCount(0);
  await expect(page.getByText('In the shop', { exact: true })).toHaveCount(0);
});
