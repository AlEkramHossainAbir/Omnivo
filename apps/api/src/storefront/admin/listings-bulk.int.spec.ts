import type { INestApplicationContext } from '@nestjs/common';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import {
  PLAN_FLAG_KEYS,
  PLAN_LIMIT_KEYS,
  type Problem,
  problemSchema,
  type Product,
  productCategorySchema,
  productSchema,
  setupSchema,
  type StorefrontBulkCreated,
  storefrontBulkCreateSchema,
  type StorefrontBulkPreviewItem,
  storefrontBulkPreviewSchema,
  type StorefrontBulkPublished,
  storefrontBulkPublishSchema,
  type StorefrontCategory,
  storefrontCategoryListSchema,
  storefrontCategorySchema,
  type StorefrontListing,
  storefrontListingPageSchema,
  storefrontListingSchema,
  type StorefrontProductStatus,
  storefrontProductStatusSchema,
  unitListSchema,
  warehouseListSchema,
} from '@omnivo/contracts';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { z } from 'zod';

import {
  createTestApp,
  createTestWorker,
  eventually,
  testConfig,
  testWorkerConfig,
} from '../../testing/app.js';
import { entitlementsOf, makeTestPlan, setPlan } from '../../testing/billing.js';
import {
  startPostgres,
  startRedis,
  startStorage,
  type TestPostgres,
  type TestRedis,
  type TestStorage,
} from '../../testing/containers.js';
import { bearer, logIn, type SignedIn, signUp } from '../../testing/http.js';
import { readyPhoto } from '../../testing/shop-photo.js';
import { tenantIdOf } from '../../testing/storefront.js';
import { joinWithoutRoles } from '../../testing/workspace.js';

// Step 32: many products into the shop at once, and many drafts shown at once, against a real
// database. One shop; every test makes its own products and categories, so none reads another's.
let pg: TestPostgres;
let redis: TestRedis;
let storage: TestStorage;
let app: NestFastifyApplication;
let worker: INestApplicationContext;
let sql: postgres.Sql;
let owner: SignedIn;
let viewer: SignedIn;
let tenantId: string;
let pcs: string;
let photoId: string;

const UNKNOWN = '00000000-0000-4000-8000-000000000001';

function send(
  method: 'GET' | 'POST' | 'PUT' | 'DELETE',
  url: string,
  payload?: object,
  as = owner,
) {
  return app.inject({
    method,
    url,
    headers: bearer(as.accessToken),
    ...(payload && { payload }),
  });
}

async function refused(
  response: Promise<{ statusCode: number; body: string; json: () => unknown }>,
  status: number,
): Promise<Problem> {
  const res = await response;
  expect(res.statusCode, res.body).toBe(status);
  return problemSchema.parse(res.json());
}

interface ProductOptions {
  categoryId?: string;
  price?: string;
  // One variant per size; none = a simple product
  sizes?: readonly string[];
  archivedSizes?: readonly string[];
  type?: 'goods' | 'service';
}

async function addProduct(name: string, options: ProductOptions = {}): Promise<Product> {
  const {
    categoryId = '',
    price = '100',
    sizes = [],
    archivedSizes = [],
    type = 'goods',
  } = options;
  const base = name.replace(/\W/g, '').toUpperCase();
  const res = await send('POST', '/products', {
    code: '',
    name,
    type,
    categoryId,
    description: '',
    baseUnitId: pcs,
    salesUnitId: '',
    purchaseUnitId: '',
    tracking: 'none',
    hasExpiry: false,
    taxRateId: '',
    options: sizes.length === 0 ? [] : [{ name: 'Size', values: sizes }],
    variants:
      sizes.length === 0
        ? [
            {
              id: null,
              sku: base,
              optionValues: [],
              barcode: '',
              salePrice: price,
              archived: false,
            },
          ]
        : sizes.map((size) => ({
            id: null,
            sku: `${base}-${size}`,
            optionValues: [size],
            barcode: '',
            salePrice: price,
            archived: archivedSizes.includes(size),
          })),
    units: [],
    customFields: {},
  });
  expect(res.statusCode, res.body).toBe(201);
  return productSchema.parse(res.json());
}

async function archive(product: Product): Promise<void> {
  const res = await send('POST', `/products/${product.id}/archive`, { version: product.version });
  expect(res.statusCode, res.body).toBe(200);
}

async function addProductCategory(name: string): Promise<string> {
  const res = await send('POST', '/product-categories', { parentId: '', name });
  expect(res.statusCode, res.body).toBe(201);
  return productCategorySchema.parse(res.json()).id;
}

async function addShopCategory(name: string, parentId = '', slug = ''): Promise<string> {
  const res = await send('POST', '/storefront/categories', { name, slug, parentId });
  expect(res.statusCode, res.body).toBe(201);
  return storefrontCategorySchema.parse(res.json()).id;
}

async function shopCategory(id: string): Promise<StorefrontCategory> {
  const { items } = storefrontCategoryListSchema.parse(
    (await send('GET', '/storefront/categories')).json(),
  );
  const found = items.find((category) => category.id === id);
  if (found === undefined) throw new Error(`No shop category ${id}`);
  return found;
}

async function preview(...products: Product[]): Promise<StorefrontBulkPreviewItem[]> {
  const res = await send('POST', '/storefront/listings/bulk-preview', {
    productIds: products.map((product) => product.id),
  });
  expect(res.statusCode, res.body).toBe(200);
  return storefrontBulkPreviewSchema.parse(res.json()).items;
}

async function previewOf(product: Product): Promise<StorefrontBulkPreviewItem> {
  const [item] = await preview(product);
  if (item === undefined) throw new Error(`No preview of ${product.name}`);
  return item;
}

async function bulkAdd(
  items: readonly { productId: string; categoryId: string }[],
  remember: readonly { productCategoryId: string; categoryId: string }[] = [],
): Promise<StorefrontBulkCreated> {
  const res = await send('POST', '/storefront/listings/bulk', { items, remember });
  expect(res.statusCode, res.body).toBe(200);
  return storefrontBulkCreateSchema.parse(res.json());
}

async function publishMany(
  items: readonly { id: string; version: number }[],
): Promise<StorefrontBulkPublished> {
  const res = await send('POST', '/storefront/listings/publish-many', {
    items: items.map(({ id, version }) => ({ id, version })),
  });
  expect(res.statusCode, res.body).toBe(200);
  return storefrontBulkPublishSchema.parse(res.json());
}

async function statusOf(...products: Product[]): Promise<StorefrontProductStatus[]> {
  const ids = products.map((product) => product.id).join(',');
  const res = await send('GET', `/storefront/product-status?ids=${ids}`);
  expect(res.statusCode, res.body).toBe(200);
  return storefrontProductStatusSchema.parse(res.json()).items;
}

async function listingNow(id: string): Promise<StorefrontListing> {
  return storefrontListingSchema.parse((await send('GET', `/storefront/listings/${id}`)).json());
}

// The listings whose name holds this text, by name
async function listingsOf(name: string): Promise<StorefrontListing[]> {
  const page = storefrontListingPageSchema.parse(
    (await send('GET', `/storefront/listings?search=${encodeURIComponent(name)}&sort=name`)).json(),
  );
  return Promise.all(page.items.map((item) => listingNow(item.id)));
}

async function onlyListing(name: string): Promise<StorefrontListing> {
  const [listing, ...more] = await listingsOf(name);
  if (listing === undefined || more.length > 0) throw new Error(`Not one listing of ${name}`);
  return listing;
}

// The listing with the shop's photo on it, as the editor (or the row's "Add photo") saves it
async function givePhoto(listing: StorefrontListing): Promise<StorefrontListing> {
  const res = await send('PUT', `/storefront/listings/${listing.id}`, {
    version: listing.version,
    name: listing.name,
    slug: listing.slug,
    packSize: listing.packSize,
    altName: listing.altName ?? '',
    categoryId: listing.categoryId,
    priceOverride: listing.priceOverride ?? '',
    sale: null,
    badges: [],
    images: [{ id: photoId, alt: listing.name }],
    descriptionSections: [],
    seoTitle: '',
    seoDescription: '',
  });
  expect(res.statusCode, res.body).toBe(200);
  return storefrontListingSchema.parse(res.json());
}

// A bulk add of these products into one shop category, and the drafts it made
async function draftsOf(categoryId: string, ...products: Product[]): Promise<StorefrontListing[]> {
  await bulkAdd(products.map((product) => ({ productId: product.id, categoryId })));
  return Promise.all(products.map((product) => onlyListing(product.name)));
}

async function auditRows(
  action: string,
  entityId: string,
): Promise<{ changes: Record<string, unknown> }[]> {
  return z.array(z.object({ changes: z.record(z.string(), z.unknown()) })).parse(
    await sql`
        SELECT payload->'changes' AS changes FROM audit_logs
         WHERE tenant_id = ${tenantId} AND action = ${action} AND entity_id = ${entityId}
         ORDER BY created_at`,
  );
}

beforeAll(async () => {
  [pg, redis, storage] = await Promise.all([startPostgres(), startRedis(), startStorage()]);
  app = await createTestApp(
    testConfig({ databaseUrl: pg.appUrl, redisUrl: redis.url, storageUrl: storage.url }),
  );
  worker = await createTestWorker(
    testWorkerConfig({
      databaseUrl: pg.appUrl,
      workerDatabaseUrl: pg.workerUrl,
      redisUrl: redis.url,
      storageUrl: storage.url,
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
  expect((await send('POST', '/setup', { industry: 'retail' })).statusCode).toBe(200);
  await eventually(async () => {
    expect(setupSchema.parse((await send('GET', '/setup')).json()).status).toBe('ready');
  }, 20_000);
  pcs =
    unitListSchema.parse((await send('GET', '/units')).json()).items.find((u) => u.code === 'pcs')
      ?.id ?? '';
  tenantId = await tenantIdOf(sql, 'nirvor');
  photoId = await readyPhoto(app, owner);

  // A member with no role: signed in to the workspace, allowed nothing
  await signUp(app, {
    companyName: 'Sumi Store',
    workspaceSlug: 'sumi-store',
    fullName: 'Sumi Akter',
    email: 'sumi@nirvor.com',
    password: 'Sumi-store-2026',
  });
  await joinWithoutRoles(pg.superuserUrl, { email: 'sumi@nirvor.com', workspace: 'nirvor' });
  viewer = await logIn(app, {
    workspace: 'nirvor',
    email: 'sumi@nirvor.com',
    password: 'Sumi-store-2026',
    keepSignedIn: false,
  });
}, 180_000);

afterAll(async () => {
  await sql.end();
  await worker.close();
  await app.close();
  await Promise.all([pg.container.stop(), redis.container.stop(), storage.container.stop()]);
});

describe('who and when', () => {
  it('refuses all four routes to a member without storefront.manage', async () => {
    for (const [method, url, body] of [
      ['GET', `/storefront/product-status?ids=${UNKNOWN}`, undefined],
      ['POST', '/storefront/listings/bulk-preview', { productIds: [UNKNOWN] }],
      [
        'POST',
        '/storefront/listings/bulk',
        { items: [{ productId: UNKNOWN, categoryId: UNKNOWN }] },
      ],
      ['POST', '/storefront/listings/publish-many', { items: [{ id: UNKNOWN, version: 1 }] }],
    ] as const) {
      const problem = await refused(send(method, url, body, viewer), 403);
      expect(problem.code, url).toBe('permission_missing');
    }
  });

  it('asks for the shop’s settings before anything goes into the shop', async () => {
    const soap = await addProduct('Early soap');
    const add = { items: [{ productId: soap.id, categoryId: UNKNOWN }] };
    expect((await refused(send('POST', '/storefront/listings/bulk', add), 409)).code).toBe(
      'storefront_not_set_up',
    );

    const [warehouse] = warehouseListSchema.parse((await send('GET', '/warehouses')).json()).items;
    const shop = await send('POST', '/storefront/settings', {
      subdomain: 'nirvor',
      name: 'Nirvor Pharmacy',
      language: 'en',
      hotline: '09612-000000',
      address: 'Mirpur 10, Dhaka',
      facebookUrl: '',
      instagramUrl: '',
      xUrl: '',
      linkedinUrl: '',
      defaultWarehouseId: warehouse?.id ?? '',
      deliveryZones: [{ id: null, name: 'Inside Dhaka', charge: '80' }],
      freeDeliveryFrom: '',
      minimumOrder: '',
      paymentMethods: ['cod'],
      deliveryVariantId: '',
    });
    expect(shop.statusCode, shop.body).toBe(201);
  });
});

describe('adding many products', () => {
  it('makes one draft per active variant and leaves out what can’t be sold there', async () => {
    const category = await addShopCategory('Face care');
    const wash = await addProduct('Neem face wash', {
      sizes: ['50ml', '100ml', '150ml'],
      archivedSizes: ['150ml'],
    });
    const cream = await addProduct('Aloe cream');
    const old = await addProduct('Old balm');
    await archive(old);
    const visit = await addProduct('Skin check', { type: 'service' });

    expect(await preview(wash, cream, old, visit)).toEqual([
      expect.objectContaining({ productId: cream.id, newVariants: 1, listedVariants: 0 }),
      expect.objectContaining({ productId: wash.id, newVariants: 2, listedVariants: 0 }),
      expect.objectContaining({ productId: old.id, newVariants: 0, listedVariants: 0 }),
      expect.objectContaining({ productId: visit.id, newVariants: 0, listedVariants: 0 }),
    ]);

    const items = [wash, cream, old, visit].map((product) => ({
      productId: product.id,
      categoryId: category,
    }));
    expect(await bulkAdd(items)).toEqual({ created: 3, skipped: 0 });
    const drafts = await listingsOf('Neem face wash');
    expect(drafts.map(({ status, categoryId }) => ({ status, categoryId }))).toEqual([
      { status: 'draft', categoryId: category },
      { status: 'draft', categoryId: category },
    ]);
    // Two links of their own, made one after the other
    expect(new Set(drafts.map((draft) => draft.slug)).size).toBe(2);

    // The same click again adds nothing and says what was there
    expect(await bulkAdd(items)).toEqual({ created: 0, skipped: 3 });
    expect(await previewOf(wash)).toMatchObject({ newVariants: 0, listedVariants: 2 });
  });

  it('writes one audit row for the click, with every draft’s id', async () => {
    const category = await addShopCategory('Hair care');
    const oil = await addProduct('Amla hair oil', { sizes: ['100ml', '200ml'] });
    await bulkAdd([{ productId: oil.id, categoryId: category }]);
    const drafts = await listingsOf('Amla hair oil');
    const rows = (
      await Promise.all(
        drafts.map((draft) => auditRows('storefront_listing.bulk_created', draft.id)),
      )
    ).flat();
    expect(rows).toHaveLength(1);
    const logged = JSON.stringify(rows[0]?.changes);
    for (const draft of drafts) expect(logged).toContain(draft.id);
  });

  it('refuses a category that is not a shop category, and adds nothing', async () => {
    const category = await addShopCategory('Oral care');
    const paste = await addProduct('Clove toothpaste');
    const brush = await addProduct('Soft toothbrush');
    const problem = await refused(
      send('POST', '/storefront/listings/bulk', {
        items: [
          { productId: paste.id, categoryId: category },
          { productId: brush.id, categoryId: UNKNOWN },
        ],
      }),
      409,
    );
    expect(problem).toMatchObject({
      code: 'storefront_category_invalid',
      fieldErrors: { items: ['storefront_category_invalid'] },
    });
    expect(await statusOf(paste, brush)).toEqual([]);
  });

  it('refuses a link to a product category that does not exist, and adds nothing', async () => {
    const category = await addShopCategory('Baby care');
    const powder = await addProduct('Baby powder');
    const problem = await refused(
      send('POST', '/storefront/listings/bulk', {
        items: [{ productId: powder.id, categoryId: category }],
        remember: [{ productCategoryId: UNKNOWN, categoryId: category }],
      }),
      409,
    );
    expect(problem.fieldErrors).toHaveProperty('remember');
    expect(await statusOf(powder)).toEqual([]);
  });

  it('takes at most 100 products and 500 new variants a call', async () => {
    const category = await addShopCategory('Wholesale');
    const tooMany = Array.from({ length: 101 }, () => ({
      productId: crypto.randomUUID(),
      categoryId: category,
    }));
    const products = await refused(
      send('POST', '/storefront/listings/bulk', { items: tooMany }),
      400,
    );
    expect(products.fieldErrors).toEqual({ items: ['too_many'] });

    // The form stops at 300 variants a product, so two products hold the 501
    const first = await addProduct('Button card', { sizes: ['1'] });
    const second = await addProduct('Thread cone', { sizes: ['1'] });
    for (const [product, extra] of [
      [first, 299],
      [second, 200],
    ] as const) {
      await sql`
        INSERT INTO product_variants (id, tenant_id, product_id, position, sku, option_values, sale_price)
        SELECT gen_random_uuid(), ${tenantId}, ${product.id}, n,
               ${product.name} || '-more-' || n, ARRAY['more ' || n], 10
          FROM generate_series(1, ${extra}::int) n`;
    }
    const items = [first, second].map((product) => ({
      productId: product.id,
      categoryId: category,
    }));
    expect((await preview(first, second)).map((item) => item.newVariants)).toEqual([300, 201]);
    const variants = await refused(send('POST', '/storefront/listings/bulk', { items }), 409);
    expect(variants).toMatchObject({ code: 'too_many', fieldErrors: { items: ['too_many'] } });
    expect(await statusOf(first, second)).toEqual([]);
  });
});

describe('the shop category it suggests', () => {
  it('takes the same name in any case, a top category before a sub-category', async () => {
    const group = await addShopCategory('Food');
    await addShopCategory('Dry Snacks', group);
    // Two may have one name, never one link
    const top = await addShopCategory('DRY SNACKS ', '', 'all-snacks');
    const chips = await addProduct('Potato chips', {
      categoryId: await addProductCategory('dry snacks'),
    });
    expect(await previewOf(chips)).toMatchObject({
      productCategory: { name: 'dry snacks' },
      suggestion: { categoryId: top, how: 'same_name' },
    });
  });

  it('suggests nothing when no name matches or the product has no category', async () => {
    const tea = await addProduct('Green tea', { categoryId: await addProductCategory('Drinks') });
    const pen = await addProduct('Gel pen');
    expect((await previewOf(tea)).suggestion).toBeNull();
    expect(await previewOf(pen)).toMatchObject({ productCategory: null, suggestion: null });
  });

  it('remembers a link, prefers it to the name, and moves it without an error', async () => {
    const spices = await addProductCategory('Spices');
    const byName = await addShopCategory('Spices');
    const kitchen = await addShopCategory('Kitchen');
    const pantry = await addShopCategory('Pantry');
    const turmeric = await addProduct('Turmeric', { categoryId: spices });
    const cumin = await addProduct('Cumin', { categoryId: spices });
    const chili = await addProduct('Chili', { categoryId: spices });
    expect((await previewOf(turmeric)).suggestion).toEqual({
      categoryId: byName,
      how: 'same_name',
    });

    await bulkAdd(
      [{ productId: turmeric.id, categoryId: kitchen }],
      [{ productCategoryId: spices, categoryId: kitchen }],
    );
    expect((await previewOf(cumin)).suggestion).toEqual({
      categoryId: kitchen,
      how: 'remembered',
    });

    // Remembered for another shop category: the first one lets go
    await bulkAdd(
      [{ productId: cumin.id, categoryId: pantry }],
      [{ productCategoryId: spices, categoryId: pantry }],
    );
    expect((await previewOf(chili)).suggestion).toEqual({
      categoryId: pantry,
      how: 'remembered',
    });
    expect((await shopCategory(kitchen)).productCategoryId).toBeNull();
    expect((await shopCategory(pantry)).productCategoryId).toBe(spices);
    // Both edits are in the log
    expect(await auditRows('storefront_category.updated', kitchen)).toHaveLength(2);
    expect(await auditRows('storefront_category.updated', pantry)).toHaveLength(1);
  });

  it('saves the link from the category form, and loses it when the product category goes', async () => {
    const pets = await addProductCategory('Pet food');
    const id = await addShopCategory('Cats and dogs');
    const before = await shopCategory(id);
    const saved = await send('PUT', `/storefront/categories/${id}`, {
      version: before.version,
      name: before.name,
      slug: before.slug,
      parentId: '',
      productCategoryId: pets,
    });
    expect(saved.statusCode, saved.body).toBe(200);
    expect((await shopCategory(id)).productCategoryId).toBe(pets);

    // A form that does not name the link (an older tab) keeps it
    const kept = await send('PUT', `/storefront/categories/${id}`, {
      version: before.version + 1,
      name: 'Pets',
      slug: before.slug,
      parentId: '',
    });
    expect(kept.statusCode, kept.body).toBe(200);
    expect(await shopCategory(id)).toMatchObject({ name: 'Pets', productCategoryId: pets });

    const gone = await send('DELETE', `/product-categories/${pets}?version=1`);
    expect(gone.statusCode, gone.body).toBe(204);
    expect((await shopCategory(id)).productCategoryId).toBeNull();
  });
});

describe('showing many drafts', () => {
  it('shows the ready ones and says why each other one stayed', async () => {
    const category = await addShopCategory('Ready shelf');
    const products = await Promise.all([
      addProduct('Shelf ready'),
      addProduct('Shelf nophoto'),
      addProduct('Shelf noprice', { price: '' }),
      addProduct('Shelf archived'),
      addProduct('Shelf changed'),
    ]);
    const [ready, noPhoto, noPrice, gone, changed] = await draftsOf(category, ...products);
    if (!ready || !noPhoto || !noPrice || !gone || !changed) throw new Error('A draft is missing');
    const [readyNow, noPriceNow, goneNow] = [
      await givePhoto(ready),
      await givePhoto(noPrice),
      await givePhoto(gone),
    ];
    await givePhoto(changed);
    const [, , , goneProduct] = products;
    await archive(goneProduct);

    // `changed` with the version the list showed before its photo; an unknown id is in neither list
    const items = [readyNow, noPhoto, noPriceNow, goneNow, changed];
    const answer = await publishMany([...items, { id: UNKNOWN, version: 1 }]);
    expect(answer.published).toEqual([ready.id]);
    expect(new Map(answer.skipped.map(({ id, reason }) => [id, reason]))).toEqual(
      new Map([
        [noPhoto.id, 'needs_photo'],
        [noPrice.id, 'needs_price'],
        [gone.id, 'archived'],
        [changed.id, 'changed'],
      ]),
    );
    expect((await listingNow(ready.id)).status).toBe('published');
    expect((await listingNow(changed.id)).status).toBe('draft');
    expect(await auditRows('storefront_listing.published', ready.id)).toHaveLength(1);

    // The same click again: in the shop already is what they wanted, and nothing is logged twice
    expect((await publishMany([readyNow])).published).toEqual([ready.id]);
    expect(await auditRows('storefront_listing.published', ready.id)).toHaveLength(1);
  });

  it('counts a product’s listings for the products list', async () => {
    const category = await addShopCategory('Counted');
    const soap = await addProduct('Counted soap', { sizes: ['A', 'B'] });
    const none = await addProduct('Counted nothing');
    await bulkAdd([{ productId: soap.id, categoryId: category }]);
    const [first] = await listingsOf('Counted soap');
    if (first === undefined) throw new Error('No draft');
    expect(await statusOf(soap, none)).toMatchObject([{ id: soap.id, published: 0, drafts: 2 }]);

    await publishMany([await givePhoto(first)]);
    // The pill opens the one that is in the shop
    expect(await statusOf(soap, none)).toEqual([
      { id: soap.id, published: 1, drafts: 1, listingId: first.id },
    ]);
  });
});

describe('the plan', () => {
  it('closes both writes without the shop in the plan, and keeps the reads open', async () => {
    const soap = await addProduct('Plan soap');
    const plan = await makeTestPlan(sql);
    await setPlan(app, sql, tenantId, {
      kind: 'paid',
      plan,
      entitlements: entitlementsOf({
        flags: PLAN_FLAG_KEYS.filter((key) => key !== 'feature.storefront'),
        limits: Object.fromEntries(PLAN_LIMIT_KEYS.map((key) => [key, null])),
      }),
    });
    for (const [url, body] of [
      ['/storefront/listings/bulk', { items: [{ productId: soap.id, categoryId: UNKNOWN }] }],
      ['/storefront/listings/publish-many', { items: [{ id: UNKNOWN, version: 1 }] }],
    ] as const) {
      expect((await refused(send('POST', url, body), 403)).code, url).toBe('plan_feature_missing');
    }
    expect(await statusOf(soap)).toEqual([]);
    expect(await preview(soap)).toHaveLength(1);
    await setPlan(app, sql, tenantId, { kind: 'trial', endsInDays: 14 });
  });
});
