import type { INestApplicationContext } from '@nestjs/common';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import {
  problemSchema,
  publicOrderPlacedSchema,
  salesOrderSchema,
  type ShopCodCheck,
  shopOrderSchema,
  shopTrackingSchema,
  type StorefrontOrder,
  storefrontOrderPageSchema,
  storefrontOrderSchema,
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
  startMail,
  startPostgres,
  startRedis,
  type TestMail,
  type TestPostgres,
  type TestRedis,
} from '../../testing/containers.js';
import { bearer, type SignedIn, signUp } from '../../testing/http.js';
import {
  clientAddress,
  type OrderShop,
  orderRequest,
  orderShop,
  phoneOf,
  shopHeaders,
  shopPost,
  smsAddress,
  trackingTokenFor,
} from '../../testing/shop-orders.js';

// Step 34a: a Cash on Delivery order with no phone code. In "call" the order is confirmed at once
// but waits for a member's call: no customer, no sales order, no packing and no SMS until
// "Confirmed by phone". In "none" it goes straight to work. The SMS code's own path is
// shop-orders.int.spec.ts; the same checks on "Pay on delivery instead" are in
// shop-payments.int.spec.ts. Every test has its own phones and shopper addresses, as there.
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

const refusalSchema = problemSchema.pick({ code: true, fieldErrors: true });

function send(method: 'GET' | 'POST', url: string, payload?: object) {
  return app.inject({
    method,
    url,
    headers: bearer(owner.accessToken),
    ...(payload === undefined ? {} : { payload }),
  });
}

async function getOrder(id: string): Promise<StorefrontOrder> {
  const res = await send('GET', `/storefront/orders/${id}`);
  expect(res.statusCode, res.body).toBe(200);
  return storefrontOrderSchema.parse(res.json());
}

async function refused(id: string, step: string, body: object): Promise<string> {
  const res = await send('POST', `/storefront/orders/${id}/${step}`, body);
  expect(res.statusCode, `${step}: ${res.body}`).toBe(409);
  return refusalSchema.parse(res.json()).code;
}

async function called(order: StorefrontOrder): Promise<StorefrontOrder> {
  const res = await send('POST', `/storefront/orders/${order.id}/called`, {
    version: order.version,
  });
  expect(res.statusCode, res.body).toBe(200);
  return storefrontOrderSchema.parse(res.json());
}

// The shop's check, set straight in the table: the settings page's own rules are in
// storefront-admin.int.spec.ts
async function setCheck(check: ShopCodCheck): Promise<void> {
  await sql`UPDATE storefront_settings SET cod_check = ${check} WHERE tenant_id = ${shop.tenantId}`;
}

interface Placed {
  id: string;
  token: string;
  orderNo: string;
  phone: string;
}

// Shopper n's order, which must be confirmed at once with this check
async function placed(n: number, check: ShopCodCheck, phone = phoneOf(n)): Promise<Placed> {
  const res = await shopPost(app, '/orders', shopHeaders(shop.host, clientAddress(n)), {
    ...orderRequest(shop.listingId, 2, phone, TWO),
  });
  expect(res.statusCode, res.body).toBe(201);
  const { answer, token } = publicOrderPlacedSchema.parse(res.json());
  if (answer.next !== 'confirmed') throw new Error(`the order answered ${answer.next}`);
  expect(answer).toMatchObject({ phone, codCheck: check });
  const [row] = z.array(z.object({ id: z.uuid() })).parse(
    await sql`
        SELECT id::text FROM storefront_orders
        WHERE tenant_id = ${shop.tenantId} AND order_no = ${answer.orderNo}`,
  );
  return { id: row?.id ?? '', token, orderNo: answer.orderNo, phone };
}

const mailboxSchema = z.object({
  messages: z.array(z.object({ To: z.array(z.object({ Address: z.string() })) })),
});

async function smsCount(phone: string): Promise<number> {
  const res = await fetch(`${mail.apiUrl}/api/v1/messages?limit=1000`);
  const { messages } = mailboxSchema.parse(await res.json());
  return messages.filter((message) => message.To.some((to) => to.Address === smsAddress(phone)))
    .length;
}

// How many times the bell rang for this order's confirm: the worker's handler has run once it did
async function bellFor(id: string): Promise<void> {
  await eventually(async () => {
    const [bells] = await sql`
      SELECT count(*)::int AS n FROM notifications
      WHERE tenant_id = ${shop.tenantId} AND type = 'storefront.order_confirmed'
        AND params->>'id' = ${id}`;
    expect(bells?.n).toBe(1);
  });
}

async function orderPage(order: Placed, n: number) {
  const res = await shopPost(app, '/orders/find', shopHeaders(shop.host, clientAddress(n)), {
    orderNo: order.orderNo,
    token: order.token,
  });
  expect(res.statusCode, res.body).toBe(200);
  return shopOrderSchema.parse(res.json());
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
  shop = await orderShop(app, sql, owner, { slug: 'nirvor', name: 'Nirvor', stock: 200 });
}, 240_000);

afterAll(async () => {
  await worker.close();
  await app.close();
  await sql.end();
  await Promise.all([pg.container.stop(), redis.container.stop(), mail.container.stop()]);
});

describe('a shop whose staff call the shopper', () => {
  it('confirms the order at once, holds its stock, and makes nothing before the call', async () => {
    await setCheck('call');
    const order = await placed(900, 'call');
    expect(order.orderNo).toMatch(/^W-\d{6}$/);
    // The bell rings for it, so the handler has run: and made no customer and no sales order
    await bellFor(order.id);
    const erp = await getOrder(order.id);
    expect(erp).toMatchObject({
      status: 'confirmed',
      codCheck: 'call',
      waitsForCall: true,
      calledAt: null,
      calledBy: null,
      salesOrder: null,
      customer: null,
      documentError: null,
      needsAttention: false,
      phoneHistory: { open: 0, delivered: 0, cancelled: 0, returned: 0 },
    });
    const holds = z
      .array(z.object({ quantity: z.string(), expires_at: z.date().nullable() }))
      .parse(
        await sql`
          SELECT quantity::text, expires_at FROM storefront_stock_holds
          WHERE order_id = ${order.id}`,
      );
    // Held for as long as the order is open: the sweep's hour is for an order with no answer
    expect(holds).toEqual([{ quantity: '2.0000', expires_at: null }]);
    const [secrets] = await sql`
      SELECT code_hash, code_sends FROM storefront_orders WHERE id = ${order.id}`;
    expect(secrets).toEqual({ code_hash: null, code_sends: null });
    // Nobody agreed to anything yet, and the phone may not be the shopper's: no SMS
    expect(await smsCount(order.phone)).toBe(0);
    // The list marks it too
    const page = storefrontOrderPageSchema.parse(
      (await send('GET', `/storefront/orders?view=confirmed&search=${order.orderNo}`)).json(),
    );
    expect(page.items.map((item) => [item.id, item.waitsForCall])).toEqual([[order.id, true]]);
  });

  it('refuses the sales order and the packing before the call, and shows the shopper that it waits', async () => {
    const order = await placed(901, 'call');
    const { version } = await getOrder(order.id);
    expect(await refused(order.id, 'sales-order', { version })).toBe('storefront_order_call_first');
    const lines = [{ position: 1, picks: [{ batchId: '', quantity: '2', serialNumbers: [] }] }];
    expect(await refused(order.id, 'pack', { version, lines })).toBe('storefront_order_call_first');
    const plan = await send('GET', `/storefront/orders/${order.id}/pack-plan`);
    expect(plan.statusCode, plan.body).toBe(409);
    expect(refusalSchema.parse(plan.json()).code).toBe('storefront_order_call_first');
    // A refused try keeps no error on the order: nothing is wrong with it
    expect(await getOrder(order.id)).toMatchObject({ documentError: null, version });

    const view = await orderPage(order, 901);
    expect(view).toMatchObject({ status: 'pending', waitsForCall: true });
    expect(view.history.map((step) => step.status)).toEqual(['pending']);
  });

  it('goes on once a member confirmed it by phone: the sales order, the SMS, the audit row', async () => {
    const order = await placed(902, 'call');
    const before = await getOrder(order.id);
    const after = await called(before);
    expect(after).toMatchObject({
      status: 'confirmed',
      waitsForCall: false,
      calledBy: 'Nusrat Jahan',
      documentError: null,
    });
    expect(after.calledAt).not.toBeNull();
    const so = salesOrderSchema.parse(
      (await send('GET', `/sales-orders/${after.salesOrder?.id ?? ''}`)).json(),
    );
    expect(so).toMatchObject({ status: 'confirmed', customerReference: order.orderNo });

    // The SMS's link opens the order: its token took the place of the one nobody was sent
    const trackingToken = await trackingTokenFor(mail.apiUrl, order.phone);
    const headers = shopHeaders(shop.host, clientAddress(902));
    const tracked = await shopPost(app, '/tracking', headers, { token: trackingToken });
    expect(tracked.statusCode, tracked.body).toBe(200);
    const view = shopTrackingSchema.parse(tracked.json());
    expect(view).toMatchObject({ status: 'confirmed', waitsForCall: false });
    // Confirmed at the call, not when it was placed
    expect(view.history.at(-1)).toEqual({ status: 'confirmed', at: after.calledAt });
    expect(await smsCount(order.phone)).toBe(1);

    const audit = z
      .array(z.object({ action: z.string() }))
      .parse(
        await sql`
          SELECT action FROM audit_logs
          WHERE tenant_id = ${shop.tenantId} AND entity_id = ${order.id} ORDER BY created_at, id`,
      )
      .map((row) => row.action);
    expect(audit).toContain('storefront_order.called');
    expect(audit).toContain('storefront_order.sales_order_made');

    // A page that is not the newest, then a second press: no second SMS, no second sales order
    expect(await refused(order.id, 'called', { version: before.version })).toBe('version_conflict');
    expect(await refused(order.id, 'called', { version: after.version })).toBe(
      'storefront_order_step_invalid',
    );
    expect(await smsCount(order.phone)).toBe(1);
    // And it can be packed now
    const plan = await send('GET', `/storefront/orders/${order.id}/pack-plan`);
    expect(plan.statusCode, plan.body).toBe(200);
  });

  it('keeps the call when the sales order is refused, with the reason on the order', async () => {
    const order = await placed(903, 'call');
    // The worker's job must be done first: run after the call, it would raise the version too
    await bellFor(order.id);
    await sql`UPDATE tax_rates SET is_default = false WHERE tenant_id = ${shop.tenantId}`;
    let after: StorefrontOrder;
    try {
      after = await called(await getOrder(order.id));
    } finally {
      await sql`
        UPDATE tax_rates SET is_default = true
        WHERE tenant_id = ${shop.tenantId} AND name = 'VAT 15%'`;
    }
    expect(after).toMatchObject({
      waitsForCall: false,
      salesOrder: null,
      documentError: 'tax_rate_invalid',
      needsAttention: true,
    });
    const made = await send('POST', `/storefront/orders/${order.id}/sales-order`, {
      version: after.version,
    });
    expect(made.statusCode, made.body).toBe(200);
    expect(storefrontOrderSchema.parse(made.json()).salesOrder).not.toBeNull();
  });

  it('cancels a fake one before the call, and frees its stock', async () => {
    const order = await placed(904, 'call');
    const { version } = await getOrder(order.id);
    const res = await send('POST', `/storefront/orders/${order.id}/cancel`, {
      version,
      reason: 'Nobody answers',
    });
    expect(res.statusCode, res.body).toBe(200);
    expect(storefrontOrderSchema.parse(res.json())).toMatchObject({
      status: 'cancelled',
      waitsForCall: false,
      calledAt: null,
      salesOrder: null,
    });
    expect(
      await sql`SELECT 1 FROM storefront_stock_holds WHERE order_id = ${order.id}`,
    ).toHaveLength(0);
    // The shopper never saw it confirmed
    const view = await orderPage(order, 904);
    expect(view.history.map((step) => step.status)).toEqual(['pending', 'cancelled']);
  });

  it('counts what became of the same phone’s other orders', async () => {
    const phone = phoneOf(905);
    const first = await placed(905, 'call', phone);
    const { version } = await getOrder(first.id);
    const cancelled = await send('POST', `/storefront/orders/${first.id}/cancel`, {
      version,
      reason: '',
    });
    expect(cancelled.statusCode, cancelled.body).toBe(200);
    const second = await placed(906, 'call', phone);
    const third = await placed(907, 'call', phone);
    expect((await getOrder(third.id)).phoneHistory).toEqual({
      open: 1,
      delivered: 0,
      cancelled: 1,
      returned: 0,
    });
    expect((await getOrder(second.id)).phoneHistory).toMatchObject({ open: 1, cancelled: 1 });
  });

  it('keeps the check an order was placed with when the shop changes its setting', async () => {
    const order = await placed(908, 'call');
    await setCheck('none');
    try {
      expect(await getOrder(order.id)).toMatchObject({ codCheck: 'call', waitsForCall: true });
    } finally {
      await setCheck('call');
    }
  });

  it('is refused by the database too: no sales order, no error and no packing before the call', async () => {
    const order = await placed(909, 'call');
    for (const change of [
      sql`UPDATE storefront_orders SET document_error = 'tax_rate_invalid' WHERE id = ${order.id}`,
      sql`UPDATE storefront_orders SET status = 'packed', packed_at = now() WHERE id = ${order.id}`,
    ]) {
      await expect(change).rejects.toMatchObject({
        code: '23514',
        constraint_name: 'storefront_orders_call_first_check',
      });
    }
  });
});

describe('a shop that checks nothing', () => {
  it('confirms the order, sends its link and makes its sales order, like a typed code', async () => {
    await setCheck('none');
    const order = await placed(920, 'none');
    const erp = await eventually(async () => {
      const found = await getOrder(order.id);
      expect(found.salesOrder).not.toBeNull();
      return found;
    });
    expect(erp).toMatchObject({ codCheck: 'none', waitsForCall: false, calledAt: null });
    await trackingTokenFor(mail.apiUrl, order.phone);
    expect(await smsCount(order.phone)).toBe(1);
    const view = await orderPage(order, 920);
    expect(view).toMatchObject({ status: 'confirmed', waitsForCall: false });
    // There is no call to write down
    expect(await refused(order.id, 'called', { version: erp.version })).toBe(
      'storefront_order_step_invalid',
    );
  });
});
