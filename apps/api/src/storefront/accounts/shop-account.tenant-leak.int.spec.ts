import type { INestApplicationContext } from '@nestjs/common';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import {
  problemSchema,
  publicOrderPlacedSchema,
  shopAccountCodeSentSchema,
  shopAccountOrderPageSchema,
  shopAccountSavedSchema,
  shopAccountSignedInSchema,
} from '@omnivo/contracts';
import { sql as drizzleSql } from 'drizzle-orm';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import {
  createTestApp,
  createTestWorker,
  eventually,
  testConfig,
  testWorkerConfig,
} from '../../testing/app.js';
import {
  startMail,
  startPostgres,
  startRedis,
  type TestMail,
  type TestPostgres,
  type TestRedis,
} from '../../testing/containers.js';
import { type SignedIn, signUp } from '../../testing/http.js';
import { lastMailTo } from '../../testing/mailpit.js';
import {
  clientAddress,
  type OrderShop,
  orderRequest,
  orderShop,
  phoneOf,
  shopHeaders,
  shopPost,
} from '../../testing/shop-orders.js';
import { ShopDb } from '../shop-db.js';

// Step 35a: one person shops at Nirvor and at Acme with the same email. They are two accounts: a
// session, a code or an order of one opens nothing in the other. Then the database's own walls.
let pg: TestPostgres;
let redis: TestRedis;
let mail: TestMail;
let app: NestFastifyApplication;
let worker: INestApplicationContext;
let sql: postgres.Sql;
// The API's own login: the ERP's reads and writes, under a workspace's RLS
let asApp: postgres.Sql;
let nirvor: OrderShop;
let acme: OrderShop;

const EMAIL = 'farhana@example.com';

interface Shopper {
  session: string;
  orderNo: string;
  orderToken: string;
  phone: string;
}
let atNirvor: Shopper;
let atAcme: Shopper;

// drizzle wraps the driver's error (DrizzleQueryError); Postgres's own one is on a .cause
function pgErrorOf(error: unknown): { code: string; message: string } | null {
  for (let current: unknown = error; current instanceof Error; current = current.cause) {
    if ('code' in current && typeof current.code === 'string') {
      return { code: current.code, message: current.message };
    }
  }
  return null;
}

function expectDenied(error: unknown, table: string): void {
  expect(pgErrorOf(error)).toEqual({
    code: '42501',
    message: `permission denied for table ${table}`,
  });
}

function post(shop: OrderShop, n: number, url: string, payload: object) {
  return shopPost(app, url, shopHeaders(shop.host, clientAddress(n)), payload);
}

async function newestCode(shopName: string): Promise<string> {
  return eventually(async () => {
    const message = await lastMailTo(mail.apiUrl, EMAIL, `Your sign-in code for ${shopName}`);
    const code = /\b(\d{6})\b/.exec(message.text)?.[1];
    expect(code).toBeDefined();
    return code ?? '';
  });
}

async function shopperAt(shop: OrderShop, name: string, n: number): Promise<Shopper> {
  const phone = phoneOf(n);
  const placed = await post(shop, n, '/orders', orderRequest(shop.listingId, 2, phone, '538'));
  expect(placed.statusCode, placed.body).toBe(201);
  const { answer, token: orderToken } = publicOrderPlacedSchema.parse(placed.json());
  if (answer.next !== 'confirmed') throw new Error(`the order answered ${answer.next}`);
  const asked = await post(shop, n, '/account/code', { email: EMAIL });
  const { token } = shopAccountCodeSentSchema.parse(asked.json());
  const code = await newestCode(name);
  const signedIn = await post(shop, n, '/account/sign-in', {
    token,
    code,
    orders: [{ orderNo: answer.orderNo, token: orderToken }],
  });
  expect(signedIn.statusCode, signedIn.body).toBe(201);
  const { session, linkedOrders } = shopAccountSignedInSchema.parse(signedIn.json());
  expect(linkedOrders).toBe(1);
  return { session, orderNo: answer.orderNo, orderToken, phone };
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
  sql = postgres(pg.superuserUrl, { max: 2 });
  asApp = postgres(pg.appUrl, { max: 1 });
  const nirvorOwner: SignedIn = await signUp(app, {
    companyName: 'Nirvor Pharmacy',
    workspaceSlug: 'nirvor',
    fullName: 'Nusrat Jahan',
    email: 'nusrat@nirvor.com',
    password: 'Nirvor-pharmacy-2026',
  });
  const acmeOwner: SignedIn = await signUp(app, {
    companyName: 'Acme Traders',
    workspaceSlug: 'acme',
    fullName: 'Karim Uddin',
    email: 'karim@acme.com',
    password: 'Acme-traders-2026',
  });
  nirvor = await orderShop(app, sql, nirvorOwner, { slug: 'nirvor', name: 'Nirvor', stock: 50 });
  acme = await orderShop(app, sql, acmeOwner, { slug: 'acme', name: 'Acme', stock: 50 });
  await sql`UPDATE storefront_settings SET cod_check = 'none', accounts_on = true`;
  atNirvor = await shopperAt(nirvor, 'Nirvor', 1100);
  // Two more orders at Acme, so its numbers are not Nirvor's: both shops start at W-000001
  for (const n of [1101, 1102]) {
    const res = await post(acme, n, '/orders', orderRequest(acme.listingId, 2, phoneOf(n), '538'));
    expect(res.statusCode, res.body).toBe(201);
  }
  atAcme = await shopperAt(acme, 'Acme', 1103);
}, 300_000);

afterAll(async () => {
  await worker.close();
  await app.close();
  await asApp.end();
  await sql.end();
  await Promise.all([pg.container.stop(), redis.container.stop(), mail.container.stop()]);
});

describe("another shop's account", () => {
  it('is not this one, with the same email', async () => {
    const [count] = await sql`
      SELECT count(*)::int AS n, count(DISTINCT tenant_id)::int AS shops
      FROM storefront_shoppers WHERE email = ${EMAIL}`;
    expect(count).toEqual({ n: 2, shops: 2 });
    const orders = async (shop: OrderShop, shopper: Shopper) =>
      shopAccountOrderPageSchema
        .parse((await post(shop, 1110, '/account/orders', { session: shopper.session })).json())
        .items.map((order) => order.orderNo);
    expect(await orders(nirvor, atNirvor)).toEqual([atNirvor.orderNo]);
    expect(await orders(acme, atAcme)).toEqual([atAcme.orderNo]);
  });

  it("is closed to this shop's session on every route", async () => {
    const { session } = atNirvor;
    const id = '019a0000-0000-7000-8000-000000000000';
    const calls: [string, object][] = [
      ['/account/view', {}],
      ['/account/update', { name: 'X', phone: '', marketing: true }],
      [
        '/account/addresses/save',
        {
          name: 'X',
          phone: '01812345678',
          address: 'House 7, Road 2, Dhanmondi',
          zoneId: 'inside_dhaka',
          isDefault: true,
        },
      ],
      ['/account/addresses/delete', { id }],
      ['/account/orders', {}],
      ['/account/orders/find', { orderNo: atAcme.orderNo }],
      ['/account/orders/add', { orderNo: atAcme.orderNo, phone: atAcme.phone }],
      ['/account/saved', { add: [acme.listingId] }],
      ['/account/delete', {}],
    ];
    for (const [url, body] of calls) {
      const res = await post(acme, 1111, url, { session, ...body });
      expect(res.statusCode, `${url}: ${res.body}`).toBe(404);
      expect(problemSchema.parse(res.json()).code).toBe('shop_account_signed_out');
    }
    // Signing out there does not sign out here
    await post(acme, 1111, '/account/sign-out', { session });
    expect((await post(nirvor, 1111, '/account/view', { session })).statusCode).toBe(200);
  });

  it("takes no code, order or listing of this shop's", async () => {
    const asked = await post(nirvor, 1112, '/account/code', { email: 'code@example.com' });
    const { token } = shopAccountCodeSentSchema.parse(asked.json());
    const elsewhere = await post(acme, 1112, '/account/sign-in', { token, code: '123456' });
    expect(problemSchema.parse(elsewhere.json()).code).toBe('shop_account_code_ended');

    const order = await post(acme, 1112, '/account/orders/find', {
      session: atAcme.session,
      orderNo: atNirvor.orderNo,
    });
    expect(order.statusCode).toBe(404);
    const saved = await post(acme, 1112, '/account/saved', {
      session: atAcme.session,
      add: [nirvor.listingId, acme.listingId],
    });
    expect(shopAccountSavedSchema.parse(saved.json()).ids).toEqual([acme.listingId]);
  });
});

describe("the database's walls", () => {
  it("shows omnivo_shop this shop's shoppers only", async () => {
    const seen = await app.get(ShopDb).orders(nirvor.host, (tx) =>
      tx.execute(drizzleSql`
        SELECT (SELECT count(*) FROM storefront_shoppers)::int AS shoppers,
               (SELECT count(*) FROM storefront_shoppers WHERE tenant_id = ${acme.tenantId})::int AS others,
               (SELECT count(*) FROM storefront_shopper_sessions WHERE tenant_id = ${acme.tenantId})::int AS sessions,
               (SELECT count(*) FROM storefront_shopper_addresses WHERE tenant_id = ${acme.tenantId})::int AS addresses`),
    );
    expect(seen[0]).toEqual({ shoppers: 1, others: 0, sessions: 0, addresses: 0 });
  });

  it('keeps every shopper table from omnivo_public, the role of the pages', async () => {
    for (const table of [
      'storefront_shoppers',
      'storefront_shopper_sessions',
      'storefront_shopper_codes',
      'storefront_shopper_addresses',
      'storefront_shopper_saved',
    ]) {
      const error = await app
        .get(ShopDb)
        .read(nirvor.host, (tx) =>
          tx.execute(drizzleSql`SELECT count(*) FROM ${drizzleSql.identifier(table)}`),
        )
        .catch((caught: unknown) => caught);
      expectDenied(error, table);
    }
  });

  it("keeps a shopper's sign-ins from the ERP, even its own workspace's", async () => {
    for (const table of ['storefront_shopper_sessions', 'storefront_shopper_codes']) {
      const error = await asApp
        .begin(async (tx) => {
          await tx`SELECT set_config('app.tenant_id', ${nirvor.tenantId}, true)`;
          await tx`SELECT count(*) FROM ${tx(table)}`;
        })
        .catch((caught: unknown) => caught);
      expectDenied(error, table);
    }
    // Without a workspace it sees no shopper at all
    const [none] = await asApp`SELECT count(*)::int AS n FROM storefront_shoppers`;
    expect(none?.n).toBe(0);
  });

  it("refuses an order in another shop's account", async () => {
    const error = await sql`
      UPDATE storefront_orders
      SET shopper_id = (SELECT id FROM storefront_shoppers WHERE tenant_id = ${acme.tenantId})
      WHERE tenant_id = ${nirvor.tenantId}`.catch((caught: unknown) => caught);
    expect(pgErrorOf(error)?.code).toBe('23503');
  });
});
