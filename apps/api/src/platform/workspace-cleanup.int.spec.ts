import { setTimeout as sleep } from 'node:timers/promises';

import type { INestApplicationContext } from '@nestjs/common';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import {
  consoleCleanupSchema,
  consoleWorkspaceSchema,
  hourIn,
  todayIn,
  type WorkspaceCleanupMode,
} from '@omnivo/contracts';
import type { Db } from '@omnivo/db';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { z } from 'zod';

import { EntitlementService } from '../billing/entitlement.service.js';
import type { WithTenant } from '../common/tenant/with-tenant.js';
import { DB, WITH_TENANT } from '../infra/tokens.js';
import { formatIsoDate } from '../reports/export/format.js';
import { StoragePurgeQueue } from '../storage/storage-purge-queue.js';
import {
  createTestApp,
  createTestWorker,
  eventually,
  testConfig,
  testWorkerConfig,
} from '../testing/app.js';
import { answered, makeOwner, refused, sender, staffMember } from '../testing/console.js';
import {
  startMail,
  startPostgres,
  startRedis,
  type TestMail,
  type TestPostgres,
  type TestRedis,
} from '../testing/containers.js';
import { logIn, signUp } from '../testing/http.js';
import { lastMailTo } from '../testing/mailpit.js';
import { joinWithoutRoles } from '../testing/workspace.js';
import { PlatformDb } from './platform-db.js';
import { WorkspaceCleanup } from './workspace-cleanup.js';

// Step 41 (U5–U12): the hourly cleanup, run with the API's own classes and a clock of the test's
// own (run(now)), with the real worker behind it for the warning's email (relay, email queue,
// Mailpit). The test worker's own hourly run is `off` (testWorkerConfig sets no mode), so only the
// job made here acts. Each describe makes its own workspaces.
//
// The warning goes only from 09:00 in the workspace's time zone. The tests run at any hour, so the
// workspaces get a time zone where it is day now (dayZone), and the hour test one where it is
// night.

const DAY_MS = 24 * 60 * 60 * 1000;
const PASSWORD = 'Gazipur-knit-2026';

let pg: TestPostgres;
let redis: TestRedis;
let mail: TestMail;
let app: NestFastifyApplication;
let worker: INestApplicationContext;
let sql: postgres.Sql;
const jobs = {} as Record<WorkspaceCleanupMode, WorkspaceCleanup>;
let staffId: string;

// Spread over the day: at any moment one of them is between 09:00 and 20:59, and one before 09:00
const ZONES = [
  'Pacific/Kiritimati',
  'Asia/Tokyo',
  'Asia/Dhaka',
  'Europe/London',
  'America/New_York',
  'Pacific/Honolulu',
];
function zoneWhere(test: (hour: number) => boolean): string {
  const zone = ZONES.find((name) => test(hourIn(name, new Date())));
  if (zone === undefined) throw new Error('no time zone fits');
  return zone;
}
const dayZone = () => zoneWhere((hour) => hour >= 9 && hour <= 20);
const nightZone = () => zoneWhere((hour) => hour < 8);

interface Made {
  tenantId: string;
  ownerId: string;
  email: string;
}

// A confirmed owner and their workspace, last used 100 days ago, in a time zone where it is day
async function makeWorkspace(slug: string, companyName = `${slug} Ltd.`): Promise<Made> {
  const email = `owner@${slug}.com`;
  await signUp(app, {
    companyName,
    workspaceSlug: slug,
    fullName: `Owner of ${slug}`,
    email,
    password: PASSWORD,
  });
  const [row] = await sql<{ tenantId: string; ownerId: string }[]>`
    SELECT t.id AS "tenantId", u.id AS "ownerId" FROM tenants t, users u
    WHERE t.slug = ${slug} AND u.email = ${email}`;
  if (row === undefined) throw new Error(`no workspace ${slug}`);
  await setZone(row.tenantId, dayZone());
  await age(row.tenantId, 100);
  return { ...row, email };
}

async function setZone(tenantId: string, zone: string): Promise<void> {
  await sql`UPDATE tenant_settings SET timezone = ${zone} WHERE tenant_id = ${tenantId}`;
}

async function age(tenantId: string, days: number): Promise<void> {
  await sql`
    UPDATE tenants SET last_active_at = now() - make_interval(days => ${days})
    WHERE id = ${tenantId}`;
}

async function noticesOf(tenantId: string) {
  return sql<{ closedReason: string | null; deletesAt: Date; warnedAt: Date }[]>`
    SELECT closed_reason AS "closedReason", deletes_at AS "deletesAt", warned_at AS "warnedAt"
    FROM workspace_deletion_notices WHERE tenant_id = ${tenantId} ORDER BY warned_at`;
}

async function count(query: postgres.PendingQuery<{ n: number }[]>): Promise<number> {
  const [row] = await query;
  return row?.n ?? 0;
}

const events = (tenantId: string) =>
  count(sql`
    SELECT count(*)::int AS n FROM outbox_events
    WHERE tenant_id = ${tenantId} AND type = 'workspace.deletion_warning'`);

const audits = (action: string, entityId: string) =>
  count(sql`
    SELECT count(*)::int AS n FROM platform_audit_logs
    WHERE action = ${action} AND entity_id = ${entityId}`);

const exists = (table: 'tenants' | 'users', id: string) =>
  count(sql`SELECT count(*)::int AS n FROM ${sql(table)} WHERE id = ${id}`).then((n) => n > 0);

// Every row of the workspace left in any table with tenant_id (as the superuser, so RLS hides
// nothing), like 31b's delete spec
async function rowsLeft(tenantId: string): Promise<Record<string, number>> {
  const tables = await sql<{ name: string }[]>`
    SELECT c.relname AS name
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace AND n.nspname = 'public'
    JOIN pg_attribute a ON a.attrelid = c.oid AND a.attname = 'tenant_id' AND NOT a.attisdropped
    WHERE c.relkind = 'r'`;
  const left: Record<string, number> = {};
  for (const { name } of tables) {
    const n = await count(
      sql`SELECT count(*)::int AS n FROM ${sql(name)} WHERE tenant_id = ${tenantId}`,
    );
    if (n > 0) left[name] = n;
  }
  return left;
}

// Every subject Mailpit holds for this address
async function subjectsTo(address: string): Promise<string[]> {
  const mailbox = z
    .object({
      messages: z.array(
        z.object({ Subject: z.string(), To: z.array(z.object({ Address: z.string() })) }),
      ),
    })
    .parse(await (await fetch(`${mail.apiUrl}/api/v1/messages`)).json());
  return mailbox.messages
    .filter((message) => message.To.some((to) => to.Address === address))
    .map((message) => message.Subject);
}

// An account that signed up `daysAgo` days ago and never confirmed its email
async function signUpOnly(slug: string, daysAgo: number): Promise<{ userId: string }> {
  const email = `new@${slug}.com`;
  const res = await app.inject({
    method: 'POST',
    url: '/auth/sign-up',
    payload: {
      companyName: `${slug} Ltd.`,
      workspaceSlug: slug,
      fullName: 'Karim Hossain',
      email,
      password: PASSWORD,
    },
  });
  expect(res.statusCode, res.body).toBe(201);
  const [user] = await sql<{ id: string }[]>`
    UPDATE users SET created_at = now() - make_interval(days => ${daysAgo})
    WHERE email = ${email} RETURNING id`;
  if (user === undefined) throw new Error(`no user ${email}`);
  return { userId: user.id };
}

beforeAll(async () => {
  [pg, redis, mail] = await Promise.all([startPostgres(), startRedis(), startMail()]);
  app = await createTestApp(testConfig({ databaseUrl: pg.appUrl, redisUrl: redis.url }));
  const workerConfig = testWorkerConfig({
    databaseUrl: pg.appUrl,
    workerDatabaseUrl: pg.workerUrl,
    redisUrl: redis.url,
    mailUrl: mail.smtpUrl,
  });
  worker = await createTestWorker(workerConfig);
  sql = postgres(pg.superuserUrl, { max: 3, onnotice: () => undefined });
  // The job in each mode, made with the API's own classes: the same ones WorkerModule provides
  for (const mode of ['off', 'dry_run', 'live'] as const) {
    jobs[mode] = new WorkspaceCleanup(
      app.get(PlatformDb),
      app.get<symbol, Db>(DB),
      app.get<WithTenant>(WITH_TENANT),
      { ...workerConfig, cleanupMode: mode },
      app.get(EntitlementService),
      app.get(StoragePurgeQueue),
    );
  }
  staffId = (
    await staffMember(app, sql, {
      email: 'nusrat@omnivosoft.com',
      fullName: 'Nusrat Jahan',
      role: 'super_admin',
    })
  ).userId;
}, 180_000);

afterAll(async () => {
  await sql.end();
  await worker.close();
  await app.close();
  await Promise.all([pg.container.stop(), redis.container.stop(), mail.container.stop()]);
});

describe('the modes (U10)', () => {
  it('off and dry_run read and write nothing', async () => {
    const meghna = await makeWorkspace('meghna-dry');
    for (const mode of ['off', 'dry_run'] as const) {
      expect(await jobs[mode].run(new Date())).toEqual({
        warned: 0,
        kept: 0,
        deleted: 0,
        signups: 0,
      });
    }
    expect(await noticesOf(meghna.tenantId)).toEqual([]);
    expect(await events(meghna.tenantId)).toBe(0);
    expect(await audits('workspace.deletion_warned', meghna.tenantId)).toBe(0);
  });
});

describe('the warning (U5, U6)', () => {
  it('warns once, 7 days ahead, and never twice', async () => {
    const rahman = await makeWorkspace('rahman-warn');
    const now = new Date();
    expect((await jobs.live.run(now)).warned).toBeGreaterThanOrEqual(1);
    const [notice, ...more] = await noticesOf(rahman.tenantId);
    expect(more).toEqual([]);
    expect(notice?.closedReason).toBeNull();
    expect(notice?.warnedAt.getTime()).toBe(now.getTime());
    expect(notice?.deletesAt.getTime()).toBe(now.getTime() + 7 * DAY_MS);
    expect(await events(rahman.tenantId)).toBe(1);
    expect(await audits('workspace.deletion_warned', rahman.tenantId)).toBe(1);

    // The same hour again, and the next one: nothing new
    await jobs.live.run(now);
    await jobs.live.run(new Date(now.getTime() + 60 * 60 * 1000));
    expect(await noticesOf(rahman.tenantId)).toHaveLength(1);
    expect(await events(rahman.tenantId)).toBe(1);
  });

  it('waits for 09:00 in the workspace’s time zone', async () => {
    const sylhet = await makeWorkspace('sylhet-night');
    await setZone(sylhet.tenantId, nightZone());
    await jobs.live.run(new Date());
    expect(await noticesOf(sylhet.tenantId)).toEqual([]);
  });

  it('leaves a workspace used 89 days ago alone', async () => {
    const tangail = await makeWorkspace('tangail-recent');
    await age(tangail.tenantId, 89);
    await jobs.live.run(new Date());
    expect(await noticesOf(tangail.tenantId)).toEqual([]);
  });

  it('emails every owner in their own language, and nobody else', async () => {
    const khulna = await makeWorkspace('khulna-mail', 'Khulna Shrimp Exports');
    // A second owner who reads Bangla, and a member who is no owner
    await makeWorkspace('rupsha-mail');
    await makeOwner(sql, 'owner@rupsha-mail.com', 'khulna-mail');
    await sql`UPDATE users SET language = 'bn' WHERE email = 'owner@rupsha-mail.com'`;
    await makeWorkspace('daulatpur-mail');
    await joinWithoutRoles(pg.superuserUrl, {
      email: 'owner@daulatpur-mail.com',
      workspace: 'khulna-mail',
    });

    const now = new Date();
    await jobs.live.run(now);
    const [zone] = await sql<{ timezone: string }[]>`
      SELECT timezone FROM tenant_settings WHERE tenant_id = ${khulna.tenantId}`;
    const deletesAt = new Date(now.getTime() + 7 * DAY_MS);
    const dayOf = (language: 'en' | 'bn') =>
      formatIsoDate(todayIn(zone?.timezone ?? 'Asia/Dhaka', deletesAt), language);

    const english = await eventually(() =>
      lastMailTo(
        mail.apiUrl,
        khulna.email,
        `Khulna Shrimp Exports will be deleted on ${dayOf('en')}`,
      ),
    );
    expect(english.text).toContain('Keep my workspace');
    expect(english.html).toContain('http://localhost:5173/login?workspace=khulna-mail');
    const bangla = await eventually(() =>
      lastMailTo(
        mail.apiUrl,
        'owner@rupsha-mail.com',
        `Khulna Shrimp Exports ${dayOf('bn')} তারিখে মুছে ফেলা হবে`,
      ),
    );
    expect(bangla.text).toContain('Workspace রাখুন');
    // The member is no owner here: no warning of Khulna's (only their own workspace's)
    expect(await subjectsTo('owner@daulatpur-mail.com')).not.toContainEqual(
      expect.stringContaining('Khulna Shrimp Exports'),
    );
  });

  it('sends nothing for a warning closed before the email went', async () => {
    const bogura = await makeWorkspace('bogura-closed', 'Bogura Doi Ghar');
    const [notice] = await sql<{ id: string }[]>`
      INSERT INTO workspace_deletion_notices
        (id, tenant_id, last_active_at, warned_at, deletes_at, closed_at, closed_reason)
      VALUES (gen_random_uuid(), ${bogura.tenantId}, now() - interval '100 days', now(), now() + interval '7 days',
        now(), 'used')
      RETURNING id`;
    const [event] = await sql<{ id: string }[]>`
      INSERT INTO outbox_events (id, tenant_id, type, payload)
      VALUES (gen_random_uuid(), ${bogura.tenantId}, 'workspace.deletion_warning',
        ${sql.json({ noticeId: notice?.id ?? '' })})
      RETURNING id`;
    await eventually(async () => {
      const [row] = await sql<{ publishedAt: Date | null }[]>`
        SELECT published_at AS "publishedAt" FROM outbox_events WHERE id = ${event?.id ?? ''}`;
      expect(row?.publishedAt).not.toBeNull();
    });
    // The handler runs a moment after the relay put it on the queue
    await sleep(1_000);
    expect(await subjectsTo(bogura.email)).not.toContainEqual(
      expect.stringContaining('Bogura Doi Ghar will be deleted'),
    );
  });
});

describe('a use keeps it (U5)', () => {
  it('closes the warning when someone signs in, and deletes nothing', async () => {
    const comilla = await makeWorkspace('comilla-kept');
    const now = new Date();
    await jobs.live.run(now);
    expect(await noticesOf(comilla.tenantId)).toHaveLength(1);

    // The real sign-in: reissue() moves last_active_at past the warning
    await logIn(app, { email: comilla.email, password: PASSWORD, keepSignedIn: false });
    await jobs.live.run(new Date(now.getTime() + 8 * DAY_MS));
    expect((await noticesOf(comilla.tenantId)).map((n) => n.closedReason)).toEqual(['used']);
    expect(await exists('tenants', comilla.tenantId)).toBe(true);
    expect(await audits('workspace.deletion_kept', comilla.tenantId)).toBe(1);
  });

  it('waits for a sign-in that holds the workspace’s row, then keeps it', async () => {
    const rajshahi = await makeWorkspace('rajshahi-race');
    const now = new Date();
    await jobs.live.run(now);
    let run: Promise<unknown> | undefined;
    // touchWorkspace's UPDATE, held open: the job's FOR UPDATE must wait for it, then read the
    // new last_active_at and keep the workspace (never delete it under a sign-in)
    await sql.begin(async (tx) => {
      await tx`UPDATE tenants SET last_active_at = now() WHERE id = ${rajshahi.tenantId}`;
      run = jobs.live.run(new Date(now.getTime() + 8 * DAY_MS));
      await sleep(500);
    });
    await run;
    expect(await exists('tenants', rajshahi.tenantId)).toBe(true);
    expect((await noticesOf(rajshahi.tenantId)).map((n) => n.closedReason)).toEqual(['used']);
  });
});

describe('the delete (U8)', () => {
  it('deletes the workspace and the people who have nothing else', async () => {
    const narsingdi = await makeWorkspace('narsingdi-gone', 'Narsingdi Textiles');
    // A member who also owns another workspace (used today): keeps the account
    const other = await makeWorkspace('madhabdi-other');
    await sql`UPDATE tenants SET last_active_at = now() WHERE id = ${other.tenantId}`;
    await joinWithoutRoles(pg.superuserUrl, {
      email: other.email,
      workspace: 'narsingdi-gone',
    });
    // A member removed long ago, with nothing else: goes too
    const [removed] = await sql<{ id: string }[]>`
      INSERT INTO users (id, email, full_name, email_verified)
      VALUES (gen_random_uuid(), 'rafiq@narsingdi-gone.com', 'Rafiq Mia', true) RETURNING id`;
    await sql`
      INSERT INTO memberships (id, tenant_id, user_id, deleted_at)
      VALUES (gen_random_uuid(), ${narsingdi.tenantId}, ${removed?.id ?? ''}, now())`;
    // The team's own account, a member here: never deleted
    await sql`
      INSERT INTO memberships (id, tenant_id, user_id)
      VALUES (gen_random_uuid(), ${narsingdi.tenantId}, ${staffId})`;

    const now = new Date();
    await jobs.live.run(now);
    expect(await exists('tenants', narsingdi.tenantId)).toBe(true);
    await jobs.live.run(new Date(now.getTime() + 7 * DAY_MS + 60_000));

    expect(await exists('tenants', narsingdi.tenantId)).toBe(false);
    expect(await rowsLeft(narsingdi.tenantId)).toEqual({});
    expect(await exists('users', narsingdi.ownerId)).toBe(false);
    expect(await exists('users', removed?.id ?? '')).toBe(false);
    expect(await exists('users', other.ownerId)).toBe(true);
    expect(await exists('users', staffId)).toBe(true);
    expect(
      await count(sql`
        SELECT count(*)::int AS n FROM memberships WHERE user_id = ${other.ownerId}`),
    ).toBe(1);
    expect(await audits('workspace.deleted', narsingdi.tenantId)).toBe(1);
    expect(await audits('user.deleted', narsingdi.ownerId)).toBe(1);
    expect(await audits('user.deleted', removed?.id ?? '')).toBe(1);
    // The address can be used again at once
    await makeWorkspace('narsingdi-gone');
  });

  it('never deletes a workspace with a blocker, and closes its warning', async () => {
    // A granted design (31b's blocker list; each code is covered by 31b's own delete spec)
    const jessore = await makeWorkspace('jessore-blocked');
    const insertGrant = (tenantId: string) => sql`
      INSERT INTO storefront_design_grants (tenant_id, design, granted_by)
      VALUES (${tenantId}, 'bento', ${staffId})`;
    await insertGrant(jessore.tenantId);
    await jobs.live.run(new Date());
    expect(await noticesOf(jessore.tenantId)).toEqual([]);

    // Warned first, then the blocker came: the next run closes the warning, nothing goes
    const barisal = await makeWorkspace('barisal-blocked');
    const now = new Date();
    await jobs.live.run(now);
    expect(await noticesOf(barisal.tenantId)).toHaveLength(1);
    await insertGrant(barisal.tenantId);
    await jobs.live.run(new Date(now.getTime() + 8 * DAY_MS));
    expect((await noticesOf(barisal.tenantId)).map((n) => n.closedReason)).toEqual(['blocked']);
    expect(await exists('tenants', barisal.tenantId)).toBe(true);
  });

  it('deletes at most 20 workspaces a run (U12)', async () => {
    // Older than everything else in the database, so they come first in the run's order
    const made = await sql<{ id: string }[]>`
      INSERT INTO tenants (id, name, slug, last_active_at)
      SELECT gen_random_uuid(), 'Old ' || n, 'old-batch-' || n, now() - interval '1000 days'
      FROM generate_series(1, 25) AS n
      RETURNING id`;
    const ids = made.map((row) => row.id);
    await sql`
      INSERT INTO workspace_deletion_notices (id, tenant_id, last_active_at, warned_at, deletes_at)
      SELECT gen_random_uuid(), id, now() - interval '1000 days', now() - interval '8 days', now() - interval '1 day'
      FROM unnest(${ids}::uuid[]) AS id`;
    const left = () =>
      count(sql`SELECT count(*)::int AS n FROM tenants WHERE id = ANY(${ids}::uuid[])`);

    await jobs.live.run(new Date());
    expect(await left()).toBe(5);
    await jobs.live.run(new Date());
    expect(await left()).toBe(0);
    // 25 full deletes take longer than the default 5 s on a CI runner
  }, 120_000);
});

describe('unconfirmed sign-ups (U9)', () => {
  it('deletes an account 7 days old that never confirmed, with its workspace', async () => {
    const old = await signUpOnly('fake-old', 8);
    const fresh = await signUpOnly('fake-fresh', 6);
    const invited = await signUpOnly('fake-invited', 8);
    await sql`
      INSERT INTO invitations (id, tenant_id, email, expires_at)
      SELECT gen_random_uuid(), id, 'guest@fake-invited.com', now() + interval '7 days'
      FROM tenants WHERE slug = 'fake-invited'`;
    // The team's own account, never confirmed: the staff blocker keeps it
    const staff = await staffMember(app, sql, {
      email: 'tanvir@omnivosoft.com',
      fullName: 'Tanvir Ahmed',
      role: 'support',
    });
    await sql`UPDATE users SET created_at = now() - interval '30 days' WHERE id = ${staff.userId}`;

    expect((await jobs.live.run(new Date())).signups).toBeGreaterThanOrEqual(1);
    expect(await exists('users', old.userId)).toBe(false);
    expect(await count(sql`SELECT count(*)::int AS n FROM tenants WHERE slug = 'fake-old'`)).toBe(
      0,
    );
    expect(await audits('user.deleted', old.userId)).toBe(1);
    expect(await exists('users', fresh.userId)).toBe(true);
    expect(await exists('users', invited.userId)).toBe(true);
    expect(await exists('users', staff.userId)).toBe(true);
  });
});

// Step 41 (41.5): the console's Cleanup page reads the same lists the job acts on, and writes
// nothing. The test app runs in `off` (testConfig sets no mode), which the page says
describe('the console’s Cleanup page (41.5)', () => {
  it('lists what the job will warn about and delete, and nothing it will not touch', async () => {
    const support = await staffMember(app, sql, {
      email: 'rafiq@omnivosoft.com',
      fullName: 'Rafiq Hasan',
      role: 'support',
    });
    const read = () =>
      answered(sender(app, support.token)('GET', '/admin/cleanup'), 200, consoleCleanupSchema);

    const due = await makeWorkspace('cleanup-due');
    const warned = await makeWorkspace('cleanup-warned');
    const blocked = await makeWorkspace('cleanup-blocked');
    await sql`
      INSERT INTO storefront_design_grants (tenant_id, design, granted_by)
      VALUES (${blocked.tenantId}, 'bento', ${staffId})`;
    const used = await makeWorkspace('cleanup-used');
    await age(used.tenantId, 10);
    const now = new Date();
    // Warn `warned` alone: the others are made after this run, or are kept by their blocker
    await age(due.tenantId, 10);
    await jobs.live.run(now);
    await age(due.tenantId, 100);
    const signup = await signUpOnly('cleanup-signup', 8);

    const page = await read();
    expect(page.mode).toBe('off');
    const byId = new Map(page.workspaces.map((row) => [row.tenantId, row]));
    expect(byId.get(due.tenantId)).toMatchObject({
      name: 'cleanup-due Ltd.',
      subdomain: 'cleanup-due',
      state: 'due',
      warnedAt: null,
      deletesAt: null,
    });
    expect(byId.get(warned.tenantId)).toMatchObject({
      state: 'warned',
      warnedAt: now.toISOString(),
      deletesAt: new Date(now.getTime() + 7 * DAY_MS).toISOString(),
    });
    // A blocker with no warning: the job never touches it, so the page never lists it (U3)
    expect(byId.has(blocked.tenantId)).toBe(false);
    expect(byId.has(used.tenantId)).toBe(false);

    const person = page.signups.find((row) => row.userId === signup.userId);
    expect(person).toMatchObject({
      email: 'new@cleanup-signup.com',
      workspace: { name: 'cleanup-signup Ltd.', subdomain: 'cleanup-signup' },
    });

    // The workspace page says it was warned; one with no warning says nothing
    const workspace = (tenantId: string) =>
      answered(
        sender(app, support.token)('GET', `/admin/workspaces/${tenantId}`),
        200,
        consoleWorkspaceSchema,
      );
    expect((await workspace(warned.tenantId)).deletionNotice).toMatchObject({
      warnedAt: now.toISOString(),
      deletesAt: new Date(now.getTime() + 7 * DAY_MS).toISOString(),
    });
    expect((await workspace(due.tenantId)).deletionNotice).toBeNull();

    // Reading writes nothing: no notice for `due`, and the sign-up is still there
    expect(await noticesOf(due.tenantId)).toEqual([]);
    expect(await exists('users', signup.userId)).toBe(true);
  });

  it('is the workspaces’ readers’ page only', async () => {
    const catalog = await staffMember(app, sql, {
      email: 'mitu@omnivosoft.com',
      fullName: 'Mitu Sarkar',
      role: 'catalog_manager',
    });
    await refused(sender(app, catalog.token)('GET', '/admin/cleanup'), 403);
    const res = await app.inject({ method: 'GET', url: '/admin/cleanup' });
    expect(res.statusCode).toBe(401);
  });
});
