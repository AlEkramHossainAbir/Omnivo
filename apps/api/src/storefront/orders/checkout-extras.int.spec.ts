import type { INestApplicationContext } from '@nestjs/common';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import {
  accountListSchema,
  accountSchema,
  atHourIn,
  DEFAULT_SETTINGS,
  fakeValId,
  problemSchema,
  publicOrderPlacedSchema,
  type ShopDesignId,
  type ShopOrderRequestInput,
  shiftIsoDate,
  shopCheckoutSettingsSchema,
  shopListingLookupSchema,
  shopOrderSchema,
  shopPaymentRetrySchema,
  shopTrackingSchema,
  type StorefrontSettings,
  type StorefrontSettingsFormValues,
  storefrontOrderSchema,
  storefrontSetupSchema,
  todayIn,
} from '@omnivo/contracts';
import postgres from 'postgres';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { z } from 'zod';

import type { Config } from '../../config.js';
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
  addShopProduct,
  clientAddress,
  codeFor,
  deliveryServiceUpdate,
  type OrderShop,
  orderRequest,
  orderShop,
  phoneOf,
  shopHeaders,
  shopPost,
  trackingTokenFor,
} from '../../testing/shop-orders.js';
import { addListing, createProduct } from '../../testing/storefront.js';

// Step 29d.4: the checkout's extras against the real stack: the settings form that saves them, the
// checkout's answer that offers them, placing an order with a payment button and a delivery slot
// (refused, copied, counted against the slot's capacity), and the saved items page's lookup. The
// extras work only for a design that has their feature (decision E2), so most tests switch the
// shop to Bento first, and one shows that Classic ignores everything that is saved. Every order
// has its own phone and shopper address: the limits count them across the file.
let pg: TestPostgres;
let redis: TestRedis;
let mail: TestMail;
let config: Config;
let app: NestFastifyApplication;
// The workspace's setup, the phone codes and the confirm SMS are the worker's jobs
let worker: INestApplicationContext;
let sql: postgres.Sql;
let owner: SignedIn;
let shop: OrderShop;
// The launch's zone gets an id of the form's shape at the first save (deliveryServiceUpdate says
// why); a slot can name only such an id
let zoneId = '';
// The shop's day and tomorrow, in the workspace's time zone (Asia/Dhaka, the default). Tomorrow's
// 10 am is always still open, whatever time the test runs, so the tests that need an open slot
// use tomorrow's; yesterday's is always closed
const timeZone = DEFAULT_SETTINGS.timezone;
let tomorrow = '';
let yesterday = '';

const refusalSchema = problemSchema.pick({ code: true, fieldErrors: true });

function send(method: 'GET' | 'POST' | 'PUT', url: string, payload?: object) {
  return app.inject({
    method,
    url,
    headers: bearer(owner.accessToken),
    ...(payload === undefined ? {} : { payload }),
  });
}

async function refused(res: Promise<{ statusCode: number; body: string }>, status: number) {
  const answer = await res;
  expect(answer.statusCode, answer.body).toBe(status);
  return refusalSchema.parse(JSON.parse(answer.body));
}

async function settings(): Promise<StorefrontSettings> {
  const setup = storefrontSetupSchema.parse((await send('GET', '/storefront/settings')).json());
  if (setup.shop === null) throw new Error('the shop is not set up');
  return setup.shop;
}

// The Shop settings form as the page sends it, with these fields changed. Without `extra` it is a
// form that never showed 29d's editors (a Classic shop's, or a tab opened before 29d)
async function saveSettings(
  extra: Partial<StorefrontSettingsFormValues> = {},
): Promise<{ statusCode: number; body: string }> {
  const shop = await settings();
  return send('PUT', '/storefront/settings', {
    ...deliveryServiceUpdate(shop, shop.deliveryVariantId ?? ''),
    ...extra,
  });
}

// Read and sent again until it goes through: the worker writes the row too (the first order with
// a delivery charge names its service, 27b), and a save in between is a version_conflict, as it
// would be for a person with the page open
async function saved(extra: Partial<StorefrontSettingsFormValues> = {}) {
  await eventually(async () => {
    const res = await saveSettings(extra);
    expect(res.statusCode, res.body).toBe(200);
  });
  return settings();
}

// No route chooses a design before step 29e, so the test writes the column, as 29e's Design card
// will. The API reads it on every request (no cache in between)
async function useDesign(design: ShopDesignId): Promise<void> {
  await sql`UPDATE storefront_settings SET design = ${design} WHERE tenant_id = ${shop.tenantId}`;
}

// One slot as the editor sends it: a new one (id null) for the shop's zone, closing 2 hours
// before it starts, with no limit unless one is given
function slotInput(from: string, to: string, extra: { id?: string; capacity?: number } = {}) {
  return {
    id: extra.id ?? null,
    from,
    to,
    zoneIds: [zoneId],
    cutoffMinutes: 120,
    capacity: extra.capacity ?? null,
  };
}

async function checkout() {
  const res = await app.inject({
    method: 'GET',
    url: '/public/v1/checkout-settings',
    headers: { 'x-shop-host': shop.host },
  });
  expect(res.statusCode, res.body).toBe(200);
  return shopCheckoutSettingsSchema.parse(res.json());
}

// The saved slot with these hours: its id is the API's
async function slotId(from: string): Promise<string> {
  const found = (await settings()).deliverySlots.find((slot) => slot.from === from);
  if (found === undefined) throw new Error(`no slot from ${from}`);
  return found.id;
}

// Two face washes (৳229 each) and the ৳80 delivery charge, by shopper n
function order(n: number, extra: Partial<ShopOrderRequestInput> = {}): ShopOrderRequestInput {
  return { ...orderRequest(shop.listingId, 2, phoneOf(n), '538'), zoneId, ...extra };
}

function place(n: number, request: ShopOrderRequestInput) {
  return shopPost(app, '/orders', shopHeaders(shop.host, clientAddress(n)), request);
}

async function placed(n: number, request: ShopOrderRequestInput) {
  const res = await place(n, request);
  expect(res.statusCode, res.body).toBe(201);
  return publicOrderPlacedSchema.parse(res.json());
}

// A Cash on Delivery order placed and confirmed with its phone code: its number and token
async function confirmed(n: number, request: ShopOrderRequestInput) {
  const { token } = await placed(n, request);
  const { code } = await codeFor(mail.apiUrl, phoneOf(n));
  const res = await shopPost(app, '/orders/verify', shopHeaders(shop.host, clientAddress(n)), {
    token,
    code,
  });
  expect(res.statusCode, res.body).toBe(200);
  const { orderNo } = z.object({ orderNo: z.string() }).parse(res.json());
  return { token, orderNo };
}

// The payment page's address as a URL: the fake gateway's page carries the try and the channel
function pageOf(paymentUrl: string | null): URL {
  if (paymentUrl === null) throw new Error('no payment page');
  return new URL(paymentUrl);
}

const orderRowSchema = z.object({
  id: z.string(),
  slot_date: z.string().nullable(),
  slot_from: z.string().nullable(),
  slot_to: z.string().nullable(),
  closes_at: z.date().nullable(),
});

async function orderRowOf(phone: string) {
  const [row, ...more] = z.array(orderRowSchema).parse(
    await sql`
      SELECT id::text, delivery_slot_date::text AS slot_date, delivery_slot_from AS slot_from,
             delivery_slot_to AS slot_to, delivery_slot_closes_at AS closes_at
      FROM storefront_orders WHERE tenant_id = ${shop.tenantId} AND phone = ${phone}`,
  );
  if (row === undefined || more.length > 0) throw new Error(`not one order from ${phone}`);
  return row;
}

async function erpOrder(phone: string) {
  const { id } = await orderRowOf(phone);
  const res = await send('GET', `/storefront/orders/${id}`);
  expect(res.statusCode, res.body).toBe(200);
  return storefrontOrderSchema.parse(res.json());
}

// An order's tries, oldest first, from the table: the Shop orders page lists an online order only
// once it is paid, so these unpaid ones are not there yet
async function triesOf(phone: string) {
  return z.array(z.object({ status: z.string(), channel: z.string().nullable() })).parse(
    await sql`
      SELECT p.status, p.channel FROM storefront_payments p
      JOIN storefront_orders o ON o.tenant_id = p.tenant_id AND o.id = p.order_id
      WHERE o.tenant_id = ${shop.tenantId} AND o.phone = ${phone}
      ORDER BY p.try_no`,
  );
}

beforeAll(async () => {
  [pg, redis, mail] = await Promise.all([startPostgres(), startRedis(), startMail()]);
  config = testConfig({ databaseUrl: pg.appUrl, redisUrl: redis.url });
  app = await createTestApp(config);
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
    companyName: 'Sunan Mart',
    workspaceSlug: 'sunan',
    fullName: 'Farhana Rahman',
    email: 'farhana@sunanmart.com',
    password: 'Sunan-mart-2026',
  });
  shop = await orderShop(app, sql, owner, { slug: 'sunan', name: 'Sunan Mart', stock: 500 });

  // Pay online needs a saved gateway (27d): Cash in hand for the money, an expense account of the
  // test's own for the fee
  const chart = accountListSchema.parse((await send('GET', '/accounts')).json()).items;
  const cash = chart.find((account) => account.code === '1110');
  const expenses = chart.find(
    (account) => account.type === 'expense' && account.isGroup && account.parentId !== null,
  );
  if (cash === undefined || expenses === undefined) throw new Error('no 1110 or no group');
  const fee = await send('POST', '/accounts', {
    parentId: expenses.id,
    code: '5999',
    name: 'Online payment charges',
    isGroup: false,
    holdsMoney: false,
    description: '',
  });
  expect(fee.statusCode, fee.body).toBe(201);
  const gateway = await send('POST', '/storefront/payment-gateway', {
    storeId: 'sunan67412bc',
    password: 'Sunan-store-2026',
    mode: 'sandbox',
    moneyAccountId: cash.id,
    feeAccountId: accountSchema.parse(fee.json()).id,
  });
  expect(gateway.statusCode, gateway.body).toBe(201);
  const first = await saved({ paymentMethods: ['cod', 'online'] });
  zoneId = first.deliveryZones[0]?.id ?? '';

  const today = todayIn(timeZone, new Date());
  tomorrow = shiftIsoDate(today, 1);
  yesterday = shiftIsoDate(today, -1);
}, 240_000);

afterAll(async () => {
  await worker.close();
  await app.close();
  await sql.end();
  await Promise.all([pg.container.stop(), redis.container.stop(), mail.container.stop()]);
});

// Every test starts from Bento with nothing saved, and sets up only what it needs
beforeEach(async () => {
  await useDesign('bento');
  await saved({ onlineChannels: [], deliverySlots: [], slotDays: 2, secondLanguageOn: false });
});

describe('the settings form', () => {
  it('names new slots, keeps them by start time, and keeps every extra a form leaves out', async () => {
    const form = await saved({
      onlineChannels: ['card', 'bkash'],
      // The evening slot first, as a person may add them
      deliverySlots: [slotInput('18:00', '20:00'), slotInput('10:00', '12:00', { capacity: 40 })],
      slotDays: 3,
      secondLanguageOn: true,
    });
    // In SHOP_ONLINE_CHANNELS' order, whatever order they were ticked in
    expect(form.onlineChannels).toEqual(['bkash', 'card']);
    expect(form.deliverySlots.map((slot) => [slot.from, slot.capacity])).toEqual([
      ['10:00', 40],
      ['18:00', null],
    ]);
    for (const slot of form.deliverySlots) expect(slot.id).toMatch(/^slot-[0-9a-f]{8}$/);
    expect(form.slotDays).toBe(3);
    expect(form.secondLanguageOn).toBe(true);

    // A form without 29d's editors changes none of them
    const kept = await saved();
    expect(kept.onlineChannels).toEqual(form.onlineChannels);
    expect(kept.deliverySlots).toEqual(form.deliverySlots);
    expect(kept.slotDays).toBe(3);
    expect(kept.secondLanguageOn).toBe(true);

    // A slot whose hours change stays the same slot (an order checks its slot by id)
    const morning = await slotId('10:00');
    const moved = await saved({
      deliverySlots: [slotInput('09:00', '11:00', { id: morning }), slotInput('18:00', '20:00')],
    });
    expect(moved.deliverySlots.find((slot) => slot.from === '09:00')?.id).toBe(morning);

    // The audit row names the slots by their hours, never only by an id
    const [audit] = z.array(z.object({ text: z.string() })).parse(
      await sql`
        SELECT payload::text AS text FROM audit_logs
        WHERE tenant_id = ${shop.tenantId} AND entity_type = 'storefront'
        ORDER BY created_at DESC, id DESC LIMIT 1`,
    );
    expect(audit?.text).toContain('09:00–11:00');
  });

  it('refuses a slot that ends before it starts, and one naming a zone that is not saved', async () => {
    expect(
      await refused(saveSettings({ deliverySlots: [slotInput('12:00', '10:00')] }), 400),
    ).toMatchObject({ fieldErrors: { 'deliverySlots.0.to': ['storefront_slot_times'] } });
    expect(
      await refused(
        saveSettings({
          deliverySlots: [{ ...slotInput('10:00', '12:00'), zoneIds: ['zone-gone'] }],
        }),
        422,
      ),
    ).toEqual({
      code: 'storefront_slot_zone_unknown',
      fieldErrors: { 'deliverySlots.0.zoneIds': ['storefront_slot_zone_unknown'] },
    });
    expect((await settings()).deliverySlots).toEqual([]);
  });

  it('a zone deleted by a form without slots leaves every slot, and a slot left with none goes', async () => {
    const before = await settings();
    const withTwo = await saved({
      deliveryZones: [...before.deliveryZones, { id: null, name: 'Outside Dhaka', charge: '120' }],
    });
    const outside = withTwo.deliveryZones.find((zone) => zone.name === 'Outside Dhaka')?.id ?? '';
    await saved({
      deliverySlots: [
        { ...slotInput('10:00', '12:00'), zoneIds: [zoneId, outside] },
        { ...slotInput('14:00', '16:00'), zoneIds: [outside] },
      ],
    });

    // The form of a Classic shop's staff: no slots in it, and Outside Dhaka deleted
    const after = await saved({ deliveryZones: before.deliveryZones });
    expect(after.deliverySlots.map((slot) => [slot.from, slot.zoneIds])).toEqual([
      ['10:00', [zoneId]],
    ]);
  });
});

describe("the checkout's answer", () => {
  it('Classic gets no buttons and no slots, although they are saved', async () => {
    await saved({ onlineChannels: ['bkash'], deliverySlots: [slotInput('10:00', '12:00')] });
    await useDesign('classic');
    const answer = await checkout();
    expect(answer.paymentMethods).toEqual(['cod', 'online']);
    expect(answer.onlineChannels).toEqual([]);
    expect(answer.slots).toEqual([]);
  });

  it("Bento gets the buttons and each open slot by the shop's day", async () => {
    await saved({
      onlineChannels: ['nagad', 'bkash'],
      deliverySlots: [slotInput('10:00', '12:00')],
      slotDays: 2,
    });
    const answer = await checkout();
    expect(answer.onlineChannels).toEqual(['bkash', 'nagad']);
    // Today's 10 am may have closed already (it depends on when the test runs); tomorrow's is open
    expect(answer.slots.filter((slot) => slot.dayOffset === 1)).toEqual([
      {
        date: tomorrow,
        dayOffset: 1,
        slotId: await slotId('10:00'),
        from: '10:00',
        to: '12:00',
        zoneIds: [zoneId],
        full: false,
      },
    ]);
    // Never more days than slotDays
    expect(answer.slots.every((slot) => slot.dayOffset <= 1)).toBe(true);
  });

  it('no buttons while Pay online is not offered', async () => {
    await saved({ onlineChannels: ['bkash'], paymentMethods: ['cod'] });
    expect((await checkout()).onlineChannels).toEqual([]);
    await saved({ paymentMethods: ['cod', 'online'] });
    expect((await checkout()).onlineChannels).toEqual(['bkash']);
  });
});

describe('placing an order with a payment button', () => {
  it('refuses a button with Cash on Delivery, and one the shop does not show', async () => {
    await saved({ onlineChannels: ['bkash'] });
    expect((await refused(place(1, order(1, { onlineChannel: 'bkash' })), 422)).code).toBe(
      'shop_payment_unavailable',
    );
    expect(
      (await refused(place(2, order(2, { paymentMethod: 'online', onlineChannel: 'nagad' })), 422))
        .code,
    ).toBe('shop_payment_unavailable');
  });

  it('a shop that shows no buttons lets a button go, and opens the one page', async () => {
    await saved({ onlineChannels: ['bkash'] });
    await useDesign('classic');
    const { answer } = await placed(
      3,
      order(3, { paymentMethod: 'online', onlineChannel: 'nagad' }),
    );
    if (answer.next !== 'pay') throw new Error(`the order answered ${answer.next}`);
    expect(pageOf(answer.paymentUrl).searchParams.has('channel')).toBe(false);
    expect(await triesOf(phoneOf(3))).toEqual([{ status: 'started', channel: null }]);
  });

  it('sends the button to the gateway, and a retry keeps it', async () => {
    await saved({ onlineChannels: ['bkash', 'nagad'] });
    const { answer, token } = await placed(
      4,
      order(4, { paymentMethod: 'online', onlineChannel: 'bkash' }),
    );
    if (answer.next !== 'pay') throw new Error(`the order answered ${answer.next}`);
    const page = pageOf(answer.paymentUrl);
    expect(page.searchParams.get('channel')).toBe('bkash');

    // The bank refuses it; "Try again" opens bKash again, not the page of every method
    const tranId = page.searchParams.get('tranId') ?? '';
    const headers = shopHeaders(shop.host, clientAddress(4));
    const failed = await shopPost(app, '/payments/settle', headers, {
      tranId,
      valId: fakeValId(tranId, { outcome: 'failed' }),
    });
    expect(failed.statusCode, failed.body).toBe(200);
    const retried = await shopPost(app, '/orders/payment/retry', headers, { token });
    expect(retried.statusCode, retried.body).toBe(200);
    const again = pageOf(shopPaymentRetrySchema.parse(retried.json()).paymentUrl);
    expect(again.searchParams.get('channel')).toBe('bkash');
    expect(again.searchParams.get('tranId')).not.toBe(tranId);

    expect(await triesOf(phoneOf(4))).toEqual([
      { status: 'failed', channel: 'bkash' },
      { status: 'started', channel: 'bkash' },
    ]);
  });
});

describe('placing an order with a delivery slot', () => {
  it('asks for a slot while the zone has one, and refuses one that is closed or gone', async () => {
    await saved({ deliverySlots: [slotInput('10:00', '12:00')] });
    const id = await slotId('10:00');
    expect((await refused(place(10, order(10)), 422)).code).toBe('shop_slot_required');
    expect(
      (await refused(place(11, order(11, { deliverySlot: { date: yesterday, slotId: id } })), 409))
        .code,
    ).toBe('shop_slot_closed');
    expect(
      (
        await refused(
          place(12, order(12, { deliverySlot: { date: tomorrow, slotId: 'slot-00000000' } })),
          409,
        )
      ).code,
    ).toBe('shop_slot_closed');
    // Past the last day the checkout offers
    expect(
      (
        await refused(
          place(13, order(13, { deliverySlot: { date: shiftIsoDate(tomorrow, 5), slotId: id } })),
          409,
        )
      ).code,
    ).toBe('shop_slot_closed');
  });

  it('Classic never asks for a slot, and lets one go', async () => {
    await saved({ deliverySlots: [slotInput('10:00', '12:00')] });
    const id = await slotId('10:00');
    await useDesign('classic');
    await placed(14, order(14));
    await placed(15, order(15, { deliverySlot: { date: tomorrow, slotId: id } }));
    expect((await orderRowOf(phoneOf(15))).slot_date).toBeNull();
  });

  it('copies the day and the hours, which a later change of the slot never moves', async () => {
    await saved({ deliverySlots: [slotInput('10:00', '12:00')] });
    const id = await slotId('10:00');
    const { token, orderNo } = await confirmed(
      16,
      order(16, { deliverySlot: { date: tomorrow, slotId: id } }),
    );

    const row = await orderRowOf(phoneOf(16));
    expect(row).toMatchObject({ slot_date: tomorrow, slot_from: '10:00', slot_to: '12:00' });
    // 10 am in Dhaka, less the slot's two hours
    expect(row.closes_at?.toISOString()).toBe(
      new Date(atHourIn(tomorrow, 10, timeZone).getTime() - 120 * 60_000).toISOString(),
    );

    // The same slot moved to the afternoon: the order keeps the morning it was promised
    await saved({ deliverySlots: [slotInput('14:00', '16:00', { id })] });
    const slot = { date: tomorrow, from: '10:00', to: '12:00' };
    const headers = shopHeaders(shop.host, clientAddress(16));
    const found = await shopPost(app, '/orders/find', headers, { token, orderNo });
    expect(found.statusCode, found.body).toBe(200);
    expect(shopOrderSchema.parse(found.json()).deliverySlot).toEqual(slot);
    const tracking = await shopPost(app, '/tracking', headers, {
      token: await trackingTokenFor(mail.apiUrl, phoneOf(16)),
    });
    expect(tracking.statusCode, tracking.body).toBe(200);
    expect(shopTrackingSchema.parse(tracking.json()).deliverySlot).toEqual(slot);
    expect((await erpOrder(phoneOf(16))).deliverySlot).toEqual({ ...slot, late: false });

    // Confirmed after the slot closed (an online payment that came late): it keeps its slot, and
    // the ERP says it is late (decision E6)
    await sql`
      UPDATE storefront_orders SET confirmed_at = delivery_slot_closes_at + interval '1 minute'
      WHERE tenant_id = ${shop.tenantId} AND phone = ${phoneOf(16)}`;
    expect((await erpOrder(phoneOf(16))).deliverySlot).toEqual({ ...slot, late: true });

    // The database keeps the slot even from the API's own role (storefront_orders_slot_kept)
    await expect(
      sql`UPDATE storefront_orders SET delivery_slot_from = '14:00', delivery_slot_to = '16:00'
          WHERE tenant_id = ${shop.tenantId} AND phone = ${phoneOf(16)}`,
    ).rejects.toThrow(/keeps its delivery slot/);
  });

  it('takes one order for the last place when two come at once, then says the slot is full', async () => {
    await saved({ deliverySlots: [slotInput('18:00', '20:00', { capacity: 1 })] });
    const id = await slotId('18:00');
    const deliverySlot = { date: tomorrow, slotId: id };
    // Two different products, so the orders share no variant's lock: only the slot's own lock
    // makes the second one wait and count the first. Same price, so the same total
    const soap = await addShopProduct(app, sql, owner, shop, {
      name: 'Neem Soap',
      slug: 'neem-soap',
      price: '229',
      stock: 100,
    });
    const answers = await Promise.all([
      place(20, order(20, { deliverySlot })),
      place(21, {
        ...order(21, { deliverySlot }),
        lines: [{ listingId: soap.listingId, quantity: 2 }],
      }),
    ]);
    expect(answers.map((res) => res.statusCode).sort()).toEqual([201, 409]);
    const lost = answers.find((res) => res.statusCode === 409);
    expect(refusalSchema.parse(lost?.json()).code).toBe('shop_slot_full');

    await eventually(async () => {
      const choice = (await checkout()).slots.find(
        (slot) => slot.date === tomorrow && slot.slotId === id,
      );
      expect(choice?.full).toBe(true);
    });
  });
});

describe('the saved items lookup', () => {
  it('answers the published listings in the order asked, and leaves out the rest', async () => {
    const tea = await addShopProduct(app, sql, owner, shop, {
      name: 'Tulsi Green Tea',
      slug: 'tulsi-green-tea',
      price: '180',
      stock: 0,
    });
    const draftProduct = await createProduct(app, owner, shop.unitId, 'Aloe Vera Gel', '320');
    const draft = await addListing(sql, shop.tenantId, {
      product: draftProduct,
      categoryId: shop.categoryId,
      slug: 'aloe-vera-gel',
      publishedDaysAgo: null,
    });

    const res = await app.inject({
      method: 'POST',
      url: '/public/v1/listings/lookup',
      headers: { 'x-shop-host': shop.host },
      payload: {
        // Newest saved first on the device; the face wash twice, a draft, an unknown id and an id
        // that is not a uuid
        ids: [
          tea.listingId,
          draft,
          shop.listingId,
          '00000000-0000-4000-8000-000000000000',
          'not-a-uuid',
          tea.listingId,
        ],
      },
    });
    expect(res.statusCode, res.body).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    const { items } = shopListingLookupSchema.parse(res.json());
    expect(items.map((item) => [item.slug, item.inStock])).toEqual([
      ['tulsi-green-tea', false],
      ['neem-face-wash', true],
    ]);
  });

  it('refuses an empty list and one longer than the device keeps', async () => {
    const lookup = (ids: string[]) =>
      app.inject({
        method: 'POST',
        url: '/public/v1/listings/lookup',
        headers: { 'x-shop-host': shop.host },
        payload: { ids },
      });
    expect((await lookup([])).statusCode).toBe(400);
    expect((await lookup(Array.from({ length: 51 }, () => shop.listingId))).statusCode).toBe(400);
    const noShop = await app.inject({
      method: 'POST',
      url: '/public/v1/listings/lookup',
      headers: { 'x-shop-host': 'nobody.localhost:4331' },
      payload: { ids: [shop.listingId] },
    });
    expect(noShop.statusCode).toBe(404);
  });
});
