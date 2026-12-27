import type { INestApplicationContext } from '@nestjs/common';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import {
  invoiceSchema,
  problemSchema,
  type Product,
  productSchema,
  salesOrderSchema,
  shopCartQuoteSchema,
  shopListingPageSchema,
  type ShopOrderRequestInput,
  shopProductPageSchema,
  storefrontCandidatePageSchema,
  storefrontListingSchema,
  type StorefrontOrder,
  storefrontOrderSchema,
  storefrontPackPlanSchema,
  storefrontReturnPlanSchema,
  unitListSchema,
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
} from '../testing/app.js';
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
  codeFor,
  type OrderShop,
  orderRequest,
  orderShop,
  phoneOf,
  placeOrder,
  shopHeaders,
  shopPost,
} from '../testing/shop-orders.js';
import { addListing, variantOf } from '../testing/storefront.js';

// Step 43: a shop listing that sells a pack, against the real stack. KitKat is counted in pieces
// (৳20) and sold by the piece and by the box of 42 (৳750). Every stock figure below is in pieces,
// brought in by a posted adjustment, so the challan has a real cost and real batches. Phones and
// shopper addresses start at 900: the limits count per phone and per address.
let pg: TestPostgres;
let redis: TestRedis;
let mail: TestMail;
let app: NestFastifyApplication;
let worker: INestApplicationContext;
let sql: postgres.Sql;
let owner: SignedIn;
let shop: OrderShop;
let boxId: string;

function send(method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, payload?: object) {
  return app.inject({
    method,
    url,
    headers: bearer(owner.accessToken),
    ...(payload === undefined ? {} : { payload }),
  });
}

interface PackProduct {
  product: Product;
  variantId: string;
}

// A product sold by the piece, with a box of `factor`; packPrice '' = the pieces' price together
async function packProduct(
  name: string,
  kind: { price?: string; packPrice?: string; factor?: string; tracked?: boolean } = {},
): Promise<PackProduct> {
  const res = await send('POST', '/products', {
    code: '',
    name,
    type: 'goods',
    categoryId: '',
    description: '',
    baseUnitId: shop.unitId,
    salesUnitId: '',
    purchaseUnitId: '',
    tracking: kind.tracked === true ? 'batch' : 'none',
    hasExpiry: kind.tracked === true,
    taxRateId: '',
    options: [],
    variants: [
      {
        id: null,
        sku: '',
        optionValues: [],
        barcode: '',
        salePrice: kind.price ?? '20',
        archived: false,
      },
    ],
    units: [
      {
        unitId: boxId,
        factor: kind.factor ?? '42',
        barcode: '',
        salePrice: kind.packPrice ?? '750',
      },
    ],
    customFields: {},
  });
  expect(res.statusCode, res.body).toBe(201);
  const product = productSchema.parse(res.json());
  return { product, variantId: variantOf(product) };
}

async function stockIn(
  { variantId }: PackProduct,
  lots: { quantity: string; lotNumber?: string; expiresOn?: string }[],
) {
  const res = await send('POST', '/stock-adjustments', {
    date: '2026-11-01',
    warehouseId: shop.warehouseId,
    direction: 'in',
    reason: 'opening',
    note: '',
    post: true,
    lines: lots.map((lot) => ({
      variantId,
      unitId: shop.unitId,
      quantity: lot.quantity,
      batchId: '',
      lotNumber: lot.lotNumber ?? '',
      expiresOn: lot.expiresOn ?? '',
      manufacturedOn: '',
      serialNumbers: [],
      unitCost: '15',
    })),
  });
  expect(res.statusCode, res.body).toBe(201);
}

// The piece's and the box's listing of a product, both in the shop
async function listBoth(item: PackProduct, slug: string) {
  const common = { product: item.product, categoryId: shop.categoryId, publishedDaysAgo: 1 };
  const piece = await addListing(sql, shop.tenantId, { ...common, slug });
  const box = await addListing(sql, shop.tenantId, {
    ...common,
    slug: `${slug}-box`,
    unitId: boxId,
  });
  return { piece, box };
}

// Sets the pieces on hand by hand, for what the shop shows
async function onHand({ variantId }: PackProduct, quantity: number) {
  await sql`UPDATE stock_balances SET quantity = ${quantity}
    WHERE tenant_id = ${shop.tenantId} AND variant_id = ${variantId}`;
}

async function stockOf({ variantId }: PackProduct): Promise<number> {
  const [row] = z.array(z.object({ q: z.coerce.number() })).parse(
    await sql`SELECT coalesce(sum(quantity), 0)::text AS q FROM stock_balances
      WHERE tenant_id = ${shop.tenantId} AND variant_id = ${variantId}`,
  );
  return row?.q ?? 0;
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

async function productPage(slug: string) {
  return shopProductPageSchema.parse(await shopGet(`/products/${slug}`));
}

async function slugsOf(query: string): Promise<string[]> {
  return shopListingPageSchema.parse(await shopGet(`/listings?${query}`)).items.map((i) => i.slug);
}

async function quote(lines: { listingId: string; quantity: number }[]) {
  const res = await app.inject({
    method: 'POST',
    url: '/public/v1/cart/quote',
    headers: { 'x-shop-host': shop.host },
    payload: { lines },
  });
  expect(res.statusCode, res.body).toBe(200);
  return shopCartQuoteSchema.parse(res.json());
}

// Placed, its code typed in, and its sales order made by the worker
async function confirmed(n: number, request: ShopOrderRequestInput): Promise<StorefrontOrder> {
  const headers = shopHeaders(shop.host, clientAddress(n));
  const token = await placeOrder(app, headers, request);
  const { code } = await codeFor(mail.apiUrl, request.phone);
  const res = await shopPost(app, '/orders/verify', headers, { token, code });
  expect(res.statusCode, res.body).toBe(200);
  const [row] = z.array(z.object({ id: z.uuid() })).parse(
    await sql`SELECT id::text FROM storefront_orders
      WHERE tenant_id = ${shop.tenantId} AND phone = ${request.phone}`,
  );
  return eventually(async () => {
    const order = await getOrder(row?.id ?? '');
    expect(order.documentError).toBeNull();
    expect(order.salesOrder).not.toBeNull();
    return order;
  });
}

async function getOrder(id: string): Promise<StorefrontOrder> {
  const res = await send('GET', `/storefront/orders/${id}`);
  expect(res.statusCode, res.body).toBe(200);
  return storefrontOrderSchema.parse(res.json());
}

async function move(id: string, step: string, body: object): Promise<StorefrontOrder> {
  const res = await send('POST', `/storefront/orders/${id}/${step}`, body);
  expect(res.statusCode, `${step}: ${res.body}`).toBe(200);
  return storefrontOrderSchema.parse(res.json());
}

// Packs what the plan suggests, and ships it
async function shipped(order: StorefrontOrder): Promise<StorefrontOrder> {
  const plan = storefrontPackPlanSchema.parse(
    (await send('GET', `/storefront/orders/${order.id}/pack-plan`)).json(),
  );
  const packed = await move(order.id, 'pack', {
    version: order.version,
    lines: plan.lines.map((line) => ({
      position: line.position,
      picks: line.picks.map((pick) => ({ ...pick, batchId: pick.batchId ?? '' })),
    })),
  });
  return move(order.id, 'ship', { version: packed.version });
}

async function invoiceOf(order: StorefrontOrder) {
  const res = await send('GET', `/invoices/${order.invoice?.id ?? ''}`);
  expect(res.statusCode, res.body).toBe(200);
  return invoiceSchema.parse(res.json());
}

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
  shop = await orderShop(app, sql, owner, { slug: 'nirvor', name: 'Nirvor', stock: 0 });
  const units = unitListSchema.parse((await send('GET', '/units')).json()).items;
  boxId = units.find((unit) => unit.code === 'box')?.id ?? '';
  expect(boxId, units.map((unit) => unit.code).join(', ')).not.toBe('');
}, 240_000);

afterAll(async () => {
  await worker.close();
  await app.close();
  await sql.end();
  await Promise.all([pg.container.stop(), redis.container.stop(), mail.container.stop()]);
});

describe('"Sell as" in the ERP', () => {
  it('lists the piece and the box of one product, each once', async () => {
    const item = await packProduct('Mars minis');
    const candidates = async () =>
      storefrontCandidatePageSchema
        .parse((await send('GET', '/storefront/candidates?search=Mars%20minis')).json())
        .items.map((candidate) => candidate.units.map((unit) => [unit.id, Number(unit.price)]));
    expect(await candidates()).toEqual([
      [
        [null, 20],
        [boxId, 750],
      ],
    ]);

    const body = { variantId: item.variantId, unitId: boxId, categoryId: shop.categoryId };
    const made = await send('POST', '/storefront/listings', body);
    expect(made.statusCode, made.body).toBe(201);
    const listing = storefrontListingSchema.parse(made.json());
    expect(listing).toMatchObject({
      name: 'Mars minis',
      packSize: 'Box (42 pcs)',
      slug: 'mars-minis-box',
      pack: { unitId: boxId, unitCode: 'box', factor: '42', baseUnitCode: 'pcs' },
    });
    // The price it follows is the box's
    expect(Number(listing.variant.salePrice)).toBe(750);
    // Only the piece is left to add, and the box a second time is refused
    expect(await candidates()).toEqual([[[null, 20]]]);
    const again = await send('POST', '/storefront/listings', body);
    expect(again.statusCode).toBe(409);
    expect((await send('POST', '/storefront/listings', { ...body, unitId: '' })).statusCode).toBe(
      201,
    );
    expect(await candidates()).toEqual([]);

    // The product can't lose the box while the shop sells it
    const { product } = item;
    const update = (units: object[]) =>
      send('PUT', `/products/${product.id}`, {
        code: product.code,
        name: product.name,
        type: product.type,
        categoryId: '',
        description: '',
        baseUnitId: product.baseUnitId,
        salesUnitId: '',
        purchaseUnitId: '',
        tracking: product.tracking,
        hasExpiry: product.hasExpiry,
        taxRateId: '',
        options: [],
        variants: product.variants.map((variant) => ({
          id: variant.id,
          sku: variant.sku,
          optionValues: [],
          barcode: '',
          salePrice: '20',
          archived: false,
        })),
        units,
        customFields: {},
        version: product.version,
      });
    const refused = await update([]);
    expect(refused.statusCode, refused.body).toBe(409);
    expect(problemSchema.parse(refused.json()).code).toBe('product_unit_in_shop');
    // A new price for it is fine: product_units is written again in one transaction
    const saved = await update([{ unitId: boxId, factor: '42', barcode: '', salePrice: '700' }]);
    expect(saved.statusCode, saved.body).toBe(200);
    const after = storefrontListingSchema.parse(
      (await send('GET', `/storefront/listings/${listing.id}`)).json(),
    );
    expect(Number(after.variant.salePrice)).toBe(700);
  });

  it('refuses a unit the product has no pack of', async () => {
    const item = await packProduct('Bounty');
    const res = await send('POST', '/storefront/listings', {
      variantId: item.variantId,
      unitId: '00000000-0000-4000-8000-000000000000',
      categoryId: shop.categoryId,
    });
    expect(problemSchema.parse(res.json())).toMatchObject({
      fieldErrors: { unitId: ['storefront_pack_invalid'] },
    });
  });

  it('adds only the piece in a bulk "Add to shop"', async () => {
    const item = await packProduct('Twix');
    const res = await send('POST', '/storefront/listings/bulk', {
      items: [{ productId: item.product.id, categoryId: shop.categoryId }],
    });
    expect(res.statusCode, res.body).toBeLessThan(300);
    const rows = await sql`SELECT unit_id FROM storefront_listings
      WHERE variant_id = ${item.variantId}`;
    expect(rows.map((row) => z.object({ unit_id: z.null() }).parse(row))).toHaveLength(1);
  });
});

describe('a box in the shop', () => {
  it('shows only while a whole box is in stock, and comes back by itself', async () => {
    const item = await packProduct('KitKat 2 finger');
    await stockIn(item, [{ quantity: '42' }]);
    await listBoth(item, 'kitkat');
    expect((await slugsOf('q=kitkat')).sort()).toEqual(['kitkat', 'kitkat-box']);

    await onHand(item, 41);
    expect(await slugsOf('q=kitkat')).toEqual(['kitkat']);
    // Its own page still answers, as out of stock: a link someone saved is never "page not found"
    const page = (await productPage('kitkat-box')).product;
    expect(page).toMatchObject({
      inStock: false,
      unitName: 'Box',
      pack: { unitName: 'Box', quantity: '42' },
    });
    expect(Number(page.price)).toBe(750);
    // The piece's page never offers the hidden box as another product
    const piece = await productPage('kitkat');
    expect(piece.product).toMatchObject({ inStock: true, pack: null });
    expect(JSON.stringify(piece)).not.toContain('kitkat-box');

    await onHand(item, 42);
    expect((await slugsOf('q=kitkat')).sort()).toEqual(['kitkat', 'kitkat-box']);
  });

  it('costs the pieces together when the pack has no price', async () => {
    const item = await packProduct('Snickers', { packPrice: '' });
    await stockIn(item, [{ quantity: '100' }]);
    await listBoth(item, 'snickers');
    const page = (await productPage('snickers-box')).product;
    expect(Number(page.price)).toBe(840);
  });

  it('counts a cart of boxes and pieces together', async () => {
    const item = await packProduct('Oreo');
    await stockIn(item, [{ quantity: '46' }]);
    const { piece, box } = await listBoth(item, 'oreo');
    const four = await quote([
      { listingId: box, quantity: 1 },
      { listingId: piece, quantity: 4 },
    ]);
    expect(four.lines.map((line) => line.status)).toEqual(['available', 'available']);
    expect(Number(four.subtotal)).toBe(830);
    const five = await quote([
      { listingId: box, quantity: 1 },
      { listingId: piece, quantity: 5 },
    ]);
    expect(five.lines.map((line) => line.status)).toEqual(['available', 'out_of_stock']);

    // The order's own transaction counts again, so a cart that lost the race is refused
    const res = await shopPost(app, '/orders', shopHeaders(shop.host, clientAddress(900)), {
      ...orderRequest(box, 1, phoneOf(900), '930'),
      lines: [
        { listingId: box, quantity: 1 },
        { listingId: piece, quantity: 5 },
      ],
    });
    expect(res.statusCode, res.body).toBeGreaterThanOrEqual(400);
    expect(
      await sql`SELECT 1 FROM storefront_stock_holds
      WHERE variant_id = ${item.variantId}`,
    ).toHaveLength(0);
  });
});

describe('an order of boxes', () => {
  it('holds, packs and bills the pieces of the box at the price of the box', async () => {
    const item = await packProduct('Kinder', { tracked: true });
    // No batch has a whole box: one box is filled from both, the first to expire first
    await stockIn(item, [
      { quantity: '30', lotNumber: 'KB-A', expiresOn: '2027-03-31' },
      { quantity: '60', lotNumber: 'KB-B', expiresOn: '2027-09-30' },
    ]);
    const { piece, box } = await listBoth(item, 'kinder');
    // 1 box ৳750 + 3 pcs ৳60 + ৳80 delivery
    const order = await confirmed(901, {
      ...orderRequest(box, 1, phoneOf(901), '890'),
      lines: [
        { listingId: box, quantity: 1 },
        { listingId: piece, quantity: 3 },
      ],
    });
    expect(order.lines).toMatchObject([
      { quantity: 1, unitCode: 'box', packed: { unitCode: 'pcs' } },
      { quantity: 3, unitCode: 'pcs', packed: null },
    ]);
    expect(Number(order.lines[0]?.packed?.quantity)).toBe(42);
    const held = z.array(z.object({ q: z.coerce.number() })).parse(
      await sql`SELECT quantity::text AS q FROM storefront_stock_holds
        WHERE order_id = ${order.id}`,
    );
    // One hold per variant, in pieces
    expect(held).toEqual([{ q: 45 }]);

    const so = salesOrderSchema.parse(
      (await send('GET', `/sales-orders/${order.salesOrder?.id ?? ''}`)).json(),
    );
    expect(
      so.lines.slice(0, 2).map((l) => [l.unitId, Number(l.quantity), Number(l.unitPrice)]),
    ).toEqual([
      [boxId, 1, 750],
      [shop.unitId, 3, 20],
    ]);

    const delivered = await move(order.id, 'deliver', { version: (await shipped(order)).version });
    expect(await stockOf(item)).toBe(45);
    const invoice = await invoiceOf(delivered);
    expect(Number(invoice.total)).toBe(890);
  });

  it('is refused when the boxes and pieces of the order are more than there is', async () => {
    const item = await packProduct('Galaxy');
    await stockIn(item, [{ quantity: '83' }]);
    const { box } = await listBoth(item, 'galaxy');
    const res = await shopPost(
      app,
      '/orders',
      shopHeaders(shop.host, clientAddress(902)),
      orderRequest(box, 2, phoneOf(902), '1500'),
    );
    expect(res.statusCode, res.body).toBeGreaterThanOrEqual(400);
  });

  it('bills whole boxes by the box, and pieces of one at their share of its price', async () => {
    const item = await packProduct('Ferrero', { factor: '20', price: '50', packPrice: '900' });
    await stockIn(item, [{ quantity: '80' }]);
    const { box } = await listBoth(item, 'ferrero');
    // Two boxes, ৳1,800: free delivery from ৳1,000
    const whole = await shipped(await confirmed(903, orderRequest(box, 2, phoneOf(903), '1800')));
    const all = await invoiceOf(await move(whole.id, 'deliver', { version: whole.version }));
    expect(all.lines.map((l) => [l.unitId, Number(l.quantity), Number(l.unitPrice)])).toEqual([
      [boxId, 2, 900],
    ]);

    // Of the next two, 7 pieces come back: 33 of the 40 are kept, ৳1,485 of the ৳1,800
    const part = await shipped(await confirmed(904, orderRequest(box, 2, phoneOf(904), '1800')));
    const plan = storefrontReturnPlanSchema.parse(
      (await send('GET', `/storefront/orders/${part.id}/return-plan`)).json(),
    );
    expect(Number(plan.lines[0]?.quantity)).toBe(40);
    const done = await move(part.id, 'partly-deliver', {
      version: part.version,
      lines: [{ deliveryLineId: plan.lines[0]?.deliveryLineId, quantity: '7', serialNumbers: [] }],
      collectedAmount: null,
      reason: 'Melted',
    });
    const kept = await invoiceOf(done);
    expect(Number(kept.total)).toBe(1485);
    expect(kept.lines.map((l) => [l.unitId, Number(l.quantity)])).toEqual([[shop.unitId, 33]]);
    expect(await stockOf(item)).toBe(7);
  });

  it('bills the pieces that were kept to the paisa', async () => {
    // 500 sweets for ৳333.33: no price per sweet comes to that, so the line has a small discount
    const item = await packProduct('Sweets', { factor: '500', price: '1', packPrice: '333.33' });
    await stockIn(item, [{ quantity: '1000' }]);
    const { box } = await listBoth(item, 'sweets');
    const sent = await shipped(await confirmed(906, orderRequest(box, 2, phoneOf(906), '746.66')));
    const plan = storefrontReturnPlanSchema.parse(
      (await send('GET', `/storefront/orders/${sent.id}/return-plan`)).json(),
    );
    const done = await move(sent.id, 'partly-deliver', {
      version: sent.version,
      lines: [{ deliveryLineId: plan.lines[0]?.deliveryLineId, quantity: '7', serialNumbers: [] }],
      collectedAmount: null,
      reason: '',
    });
    // 993 of 1,000: ৳661.99, and the ৳80 delivery charge
    expect(Number((await invoiceOf(done)).total)).toBe(741.99);
  });

  it('writes the documents in pieces when the box changed after the order', async () => {
    const item = await packProduct('Lindt');
    await stockIn(item, [{ quantity: '84' }]);
    const { box } = await listBoth(item, 'lindt');
    const headers = shopHeaders(shop.host, clientAddress(905));
    const token = await placeOrder(app, headers, orderRequest(box, 1, phoneOf(905), '830'));
    // The box now holds 40; the shopper was promised 42 for ৳750
    await sql`UPDATE product_units SET factor = 40 WHERE product_id = ${item.product.id}`;
    const { code } = await codeFor(mail.apiUrl, phoneOf(905));
    expect((await shopPost(app, '/orders/verify', headers, { token, code })).statusCode).toBe(200);
    const [row] = z
      .array(z.object({ id: z.uuid() }))
      .parse(await sql`SELECT id::text FROM storefront_orders WHERE phone = ${phoneOf(905)}`);
    const order = await eventually(async () => {
      const found = await getOrder(row?.id ?? '');
      expect(found.salesOrder).not.toBeNull();
      return found;
    });
    const sent = await shipped(order);
    expect(await stockOf(item)).toBe(42);
    const invoice = await invoiceOf(await move(sent.id, 'deliver', { version: sent.version }));
    expect(Number(invoice.total)).toBe(830);
    expect(Number(invoice.lines[0]?.quantity)).toBe(42);
  });
});

describe('what the shop role reads of a pack', () => {
  it('sees only the packs the shop sells, and only of its own workspace', async () => {
    const other = await packProduct('Not in the shop');
    const seen = await sql.begin(async (tx) => {
      await tx`SELECT set_config('app.tenant_id', ${shop.tenantId}, true)`;
      await tx`SET LOCAL ROLE omnivo_public`;
      const rows = await tx`SELECT product_id::text AS id FROM product_units`;
      return z
        .array(z.object({ id: z.uuid() }))
        .parse(rows)
        .map((row) => row.id);
    });
    expect(seen.length).toBeGreaterThan(0);
    expect(seen).not.toContain(other.product.id);
    const elsewhere = await sql.begin(async (tx) => {
      await tx`SELECT set_config('app.tenant_id', ${'00000000-0000-4000-8000-000000000000'}, true)`;
      await tx`SET LOCAL ROLE omnivo_public`;
      return tx`SELECT product_id FROM product_units`;
    });
    expect(elsewhere).toHaveLength(0);
    // The barcode is not granted
    await expect(
      sql.begin(async (tx) => {
        await tx`SET LOCAL ROLE omnivo_public`;
        await tx`SELECT * FROM product_units`;
      }),
    ).rejects.toThrow(/permission denied/);
  });
});
