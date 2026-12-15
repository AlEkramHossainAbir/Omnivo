import type { INestApplicationContext } from '@nestjs/common';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import {
  problemSchema,
  publicOrderPlacedSchema,
  publicShopSchema,
  SHOP_ACCOUNT_ADDRESSES_MAX,
  SHOP_ACCOUNT_CODES_PER_EMAIL,
  type ShopAccount,
  shopAccountCodeSentSchema,
  shopAccountOrderPageSchema,
  shopAccountOrderSchema,
  shopAccountSavedSchema,
  shopAccountSchema,
  shopAccountSignedInSchema,
} from '@omnivo/contracts';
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
  addShopProduct,
  clientAddress,
  type OrderShop,
  orderRequest,
  orderShop,
  phoneOf,
  shopHeaders,
  shopPost,
  wrongCode,
} from '../../testing/shop-orders.js';

// Step 35a: a shopper's account in one shop, through the routes the shop's server calls. Orders are
// placed with no check (cod_check = none), so each is confirmed at once: the phone code has its own
// tests. Every test has its own email, phones and shopper address, because the limits count them
// across the whole API.
let pg: TestPostgres;
let redis: TestRedis;
let mail: TestMail;
let app: NestFastifyApplication;
let worker: INestApplicationContext;
let sql: postgres.Sql;
let owner: SignedIn;
let shop: OrderShop;

// Two face washes (৳229 each) and the ৳80 delivery charge
const TWO = '538';
const NOBODY = 'A'.repeat(22);
const MISSING = '019a0000-0000-7000-8000-000000000000';

function post(n: number, url: string, payload: object) {
  return shopPost(app, url, shopHeaders(shop.host, clientAddress(n)), payload);
}

function problemOf(res: { json: () => unknown }) {
  return problemSchema.parse(res.json());
}

async function accountsOn(on: boolean): Promise<void> {
  await sql`UPDATE storefront_settings SET accounts_on = ${on} WHERE tenant_id = ${shop.tenantId}`;
}

// The code in the newest email. `after`: an email already read, to wait for the next one
async function emailedCode(email: string, after?: string): Promise<{ code: string; id: string }> {
  return eventually(async () => {
    const message = await lastMailTo(mail.apiUrl, email);
    if (after !== undefined) expect(message.id).not.toBe(after);
    const code = /\b(\d{6})\b/.exec(message.text)?.[1];
    expect(code, message.text).toBeDefined();
    return { code: code ?? '', id: message.id };
  });
}

async function askCode(n: number, email: string): Promise<string> {
  const res = await post(n, '/account/code', { email });
  expect(res.statusCode, res.body).toBe(201);
  return shopAccountCodeSentSchema.parse(res.json()).token;
}

interface Placed {
  orderNo: string;
  token: string;
  phone: string;
}

async function signIn(
  n: number,
  email: string,
  orders: Placed[] = [],
  after?: string,
): Promise<{ session: string; linkedOrders: number; mailId: string }> {
  const token = await askCode(n, email);
  const { code, id } = await emailedCode(email, after);
  const res = await post(n, '/account/sign-in', {
    token,
    code,
    orders: orders.map((order) => ({ orderNo: order.orderNo, token: order.token })),
  });
  expect(res.statusCode, res.body).toBe(201);
  return { ...shopAccountSignedInSchema.parse(res.json()), mailId: id };
}

async function place(n: number, phone: string, session?: string): Promise<Placed> {
  const res = await post(n, '/orders', {
    ...orderRequest(shop.listingId, 2, phone, TWO),
    ...(session === undefined ? {} : { session }),
  });
  expect(res.statusCode, res.body).toBe(201);
  const { answer, token } = publicOrderPlacedSchema.parse(res.json());
  if (answer.next !== 'confirmed') throw new Error(`the order answered ${answer.next}`);
  return { orderNo: answer.orderNo, token, phone };
}

async function view(n: number, session: string): Promise<ShopAccount> {
  const res = await post(n, '/account/view', { session });
  expect(res.statusCode, res.body).toBe(200);
  return shopAccountSchema.parse(res.json());
}

async function orderNumbers(n: number, session: string): Promise<string[]> {
  const res = await post(n, '/account/orders', { session });
  expect(res.statusCode, res.body).toBe(200);
  return shopAccountOrderPageSchema.parse(res.json()).items.map((order) => order.orderNo);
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
  owner = await signUp(app, {
    companyName: 'Nirvor Pharmacy',
    workspaceSlug: 'nirvor',
    fullName: 'Nusrat Jahan',
    email: 'nusrat@nirvor.com',
    password: 'Nirvor-pharmacy-2026',
  });
  shop = await orderShop(app, sql, owner, { slug: 'nirvor', name: 'Nirvor', stock: 500 });
  await sql`
    UPDATE storefront_settings SET cod_check = 'none', accounts_on = true
    WHERE tenant_id = ${shop.tenantId}`;
}, 240_000);

afterAll(async () => {
  await worker.close();
  await app.close();
  await sql.end();
  await Promise.all([pg.container.stop(), redis.container.stop(), mail.container.stop()]);
});

describe('the switch', () => {
  it('opens no account in a shop that has them off, and keeps the sign-ins for later', async () => {
    const { session } = await signIn(1000, 'switch@example.com');
    await accountsOn(false);
    try {
      const code = await post(1000, '/account/code', { email: 'switch@example.com' });
      expect(code.statusCode).toBe(404);
      expect(problemOf(code).code).toBe('shop_accounts_off');
      const seen = await post(1000, '/account/view', { session });
      expect(seen.statusCode).toBe(404);
      const answer = await app.inject({
        method: 'GET',
        url: '/public/v1/shop',
        headers: { 'x-shop-host': shop.host },
      });
      expect(publicShopSchema.parse(answer.json()).accounts).toBe(false);
      // The checkout works as for a guest: an order never fails for a session
      await place(1000, phoneOf(1000), session);
    } finally {
      await accountsOn(true);
    }
    expect((await view(1000, session)).email).toBe('switch@example.com');
    expect(await orderNumbers(1000, session)).toEqual([]);
  });

  it('refuses a call that has no shop key', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/public/v1/account/code',
      headers: { 'x-shop-host': shop.host },
      payload: { email: 'nokey@example.com' },
    });
    expect(res.statusCode).toBe(401);
  });
});

describe('signing in', () => {
  it('emails a code from the shop, and makes one account however the email is typed', async () => {
    const first = await signIn(1010, 'farhana@example.com');
    const message = await lastMailTo(mail.apiUrl, 'farhana@example.com');
    expect(message.from.name).toBe('Nirvor');
    // A locked phone shows the subject to anyone
    expect(message.subject).not.toMatch(/\d{6}/);
    const token = await askCode(1010, 'Farhana@Example.com');
    const { code } = await emailedCode('farhana@example.com', first.mailId);
    const again = await post(1010, '/account/sign-in', { token, code });
    expect(again.statusCode, again.body).toBe(201);
    const [count] = await sql`
      SELECT count(*)::int AS n FROM storefront_shoppers
      WHERE tenant_id = ${shop.tenantId} AND email = 'farhana@example.com'`;
    expect(count?.n).toBe(1);
    expect(await view(1010, first.session)).toEqual({
      email: 'farhana@example.com',
      name: null,
      phone: null,
      marketing: false,
      addresses: [],
    });
  });

  it('keeps only hashes of the session and of the code', async () => {
    const token = await askCode(1011, 'hashes@example.com');
    const { code } = await emailedCode('hashes@example.com');
    const [row] = await sql`
      SELECT token_hash, code_hash FROM storefront_shopper_codes WHERE email = 'hashes@example.com'`;
    expect(row?.token_hash).not.toBe(token);
    expect(row?.code_hash).not.toContain(code);
    const res = await post(1011, '/account/sign-in', { token, code });
    const { session } = shopAccountSignedInSchema.parse(res.json());
    const [kept] = await sql`
      SELECT count(*)::int AS n FROM storefront_shopper_sessions WHERE token_hash = ${session}`;
    expect(kept?.n).toBe(0);
  });

  it('works once, and counts five wrong codes', async () => {
    const email = 'codes@example.com';
    const token = await askCode(1012, email);
    const { code, id } = await emailedCode(email);
    const wrong = await post(1012, '/account/sign-in', { token, code: wrongCode(code) });
    expect(wrong.statusCode).toBe(422);
    expect(problemOf(wrong)).toMatchObject({
      code: 'shop_account_code_wrong',
      params: { triesLeft: 4 },
    });
    expect((await post(1012, '/account/sign-in', { token, code })).statusCode).toBe(201);
    const twice = await post(1012, '/account/sign-in', { token, code });
    expect(problemOf(twice).code).toBe('shop_account_code_ended');

    const next = await askCode(1012, email);
    const { code: right } = await emailedCode(email, id);
    for (let tries = 4; tries > 0; tries -= 1) {
      const res = await post(1012, '/account/sign-in', { token: next, code: wrongCode(right) });
      expect(problemOf(res).params).toEqual({ triesLeft: tries });
    }
    const fifth = await post(1012, '/account/sign-in', { token: next, code: wrongCode(right) });
    expect(problemOf(fifth).code).toBe('shop_account_code_ended');
    // The right one is too late now
    const late = await post(1012, '/account/sign-in', { token: next, code: right });
    expect(problemOf(late).code).toBe('shop_account_code_ended');
  });

  it('ends a code after its ten minutes', async () => {
    const token = await askCode(1013, 'late@example.com');
    const { code } = await emailedCode('late@example.com');
    await sql`
      UPDATE storefront_shopper_codes SET expires_at = now() - interval '1 second'
      WHERE email = 'late@example.com'`;
    const res = await post(1013, '/account/sign-in', { token, code });
    expect(res.statusCode).toBe(422);
    expect(problemOf(res).code).toBe('shop_account_code_ended');
  });

  it('sends one email only so many codes an hour, from any connection', async () => {
    for (let sent = 0; sent < SHOP_ACCOUNT_CODES_PER_EMAIL; sent += 1) {
      await askCode(1020 + sent, 'many@example.com');
    }
    const res = await post(1030, '/account/code', { email: 'many@example.com' });
    expect(res.statusCode).toBe(429);
    expect(problemOf(res).code).toBe('shop_account_code_limit');
    expect(problemOf(res).params).toHaveProperty('minutes');
  });

  it('signs out, and an ended sign-in opens nothing', async () => {
    const { session } = await signIn(1031, 'out@example.com');
    expect((await post(1031, '/account/sign-out', { session })).statusCode).toBe(204);
    const gone = await post(1031, '/account/view', { session });
    expect(gone.statusCode).toBe(404);
    expect(problemOf(gone).code).toBe('shop_account_signed_out');
    // Again, and one that never was: nothing to complain about
    expect((await post(1031, '/account/sign-out', { session: NOBODY })).statusCode).toBe(204);
  });
});

describe('the orders', () => {
  it("joins this browser's orders at the sign-in, and learns the name and address", async () => {
    const phone = phoneOf(1040);
    const older = await place(1040, phone);
    const newer = await place(1040, phone);
    const { session, linkedOrders } = await signIn(1040, 'orders@example.com', [
      older,
      newer,
      // A number with the wrong token joins nothing, and stops nothing
      { ...older, token: NOBODY },
    ]);
    expect(linkedOrders).toBe(2);
    expect(await orderNumbers(1040, session)).toEqual([newer.orderNo, older.orderNo]);
    const account = await view(1040, session);
    expect(account).toMatchObject({ name: 'Nusrat Jahan', phone });
    expect(account.addresses).toMatchObject([
      { address: 'House 12, Road 5, Mirpur 10, Dhaka', zoneId: 'inside_dhaka', isDefault: true },
    ]);
    const res = await post(1040, '/account/orders/find', { session, orderNo: older.orderNo });
    expect(shopAccountOrderSchema.parse(res.json())).toMatchObject({
      orderNo: older.orderNo,
      phone,
      total: '538.0000',
      shipments: [],
      lines: [{ listingId: shop.listingId, quantity: 2 }],
    });
  });

  it('puts a signed-in order straight into the account', async () => {
    const { session } = await signIn(1041, 'signed-in@example.com');
    const order = await place(1041, phoneOf(1041), session);
    expect(await orderNumbers(1041, session)).toEqual([order.orderNo]);
    expect((await view(1041, session)).addresses).toHaveLength(1);
    // A guest's order with a session nobody knows is still an order
    await place(1041, phoneOf(1041), NOBODY);
    expect(await orderNumbers(1041, session)).toEqual([order.orderNo]);
  });

  it('adds an older order by its number and phone, without its name or address', async () => {
    const order = await place(1042, phoneOf(1042));
    const { session } = await signIn(1042, 'older@example.com');
    const wrong = await post(1042, '/account/orders/add', {
      session,
      orderNo: order.orderNo,
      phone: phoneOf(1),
    });
    expect(wrong.statusCode).toBe(404);
    expect(problemOf(wrong).code).toBe('shop_track_not_found');
    const added = await post(1042, '/account/orders/add', {
      session,
      orderNo: order.orderNo,
      phone: order.phone,
    });
    expect(added.statusCode, added.body).toBe(200);
    const find = await post(1042, '/account/orders/find', { session, orderNo: order.orderNo });
    expect(shopAccountOrderSchema.parse(find.json())).toMatchObject({
      name: null,
      phone: null,
      address: null,
      lines: [{ quantity: 2 }],
    });
    expect(find.body).not.toContain('Mirpur');
    expect((await view(1042, session)).addresses).toEqual([]);

    // The browser that placed it signs in with the same email: its own address shows from now on
    const before = await lastMailTo(mail.apiUrl, 'older@example.com');
    const again = await signIn(1042, 'older@example.com', [order], before.id);
    expect(again.linkedOrders).toBe(1);
    const own = await post(1042, '/account/orders/find', {
      session: again.session,
      orderNo: order.orderNo,
    });
    expect(shopAccountOrderSchema.parse(own.json()).phone).toBe(order.phone);
  });

  it("never takes or opens another account's order", async () => {
    const order = await place(1043, phoneOf(1043));
    const mine = await signIn(1043, 'first@example.com', [order]);
    expect(mine.linkedOrders).toBe(1);
    const other = await signIn(1044, 'second@example.com', [order]);
    expect(other.linkedOrders).toBe(0);
    const add = await post(1044, '/account/orders/add', {
      session: other.session,
      orderNo: order.orderNo,
      phone: order.phone,
    });
    expect(add.statusCode).toBe(409);
    expect(problemOf(add).code).toBe('shop_account_order_taken');
    const find = await post(1044, '/account/orders/find', {
      session: other.session,
      orderNo: order.orderNo,
    });
    expect(find.statusCode).toBe(404);
  });

  it('pages the list, 20 at a time', async () => {
    const order = await place(1045, phoneOf(1045));
    const { session } = await signIn(1045, 'pages@example.com', [order]);
    // 20 older copies of it, straight in the tables: the limits allow a phone five orders an hour
    await sql`
      WITH source AS (
        SELECT * FROM storefront_orders
        WHERE tenant_id = ${shop.tenantId} AND order_no = ${order.orderNo}
      ), copies AS (
        INSERT INTO storefront_orders
        SELECT (jsonb_populate_record(NULL::storefront_orders, to_jsonb(source) || jsonb_build_object(
          'id', gen_random_uuid(),
          'order_no', 'W-9' || lpad(n::text, 5, '0'),
          'sales_order_id', NULL,
          'created_at', source.created_at - n * interval '1 minute',
          'order_token_hash', encode(sha256(('order' || n)::bytea), 'hex'),
          'tracking_token_hash', encode(sha256(('track' || n)::bytea), 'hex')
        ))).*
        FROM source, generate_series(1, 20) AS n
        RETURNING id, tenant_id
      )
      INSERT INTO storefront_order_lines
      SELECT (jsonb_populate_record(NULL::storefront_order_lines, to_jsonb(line) || jsonb_build_object(
        'id', gen_random_uuid(), 'order_id', copies.id))).*
      FROM copies, storefront_order_lines AS line, source
      WHERE line.order_id = source.id`;
    const first = shopAccountOrderPageSchema.parse(
      (await post(1045, '/account/orders', { session })).json(),
    );
    expect(first.items).toHaveLength(20);
    expect(first.items[0]?.orderNo).toBe(order.orderNo);
    const second = shopAccountOrderPageSchema.parse(
      (await post(1045, '/account/orders', { session, cursor: first.nextCursor })).json(),
    );
    expect(second.items.map((row) => row.orderNo)).toEqual(['W-900020']);
    expect(second.nextCursor).toBeNull();
  });
});

describe('the details', () => {
  const address = {
    name: 'Farhana Rahman',
    phone: '01812345678',
    address: 'House 7, Road 2, Dhanmondi, Dhaka',
    zoneId: 'inside_dhaka',
  };

  it('keeps the name, the phone and the moment of the consent', async () => {
    const { session } = await signIn(1050, 'details@example.com');
    const save = (body: object) => post(1050, '/account/update', { session, ...body });
    const ticked = await save({ name: 'Farhana', phone: '01812345678', marketing: true });
    expect(shopAccountSchema.parse(ticked.json())).toMatchObject({
      name: 'Farhana',
      phone: '01812345678',
      marketing: true,
    });
    const consent = async () =>
      (
        await sql`
          SELECT marketing_consent_at AS at FROM storefront_shoppers
          WHERE email = 'details@example.com'`
      )[0]?.at as unknown;
    const first = await consent();
    await save({ name: 'Farhana R', phone: '', marketing: true });
    // Saving again is not a second "yes"
    expect(await consent()).toEqual(first);
    const off = await save({ name: '', phone: '', marketing: false });
    expect(shopAccountSchema.parse(off.json())).toMatchObject({
      name: null,
      phone: null,
      marketing: false,
    });
    expect(await consent()).toBeNull();
  });

  it('keeps five addresses, always with one default', async () => {
    const { session } = await signIn(1051, 'addresses@example.com');
    const save = async (body: object) => {
      const res = await post(1051, '/account/addresses/save', { session, ...address, ...body });
      expect(res.statusCode, res.body).toBe(200);
      return shopAccountSchema.parse(res.json()).addresses;
    };
    // The first is the default without a tick
    let saved = await save({ isDefault: false });
    expect(saved.map((item) => item.isDefault)).toEqual([true]);
    const first = saved[0]?.id ?? '';
    saved = await save({ name: 'Office', isDefault: true });
    expect(saved.map((item) => [item.name, item.isDefault])).toEqual([
      ['Office', true],
      ['Farhana Rahman', false],
    ]);
    const office = saved[0]?.id ?? '';
    // Saving the default without its tick leaves it the default: there must be one
    saved = await save({ id: office, name: 'Office 2', isDefault: false });
    expect(saved[0]).toMatchObject({ id: office, name: 'Office 2', isDefault: true });
    while (saved.length < SHOP_ACCOUNT_ADDRESSES_MAX) saved = await save({ isDefault: false });
    const full = await post(1051, '/account/addresses/save', {
      session,
      ...address,
      isDefault: false,
    });
    expect(full.statusCode).toBe(422);
    expect(problemOf(full).code).toBe('shop_account_addresses_full');
    // A change is not a sixth
    await save({ id: first, isDefault: false });
    const gone = await post(1051, '/account/addresses/delete', { session, id: office });
    const left = shopAccountSchema.parse(gone.json()).addresses;
    expect(left).toHaveLength(SHOP_ACCOUNT_ADDRESSES_MAX - 1);
    expect(left.filter((item) => item.isDefault)).toHaveLength(1);
  });

  it("refuses a zone the shop has not, and another shopper's address", async () => {
    const mine = await signIn(1052, 'mine@example.com');
    const theirs = await signIn(1053, 'theirs@example.com');
    const zone = await post(1052, '/account/addresses/save', {
      session: mine.session,
      ...address,
      zoneId: 'the-moon',
      isDefault: true,
    });
    expect(problemOf(zone).code).toBe('shop_zone_unknown');
    const res = await post(1052, '/account/addresses/save', {
      session: mine.session,
      ...address,
      isDefault: true,
    });
    const id = shopAccountSchema.parse(res.json()).addresses[0]?.id;
    const change = await post(1053, '/account/addresses/save', {
      session: theirs.session,
      ...address,
      id,
      isDefault: true,
    });
    expect(change.statusCode).toBe(404);
    await post(1053, '/account/addresses/delete', { session: theirs.session, id });
    expect((await view(1052, mine.session)).addresses).toHaveLength(1);
  });

  it("keeps the saved items, and only this shop's listings", async () => {
    const { session } = await signIn(1054, 'saved@example.com');
    const second = await addShopProduct(app, sql, owner, shop, {
      name: 'Aloe Gel',
      slug: 'aloe-gel',
      price: '120',
      stock: 5,
    });
    const change = async (body: object) => {
      const res = await post(1054, '/account/saved', { session, ...body });
      expect(res.statusCode, res.body).toBe(200);
      return shopAccountSavedSchema.parse(res.json()).ids;
    };
    expect(await change({ add: [second.listingId, shop.listingId, MISSING, 'not-an-id'] })).toEqual(
      [second.listingId, shop.listingId],
    );
    // Saved twice is saved once; an empty change only reads
    await change({ add: [shop.listingId] });
    expect(await change({})).toHaveLength(2);
    expect(await change({ remove: [second.listingId] })).toEqual([shop.listingId]);
  });
});

describe('deleting the account', () => {
  it('takes the person away and leaves the order for the books', async () => {
    const email = 'delete@example.com';
    const order = await place(1060, phoneOf(1060));
    const { session } = await signIn(1060, email, [order]);
    await post(1060, '/account/saved', { session, add: [shop.listingId] });
    const [before] = await sql<{ id: string; version: number }[]>`
      SELECT id, version FROM storefront_orders
      WHERE tenant_id = ${shop.tenantId} AND order_no = ${order.orderNo}`;
    expect((await post(1060, '/account/delete', { session })).statusCode).toBe(204);

    expect((await post(1060, '/account/view', { session })).statusCode).toBe(404);
    const [people] = await sql`
      SELECT count(*)::int AS n FROM storefront_shoppers WHERE email = ${email}`;
    expect(people?.n).toBe(0);
    const [orphans] = await sql`
      SELECT (SELECT count(*) FROM storefront_shopper_sessions s
                WHERE NOT EXISTS (SELECT 1 FROM storefront_shoppers p WHERE p.id = s.shopper_id))::int
           + (SELECT count(*) FROM storefront_shopper_addresses a
                WHERE NOT EXISTS (SELECT 1 FROM storefront_shoppers p WHERE p.id = a.shopper_id))::int
           AS n`;
    expect(orphans?.n).toBe(0);
    const [after] = await sql`
      SELECT id, version, shopper_id, tenant_id FROM storefront_orders
      WHERE tenant_id = ${shop.tenantId} AND order_no = ${order.orderNo}`;
    // To the ERP nothing changed: the same version, so an open order page still saves
    expect(after).toMatchObject({ id: before?.id, version: before?.version, shopper_id: null });
    // And the browser that placed it still opens it
    const find = await post(1060, '/orders/find', { orderNo: order.orderNo, token: order.token });
    expect(find.statusCode).toBe(200);
  });
});
