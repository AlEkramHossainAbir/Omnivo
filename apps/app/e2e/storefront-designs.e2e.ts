import type { Page, Request } from '@playwright/test';

import {
  expect,
  expectNoSideScroll,
  listItem,
  openFromNav,
  test,
  toastShown,
  waitForCopy,
  withShopDesign,
} from './helpers.js';

// Step 29b: the Storefront editors that only some designs need (lib/storefront-design.ts →
// useDesignHas). Rahman Fashion's shop has one of each design-only value whatever its design
// (mocks/storefront-seed.ts): Kids has a second name, the Clothes icon and the Mint color; Basic
// crew-neck T-shirt a second name and the Seasonal badge; For the kids the subtitle "Ready for
// Eid"; the hero the highlight "20% off"; one tile, Winter week; and the navy polo as the
// spotlight. Without a key the shop is Classic; withShopDesign() makes it Bento.
//
// Every test here waits for each toast to close (toastShown), about 4 seconds a save, after a
// first page load that takes up to 12 seconds on a cold dev server: test.slow() gives them three
// times the usual 30 seconds. Without it the last toast came at 29.2 seconds, and a busy CI runner
// ran out of time before it closed.

async function start(page: Page): Promise<void> {
  await page.goto('/');
  await waitForCopy(page);
}

// The next PUT to a path, for the body the page sends (a path's `:id` is any one segment)
function nextPut(page: Page, path: string): Promise<Request> {
  const pattern = new RegExp(`${path.replace(/:id/g, '[^/]+')}$`);
  return page.waitForRequest(
    (request) => request.method() === 'PUT' && pattern.test(new URL(request.url()).pathname),
  );
}

async function openListing(page: Page, name: string): Promise<void> {
  await openFromNav(page, 'Catalog');
  await listItem(page, new RegExp(name)).click();
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
}

function card(page: Page, title: string) {
  return page.locator('section').filter({ has: page.getByRole('heading', { name: title }) });
}

test('a Classic shop shows no design box, and its saves keep what Bento typed', async ({
  page,
}) => {
  test.slow();
  await start(page);

  // The listing: no second name, and only Figma's three badges. Its save sends both back
  await openListing(page, 'Basic crew-neck T-shirt');
  await expect(page.getByLabel('Second name')).toHaveCount(0);
  await expect(page.getByRole('checkbox', { name: 'New' })).toBeChecked();
  await expect(page.getByRole('checkbox', { name: 'Seasonal' })).toHaveCount(0);
  await page.getByLabel('Pack size').fill('180 GSM cotton');
  const listing = nextPut(page, '/storefront/listings/:id');
  await page.getByRole('button', { name: 'Save changes' }).click();
  expect((await listing).postDataJSON()).toMatchObject({
    altName: 'বেসিক টি-শার্ট',
    badges: ['new', 'seasonal'],
  });
  await toastShown(page, 'Changes to Basic crew-neck T-shirt saved');

  // The category: no second name, icon or color
  await openFromNav(page, 'Shop categories');
  await page
    .getByRole('list', { name: 'Shop categories' })
    .getByRole('button', { name: 'Kids', exact: true })
    .click();
  const dialog = page.getByRole('dialog', { name: 'Edit Kids' });
  await expect(dialog.getByLabel('Second name')).toHaveCount(0);
  await expect(dialog.getByLabel('Icon')).toHaveCount(0);
  await expect(dialog.getByLabel('Color')).toHaveCount(0);
  const category = nextPut(page, '/storefront/categories/:id');
  await dialog.getByRole('button', { name: 'Save changes' }).click();
  expect((await category).postDataJSON()).toMatchObject({
    altName: 'বাচ্চাদের',
    icon: 'clothes',
    tint: 'mint',
  });
  await toastShown(page, 'Kids saved');

  // The Appearance page: no Tiles, Spotlight or Promise cards, and none of their code loads
  await openFromNav(page, 'Shop appearance');
  await expect(page.getByRole('heading', { name: 'Home page' })).toBeVisible();
  for (const title of ['Tiles', 'Spotlight', 'Promise cards']) {
    await expect(page.getByRole('heading', { name: title, exact: true })).toHaveCount(0);
  }

  // The collection: no subtitle
  await page.getByRole('link', { name: 'For the kids' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'For the kids' })).toBeVisible();
  await expect(page.getByLabel('Subtitle')).toHaveCount(0);
  await page.getByLabel('Title', { exact: true }).fill('For the little ones');
  const collection = nextPut(page, '/storefront/appearance/collections/:id');
  await page.getByRole('button', { name: 'Save changes' }).click();
  expect((await collection).postDataJSON()).toMatchObject({ subtitle: 'Ready for Eid' });
  await toastShown(page, 'For the little ones saved');

  // The hero: no Tile layout card; the highlight and its color go back as they were
  await openFromNav(page, 'Shop appearance');
  await page.getByRole('link', { name: 'Edit hero banner' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Edit the hero banner' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Tile layout' })).toHaveCount(0);
  await page.getByLabel('Line under the headline').fill('Combed cotton, knitted in Gazipur.');
  const hero = nextPut(page, '/storefront/appearance/hero');
  await page.getByRole('button', { name: 'Save changes' }).click();
  expect((await hero).postDataJSON()).toMatchObject({
    headlineHighlight: '20% off',
    highlightColor: '#f2b35a',
    tileImage: null,
  });
  await toastShown(page, 'Hero banner saved');
});

test('a Bento shop edits second names, icons, badges, subtitles and the highlight', async ({
  page,
}) => {
  test.slow();
  await withShopDesign(page, 'bento');
  await start(page);

  await openListing(page, 'Basic crew-neck T-shirt');
  await expectNoSideScroll(page);
  await expect(page.getByLabel('Second name')).toHaveValue('বেসিক টি-শার্ট');
  await expect(page.getByRole('checkbox', { name: 'Seasonal' })).toBeChecked();
  await page.getByRole('checkbox', { name: 'Organic' }).check();
  await page.getByLabel('Second name').fill('টি-শার্ট');
  const listing = nextPut(page, '/storefront/listings/:id');
  await page.getByRole('button', { name: 'Save changes' }).click();
  expect((await listing).postDataJSON()).toMatchObject({
    altName: 'টি-শার্ট',
    badges: ['new', 'organic', 'seasonal'],
  });
  await toastShown(page, 'Changes to Basic crew-neck T-shirt saved');

  await openFromNav(page, 'Shop categories');
  await page
    .getByRole('list', { name: 'Shop categories' })
    .getByRole('button', { name: 'Kids', exact: true })
    .click();
  const dialog = page.getByRole('dialog', { name: 'Edit Kids' });
  await expect(dialog.getByLabel('Second name')).toHaveValue('বাচ্চাদের');
  await expect(dialog.getByLabel('Icon')).toHaveValue('clothes');
  await dialog.getByLabel('Icon').selectOption({ label: 'Baby care' });
  // Empty = the shop gives one by the category's place in the menu
  await dialog.getByLabel('Color').selectOption({ label: 'By its place in the menu' });
  const category = nextPut(page, '/storefront/categories/:id');
  await dialog.getByRole('button', { name: 'Save changes' }).click();
  expect((await category).postDataJSON()).toMatchObject({ icon: 'baby', tint: null });
  await toastShown(page, 'Kids saved');

  await openFromNav(page, 'Shop appearance');
  await page.getByRole('link', { name: 'For the kids' }).click();
  await expect(page.getByLabel('Subtitle')).toHaveValue('Ready for Eid');
  await page.getByLabel('Subtitle').fill('Little ones, big Eid');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await toastShown(page, 'For the kids saved');

  // The hero's Tile layout: a highlight not in the headline is refused on its box
  await openFromNav(page, 'Shop appearance');
  await page.getByRole('link', { name: 'Edit hero banner' }).click();
  const tile = card(page, 'Tile layout');
  await expect(tile.getByLabel('Highlighted words')).toHaveValue('20% off');
  await expect(tile.getByText('Highlighted words on the panel')).toBeVisible();
  await tile.getByLabel('Highlighted words').fill('half price');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(tile.getByLabel('Highlighted words')).toHaveAttribute('aria-invalid', 'true');
  await tile.getByLabel('Highlighted words').fill('polo shirts');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await toastShown(page, 'Hero banner saved');
});

async function openBentoAppearance(page: Page): Promise<void> {
  await withShopDesign(page, 'bento');
  await start(page);
  await openFromNav(page, 'Shop appearance');
}

test('a Bento shop adds, changes and deletes tiles', async ({ page }) => {
  test.slow();
  await openBentoAppearance(page);
  await expectNoSideScroll(page);

  // Bento draws two; the seeded one is in the shop
  const tiles = card(page, 'Tiles');
  await expect(tiles.getByText('1 of 4 tiles')).toBeVisible();
  await expect(
    tiles.getByText('This design shows the first 2 tiles. The others wait.'),
  ).toBeVisible();
  await expect(tiles.getByText('In the shop · Goes to /c/all?offer=1')).toBeVisible();

  await tiles.getByRole('button', { name: 'Add tile' }).click();
  const add = page.getByRole('dialog', { name: 'Add a tile' });
  await add.getByLabel('Headline').fill('Honey week');
  await add.getByLabel('Links to').selectOption({ label: 'All products' });
  await add.getByRole('button', { name: 'Add tile' }).click();
  await toastShown(page, 'Tile added');
  await expect(tiles.getByText('2 of 4 tiles')).toBeVisible();
  await expect(tiles.getByText('In the shop · Goes to /c/all', { exact: true })).toBeVisible();

  await tiles.getByRole('button', { name: 'Actions for Honey week' }).click();
  await page.getByRole('menuitem', { name: 'Edit' }).click();
  const edit = page.getByRole('dialog', { name: 'Edit Honey week' });
  await edit.getByLabel('Headline').fill('Honey fortnight');
  await edit.getByRole('button', { name: 'Save changes' }).click();
  await toastShown(page, 'Tile saved');

  await tiles.getByRole('button', { name: 'Actions for Winter week' }).click();
  await page.getByRole('menuitem', { name: 'Delete' }).click();
  await page
    .getByRole('dialog', { name: 'Delete Winter week?' })
    .getByRole('button', { name: 'Delete tile' })
    .click();
  await toastShown(page, 'Winter week deleted');
  await expect(tiles.getByRole('button', { name: 'Honey fortnight', exact: true })).toBeVisible();
  await expect(tiles.getByText('1 of 4 tiles')).toBeVisible();
});

// The spotlight shares the settings row's version with the colors, so the colors save after it
// with no conflict
test('a Bento shop changes its spotlight, and the colors still save', async ({ page }) => {
  test.slow();
  await openBentoAppearance(page);
  const spotlight = card(page, 'Spotlight');
  await expect(spotlight.getByLabel('Word above it')).toHaveValue('Eid pick');
  await expect(spotlight.getByText('Pique polo shirt · Navy blue · M')).toBeVisible();
  await spotlight.getByRole('button', { name: 'Remove the product' }).click();
  await spotlight.getByLabel('Word above it').fill('Top pick');
  await spotlight.getByRole('button', { name: 'Save changes' }).click();
  await toastShown(page, 'Spotlight saved');
  await expect(spotlight.getByText('Pick a product')).toBeVisible();

  await page.getByLabel('Accent color', { exact: true }).fill('#FFD166');
  await card(page, 'Logo and colors').getByRole('button', { name: 'Save changes' }).click();
  await toastShown(page, 'Logo and colors saved');
});

// None yet, so the shop shows its own facts. The first save makes the row, the second changes it
// (its version came back with the first)
test('a Bento shop writes its promise cards', async ({ page }) => {
  test.slow();
  await openBentoAppearance(page);
  const promises = card(page, 'Promise cards');
  await expect(promises.getByText(/^No cards yet/)).toBeVisible();
  await promises.getByRole('button', { name: 'Add card' }).click();
  const first = promises.getByRole('group', { name: 'Card 1' });
  await first.getByLabel('Title').fill('Straight from the farm');
  await promises.getByRole('button', { name: 'Save changes' }).click();
  await toastShown(page, 'Promise cards saved');
  await expect(promises.getByText('1 of 4 cards')).toBeVisible();

  await promises.getByRole('button', { name: 'Add card' }).click();
  const second = promises.getByRole('group', { name: 'Card 2' });
  await second.getByLabel('Icon').selectOption({ label: 'Payment' });
  await second.getByLabel('Title').fill('Cash on Delivery');
  await second.getByLabel('Line under it').fill('Pay the rider when it arrives');
  await promises.getByRole('button', { name: 'Save changes' }).click();
  await toastShown(page, 'Promise cards saved');
  await expect(promises.getByText('2 of 4 cards')).toBeVisible();
});
