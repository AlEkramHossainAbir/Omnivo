import type { INestApplicationContext } from '@nestjs/common';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import {
  type Product,
  productSchema,
  shopCartQuoteSchema,
  shopListingPageSchema,
  shopProductPageSchema,
} from '@omnivo/contracts';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { z } from 'zod';

import { createTestApp, createTestWorker, testConfig, testWorkerConfig } from '../testing/app.js';
import {
  startMail,
  startPostgres,
  startRedis,
  type TestMail,
  type TestPostgres,
  type TestRedis,
} from '../testing/containers.js';
import { bearer, type SignedIn, signUp } from '../testing/http.js';
import {
  clientAddress,
  type OrderShop,
  orderRequest,
  orderShop,
  phoneOf,
  placeOrder,
  setStock,
  shopHeaders,
} from '../testing/shop-orders.js';
import { addListing, variantOf } from '../testing/storefront.js';

// Step 46: a product's country, from the product form to the shop's pages. The two creams are
// nirvorshop's: one name, made in India and in Thailand. The shop's reads run as omnivo_public, so
// a missing grant (0137) fails the first test that opens a list.
let pg: TestPostgres;
let redis: TestRedis;
let mail: TestMail;
let app: NestFastifyApplication;
// orderShop() waits for the workspace's setup, which the worker does
let worker: INestApplicationContext;
let sql: postgres.Sql;
let owner: SignedIn;
let shop: OrderShop;
let indian: Product;
let thai: Product;
let indianListing: string;

const NAME = 'Bright Beauty Cream';

function body(name: string, originCountry?: string) {
  return {
    code: '',
    name,
    type: 'goods',
    categoryId: '',
    description: '',
    baseUnitId: shop.unitId,
    salesUnitId: '',
    purchaseUnitId: '',
    tracking: 'none',
    hasExpiry: false,
    taxRateId: '',
    ...(originCountry === undefined ? {} : { originCountry }),
    options: [],
    variants: [
      { id: null, sku: '', optionValues: [], barcode: '', salePrice: '350', archived: false },
    ],
    units: [],
    customFields: {},
  };
}

function send(method: 'POST' | 'PUT', url: string, payload: object) {
  return app.inject({ method, url, headers: bearer(owner.accessToken), payload });
}

async function make(name: string, originCountry?: string): Promise<Product> {
  const res = await send('POST', '/products', body(name, originCountry));
  expect(res.statusCode, res.body).toBe(201);
  return productSchema.parse(res.json());
}

// What the edit form sends: the whole product. `fields` leaves the country out as an old tab does
async function save(product: Product, fields: object): Promise<Product> {
  const res = await send('PUT', `/products/${product.id}`, {
    ...body(product.name),
    code: product.code,
    variants: product.variants.map((variant) => ({
      id: variant.id,
      sku: variant.sku,
      optionValues: [],
      barcode: '',
      salePrice: '350',
      archived: false,
    })),
    version: product.version,
    ...fields,
  });
  expect(res.statusCode, res.body).toBe(200);
  return productSchema.parse(res.json());
}

function list(product: Product, slug: string): Promise<string> {
  return addListing(sql, shop.tenantId, {
    product,
    categoryId: shop.categoryId,
    slug,
    publishedDaysAgo: 1,
  });
}

async function shopGet(path: string) {
  const res = await app.inject({
    method: 'GET',
    url: `/public/v1${path}`,
    headers: { 'x-shop-host': shop.host },
  });
  expect(res.statusCode, res.body).toBe(200);
  return res.json<unknown>();
}

async function found(q: string): Promise<{ match: string; slugs: string[] }> {
  const page = shopListingPageSchema.parse(await shopGet(`/listings?q=${encodeURIComponent(q)}`));
  return { match: page.match, slugs: page.items.map((item) => item.slug).sort() };
}

const pageOf = async (slug: string) =>
  shopProductPageSchema.parse(await shopGet(`/products/${slug}`)).product;

beforeAll(async () => {
  [pg, redis, mail] = await Promise.all([startPostgres(), startRedis(), startMail()]);
  app = await createTestApp(testConfig({ databaseUrl: pg.appUrl, redisUrl: redis.url }));
  worker = await createTestWorker(
    testWorkerConfig({
      databaseUrl: pg.appUrl,
      workerDatabaseUrl: pg.workerUrl,
      redisUrl: redis.url,
      mailUrl: mail.smtpUrl,
    }),
  );
  sql = postgres(pg.superuserUrl, { max: 3 });
  owner = await signUp(app, {
    companyName: 'Nirvor Pharmacy',
    workspaceSlug: 'nirvor',
    fullName: 'Nusrat Jahan',
    email: 'nusrat@nirvor.com',
    password: 'Nirvor-pharmacy-2026',
  });
  shop = await orderShop(app, sql, owner, { slug: 'nirvor', name: 'Nirvor', stock: 10 });
  indian = await make(NAME, 'IN');
  thai = await make(NAME, 'TH');
  indianListing = await list(indian, 'bright-beauty');
  await list(thai, 'bright-beauty-2');
  const sugar = await make('চিনি');
  await list(sugar, 'chini');
  const chinese = await make('Glass teapot', 'CN');
  await list(chinese, 'teapot');
  await setStock(
    sql,
    {
      tenantId: shop.tenantId,
      warehouseId: shop.warehouseId,
      productId: indian.id,
      variantId: variantOf(indian),
    },
    10,
  );
}, 240_000);

afterAll(async () => {
  await worker.close();
  await app.close();
  await sql.end();
  await Promise.all([pg.container.stop(), redis.container.stop(), mail.container.stop()]);
});

describe('the product’s country in the ERP', () => {
  it('is saved, kept by a form that does not send it, and taken off by an empty one', async () => {
    const made = await make('Night cream', 'IN');
    expect(made.originCountry).toBe('IN');
    // An app tab from before step 46: its form has no such field, and must not wipe it
    const kept = await save(made, {});
    expect(kept.originCountry).toBe('IN');
    const cleared = await save(kept, { originCountry: '' });
    expect(cleared.originCountry).toBeNull();
  });

  it('is a code from the list, never typed text', async () => {
    expect((await send('POST', '/products', body('Day cream', 'India'))).statusCode).toBe(400);
  });
});

describe('the country in the shop', () => {
  it('is on the card and the product page; a product without one has null', async () => {
    const { items } = shopListingPageSchema.parse(await shopGet('/listings'));
    const countries = new Map(items.map((item) => [item.slug, item.originCountry]));
    expect(countries.get('bright-beauty')).toBe('IN');
    expect(countries.get('bright-beauty-2')).toBe('TH');
    expect(countries.get('neem-face-wash')).toBeNull();
    expect((await pageOf('bright-beauty')).originCountry).toBe('IN');
  });

  it('tells two pages of one name apart in search engines', async () => {
    expect((await pageOf('bright-beauty')).seo.title).toBe(`${NAME} (India)`);
    expect((await pageOf('bright-beauty-2')).seo.title).toBe(`${NAME} (Thailand)`);
    expect((await pageOf('neem-face-wash')).seo.title).toBe('Neem Face Wash');
  });

  it('is found by the search, in English and Bangla, with other words too', async () => {
    const onlyIndian = { match: 'exact', slugs: ['bright-beauty'] };
    expect(await found('indian')).toEqual(onlyIndian);
    expect(await found('ভারত')).toEqual(onlyIndian);
    expect(await found('bright beauty india')).toEqual(onlyIndian);
    expect(await found('thai cream')).toEqual({ match: 'exact', slugs: ['bright-beauty-2'] });
  });

  it('never finds what was made in China for sugar', async () => {
    expect(await found('চিনি')).toEqual({ match: 'exact', slugs: ['chini'] });
    expect((await found('chini')).slugs).toEqual(['chini']);
  });

  it('is in the cart, and an order keeps the one it was placed with', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/public/v1/cart/quote',
      headers: { 'x-shop-host': shop.host },
      payload: { lines: [{ listingId: indianListing, quantity: 1 }] },
    });
    const [line] = shopCartQuoteSchema.parse(res.json()).lines;
    expect(line).toMatchObject({ status: 'available', originCountry: 'IN' });

    // ৳350 + ৳80
    await placeOrder(
      app,
      shopHeaders(shop.host, clientAddress(940)),
      orderRequest(indianListing, 1, phoneOf(940), '430'),
    );
    await save(indian, { originCountry: 'TH' });
    const lines = z.array(z.object({ origin_country: z.string().nullable() })).parse(
      await sql`SELECT ol.origin_country FROM storefront_order_lines ol
        WHERE ol.tenant_id = ${shop.tenantId} AND ol.listing_id = ${indianListing}`,
    );
    expect(lines).toEqual([{ origin_country: 'IN' }]);
    expect((await pageOf('bright-beauty')).originCountry).toBe('TH');
  });
});
