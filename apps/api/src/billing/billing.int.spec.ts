import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import type { Auth } from '@omnivo/auth';
import {
  billingUsageSchema,
  type Branch,
  branchSchema,
  GRACE_DAYS,
  meResponseSchema,
  PLAN_FLAG_KEYS,
  PLAN_LIMIT_KEYS,
  type Problem,
  problemSchema,
  roleListSchema,
  TRIAL_DAYS,
  workspacePlanSchema,
} from '@omnivo/contracts';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { AUTH } from '../infra/tokens.js';
import { hashInvitationToken } from '../invitations/invitation-token.js';
import { PlatformDb } from '../platform/platform-db.js';
import { createTestApp, eventually, lockWaitsOfApi, testConfig } from '../testing/app.js';
import {
  entitlementsOf,
  everythingWith,
  makeTestPlan,
  readOnlyState,
  setPlan,
  type TestPlan,
} from '../testing/billing.js';
import {
  startPostgres,
  startRedis,
  type TestPostgres,
  type TestRedis,
} from '../testing/containers.js';
import { bearer, logIn, type SignedIn, signUp } from '../testing/http.js';
import { joinWithoutRoles } from '../testing/workspace.js';
import { EntitlementService } from './entitlement.service.js';
import { FreePlanSweep } from './free-plan-sweep.js';

// Step 24a: the plan's side of the API against a real database: the trial the database starts,
// the plan and usage routes, the guard (read only and the flags), the limits and the hourly move
// of ended trials to the Free plan. The limits of the other documents (POS registers, invoices),
// the approvals, the sync push, the shop's checkout and the report sweep are tested in their own
// modules' files, which already have what those need.
//
// The tests run in order and each sets the plan it needs (setPlan), so a failure is read from the
// first one that failed.

let pg: TestPostgres;
let redis: TestRedis;
let app: NestFastifyApplication;
// The superuser: writes the plan rows (no route does before 24b) and reads what no route shows
let sql: postgres.Sql;
let plan: TestPlan;
// Rahman Garments: the owner, and Nasrin, a member with no role
let owner: SignedIn;
let viewer: SignedIn;
let tenantId: string;
// Nasrin's own workspace, which nothing here changes on purpose
let nasrin: SignedIn;
let nasrinTenantId: string;

function send(
  method: 'GET' | 'POST' | 'PUT' | 'PATCH',
  url: string,
  payload?: object,
  as: SignedIn | null = owner,
) {
  return app.inject({
    method,
    url,
    ...(as && { headers: bearer(as.accessToken) }),
    ...(payload && { payload }),
  });
}

// The status, then the problem body, so a failing test prints what the API said
async function refused(response: ReturnType<typeof send>, status: number): Promise<Problem> {
  const res = await response;
  expect(res.statusCode, res.body).toBe(status);
  return problemSchema.parse(res.json());
}

async function tenantOf(as: SignedIn): Promise<string> {
  return meResponseSchema.parse((await send('GET', '/auth/me', undefined, as)).json()).tenant.id;
}

async function workspacePlan(as = owner) {
  const res = await send('GET', '/billing/plan', undefined, as);
  expect(res.statusCode, res.body).toBe(200);
  return workspacePlanSchema.parse(res.json());
}

async function usage() {
  const res = await send('GET', '/billing/usage');
  expect(res.statusCode, res.body).toBe(200);
  return billingUsageSchema.parse(res.json());
}

function newBranch(code: string, as = owner) {
  return send('POST', '/branches', { code, name: `${code} depot`, phone: '', address: '' }, as);
}

async function branchMade(code: string): Promise<Branch> {
  const res = await newBranch(code);
  expect(res.statusCode, res.body).toBe(201);
  return branchSchema.parse(res.json());
}

function supplierForm(name: string) {
  return {
    code: '',
    name,
    groupId: '',
    contactPerson: '',
    phone: '',
    email: '',
    documentLanguage: 'en',
    bin: '',
    paymentTermsDays: 30,
    address: '',
    bankAccounts: [],
    notes: '',
  };
}

// The subscription row as the database has it
async function subscriptionRow(of: string) {
  const [row] = await sql<
    {
      period_kind: string;
      plan_code: string | null;
      release_number: number | null;
      entitlements: unknown;
      period_started_at: Date;
      access_ends_at: Date | null;
      grace_ends_at: Date | null;
      chosen_plan_code: string | null;
      updated_by: string | null;
      version: number;
    }[]
  >`SELECT * FROM tenant_subscriptions WHERE tenant_id = ${of}`;
  if (!row) throw new Error(`no subscription for ${of}`);
  return row;
}

beforeAll(async () => {
  [pg, redis] = await Promise.all([startPostgres(), startRedis()]);
  app = await createTestApp(testConfig({ databaseUrl: pg.appUrl, redisUrl: redis.url }));
  sql = postgres(pg.superuserUrl, { max: 2, onnotice: () => undefined });
  // From the website's "Start free trial" under Growth
  owner = await signUp(app, {
    companyName: 'Rahman Garments Ltd.',
    workspaceSlug: 'rahman-garments',
    fullName: 'Farhana Rahman',
    email: 'farhana@rahmangarments.com',
    password: 'Gazipur-knit-2026',
    plan: 'growth',
  });
  // A link someone edited by hand: the sign-up still goes through, with no plan kept
  nasrin = await signUp(app, {
    companyName: 'Nasrin Traders',
    workspaceSlug: 'nasrin-traders',
    fullName: 'Nasrin Akter',
    email: 'nasrin@rahmangarments.com',
    password: 'Tongi-store-2026',
    plan: '../admin',
  });
  await joinWithoutRoles(pg.superuserUrl, {
    email: 'nasrin@rahmangarments.com',
    workspace: 'rahman-garments',
  });
  viewer = await logIn(app, {
    workspace: 'rahman-garments',
    email: 'nasrin@rahmangarments.com',
    password: 'Tongi-store-2026',
    keepSignedIn: false,
  });
  tenantId = await tenantOf(owner);
  nasrinTenantId = await tenantOf(nasrin);
  plan = await makeTestPlan(sql);
}, 120_000);

afterAll(async () => {
  await app.close();
  await sql.end();
  await Promise.all([pg.container.stop(), redis.container.stop()]);
});

describe('a new workspace', () => {
  it('starts a trial of TRIAL_DAYS, then GRACE_DAYS, and keeps the plan the website named', async () => {
    // The trigger's days (migration 0095) are written in SQL; these are the contracts' numbers.
    // The two must never drift apart
    const [days] = await sql<{ access: number; grace: number }[]>`
      SELECT extract(epoch FROM access_ends_at - period_started_at)::int / 86400 AS access,
             extract(epoch FROM grace_ends_at - period_started_at)::int / 86400 AS grace
      FROM tenant_subscriptions WHERE tenant_id = ${tenantId}`;
    expect(days).toEqual({ access: TRIAL_DAYS, grace: TRIAL_DAYS + GRACE_DAYS });
    expect(await subscriptionRow(tenantId)).toMatchObject({
      period_kind: 'trial',
      chosen_plan_code: 'growth',
      entitlements: [],
    });
    // Not a plan code: dropped, never refused
    expect((await subscriptionRow(nasrinTenantId)).chosen_plan_code).toBeNull();
  });

  it('answers every member with everything on and no limit, and no plan yet', async () => {
    // A member with no role reads it too: every member's app draws its banners from it
    const answer = await workspacePlan(viewer);
    const row = await subscriptionRow(tenantId);
    expect(answer).toMatchObject({
      status: 'trialing',
      periodKind: 'trial',
      plan: null,
      // Step 24c: no paid period, so no interval, and nothing waits
      interval: null,
      nextPeriod: null,
      chosenPlanCode: 'growth',
      accessEndsAt: row.access_ends_at?.toISOString(),
      graceEndsAt: row.grace_ends_at?.toISOString(),
      entitlements: {
        features: [...PLAN_FLAG_KEYS],
        limits: Object.fromEntries(PLAN_LIMIT_KEYS.map((key) => [key, null])),
      },
    });
    // The server's own clock, for the app to work the status out again later
    expect(Math.abs(Date.parse(answer.serverTime) - Date.now())).toBeLessThan(60_000);
  });

  it('counts the usage only for whoever may pay', async () => {
    const [month] = await sql<{ label: string }[]>`
      SELECT to_char(now() AT TIME ZONE 'Asia/Dhaka', 'YYYY-MM') AS label`;
    expect(await usage()).toEqual({
      items: [
        // Farhana and Nasrin
        { key: 'limit.users', used: 2, limit: null },
        // The head office every workspace starts with
        { key: 'limit.branches', used: 1, limit: null },
        { key: 'limit.pos_registers', used: 0, limit: null },
        { key: 'limit.invoices_per_month', used: 0, limit: null },
      ],
      invoiceMonth: month?.label,
    });
    expect((await refused(send('GET', '/billing/usage', undefined, viewer), 403)).code).toBe(
      'permission_missing',
    );
  });
});

describe('the plan guard', () => {
  const noPurchase = () =>
    entitlementsOf({
      flags: PLAN_FLAG_KEYS.filter((key) => key !== 'feature.purchase'),
      limits: Object.fromEntries(PLAN_LIMIT_KEYS.map((key) => [key, null])),
    });

  it('closes a route that starts work when the plan lacks its flag, and names the flag', async () => {
    await setPlan(app, sql, tenantId, {
      kind: 'paid',
      plan,
      entitlements: noPurchase(),
    });
    const problem = await refused(send('POST', '/suppliers', supplierForm('Padma Yarn')), 403);
    expect(problem).toMatchObject({
      code: 'plan_feature_missing',
      params: { feature: 'feature.purchase' },
    });
    // Reading stays open: the suppliers made before are still the workspace's
    expect((await send('GET', '/suppliers')).statusCode).toBe(200);
    // A write no flag closes goes on
    expect((await send('PATCH', '/me/preferences', { theme: 'dark' })).statusCode).toBe(200);
  });

  it('answers a person without the permission first, before the plan', async () => {
    const problem = await refused(
      send('POST', '/suppliers', supplierForm('Padma Yarn'), viewer),
      403,
    );
    expect(problem.code).toBe('permission_missing');
  });

  it('opens the route the moment a plan with the flag is in place', async () => {
    // The guard keeps the plan in Redis; setPlan clears it after its write, as 24b's payment will
    await workspacePlan();
    await setPlan(app, sql, tenantId, {
      kind: 'paid',
      plan,
      entitlements: everythingWith(),
    });
    expect((await send('POST', '/suppliers', supplierForm('Padma Yarn'))).statusCode).toBe(201);
  });

  it('keeps every right in the grace days, and says the plan is past due', async () => {
    await setPlan(app, sql, tenantId, {
      kind: 'paid',
      plan,
      entitlements: everythingWith(),
      endsInDays: -2,
    });
    expect((await workspacePlan()).status).toBe('past_due');
    expect((await send('POST', '/suppliers', supplierForm('Meghna Dye'))).statusCode).toBe(201);
  });

  it('refuses every write but a few while read only, and still reads', async () => {
    // Read only AND without the purchase flag: "read only" comes first, because paying opens both
    await setPlan(app, sql, tenantId, {
      kind: 'paid',
      plan,
      entitlements: noPurchase(),
      endsInDays: -10,
    });
    expect((await workspacePlan()).status).toBe('read_only');
    for (const write of [
      newBranch('GZP'),
      send('POST', '/suppliers', supplierForm('Jamuna Thread')),
    ]) {
      expect((await refused(write, 423)).code).toBe('workspace_read_only');
    }
    expect((await send('GET', '/branches')).statusCode).toBe(200);
    expect((await send('GET', '/billing/usage')).statusCode).toBe(200);
    // The writes READ_ONLY_ALLOWED_ROUTES keeps open: the person's own settings, the bell
    expect((await send('PATCH', '/me/preferences', { theme: 'light' })).statusCode).toBe(200);
    expect((await send('POST', '/notifications/read-all')).statusCode).toBeLessThan(300);
    // Still the permission first
    expect((await refused(newBranch('GZP', viewer), 403)).code).toBe('permission_missing');
  });

  it('leaves another workspace of the same person alone', async () => {
    expect((await newBranch('TNG', nasrin)).statusCode).toBe(201);
  });
});

describe('the limits', () => {
  it('counts the branches in use, and archiving one makes room', async () => {
    await setPlan(app, sql, tenantId, {
      kind: 'paid',
      plan,
      entitlements: everythingWith({ 'limit.branches': 2 }),
    });
    const gazipur = await branchMade('GZP');
    const problem = await refused(newBranch('CTG'), 403);
    expect(problem).toMatchObject({
      code: 'plan_limit_reached',
      params: { limit: 2, key: 'limit.branches' },
    });

    const archived = await send('POST', `/branches/${gazipur.id}/archive`, {
      version: gazipur.version,
    });
    expect(archived.statusCode, archived.body).toBe(200);
    await branchMade('CTG');
    // Back in use, it would be the third
    const back = send('POST', `/branches/${gazipur.id}/restore`, {
      version: branchSchema.parse(archived.json()).version,
    });
    expect((await refused(back, 403)).code).toBe('plan_limit_reached');
    expect((await usage()).items).toContainEqual({ key: 'limit.branches', used: 2, limit: 2 });
  });

  it('lets one of two branches made at the same moment through', async () => {
    // Room for one more
    await setPlan(app, sql, tenantId, {
      kind: 'paid',
      plan,
      entitlements: everythingWith({ 'limit.branches': 3 }),
    });
    // The gate: while the test holds this lock nobody can add a branch, but anyone can count them.
    // Both requests are sent and the gate opens only once both wait. Without the limit's advisory
    // lock both would wait at the insert, each having counted 2 of 3, and both would pass. With it
    // the second waits at the advisory lock, and counts again after the first one's commit
    const gate = await sql.begin(async (tx) => {
      await tx`LOCK TABLE branches IN SHARE MODE`;
      const sent = Promise.all([newBranch('SYL'), newBranch('KHL')]);
      await eventually(async () => {
        expect(await lockWaitsOfApi(tx)).toBe(2);
      });
      // Wrapped: a promise returned alone would be awaited before the gate opens
      return { sent };
    });
    const answers = await gate.sent;
    expect(answers.map((res) => res.statusCode).sort()).toEqual([201, 403]);
    expect((await usage()).items).toContainEqual({ key: 'limit.branches', used: 3, limit: 3 });
  });

  it('counts an open invitation as a seat', async () => {
    // Any role: an invitation needs one, and the plan does not care which
    const roles = roleListSchema.parse((await send('GET', '/roles')).json()).items;
    const roleIds = roles.slice(-1).map((role) => role.id);
    // Farhana and Nasrin, and room for one more
    await setPlan(app, sql, tenantId, {
      kind: 'paid',
      plan,
      entitlements: everythingWith({ 'limit.users': 3 }),
    });
    const tanvir = await send('POST', '/invitations', {
      email: 'tanvir@rahmangarments.com',
      roleIds,
    });
    expect(tanvir.statusCode, tanvir.body).toBe(201);
    const problem = await refused(
      send('POST', '/invitations', { email: 'karim@rahmangarments.com', roleIds }),
      403,
    );
    expect(problem).toMatchObject({ params: { limit: 3, key: 'limit.users' } });
    expect((await usage()).items).toContainEqual({ key: 'limit.users', used: 3, limit: 3 });
  });

  it('refuses a join that a smaller plan has no seat for, and keeps no account', async () => {
    // The link Tanvir got. No worker runs here, so the test gives the invitation a token it knows
    const token = 'billing-test-invitation-token-0000000000001';
    await sql`
      UPDATE invitations SET token_hash = ${hashInvitationToken(token)}
      WHERE email = 'tanvir@rahmangarments.com'`;
    const accept = () =>
      send(
        'POST',
        '/invitations/accept',
        { account: 'new', token, fullName: 'Tanvir Hossain', password: 'Konabari-cut-2026' },
        null,
      );
    const tanvirAccounts = async () =>
      (await sql`SELECT 1 FROM users WHERE email = 'tanvir@rahmangarments.com'`).length;

    // Sent under a 3-user plan, opened under a 2-user one: the members alone are 2 already
    await setPlan(app, sql, tenantId, {
      kind: 'paid',
      plan,
      entitlements: everythingWith({ 'limit.users': 2 }),
    });
    expect((await refused(accept(), 403)).code).toBe('plan_limit_reached');
    expect(await tanvirAccounts()).toBe(0);

    // A public route, which no guard of the plan sees: the join checks read only itself
    await setPlan(app, sql, tenantId, readOnlyState(plan));
    expect((await refused(accept(), 423)).code).toBe('workspace_read_only');
    expect(await tanvirAccounts()).toBe(0);

    // Counted by the members, not the open invitations: his own seat is the third
    await setPlan(app, sql, tenantId, {
      kind: 'paid',
      plan,
      entitlements: everythingWith({ 'limit.users': 3 }),
    });
    const joined = await accept();
    expect(joined.statusCode, joined.body).toBe(200);
    expect((await usage()).items).toContainEqual({ key: 'limit.users', used: 3, limit: 3 });
  });
});

describe('the trial-to-Free sweep', () => {
  let sweep: FreePlanSweep;
  // A Catalog Manager's token, to publish the Free plan through the console's own routes
  let catalog: string;

  function staffSend(method: 'POST', url: string, payload: object) {
    return app.inject({ method, url, headers: bearer(catalog), payload });
  }

  beforeAll(async () => {
    // The worker's job, made with the API's own PlatformDb and cache: the same classes the worker
    // provides (worker.module.ts), without starting a worker
    sweep = new FreePlanSweep(app.get(PlatformDb), app.get(EntitlementService));
    const [user] = await sql<{ id: string }[]>`
      SELECT id FROM users WHERE email = 'farhana@rahmangarments.com'`;
    if (!user) throw new Error('no Farhana');
    await sql`INSERT INTO platform_staff (user_id, role) VALUES (${user.id}, 'catalog_manager')`;
    catalog = (
      await app.get<Auth>(AUTH).signStaffToken({
        userId: user.id,
        sessionId: '0192f0c4-7b6e-7c1a-9d2e-3f4a5b6c7d92',
      })
    ).token;
  });

  it('moves nobody while the newest release has no Free plan', async () => {
    // Rahman's trial ended yesterday; the newest release (makeTestPlan's) sells nothing
    await setPlan(app, sql, tenantId, { kind: 'trial', endsInDays: -1 });
    expect(await sweep.run()).toBe(0);
    expect((await subscriptionRow(tenantId)).period_kind).toBe('trial');
  });

  it('moves an ended trial to the Free plan of the newest release, from the day it ended', async () => {
    // A paid plan first in the release's order, then the Free one: the sweep must pick by price
    const form = (code: string, month: string, entitlements: object[]) => ({
      type: 'plan',
      code,
      name: { en: code === 'free' ? 'Free' : 'Growth', bn: '' },
      audience: { en: 'A shop', bn: '' },
      bullets: [],
      badge: null,
      highlight: false,
      showOnWebsite: true,
      contactSales: false,
      prices: { month, year: '' },
      entitlements,
    });
    for (const product of [
      form('growth', '2500', [{ key: 'feature.pos', limit: null }]),
      form('free', '0', [
        { key: 'feature.pos', limit: null },
        { key: 'limit.users', limit: 3 },
      ]),
    ]) {
      const made = await staffSend('POST', '/admin/plans', product);
      expect(made.statusCode, made.body).toBe(201);
    }
    const published = await staffSend('POST', '/admin/plan-releases', {
      note: '',
      basedOn: plan.releaseNumber,
    });
    expect(published.statusCode, published.body).toBe(201);

    // The guard's copy says "past due" now (the trial ended yesterday)
    expect((await workspacePlan()).status).toBe('past_due');
    const before = await subscriptionRow(tenantId);
    const nasrinBefore = await subscriptionRow(nasrinTenantId);

    expect(await sweep.run()).toBe(1);
    const after = await subscriptionRow(tenantId);
    expect(after).toMatchObject({
      period_kind: 'free',
      plan_code: 'free',
      release_number: plan.releaseNumber + 1,
      entitlements: [
        { key: 'feature.pos', limit: null },
        { key: 'limit.users', limit: 3 },
      ],
      access_ends_at: null,
      grace_ends_at: null,
      updated_by: null,
      version: before.version + 1,
      // The day the website asked about stays
      chosen_plan_code: 'growth',
    });
    // The free period began when the trial ended, not when the sweep ran
    expect(after.period_started_at).toEqual(before.access_ends_at);
    // A trial still running stays as it was
    expect(await subscriptionRow(nasrinTenantId)).toEqual(nasrinBefore);

    // The cached copy was cleared after the commit: the next request reads the Free plan
    expect(await workspacePlan()).toMatchObject({
      status: 'active',
      periodKind: 'free',
      plan: { code: 'free', name: { en: 'Free' } },
      accessEndsAt: null,
      entitlements: {
        features: ['feature.pos'],
        limits: {
          'limit.users': 3,
          'limit.branches': 0,
          'limit.pos_registers': 0,
          'limit.invoices_per_month': 0,
        },
      },
    });
    // And it does what the Free plan says: no purchase, and no new branch (0)
    expect((await refused(send('POST', '/suppliers', supplierForm('Karnaphuli')), 403)).code).toBe(
      'plan_feature_missing',
    );
    expect((await refused(newBranch('RNG'), 403)).code).toBe('plan_limit_reached');
  });

  it('moves nobody twice, and nobody from a release it cannot read', async () => {
    expect(await sweep.run()).toBe(0);
    // Nasrin's trial ends too, but the newest release was written by code that reads it otherwise
    await setPlan(app, sql, nasrinTenantId, { kind: 'trial', endsInDays: -1 });
    await sql`
      INSERT INTO plan_releases (id, number, snapshot)
      VALUES (gen_random_uuid(), ${plan.releaseNumber + 2},
              '{"format": 1, "products": [{"code": 42}]}')`;
    expect(await sweep.run()).toBe(0);
    expect((await subscriptionRow(nasrinTenantId)).period_kind).toBe('trial');
  });
});
