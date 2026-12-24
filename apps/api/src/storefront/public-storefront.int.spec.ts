import type { INestApplicationContext } from '@nestjs/common';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import {
  type Product,
  problemSchema,
  publicShopSchema,
  setupSchema,
  shopCartQuoteSchema,
  shopCategorySchema,
  shopCheckoutSettingsSchema,
  shopHomeSchema,
  type ShopListing,
  shopListingPageSchema,
  shopProductPageSchema,
  type ShopSitemap,
  shopSitemapSchema,
  shopTextPageSchema,
  unitListSchema,
  warehouseListSchema,
} from '@omnivo/contracts';
import { sql as drizzleSql } from 'drizzle-orm';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { z } from 'zod';

import {
  createTestApp,
  createTestWorker,
  eventually,
  testConfig,
  testWorkerConfig,
} from '../testing/app.js';
import {
  startPostgres,
  startRedis,
  type TestPostgres,
  type TestRedis,
} from '../testing/containers.js';
import { bearer, type SignedIn, signUp } from '../testing/http.js';
import {
  addCategory,
  addListing,
  createProduct,
  createSizedProduct,
  insertedId,
  launchShop,
  photo,
  tenantIdOf,
  variantOf,
} from '../testing/storefront.js';
import { selectListings, sitemapListings } from './listing-sql.js';
import { ShopDb } from './shop-db.js';

// Step 26f: the public shop API against a real database, as the shop's server calls it: no
// login, only the X-Shop-Host header. One launched shop, "nirvor", with a few categories and
// listings; each test adds what it needs in a category of its own, so the tests do not change
// each other's pages.
let pg: TestPostgres;
let redis: TestRedis;
let app: NestFastifyApplication;
let worker: INestApplicationContext;
let sql: postgres.Sql;
let owner: SignedIn;
let tenantId: string;
let pcs: string;
let mainWarehouse: string;
// The four listings of beforeAll, by name
let listings: { neem: string; tea: string; milk: string; old: string };
let milk: Product;

const HOST = { 'x-shop-host': 'nirvor.localhost:4331' };
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

function get(url: string, headers: Record<string, string> = HOST) {
  return app.inject({ method: 'GET', url, headers });
}

async function page(query: string): Promise<ShopListing[]> {
  const res = await get(`/public/v1/listings?${query}`);
  expect(res.statusCode, res.body).toBe(200);
  return shopListingPageSchema.parse(res.json()).items;
}

function product(name: string, salePrice: string): Promise<Product> {
  return createProduct(app, owner, pcs, name, salePrice);
}

function problemOf(res: Awaited<ReturnType<typeof get>>) {
  return problemSchema.parse(res.json());
}

beforeAll(async () => {
  [pg, redis] = await Promise.all([startPostgres(), startRedis()]);
  app = await createTestApp(testConfig({ databaseUrl: pg.appUrl, redisUrl: redis.url }));
  worker = await createTestWorker(
    testWorkerConfig({
      databaseUrl: pg.appUrl,
      workerDatabaseUrl: pg.workerUrl,
      redisUrl: redis.url,
    }),
  );
  sql = postgres(pg.superuserUrl, { max: 2 });
  owner = await signUp(app, {
    companyName: 'Nirvor Pharmacy',
    workspaceSlug: 'nirvor',
    fullName: 'Nusrat Jahan',
    email: 'nusrat@nirvor.com',
    password: 'Nirvor-pharmacy-2026',
  });
  const auth = { headers: bearer(owner.accessToken) };
  expect(
    (await app.inject({ method: 'POST', url: '/setup', payload: { industry: 'retail' }, ...auth }))
      .statusCode,
  ).toBe(200);
  await eventually(async () => {
    const setup = await app.inject({ method: 'GET', url: '/setup', ...auth });
    expect(setupSchema.parse(setup.json()).status).toBe('ready');
  });
  const warehouses = await app.inject({ method: 'GET', url: '/warehouses', ...auth });
  mainWarehouse = warehouseListSchema.parse(warehouses.json()).items[0]?.id ?? '';
  const units = await app.inject({ method: 'GET', url: '/units', ...auth });
  pcs = unitListSchema.parse(units.json()).items.find((unit) => unit.code === 'pcs')?.id ?? '';
  tenantId = await tenantIdOf(sql, 'nirvor');

  await launchShop(sql, {
    tenantId,
    subdomain: 'nirvor',
    name: 'Nirvor Pharmacy',
    warehouseId: mainWarehouse,
  });
  const skin = await addCategory(sql, tenantId, { slug: 'skin-care', name: 'Skin care' });
  const face = await addCategory(sql, tenantId, {
    slug: 'face-wash',
    name: 'Face wash',
    parentId: skin,
  });
  const drinks = await addCategory(sql, tenantId, { slug: 'beverages', name: 'Beverages' });

  const neem = await product('Neem Face Wash', '299');
  const tea = await product('Green Tea', '120');
  milk = await product('Milk Powder', '780');
  const old = await product('Old Soap', '50');
  // Old Soap is archived after it was listed: its listing stays published, and the shop hides it
  await sql`UPDATE product_variants SET archived_at = now() WHERE id = ${variantOf(old)}`;
  await sql`UPDATE products SET archived_at = now() WHERE id = ${old.id}`;
  // Milk Powder has no stock: out of stock, but still on the shelf
  await sql`
    INSERT INTO stock_balances (tenant_id, warehouse_id, product_id, variant_id, quantity)
    VALUES (${tenantId}, ${mainWarehouse}, ${neem.id}, ${variantOf(neem)}, 5),
           (${tenantId}, ${mainWarehouse}, ${tea.id}, ${variantOf(tea)}, 2)`;

  const neemId = await addListing(sql, tenantId, {
    product: neem,
    categoryId: face,
    slug: 'neem-face-wash',
    sale: { kind: 'price', value: '229' },
    publishedDaysAgo: 3,
  });
  const teaId = await addListing(sql, tenantId, {
    product: tea,
    categoryId: drinks,
    slug: 'green-tea',
    sale: { kind: 'percent', value: '10' },
    seo: { title: 'Green tea from Sylhet', description: 'Loose green tea, 100 g.' },
    publishedDaysAgo: 2,
  });
  const milkId = await addListing(sql, tenantId, {
    product: milk,
    categoryId: drinks,
    slug: 'milk-powder',
    publishedDaysAgo: 1,
  });
  const oldId = await addListing(sql, tenantId, {
    product: old,
    categoryId: skin,
    slug: 'old-soap',
    publishedDaysAgo: 0,
  });
  listings = { neem: neemId, tea: teaId, milk: milkId, old: oldId };

  // The home page: an image banner, then a row that holds the archived soap and the tea
  const collection = insertedId(
    await sql`
    INSERT INTO storefront_collections (id, tenant_id, title, icon)
    VALUES (gen_random_uuid(), ${tenantId}, 'Hot & Trending', 'fire') RETURNING id::text`,
  );
  await sql`
    INSERT INTO storefront_collection_items (tenant_id, collection_id, listing_id, position)
    VALUES (${tenantId}, ${collection}, ${listings.old}, 1),
           (${tenantId}, ${collection}, ${listings.tea}, 2)`;
  const banner = insertedId(
    await sql`
    INSERT INTO storefront_banners (id, tenant_id, kind, href, desktop_image, phone_image)
    VALUES (gen_random_uuid(), ${tenantId}, 'image', '/c/skin-care', ${sql.json(photo(3))},
      ${sql.json(photo(4))})
    RETURNING id::text`,
  );
  await sql`
    INSERT INTO storefront_home_blocks (tenant_id, position, banner_id, collection_id)
    VALUES (${tenantId}, 1, ${banner}, NULL), (${tenantId}, 2, NULL, ${collection})`;
  await sql`
    INSERT INTO storefront_pages (tenant_id, slug, sections)
    VALUES (${tenantId}, 'terms', ${sql.json([{ heading: 'Terms', body: 'Read [this](/pages/privacy).' }])})`;
}, 240_000);

afterAll(async () => {
  await sql.end();
  await worker.close();
  await app.close();
  await Promise.all([pg.container.stop(), redis.container.stop()]);
});

describe('which shop', () => {
  it('answers the shop and its categories, never cached', async () => {
    const shop = await get('/public/v1/shop');
    expect(shop.statusCode, shop.body).toBe(200);
    // Decision 24: the shop's server caches; the API never lets a proxy keep a tenant's answer
    expect(shop.headers['cache-control']).toBe('no-store');
    expect(publicShopSchema.parse(shop.json())).toMatchObject({
      name: 'Nirvor Pharmacy',
      timeZone: 'Asia/Dhaka',
      hotline: '09612-000000',
      logo: null,
      // Step 26h: only the page it has written, so the footer never links to "page not found"
      pages: ['terms'],
      // Step 29a: every shop draws Classic until it picks another design
      design: { id: 'classic' },
    });
    const tree = z.array(shopCategorySchema).parse((await get('/public/v1/categories')).json());
    // One flat list in the tenant's order (position, then name); the shop builds the tree
    expect(tree.map((category) => category.slug)).toEqual(['beverages', 'face-wash', 'skin-care']);
  });

  // Step 29a: a design id written by a newer version of the code (then rolled back) never reaches
  // the shop: the API answers Classic, so the shop always has something to draw
  it('answers Classic for a design this code does not know', async () => {
    await sql`UPDATE storefront_settings SET design = 'aurora' WHERE tenant_id = ${tenantId}`;
    try {
      const shop = await get('/public/v1/shop');
      expect(shop.statusCode, shop.body).toBe(200);
      expect(shop.json()).toMatchObject({ design: { id: 'classic' } });
    } finally {
      await sql`UPDATE storefront_settings SET design = 'classic' WHERE tenant_id = ${tenantId}`;
    }
  });

  // Step 36b: omnivo_public reads the new column (no grant of its own: 0064 grants the table)
  it('answers the owner’s description for search engines, or null', async () => {
    expect(publicShopSchema.parse((await get('/public/v1/shop')).json()).seoDescription).toBeNull();
    await sql`UPDATE storefront_settings SET seo_description = 'Original cosmetics.' WHERE tenant_id = ${tenantId}`;
    try {
      const shop = await get('/public/v1/shop');
      expect(shop.statusCode, shop.body).toBe(200);
      expect(publicShopSchema.parse(shop.json()).seoDescription).toBe('Original cosmetics.');
    } finally {
      await sql`UPDATE storefront_settings SET seo_description = NULL WHERE tenant_id = ${tenantId}`;
    }
  });

  it('finds the shop by any spelling of its host', async () => {
    for (const host of ['NIRVOR.localhost', 'nirvor.localhost.', ' nirvor.localhost ']) {
      expect((await get('/public/v1/shop', { 'x-shop-host': host })).statusCode, host).toBe(200);
    }
  });

  it('answers 404 storefront_not_found for every host that is not a launched shop', async () => {
    const hosts = ['other.localhost', 'nirvor.example.com', 'a.nirvor.localhost', 'localhost', ''];
    for (const host of hosts) {
      const res = await get('/public/v1/shop', { 'x-shop-host': host });
      expect(res.statusCode, host).toBe(404);
      expect(problemOf(res).code).toBe('storefront_not_found');
    }
    // No header at all
    expect((await get('/public/v1/shop', {})).statusCode).toBe(404);
  });

  it('closes the shop while it is not launched, and when its workspace is deleted', async () => {
    try {
      await sql`UPDATE storefront_settings SET launched_at = NULL WHERE tenant_id = ${tenantId}`;
      for (const url of [
        '/public/v1/shop',
        '/public/v1/listings',
        '/public/v1/products/green-tea',
      ]) {
        const res = await get(url);
        expect(res.statusCode, url).toBe(404);
        expect(problemOf(res).code).toBe('storefront_not_found');
      }
    } finally {
      await sql`UPDATE storefront_settings SET launched_at = now() WHERE tenant_id = ${tenantId}`;
    }
    try {
      await sql`UPDATE tenants SET deleted_at = now() WHERE id = ${tenantId}`;
      expect(problemOf(await get('/public/v1/shop')).code).toBe('storefront_not_found');
    } finally {
      await sql`UPDATE tenants SET deleted_at = NULL WHERE id = ${tenantId}`;
    }
    expect((await get('/public/v1/shop')).statusCode).toBe(200);
  });
});

describe('the cards', () => {
  it('shows only published listings of products that are not archived', async () => {
    const all = await page('');
    expect(all.map((card) => card.slug)).toEqual(['milk-powder', 'green-tea', 'neem-face-wash']);
    expect(all.find((card) => card.slug === 'neem-face-wash')).toMatchObject({
      price: '229.0000',
      compareAtPrice: '299.0000',
      discount: { kind: 'amount', value: '70.0000' },
      inStock: true,
      packSize: '150ml',
    });
    // A card has one photo, the small one
    expect(all[0]?.images).toHaveLength(1);
    expect(all[0]?.images[0]?.url).toMatch(
      /\/storefront\/0{8}-0{4}-4000-8000-0{11}1\/small\.webp$/,
    );
    expect(all.find((card) => card.slug === 'milk-powder')?.inStock).toBe(false);
  });

  it('hides a draft, an archived variant and a variant with no price', async () => {
    const category = await addCategory(sql, tenantId, { slug: 'hidden', name: 'Hidden' });
    const draft = await product('Draft Lotion', '150');
    const archived = await product('Archived Lotion', '150');
    const noPrice = await product('Unpriced Lotion', '150');
    const ownPrice = await product('Own Price Lotion', '150');
    await addListing(sql, tenantId, {
      product: draft,
      categoryId: category,
      slug: 'draft-lotion',
      publishedDaysAgo: null,
    });
    await addListing(sql, tenantId, {
      product: archived,
      categoryId: category,
      slug: 'archived-lotion',
    });
    await addListing(sql, tenantId, {
      product: noPrice,
      categoryId: category,
      slug: 'unpriced-lotion',
    });
    await addListing(sql, tenantId, {
      product: ownPrice,
      categoryId: category,
      slug: 'own-price-lotion',
      priceOverride: '175',
    });
    // Only the variant is archived, not the product
    await sql`UPDATE product_variants SET archived_at = now() WHERE id = ${variantOf(archived)}`;
    // Decision 2: no price of its own and none on the variant
    await sql`UPDATE product_variants SET sale_price = NULL WHERE id IN (${variantOf(noPrice)}, ${variantOf(ownPrice)})`;

    const shown = await page('category=hidden');
    // The listing's own price is enough, even when the variant has none
    expect(shown.map((card) => [card.slug, card.price])).toEqual([
      ['own-price-lotion', '175.0000'],
    ]);
    for (const slug of ['draft-lotion', 'archived-lotion', 'unpriced-lotion', 'old-soap']) {
      expect((await get(`/public/v1/products/${slug}`)).statusCode, slug).toBe(404);
    }
  });

  // listing-sql.ts works the price out in SQL (to filter and sort by it) and the card in
  // TypeScript (listingPricing). If the two ever differ, a "From ৳100" filter shows a ৳99 card,
  // or the cards of "Price: low to high" come out of order. So every kind of sale, and every way a
  // sale is not on, is checked both ways: the card the API answers, and the SQL's own column
  it('works out the same price in SQL as on the card, for every kind of sale', async () => {
    const category = await addCategory(sql, tenantId, { slug: 'sales', name: 'Sales' });
    const now = Date.now();
    // Whole seconds: the API sends the end back as saleUntil, and the test compares it. Postgres
    // writes it to the microsecond (isoText in listing-sql.ts), still an ISO time for Date.parse
    const tomorrow = new Date(Math.floor((now + DAY) / 1000) * 1000);
    const cases: {
      slug: string;
      regular: string;
      override?: string;
      sale: { kind: 'percent' | 'amount' | 'price'; value: string; startsAt?: Date; endsAt?: Date };
      expected: Pick<ShopListing, 'price' | 'compareAtPrice' | 'discount' | 'saleUntil'>;
    }[] = [
      {
        // 10% of ৳249.95 is ৳24.995: half up to ৳25.00, in Postgres's round() and in percentOfMoney
        slug: 'percent-rounds',
        regular: '249.95',
        sale: { kind: 'percent', value: '10' },
        expected: {
          price: '224.9500',
          compareAtPrice: '249.9500',
          discount: { kind: 'percent', value: 10 },
          saleUntil: null,
        },
      },
      {
        slug: 'amount-off',
        regular: '299',
        sale: { kind: 'amount', value: '50' },
        expected: {
          price: '249.0000',
          compareAtPrice: '299.0000',
          discount: { kind: 'amount', value: '50.0000' },
          saleUntil: null,
        },
      },
      {
        // The listing's own price is the regular price; the variant's ৳999 is not used
        slug: 'set-price-on-override',
        regular: '999',
        override: '500',
        sale: { kind: 'price', value: '425' },
        expected: {
          price: '425.0000',
          compareAtPrice: '500.0000',
          discount: { kind: 'amount', value: '75.0000' },
          saleUntil: null,
        },
      },
      {
        slug: 'running-window',
        regular: '299',
        sale: { kind: 'amount', value: '30', startsAt: new Date(now - HOUR), endsAt: tomorrow },
        expected: {
          price: '269.0000',
          compareAtPrice: '299.0000',
          discount: { kind: 'amount', value: '30.0000' },
          saleUntil: tomorrow.toISOString().replace('.000Z', '.000000Z'),
        },
      },
      {
        slug: 'not-started',
        regular: '299',
        sale: { kind: 'percent', value: '20', startsAt: new Date(now + DAY) },
        expected: { price: '299.0000', compareAtPrice: null, discount: null, saleUntil: null },
      },
      {
        // Decision 11: the end is exclusive, so a sale that ended a minute ago is off
        slug: 'ended',
        regular: '299',
        sale: {
          kind: 'percent',
          value: '20',
          startsAt: new Date(now - 2 * DAY),
          endsAt: new Date(now - 60_000),
        },
        expected: { price: '299.0000', compareAtPrice: null, discount: null, saleUntil: null },
      },
      {
        // Decision 9: "sell at ৳350" when it costs ৳299 takes nothing off: no sale
        slug: 'price-above-regular',
        regular: '299',
        sale: { kind: 'price', value: '350' },
        expected: { price: '299.0000', compareAtPrice: null, discount: null, saleUntil: null },
      },
      {
        // …and neither does a sale that would give it away
        slug: 'everything-off',
        regular: '299',
        sale: { kind: 'amount', value: '299' },
        expected: { price: '299.0000', compareAtPrice: null, discount: null, saleUntil: null },
      },
    ];
    for (const [index, c] of cases.entries()) {
      const made = await product(`Sale case ${String(index)}`, c.regular);
      await addListing(sql, tenantId, {
        product: made,
        categoryId: category,
        slug: c.slug,
        sale: c.sale,
        ...(c.override !== undefined && { priceOverride: c.override }),
      });
    }

    const cards = await page('category=sales');
    expect(cards).toHaveLength(cases.length);
    // The price column of listing-sql.ts's subquery, read the way the API reads it (as
    // omnivo_public, in this shop, at one moment). The card's price is listingPricing's
    const rows = await app
      .get(ShopDb)
      .read(HOST['x-shop-host'], (tx, shop) =>
        selectListings(tx, shop, drizzleSql`WHERE shown.category_id = ${category}::uuid`),
      );
    const sqlPrice = new Map(rows.map((row) => [row.slug, row.price]));
    for (const c of cases) {
      const card = cards.find((one) => one.slug === c.slug);
      expect(card, c.slug).toMatchObject(c.expected);
      // The same text: numeric(19,4) in Postgres, 4 decimals in the contracts' money helpers
      expect(sqlPrice.get(c.slug), c.slug).toBe(card?.price);
    }
    // The filter is in whole taka: ৳224.95 is under 225 and over 224
    expect((await page('category=sales&maxPrice=224')).map((one) => one.slug)).not.toContain(
      'percent-rounds',
    );
    expect((await page('category=sales&minPrice=225')).map((one) => one.slug)).not.toContain(
      'percent-rounds',
    );
    // The SQL's on_sale is the card's struck-out price: "Offer" shows exactly those
    const offer = await page('category=sales&offer=1');
    expect(offer.map((card) => card.slug).sort()).toEqual(
      cards
        .filter((card) => card.compareAtPrice !== null)
        .map((card) => card.slug)
        .sort(),
    );
    // And the cards come in the order of the prices the shopper pays
    const ascending = (await page('category=sales&sort=price_asc')).map((card) =>
      Number(card.price),
    );
    expect(ascending).toEqual([...ascending].sort((a, b) => a - b));
  });

  it('counts stock in the shop warehouse only, over all its batches', async () => {
    const category = await addCategory(sql, tenantId, { slug: 'stock', name: 'Stock' });
    const [factory] = z.array(z.object({ id: z.uuid() })).parse(
      await sql`
      INSERT INTO warehouses (id, tenant_id, branch_id, code, name)
      SELECT gen_random_uuid(), tenant_id, branch_id, 'FACTORY', 'Factory store'
        FROM warehouses WHERE id = ${mainWarehouse}
      RETURNING id::text`,
    );
    const balance = async (made: Product, warehouseId: string, quantities: string[]) => {
      for (const [index, quantity] of quantities.entries()) {
        const batch = insertedId(
          await sql`
          INSERT INTO batches (id, tenant_id, product_id, variant_id, lot_number)
          VALUES (gen_random_uuid(), ${tenantId}, ${made.id}, ${variantOf(made)},
            ${`${made.id.slice(0, 8)}-${warehouseId.slice(0, 4)}-${String(index)}`})
          RETURNING id::text`,
        );
        await sql`
          INSERT INTO stock_balances (tenant_id, warehouse_id, product_id, variant_id, batch_id, quantity)
          VALUES (${tenantId}, ${warehouseId}, ${made.id}, ${variantOf(made)}, ${batch}, ${quantity})`;
      }
    };
    const more = await product('Sold Short Plenty', '90');
    const none = await product('Sold Short Even', '90');
    const elsewhere = await product('Factory Only', '90');
    // Step 20a's sold-short: one batch below zero, another above. 3 − 1 = 2 left
    await balance(more, mainWarehouse, ['3', '-1']);
    // 1 − 1 = nothing left
    await balance(none, mainWarehouse, ['1', '-1']);
    // Ten in the factory store, none in the shop's warehouse
    await balance(elsewhere, factory?.id ?? '', ['10']);
    for (const made of [more, none, elsewhere]) {
      await addListing(sql, tenantId, {
        product: made,
        categoryId: category,
        slug: made.name.toLowerCase().replaceAll(' ', '-'),
      });
    }

    const cards = await page('category=stock&sort=name');
    expect(cards.map((card) => [card.slug, card.inStock])).toEqual([
      ['factory-only', false],
      ['sold-short-even', false],
      ['sold-short-plenty', true],
    ]);
    expect((await page('category=stock&inStock=1')).map((card) => card.slug)).toEqual([
      'sold-short-plenty',
    ]);
  });

  it('filters by category tree, words, price, stock and offer, and sorts', async () => {
    // A parent category shows its children's listings too
    expect((await page('category=skin-care')).map((card) => card.slug)).toEqual(['neem-face-wash']);
    // Every word must match: "beverages" the category, "tea" the name
    expect((await page('q=beverages%20tea')).map((card) => card.slug)).toEqual(['green-tea']);
    // Part of the SKU (NEEMFACEWASH), in any case
    expect((await page('q=nee')).map((card) => card.slug)).toEqual(['neem-face-wash']);
    expect(
      (await page('category=beverages&offer=1&inStock=1&maxPrice=200')).map((card) => card.slug),
    ).toEqual(['green-tea']);
    expect((await page('category=beverages&sort=price_desc')).map((card) => card.price)).toEqual([
      '780.0000',
      '108.0000',
    ]);
    // An unknown category finds nothing (decision 31), never every listing
    expect(await page('category=no-such-category')).toEqual([]);
    const bad = await get('/public/v1/listings?cursor=bad');
    expect(bad.statusCode).toBe(400);
    expect(problemOf(bad).code).toBe('invalid_cursor');
  });
});

describe('the product page', () => {
  it('answers the gallery, the description as escaped HTML, SEO and the related cards', async () => {
    const res = await get('/public/v1/products/green-tea');
    expect(res.statusCode, res.body).toBe(200);
    const { product: tea, related } = shopProductPageSchema.parse(res.json());
    // Both photos, large
    expect(tea.images).toHaveLength(2);
    for (const image of tea.images)
      expect(image.url).toMatch(/\/storefront\/[0-9a-f-]{36}\/large\.webp$/);
    // Decision 8: the tenant's words are text, never HTML; the <script> is shown, not run
    expect(tea.descriptionHtml).toBe(
      '<section><h2>Key benefits</h2><ul><li>Controls <strong>oil</strong></li><li>&lt;script&gt;x&lt;/script&gt;</li></ul></section>',
    );
    expect(tea).toMatchObject({
      sku: 'GREENTEA',
      unitName: 'Pieces',
      seo: { title: 'Green tea from Sylhet', description: 'Loose green tea, 100 g.' },
    });
    // The same category, newest first, without the product itself
    expect(related.map((card) => card.slug)).toEqual(['milk-powder']);
  });

  it('fills SEO from the name and the description when the tenant left it empty', async () => {
    const { product: neem } = shopProductPageSchema.parse(
      (await get('/public/v1/products/neem-face-wash')).json(),
    );
    expect(neem.seo.title).toBe('Neem Face Wash');
    expect(neem.seo.description).toContain('Controls oil');
    expect((await get('/public/v1/products/nothing-here')).statusCode).toBe(404);
  });

  it('refuses to delete a product the shop lists', async () => {
    const res = await app.inject({
      method: 'DELETE',
      url: `/products/${milk.id}?version=${String(milk.version)}`,
      headers: bearer(owner.accessToken),
    });
    expect(res.statusCode).toBe(409);
    expect(problemOf(res).code).toBe('product_in_use');
  });
});

describe('the home page', () => {
  it('answers no hero, and the blocks without the hidden listings', async () => {
    const home = shopHomeSchema.parse((await get('/public/v1/home')).json());
    expect(home.hero).toBeNull();
    expect(home.featured.map((card) => card.slug)).toContain('green-tea');
    expect(home.blocks.map((block) => block.kind)).toEqual(['image', 'collection']);
    const [banner, row] = home.blocks;
    expect(banner?.kind === 'image' && banner.desktopImage.url).toMatch(/\/wide\.webp$/);
    // The archived soap is left out of its row
    expect(row?.kind === 'collection' && row.collection.listings.map((card) => card.slug)).toEqual([
      'green-tea',
    ]);
  });

  it('answers the hero once, and leaves out a row with nothing to show', async () => {
    const hero = insertedId(
      await sql`
      INSERT INTO storefront_banners (id, tenant_id, kind, href, desktop_image, phone_image,
        headline, button_label, background_color, panel_color, button_color, button_text_color)
      VALUES (gen_random_uuid(), ${tenantId}, 'hero', '/c/beverages', ${sql.json(photo(5))},
        ${sql.json(photo(6))}, 'Fresh from Sylhet', 'Shop tea', '#eee0d8', '#e7d1b2', '#8b471f',
        '#ffffff')
      RETURNING id::text`,
    );
    const empty = insertedId(
      await sql`
      INSERT INTO storefront_collections (id, tenant_id, title)
      VALUES (gen_random_uuid(), ${tenantId}, 'Gone for now') RETURNING id::text`,
    );
    await sql`
      INSERT INTO storefront_collection_items (tenant_id, collection_id, listing_id, position)
      VALUES (${tenantId}, ${empty}, ${listings.old}, 1)`;
    // Decision 21: the hero put in the blocks too, and the row of only the archived soap
    await sql`
      INSERT INTO storefront_home_blocks (tenant_id, position, banner_id, collection_id)
      VALUES (${tenantId}, 3, ${hero}, NULL), (${tenantId}, 4, NULL, ${empty})`;

    const home = shopHomeSchema.parse((await get('/public/v1/home')).json());
    expect(home.hero).toMatchObject({
      headline: 'Fresh from Sylhet',
      colors: { panel: '#e7d1b2' },
    });
    expect(home.hero?.desktopImage.url).toMatch(/\/wide\.webp$/);
    expect(home.hero?.phoneImage.url).toMatch(/\/large\.webp$/);
    expect(home.blocks.map((block) => block.kind)).toEqual(['image', 'collection']);
  });
});

describe('the checkout', () => {
  it('quotes a cart from the shop price and stock', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/public/v1/cart/quote',
      headers: HOST,
      payload: {
        lines: [
          { listingId: listings.neem, quantity: 2 },
          { listingId: listings.milk, quantity: 1 },
          { listingId: listings.old, quantity: 1 },
          // Not a uuid: unavailable, never a 500 from a ::uuid cast
          { listingId: 'lst-not-a-uuid', quantity: 1 },
        ],
        zoneId: 'inside_dhaka',
        couponCode: 'welcome10',
      },
    });
    expect(res.statusCode, res.body).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    const quote = shopCartQuoteSchema.parse(res.json());
    expect(quote.lines.map((line) => line.status)).toEqual([
      'available',
      'out_of_stock',
      'unavailable',
      'unavailable',
    ]);
    // 2 × ৳229; the milk is out of stock, so it is not in the subtotal. Coupons come in step 27
    expect(quote).toMatchObject({
      subtotal: '458.0000',
      deliveryCharge: '80.0000',
      total: '538.0000',
      coupon: { status: 'refused', code: 'WELCOME10' },
    });
    // Step 29c: Bento's cart bar, ৳1,000 − ৳458. Read from the raw answer: the parse above would
    // fill in null for a field the API left out, and this test would still pass
    expect(res.json()).toMatchObject({
      freeDeliveryFrom: '1000.0000',
      freeDeliveryLeft: '542.0000',
    });
  });

  it('answers the checkout settings and the text pages', async () => {
    const settings = shopCheckoutSettingsSchema.parse(
      (await get('/public/v1/checkout-settings')).json(),
    );
    expect(settings).toMatchObject({
      zones: [{ id: 'inside_dhaka', name: 'Inside Dhaka', charge: '80' }],
      freeDeliveryFrom: '1000.0000',
      minimumOrder: '300.0000',
    });
    const terms = shopTextPageSchema.parse((await get('/public/v1/pages/terms')).json());
    expect(terms.html).toBe(
      '<section><h2>Terms</h2><p>Read <a href="/pages/privacy">this</a>.</p></section>',
    );
    // A page the tenant has not written is not there
    expect((await get('/public/v1/pages/about')).statusCode).toBe(404);
  });
});

describe('paging', () => {
  it('walks 25 listings with a cursor in every sort, each one once', async () => {
    const category = await addCategory(sql, tenantId, { slug: 'paging', name: 'Paging' });
    for (let n = 0; n < 25; n += 1) {
      // Five prices and the same day for all: many ties, which only the id can order
      const made = await product(`Page item ${String(n)}`, String(100 + (n % 5)));
      await addListing(sql, tenantId, {
        product: made,
        categoryId: category,
        slug: `page-item-${String(n)}`,
        publishedDaysAgo: 4,
      });
    }
    for (const sort of ['newest', 'price_asc', 'price_desc', 'name']) {
      const seen: string[] = [];
      let cursor: string | null = null;
      do {
        const after: string = cursor === null ? '' : `&cursor=${cursor}`;
        const res = await get(`/public/v1/listings?category=paging&sort=${sort}${after}`);
        expect(res.statusCode, res.body).toBe(200);
        const next = shopListingPageSchema.parse(res.json());
        seen.push(...next.items.map((card) => card.id));
        cursor = next.nextCursor;
      } while (cursor !== null);
      expect(seen, sort).toHaveLength(25);
      expect(new Set(seen).size, sort).toBe(25);
    }
    // The home page's cursor goes on where its grid stops, grouped or not (Bento's phone home grows
    // in place from it)
    for (const group of ['', 'group=product']) {
      const home = shopHomeSchema.parse((await get(`/public/v1/home?${group}`)).json());
      expect(home.hasMoreFeatured).toBe(true);
      const after = await get(`/public/v1/listings?${group}&cursor=${home.featuredCursor ?? ''}`);
      expect(after.statusCode, after.body).toBe(200);
      const shown = new Set(home.featured.map((card) => card.id));
      const { items } = shopListingPageSchema.parse(after.json());
      expect(items.length).toBeGreaterThan(0);
      expect(items.some((card) => shown.has(card.id))).toBe(false);
    }
    // A cursor of one sort is refused in another
    const first = shopListingPageSchema.parse(
      (await get('/public/v1/listings?category=paging&sort=price_asc')).json(),
    );
    const mixed = await get(
      `/public/v1/listings?category=paging&sort=newest&cursor=${first.nextCursor ?? ''}`,
    );
    expect(mixed.statusCode).toBe(400);
  });
});

// Step 40: the search by sound (pass 1) and by close words (pass 2), docs/step-40-shop-fuzzy-search.en.md.
// Each test searches inside a category of its own, so the other tests' listings never match
describe('search by sound and by close words', () => {
  async function search(query: string) {
    const res = await get(`/public/v1/listings?${query}`);
    expect(res.statusCode, res.body).toBe(200);
    return shopListingPageSchema.parse(res.json());
  }
  const slugsOf = (answer: { items: ShopListing[] }) =>
    answer.items.map((card) => card.slug).sort();

  let sound: string;
  beforeAll(async () => {
    sound = await addCategory(sql, tenantId, { slug: 'sound', name: 'Sound' });
    for (const [name, slug] of [
      ['Dano Daily Pushti Milk', 'dano-daily'],
      ['Pusti Plus Powder', 'pusti-plus'],
      ['Dabo Spice Mix', 'dabo-spice'],
    ] as const) {
      await addListing(sql, tenantId, {
        product: await product(name, '100'),
        categoryId: sound,
        slug,
      });
    }
  });

  it('finds another spelling and Bangla by the sound, in pass 1', async () => {
    const pusti = await search('category=sound&q=pusti');
    expect(pusti.match).toBe('exact');
    // "Pusti" by the text, "Pushti" by the key
    expect(slugsOf(pusti)).toEqual(['dano-daily', 'pusti-plus']);
    expect(slugsOf(await search(`category=sound&q=${encodeURIComponent('পুষ্টি')}`))).toEqual([
      'dano-daily',
      'pusti-plus',
    ]);
  });

  it('finds close words only when nothing matches exactly', async () => {
    const dalo = await search('category=sound&q=dalo');
    expect(dalo.match).toBe('similar');
    expect(slugsOf(dalo)).toEqual(['dabo-spice', 'dano-daily']);
    // Grouped (a design with variant_chips) the same
    expect((await search('category=sound&q=dalo&group=product')).match).toBe('similar');
    // One exact match: only that one, never the close ones beside it (decision Q2)
    const dabo = await search('category=sound&q=dabo');
    expect(dabo).toMatchObject({ match: 'exact' });
    expect(slugsOf(dabo)).toEqual(['dabo-spice']);
    // Three letters: no close words (decision Q4)
    expect(await search('category=sound&q=dal')).toMatchObject({ items: [], match: 'exact' });
    // Two words: one exact, one close (pass 2 keeps pass 1's parts)
    expect(slugsOf(await search('category=sound&q=pushti%20mulk'))).toEqual(['dano-daily']);
  });

  it('keeps Load More in pass 2, even when an exact match comes in between', async () => {
    const category = await addCategory(sql, tenantId, {
      slug: 'close-paging',
      name: 'Close paging',
    });
    for (let n = 0; n < 21; n += 1) {
      await addListing(sql, tenantId, {
        product: await product(`Dano Close ${String(n)}`, '100'),
        categoryId: category,
        slug: `dano-close-${String(n)}`,
        publishedDaysAgo: 2,
      });
    }
    const first = await search('category=close-paging&q=dalo');
    expect(first.match).toBe('similar');
    expect(first.items).toHaveLength(20);
    // An exact "dalo" now: pass 1 would find it, but the cursor stays in pass 2
    await addListing(sql, tenantId, {
      product: await product('Dalo Exact', '100'),
      categoryId: category,
      slug: 'dalo-exact',
      publishedDaysAgo: 3,
    });
    const second = await search(`category=close-paging&q=dalo&cursor=${first.nextCursor ?? ''}`);
    expect(second.match).toBe('similar');
    expect(second.items.map((card) => card.slug)).toEqual(expect.arrayContaining(['dalo-exact']));
    expect(second.items).toHaveLength(2);
    // A pass 2 cursor is refused on a grouped page, like any other cursor of the other kind
    const mixed = await get(
      `/public/v1/listings?category=close-paging&q=dalo&group=product&cursor=${first.nextCursor ?? ''}`,
    );
    expect(mixed.statusCode).toBe(400);
  });

  it('makes the key again when a listing is renamed, and finds a Bangla category by Banglish', async () => {
    const spices = await addCategory(sql, tenantId, { slug: 'spices', name: 'Spices' });
    const turmeric = await addListing(sql, tenantId, {
      product: await product('Turmeric Powder', '90'),
      categoryId: spices,
      slug: 'turmeric-powder',
    });
    expect((await search('category=spices&q=holud')).items).toEqual([]);
    // The generated column: no code writes the key, Postgres does on every update
    await sql`UPDATE storefront_listings SET name = 'হলুদ গুঁড়া' WHERE id = ${turmeric}`;
    expect(slugsOf(await search('category=spices&q=holud'))).toEqual(['turmeric-powder']);
    // A category's second name, by its sound
    await sql`UPDATE storefront_categories SET alt_name = 'মশলা' WHERE id = ${spices}`;
    expect(slugsOf(await search('q=moshla'))).toEqual(['turmeric-powder']);
  });
});

// Step 29b: the shared data some designs draw (guide section 8). A Classic shop gets every field
// too, empty unless the tenant filled it, and the tests above show its answers did not change
describe('shared data for the designs', () => {
  it('sends the second names, icons and tints, and searches the second names', async () => {
    const honey = await addCategory(sql, tenantId, { slug: 'honey', name: 'Honey' });
    const oils = await addCategory(sql, tenantId, { slug: 'oils', name: 'Oils' });
    await sql`
      UPDATE storefront_categories SET alt_name = 'মধু', icon = 'honey', tint = 'amber'
       WHERE id = ${honey}`;
    // Keys a newer version might write: no DB check refuses them (decision 7), the read drops them
    await sql`UPDATE storefront_categories SET icon = 'rocket', tint = 'neon' WHERE id = ${oils}`;
    await addListing(sql, tenantId, {
      product: await product('Sundarban Honey', '650'),
      categoryId: honey,
      slug: 'sundarban-honey',
    });
    const oil = await addListing(sql, tenantId, {
      product: await product('Mustard Oil', '320'),
      categoryId: oils,
      slug: 'mustard-oil',
    });
    await sql`UPDATE storefront_listings SET alt_name = 'সরিষার তেল' WHERE id = ${oil}`;

    const tree = z.array(shopCategorySchema).parse((await get('/public/v1/categories')).json());
    expect(tree.find((category) => category.slug === 'honey')).toMatchObject({
      altName: 'মধু',
      icon: 'honey',
      tint: 'amber',
    });
    expect(tree.find((category) => category.slug === 'oils')).toMatchObject({
      altName: null,
      icon: null,
      tint: null,
    });
    // The listing's own second name, on its card
    expect(await page('q=সরিষার')).toMatchObject([{ slug: 'mustard-oil', altName: 'সরিষার তেল' }]);
    // The category's second name finds the listings in it, like its name does
    expect((await page('q=মধু')).map((card) => card.slug)).toEqual(['sundarban-honey']);
    // A listing with no second name says so; it is never ''
    expect((await page('q=sundarban'))[0]?.altName).toBeNull();
  });

  it('filters by a badge, and refuses a badge it does not know', async () => {
    const organic = await addCategory(sql, tenantId, { slug: 'organic-test', name: 'Badge test' });
    const rice = await addListing(sql, tenantId, {
      product: await product('Kalijira Rice', '180'),
      categoryId: organic,
      slug: 'kalijira-rice',
    });
    await addListing(sql, tenantId, {
      product: await product('Miniket Rice', '95'),
      categoryId: organic,
      slug: 'miniket-rice',
    });
    await sql`UPDATE storefront_listings SET badges = '{organic,new}' WHERE id = ${rice}`;
    expect((await page('category=organic-test&badge=organic')).map((card) => card.slug)).toEqual([
      'kalijira-rice',
    ]);
    expect(await page('category=organic-test&badge=seasonal')).toEqual([]);
    // Only the shop's server calls this route, and it sends only the badges it knows
    expect((await get('/public/v1/listings?badge=halal')).statusCode).toBe(400);
  });

  it('answers the tiles in the order they were added, at most four, never in the blocks', async () => {
    const titles = ['Honey week', 'Organic staples', 'Ramadan basket', 'Winter oils', 'Fifth'];
    for (const [index, headline] of titles.entries()) {
      await sql`
        INSERT INTO storefront_banners (id, tenant_id, kind, href, headline, eyebrow,
          background_color, text_color, tile_image, created_at)
        VALUES (gen_random_uuid(), ${tenantId}, 'tile', '/c/honey', ${headline},
          ${index === 0 ? 'This week' : null}, '#0b3b24', '#ffffff',
          ${index === 0 ? sql.json(photo(8)) : null}, now() - make_interval(mins => ${10 - index}))`;
    }
    const home = shopHomeSchema.parse((await get('/public/v1/home')).json());
    expect(home.tiles.map((tile) => tile.headline)).toEqual(titles.slice(0, 4));
    expect(home.tiles[0]).toMatchObject({
      kind: 'tile',
      href: '/c/honey',
      eyebrow: 'This week',
      colors: { background: '#0b3b24', text: '#ffffff' },
    });
    expect(home.tiles[0]?.image?.url).toMatch(/\/small\.webp$/);
    expect(home.tiles[1]?.image).toBeNull();
    // The blocks are the image banner and the row, as before the tiles
    expect(home.blocks.map((block) => block.kind)).toEqual(['image', 'collection']);
  });

  it('answers the spotlight only while the shop shows its listing', async () => {
    const spotlight = async () =>
      shopHomeSchema.parse((await get('/public/v1/home')).json()).spotlight;
    expect(await spotlight()).toBeNull();
    try {
      await sql`
        UPDATE storefront_settings
           SET spotlight_listing_id = ${listings.tea}, spotlight_eyebrow = 'Best seller'
         WHERE tenant_id = ${tenantId}`;
      const shown = await spotlight();
      expect(shown).toMatchObject({ eyebrow: 'Best seller', listing: { slug: 'green-tea' } });
      // One photo, large: the spotlight is drawn big
      expect(shown?.listing.images.map((image) => image.url)).toEqual([
        expect.stringMatching(/\/large\.webp$/),
      ]);
      // The soap's product is archived: the listing left the shop, so no spotlight
      await sql`
        UPDATE storefront_settings SET spotlight_listing_id = ${listings.old}, spotlight_eyebrow = NULL
         WHERE tenant_id = ${tenantId}`;
      expect(await spotlight()).toBeNull();
      // Milk Powder is out of stock, but in the shop: it shows, with the design's own eyebrow
      await sql`
        UPDATE storefront_settings SET spotlight_listing_id = ${listings.milk}
         WHERE tenant_id = ${tenantId}`;
      expect(await spotlight()).toMatchObject({
        eyebrow: null,
        listing: { slug: 'milk-powder', inStock: false },
      });
    } finally {
      await sql`
        UPDATE storefront_settings SET spotlight_listing_id = NULL, spotlight_eyebrow = NULL
         WHERE tenant_id = ${tenantId}`;
    }
  });

  it('sends the collection subtitle, and the hero highlight and square picture', async () => {
    await sql`
      UPDATE storefront_collections SET subtitle = 'Most loved this week'
       WHERE tenant_id = ${tenantId} AND title = 'Hot & Trending'`;
    // The hero of "answers the hero once" above
    await sql`
      UPDATE storefront_banners
         SET headline_highlight = 'Sylhet', highlight_color = '#b4430c', tile_image = ${sql.json(photo(9))}
       WHERE tenant_id = ${tenantId} AND kind = 'hero'`;
    let home = shopHomeSchema.parse((await get('/public/v1/home')).json());
    const row = home.blocks.find((block) => block.kind === 'collection');
    expect(row?.kind === 'collection' && row.collection.subtitle).toBe('Most loved this week');
    expect(home.hero).toMatchObject({
      headline: 'Fresh from Sylhet',
      headlineHighlight: 'Sylhet',
      highlightColor: '#b4430c',
    });
    expect(home.hero?.tileImage?.url).toMatch(/\/large\.webp$/);

    // A headline changed by hand that lost the part: neither is sent, the picture still is
    try {
      await sql`
        UPDATE storefront_banners SET headline = 'Fresh from the hills'
         WHERE tenant_id = ${tenantId} AND kind = 'hero'`;
      home = shopHomeSchema.parse((await get('/public/v1/home')).json());
      expect(home.hero).toMatchObject({ headlineHighlight: null, highlightColor: null });
      expect(home.hero?.tileImage).not.toBeNull();
    } finally {
      await sql`
        UPDATE storefront_banners SET headline = 'Fresh from Sylhet'
         WHERE tenant_id = ${tenantId} AND kind = 'hero'`;
    }
  });

  it('answers the settings of the design the shop draws, and defaults for a shape it cannot read', async () => {
    const design = async () => publicShopSchema.parse((await get('/public/v1/shop')).json()).design;
    const promises = [{ icon: 'origin', title: 'From Sundarban', line: 'Honey from the forest' }];
    // A Classic shop has no settings of its own
    expect(await design()).toEqual({ id: 'classic', settings: {} });
    await sql`
      INSERT INTO storefront_design_settings (tenant_id, design, settings)
      VALUES (${tenantId}, 'bento', ${sql.json({ promises })})`;
    // Bento's row is kept for later, and a Classic shop still answers Classic's
    expect(await design()).toEqual({ id: 'classic', settings: {} });
    try {
      await sql`UPDATE storefront_settings SET design = 'bento' WHERE tenant_id = ${tenantId}`;
      expect(await design()).toEqual({ id: 'bento', settings: { promises } });
      // A shape an older or a newer version wrote: Bento's defaults, never a failed answer
      await sql`
        UPDATE storefront_design_settings SET settings = '{"promises": "four"}'
         WHERE tenant_id = ${tenantId} AND design = 'bento'`;
      expect(await design()).toEqual({ id: 'bento', settings: { promises: [] } });
    } finally {
      await sql`UPDATE storefront_settings SET design = 'classic' WHERE tenant_id = ${tenantId}`;
    }
  });
});

// Step 29b.4 (variant_chips): group=product, one card per product with its sizes as chips. The
// sizes are listings of one product's variants. Mustard Flower Honey: 250 g (out of stock), 500 g
// and 1 kg. Cow Ghee: 400 g and 900 g, both out of stock, listed with no pack size, so their chips
// are named by the variants. Black Seed Oil: one listing, so no chips
describe('grouped cards (variant_chips)', () => {
  let honey: Product;
  let ghee: Product;
  const SLUGS = ['honey-250', 'honey-500', 'honey-1kg', 'ghee-400', 'ghee-900', 'black-seed-oil'];

  async function home(query = ''): Promise<z.infer<typeof shopHomeSchema>> {
    const res = await get(`/public/v1/home${query}`);
    expect(res.statusCode, res.body).toBe(200);
    return shopHomeSchema.parse(res.json());
  }

  function variant(made: Product, index: number): string {
    return made.variants[index]?.id ?? '';
  }

  // Stock in the shop's warehouse, so the variant's listing is in stock
  async function stock(made: Product, index: number): Promise<void> {
    await sql`
      INSERT INTO stock_balances (tenant_id, warehouse_id, product_id, variant_id, quantity)
      VALUES (${tenantId}, ${mainWarehouse}, ${made.id}, ${variant(made, index)}, 4)`;
  }

  beforeAll(async () => {
    const sized = await addCategory(sql, tenantId, { slug: 'sized', name: 'Sized' });
    honey = await createSizedProduct(app, owner, pcs, 'Mustard Flower Honey', [
      { size: '250 g', salePrice: '200' },
      { size: '500 g', salePrice: '340' },
      { size: '1 kg', salePrice: '650' },
    ]);
    ghee = await createSizedProduct(app, owner, pcs, 'Cow Ghee', [
      { size: '400 g', salePrice: '520' },
      { size: '900 g', salePrice: '1100' },
    ]);
    const oil = await product('Black Seed Oil', '450');
    await stock(honey, 1);
    await stock(honey, 2);
    await stock(oil, 0);
    // Published days apart, so "Newest" has one known order, and older than every other test's
    // listing, so they never land on a first page of /c/all that another test reads
    const sizes: [Product, number, string, string][] = [
      [honey, 0, 'honey-250', '250 g'],
      [honey, 1, 'honey-500', '500 g'],
      [honey, 2, 'honey-1kg', '1 kg'],
      [ghee, 0, 'ghee-400', ''],
      [ghee, 1, 'ghee-900', ''],
      [oil, 0, 'black-seed-oil', '100 ml'],
    ];
    for (const [index, [made, at, slug, packSize]] of sizes.entries()) {
      await addListing(sql, tenantId, {
        product: made,
        variantId: variant(made, at),
        categoryId: sized,
        slug,
        packSize,
        publishedDaysAgo: 30 + index,
      });
    }
  });

  it('groups the sizes of a product on one card, and leaves the plain answer as it was', async () => {
    // Without group: one card per listing, with no chips, as before 29b.4
    const plain = await page('category=sized');
    expect(plain.map((card) => card.slug)).toEqual(SLUGS);
    expect(plain.every((card) => card.options.length === 0)).toBe(true);

    const grouped = await page('category=sized&group=product&sort=name');
    // The honey's face is 500 g: in stock beats 250 g, and the earlier size beats 1 kg. The ghee
    // has no size in stock, so its first size is the face
    expect(grouped.map((card) => card.slug)).toEqual(['black-seed-oil', 'ghee-400', 'honey-500']);
    const [oil, cowGhee, mustard] = grouped;
    expect(oil?.options).toEqual([]);
    // Every size, in the variants' order, also the ones the card does not show
    expect(mustard?.options).toEqual([
      expect.objectContaining({
        slug: 'honey-250',
        label: '250 g',
        price: '200.0000',
        inStock: false,
      }),
      expect.objectContaining({
        slug: 'honey-500',
        label: '500 g',
        price: '340.0000',
        inStock: true,
      }),
      expect.objectContaining({
        slug: 'honey-1kg',
        label: '1 kg',
        price: '650.0000',
        inStock: true,
      }),
    ]);
    expect(mustard?.options.map((option) => option.listingId)).toContain(mustard?.id);
    // No pack size: the chip says the variant's option value
    expect(cowGhee?.options.map((option) => option.label)).toEqual(['400 g', '900 g']);

    // The product page always has its sizes, so a design can link to the other pages
    const page1kg = shopProductPageSchema.parse(
      (await get('/public/v1/products/honey-1kg')).json(),
    );
    expect(page1kg.product.options.map((option) => option.slug)).toEqual([
      'honey-250',
      'honey-500',
      'honey-1kg',
    ]);
    // Related cards are other listings of the category, never grouped
    expect(page1kg.related.every((card) => card.options.length === 0)).toBe(true);
    const oilPage = shopProductPageSchema.parse(
      (await get('/public/v1/products/black-seed-oil')).json(),
    );
    expect(oilPage.product.options).toEqual([]);
  });

  it('picks the face: in stock, then on sale, then the first size; a filter picks among the sizes', async () => {
    try {
      // 1 kg on sale at ৳600: in stock and on sale beats 500 g in stock
      await sql`
        UPDATE storefront_listings SET sale_kind = 'price', sale_value = 600
         WHERE tenant_id = ${tenantId} AND slug = 'honey-1kg'`;
      const faces = async (query: string) =>
        (await page(`category=sized&group=product&${query}`)).map((card) => card.slug);
      expect(await faces('sort=name')).toEqual(['black-seed-oil', 'ghee-400', 'honey-1kg']);
      // A filter runs before the face is picked: at most ৳500 leaves 250 g and 500 g (and the oil)
      expect(await faces('sort=name&maxPrice=500')).toEqual(['black-seed-oil', 'honey-500']);
      // …and the card still offers 1 kg as a chip
      const [, cheap] = await page('category=sized&group=product&sort=name&maxPrice=500');
      expect(cheap?.options.map((option) => option.slug)).toContain('honey-1kg');
      // At least ৳550: only the honey's 1 kg (৳600) and the ghee's 900 g, out of stock as it is
      expect(await faces('sort=name&minPrice=550')).toEqual(['ghee-900', 'honey-1kg']);
      // In stock only: the ghee has no card at all
      expect(await faces('sort=name&inStock=1')).toEqual(['black-seed-oil', 'honey-1kg']);
      // The sort is by what each card shows: the oil ৳450, the ghee ৳520, the honey ৳600
      expect(await faces('sort=price_asc')).toEqual(['black-seed-oil', 'ghee-400', 'honey-1kg']);
      expect(
        (await page('category=sized&group=product&sort=price_asc')).map((card) => card.price),
      ).toEqual(['450.0000', '520.0000', '600.0000']);
    } finally {
      await sql`
        UPDATE storefront_listings SET sale_kind = NULL, sale_value = NULL
         WHERE tenant_id = ${tenantId} AND slug = 'honey-1kg'`;
    }
  });

  it('pages over groups with a cursor, each product once, and keeps the two cursors apart', async () => {
    const category = await addCategory(sql, tenantId, {
      slug: 'sized-paging',
      name: 'Sized paging',
    });
    // 21 products of two sizes: more than one page of products, and 42 listings
    for (let n = 0; n < 21; n += 1) {
      // Three prices for many products: ties that only the id can order
      const made = await createSizedProduct(app, owner, pcs, `Chips item ${String(n)}`, [
        { size: 'Small', salePrice: String(100 + (n % 3)) },
        { size: 'Large', salePrice: String(200 + (n % 3)) },
      ]);
      for (const at of [0, 1]) {
        await addListing(sql, tenantId, {
          product: made,
          variantId: variant(made, at),
          categoryId: category,
          slug: `chips-item-${String(n)}-${String(at)}`,
          publishedDaysAgo: 40,
        });
      }
    }
    async function walk(query: string): Promise<{ ids: string[]; first: string | null }> {
      const ids: string[] = [];
      let first: string | null = null;
      let cursor: string | null = null;
      do {
        const after: string = cursor === null ? '' : `&cursor=${cursor}`;
        const res = await get(`/public/v1/listings?category=sized-paging&${query}${after}`);
        expect(res.statusCode, res.body).toBe(200);
        const next = shopListingPageSchema.parse(res.json());
        ids.push(...next.items.map((card) => card.id));
        first ??= next.nextCursor;
        cursor = next.nextCursor;
      } while (cursor !== null);
      return { ids, first };
    }
    for (const sort of ['newest', 'price_asc', 'price_desc', 'name']) {
      const grouped = await walk(`group=product&sort=${sort}`);
      expect(grouped.ids, sort).toHaveLength(21);
      expect(new Set(grouped.ids).size, sort).toBe(21);
      // Every face is the Small size: both sizes have no stock, and Small is the first
      expect(
        (await page(`category=sized-paging&group=product&sort=${sort}`)).every((card) =>
          card.slug.endsWith('-0'),
        ),
      ).toBe(true);
      const plain = await walk(`sort=${sort}`);
      expect(plain.ids, sort).toHaveLength(42);
    }
    // A grouped cursor on a plain page, and a plain cursor on a grouped page: both refused
    const grouped = await walk('group=product');
    const plain = await walk('');
    const crossed = [
      await get(`/public/v1/listings?category=sized-paging&cursor=${grouped.first ?? ''}`),
      await get(
        `/public/v1/listings?category=sized-paging&group=product&cursor=${plain.first ?? ''}`,
      ),
    ];
    for (const res of crossed) {
      expect(res.statusCode).toBe(400);
      expect(problemOf(res).code).toBe('invalid_cursor');
    }
  });

  it('keeps the card own size among at most eight chips', async () => {
    const category = await addCategory(sql, tenantId, { slug: 'many-sizes', name: 'Many sizes' });
    const sizes = Array.from({ length: 10 }, (_, n) => ({
      size: `Size ${String(n + 1)}`,
      salePrice: String(100 + n),
    }));
    const shoe = await createSizedProduct(app, owner, pcs, 'Rubber Sandal', sizes);
    // Only the tenth size is in stock, so it is the face
    await stock(shoe, 9);
    for (const at of sizes.keys()) {
      await addListing(sql, tenantId, {
        product: shoe,
        variantId: variant(shoe, at),
        categoryId: category,
        slug: `rubber-sandal-${String(at + 1)}`,
        packSize: '',
        publishedDaysAgo: 50,
      });
    }
    const [card] = await page('category=many-sizes&group=product');
    expect(card?.slug).toBe('rubber-sandal-10');
    expect(card?.options.map((option) => option.label)).toEqual([
      'Size 1',
      'Size 2',
      'Size 3',
      'Size 4',
      'Size 5',
      'Size 6',
      'Size 7',
      'Size 10',
    ]);
  });

  it('groups the home page: the grid, a row without a second size, the spotlight', async () => {
    const row = insertedId(
      await sql`
      INSERT INTO storefront_collections (id, tenant_id, title)
      VALUES (gen_random_uuid(), ${tenantId}, 'Honey corner') RETURNING id::text`,
    );
    const id = (slug: string) =>
      sql`(SELECT id FROM storefront_listings WHERE tenant_id = ${tenantId} AND slug = ${slug})`;
    await sql`
      INSERT INTO storefront_collection_items (tenant_id, collection_id, listing_id, position)
      VALUES (${tenantId}, ${row}, ${id('honey-1kg')}, 1), (${tenantId}, ${row}, ${id('honey-250')}, 2),
             (${tenantId}, ${row}, ${id('black-seed-oil')}, 3)`;
    await sql`
      INSERT INTO storefront_home_blocks (tenant_id, position, banner_id, collection_id)
      VALUES (${tenantId}, 10, NULL, ${row})`;
    await sql`
      UPDATE storefront_settings SET spotlight_listing_id = ${id('honey-500')}
       WHERE tenant_id = ${tenantId}`;
    try {
      const corner = (answer: z.infer<typeof shopHomeSchema>) => {
        const block = answer.blocks.find(
          (each) => each.kind === 'collection' && each.collection.title === 'Honey corner',
        );
        return block?.kind === 'collection' ? block.collection.listings : [];
      };
      const plain = await home();
      // Without group: the tenant's three picks, no chips anywhere
      expect(corner(plain).map((card) => card.slug)).toEqual([
        'honey-1kg',
        'honey-250',
        'black-seed-oil',
      ]);
      expect(corner(plain).every((card) => card.options.length === 0)).toBe(true);
      expect(plain.featured.every((card) => card.options.length === 0)).toBe(true);
      expect(plain.spotlight?.listing.options).toEqual([]);

      const grouped = await home('?group=product');
      // The tenant's first pick stays the face; the second honey is one of its chips
      expect(corner(grouped).map((card) => card.slug)).toEqual(['honey-1kg', 'black-seed-oil']);
      expect(corner(grouped)[0]?.options.map((option) => option.slug)).toEqual([
        'honey-250',
        'honey-500',
        'honey-1kg',
      ]);
      // The grid is the first grouped page of /c/all (decision 18), so Load More goes on from it
      expect(grouped.featured.map((card) => card.id)).toEqual(
        (await page('group=product')).map((card) => card.id),
      );
      expect(grouped.spotlight?.listing).toMatchObject({ slug: 'honey-500' });
      expect(grouped.spotlight?.listing.options).toHaveLength(3);
      // A grouping this API does not know is a 400, never the plain answer in disguise
      expect((await get('/public/v1/home?group=pack')).statusCode).toBe(400);
    } finally {
      await sql`UPDATE storefront_settings SET spotlight_listing_id = NULL WHERE tenant_id = ${tenantId}`;
      await sql`DELETE FROM storefront_home_blocks WHERE collection_id = ${row}`;
      await sql`DELETE FROM storefront_collections WHERE id = ${row}`;
    }
  });
});

// Step 36 (36a.3): the products of the shop's /sitemap.xml. The tests add their own listings with
// slugs that start with "map-", and check those (and the four of beforeAll): the other tests of
// this file add listings too, so a whole-list toEqual would break whenever one of them changes
describe('GET /public/v1/sitemap', () => {
  async function sitemap(): Promise<ShopSitemap['listings']> {
    const res = await get('/public/v1/sitemap');
    expect(res.statusCode, res.body).toBe(200);
    // Like every answer of this controller: a proxy keys by the address, not by X-Shop-Host
    expect(res.headers['cache-control']).toBe('no-store');
    return shopSitemapSchema.parse(res.json()).listings;
  }

  async function slugs(): Promise<string[]> {
    return (await sitemap()).map((row) => row.slug);
  }

  it('lists only what the shop shows', async () => {
    const category = await addCategory(sql, tenantId, { slug: 'map-shown', name: 'Map shown' });
    const shown = await product('Map Shown Lotion', '150');
    const draft = await product('Map Draft Lotion', '150');
    const archived = await product('Map Archived Lotion', '150');
    const noPrice = await product('Map Unpriced Lotion', '150');
    for (const [made, slug, publishedDaysAgo] of [
      [shown, 'map-shown', 0],
      [draft, 'map-draft', null],
      [archived, 'map-archived', 0],
      [noPrice, 'map-unpriced', 0],
    ] as const) {
      await addListing(sql, tenantId, {
        product: made,
        categoryId: category,
        slug,
        publishedDaysAgo,
      });
    }
    // Archived after it was listed, as in the ERP: the listing stays published, the shop hides it
    await sql`UPDATE product_variants SET archived_at = now() WHERE id = ${variantOf(archived)}`;
    await sql`UPDATE products SET archived_at = now() WHERE id = ${archived.id}`;
    // No price of its own and none on the variant
    await sql`UPDATE product_variants SET sale_price = NULL WHERE id = ${variantOf(noPrice)}`;

    const listed = await slugs();
    // The same rule as the cards (shownListings): an out-of-stock listing is still listed
    // (milk-powder), because its page is still in the shop
    expect(listed).toEqual(
      expect.arrayContaining(['map-shown', 'neem-face-wash', 'green-tea', 'milk-powder']),
    );
    for (const hidden of ['map-draft', 'map-archived', 'map-unpriced', 'old-soap']) {
      expect(listed, hidden).not.toContain(hidden);
    }
    // One address once: a sitemap with the same page twice is a broken sitemap
    expect(new Set(listed).size).toBe(listed.length);
  });

  it('dates each listing by its last change, newest first', async () => {
    const before = (await sitemap()).find((row) => row.slug === 'neem-face-wash');
    expect(before).toBeDefined();
    // An edit in the ERP writes updated_at; the shop's <lastmod> must follow it
    await sql`
      UPDATE storefront_listings SET name = 'Neem Face Wash 150 ml', updated_at = now()
       WHERE id = ${listings.neem}`;
    try {
      const after = await sitemap();
      expect(after[0]?.slug).toBe('neem-face-wash');
      expect(Date.parse(after[0]?.updatedAt ?? '')).toBeGreaterThan(
        Date.parse(before?.updatedAt ?? ''),
      );
      // Newest change first all the way down, so a shop past the cap keeps its newest changes
      const times = after.map((row) => Date.parse(row.updatedAt));
      expect(times).toEqual([...times].sort((a, b) => b - a));
    } finally {
      await sql`UPDATE storefront_listings SET name = 'Neem Face Wash' WHERE id = ${listings.neem}`;
    }
  });

  it('cuts the list at the cap, keeping the newest changes', async () => {
    const all = await sitemap();
    expect(all.length).toBeGreaterThan(2);
    // The service passes SHOP_SITEMAP_MAX; the SQL takes any cap, so the test can use a small one
    const cut = await app
      .get(ShopDb)
      .read(HOST['x-shop-host'], (tx, shop) => sitemapListings(tx, shop, false, 2));
    expect(cut).toEqual(all.slice(0, 2));
  });

  describe('a product sold in sizes', () => {
    // Two sizes: the small one is the first variant, the large one was listed later (so it is
    // newer) and is the only one in stock (so it is the grouped card's face). Neither may decide
    // which address the sitemap keeps: only the variants' order does
    beforeAll(async () => {
      const category = await addCategory(sql, tenantId, { slug: 'map-sized', name: 'Map sized' });
      const honey = await createSizedProduct(app, owner, pcs, 'Map Honey', [
        { size: 'Small', salePrice: '200' },
        { size: 'Large', salePrice: '380' },
      ]);
      await sql`
        INSERT INTO stock_balances (tenant_id, warehouse_id, product_id, variant_id, quantity)
        VALUES (${tenantId}, ${mainWarehouse}, ${honey.id}, ${honey.variants[1]?.id ?? ''}, 3)`;
      await addListing(sql, tenantId, {
        product: honey,
        variantId: honey.variants[0]?.id ?? '',
        categoryId: category,
        slug: 'map-honey-small',
        packSize: '',
        publishedDaysAgo: 5,
      });
      await addListing(sql, tenantId, {
        product: honey,
        variantId: honey.variants[1]?.id ?? '',
        categoryId: category,
        slug: 'map-honey-large',
        packSize: '',
        publishedDaysAgo: 1,
      });
      // Listing ids are random, so the large size gets the lower one on purpose: a sitemap that
      // picks by the id (a tie-break promoted by mistake) must fail here every time, not one run
      // in two. Nothing points at these two rows yet, so their ids can change
      await sql`
        UPDATE storefront_listings SET id = '00000000-0000-4000-8000-000000000001'
         WHERE tenant_id = ${tenantId} AND slug = 'map-honey-large'`;
      await sql`
        UPDATE storefront_listings SET id = 'ffffffff-ffff-4fff-bfff-ffffffffffff'
         WHERE tenant_id = ${tenantId} AND slug = 'map-honey-small'`;
    });

    it('lists every size on Classic, where each size page is its own canonical', async () => {
      expect(await slugs()).toEqual(expect.arrayContaining(['map-honey-small', 'map-honey-large']));
    });

    it('lists one address per product with size chips: the one every size names as canonical', async () => {
      await sql`UPDATE storefront_settings SET design = 'bento' WHERE tenant_id = ${tenantId}`;
      try {
        const listed = await slugs();
        expect(listed).toContain('map-honey-small');
        expect(listed).not.toContain('map-honey-large');
        // The tie to the canonical rule: the large size's page names the small one first
        // (options[0], what the shop's canonical uses). If siblingsOf() or the sitemap's order
        // changes alone, this fails
        const large = shopProductPageSchema.parse(
          (await get('/public/v1/products/map-honey-large')).json(),
        );
        expect(large.product.options[0]?.slug).toBe('map-honey-small');
        // A product with one listing is listed as it is (the shop's products from beforeAll)
        expect(listed).toEqual(expect.arrayContaining(['neem-face-wash', 'green-tea']));
      } finally {
        await sql`UPDATE storefront_settings SET design = 'classic' WHERE tenant_id = ${tenantId}`;
      }
    });
  });
});
