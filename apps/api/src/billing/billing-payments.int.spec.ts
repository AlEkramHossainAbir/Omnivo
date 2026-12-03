import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import {
  type BillingCheckout,
  billingCheckoutSchema,
  type BillingQuote,
  billingQuoteSchema,
  compareMoney,
  fakeValId,
  GRACE_DAYS,
  meResponseSchema,
  type PlanEntitlement,
  type PlanSnapshotProduct,
  planSnapshotSchema,
  type Problem,
  problemSchema,
  type SubscriptionPayment,
  subscriptionPaymentPageSchema,
  subscriptionPaymentSchema,
  subtractMoney,
  sumMoney,
  workspacePlanSchema,
} from '@omnivo/contracts';
import type { Redis } from 'ioredis';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { z } from 'zod';

import type { WithTenant } from '../common/tenant/with-tenant.js';
import type { Config } from '../config.js';
import { PAYMENT_GATEWAY, REDIS, WITH_TENANT } from '../infra/tokens.js';
import type { GatewayAccount, PaymentGateway } from '../payments/gateway.js';
import { PlatformDb } from '../platform/platform-db.js';
import { createTestApp, testConfig } from '../testing/app.js';
import { setPlan } from '../testing/billing.js';
import {
  startPostgres,
  startRedis,
  type TestPostgres,
  type TestRedis,
} from '../testing/containers.js';
import { bearer, logIn, type SignedIn, signUp } from '../testing/http.js';
import { joinWithoutRoles } from '../testing/workspace.js';
import { fiscalYearOf } from './billing-settle.js';
import { BillingSweep } from './billing-sweep.js';
import { EntitlementService, planCacheKey } from './entitlement.service.js';

// Step 24b: paying for the plan, against a real database, on the fake gateway (B12): the quote and
// the checkout, SSLCommerz's return and notice, what a paid payment does to the subscription
// (B1–B5), the coupons (B6), the ৳10 minimum and the ৳0 payment (B4), the 5-minute sweep (B8) and
// who may see what. The receipt's PDF and its email need the worker, MinIO and Mailpit, so they
// have their own file (billing-receipt.int.spec.ts).
//
// Each describe has its own workspace, so one workspace's waiting period (B3) never refuses
// another's test. The tests inside a describe run in order and build on each other: read a
// failure from the first one that failed.

const DAY_MS = 24 * 60 * 60 * 1000;
const MINUTE_MS = 60 * 1000;

// Omnivo's store as the tests' API has it. The fake gateway answers for any store id but two:
// fake_rejected opens no page, fake_unreachable answers nothing (fake-gateway.ts)
const STORE: GatewayAccount = {
  provider: 'sslcommerz',
  mode: 'sandbox',
  storeId: 'omnivo_test',
  password: 'omnivo-test-password',
};

let pg: TestPostgres;
let redis: TestRedis;
// The API with Omnivo's store, as a server that takes payments
let app: NestFastifyApplication;
let paying: Config;
// The superuser: makes the plans, the coupons and the old states, and reads what no route shows
let sql: postgres.Sql;
let sweep: BillingSweep;
// One workspace per describe: Rahman (the routes, B1), Karim (the changes, B2–B5), Sylhet (the
// coupons and the minimum), Padma (৳0 and the coupon on a year), Meghna (what goes wrong)
let rahman: SignedIn;
let karim: SignedIn;
let sylhet: SignedIn;
let padma: SignedIn;
let meghna: SignedIn;
// A member of Rahman's workspace with no role
let viewer: SignedIn;

// ---------------------------------------------------------------------------------------------
// The plans for sale: one release, made the way the console publishes it (a row per product and
// price, and a snapshot that names their ids). Checked with the contract's own schema first, so a
// change to the snapshot's shape breaks this file at once and not in the API's safeParse

async function product(
  code: string,
  type: PlanSnapshotProduct['type'],
  prices: Partial<Record<'month' | 'year', string>>,
  entitlements: PlanEntitlement[],
  { nameBn = null, contactSales = false }: { nameBn?: string | null; contactSales?: boolean } = {},
): Promise<PlanSnapshotProduct> {
  const name = code.charAt(0).toUpperCase() + code.slice(1).replace('_', ' ');
  const [made] = await sql<{ id: string }[]>`
    INSERT INTO plan_products (id, code, type, name_en, name_bn, audience_en, sort_order)
    VALUES (gen_random_uuid(), ${code}, ${type}, ${name}, ${nameBn}, 'For a growing firm',
            (SELECT coalesce(max(sort_order), 0) + 1 FROM plan_products))
    RETURNING id`;
  if (!made) throw new Error(`no product ${code}`);
  const rows: PlanSnapshotProduct['prices'] = [];
  for (const interval of ['month', 'year'] as const) {
    const amount = prices[interval];
    if (amount === undefined) continue;
    const [price] = await sql<{ id: string }[]>`
      INSERT INTO plan_prices (id, product_id, interval, amount)
      VALUES (gen_random_uuid(), ${made.id}, ${interval}, ${amount})
      RETURNING id`;
    if (!price) throw new Error(`no ${interval} price for ${code}`);
    rows.push({ id: price.id, interval, currency: 'BDT', amount: `${amount}.0000` });
  }
  return {
    id: made.id,
    code,
    type,
    name: { en: name, bn: nameBn },
    audience: { en: 'For a growing firm', bn: null },
    bullets: [],
    badge: null,
    highlight: false,
    showOnWebsite: true,
    contactSales,
    prices: rows,
    entitlements,
  };
}

async function publishPlans(): Promise<void> {
  const products = [
    await product('free', 'plan', { month: '0' }, [{ key: 'limit.users', limit: 2 }]),
    await product('starter', 'plan', { month: '1000', year: '10000' }, [
      { key: 'limit.users', limit: 3 },
    ]),
    await product(
      'growth',
      'plan',
      { month: '2500', year: '25000' },
      [
        { key: 'feature.pos', limit: null },
        { key: 'limit.users', limit: 5 },
      ],
      { nameBn: 'গ্রোথ' },
    ),
    await product('enterprise', 'plan', { month: '9000' }, [], { contactSales: true }),
    await product('extra_users', 'addon', { month: '300', year: '3000' }, [
      { key: 'limit.users', limit: 5 },
    ]),
  ];
  const snapshot = planSnapshotSchema.parse({ format: 1, products });
  await sql`
    INSERT INTO plan_releases (id, number, snapshot)
    VALUES (gen_random_uuid(), 1, ${sql.json(snapshot)})`;
}

// The coupons the console will make (24d), written as the superuser
async function coupon(
  code: string,
  fields: {
    kind: 'percent' | 'amount';
    value: string;
    duration: 'first_payment' | 'first_months';
    months?: number;
    planCodes?: string[];
    maxUses?: number;
    uses?: number;
    startsAt?: Date;
  },
): Promise<void> {
  await sql`
    INSERT INTO plan_coupons (id, code, kind, value, duration, months, plan_codes, max_uses, uses,
                              starts_at)
    VALUES (gen_random_uuid(), ${code}, ${fields.kind}, ${fields.value}, ${fields.duration},
            ${fields.months ?? null}, ${fields.planCodes ?? []}, ${fields.maxUses ?? null},
            ${fields.uses ?? 0}, ${fields.startsAt ?? null})`;
}

// ---------------------------------------------------------------------------------------------
// The routes, as the Plan and billing page (24c) will call them

function send(
  as: SignedIn,
  method: 'GET' | 'POST',
  url: string,
  payload?: object,
  on: NestFastifyApplication = app,
) {
  return on.inject({
    method,
    url,
    headers: bearer(as.accessToken),
    ...(payload && { payload }),
  });
}

// The status, then the problem body, so a failing test prints what the API said
async function refused(response: ReturnType<typeof send>, status: number): Promise<Problem> {
  const res = await response;
  expect(res.statusCode, res.body).toBe(status);
  return problemSchema.parse(res.json());
}

interface Choice {
  planCode: string;
  interval: 'month' | 'year';
  addons?: { code: string; quantity: number }[];
  couponCode?: string | null;
}

async function quoteOf(as: SignedIn, choice: Choice): Promise<BillingQuote> {
  const res = await send(as, 'POST', '/billing/quote', choice);
  expect(res.statusCode, res.body).toBe(200);
  return billingQuoteSchema.parse(res.json());
}

// The quote, then the checkout with the total it showed. An upgrade's credit and an add-on's
// share of the days left are worked out to the paisa from the clock, so between the two requests
// the total may move by a paisa (decision 46): the API then answers billing_quote_changed, and the
// page asks again, as this does once
async function checkoutOf(
  as: SignedIn,
  choice: Choice,
  on: NestFastifyApplication = app,
): Promise<{ quote: BillingQuote; checkout: BillingCheckout }> {
  for (let attempt = 1; ; attempt += 1) {
    const quote = await quoteOf(as, choice);
    const res = await send(as, 'POST', '/billing/checkout', { ...choice, total: quote.total }, on);
    if (attempt === 1 && res.statusCode === 409) {
      if (problemSchema.parse(res.json()).code === 'billing_quote_changed') continue;
    }
    expect(res.statusCode, res.body).toBe(201);
    return { quote, checkout: billingCheckoutSchema.parse(res.json()) };
  }
}

// Our tran_id, as the fake gateway's page gets it in its address
function tranOf(checkout: BillingCheckout): string {
  if (checkout.url === null) throw new Error('the checkout opened no page');
  const tranId = new URL(checkout.url).searchParams.get('tranId');
  if (tranId === null) throw new Error(`no tranId in ${checkout.url}`);
  return tranId;
}

// What SSLCommerz's page (or its server) posts back: a form, with its own field names
function gatewayPost(path: 'return' | 'notice', fields: Record<string, string>) {
  return app.inject({
    method: 'POST',
    url: `/public/v1/billing/sslcommerz/${path}`,
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    payload: new URLSearchParams(fields).toString(),
  });
}

// The person comes back from the fake page: paid (for the amount given, the try's total unless
// said otherwise), failed or cancelled. The answer is always 303 to the Plan and billing page
async function comeBack(
  checkout: BillingCheckout,
  outcome: 'paid' | 'failed' | 'cancelled' = 'paid',
  amount: string = checkout.payment.total,
): Promise<string> {
  const tranId = tranOf(checkout);
  const valId =
    outcome === 'paid' ? fakeValId(tranId, { outcome, amount }) : fakeValId(tranId, { outcome });
  const res = await gatewayPost('return', { tran_id: tranId, val_id: valId });
  expect(res.statusCode, res.body).toBe(303);
  const location = res.headers.location;
  if (typeof location !== 'string') throw new Error('no Location');
  return location;
}

async function paymentOf(as: SignedIn, id: string): Promise<SubscriptionPayment> {
  const res = await send(as, 'GET', `/billing/payments/${id}`);
  expect(res.statusCode, res.body).toBe(200);
  return subscriptionPaymentSchema.parse(res.json());
}

async function planOf(as: SignedIn) {
  const res = await send(as, 'GET', '/billing/plan');
  expect(res.statusCode, res.body).toBe(200);
  return workspacePlanSchema.parse(res.json());
}

async function tenantOf(as: SignedIn): Promise<string> {
  const res = await send(as, 'GET', '/auth/me');
  return meResponseSchema.parse(res.json()).tenant.id;
}

// The subscription and its add-ons as the database has them
async function subscriptionOf(as: SignedIn) {
  const tenantId = await tenantOf(as);
  const [row] = await sql<
    {
      period_kind: string;
      plan_code: string | null;
      interval: string | null;
      plan_rank: string | null;
      period_started_at: Date;
      access_ends_at: Date | null;
      grace_ends_at: Date | null;
      next_payment_id: string | null;
      entitlements: PlanEntitlement[];
    }[]
  >`SELECT * FROM tenant_subscriptions WHERE tenant_id = ${tenantId}`;
  if (!row) throw new Error(`no subscription for ${tenantId}`);
  const items = await sql<{ code: string; quantity: number }[]>`
    SELECT code, quantity FROM tenant_subscription_items WHERE tenant_id = ${tenantId}
    ORDER BY code`;
  return { ...row, items: [...items] };
}

// The receipt number the n-th paid payment of this file gets (B7): one series for every
// workspace, per fiscal year, with no gap
function receiptNo(n: number): string {
  return `OMN-${fiscalYearOf(new Date())}-${String(n).padStart(5, '0')}`;
}

beforeAll(async () => {
  [pg, redis] = await Promise.all([startPostgres(), startRedis()]);
  const config = testConfig({ databaseUrl: pg.appUrl, redisUrl: redis.url });
  paying = { ...config, payments: { ...config.payments, billingStore: STORE } };
  app = await createTestApp(paying);
  sql = postgres(pg.superuserUrl, { max: 2, onnotice: () => undefined });
  // The worker's job, made with the API's own classes and the paying config: the same ones the
  // worker provides (worker.module.ts), without starting a worker. Each test passes its own clock
  sweep = new BillingSweep(
    app.get(PlatformDb),
    app.get<WithTenant>(WITH_TENANT),
    paying.payments,
    app.get<PaymentGateway>(PAYMENT_GATEWAY),
    app.get(EntitlementService),
  );
  await publishPlans();

  const join = (companyName: string, workspaceSlug: string, fullName: string, email: string) =>
    signUp(app, { companyName, workspaceSlug, fullName, email, password: 'Gazipur-knit-2026' });
  [rahman, karim, sylhet, padma, meghna] = await Promise.all([
    join('Rahman Garments Ltd.', 'rahman-garments', 'Farhana Rahman', 'farhana@rahmangarments.com'),
    join('Karim Pharma', 'karim-pharma', 'Abdul Karim', 'karim@karimpharma.com.bd'),
    join('Sylhet Tea Traders', 'sylhet-tea', 'Ruma Begum', 'ruma@sylhettea.com.bd'),
    join('Padma Distribution', 'padma-distribution', 'Tanvir Hasan', 'tanvir@padmadist.com.bd'),
    join('Meghna Foods', 'meghna-foods', 'Shirin Akter', 'shirin@meghnafoods.com.bd'),
  ]);
  // Karim also works in Rahman's workspace, with no role there
  await joinWithoutRoles(pg.superuserUrl, {
    email: 'karim@karimpharma.com.bd',
    workspace: 'rahman-garments',
  });
  viewer = await logIn(app, {
    email: 'karim@karimpharma.com.bd',
    password: 'Gazipur-knit-2026',
    workspace: 'rahman-garments',
    keepSignedIn: false,
  });
}, 240_000);

afterAll(async () => {
  await app.close();
  await sql.end();
  await Promise.all([pg.container.stop(), redis.container.stop()]);
});

describe('the routes', () => {
  const growth: Choice = { planCode: 'growth', interval: 'month', addons: [] };

  it('lets only core.billing.manage price or list, and answers 401 with no token', async () => {
    // Karim has no role in Rahman's workspace: the plan may be read, never paid for
    expect((await refused(send(viewer, 'POST', '/billing/quote', growth), 403)).code).toBe(
      'permission_missing',
    );
    expect((await refused(send(viewer, 'GET', '/billing/payments'), 403)).code).toBe(
      'permission_missing',
    );
    expect((await send(viewer, 'GET', '/billing/plan')).statusCode).toBe(200);
    const anonymous = await app.inject({ method: 'POST', url: '/billing/quote', payload: growth });
    expect(anonymous.statusCode).toBe(401);
  });

  it('refuses a form on a JSON route and JSON on the gateway’s form routes (415)', async () => {
    // A page on another site can post a form to any address without asking first (no CORS
    // preflight). Before 24b the API read the form's fields as if they were the JSON body
    const form = await app.inject({
      method: 'POST',
      url: '/billing/quote',
      headers: {
        ...bearer(rahman.accessToken),
        'content-type': 'application/x-www-form-urlencoded',
      },
      payload: 'planCode=growth&interval=month',
    });
    expect(form.statusCode, form.body).toBe(415);
    expect(problemSchema.parse(form.json()).code).toBe('unsupported_media_type');
    const json = await app.inject({
      method: 'POST',
      url: '/public/v1/billing/sslcommerz/notice',
      payload: { tran_id: 'AAAAAAAAAAAAAAAAAAAA' },
    });
    expect(json.statusCode, json.body).toBe(415);
    // A charset after the type is still a form
    const withCharset = await app.inject({
      method: 'POST',
      url: '/public/v1/billing/sslcommerz/notice',
      headers: { 'content-type': 'application/x-www-form-urlencoded; charset=UTF-8' },
      payload: 'tran_id=AAAAAAAAAAAAAAAAAAAA',
    });
    expect(withCharset.statusCode, withCharset.body).toBe(200);
  });

  it('refuses what can’t be bought, each by its own code', async () => {
    const cases: [choice: Choice, status: number, code: string][] = [
      [{ planCode: 'platinum', interval: 'month' }, 422, 'billing_plan_unavailable'],
      // "Contact sales" has a price on the website and none to pay online
      [{ planCode: 'enterprise', interval: 'month' }, 422, 'billing_plan_unavailable'],
      // The Free plan has no yearly price
      [{ planCode: 'free', interval: 'year' }, 422, 'billing_plan_unavailable'],
      // An add-on is not a plan, and a plan is not an add-on
      [{ planCode: 'extra_users', interval: 'month' }, 422, 'billing_plan_unavailable'],
      [
        { planCode: 'growth', interval: 'month', addons: [{ code: 'starter', quantity: 1 }] },
        422,
        'billing_plan_unavailable',
      ],
      // Decision 42: the Free plan never ends, so an add-on on it would have no end either
      [
        { planCode: 'free', interval: 'month', addons: [{ code: 'extra_users', quantity: 1 }] },
        422,
        'billing_addons_free_plan',
      ],
    ];
    for (const [choice, status, code] of cases) {
      const problem = await refused(send(rahman, 'POST', '/billing/quote', choice), status);
      expect(problem.code, JSON.stringify(choice)).toBe(code);
    }
    // The same add-on twice is the form's error, on the field
    const twice = await refused(
      send(rahman, 'POST', '/billing/quote', {
        ...growth,
        addons: [
          { code: 'extra_users', quantity: 1 },
          { code: 'extra_users', quantity: 2 },
        ],
      }),
      400,
    );
    expect(twice.fieldErrors?.addons).toEqual(['billing_addon_twice']);
  });

  it('answers 503 on a server without Omnivo’s store, and still sends the browser home', async () => {
    const off = await createTestApp(testConfig({ databaseUrl: pg.appUrl, redisUrl: redis.url }));
    try {
      for (const [method, url, payload] of [
        ['POST', '/billing/quote', growth],
        ['POST', '/billing/checkout', { ...growth, total: '2500' }],
      ] as const) {
        const problem = await refused(send(rahman, method, url, payload, off), 503);
        expect(problem.code).toBe('billing_payments_off');
      }
      // The list still answers: the payments made before the store went away are the workspace's
      expect((await send(rahman, 'GET', '/billing/payments', undefined, off)).statusCode).toBe(200);
      const back = await off.inject({
        method: 'POST',
        url: '/public/v1/billing/sslcommerz/return',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        payload: 'tran_id=AAAAAAAAAAAAAAAAAAAA',
      });
      expect(back.statusCode).toBe(303);
      expect(back.headers.location).toBe('http://localhost:5173/billing');
    } finally {
      await off.close();
    }
  });

  it('ends a try whose page did not open, so the next one may start at once', async () => {
    // SSLCommerz refused Omnivo's store: no page, status not_opened, and no lock on anything
    const rejecting = await createTestApp({
      ...paying,
      payments: { ...paying.payments, billingStore: { ...STORE, storeId: 'fake_rejected' } },
    });
    try {
      const { checkout } = await checkoutOf(rahman, growth, rejecting);
      expect(checkout.url).toBeNull();
      expect(checkout.payment).toMatchObject({ status: 'not_opened', receipt: null });
    } finally {
      await rejecting.close();
    }
  });

  it('refuses a total that is not the quote’s (decision 46)', async () => {
    const problem = await refused(
      send(rahman, 'POST', '/billing/checkout', { ...growth, total: '1.00' }),
      409,
    );
    expect(problem.code).toBe('billing_quote_changed');
  });
});

describe('paying during the trial (B1, B3)', () => {
  const growth: Choice = { planCode: 'growth', interval: 'month', addons: [] };
  let trialEnds: Date;
  let paymentId: string;

  it('quotes a plan that starts when the trial ends', async () => {
    trialEnds = (await subscriptionOf(rahman)).access_ends_at ?? new Date(0);
    const quote = await quoteOf(rahman, growth);
    expect(quote).toMatchObject({
      release: 1,
      kind: 'start',
      startsAt: trialEnds.toISOString(),
      subtotal: '2500.0000',
      coupon: null,
      couponProblem: null,
      credit: '0',
      total: '2500.0000',
      minimumCharge: false,
    });
    expect(quote.lines).toEqual([
      {
        code: 'growth',
        type: 'plan',
        name: { en: 'Growth', bn: 'গ্রোথ' },
        interval: 'month',
        quantity: 1,
        unitPrice: '2500.0000',
        amount: '2500.0000',
        prorated: false,
      },
    ]);
    // One calendar month after the trial's last moment, in UTC (decision 43)
    const ends = new Date(trialEnds);
    ends.setUTCMonth(ends.getUTCMonth() + 1);
    expect(quote.endsAt).toBe(ends.toISOString());
  });

  it('opens the gateway’s page for a started try', async () => {
    const { checkout } = await checkoutOf(rahman, growth);
    paymentId = checkout.payment.id;
    expect(checkout.payment).toMatchObject({
      status: 'started',
      kind: 'start',
      method: 'sslcommerz',
      plan: { code: 'growth', name: { en: 'Growth', bn: 'গ্রোথ' } },
      total: '2500.0000',
      paidAt: null,
      appliedAt: null,
      receipt: null,
      createdBy: { name: 'Farhana Rahman' },
    });
    // The fake gateway's page is the app's (B10), with the try and its amount
    const page = new URL(checkout.url ?? '');
    expect(`${page.origin}${page.pathname}`).toBe('http://localhost:5173/billing/test-payment');
    expect(page.searchParams.get('amount')).toBe('2500.0000');
    expect(tranOf(checkout)).toMatch(/^[A-Z0-9]{20}$/);
  });

  it('records the money from the return, and keeps the trial until its day (B1, decision 52)', async () => {
    const [row] = await sql<{ tran_id: string }[]>`
      SELECT tran_id FROM subscription_payments WHERE id = ${paymentId}`;
    const checkout: BillingCheckout = {
      payment: await paymentOf(rahman, paymentId),
      url: `http://localhost:5173/billing/test-payment?tranId=${row?.tran_id ?? ''}`,
    };
    expect(await comeBack(checkout)).toBe(`http://localhost:5173/billing?payment=${paymentId}`);

    const paid = await paymentOf(rahman, paymentId);
    expect(paid).toMatchObject({
      status: 'paid',
      paidWith: 'BKASH-BKash',
      // The days wait for the trial's: not applied yet
      appliedAt: null,
      startsAt: trialEnds.toISOString(),
      // The first paid payment of this file. No PDF yet: no worker runs here
      receipt: { number: receiptNo(1), download: null },
    });
    expect(paid.paidAt).not.toBeNull();

    const subscription = await subscriptionOf(rahman);
    // Still the trial, everything on, until its day; the paid days already count (decision 52),
    // so no hourly job shows grace in between
    expect(subscription).toMatchObject({
      period_kind: 'trial',
      plan_code: null,
      next_payment_id: paymentId,
      access_ends_at: new Date(paid.endsAt),
      grace_ends_at: new Date(new Date(paid.endsAt).getTime() + GRACE_DAYS * DAY_MS),
    });
    expect(await planOf(rahman)).toMatchObject({ status: 'trialing', periodKind: 'trial' });
  });

  it('records nothing twice when the notice comes after the return', async () => {
    const [row] = await sql<{ tran_id: string }[]>`
      SELECT tran_id FROM subscription_payments WHERE id = ${paymentId}`;
    const tranId = row?.tran_id ?? '';
    const notice = await gatewayPost('notice', {
      tran_id: tranId,
      val_id: fakeValId(tranId, { outcome: 'paid', amount: '2500.0000' }),
    });
    expect(notice.statusCode, notice.body).toBe(200);
    expect(notice.json()).toEqual({ received: true });
    // A late "failed" after the money changes nothing either: paid is final
    await gatewayPost('notice', {
      tran_id: tranId,
      val_id: fakeValId(tranId, { outcome: 'failed' }),
    });

    expect((await paymentOf(rahman, paymentId)).status).toBe('paid');
    const [counter] = await sql<{ last_number: number }[]>`
      SELECT last_number FROM subscription_receipt_counters`;
    expect(counter?.last_number).toBe(1);
    // One receipt event and one audit row for the money, each in the workspace's own tables
    const events = await sql`
      SELECT 1 FROM outbox_events WHERE type = 'billing.payment_paid'
        AND payload->>'paymentId' = ${paymentId}`;
    expect(events).toHaveLength(1);
    const audits = await sql<{ action: string }[]>`
      SELECT action FROM audit_logs WHERE entity_id = ${paymentId} ORDER BY created_at`;
    expect(audits.map((audit) => audit.action)).toEqual([
      'subscription_payment.started',
      'subscription_payment.paid',
    ]);
  });

  it('tells every member of the paid period that waits, even from a 24b cache key (24c, C8)', async () => {
    const waiting = {
      plan: { code: 'growth' },
      interval: 'month',
      startsAt: trialEnds.toISOString(),
    };
    // The trial has no interval of its own; the month is the waiting payment's
    expect(await planOf(rahman)).toMatchObject({ interval: null, nextPeriod: waiting });

    // A key written by 24b's API has neither field. It must be read again from the database, never
    // answered without the waiting period (the banner would ask Rahman to pay twice)
    const cache = app.get<Redis>(REDIS);
    const key = planCacheKey(await tenantOf(rahman));
    const raw = await cache.get(key);
    expect(raw).not.toBeNull();
    const older = z.record(z.string(), z.unknown()).parse(JSON.parse(raw ?? '{}'));
    delete older.interval;
    delete older.nextPeriod;
    await cache.set(key, JSON.stringify(older));
    expect(await planOf(rahman)).toMatchObject({ nextPeriod: waiting });
    // And the key is written again in the new shape
    expect(JSON.parse((await cache.get(key)) ?? '{}')).toMatchObject({ nextPeriod: waiting });
  });

  it('refuses a second paid period while one waits (B3)', async () => {
    for (const choice of [growth, { planCode: 'starter', interval: 'year' } as const]) {
      const problem = await refused(send(rahman, 'POST', '/billing/quote', choice), 409);
      expect(problem.code).toBe('billing_period_ahead');
    }
  });

  it('starts the waiting plan on its day (the sweep)', async () => {
    // Nothing is due before the day
    await sweep.run(new Date(trialEnds.getTime() - MINUTE_MS));
    expect((await subscriptionOf(rahman)).period_kind).toBe('trial');

    const day = new Date(trialEnds.getTime() + MINUTE_MS);
    expect((await sweep.run(day)).started).toBeGreaterThanOrEqual(1);
    const paid = await paymentOf(rahman, paymentId);
    expect(paid.appliedAt).toBe(day.toISOString());
    expect(await subscriptionOf(rahman)).toMatchObject({
      period_kind: 'paid',
      plan_code: 'growth',
      interval: 'month',
      plan_rank: '2500.0000',
      period_started_at: trialEnds,
      access_ends_at: new Date(paid.endsAt),
      next_payment_id: null,
      entitlements: [
        { key: 'feature.pos', limit: null },
        { key: 'limit.users', limit: 5 },
      ],
    });
    // The cached plan was cleared after the commit: the guard reads Growth at once. Nothing waits
    // any more: the month is the plan's own now (24c)
    expect(await planOf(rahman)).toMatchObject({
      periodKind: 'paid',
      plan: { code: 'growth' },
      interval: 'month',
      nextPeriod: null,
      entitlements: { features: ['feature.pos'], limits: { 'limit.users': 5 } },
    });
    // Started once: the next run finds nothing of Rahman's to start
    await sweep.run(new Date(day.getTime() + MINUTE_MS));
    expect((await paymentOf(rahman, paymentId)).appliedAt).toBe(day.toISOString());
  });
});

describe('changing a paid plan (B2, B5)', () => {
  const month: Choice = { planCode: 'growth', interval: 'month', addons: [] };
  const withUsers = (quantity: number, interval: 'month' | 'year' = 'month'): Choice => ({
    planCode: 'growth',
    interval,
    addons: [{ code: 'extra_users', quantity }],
  });
  const ids: string[] = [];
  let addonsTotal: string;

  it('starts a plan bought after the trial ended at once', async () => {
    await setPlan(app, sql, await tenantOf(karim), { kind: 'trial', endsInDays: -1 });
    expect((await planOf(karim)).status).toBe('past_due');
    const before = Date.now();
    const { checkout } = await checkoutOf(karim, month);
    ids.push(checkout.payment.id);
    expect(checkout.payment.kind).toBe('start');
    await comeBack(checkout);

    const paid = await paymentOf(karim, checkout.payment.id);
    expect(paid.status).toBe('paid');
    // Nothing to wait for: its days started when the money came
    expect(paid.appliedAt).not.toBeNull();
    expect(Date.parse(paid.startsAt)).toBeGreaterThanOrEqual(before);
    expect(await subscriptionOf(karim)).toMatchObject({
      period_kind: 'paid',
      plan_code: 'growth',
      access_ends_at: new Date(paid.endsAt),
      next_payment_id: null,
      items: [],
    });
    expect((await planOf(karim)).status).toBe('active');
  });

  it('sells more add-ons for the days left, ending with the plan’s (B5)', async () => {
    const { accessEnds } = { accessEnds: (await subscriptionOf(karim)).access_ends_at };
    const { quote, checkout } = await checkoutOf(karim, withUsers(2));
    expect(quote.kind).toBe('addons');
    expect(quote.endsAt).toBe(accessEnds?.toISOString());
    // Only the add-on is on the bill, for its share of the days left: a hair under 2 × ৳300
    expect(quote.lines).toHaveLength(1);
    expect(quote.lines[0]).toMatchObject({ code: 'extra_users', quantity: 2, prorated: true });
    const amount = quote.lines[0]?.amount ?? '0';
    expect(compareMoney(amount, '600')).toBeLessThanOrEqual(0);
    expect(compareMoney(amount, '599')).toBeGreaterThan(0);
    expect(quote.total).toBe(quote.subtotal);
    await comeBack(checkout);
    ids.push(checkout.payment.id);
    addonsTotal = checkout.payment.total;

    expect((await subscriptionOf(karim)).items).toEqual([{ code: 'extra_users', quantity: 2 }]);
    // The plan's 5 users and 5 more for each add-on
    expect((await planOf(karim)).entitlements.limits['limit.users']).toBe(15);
  });

  it('takes no coupon on add-ons, and says why', async () => {
    await coupon('WELCOME500', { kind: 'amount', value: '500', duration: 'first_payment' });
    const quote = await quoteOf(karim, { ...withUsers(3), couponCode: 'WELCOME500' });
    expect(quote).toMatchObject({
      kind: 'addons',
      coupon: null,
      couponProblem: 'billing_coupon_not_for_addons',
    });
    // Paying with the coupon still typed is the coupon box's error (the person removes it)
    const problem = await refused(
      send(karim, 'POST', '/billing/checkout', {
        ...withUsers(3),
        couponCode: 'WELCOME500',
        total: quote.total,
      }),
      422,
    );
    expect(problem).toMatchObject({
      code: 'billing_coupon_not_for_addons',
      fieldErrors: { couponCode: ['billing_coupon_not_for_addons'] },
    });
  });

  it('puts a renewal, fewer add-ons and a smaller plan after the paid days (B2, B5)', async () => {
    const end = (await subscriptionOf(karim)).access_ends_at?.toISOString();
    const cases: [choice: Choice, kind: string, subtotal: string][] = [
      // The same again: the next month of everything, nothing prorated
      [withUsers(2), 'renew', '3100.0000'],
      // Fewer add-ons take effect when the paid days end
      [withUsers(1), 'downgrade', '2800.0000'],
      [month, 'downgrade', '2500.0000'],
      // A plan that costs less a month
      [{ planCode: 'starter', interval: 'month' }, 'downgrade', '1000.0000'],
    ];
    for (const [choice, kind, subtotal] of cases) {
      const quote = await quoteOf(karim, choice);
      expect(quote, JSON.stringify(choice)).toMatchObject({
        kind,
        startsAt: end,
        subtotal,
        credit: '0',
      });
      expect(quote.lines.every((line) => !line.prorated)).toBe(true);
    }
  });

  it('upgrades from a month to a year now, with the unused days as credit (B2)', async () => {
    const { quote, checkout } = await checkoutOf(karim, withUsers(2, 'year'));
    expect(quote).toMatchObject({ kind: 'upgrade', subtotal: '31000.0000' });
    // The month's plan and the add-ons were bought minutes ago: almost all of both comes back,
    // cut down to the paisa, never more than what was paid
    const paidForPeriod = sumMoney(['2500', addonsTotal]);
    expect(compareMoney(quote.credit, paidForPeriod)).toBeLessThanOrEqual(0);
    expect(compareMoney(quote.credit, subtractMoney(paidForPeriod, '1'))).toBeGreaterThan(0);
    expect(quote.total).toBe(subtractMoney(quote.subtotal, quote.credit));
    await comeBack(checkout);
    ids.push(checkout.payment.id);

    const paid = await paymentOf(karim, checkout.payment.id);
    expect(paid).toMatchObject({ status: 'paid', kind: 'upgrade', credit: quote.credit });
    expect(paid.appliedAt).not.toBeNull();
    expect(await subscriptionOf(karim)).toMatchObject({
      interval: 'year',
      // The plan's monthly price (monthlyRankOf), the same for its year: so B2 tells a year
      // from a month by the interval, not by the price
      plan_rank: '2500.0000',
      period_started_at: new Date(paid.startsAt),
      access_ends_at: new Date(paid.endsAt),
      // Replaced by the year's add-ons, not added to
      items: [{ code: 'extra_users', quantity: 2 }],
    });
  });

  it('treats a year back to a month as a downgrade, and lists the payments newest first', async () => {
    expect((await quoteOf(karim, withUsers(2))).kind).toBe('downgrade');

    const first = subscriptionPaymentPageSchema.parse(
      (await send(karim, 'GET', '/billing/payments?limit=2')).json(),
    );
    expect(first.items.map((payment) => payment.id)).toEqual([ids[2], ids[1]]);
    expect(first.nextCursor).not.toBeNull();
    const rest = subscriptionPaymentPageSchema.parse(
      (
        await send(
          karim,
          'GET',
          `/billing/payments?limit=2&cursor=${encodeURIComponent(first.nextCursor ?? '')}`,
        )
      ).json(),
    );
    expect(rest.items.map((payment) => payment.id)).toEqual([ids[0]]);
    expect(rest.nextCursor).toBeNull();
  });

  it('pays ৳0 for the Free plan at once, and moves to it when the paid days end', async () => {
    const before = await subscriptionOf(karim);
    const { quote, checkout } = await checkoutOf(karim, { planCode: 'free', interval: 'month' });
    expect(quote).toMatchObject({ kind: 'downgrade', total: '0.0000', minimumCharge: false });
    // Nothing to pay: no page, paid at once with no gateway, and a receipt all the same (B4, B7)
    expect(checkout.url).toBeNull();
    expect(checkout.payment).toMatchObject({ status: 'paid', method: 'none', appliedAt: null });
    expect(checkout.payment.receipt?.number).toMatch(/^OMN-\d{4}-\d{2}-\d{5}$/);
    // It waits, and moves no date: a Free plan has no end to run on to (decision 52)
    expect(await subscriptionOf(karim)).toMatchObject({
      next_payment_id: checkout.payment.id,
      access_ends_at: before.access_ends_at,
      grace_ends_at: before.grace_ends_at,
    });

    const day = new Date((before.access_ends_at?.getTime() ?? 0) + MINUTE_MS);
    await sweep.run(day);
    expect(await subscriptionOf(karim)).toMatchObject({
      period_kind: 'free',
      plan_code: 'free',
      interval: null,
      plan_rank: null,
      access_ends_at: null,
      grace_ends_at: null,
      next_payment_id: null,
      entitlements: [{ key: 'limit.users', limit: 2 }],
      // The Free plan takes no add-ons: the year's are gone
      items: [],
    });
    expect(await planOf(karim)).toMatchObject({ status: 'active', periodKind: 'free' });
    // Choosing the Free plan again buys nothing
    const again = await refused(
      send(karim, 'POST', '/billing/quote', { planCode: 'free', interval: 'month' }),
      409,
    );
    expect(again.code).toBe('billing_nothing_to_buy');
  });
});

describe('coupons and the ৳10 minimum (B4, B6)', () => {
  const growth: Choice = { planCode: 'growth', interval: 'month', addons: [] };

  beforeAll(async () => {
    // Read only: the trial ended 10 days ago, past the 7 grace days
    await setPlan(app, sql, await tenantOf(sylhet), { kind: 'trial', endsInDays: -10 });
    await coupon('ALMOST', {
      kind: 'amount',
      value: '2495',
      duration: 'first_payment',
      planCodes: ['growth'],
    });
    await coupon('LATER', {
      kind: 'percent',
      value: '20',
      duration: 'first_payment',
      startsAt: new Date(Date.now() + DAY_MS),
    });
    await coupon('ONCE', {
      kind: 'percent',
      value: '20',
      duration: 'first_payment',
      maxUses: 1,
      uses: 1,
    });
  });

  it('says why a coupon is not taken, and prices without it', async () => {
    const cases: [code: string, choice: Choice, problem: string][] = [
      ['NOPE', growth, 'billing_coupon_unknown'],
      ['LATER', growth, 'billing_coupon_not_active'],
      ['ONCE', growth, 'billing_coupon_used_up'],
      ['ALMOST', { planCode: 'starter', interval: 'month' }, 'billing_coupon_not_for_plan'],
    ];
    for (const [code, choice, problem] of cases) {
      const quote = await quoteOf(sylhet, { ...choice, couponCode: code });
      expect(quote, code).toMatchObject({ coupon: null, couponProblem: problem });
      expect(quote.total, code).toBe(quote.subtotal);
    }
    // Typed in lower case, read in upper case, like a shop's coupon
    expect((await quoteOf(sylhet, { ...growth, couponCode: 'almost' })).coupon?.code).toBe(
      'ALMOST',
    );
  });

  it('raises ৳5 left to pay to ৳10, the gateway’s least (B4), even in read only', async () => {
    expect((await planOf(sylhet)).status).toBe('read_only');
    const { quote, checkout } = await checkoutOf(sylhet, { ...growth, couponCode: 'ALMOST' });
    expect(quote).toMatchObject({
      coupon: { code: 'ALMOST', discount: '2495.0000' },
      couponProblem: null,
      total: '10.0000',
      minimumCharge: true,
    });
    expect(new URL(checkout.url ?? '').searchParams.get('amount')).toBe('10.0000');
    // The gateway must say ৳10 came, not the ৳5 the coupon left
    await comeBack(checkout, 'paid', '5.0000');
    expect((await paymentOf(sylhet, checkout.payment.id)).status).toBe('started');
    await comeBack(checkout, 'paid', '10.0000');
    const paid = await paymentOf(sylhet, checkout.payment.id);
    expect(paid).toMatchObject({
      status: 'paid',
      discount: '2495.0000',
      couponCode: 'ALMOST',
      total: '10.0000',
    });
    // Paying opened the workspace again
    expect((await planOf(sylhet)).status).toBe('active');
    // The use is counted when the money came, not at the checkout
    const [row] = await sql<
      { uses: number }[]
    >`SELECT uses FROM plan_coupons WHERE code = 'ALMOST'`;
    expect(row?.uses).toBe(1);
  });

  it('takes a first-payment coupon once per workspace', async () => {
    const quote = await quoteOf(sylhet, { ...growth, couponCode: 'ALMOST' });
    expect(quote).toMatchObject({ kind: 'renew', couponProblem: 'billing_coupon_used_before' });
  });
});

describe('a ৳0 payment and a coupon over a year (B4, B6)', () => {
  beforeAll(async () => {
    await setPlan(app, sql, await tenantOf(padma), { kind: 'trial', endsInDays: -1 });
    await coupon('LAUNCH50', {
      kind: 'percent',
      value: '50',
      duration: 'first_months',
      months: 3,
      planCodes: ['growth'],
    });
    await coupon('FREEMONTH', { kind: 'percent', value: '100', duration: 'first_payment' });
  });

  it('gives a year 3/12 of a 3-month coupon (B6)', async () => {
    const quote = await quoteOf(padma, {
      planCode: 'growth',
      interval: 'year',
      couponCode: 'LAUNCH50',
    });
    // Half of ৳25,000 is ৳12,500, and a quarter of it for the 3 months the coupon covers
    expect(quote).toMatchObject({
      coupon: { code: 'LAUNCH50', discount: '3125.0000' },
      total: '21875.0000',
    });
  });

  it('pays a payment a coupon covered at once, with no gateway', async () => {
    const { quote, checkout } = await checkoutOf(padma, {
      planCode: 'growth',
      interval: 'month',
      couponCode: 'FREEMONTH',
    });
    expect(quote).toMatchObject({ total: '0.0000', minimumCharge: false });
    expect(checkout.url).toBeNull();
    expect(checkout.payment).toMatchObject({
      status: 'paid',
      method: 'none',
      couponCode: 'FREEMONTH',
    });
    expect(checkout.payment.appliedAt).not.toBeNull();
    expect(await subscriptionOf(padma)).toMatchObject({ period_kind: 'paid', plan_code: 'growth' });
    expect((await planOf(padma)).status).toBe('active');
  });

  it('still takes the months a first-months coupon has left on the next payment', async () => {
    const quote = await quoteOf(padma, {
      planCode: 'growth',
      interval: 'month',
      couponCode: 'LAUNCH50',
    });
    expect(quote).toMatchObject({
      kind: 'renew',
      coupon: { code: 'LAUNCH50', discount: '1250.0000' },
      total: '1250.0000',
    });
  });
});

describe('what goes wrong (B8)', () => {
  const growth: Choice = { planCode: 'growth', interval: 'month', addons: [] };
  let lost: BillingCheckout;

  it('records a failed payment, and lets the next try start', async () => {
    const { checkout } = await checkoutOf(meghna, growth);
    expect(await comeBack(checkout, 'failed')).toBe(
      `http://localhost:5173/billing?payment=${checkout.payment.id}`,
    );
    expect((await paymentOf(meghna, checkout.payment.id)).status).toBe('failed');
    const cancelled = await checkoutOf(meghna, growth);
    await comeBack(cancelled.checkout, 'cancelled');
    expect((await paymentOf(meghna, cancelled.checkout.payment.id)).status).toBe('cancelled');
  });

  it('believes nothing in the post but the ids', async () => {
    ({ checkout: lost } = await checkoutOf(meghna, growth));
    // The gateway said paid, for another amount: not this try's money. It stays started
    await comeBack(lost, 'paid', '25.0000');
    expect((await paymentOf(meghna, lost.payment.id)).status).toBe('started');
    // A val_id of another try pays nothing here
    const other = fakeValId('ZZZZZZZZZZZZZZZZZZZZ', {
      outcome: 'paid',
      amount: lost.payment.total,
    });
    await gatewayPost('return', { tran_id: tranOf(lost), val_id: other });
    expect((await paymentOf(meghna, lost.payment.id)).status).toBe('started');

    // An id that is not ours, a broken one, or none: home without a payment
    for (const fields of [{ tran_id: 'ZZZZZZZZZZZZZZZZZZZZ' }, { tran_id: '../admin' }, {}]) {
      const res = await gatewayPost('return', fields);
      expect(res.statusCode).toBe(303);
      expect(res.headers.location).toBe('http://localhost:5173/billing');
      // The gateway's server is always told it was heard, so it does not post again and again
      const notice = await gatewayPost('notice', fields);
      expect(notice.json()).toEqual({ received: true });
    }
  });

  it('asks the gateway again on "check again", and leaves an unknown try started', async () => {
    const res = await send(meghna, 'POST', `/billing/payments/${lost.payment.id}/check`);
    expect(res.statusCode, res.body).toBe(200);
    expect(subscriptionPaymentSchema.parse(res.json()).status).toBe('started');
  });

  it('expires a try nobody came back from after 30 minutes, unless the gateway can’t be asked', async () => {
    // Not yet: the try is minutes old
    await sweep.run(new Date());
    expect((await paymentOf(meghna, lost.payment.id)).status).toBe('started');

    const later = new Date(Date.now() + 31 * MINUTE_MS);
    // SSLCommerz does not answer: the try stays started, and the next run asks again
    const deaf = new BillingSweep(
      app.get(PlatformDb),
      app.get<WithTenant>(WITH_TENANT),
      { ...paying.payments, billingStore: { ...STORE, storeId: 'fake_unreachable' } },
      app.get<PaymentGateway>(PAYMENT_GATEWAY),
      app.get(EntitlementService),
    );
    await deaf.run(later);
    expect((await paymentOf(meghna, lost.payment.id)).status).toBe('started');

    // It answers that it knows no payment for it: expired, so the page stops waiting
    await sweep.run(later);
    expect((await paymentOf(meghna, lost.payment.id)).status).toBe('expired');
  });

  it('still counts money that comes after the try expired (B8)', async () => {
    await comeBack(lost);
    const paid = await paymentOf(meghna, lost.payment.id);
    expect(paid.status).toBe('paid');
    expect(paid.receipt?.number).toMatch(/^OMN-\d{4}-\d{2}-\d{5}$/);
    // Meghna's trial is still running: the plan waits for it (B1)
    expect(await subscriptionOf(meghna)).toMatchObject({
      period_kind: 'trial',
      next_payment_id: lost.payment.id,
    });
  });
});

describe('a waiting period a request starts (decision 59)', () => {
  it('clears the cached plan when the quote starts it, not only the sweep', async () => {
    const jamuna = await signUp(app, {
      companyName: 'Jamuna Textiles',
      workspaceSlug: 'jamuna-textiles',
      fullName: 'Nasrin Sultana',
      email: 'nasrin@jamunatextiles.com.bd',
      password: 'Gazipur-knit-2026',
    });
    const growth: Choice = { planCode: 'growth', interval: 'month', addons: [] };
    const { checkout } = await checkoutOf(jamuna, growth);
    await comeBack(checkout);
    // The trial is in the cache now, and the paid month waits for its day (B1)
    expect(await planOf(jamuna)).toMatchObject({ periodKind: 'trial', plan: null });

    // Its day comes before the sweep's next run. Moved as the superuser: a payment's days may
    // move until it is applied (decision 51)
    await sql`
      UPDATE subscription_payments SET starts_at = now() - interval '1 minute'
       WHERE id = ${checkout.payment.id}`;
    // A renewal priced from the paid month: the quote started it first
    expect((await quoteOf(jamuna, growth)).kind).toBe('renew');
    expect((await subscriptionOf(jamuna)).period_kind).toBe('paid');
    // Without the cache cleared after the quote's commit, the guard would read the trial for up
    // to 5 more minutes
    expect(await planOf(jamuna)).toMatchObject({
      periodKind: 'paid',
      plan: { code: 'growth' },
      entitlements: { features: ['feature.pos'], limits: { 'limit.users': 5 } },
    });
    // Nothing left for the sweep to start
    expect((await sweep.run()).started).toBe(0);
  });
});

describe('another workspace', () => {
  it('never sees a payment of Karim’s', async () => {
    const karimPayments = subscriptionPaymentPageSchema.parse(
      (await send(karim, 'GET', '/billing/payments')).json(),
    );
    const theirs = karimPayments.items[0]?.id ?? '';
    expect(theirs).not.toBe('');
    // Rahman's owner asks by its id: as if there were none
    for (const [method, url] of [
      ['GET', `/billing/payments/${theirs}`],
      ['POST', `/billing/payments/${theirs}/check`],
    ] as const) {
      expect((await refused(send(rahman, method, url), 404)).code).toBe('not_found');
    }
    const own = subscriptionPaymentPageSchema.parse(
      (await send(rahman, 'GET', '/billing/payments')).json(),
    );
    expect(own.items.length).toBeGreaterThan(0);
    const ownIds = new Set(own.items.map((payment) => payment.id));
    for (const payment of karimPayments.items) expect(ownIds.has(payment.id)).toBe(false);
  });
});
