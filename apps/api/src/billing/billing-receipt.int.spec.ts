import type { INestApplicationContext } from '@nestjs/common';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import {
  billingCheckoutSchema,
  billingQuoteSchema,
  fakeValId,
  meResponseSchema,
  planSnapshotSchema,
  type SubscriptionPayment,
  subscriptionPaymentSchema,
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
  startStorage,
  type TestMail,
  type TestPostgres,
  type TestRedis,
  type TestStorage,
} from '../testing/containers.js';
import { bearer, type SignedIn, signUp } from '../testing/http.js';
import { attachmentOf, lastMailTo, type Mail } from '../testing/mailpit.js';
import { joinWithoutRoles } from '../testing/workspace.js';

// Step 24b (B7): the receipt of a paid payment, with the real worker, a real MinIO and a real
// Mailpit. The worker draws the PDF once and stores it; the payment's answer then has a link to
// it; the payer and every owner get it by email, each in their own language, with the same PDF
// attached. Paying itself is tested in billing-payments.int.spec.ts.

let pg: TestPostgres;
let redis: TestRedis;
let storage: TestStorage;
let mail: TestMail;
let app: NestFastifyApplication;
let worker: INestApplicationContext;
let sql: postgres.Sql;
// Farhana owns Rahman Garments and pays. Jamal is a second owner who reads Bangla; Karim is a
// member with no role
let farhana: SignedIn;

const mailboxCountSchema = z.object({ messages_count: z.number().int() });

// How many emails Mailpit has that match a search ("to:…", "subject:…")
async function mailCount(query: string): Promise<number> {
  const res = await fetch(`${mail.apiUrl}/api/v1/search?query=${encodeURIComponent(query)}`);
  return mailboxCountSchema.parse(await res.json()).messages_count;
}

function send(method: 'GET' | 'POST', url: string, payload?: object) {
  return app.inject({
    method,
    url,
    headers: bearer(farhana.accessToken),
    ...(payload && { payload }),
  });
}

async function paymentOf(id: string): Promise<SubscriptionPayment> {
  const res = await send('GET', `/billing/payments/${id}`);
  expect(res.statusCode, res.body).toBe(200);
  return subscriptionPaymentSchema.parse(res.json());
}

// A month of Growth, paid on the fake gateway's page
async function payForGrowth(): Promise<string> {
  const choice = { planCode: 'growth', interval: 'month', addons: [] };
  const quote = billingQuoteSchema.parse((await send('POST', '/billing/quote', choice)).json());
  const res = await send('POST', '/billing/checkout', { ...choice, total: quote.total });
  expect(res.statusCode, res.body).toBe(201);
  const checkout = billingCheckoutSchema.parse(res.json());
  const tranId = new URL(checkout.url ?? 'http://x').searchParams.get('tranId') ?? '';
  const back = await app.inject({
    method: 'POST',
    url: '/public/v1/billing/sslcommerz/return',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    payload: new URLSearchParams({
      tran_id: tranId,
      val_id: fakeValId(tranId, { outcome: 'paid', amount: quote.total }),
    }).toString(),
  });
  expect(back.statusCode, back.body).toBe(303);
  return checkout.payment.id;
}

// Makes a person an owner of Rahman Garments too: a membership and the workspace's owner role,
// as the invitation (step 7) would, written as the superuser
async function makeOwner(email: string): Promise<void> {
  await joinWithoutRoles(pg.superuserUrl, { email, workspace: 'rahman-garments' });
  await sql`
    INSERT INTO membership_roles (id, tenant_id, membership_id, role_id)
    SELECT gen_random_uuid(), m.tenant_id, m.id, r.id
    FROM memberships m
    JOIN tenants t ON t.id = m.tenant_id AND t.slug = 'rahman-garments'
    JOIN users u ON u.id = m.user_id AND u.email = ${email}
    JOIN roles r ON r.tenant_id = m.tenant_id AND r.kind = 'owner'`;
}

beforeAll(async () => {
  [pg, redis, storage, mail] = await Promise.all([
    startPostgres(),
    startRedis(),
    startStorage(),
    startMail(),
  ]);
  const config = testConfig({
    databaseUrl: pg.appUrl,
    redisUrl: redis.url,
    storageUrl: storage.url,
  });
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
  worker = await createTestWorker(
    testWorkerConfig({
      databaseUrl: pg.appUrl,
      workerDatabaseUrl: pg.workerUrl,
      redisUrl: redis.url,
      mailUrl: mail.smtpUrl,
      storageUrl: storage.url,
    }),
  );
  sql = postgres(pg.superuserUrl, { max: 2, onnotice: () => undefined });

  // One plan for sale, with its Bangla name (the Bangla email names it)
  const [product] = await sql<{ id: string }[]>`
    INSERT INTO plan_products (id, code, type, name_en, name_bn, audience_en, sort_order)
    VALUES (gen_random_uuid(), 'growth', 'plan', 'Growth', 'গ্রোথ', 'For a growing firm', 1)
    RETURNING id`;
  const [price] = await sql<{ id: string }[]>`
    INSERT INTO plan_prices (id, product_id, interval, amount)
    VALUES (gen_random_uuid(), ${product?.id ?? ''}, 'month', 2500)
    RETURNING id`;
  const snapshot = planSnapshotSchema.parse({
    format: 1,
    products: [
      {
        id: product?.id,
        code: 'growth',
        type: 'plan',
        name: { en: 'Growth', bn: 'গ্রোথ' },
        audience: { en: 'For a growing firm', bn: null },
        bullets: [],
        badge: null,
        highlight: false,
        showOnWebsite: true,
        contactSales: false,
        prices: [{ id: price?.id, interval: 'month', currency: 'BDT', amount: '2500.0000' }],
        entitlements: [{ key: 'limit.users', limit: 5 }],
      },
    ],
  });
  await sql`
    INSERT INTO plan_releases (id, number, snapshot)
    VALUES (gen_random_uuid(), 1, ${sql.json(snapshot)})`;

  farhana = await signUp(app, {
    companyName: 'Rahman Garments Ltd.',
    workspaceSlug: 'rahman-garments',
    fullName: 'Farhana Rahman',
    email: 'farhana@rahmangarments.com',
    password: 'Gazipur-knit-2026',
  });
  // Jamal and Karim have their own workspaces first (a sign-up makes the account)
  await signUp(app, {
    companyName: 'Jamal Knitwear',
    workspaceSlug: 'jamal-knitwear',
    fullName: 'Jamal Uddin',
    email: 'jamal@rahmangarments.com',
    password: 'Ashulia-knit-2026',
  });
  await signUp(app, {
    companyName: 'Karim Pharma',
    workspaceSlug: 'karim-pharma',
    fullName: 'Abdul Karim',
    email: 'karim@karimpharma.com.bd',
    password: 'Mirpur-pharma-2026',
  });
  await makeOwner('jamal@rahmangarments.com');
  await sql`UPDATE users SET language = 'bn' WHERE email = 'jamal@rahmangarments.com'`;
  await joinWithoutRoles(pg.superuserUrl, {
    email: 'karim@karimpharma.com.bd',
    workspace: 'rahman-garments',
  });
}, 240_000);

afterAll(async () => {
  await worker.close();
  await app.close();
  await sql.end();
  await Promise.all([
    pg.container.stop(),
    redis.container.stop(),
    storage.container.stop(),
    mail.container.stop(),
  ]);
});

describe('the receipt', () => {
  let paymentId: string;
  let receiptNo: string;
  let stored: Buffer;
  let english: Mail;

  it('is drawn and stored by the worker, and the payment links to it', async () => {
    paymentId = await payForGrowth();
    const paid = await eventually(async () => {
      const payment = await paymentOf(paymentId);
      expect(payment.receipt?.download).not.toBeNull();
      return payment;
    }, 15_000);
    receiptNo = paid.receipt?.number ?? '';
    expect(receiptNo).toMatch(/^OMN-\d{4}-\d{2}-00001$/);

    // A signed link that works for a while, to the PDF itself
    const download = paid.receipt?.download;
    expect(Date.parse(download?.expiresAt ?? '')).toBeGreaterThan(Date.now());
    const res = await fetch(download?.url ?? '');
    expect(res.status).toBe(200);
    stored = Buffer.from(await res.arrayBuffer());
    expect(stored.subarray(0, 5).toString()).toBe('%PDF-');

    // Under the workspace's own folder in storage, named by the payment
    const tenantId = meResponseSchema.parse((await send('GET', '/auth/me')).json()).tenant.id;
    const [row] = await sql<{ receipt_file_key: string | null }[]>`
      SELECT receipt_file_key FROM subscription_payments WHERE id = ${paymentId}`;
    expect(row?.receipt_file_key).toBe(`tenants/${tenantId}/billing/receipts/${paymentId}.pdf`);
  });

  it('is emailed to the payer with the same PDF attached', async () => {
    english = await eventually(
      () =>
        lastMailTo(
          mail.apiUrl,
          'farhana@rahmangarments.com',
          `Receipt ${receiptNo} for Rahman Garments Ltd.`,
        ),
      15_000,
    );
    // One attachment, named by the receipt (its part id is Mailpit's own)
    expect(
      english.attachments.map(({ fileName, contentType }) => ({ fileName, contentType })),
    ).toEqual([{ fileName: `${receiptNo}.pdf`, contentType: 'application/pdf' }]);
    const attached = await attachmentOf(mail.apiUrl, english, english.attachments[0]?.partId ?? '');
    expect(Buffer.compare(Buffer.from(attached), stored)).toBe(0);
    expect(english.text).toContain('http://localhost:5173/billing');
  });

  it('is emailed to every owner in their own language, and to nobody else', async () => {
    // Jamal reads Bangla: an email of its own, with the same stored PDF
    const bangla = await eventually(
      () =>
        lastMailTo(
          mail.apiUrl,
          'jamal@rahmangarments.com',
          `Rahman Garments Ltd.-এর রিসিট ${receiptNo}`,
        ),
      15_000,
    );
    expect(bangla.id).not.toBe(english.id);
    const attached = await attachmentOf(mail.apiUrl, bangla, bangla.attachments[0]?.partId ?? '');
    expect(Buffer.compare(Buffer.from(attached), stored)).toBe(0);
    // Farhana's email went to her alone: one email per language (decision 66)
    expect(await mailCount(`subject:"${receiptNo}"`)).toBe(2);
    // Karim is a member with no role: the receipt is the owners' business
    expect(await mailCount(`to:karim@karimpharma.com.bd subject:"${receiptNo}"`)).toBe(0);
  });

  it('is drawn and emailed once, even when its event comes again', async () => {
    // The outbox delivers at least once: the same event a second time
    await sql`
      INSERT INTO outbox_events (id, tenant_id, type, payload)
      SELECT gen_random_uuid(), tenant_id, 'billing.payment_paid',
             ${sql.json({ paymentId })}
      FROM subscription_payments WHERE id = ${paymentId}`;
    // The worker took it (its row is published) …
    await eventually(async () => {
      const waiting = await sql`
        SELECT 1 FROM outbox_events WHERE type = 'billing.payment_paid' AND published_at IS NULL`;
      expect(waiting).toHaveLength(0);
    }, 15_000);
    // … and a moment later still no second email, and the same file
    await new Promise((resolve) => setTimeout(resolve, 1_500));
    expect(await mailCount(`subject:"${receiptNo}"`)).toBe(2);
    const emails = await sql`
      SELECT 1 FROM outbox_events WHERE type = 'billing.receipt_email'
        AND payload->>'paymentId' = ${paymentId}`;
    expect(emails).toHaveLength(1);
  });
});
