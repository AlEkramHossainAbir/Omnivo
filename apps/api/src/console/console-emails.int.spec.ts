import { setTimeout as sleep } from 'node:timers/promises';

import type { INestApplicationContext } from '@nestjs/common';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import {
  billingQuoteSchema,
  consolePaymentSchema,
  consoleWorkspaceSchema,
  GRACE_DAYS,
  memberPageSchema,
  platformDayOf,
  platformDayStart,
  roleSchema,
} from '@omnivo/contracts';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { z } from 'zod';

import { SubscriptionReminders } from '../billing/subscription-reminders.js';
import type { WithTenant } from '../common/tenant/with-tenant.js';
import { WITH_TENANT } from '../infra/tokens.js';
import { PlatformDb } from '../platform/platform-db.js';
import { formatIsoDate } from '../reports/export/format.js';
import {
  createTestApp,
  createTestWorker,
  eventually,
  testConfig,
  testWorkerConfig,
} from '../testing/app.js';
import { everythingWith, setPlan } from '../testing/billing.js';
import {
  answered,
  makeOwner,
  publishTestRelease,
  type Send,
  sender,
  staffMember,
  testPlanOf,
} from '../testing/console.js';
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
import { lastMailTo } from '../testing/mailpit.js';
import { tenantIdOf } from '../testing/storefront.js';
import { joinWithoutRoles } from '../testing/workspace.js';

// Step 24d (D6, D10): the emails, with the real worker, a real MinIO and a real Mailpit: the
// reminders before the days end and in the grace (the hourly job queues them once, the worker
// sends one email per person who manages the plan, in that person's language), and the receipt of
// a bank transfer Finance typed in (24b's receipt, to the owners only).
//
// The job is run with a clock of the test's own (run(now)). Every period here ends 10 days ahead
// of the real clock, so the worker's own hourly sweeps, which run on the real clock, never touch
// them. The tests run in order and build on each other.

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

let pg: TestPostgres;
let redis: TestRedis;
let storage: TestStorage;
let mail: TestMail;
let app: NestFastifyApplication;
let worker: INestApplicationContext;
let sql: postgres.Sql;
let reminders: SubscriptionReminders;
let finance: Send;
let support: Send;
let farhana: SignedIn;
const ids: Record<string, string> = {};

// The end of the trial and of Sylhet's paid days: 12:00 in Dhaka, 10 days from today
const ENDS = new Date(
  platformDayStart(platformDayOf(new Date(Date.now() + 10 * DAY_MS))).getTime() + 12 * HOUR_MS,
);

// 10:00 in Dhaka, `days` days before an end at 12:00: the first hourly run of that day
function morningBefore(end: Date, days: number): Date {
  return new Date(end.getTime() - days * DAY_MS - 2 * HOUR_MS);
}

const dayOf = (at: Date, language: 'en' | 'bn' = 'en') =>
  formatIsoDate(platformDayOf(at), language);

const mailboxCountSchema = z.object({ messages_count: z.number().int() });

// How many emails Mailpit has that match a search ("to:…", "subject:…")
async function mailCount(query: string): Promise<number> {
  const res = await fetch(`${mail.apiUrl}/api/v1/search?query=${encodeURIComponent(query)}`);
  return mailboxCountSchema.parse(await res.json()).messages_count;
}

// The reminder events not yet taken by the worker's relay
async function waitForRelay(): Promise<void> {
  await eventually(async () => {
    const waiting = await sql`
      SELECT 1 FROM outbox_events WHERE type = 'billing.reminder_email' AND published_at IS NULL`;
    expect(waiting).toHaveLength(0);
  }, 15_000);
}

// An account in a language, with no workspace of its own
async function account(email: string, fullName: string, language: 'en' | 'bn'): Promise<void> {
  await sql`INSERT INTO users (id, email, full_name, language)
    VALUES (gen_random_uuid(), ${email}, ${fullName}, ${language})`;
}

// Farhana gives a member a role of exactly this permission, in the ERP's own Team page
async function giveBillingRole(email: string): Promise<void> {
  const send = (method: 'GET' | 'POST' | 'PUT', url: string, payload?: object) =>
    app.inject({
      method,
      url,
      headers: bearer(farhana.accessToken),
      ...(payload && { payload }),
    });
  const made = await send('POST', '/roles', { name: 'Accounts head', description: '' });
  expect(made.statusCode, made.body).toBe(201);
  const role = roleSchema.parse(made.json());
  const matrix = await send('PUT', '/permission-matrix', {
    roles: [{ id: role.id, version: role.version, permissions: ['core.billing.manage'] }],
  });
  expect(matrix.statusCode, matrix.body).toBe(200);
  const { items } = memberPageSchema.parse((await send('GET', '/members')).json());
  const found = items.find((item) => item.email === email);
  if (found === undefined) throw new Error(`${email} is not a member`);
  const assigned = await send('PUT', `/members/${found.membershipId}/roles`, {
    roleIds: [role.id],
    version: found.version,
  });
  expect(assigned.statusCode, assigned.body).toBe(200);
}

beforeAll(async () => {
  [pg, redis, storage, mail] = await Promise.all([
    startPostgres(),
    startRedis(),
    startStorage(),
    startMail(),
  ]);
  app = await createTestApp(
    testConfig({ databaseUrl: pg.appUrl, redisUrl: redis.url, storageUrl: storage.url }),
  );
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
  // The job, made with the API's own classes: the same ones the worker provides
  // (worker.module.ts), without waiting an hour for the worker's own run
  reminders = new SubscriptionReminders(app.get(PlatformDb), app.get<WithTenant>(WITH_TENANT));
  // The release has a ৳0 plan: a trial moves to it when it ends (24a)
  const release = await publishTestRelease(sql);
  finance = sender(
    app,
    (
      await staffMember(app, sql, {
        email: 'jamil@omnivosoft.com',
        fullName: 'Jamil Hossain',
        role: 'finance',
      })
    ).token,
  );
  support = sender(
    app,
    (
      await staffMember(app, sql, {
        email: 'sumi@omnivosoft.com',
        fullName: 'Sumi Akter',
        role: 'support',
      })
    ).token,
  );

  for (const [slug, companyName, fullName, email] of [
    ['rahman', 'Rahman Garments', 'Farhana Rahman', 'farhana@rahmangarments.com'],
    ['sylhet-tea', 'Sylhet Tea Estate', 'Ruma Begum', 'ruma@sylhettea.com.bd'],
    ['meghna', 'Meghna Traders', 'Shirin Akter', 'shirin@meghna.com.bd'],
  ] as const) {
    const signedIn = await signUp(app, {
      companyName,
      workspaceSlug: slug,
      fullName,
      email,
      password: 'Gazipur-knit-2026',
    });
    if (slug === 'rahman') farhana = signedIn;
    ids[slug] = await tenantIdOf(sql, slug);
  }
  // Rahman's team: Jamal, a second owner who reads Bangla; Karim, the accounts head who may pay
  // (core.billing.manage); Nusrat, a member with no role
  await account('jamal@rahmangarments.com', 'Jamal Uddin', 'bn');
  await makeOwner(sql, 'jamal@rahmangarments.com', 'rahman');
  for (const [email, fullName] of [
    ['karim@rahmangarments.com', 'Abdul Karim'],
    ['nusrat@rahmangarments.com', 'Nusrat Jahan'],
  ] as const) {
    await account(email, fullName, 'en');
    await joinWithoutRoles(pg.superuserUrl, { email, workspace: 'rahman' });
  }
  await giveBillingRole('karim@rahmangarments.com');

  // Rahman's trial and Sylhet's paid days both end at ENDS; Meghna is on the Free plan
  await setPlan(app, sql, ids['sylhet-tea'] ?? '', {
    kind: 'paid',
    plan: testPlanOf(release, 'growth'),
    entitlements: everythingWith(),
  });
  await sql`
    UPDATE tenant_subscriptions
    SET access_ends_at = ${ENDS}, grace_ends_at = ${new Date(ENDS.getTime() + GRACE_DAYS * DAY_MS)}
    WHERE tenant_id IN ${sql([ids.rahman ?? '', ids['sylhet-tea'] ?? ''])}`;
  await setPlan(app, sql, ids.meghna ?? '', {
    kind: 'free',
    plan: testPlanOf(release, 'free'),
    entitlements: [],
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

describe('the reminders (D10)', () => {
  const trialSubject = (end: Date) => `The trial of Rahman Garments ends on ${dayOf(end)}`;

  it('queues each day’s reminder once, however often the job runs', async () => {
    const now = morningBefore(ENDS, 7);
    // Rahman's trial and Sylhet's paid days, 7 days before they end
    expect(await reminders.run(now)).toBe(2);
    // The same hour again, a second worker, the next hour: the row is there
    expect(await reminders.run(now)).toBe(0);
    expect(await reminders.run(new Date(now.getTime() + HOUR_MS))).toBe(0);
    const rows = await sql<{ tenant_id: string; kind: string; day: number; ends_at: Date }[]>`
      SELECT tenant_id, kind, day, ends_at FROM subscription_reminders ORDER BY tenant_id`;
    expect(rows.map((row) => [row.tenant_id, row.kind, row.day, row.ends_at])).toEqual(
      [
        [ids.rahman, 'before_end', 7, ENDS],
        [ids['sylhet-tea'], 'before_end', 7, ENDS],
      ].toSorted((a, b) => String(a[0]).localeCompare(String(b[0]))),
    );
    // One email event each, in the workspace's own outbox
    const events = await sql`SELECT 1 FROM outbox_events WHERE type = 'billing.reminder_email'`;
    expect(events).toHaveLength(2);
  });

  it('emails everyone who manages the plan, each in their own language', async () => {
    const english = await eventually(
      () => lastMailTo(mail.apiUrl, 'farhana@rahmangarments.com', trialSubject(ENDS)),
      15_000,
    );
    // The release has a Free plan: the trial moves to it
    expect(english.text).toContain(
      `ends on ${dayOf(ENDS)}, in 7 days. After that it moves to the Free plan`,
    );
    expect(english.text).toContain('Choose a plan: http://localhost:5173/billing/plans');
    // Karim may pay (his role), so he is told too, in his own email
    await eventually(
      () => lastMailTo(mail.apiUrl, 'karim@rahmangarments.com', trialSubject(ENDS)),
      15_000,
    );
    const bangla = await eventually(
      () =>
        lastMailTo(
          mail.apiUrl,
          'jamal@rahmangarments.com',
          `Rahman Garments-এর trial ${dayOf(ENDS, 'bn')} তারিখে শেষ হবে`,
        ),
      15_000,
    );
    expect(bangla.text).toContain('(৭ দিন পর)');
    // One email each, none to Nusrat (no role)
    expect(await mailCount(`subject:"ends on ${dayOf(ENDS)}" to:rahmangarments.com`)).toBe(2);
    expect(await mailCount('to:nusrat@rahmangarments.com')).toBe(0);
  });

  it('names the plan of paid days and asks for the next period', async () => {
    const paid = await eventually(
      () =>
        lastMailTo(
          mail.apiUrl,
          'ruma@sylhettea.com.bd',
          `The Business plan of Sylhet Tea Estate ends on ${dayOf(ENDS)}`,
        ),
      15_000,
    );
    expect(paid.text).toContain('Pay for the next period: http://localhost:5173/billing/plans');
  });

  it('drops an email that is no longer true, and never emails the Free plan', async () => {
    // The outbox delivers at least once, and the end may move between the job and the email: an
    // event for an end that is not Rahman's any more, and one for Meghna on the Free plan
    const stale = new Date(ENDS.getTime() - DAY_MS);
    await sql`
      INSERT INTO outbox_events (id, tenant_id, type, payload) VALUES
        (gen_random_uuid(), ${ids.rahman ?? ''}, 'billing.reminder_email',
         ${sql.json({ kind: 'before_end', day: 3, endsAt: stale.toISOString(), toFree: true })}),
        (gen_random_uuid(), ${ids.meghna ?? ''}, 'billing.reminder_email',
         ${sql.json({ kind: 'before_end', day: 1, endsAt: ENDS.toISOString(), toFree: false })})`;
    await waitForRelay();
    // A moment later still nothing new
    await sleep(1_500);
    expect(await mailCount(`subject:"${dayOf(stale)}"`)).toBe(0);
    expect(await mailCount('to:shirin@meghna.com.bd subject:"ends on"')).toBe(0);
    // The job itself never picks the Free plan
    expect(await reminders.run(morningBefore(ENDS, 1))).toBe(2);
    const meghna =
      await sql`SELECT 1 FROM subscription_reminders WHERE tenant_id = ${ids.meghna ?? ''}`;
    expect(meghna).toHaveLength(0);
  });

  it('says on the grace’s last day that it is read only tomorrow', async () => {
    const graceEnds = new Date(ENDS.getTime() + GRACE_DAYS * DAY_MS);
    // Sylhet's paid days ended: its grace. Rahman's trial moves to the Free plan: no grace email
    expect(await reminders.run(morningBefore(graceEnds, 1))).toBe(1);
    const last = await eventually(
      () =>
        lastMailTo(
          mail.apiUrl,
          'ruma@sylhettea.com.bd',
          'Sylhet Tea Estate becomes read only tomorrow',
        ),
      15_000,
    );
    expect(last.text).toContain(`ended on ${dayOf(ENDS)}. On ${dayOf(graceEnds)}, tomorrow`);
  });

  it('starts a new series when Support gives more trial days (D16)', async () => {
    const tenantId = ids.rahman ?? '';
    const workspace = await answered(
      support('GET', `/admin/workspaces/${tenantId}`),
      200,
      consoleWorkspaceSchema,
    );
    const longer = await answered(
      support('POST', `/admin/workspaces/${tenantId}/extend-trial`, {
        days: '3',
        reason: 'Waiting for the bank to open their account',
        version: workspace.subscription.version,
      }),
      200,
      consoleWorkspaceSchema,
    );
    const newEnd = new Date(ENDS.getTime() + 3 * DAY_MS);
    expect(longer.subscription.accessEndsAt).toBe(newEnd.toISOString());
    // The new end's 7-day email goes again: the key has the end in it
    expect(await reminders.run(morningBefore(newEnd, 7))).toBe(1);
    await eventually(
      () => lastMailTo(mail.apiUrl, 'farhana@rahmangarments.com', trialSubject(newEnd)),
      15_000,
    );
  });
});

describe('a bank transfer’s receipt (D6)', () => {
  let receiptNo: string;

  it('is drawn by the worker and emailed to the owners only, each in their language', async () => {
    const tenantId = ids.rahman ?? '';
    const choice = { planCode: 'growth', interval: 'month', addons: [] };
    const quote = await answered(
      finance('POST', `/admin/workspaces/${tenantId}/bank-transfers/quote`, choice),
      200,
      billingQuoteSchema,
    );
    const payment = await answered(
      finance('POST', `/admin/workspaces/${tenantId}/bank-transfers`, {
        ...choice,
        total: quote.total,
        receivedOn: platformDayOf(new Date()),
        bankReference: 'EBL-RTGS-778812',
      }),
      201,
      consolePaymentSchema,
    );
    receiptNo = payment.receipt?.number ?? '';
    // The stored PDF, once the worker drew it
    await eventually(async () => {
      const [row] = await sql<{ receipt_file_key: string | null }[]>`
        SELECT receipt_file_key FROM subscription_payments WHERE id = ${payment.id}`;
      expect(row?.receipt_file_key).toBe(`tenants/${tenantId}/billing/receipts/${payment.id}.pdf`);
    }, 15_000);

    const english = await eventually(
      () =>
        lastMailTo(
          mail.apiUrl,
          'farhana@rahmangarments.com',
          `Receipt ${receiptNo} for Rahman Garments`,
        ),
      15_000,
    );
    expect(english.attachments.map((file) => file.fileName)).toEqual([`${receiptNo}.pdf`]);
    await eventually(
      () =>
        lastMailTo(
          mail.apiUrl,
          'jamal@rahmangarments.com',
          `Rahman Garments-এর রিসিট ${receiptNo}`,
        ),
      15_000,
    );
    // Karim may pay, but nobody paid in the app: the receipt is the owners' (24b's decision 65)
    expect(await mailCount(`subject:"${receiptNo}"`)).toBe(2);
    expect(await mailCount(`to:karim@rahmangarments.com subject:"${receiptNo}"`)).toBe(0);
  });

  it('stops the reminders: the next period is paid', async () => {
    // The transfer was made in the trial, so its days wait for the trial's end (24b's B1)
    const newEnd = new Date(ENDS.getTime() + 3 * DAY_MS);
    expect(await reminders.run(morningBefore(newEnd, 3))).toBe(0);
  });
});
