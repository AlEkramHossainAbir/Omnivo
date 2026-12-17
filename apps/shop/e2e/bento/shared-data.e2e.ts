import { expect, test } from '@playwright/test';

// Step 29b.6: what the shop does with 29b's shared data before Bento draws its own pages (29c).
// These run on the `bento` project (SHOP_MOCK_DESIGN=bento, port 4332), where every page still
// draws Classic's parts. Each test also opens the Classic server (port 4331, started by the same
// config) with the same address, to show that a Classic shop answers as it did before step 29.
// Step 29c.5: the list and product pages are Bento's own now; the data under them is the same

const CLASSIC = 'http://127.0.0.1:4331';

test('a product with sizes names its first size as the page to keep', async ({ page, baseURL }) => {
  await page.goto('/p/sprite-cold-drink-1-25ltr');
  // A whole address on the shop's own host, never a path alone
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
    'href',
    `${baseURL ?? ''}/p/sprite-cold-drink-250ml`,
  );
  // Step 36: a product with one size names its own page (the layout's canonical)
  await page.goto('/p/davidoff-espresso-coffee');
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
    'href',
    `${baseURL ?? ''}/p/davidoff-espresso-coffee`,
  );
  // Classic has no size chips: each size names its own page
  await page.goto(`${CLASSIC}/p/sprite-cold-drink-1-25ltr`);
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
    'href',
    `${CLASSIC}/p/sprite-cold-drink-1-25ltr`,
  );
});

test('a list shows one card per product', async ({ page }) => {
  await page.goto('/search?q=sprite');
  await expect(page.getByRole('main').getByRole('article')).toHaveCount(1);
  // Classic: each of the four bottles is a card of its own
  await page.goto(`${CLASSIC}/search?q=sprite`);
  await expect(page.getByRole('main').getByRole('article')).toHaveCount(4);
});

test('the badge in the address filters the list and stays in its links', async ({ page }) => {
  await page.goto('/c/all?badge=most_picked');
  const cards = page.getByRole('main').getByRole('article');
  await expect(cards.first()).toBeVisible();
  for (const card of await cards.all()) await expect(card).toContainText('Most Picked');
  // A choice made on the page keeps the badge (listingHref)
  const filters = page.getByRole('navigation', { name: 'Filter the products' });
  await filters.getByRole('button', { name: 'Sort', exact: true }).click();
  await page.getByRole('link', { name: 'Price: low to high' }).click();
  // Step 29c.5: Bento's chips end in #bento-filters, so the list stays at its filter row
  await expect(page).toHaveURL('/c/all?sort=price_asc&badge=most_picked#bento-filters');

  // Classic has no badge chip, so the address's badge changes nothing: the whole first page,
  // with cards that are not Most Picked
  await page.goto(`${CLASSIC}/c/all?badge=most_picked`);
  const classicCards = page.getByRole('main').getByRole('article');
  await expect(classicCards).toHaveCount(20);
  await expect(classicCards.filter({ hasNotText: 'Most Picked' }).first()).toBeVisible();
});
