import { createHash } from 'node:crypto';

import type { INestApplicationContext } from '@nestjs/common';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import {
  problemSchema,
  publicShopSchema,
  setupSchema,
  SHOP_DESIGN_PREVIEW_HEADER,
  SHOP_DESIGN_PREVIEW_MINUTES,
  SHOP_DESIGN_PREVIEW_PARAM,
  SHOP_DESIGNS,
  shopCheckoutSettingsSchema,
  shopDesignPreviewSchema,
  shopListingPageSchema,
  storefrontDesignChoiceSchema,
  storefrontDesignPreviewLinkSchema,
  unitListSchema,
  warehouseListSchema,
} from '@omnivo/contracts';
import type { Redis } from 'ioredis';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { z } from 'zod';

import { REDIS } from '../infra/tokens.js';
import {
  createTestApp,
  createTestWorker,
  eventually,
  TEST_SHOP_KEY,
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
import { clientAddress, orderRequest, phoneOf, shopHeaders } from '../testing/shop-orders.js';
import {
  addCategory,
  addListing,
  createProduct,
  launchShop,
  tenantIdOf,
} from '../testing/storefront.js';

// Step 29e (F2–F6): choosing a shop's design, against a real database and a real Redis. Sunan Mart
// sets its shop up but does not launch it, and has no warehouse yet; Nirvor's shop is launched and
// stays on Classic. The describes run in order and build on each other: read a failure from the
// first one that failed.

let pg: TestPostgres;
let redis: TestRedis;
let app: NestFastifyApplication;
let worker: INestApplicationContext;
// The superuser: grants a design (the console's own tests do that through its routes), and reads
// what no route shows
let sql: postgres.Sql;
let sunan: SignedIn;
let nirvor: SignedIn;
let sunanId: string;
let nirvorId: string;
let nirvorListing: string;

const SUNAN = 'sunan.localhost:4331';
const NIRVOR = 'nirvor.localhost:4331';
const CLASSIC = SHOP_DESIGNS.classic.colors;

type Inject = Awaited<ReturnType<NestFastifyApplication['inject']>>;

function send(method: 'GET' | 'PUT' | 'POST', url: string, payload?: object) {
  return app.inject({
    method,
    url,
    headers: bearer(sunan.accessToken),
    ...(payload && { payload }),
  });
}

// A public read as the shop's server makes it: the host, and the token while its cookie is there
function visit(url: string, host: string, token?: string) {
  return app.inject({
    method: 'GET',
    url: `/public/v1${url}`,
    headers: {
      'x-shop-host': host,
      ...(token !== undefined && { [SHOP_DESIGN_PREVIEW_HEADER]: token }),
    },
  });
}

function openPreview(host: string | undefined, token: string) {
  return app.inject({
    method: 'POST',
    url: '/public/v1/design-preview',
    headers: host === undefined ? {} : { 'x-shop-host': host },
    payload: { token },
  });
}

function ok<T>(res: Inject, schema: { parse: (value: unknown) => T }, status = 200): T {
  expect(res.statusCode, res.body).toBe(status);
  return schema.parse(res.json());
}

function problem(res: Inject, status: number) {
  expect(res.statusCode, res.body).toBe(status);
  return problemSchema.parse(res.json());
}

async function choice() {
  return ok(await send('GET', '/storefront/design'), storefrontDesignChoiceSchema);
}

// A grant as the console writes it (its own tests go through its routes). granted_by has no
// foreign key: the person may leave the team, and the grant stays
async function grant(tenantId: string, design: string) {
  await sql`
    INSERT INTO storefront_design_grants (tenant_id, design, granted_by)
    VALUES (${tenantId}, ${design}, gen_random_uuid())`;
}

// The design the shop draws, as the console changes it (its own tests go through its route)
async function drawn(tenantId: string, design: string): Promise<string> {
  const [row] = await sql<{ before: string }[]>`
    SELECT platform_set_shop_design(${tenantId}, ${design}) AS before`;
  return row?.before ?? '';
}

// A preview link from the Design card, and the token in it. A shop previews only the design it has,
// so it has `design` while the link is made, and its own again afterwards: the token keeps the one
// it was made for
async function previewOf(design: 'classic' | 'bento') {
  const before = await drawn(sunanId, design);
  const link = ok(
    await send('POST', '/storefront/design/preview', { design }),
    storefrontDesignPreviewLinkSchema,
    201,
  );
  await drawn(sunanId, before);
  const token = new URL(link.url).searchParams.get(SHOP_DESIGN_PREVIEW_PARAM) ?? '';
  return { ...link, token };
}

// The workspace's own audit rows of one action, oldest first
async function auditOf(action: string) {
  return z.array(z.object({ changes: z.unknown(), payload: z.string() })).parse(
    await sql`
      SELECT payload->'changes' AS changes, payload::text AS payload FROM audit_logs
      WHERE tenant_id = ${sunanId} AND action = ${action} ORDER BY created_at, id`,
  );
}

async function workspace(who: SignedIn) {
  const auth = { headers: bearer(who.accessToken) };
  expect(
    (await app.inject({ method: 'POST', url: '/setup', payload: { industry: 'retail' }, ...auth }))
      .statusCode,
  ).toBe(200);
  await eventually(async () => {
    const setup = await app.inject({ method: 'GET', url: '/setup', ...auth });
    expect(setupSchema.parse(setup.json()).status).toBe('ready');
  });
  const warehouses = await app.inject({ method: 'GET', url: '/warehouses', ...auth });
  const warehouseId = warehouseListSchema.parse(warehouses.json()).items[0]?.id ?? '';
  const units = await app.inject({ method: 'GET', url: '/units', ...auth });
  const pcs =
    unitListSchema.parse(units.json()).items.find((unit) => unit.code === 'pcs')?.id ?? '';
  return { warehouseId, pcs };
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
  sql = postgres(pg.superuserUrl, { max: 2, onnotice: () => undefined });

  sunan = await signUp(app, {
    companyName: 'Sunan Mart',
    workspaceSlug: 'sunan',
    fullName: 'Sadia Sunan',
    email: 'sadia@sunanmart.com',
    password: 'Sunan-mart-2026',
  });
  const sunanSetup = await workspace(sunan);
  sunanId = await tenantIdOf(sql, 'sunan');
  // A listing for Sunan's preview to show. Its stock is in the warehouse the shop has not picked
  const dates = await addCategory(sql, sunanId, { slug: 'dates', name: 'Dates' });
  const ajwa = await createProduct(app, sunan, sunanSetup.pcs, 'Ajwa Dates 500 g', '950');
  await sql`
    INSERT INTO stock_balances (tenant_id, warehouse_id, product_id, variant_id, quantity)
    VALUES (${sunanId}, ${sunanSetup.warehouseId}, ${ajwa.id}, ${ajwa.variants[0]?.id ?? ''}, 8)`;
  await addListing(sql, sunanId, { product: ajwa, categoryId: dates, slug: 'ajwa-dates' });

  nirvor = await signUp(app, {
    companyName: 'Nirvor Pharmacy',
    workspaceSlug: 'nirvor',
    fullName: 'Nusrat Jahan',
    email: 'nusrat@nirvor.com',
    password: 'Nirvor-pharmacy-2026',
  });
  const nirvorSetup = await workspace(nirvor);
  nirvorId = await tenantIdOf(sql, 'nirvor');
  await launchShop(sql, {
    tenantId: nirvorId,
    subdomain: 'nirvor',
    name: 'Nirvor Pharmacy',
    warehouseId: nirvorSetup.warehouseId,
  });
  const drinks = await addCategory(sql, nirvorId, { slug: 'beverages', name: 'Beverages' });
  const tea = await createProduct(app, nirvor, nirvorSetup.pcs, 'Green Tea', '120');
  await sql`
    INSERT INTO stock_balances (tenant_id, warehouse_id, product_id, variant_id, quantity)
    VALUES (${nirvorId}, ${nirvorSetup.warehouseId}, ${tea.id}, ${tea.variants[0]?.id ?? ''}, 5)`;
  nirvorListing = await addListing(sql, nirvorId, {
    product: tea,
    categoryId: drinks,
    slug: 'green-tea',
  });
}, 180_000);

afterAll(async () => {
  await sql.end();
  await worker.close();
  await app.close();
  await Promise.all([pg.container.stop(), redis.container.stop()]);
});

describe('before the shop is set up', () => {
  it('answers 409 storefront_not_set_up on the card and the preview', async () => {
    expect(problem(await send('GET', '/storefront/design'), 409).code).toBe(
      'storefront_not_set_up',
    );
    const preview = await send('POST', '/storefront/design/preview', { design: 'classic' });
    expect(problem(preview, 409).code).toBe('storefront_not_set_up');

    // Set up, not launched, no warehouse picked yet: Shop settings lets both wait for the launch
    await sql`
      INSERT INTO storefront_settings (tenant_id, subdomain, name, hotline, address, delivery_zones,
        second_language_on, slot_days, delivery_slots)
      VALUES (${sunanId}, 'sunan', 'Sunan Mart', '09612-111111', 'Dhanmondi 27, Dhaka',
        ${sql.json([{ id: 'inside_dhaka', name: 'Inside Dhaka', charge: '60' }])}, true, 2,
        ${sql.json([
          {
            id: 'slot-0a1b2c3d',
            from: '10:00',
            to: '12:00',
            zoneIds: ['inside_dhaka'],
            cutoffMinutes: 60,
            capacity: null,
          },
        ])})`;
  });
});

describe('the Design card (step 42)', () => {
  it('names the one design the shop has, never another', async () => {
    expect(await choice()).toMatchObject({ design: 'classic', designs: ['classic'], ...CLASSIC });
    // A row the shop does not draw (from before step 42) offers nothing
    await grant(sunanId, 'bento');
    expect((await choice()).designs).toEqual(['classic']);

    await drawn(sunanId, 'bento');
    expect(await choice()).toMatchObject({ design: 'bento', designs: ['bento'], ...CLASSIC });
    await drawn(sunanId, 'classic');
  });

  it('has no route that changes it', async () => {
    const { version } = await choice();
    const put = await send('PUT', '/storefront/design', {
      design: 'bento',
      version,
      useDesignColors: false,
    });
    expect(put.statusCode).toBe(404);
    expect(await choice()).toMatchObject({ design: 'classic', version });
  });
});

describe('the preview link (F2)', () => {
  it('answers a 30-minute link to the shop, and logs it without the token', async () => {
    const started = Date.now();
    const link = await previewOf('bento');
    const url = new URL(link.url);
    expect(url.hostname).toBe('sunan.localhost');
    expect(url.pathname).toBe('/');
    expect(link.token).toMatch(/^[A-Za-z0-9_-]{22}$/);
    const ends = new Date(link.expiresAt).getTime();
    expect(ends - started).toBeGreaterThanOrEqual(SHOP_DESIGN_PREVIEW_MINUTES * 60_000 - 1_000);
    expect(ends - started).toBeLessThanOrEqual(SHOP_DESIGN_PREVIEW_MINUTES * 60_000 + 5_000);

    const rows = await auditOf('storefront.design_previewed');
    expect(rows.map((row) => row.changes)).toEqual([{ design: { from: null, to: 'bento' } }]);
    expect(rows[0]?.payload).not.toContain(link.token);

    // Redis keeps the token's hash, never the token, and drops it by itself
    const store = app.get<symbol, Redis>(REDIS);
    const key = `shop-design-preview:${createHash('sha256').update(link.token).digest('hex')}`;
    expect(await store.get(key)).not.toContain(link.token);
    const ttl = await store.ttl(key);
    expect(ttl).toBeGreaterThan(SHOP_DESIGN_PREVIEW_MINUTES * 60 - 10);
    expect(ttl).toBeLessThanOrEqual(SHOP_DESIGN_PREVIEW_MINUTES * 60);
  });

  it("refuses a design that is not the shop's own", async () => {
    const refused = await send('POST', '/storefront/design/preview', { design: 'bento' });
    expect(problem(refused, 403).code).toBe('storefront_design_not_granted');
  });
});

describe('a shop seen through a preview (F2)', () => {
  it('is no shop at all without the token', async () => {
    expect(problem(await visit('/shop', SUNAN), 404).code).toBe('storefront_not_found');
  });

  it('opens the token on its own host, in its design, until it ends', async () => {
    const link = await previewOf('bento');
    const opened = ok(await openPreview(SUNAN, link.token), shopDesignPreviewSchema);
    expect(opened).toEqual({ design: 'bento', expiresAt: link.expiresAt });

    const shop = ok(await visit('/shop', SUNAN, link.token), publicShopSchema);
    expect(shop).toMatchObject({ preview: true, languageSwitch: true });
    expect(shop.design.id).toBe('bento');
  });

  it('opens every page of a shop that is not launched, with nothing in stock', async () => {
    const { token } = await previewOf('bento');
    const page = ok(await visit('/listings', SUNAN, token), shopListingPageSchema);
    expect(page.items.map((item) => [item.slug, item.inStock])).toEqual([['ajwa-dates', false]]);
    expect((await visit('/categories', SUNAN, token)).statusCode).toBe(200);
    expect((await visit('/products/ajwa-dates', SUNAN, token)).statusCode).toBe(200);
  });

  it("answers each design's own checkout and shop rules, never the saved design's", async () => {
    const bento = (await previewOf('bento')).token;
    const classic = (await previewOf('classic')).token;
    const inBento = ok(await visit('/checkout-settings', SUNAN, bento), shopCheckoutSettingsSchema);
    expect(inBento.slots.length).toBeGreaterThan(0);
    const inClassic = ok(
      await visit('/checkout-settings', SUNAN, classic),
      shopCheckoutSettingsSchema,
    );
    expect(inClassic.slots).toEqual([]);

    const shop = ok(await visit('/shop', SUNAN, classic), publicShopSchema);
    expect(shop.design.id).toBe('classic');
    // The switch is on in the settings, but Classic has no language button
    expect(shop.languageSwitch).toBe(false);
  });

  it('answers 404 shop_preview_invalid for every token that opens nothing', async () => {
    const { token } = await previewOf('bento');
    const wrong = [
      // Not a token's shape: no Redis round trip
      await visit('/shop', SUNAN, 'nope'),
      // The right shape, never made
      await visit('/shop', SUNAN, 'A'.repeat(22)),
      // Sunan's token on Nirvor's address
      await visit('/shop', NIRVOR, token),
      await openPreview(NIRVOR, token),
      // No host at all
      await openPreview(undefined, token),
      // A host that is no shop of ours
      await visit('/shop', 'sunan.example.com', token),
    ];
    for (const res of wrong) expect(problem(res, 404).code).toBe('shop_preview_invalid');
    // Nirvor's own visitors never notice
    expect(ok(await visit('/shop', NIRVOR), publicShopSchema).preview).toBe(false);
    // The body's token is checked by the contract first
    expect(problem(await openPreview(SUNAN, 'nope'), 400).fieldErrors).toEqual({
      token: ['shop_preview_invalid'],
    });
  });

  it('ends with its time, and when its key is gone', async () => {
    const store = app.get<symbol, Redis>(REDIS);
    const { token } = await previewOf('bento');
    const key = `shop-design-preview:${createHash('sha256').update(token).digest('hex')}`;
    const kept = z
      .object({ tenantId: z.string(), design: z.string() })
      .parse(JSON.parse((await store.get(key)) ?? '{}'));
    // A clock a moment past the end, before Redis drops the key
    await store.set(
      key,
      JSON.stringify({ ...kept, expiresAt: new Date(Date.now() - 1_000).toISOString() }),
    );
    expect(problem(await visit('/shop', SUNAN, token), 404).code).toBe('shop_preview_invalid');
    // A value of another shape (another version, or by hand) is no preview, never a 500
    await store.set(key, '{"tenantId":1}');
    expect(problem(await visit('/shop', SUNAN, token), 404).code).toBe('shop_preview_invalid');
    await store.del(key);
    expect(problem(await openPreview(SUNAN, token), 404).code).toBe('shop_preview_invalid');
  });

  it('stops working on the old address after the shop moves', async () => {
    const { token } = await previewOf('bento');
    await sql`UPDATE storefront_settings SET subdomain = 'sunan-mart' WHERE tenant_id = ${sunanId}`;
    expect(problem(await visit('/shop', SUNAN, token), 404).code).toBe('shop_preview_invalid');
    // A token names the workspace, so the new address opens: the link took the person there
    expect((await visit('/shop', 'sunan-mart.localhost', token)).statusCode).toBe(200);
    await sql`UPDATE storefront_settings SET subdomain = 'sunan' WHERE tenant_id = ${sunanId}`;
    expect((await visit('/shop', SUNAN, token)).statusCode).toBe(200);
  });

  it('previews a launched shop in another design while its shoppers keep the saved one', async () => {
    await drawn(nirvorId, 'bento');
    const link = ok(
      await app.inject({
        method: 'POST',
        url: '/storefront/design/preview',
        headers: bearer(nirvor.accessToken),
        payload: { design: 'bento' },
      }),
      storefrontDesignPreviewLinkSchema,
      201,
    );
    await drawn(nirvorId, 'classic');
    const nirvorToken = new URL(link.url).searchParams.get(SHOP_DESIGN_PREVIEW_PARAM) ?? '';
    const previewed = ok(await visit('/shop', NIRVOR, nirvorToken), publicShopSchema);
    expect([previewed.design.id, previewed.preview]).toEqual(['bento', true]);
    const real = ok(await visit('/shop', NIRVOR), publicShopSchema);
    expect([real.design.id, real.preview]).toEqual(['classic', false]);
  });
});

describe('no order from a preview (F3)', () => {
  const order = () => orderRequest(nirvorListing, 1, phoneOf(901), '200.00');

  it('refuses every order route while the header is there, a dead token too', async () => {
    const { token } = await previewOf('bento');
    for (const value of [token, 'nope']) {
      const res = await app.inject({
        method: 'POST',
        url: '/public/v1/orders',
        headers: {
          ...shopHeaders(NIRVOR, clientAddress(901)),
          [SHOP_DESIGN_PREVIEW_HEADER]: value,
        },
        payload: order(),
      });
      expect(problem(res, 403).code).toBe('shop_preview_no_orders');
    }
    const [count] = await sql<{ n: number }[]>`
      SELECT count(*)::int AS n FROM storefront_orders WHERE tenant_id = ${nirvorId}`;
    expect(count?.n).toBe(0);
  });

  it('checks the shop key first: without it, a preview is never mentioned', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/public/v1/orders',
      headers: {
        ...shopHeaders(NIRVOR, clientAddress(902)),
        'x-shop-key': `${TEST_SHOP_KEY}-wrong`,
        [SHOP_DESIGN_PREVIEW_HEADER]: 'nope',
      },
      payload: order(),
    });
    expect(problem(res, 401).code).toBe('storefront_shop_key_invalid');
  });
});
