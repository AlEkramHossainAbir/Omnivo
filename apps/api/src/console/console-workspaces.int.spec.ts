import { randomUUID } from 'node:crypto';

import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import {
  billingQuoteSchema,
  billingUsageSchema,
  type ConsoleWorkspace,
  consoleCouponRoutes,
  consolePaymentRoutes,
  type ConsoleWorkspaceRow,
  consoleWorkspacePageSchema,
  consoleWorkspaceRoutes,
  consoleWorkspaceSchema,
  CONSOLE_WORKSPACE_STATES,
  consoleWorkspaceState,
  GRACE_DAYS,
  platformAuditPageSchema,
  platformDayOf,
  STAFF_ROLES,
  staffRoleCan,
} from '@omnivo/contracts';
import { tenantSubscriptions } from '@omnivo/db';
import { and, eq } from 'drizzle-orm';
import type { Redis } from 'ioredis';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { EntitlementService, planCacheKey } from '../billing/entitlement.service.js';
import { REDIS } from '../infra/tokens.js';
import { PlatformDb } from '../platform/platform-db.js';
import { createTestApp, testConfig } from '../testing/app.js';
import { everythingWith, setPlan } from '../testing/billing.js';
import {
  answered,
  makeOwner,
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
import { joinWithoutRoles } from '../testing/workspace.js';
import { stateWhere } from './console-workspace-read.js';

// Step 24d (D2–D5, D19): the console's Workspaces routes against a real database: the list with
// its search and state filter, one workspace's page (its owners and its usage through 0100's view
// and function), "more days" and the workspace's history, and who of the team may do what. The
// describes run in order and build on each other: read a failure from the first one that failed.

const DAY_MS = 24 * 60 * 60 * 1000;

let pg: TestPostgres;
let redis: TestRedis;
let app: NestFastifyApplication;
// The superuser: puts workspaces in their states and reads what no route shows
let sql: postgres.Sql;
let release: TestRelease;
// The team. Each sends with its own token
const as = {} as Record<'superAdmin' | 'catalog' | 'support' | 'finance' | 'nobody', Send>;
let supportId: string;
// The workspaces, by slug, and Farhana (Rahman's owner, a member of the ERP)
const ids: Record<string, string> = {};
let farhana: SignedIn;

// The workspaces of this file, in the order they sign up, with the state each is put in
const WORKSPACES = [
  ['rahman', 'Rahman Garments', 'Farhana Rahman', 'farhana@rahmangarments.com', 'trialing'],
  ['karim-pharma', 'Karim Pharma', 'Abdul Karim', 'karim@karimpharma.com.bd', 'active'],
  ['sylhet-tea', 'Sylhet Tea Estate', 'Ruma Begum', 'ruma@sylhettea.com.bd', 'past_due'],
  ['padma-foods', 'Padma Foods', 'Tanvir Hasan', 'tanvir@padmafoods.com.bd', 'read_only'],
  ['meghna', 'Meghna Traders', 'Shirin Akter', 'shirin@meghna.com.bd', 'free'],
  // LIKE's own characters in a name: a search for them must find this one only
  ['shapla-knit', 'Shapla 100% Knit_Wear', 'Nusrat Jahan', 'owner@shaplaknit.com.bd', 'trialing'],
  ['bogura-seeds', 'Bogura Seeds', 'Mizanur Rahman', 'mizan@boguraseeds.com.bd', 'past_due'],
  ['gone', 'Gone Trading', 'Old Owner', 'old@gonetrading.com.bd', 'deleted'],
] as const;

async function workspaceOf(tenantId: string): Promise<ConsoleWorkspace> {
  return answered(as.support('GET', `/admin/workspaces/${tenantId}`), 200, consoleWorkspaceSchema);
}

// Every page of the list, following the cursor
async function everyRow(query: string, limit = 3): Promise<ConsoleWorkspaceRow[]> {
  const rows: ConsoleWorkspaceRow[] = [];
  let cursor: string | null = null;
  do {
    const after: string = cursor === null ? '' : `&cursor=${encodeURIComponent(cursor)}`;
    const page = await answered(
      as.support('GET', `/admin/workspaces?limit=${String(limit)}${query}${after}`),
      200,
      consoleWorkspacePageSchema,
    );
    rows.push(...page.items);
    cursor = page.nextCursor;
  } while (cursor !== null);
  return rows;
}

const slugsOf = (rows: readonly { subdomain: string }[]) => rows.map((row) => row.subdomain);

function extend(which: 'trial' | 'grace', tenantId: string, body: object, send: Send = as.support) {
  return send('POST', `/admin/workspaces/${tenantId}/extend-${which}`, body);
}

beforeAll(async () => {
  [pg, redis] = await Promise.all([startPostgres(), startRedis()]);
  sql = postgres(pg.superuserUrl, { max: 2, onnotice: () => undefined });
  app = await createTestApp(testConfig({ databaseUrl: pg.appUrl, redisUrl: redis.url }));
  release = await publishTestRelease(sql);

  const people = [
    ['superAdmin', 'nadia@omnivosoft.com', 'Nadia Islam', 'super_admin'],
    ['catalog', 'rafi@omnivosoft.com', 'Rafi Ahmed', 'catalog_manager'],
    ['support', 'sumi@omnivosoft.com', 'Sumi Akter', 'support'],
    ['finance', 'jamil@omnivosoft.com', 'Jamil Hossain', 'finance'],
    ['nobody', 'guest@omnivosoft.com', 'Guest User', null],
  ] as const;
  for (const [key, email, fullName, role] of people) {
    const made = await staffMember(app, sql, { email, fullName, role });
    as[key] = sender(app, made.token);
    if (key === 'support') supportId = made.userId;
  }

  // One by one, so each is newer than the one before
  for (const [slug, companyName, fullName, email] of WORKSPACES) {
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
  const growth = testPlanOf(release, 'growth');
  const free = testPlanOf(release, 'free');
  const id = (slug: string) => ids[slug] ?? '';
  await setPlan(app, sql, id('karim-pharma'), {
    kind: 'paid',
    plan: growth,
    entitlements: everythingWith(),
  });
  // Paid days that ended 3 days ago: in the grace
  await setPlan(app, sql, id('sylhet-tea'), {
    kind: 'paid',
    plan: growth,
    entitlements: everythingWith(),
    endsInDays: -3,
  });
  await setPlan(app, sql, id('padma-foods'), {
    kind: 'paid',
    plan: growth,
    entitlements: everythingWith(),
    endsInDays: -10,
  });
  await setPlan(app, sql, id('meghna'), { kind: 'free', plan: free, entitlements: [] });
  // A trial that ended 2 days ago
  await setPlan(app, sql, id('bogura-seeds'), { kind: 'trial', endsInDays: -2 });
  await sql`UPDATE tenants SET deleted_at = now() WHERE slug = 'gone'`;
}, 240_000);

afterAll(async () => {
  await app.close();
  await sql.end();
  await Promise.all([pg.container.stop(), redis.container.stop()]);
});

describe('who of the team may do what (D2)', () => {
  // Every console route, with a made-up id in its address and an empty body: the StaffGuard
  // answers before the route reads either, so a 403 here is the guard's and nothing else's
  const ROUTES = [
    ...Object.values(consoleWorkspaceRoutes),
    ...Object.values(consolePaymentRoutes),
    ...Object.values(consoleCouponRoutes),
  ];
  const ROLE_KEYS = {
    super_admin: 'superAdmin',
    catalog_manager: 'catalog',
    support: 'support',
    finance: 'finance',
  } as const;

  it('lets each role use exactly the routes of its permissions', async () => {
    for (const role of STAFF_ROLES) {
      for (const route of ROUTES) {
        const url = route.path.replaceAll(/:[A-Za-z]+/g, randomUUID());
        const res = await as[ROLE_KEYS[role]](
          route.method,
          url,
          route.method === 'GET' ? undefined : {},
        );
        // Every console route names its permission (none is open to the whole team)
        const allowed = staffRoleCan(role, route.staffPermission);
        const label = `${role} ${route.method} ${route.path}: ${String(res.statusCode)} ${res.body}`;
        if (allowed) {
          expect(res.statusCode, label).not.toBe(403);
        } else {
          expect(res.statusCode, label).toBe(403);
          expect(res.json(), label).toMatchObject({ code: 'staff_permission_missing' });
        }
      }
    }
  });

  it('refuses an account that is not on the team', async () => {
    for (const route of ROUTES) {
      const url = route.path.replaceAll(/:[A-Za-z]+/g, randomUUID());
      const problem = await refused(as.nobody(route.method, url), 403);
      expect(problem.code).toBe('staff_only');
    }
  });

  it('closes the routes the moment a role is taken away', async () => {
    await sql`UPDATE platform_staff SET role = 'catalog_manager' WHERE user_id = ${supportId}`;
    const problem = await refused(as.support('GET', '/admin/workspaces'), 403);
    expect(problem).toMatchObject({
      code: 'staff_permission_missing',
      params: { permission: 'platform.workspaces.read' },
    });
    await sql`UPDATE platform_staff SET role = 'support' WHERE user_id = ${supportId}`;
    await answered(as.support('GET', '/admin/workspaces'), 200, consoleWorkspacePageSchema);
  });
});

describe('the list (D3)', () => {
  it('pages through every workspace newest first, and leaves out a deleted one', async () => {
    const rows = await everyRow('');
    const expected = WORKSPACES.filter(([slug]) => slug !== 'gone')
      .map(([slug]) => slug)
      .reverse();
    expect(slugsOf(rows)).toEqual(expected);
    // A row says who to call and where the workspace stands
    const rahman = rows.find((row) => row.subdomain === 'rahman');
    expect(rahman).toMatchObject({
      id: ids.rahman,
      name: 'Rahman Garments',
      owner: { fullName: 'Farhana Rahman', email: 'farhana@rahmangarments.com' },
      ownerCount: 1,
      state: 'trialing',
      periodKind: 'trial',
      plan: null,
      interval: null,
      nextPeriodStartsAt: null,
    });
    expect(rows.find((row) => row.subdomain === 'karim-pharma')).toMatchObject({
      state: 'active',
      plan: { code: 'growth', name: { en: 'Business', bn: null } },
      interval: 'month',
      nextPeriodStartsAt: null,
    });
  });

  it('finds a part of the name, the subdomain or an owner’s email', async () => {
    expect(slugsOf(await everyRow('&search=GARM'))).toEqual(['rahman']);
    expect(slugsOf(await everyRow('&search=karim-ph'))).toEqual(['karim-pharma']);
    expect(slugsOf(await everyRow(`&search=${encodeURIComponent('owner@shapla')}`))).toEqual([
      'shapla-knit',
    ]);
    // % and _ are letters here, not LIKE's "anything": unescaped, "0%" and "_" would find all
    expect(slugsOf(await everyRow(`&search=${encodeURIComponent('0%')}`))).toEqual(['shapla-knit']);
    expect(slugsOf(await everyRow('&search=_'))).toEqual(['shapla-knit']);
    // A deleted workspace is not found by its own name either
    expect(await everyRow('&search=gone')).toEqual([]);
  });

  it('filters by state in SQL exactly as consoleWorkspaceState() says it', async () => {
    const all = await everyRow('', 50);
    const seen: string[] = [];
    for (const state of CONSOLE_WORKSPACE_STATES) {
      const rows = await everyRow(`&state=${state}`, 2);
      // Each row the filter found says that state itself (worked out in TypeScript) …
      for (const row of rows) expect(row.state, row.subdomain).toBe(state);
      // … and every workspace in that state was found
      expect(slugsOf(rows)).toEqual(slugsOf(all.filter((row) => row.state === state)));
      seen.push(...slugsOf(rows));
    }
    // One state each, none left out
    expect(seen.toSorted()).toEqual(slugsOf(all).toSorted());
    const stateOf = (slug: string) => all.find((row) => row.subdomain === slug)?.state;
    expect(
      WORKSPACES.filter(([slug]) => slug !== 'gone').map(([slug, , , , state]) => [
        slug,
        stateOf(slug),
        state,
      ]),
    ).toEqual(
      WORKSPACES.filter(([slug]) => slug !== 'gone').map(([slug, , , , state]) => [
        slug,
        state,
        state,
      ]),
    );
  });

  it('agrees with consoleWorkspaceState() at the very moment an end comes', async () => {
    // The route reads the server's clock, so its edges can't be hit exactly from here: the SQL is
    // asked straight, with the end itself as `now`, then a millisecond before it. Karim's days end
    // tomorrow, its grace 7 days later
    const tenantId = ids['karim-pharma'] ?? '';
    const ends = new Date(Date.now() + DAY_MS);
    const graceEnds = new Date(ends.getTime() + GRACE_DAYS * DAY_MS);
    await sql`
      UPDATE tenant_subscriptions SET access_ends_at = ${ends}, grace_ends_at = ${graceEnds}
      WHERE tenant_id = ${tenantId}`;
    const statesInSql = (now: Date) =>
      app.get(PlatformDb).staff(
        async (tx) => {
          const found: string[] = [];
          for (const state of CONSOLE_WORKSPACE_STATES) {
            const rows = await tx
              .select({ id: tenantSubscriptions.tenantId })
              .from(tenantSubscriptions)
              .where(and(eq(tenantSubscriptions.tenantId, tenantId), stateWhere(state, now)));
            if (rows.length > 0) found.push(state);
          }
          return found;
        },
        { readOnly: true },
      );
    const dates = { periodKind: 'paid', accessEndsAt: ends, graceEndsAt: graceEnds } as const;
    for (const now of [
      new Date(ends.getTime() - 1),
      ends,
      new Date(graceEnds.getTime() - 1),
      graceEnds,
    ]) {
      // Exactly one state, the one the function says
      expect(await statesInSql(now), now.toISOString()).toEqual([
        consoleWorkspaceState(dates, now),
      ]);
    }
    expect(consoleWorkspaceState(dates, ends)).toBe('past_due');
    expect(consoleWorkspaceState(dates, graceEnds)).toBe('read_only');
    await setPlan(app, sql, tenantId, {
      kind: 'paid',
      plan: testPlanOf(release, 'growth'),
      entitlements: everythingWith(),
    });
  });

  it('refuses a state it does not know', async () => {
    const problem = await refused(as.support('GET', '/admin/workspaces?state=suspended'), 400);
    expect(problem.code).toBe('invalid_input');
  });
});

describe('one workspace (D4)', () => {
  it('lists its owners oldest first, without a deleted account', async () => {
    // Jamal joins Rahman as a second owner; a third owner's account is deleted later
    await signUp(app, {
      companyName: 'Jamal Knitwear',
      workspaceSlug: 'jamal-knitwear',
      fullName: 'Jamal Uddin',
      email: 'jamal@rahmangarments.com',
      password: 'Ashulia-knit-2026',
    });
    ids['jamal-knitwear'] = await tenantIdOf(sql, 'jamal-knitwear');
    await makeOwner(sql, 'jamal@rahmangarments.com', 'rahman');
    await makeOwner(sql, 'old@gonetrading.com.bd', 'rahman');
    await sql`UPDATE users SET deleted_at = now() WHERE email = 'old@gonetrading.com.bd'`;
    // Karim works there too, with no role: not an owner
    await joinWithoutRoles(pg.superuserUrl, {
      email: 'karim@karimpharma.com.bd',
      workspace: 'rahman',
    });

    const workspace = await workspaceOf(ids.rahman ?? '');
    expect(workspace.owners.map((owner) => owner.email)).toEqual([
      'farhana@rahmangarments.com',
      'jamal@rahmangarments.com',
    ]);
    expect(workspace).toMatchObject({
      name: 'Rahman Garments',
      subdomain: 'rahman',
      timeZone: 'Asia/Dhaka',
    });
    // The list counts the same owners, and shows the first
    const [row] = await everyRow('&search=rahman%20garm');
    expect(row).toMatchObject({
      ownerCount: 2,
      owner: { fullName: 'Farhana Rahman', email: 'farhana@rahmangarments.com' },
    });
  });

  it('counts the usage as the workspace’s own Plan and billing page does (D24)', async () => {
    const tenantId = ids.rahman ?? '';
    // A register, an invoice posted this month, one posted 40 days ago and an archived branch.
    // The documents themselves are not what is tested, only the counts, so the rows are written
    // with the triggers and foreign keys off (session_replication_role), for this transaction only
    await sql.begin(async (tx) => {
      await tx`SET LOCAL session_replication_role = replica`;
      await tx`
        INSERT INTO pos_registers (id, tenant_id, code, name, warehouse_id, cash_account_id,
                                   paper_width)
        VALUES (gen_random_uuid(), ${tenantId}, 'POS1', 'Front counter', gen_random_uuid(),
                gen_random_uuid(), '80')`;
      for (const [number, postedAt] of [
        ['INV-2026-27-0001', new Date()],
        ['INV-2026-27-0000', new Date(Date.now() - 40 * DAY_MS)],
      ] as const) {
        const day = platformDayOf(postedAt);
        await tx`
          INSERT INTO invoices (id, tenant_id, number, status, date, due_date, customer_id,
                                branch_id, prices_include_vat, posted_at)
          VALUES (gen_random_uuid(), ${tenantId}, ${number}, 'posted', ${day}, ${day},
                  gen_random_uuid(), gen_random_uuid(), false, ${postedAt})`;
      }
      await tx`
        INSERT INTO branches (id, tenant_id, code, name, archived_at)
        SELECT gen_random_uuid(), ${tenantId}, 'OLD', 'Old depot', now()`;
    });

    const workspace = await workspaceOf(tenantId);
    const own = await app.inject({
      method: 'GET',
      url: '/billing/usage',
      headers: bearer(farhana.accessToken),
    });
    expect(own.statusCode, own.body).toBe(200);
    expect(workspace.usage).toEqual(billingUsageSchema.parse(own.json()));
    const used = Object.fromEntries(workspace.usage.items.map((item) => [item.key, item.used]));
    // Four members (Farhana, Jamal, Karim, and the deleted account's membership still counts as a
    // member, as the ERP's own count does), one branch open, one register, one invoice this month
    expect(used).toEqual({
      'limit.users': 4,
      'limit.branches': 1,
      'limit.pos_registers': 1,
      'limit.invoices_per_month': 1,
    });
  });

  it('says which "more days" buttons it has', async () => {
    const flags = async (slug: string) => {
      const { subscription } = await workspaceOf(ids[slug] ?? '');
      return [subscription.state, subscription.canExtendTrial, subscription.canExtendGrace];
    };
    expect(await flags('rahman')).toEqual(['trialing', true, false]);
    expect(await flags('bogura-seeds')).toEqual(['past_due', true, true]);
    expect(await flags('sylhet-tea')).toEqual(['past_due', false, true]);
    expect(await flags('padma-foods')).toEqual(['read_only', false, true]);
    expect(await flags('karim-pharma')).toEqual(['active', false, false]);
    expect(await flags('meghna')).toEqual(['free', false, false]);
  });

  it('answers 404 for a deleted workspace or one that never was', async () => {
    for (const tenantId of [ids.gone ?? '', randomUUID()]) {
      const problem = await refused(as.support('GET', `/admin/workspaces/${tenantId}`), 404);
      expect(problem.code).toBe('not_found');
      await refused(as.support('GET', `/admin/workspaces/${tenantId}/history`), 404);
      await refused(
        extend('trial', tenantId, { days: '7', reason: 'Asked on the phone', version: 1 }),
        404,
      );
    }
  });
});

describe('more days (D5)', () => {
  const reason = 'Owner asked on the phone for a week to finish the stock count';

  it('gives an ended trial its days from today, and moves the grace with it', async () => {
    const tenantId = ids['bogura-seeds'] ?? '';
    const before = await workspaceOf(tenantId);
    const sent = Date.now();
    const after = await answered(
      extend('trial', tenantId, {
        days: ' 07 ',
        reason,
        version: before.subscription.version,
      }),
      200,
      consoleWorkspaceSchema,
    );
    const ends = Date.parse(after.subscription.accessEndsAt ?? '');
    expect(ends).toBeGreaterThanOrEqual(sent + 7 * DAY_MS);
    expect(ends).toBeLessThanOrEqual(Date.now() + 7 * DAY_MS);
    expect(Date.parse(after.subscription.graceEndsAt ?? '')).toBe(ends + GRACE_DAYS * DAY_MS);
    expect(after.subscription).toMatchObject({
      state: 'trialing',
      version: before.subscription.version + 1,
      updatedBy: { fullName: 'Sumi Akter' },
    });
  });

  it('writes the platform’s audit row, with the reason, for that workspace', async () => {
    const tenantId = ids['bogura-seeds'] ?? '';
    const history = await answered(
      as.support('GET', `/admin/workspaces/${tenantId}/history`),
      200,
      platformAuditPageSchema,
    );
    expect(history.items).toHaveLength(1);
    expect(history.items[0]).toMatchObject({
      action: 'workspace.trial_extended',
      entityType: 'workspace',
      entityId: tenantId,
      workspaceId: tenantId,
      actor: { fullName: 'Sumi Akter' },
      changes: { days: { from: null, to: 7 }, reason: { from: null, to: reason } },
    });
    // Never in the workspace's own log (D12)
    const own = await sql`SELECT 1 FROM audit_logs WHERE tenant_id = ${tenantId}
      AND action IN ('workspace.trial_extended', 'workspace.grace_extended')`;
    expect(own).toHaveLength(0);
  });

  it('refuses a version the page read before another change', async () => {
    const tenantId = ids['bogura-seeds'] ?? '';
    const { subscription } = await workspaceOf(tenantId);
    const problem = await refused(
      extend('trial', tenantId, { days: '3', reason, version: subscription.version - 1 }),
      409,
    );
    expect(problem.code).toBe('version_conflict');
    // Nothing moved
    expect((await workspaceOf(tenantId)).subscription.accessEndsAt).toBe(subscription.accessEndsAt);
  });

  it('refuses days outside 1 to 30 and a reason that says nothing', async () => {
    const tenantId = ids['bogura-seeds'] ?? '';
    const { version } = (await workspaceOf(tenantId)).subscription;
    for (const days of ['0', '31', '7.5', '1e1', '']) {
      const problem = await refused(extend('trial', tenantId, { days, reason, version }), 400);
      expect(problem.fieldErrors, days).toEqual({ days: ['console_extend_days'] });
    }
    const problem = await refused(
      extend('trial', tenantId, { days: '7', reason: ' please  ', version }),
      400,
    );
    expect(problem.fieldErrors).toEqual({ reason: ['console_reason_short'] });
  });

  it('gives a read-only workspace more grace, and it opens at once', async () => {
    const tenantId = ids['padma-foods'] ?? '';
    const before = await workspaceOf(tenantId);
    // The guard's copy of the plan, with the old grace, as a request a moment ago kept it
    const cache = app.get<Redis>(REDIS);
    const plans = app.get(EntitlementService);
    expect((await plans.forTenant(tenantId)).graceEndsAt).toBe(before.subscription.graceEndsAt);
    expect(await cache.exists(planCacheKey(tenantId))).toBe(1);

    const sent = Date.now();
    const after = await answered(
      extend('grace', tenantId, { days: '5', reason, version: before.subscription.version }),
      200,
      consoleWorkspaceSchema,
    );
    // The plan still ended when it ended: only the grace moves, from today
    expect(after.subscription.accessEndsAt).toBe(before.subscription.accessEndsAt);
    const grace = Date.parse(after.subscription.graceEndsAt ?? '');
    expect(grace).toBeGreaterThanOrEqual(sent + 5 * DAY_MS);
    expect(grace).toBeLessThanOrEqual(Date.now() + 5 * DAY_MS);
    expect(after.subscription.state).toBe('past_due');
    // The copy is gone, so the guard reads the new row at the next request
    expect(await cache.exists(planCacheKey(tenantId))).toBe(0);
    expect((await plans.forTenant(tenantId)).graceEndsAt).toBe(after.subscription.graceEndsAt);
  });

  it('adds more grace to a workspace still in it, from its end', async () => {
    const tenantId = ids['sylhet-tea'] ?? '';
    const before = await workspaceOf(tenantId);
    const after = await answered(
      extend('grace', tenantId, { days: '3', reason, version: before.subscription.version }),
      200,
      consoleWorkspaceSchema,
    );
    expect(Date.parse(after.subscription.graceEndsAt ?? '')).toBe(
      Date.parse(before.subscription.graceEndsAt ?? '') + 3 * DAY_MS,
    );
    const history = await answered(
      as.finance('GET', `/admin/workspaces/${tenantId}/history`),
      200,
      platformAuditPageSchema,
    );
    // Only this workspace's rows: Bogura's and Padma's are on their own pages
    expect(history.items.map((item) => [item.action, item.workspaceId])).toEqual([
      ['workspace.grace_extended', tenantId],
    ]);
  });

  it('refuses the days that do not fit the period', async () => {
    const days = { days: '7', reason };
    const tried = async (which: 'trial' | 'grace', slug: string) => {
      const tenantId = ids[slug] ?? '';
      const { version } = (await workspaceOf(tenantId)).subscription;
      return (await refused(extend(which, tenantId, { ...days, version }), 409)).code;
    };
    // Paid days and the Free plan are not a trial
    expect(await tried('trial', 'karim-pharma')).toBe('console_not_in_trial');
    expect(await tried('trial', 'meghna')).toBe('console_not_in_trial');
    // A trial or paid days still running have no grace yet; the Free plan never has one
    expect(await tried('grace', 'rahman')).toBe('console_not_in_grace');
    expect(await tried('grace', 'karim-pharma')).toBe('console_not_in_grace');
    expect(await tried('grace', 'meghna')).toBe('console_not_in_grace');
  });

  it('refuses trial days while a paid period waits for the trial to end', async () => {
    const tenantId = ids.rahman ?? '';
    // Finance types in a bank transfer for Growth during the trial: its days start when the
    // trial ends (24b's B1), so the period waits
    const choice = { planCode: 'growth', interval: 'month', addons: [] };
    const quote = await answered(
      as.finance('POST', `/admin/workspaces/${tenantId}/bank-transfers/quote`, choice),
      200,
      billingQuoteSchema,
    );
    const res = await as.finance('POST', `/admin/workspaces/${tenantId}/bank-transfers`, {
      ...choice,
      total: quote.total,
      receivedOn: platformDayOf(new Date()),
      bankReference: 'DBBL-FT-2612030042',
    });
    expect(res.statusCode, res.body).toBe(201);

    const workspace = await workspaceOf(tenantId);
    expect(workspace.subscription).toMatchObject({
      state: 'trialing',
      nextPeriod: { plan: { code: 'growth' }, interval: 'month' },
      canExtendTrial: false,
    });
    const problem = await refused(
      extend('trial', tenantId, { days: '7', reason, version: workspace.subscription.version }),
      409,
    );
    expect(problem.code).toBe('console_period_waiting');

    // The list's row says when the trial ends: the stored end is already the waiting period's
    // (24b, decision 52), a month later
    const row = (await everyRow('&search=rahman')).find((one) => one.subdomain === 'rahman');
    const startsAt = workspace.subscription.nextPeriod?.startsAt;
    expect(startsAt).toBeDefined();
    expect(row).toMatchObject({ state: 'trialing', nextPeriodStartsAt: startsAt });
    expect(row?.accessEndsAt).toBe(workspace.subscription.accessEndsAt);
    expect(Date.parse(row?.accessEndsAt ?? '')).toBeGreaterThan(Date.parse(startsAt ?? ''));
  });
});
