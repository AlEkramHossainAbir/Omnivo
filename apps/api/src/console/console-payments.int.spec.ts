import { randomUUID } from 'node:crypto';

import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import type { Auth } from '@omnivo/auth';
import {
  type BillingCheckout,
  billingCheckoutSchema,
  type BillingQuote,
  billingQuoteSchema,
  type ConsolePayment,
  consolePaymentPageSchema,
  consolePaymentSchema,
  consolePaymentSummarySchema,
  type PlanCoupon,
  planCouponPageSchema,
  planCouponSchema,
  platformAuditPageSchema,
  platformDayOf,
  platformDayStart,
  subtractMoney,
  sumMoney,
} from '@omnivo/contracts';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { fiscalYearOf } from '../billing/billing-settle.js';
import { AUTH, PAYMENT_GATEWAY } from '../infra/tokens.js';
import type { PaymentGateway } from '../payments/gateway.js';
import { createTestApp, testConfig } from '../testing/app.js';
import { everythingWith, setPlan } from '../testing/billing.js';
import {
  answered,
  publishTestRelease,
  refused,
  type Send,
  sender,
  staffMember,
  type TestRelease,
  testPlanOf,
} from '../testing/console.js';
import {
  startPostgres,
  startRedis,
  type TestPostgres,
  type TestRedis,
} from '../testing/containers.js';
import { bearer, type SignedIn, signUp } from '../testing/http.js';
import { tenantIdOf } from '../testing/storefront.js';

// Step 24d (D6–D9, D25, D26): the money side of the console against a real database: the
// platform's coupons, a bank transfer Finance types in (24b's settle, the receipt number, the
// coupon's use, both audit logs and the receipt's outbox event), and the Payments pages (every
// workspace's payments, the totals, one payment, "Check with SSLCommerz" and the notes). The
// receipt's PDF and email are in console-emails.int.spec.ts. The describes run in order and build
// on each other: read a failure from the first one that failed.

const DAY_MS = 24 * 60 * 60 * 1000;

let pg: TestPostgres;
let redis: TestRedis;
// The API with Omnivo's store, as a server that takes payments, and one without (503)
let app: NestFastifyApplication;
let storeless: NestFastifyApplication;
let sql: postgres.Sql;
let release: TestRelease;
const as = {} as Record<'catalog' | 'support' | 'finance', Send>;
const ids: Record<string, string> = {};
// Owners who pay in the app (the gateway's tries)
let farhana: SignedIn;
let rubel: SignedIn;

// The n-th paid payment of this file's receipt number (24b's B7): one series, no gap
function receiptNo(n: number): string {
  return `OMN-${fiscalYearOf(new Date())}-${String(n).padStart(5, '0')}`;
}

const today = () => platformDayOf(new Date());
const dayBefore = (days: number) => platformDayOf(new Date(Date.now() - days * DAY_MS));
const dayAfter = (days: number) => platformDayOf(new Date(Date.now() + days * DAY_MS));

// ---------------------------------------------------------------------------------------------
// The console's requests

async function coupon(body: object): Promise<PlanCoupon> {
  return answered(as.catalog('POST', '/admin/coupons', body), 201, planCouponSchema);
}

// The coupon form as a person fills it in: every box, as text
function couponForm(code: string, changes: object = {}) {
  return {
    code,
    kind: 'percent',
    value: '10',
    duration: 'first_payment',
    months: '',
    planCodes: [],
    startsOn: '',
    lastDay: '',
    maxUses: '',
    ...changes,
  };
}

async function couponByCode(code: string): Promise<PlanCoupon> {
  for (const view of ['current', 'archived']) {
    const page = await answered(
      as.finance('GET', `/admin/coupons?view=${view}&search=${code}`),
      200,
      planCouponPageSchema,
    );
    const found = page.items.find((item) => item.code === code);
    if (found !== undefined) return found;
  }
  throw new Error(`no coupon ${code}`);
}

interface Choice {
  planCode: string;
  interval: 'month' | 'year';
  addons?: { code: string; quantity: number }[];
  couponCode?: string | null;
  customPrice?: string;
}

function bankQuote(slug: string, choice: Choice, send: Send = as.finance) {
  return send('POST', `/admin/workspaces/${ids[slug] ?? slug}/bank-transfers/quote`, choice);
}

async function quoteOf(slug: string, choice: Choice): Promise<BillingQuote> {
  return answered(bankQuote(slug, choice), 200, billingQuoteSchema);
}

function record(slug: string, body: object) {
  return as.finance('POST', `/admin/workspaces/${ids[slug] ?? slug}/bank-transfers`, body);
}

async function paymentOf(id: string, send: Send = as.support): Promise<ConsolePayment> {
  return answered(send('GET', `/admin/payments/${id}`), 200, consolePaymentSchema);
}

async function listOf(query: string) {
  const page = await answered(
    as.support('GET', `/admin/payments?limit=50${query}`),
    200,
    consolePaymentPageSchema,
  );
  return page.items;
}

async function summaryOf(query: string) {
  return answered(
    as.finance('GET', `/admin/payment-summary?${query}`),
    200,
    consolePaymentSummarySchema,
  );
}

// A member's checkout in the app, on the fake gateway, left on the gateway's page: a try started
async function startTry(owner: SignedIn, choice: Choice): Promise<BillingCheckout> {
  const send = (url: string, payload: object) =>
    app.inject({ method: 'POST', url, headers: bearer(owner.accessToken), payload });
  const quote = billingQuoteSchema.parse((await send('/billing/quote', choice)).json());
  const res = await send('/billing/checkout', { ...choice, total: quote.total });
  expect(res.statusCode, res.body).toBe(201);
  return billingCheckoutSchema.parse(res.json());
}

beforeAll(async () => {
  [pg, redis] = await Promise.all([startPostgres(), startRedis()]);
  sql = postgres(pg.superuserUrl, { max: 2, onnotice: () => undefined });
  const config = testConfig({ databaseUrl: pg.appUrl, redisUrl: redis.url });
  app = await createTestApp({
    ...config,
    payments: {
      ...config.payments,
      billingStore: {
        provider: 'sslcommerz',
        mode: 'sandbox',
        storeId: 'omnivo_test',
        password: 'omnivo-test-password',
      },
    },
  });
  storeless = await createTestApp(config);
  release = await publishTestRelease(sql);

  for (const [key, email, fullName, role] of [
    ['catalog', 'rafi@omnivosoft.com', 'Rafi Ahmed', 'catalog_manager'],
    ['support', 'sumi@omnivosoft.com', 'Sumi Akter', 'support'],
    ['finance', 'jamil@omnivosoft.com', 'Jamil Hossain', 'finance'],
  ] as const) {
    as[key] = sender(app, (await staffMember(app, sql, { email, fullName, role })).token);
  }

  for (const [slug, companyName, fullName, email] of [
    ['rahman', 'Rahman Garments', 'Farhana Rahman', 'farhana@rahmangarments.com'],
    ['sylhet-tea', 'Sylhet Tea Estate', 'Ruma Begum', 'ruma@sylhettea.com.bd'],
    ['padma-foods', 'Padma Foods', 'Tanvir Hasan', 'tanvir@padmafoods.com.bd'],
    ['meghna', 'Meghna Traders', 'Shirin Akter', 'shirin@meghna.com.bd'],
    ['jamuna', 'Jamuna Electronics', 'Rubel Mia', 'rubel@jamunaelec.com.bd'],
  ] as const) {
    const signedIn = await signUp(app, {
      companyName,
      workspaceSlug: slug,
      fullName,
      email,
      password: 'Gazipur-knit-2026',
    });
    if (slug === 'rahman') farhana = signedIn;
    if (slug === 'jamuna') rubel = signedIn;
    ids[slug] = await tenantIdOf(sql, slug);
  }
  const growth = testPlanOf(release, 'growth');
  // Sylhet: Growth's paid days ended 3 days ago. Padma: read only. The rest are in their trial
  await setPlan(app, sql, ids['sylhet-tea'] ?? '', {
    kind: 'paid',
    plan: growth,
    entitlements: everythingWith(),
    endsInDays: -3,
  });
  await setPlan(app, sql, ids['padma-foods'] ?? '', {
    kind: 'paid',
    plan: growth,
    entitlements: everythingWith(),
    endsInDays: -10,
  });
}, 240_000);

afterAll(async () => {
  await app.close();
  await storeless.close();
  await sql.end();
  await Promise.all([pg.container.stop(), redis.container.stop()]);
});

describe('the coupons (D9)', () => {
  it('adds a coupon, its value as the form shows it', async () => {
    const launch = await coupon(couponForm('launch10', { planCodes: ['growth'] }));
    expect(launch).toMatchObject({
      // Upper-cased, like the checkout's box
      code: 'LAUNCH10',
      kind: 'percent',
      value: '10',
      duration: 'first_payment',
      months: null,
      planCodes: ['growth'],
      startsOn: null,
      lastDay: null,
      maxUses: null,
      uses: 0,
      locked: false,
      status: 'active',
    });
    const flat = await coupon(
      couponForm('FLAT500', {
        kind: 'amount',
        value: '500',
        startsOn: dayAfter(1),
        lastDay: dayAfter(30),
        maxUses: '100',
      }),
    );
    // Taka to the paisa; its first day is tomorrow
    expect(flat).toMatchObject({
      value: '500.00',
      startsOn: dayAfter(1),
      lastDay: dayAfter(30),
      maxUses: 100,
      status: 'scheduled',
    });
    const partner = await coupon(
      couponForm('PARTNER100', { value: '100', duration: 'first_months', months: '3' }),
    );
    expect(partner).toMatchObject({ value: '100', months: 3, status: 'active' });
    // The last day was yesterday
    const old = await coupon(
      couponForm('EID2026', { startsOn: dayBefore(10), lastDay: dayBefore(1) }),
    );
    expect(old.status).toBe('ended');
  });

  it('keeps the days in Omnivo’s time zone, both included', async () => {
    const [row] = await sql<{ starts_at: Date; ends_at: Date }[]>`
      SELECT starts_at, ends_at FROM plan_coupons WHERE code = 'FLAT500'`;
    // From the first moment of the first day in Dhaka to the first moment after the last day
    expect(row?.starts_at).toEqual(platformDayStart(dayAfter(1)));
    expect(row?.ends_at).toEqual(platformDayStart(dayAfter(31)));
  });

  it('refuses a code another coupon has, and a plan nobody sells', async () => {
    const taken = await refused(as.catalog('POST', '/admin/coupons', couponForm('Launch10')), 409);
    expect(taken).toMatchObject({
      code: 'plan_coupon_code_taken',
      fieldErrors: { code: ['plan_coupon_code_taken'] },
    });
    const unknown = await refused(
      as.catalog('POST', '/admin/coupons', couponForm('PLATINUM', { planCodes: ['platinum'] })),
      422,
    );
    expect(unknown).toMatchObject({
      code: 'plan_coupon_plan_unknown',
      fieldErrors: { planCodes: ['plan_coupon_plan_unknown'] },
    });
  });

  it('checks the form’s boxes', async () => {
    const tried = async (changes: object) =>
      (await refused(as.catalog('POST', '/admin/coupons', couponForm('BAD1', changes)), 400))
        .fieldErrors;
    expect(await tried({ value: '101' })).toEqual({ value: ['plan_coupon_percent'] });
    expect(await tried({ value: '12.5' })).toEqual({ value: ['plan_coupon_percent'] });
    expect(await tried({ kind: 'amount', value: '0' })).toEqual({ value: ['plan_coupon_amount'] });
    expect(await tried({ duration: 'first_months', months: '0' })).toEqual({
      months: ['plan_coupon_months'],
    });
    expect(await tried({ planCodes: ['growth', 'growth'] })).toEqual({
      planCodes: ['plan_coupon_plan_twice'],
    });
    expect(await tried({ startsOn: dayAfter(5), lastDay: dayAfter(4) })).toEqual({
      lastDay: ['plan_coupon_dates'],
    });
    expect(await tried({ maxUses: '1e3' })).toEqual({ maxUses: ['plan_coupon_max_uses'] });
  });

  it('saves a change once, and refuses the version read before it', async () => {
    const flat = await couponByCode('FLAT500');
    const saved = await answered(
      as.catalog('PUT', `/admin/coupons/${flat.id}`, {
        ...couponForm('FLAT500', { kind: 'amount', value: '400', maxUses: '50' }),
        version: flat.version,
      }),
      200,
      planCouponSchema,
    );
    expect(saved).toMatchObject({ value: '400.00', maxUses: 50, version: flat.version + 1 });
    // The days were emptied: active from now
    expect(saved.status).toBe('active');
    const problem = await refused(
      as.catalog('PUT', `/admin/coupons/${flat.id}`, {
        ...couponForm('FLAT500', { kind: 'amount', value: '300' }),
        version: flat.version,
      }),
      409,
    );
    expect(problem.code).toBe('version_conflict');
  });

  it('archives and restores, once each', async () => {
    const eid = await couponByCode('EID2026');
    const archive = (version: number) =>
      as.catalog('POST', `/admin/coupons/${eid.id}/archive`, { version });
    const restore = (version: number) =>
      as.catalog('POST', `/admin/coupons/${eid.id}/restore`, { version });

    const archived = await answered(archive(eid.version), 200, planCouponSchema);
    expect(archived.status).toBe('archived');
    const current = await answered(as.finance('GET', '/admin/coupons'), 200, planCouponPageSchema);
    expect(current.items.map((item) => item.code)).not.toContain('EID2026');
    const old = await answered(
      as.finance('GET', '/admin/coupons?view=archived'),
      200,
      planCouponPageSchema,
    );
    expect(old.items.map((item) => item.code)).toEqual(['EID2026']);
    expect((await refused(archive(archived.version), 409)).code).toBe('plan_coupon_archived');

    const back = await answered(restore(archived.version), 200, planCouponSchema);
    // Taken again from its days and uses, as they are: its last day was yesterday
    expect(back.status).toBe('ended');
    expect((await refused(restore(back.version), 409)).code).toBe('plan_coupon_not_archived');

    const history = await answered(
      as.finance('GET', `/admin/audit-logs?entityType=plan_coupon&entityId=${eid.id}`),
      200,
      platformAuditPageSchema,
    );
    expect(history.items.map((item) => item.action)).toEqual([
      'plan_coupon.restored',
      'plan_coupon.archived',
      'plan_coupon.created',
    ]);
  });

  it('finds a part of the code, in any case', async () => {
    const codes = async (search: string) =>
      (
        await answered(
          as.finance('GET', `/admin/coupons?search=${search}`),
          200,
          planCouponPageSchema,
        )
      ).items.map((item) => item.code);
    expect(await codes('aunch')).toEqual(['LAUNCH10']);
    expect(await codes('10')).toEqual(['PARTNER100', 'LAUNCH10']);
  });
});

describe('a bank transfer (D6)', () => {
  let sylhetPayment: ConsolePayment;

  it('is quoted by the checkout’s own rules', async () => {
    // Sylhet's days ended: Growth again starts now, with LAUNCH10's 10% off
    const quote = await quoteOf('sylhet-tea', {
      planCode: 'growth',
      interval: 'month',
      couponCode: 'launch10',
    });
    expect(quote).toMatchObject({
      release: release.number,
      coupon: { code: 'LAUNCH10' },
      couponProblem: null,
    });
    // Nothing to take off: the old days have ended
    expect(Number(quote.credit)).toBe(0);
    expect(Number(quote.total)).toBe(2250);
  });

  it('is recorded paid, with a receipt number, and its days start', async () => {
    const choice = { planCode: 'growth', interval: 'month', couponCode: 'LAUNCH10' } as const;
    const quote = await quoteOf('sylhet-tea', choice);
    sylhetPayment = await answered(
      record('sylhet-tea', {
        ...choice,
        total: quote.total,
        receivedOn: dayBefore(2),
        bankReference: '  DBBL-FT-2611300042  ',
        note: 'Paid from the estate’s Sylhet branch account',
      }),
      201,
      consolePaymentSchema,
    );
    expect(sylhetPayment).toMatchObject({
      status: 'paid',
      method: 'bank_transfer',
      workspace: { id: ids['sylhet-tea'], name: 'Sylhet Tea Estate', subdomain: 'sylhet-tea' },
      plan: { code: 'growth' },
      couponCode: 'LAUNCH10',
      total: quote.total,
      receipt: { number: receiptNo(1), download: null },
      // No member started it
      createdBy: null,
      gateway: null,
      bankTransfer: {
        receivedOn: dayBefore(2),
        reference: 'DBBL-FT-2611300042',
        recordedBy: { fullName: 'Jamil Hossain' },
      },
      notes: [
        {
          text: 'Paid from the estate’s Sylhet branch account',
          by: { fullName: 'Jamil Hossain' },
        },
      ],
    });
    expect(sylhetPayment.appliedAt).not.toBeNull();
    const [subscription] = await sql<
      { period_kind: string; plan_code: string; access_ends_at: Date }[]
    >`SELECT * FROM tenant_subscriptions WHERE tenant_id = ${ids['sylhet-tea'] ?? ''}`;
    expect(subscription).toMatchObject({ period_kind: 'paid', plan_code: 'growth' });
    expect(subscription?.access_ends_at.toISOString()).toBe(sylhetPayment.endsAt);
  });

  it('counts the coupon’s use and locks what it takes off', async () => {
    expect(await couponByCode('LAUNCH10')).toMatchObject({ uses: 1, locked: true });
  });

  it('writes both logs and the receipt’s outbox event', async () => {
    const tenantId = ids['sylhet-tea'] ?? '';
    // The platform's: who typed it
    const history = await answered(
      as.finance('GET', `/admin/workspaces/${tenantId}/history`),
      200,
      platformAuditPageSchema,
    );
    expect(history.items[0]).toMatchObject({
      action: 'subscription_payment.recorded',
      entityId: sylhetPayment.id,
      workspaceId: tenantId,
      actor: { fullName: 'Jamil Hossain' },
      changes: {
        receiptNo: { from: null, to: receiptNo(1) },
        bankReference: { from: null, to: 'DBBL-FT-2611300042' },
      },
    });
    // The workspace's own: the money it paid, with no member as its actor (24b's paid row)
    const audit = await sql<{ actor_user_id: string | null }[]>`
      SELECT actor_user_id FROM audit_logs
      WHERE tenant_id = ${tenantId} AND action = 'subscription_payment.paid'
        AND entity_id = ${sylhetPayment.id}`;
    expect(audit).toEqual([{ actor_user_id: null }]);
    // The worker draws the receipt and emails it from this event
    const events = await sql`
      SELECT 1 FROM outbox_events WHERE tenant_id = ${tenantId}
        AND type = 'billing.payment_paid' AND payload->>'paymentId' = ${sylhetPayment.id}`;
    expect(events).toHaveLength(1);
  });

  it('prices a "Talk to us" plan by the price Finance typed, with no price row (D26)', async () => {
    // Padma is read only: Enterprise starts now, at the ৳9,000 a month agreed on the phone
    const choice = { planCode: 'enterprise', interval: 'month', customPrice: '9000' } as const;
    const quote = await quoteOf('padma-foods', choice);
    expect(Number(quote.total)).toBe(9000);
    // The last day a transfer may have arrived on, 90 days ago
    const payment = await answered(
      record('padma-foods', {
        ...choice,
        total: quote.total,
        receivedOn: dayBefore(90),
        bankReference: 'BRAC-0091-77',
      }),
      201,
      consolePaymentSchema,
    );
    expect(payment).toMatchObject({ plan: { code: 'enterprise' }, notes: [] });
    expect(payment.receipt?.number).toBe(receiptNo(2));
    const [row] = await sql<{ plan_price_id: string | null }[]>`
      SELECT plan_price_id FROM subscription_payments WHERE id = ${payment.id}`;
    expect(row).toEqual({ plan_price_id: null });
    const [subscription] = await sql<
      { plan_code: string; plan_price_id: string | null; plan_rank: string; period_kind: string }[]
    >`
      SELECT plan_code, plan_price_id, plan_rank, period_kind FROM tenant_subscriptions
      WHERE tenant_id = ${ids['padma-foods'] ?? ''}`;
    expect(subscription).toEqual({
      plan_code: 'enterprise',
      plan_price_id: null,
      // Its monthly rank is the typed price (24b's change rules compare by it)
      plan_rank: '9000.0000',
      period_kind: 'paid',
    });
  });

  it('refuses a typed price on a priced plan, and none on a "Talk to us" plan', async () => {
    const typed = await refused(
      bankQuote('meghna', { planCode: 'growth', interval: 'month', customPrice: '2000' }),
      422,
    );
    expect(typed).toMatchObject({
      code: 'console_custom_price_not_allowed',
      fieldErrors: { customPrice: ['console_custom_price_not_allowed'] },
    });
    const none = await refused(
      bankQuote('meghna', { planCode: 'enterprise', interval: 'month' }),
      422,
    );
    expect(none).toMatchObject({
      code: 'console_custom_price_required',
      fieldErrors: { customPrice: ['console_custom_price_required'] },
    });
    for (const customPrice of ['0', '0.00', '12.345', '-5']) {
      const bad = await refused(
        bankQuote('meghna', { planCode: 'enterprise', interval: 'month', customPrice }),
        400,
      );
      expect(bad.fieldErrors, customPrice).toEqual({
        customPrice: ['console_custom_price_format'],
      });
    }
  });

  it('refuses a day outside the last 90, a total that changed, and ৳0', async () => {
    const choice = { planCode: 'growth', interval: 'month' } as const;
    const quote = await quoteOf('meghna', choice);
    const body = { ...choice, total: quote.total, bankReference: 'CITY-55-0001' };
    for (const receivedOn of [dayAfter(1), dayBefore(91)]) {
      const problem = await refused(record('meghna', { ...body, receivedOn }), 422);
      expect(problem, receivedOn).toMatchObject({
        code: 'console_received_on_range',
        params: { days: 90 },
        fieldErrors: { receivedOn: ['console_received_on_range'] },
      });
    }
    const changed = await refused(
      record('meghna', { ...body, total: '2000.00', receivedOn: today() }),
      409,
    );
    expect(changed.code).toBe('billing_quote_changed');
    // PARTNER100 makes the period free: nothing to transfer (D21)
    const free = { ...choice, couponCode: 'PARTNER100' };
    const zero = await quoteOf('meghna', free);
    expect(Number(zero.total)).toBe(0);
    const zeroProblem = await refused(
      record('meghna', { ...free, total: zero.total, receivedOn: today(), bankReference: 'X-100' }),
      422,
    );
    expect(zeroProblem.code).toBe('console_bank_transfer_zero');
    // Nothing was written for Meghna
    const written = await sql`
      SELECT 1 FROM subscription_payments WHERE tenant_id = ${ids.meghna ?? ''}`;
    expect(written).toHaveLength(0);
  });

  it('answers 404 for a workspace that is not there', async () => {
    const choice = { planCode: 'growth', interval: 'month' } as const;
    await refused(bankQuote(randomUUID(), choice), 404);
    await refused(
      record(randomUUID(), {
        ...choice,
        total: '2500.00',
        receivedOn: today(),
        bankReference: 'DBBL-1',
      }),
      404,
    );
  });
});

describe('the payments (D8)', () => {
  let started: BillingCheckout;
  let other: BillingCheckout;

  it('lists every workspace’s payments, newest first', async () => {
    // Farhana starts paying for Growth in the app with WELCOME5, and stays on the gateway's page.
    // Rubel starts one too
    await coupon(couponForm('WELCOME5', { value: '5' }));
    started = await startTry(farhana, {
      planCode: 'growth',
      interval: 'month',
      couponCode: 'WELCOME5',
    });
    other = await startTry(rubel, { planCode: 'starter', interval: 'year' });
    const items = await listOf('');
    expect(items.map((item) => [item.workspace.subdomain, item.method, item.status])).toEqual([
      ['jamuna', 'sslcommerz', 'started'],
      ['rahman', 'sslcommerz', 'started'],
      ['padma-foods', 'bank_transfer', 'paid'],
      ['sylhet-tea', 'bank_transfer', 'paid'],
    ]);
    // The list pages by the database's own order
    const first = await answered(
      as.support('GET', '/admin/payments?limit=3'),
      200,
      consolePaymentPageSchema,
    );
    const rest = await answered(
      as.support(
        'GET',
        `/admin/payments?limit=3&cursor=${encodeURIComponent(first.nextCursor ?? '')}`,
      ),
      200,
      consolePaymentPageSchema,
    );
    expect([...first.items, ...rest.items].map((item) => item.id)).toEqual(
      items.map((item) => item.id),
    );
    expect(rest.nextCursor).toBeNull();
  });

  it('filters by method, status, workspace and search', async () => {
    const slugs = async (query: string) =>
      (await listOf(query)).map((item) => item.workspace.subdomain);
    expect(await slugs('&method=bank_transfer')).toEqual(['padma-foods', 'sylhet-tea']);
    expect(await slugs('&status=started')).toEqual(['jamuna', 'rahman']);
    expect(await slugs(`&tenantId=${ids.rahman ?? ''}`)).toEqual(['rahman']);
    // A receipt number, a part of a transaction id, a bank reference, a workspace's name
    expect(await slugs(`&search=${receiptNo(2)}`)).toEqual(['padma-foods']);
    const tranId = new URL(started.url ?? 'http://x').searchParams.get('tranId') ?? '';
    expect(await slugs(`&search=${tranId.slice(2, 14)}`)).toEqual(['rahman']);
    expect(await slugs('&search=dbbl-ft')).toEqual(['sylhet-tea']);
    expect(await slugs('&search=Jamuna%20Elec')).toEqual(['jamuna']);
    expect(await slugs('&search=nothing-like-this')).toEqual([]);
  });

  it('totals the paid payments over the whole list, every method in its cell', async () => {
    const summary = await summaryOf('');
    const bank = sumMoney((await listOf('&method=bank_transfer')).map((item) => item.total));
    expect(summary).toEqual({
      paidTotal: bank,
      paidCount: 2,
      byMethod: [
        { method: 'sslcommerz', total: '0', count: 0 },
        { method: 'none', total: '0', count: 0 },
        { method: 'bank_transfer', total: expect.any(String) as unknown, count: 2 },
      ],
    });
    expect(Number(summary.byMethod[2]?.total)).toBe(Number(bank));
    // The started tries are not money
    expect((await summaryOf(`tenantId=${ids.rahman ?? ''}`)).paidCount).toBe(0);
  });

  it('shows a try as the gateway knows it', async () => {
    const payment = await paymentOf(started.payment.id);
    const tranId = new URL(started.url ?? 'http://x').searchParams.get('tranId');
    expect(payment).toMatchObject({
      status: 'started',
      couponCode: 'WELCOME5',
      createdBy: { name: 'Farhana Rahman' },
      gateway: { tranId, valId: null, bankTranId: null, storeAmount: null, fee: null },
      bankTransfer: null,
      receipt: null,
    });
  });

  it('locks a coupon a started try names, while its days and uses still change (D25)', async () => {
    const welcome = await couponByCode('WELCOME5');
    // Nobody paid with it yet, but that try's page and receipt would say 5%
    expect(welcome).toMatchObject({ uses: 0, locked: true });
    const locked = await refused(
      as.catalog('PUT', `/admin/coupons/${welcome.id}`, {
        ...couponForm('WELCOME5', { value: '15' }),
        version: welcome.version,
      }),
      409,
    );
    expect(locked.code).toBe('plan_coupon_locked');
    const renamed = await refused(
      as.catalog('PUT', `/admin/coupons/${welcome.id}`, {
        ...couponForm('WELCOME05', { value: '5' }),
        version: welcome.version,
      }),
      409,
    );
    expect(renamed.code).toBe('plan_coupon_locked');
    // "5" and "5.0000" are the same value: no change to what it takes off
    const saved = await answered(
      as.catalog('PUT', `/admin/coupons/${welcome.id}`, {
        ...couponForm('WELCOME5', {
          value: '5',
          lastDay: dayAfter(60),
          maxUses: '500',
          planCodes: ['growth', 'starter'],
        }),
        version: welcome.version,
      }),
      200,
      planCouponSchema,
    );
    expect(saved).toMatchObject({
      lastDay: dayAfter(60),
      maxUses: 500,
      planCodes: ['growth', 'starter'],
    });
  });

  it('checks a started try with SSLCommerz and records its money', async () => {
    const gateway = app.get<PaymentGateway>(PAYMENT_GATEWAY);
    const tranId = new URL(started.url ?? 'http://x').searchParams.get('tranId') ?? '';
    const total = started.payment.total;
    // SSLCommerz's answer by our tran_id: paid, with its fee kept (the fake gateway itself knows
    // no payment by its tran_id, so the test answers for it once)
    const find = vi.spyOn(gateway, 'find').mockResolvedValueOnce({
      kind: 'paid',
      tranId,
      valId: '2612031230001AbCdEfGh',
      amount: total,
      currency: 'BDT',
      storeAmount: subtractMoney(total, '59.38'),
      cardType: 'BKASH-BKash',
      bankTranId: '2612031230AB',
    });
    const payment = await answered(
      as.support('POST', `/admin/payments/${started.payment.id}/check`),
      200,
      consolePaymentSchema,
    );
    expect(find).toHaveBeenCalledWith(expect.objectContaining({ storeId: 'omnivo_test' }), tranId);
    find.mockRestore();
    expect(payment).toMatchObject({
      status: 'paid',
      paidWith: 'BKASH-BKash',
      receipt: { number: receiptNo(3) },
      gateway: { tranId, valId: '2612031230001AbCdEfGh', bankTranId: '2612031230AB' },
    });
    expect(Number(payment.gateway?.fee)).toBe(59.38);
    // Now WELCOME5 has its first use, and the totals count the gateway's money
    expect((await couponByCode('WELCOME5')).uses).toBe(1);
    expect((await summaryOf('method=sslcommerz')).paidCount).toBe(1);
  });

  it('never asks the gateway about a payment that is not started', async () => {
    const find = vi.spyOn(app.get<PaymentGateway>(PAYMENT_GATEWAY), 'find');
    const payment = await answered(
      as.support('POST', `/admin/payments/${started.payment.id}/check`),
      200,
      consolePaymentSchema,
    );
    expect(payment.status).toBe('paid');
    expect(find).not.toHaveBeenCalled();
    find.mockRestore();
  });

  it('keeps a try started when the gateway knows nothing, and 503 with no store', async () => {
    const payment = await answered(
      as.support('POST', `/admin/payments/${other.payment.id}/check`),
      200,
      consolePaymentSchema,
    );
    expect(payment.status).toBe('started');
    // A server with no store of Omnivo's own can't ask SSLCommerz
    const offline = await refused(
      sender(storeless, await staffTokenOf('sumi@omnivosoft.com'))(
        'POST',
        `/admin/payments/${other.payment.id}/check`,
      ),
      503,
    );
    expect(offline.code).toBe('billing_payments_off');
    await refused(as.support('POST', `/admin/payments/${randomUUID()}/check`), 404);
  });

  it('adds notes, oldest first, and logs each for the workspace (D7)', async () => {
    const id = other.payment.id;
    const add = (text: string) => as.finance('POST', `/admin/payments/${id}/notes`, { text });
    await answered(add('Owner says the bKash app closed'), 201, consolePaymentSchema);
    const payment = await answered(
      add('  Asked them to try again tomorrow  '),
      201,
      consolePaymentSchema,
    );
    expect(payment.notes.map((note) => [note.text, note.by?.fullName])).toEqual([
      ['Owner says the bKash app closed', 'Jamil Hossain'],
      ['Asked them to try again tomorrow', 'Jamil Hossain'],
    ]);
    const short = await refused(add('ok'), 400);
    expect(Object.keys(short.fieldErrors ?? {})).toEqual(['text']);
    await refused(
      as.finance('POST', `/admin/payments/${randomUUID()}/notes`, { text: 'Lost' }),
      404,
    );

    const history = await answered(
      as.finance('GET', `/admin/workspaces/${ids.jamuna ?? ''}/history`),
      200,
      platformAuditPageSchema,
    );
    expect(history.items.map((item) => [item.action, item.entityId, item.changes])).toEqual([
      [
        'subscription_payment.noted',
        id,
        { note: { from: null, to: 'Asked them to try again tomorrow' } },
      ],
      [
        'subscription_payment.noted',
        id,
        { note: { from: null, to: 'Owner says the bKash app closed' } },
      ],
    ]);
  });

  it('counts the days in Omnivo’s time zone, both included', async () => {
    // Sylhet's transfer was made at the last moment of yesterday in Dhaka, Padma's at the first
    // moment of today. created_at never changes (0097's guard), so the test moves them with the
    // triggers off, for this transaction only
    const midnight = platformDayStart(today());
    await sql.begin(async (tx) => {
      await tx`SET LOCAL session_replication_role = replica`;
      await tx`UPDATE subscription_payments SET created_at = ${new Date(midnight.getTime() - 1)}
        WHERE tenant_id = ${ids['sylhet-tea'] ?? ''}`;
      await tx`UPDATE subscription_payments SET created_at = ${midnight}
        WHERE tenant_id = ${ids['padma-foods'] ?? ''}`;
    });
    const slugs = async (query: string) =>
      (await listOf(`&method=bank_transfer${query}`)).map((item) => item.workspace.subdomain);
    const yesterday = dayBefore(1);
    expect(await slugs(`&from=${today()}`)).toEqual(['padma-foods']);
    expect(await slugs(`&to=${yesterday}`)).toEqual(['sylhet-tea']);
    expect(await slugs(`&from=${yesterday}&to=${yesterday}`)).toEqual(['sylhet-tea']);
    expect(await slugs(`&from=${yesterday}&to=${today()}`)).toEqual(['padma-foods', 'sylhet-tea']);
    expect((await summaryOf(`from=${today()}&method=bank_transfer`)).paidCount).toBe(1);
    const order = await refused(
      as.support('GET', `/admin/payments?from=${today()}&to=${yesterday}`),
      400,
    );
    expect(order.fieldErrors).toEqual({ to: ['console_dates_order'] });
  });
});

// A second token for a person already on the team, for the server with no store: both servers
// sign with the same JWT_SECRET, so either accepts it
async function staffTokenOf(email: string): Promise<string> {
  const [user] = await sql<{ id: string }[]>`SELECT id FROM users WHERE email = ${email}`;
  if (!user) throw new Error(`no user ${email}`);
  const signed = await storeless
    .get<Auth>(AUTH)
    .signStaffToken({ userId: user.id, sessionId: randomUUID() });
  return signed.token;
}
