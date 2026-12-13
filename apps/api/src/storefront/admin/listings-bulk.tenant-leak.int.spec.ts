import type { INestApplicationContext } from '@nestjs/common';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import {
  problemSchema,
  productCategorySchema,
  setupSchema,
  storefrontBulkCreateSchema,
  storefrontBulkPreviewSchema,
  storefrontBulkPublishSchema,
  storefrontCategorySchema,
  type StorefrontListing,
  storefrontListingSchema,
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
import {
  startPostgres,
  startRedis,
  type TestPostgres,
  type TestRedis,
} from '../../testing/containers.js';
import { bearer, type SignedIn, signUp } from '../../testing/http.js';
import { createProduct, variantOf } from '../../testing/storefront.js';

// Step 32: the bulk routes take up to 100 ids a call, so one of another workspace's could hide
// among ninety-nine good ones. Nirvor sends Acme's ids: each must be treated like an id that does
// not exist, and Acme's rows must stay as they were.
let pg: TestPostgres;
let redis: TestRedis;
let app: NestFastifyApplication;
let worker: INestApplicationContext;
let sql: postgres.Sql;
let nirvor: SignedIn;
let acme: SignedIn;

interface Shop {
  categoryId: string;
  productCategoryId: string;
  listing: StorefrontListing;
  // In the shop as a draft (the listing's product), and not in it yet
  listedProductId: string;
  freeProductId: string;
}

let ours: Shop;
let theirs: Shop;

function send(who: SignedIn, method: 'GET' | 'POST', url: string, payload?: object) {
  return app.inject({
    method,
    url,
    headers: bearer(who.accessToken),
    ...(payload && { payload }),
  });
}

async function made(who: SignedIn, url: string, payload: object): Promise<unknown> {
  const res = await send(who, 'POST', url, payload);
  expect(res.statusCode, res.body).toBe(201);
  return res.json();
}

async function setUp(who: SignedIn, slug: string, name: string): Promise<Shop> {
  expect((await send(who, 'POST', '/setup', { industry: 'retail' })).statusCode).toBe(200);
  await eventually(async () => {
    expect(setupSchema.parse((await send(who, 'GET', '/setup')).json()).status).toBe('ready');
  }, 20_000);
  const [warehouse] = warehouseListSchema.parse(
    (await send(who, 'GET', '/warehouses')).json(),
  ).items;
  const pcs =
    unitListSchema
      .parse((await send(who, 'GET', '/units')).json())
      .items.find((unit) => unit.code === 'pcs')?.id ?? '';
  await made(who, '/storefront/settings', {
    subdomain: slug,
    name,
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
  const categoryId = storefrontCategorySchema.parse(
    await made(who, '/storefront/categories', { name: 'Beverages', slug: '', parentId: '' }),
  ).id;
  const productCategoryId = productCategorySchema.parse(
    await made(who, '/product-categories', { name: `${name} drinks`, parentId: '' }),
  ).id;
  const listed = await createProduct(app, who, pcs, `${name} Green Tea`, '120');
  const free = await createProduct(app, who, pcs, `${name} Neem Soap`, '60');
  return {
    categoryId,
    productCategoryId,
    listing: storefrontListingSchema.parse(
      await made(who, '/storefront/listings', { variantId: variantOf(listed), categoryId }),
    ),
    listedProductId: listed.id,
    freeProductId: free.id,
  };
}

// How many listings a product has, whoever's it is: read as the superuser, past the RLS
async function listingsOf(productId: string): Promise<number> {
  const [row] = z
    .array(z.object({ total: z.number() }))
    .parse(
      await sql`SELECT count(*)::int AS total FROM storefront_listings WHERE product_id = ${productId}`,
    );
  return row?.total ?? -1;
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
  nirvor = await signUp(app, {
    companyName: 'Nirvor Pharmacy',
    workspaceSlug: 'nirvor',
    fullName: 'Nusrat Jahan',
    email: 'nusrat@nirvor.com',
    password: 'Nirvor-pharmacy-2026',
  });
  acme = await signUp(app, {
    companyName: 'Acme Distribution',
    workspaceSlug: 'acme',
    fullName: 'Farhan Ahmed',
    email: 'farhan@acme.com.bd',
    password: 'Acme-distribution-2026',
  });
  [ours, theirs] = await Promise.all([
    setUp(nirvor, 'nirvor', 'Nirvor'),
    setUp(acme, 'acme', 'Acme'),
  ]);
}, 180_000);

afterAll(async () => {
  await sql.end();
  await worker.close();
  await app.close();
  await Promise.all([pg.container.stop(), redis.container.stop()]);
});

describe('another workspace’s ids in a bulk call', () => {
  it('are not in the product status', async () => {
    const res = await send(
      nirvor,
      'GET',
      `/storefront/product-status?ids=${ours.listedProductId},${theirs.listedProductId}`,
    );
    const { items } = storefrontProductStatusSchema.parse(res.json());
    expect(items.map((item) => item.id)).toEqual([ours.listedProductId]);
  });

  it('are not in the preview', async () => {
    const res = await send(nirvor, 'POST', '/storefront/listings/bulk-preview', {
      productIds: [ours.freeProductId, theirs.freeProductId, theirs.listedProductId],
    });
    const { items } = storefrontBulkPreviewSchema.parse(res.json());
    expect(items.map((item) => item.productId)).toEqual([ours.freeProductId]);
    expect(res.body).not.toContain('Acme');
  });

  it('refuse the call as a shop category, and as a product category to remember', async () => {
    for (const payload of [
      { items: [{ productId: ours.freeProductId, categoryId: theirs.categoryId }] },
      {
        items: [{ productId: ours.freeProductId, categoryId: ours.categoryId }],
        remember: [{ productCategoryId: theirs.productCategoryId, categoryId: ours.categoryId }],
      },
      {
        items: [{ productId: ours.freeProductId, categoryId: ours.categoryId }],
        remember: [{ productCategoryId: ours.productCategoryId, categoryId: theirs.categoryId }],
      },
    ]) {
      const res = await send(nirvor, 'POST', '/storefront/listings/bulk', payload);
      expect(res.statusCode, res.body).toBe(409);
      expect(problemSchema.parse(res.json()).detail).not.toContain('Acme');
    }
    expect(await listingsOf(ours.freeProductId)).toBe(0);
  });

  it('add nothing as products, while our own in the same call is added', async () => {
    const res = await send(nirvor, 'POST', '/storefront/listings/bulk', {
      items: [ours.freeProductId, theirs.freeProductId, theirs.listedProductId].map(
        (productId) => ({ productId, categoryId: ours.categoryId }),
      ),
    });
    expect(storefrontBulkCreateSchema.parse(res.json())).toEqual({ created: 1, skipped: 0 });
    expect(await listingsOf(theirs.freeProductId)).toBe(0);
    expect(await listingsOf(theirs.listedProductId)).toBe(1);
  });

  it('are in neither list of a publish, and stay drafts', async () => {
    const res = await send(nirvor, 'POST', '/storefront/listings/publish-many', {
      items: [{ id: theirs.listing.id, version: theirs.listing.version }],
    });
    expect(storefrontBulkPublishSchema.parse(res.json())).toEqual({ published: [], skipped: [] });
    const now = await send(acme, 'GET', `/storefront/listings/${theirs.listing.id}`);
    expect(storefrontListingSchema.parse(now.json())).toMatchObject({
      status: 'draft',
      version: theirs.listing.version,
    });
  });
});
