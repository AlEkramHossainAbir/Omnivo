import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import type { Auth } from '@omnivo/auth';
import {
  planDraftSchema,
  planPreviewLinkSchema,
  planPriceHistorySchema,
  type PlanProduct,
  type PlanProductFormValues,
  planProductListSchema,
  planProductSchema,
  planReleasePageSchema,
  planReleaseSchema,
  planReleaseSummarySchema,
  type Problem,
  problemSchema,
  publicPlanCatalogSchema,
  publicPlanSchema,
  type StaffRole,
} from '@omnivo/contracts';
import { Queue } from 'bullmq';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { AUTH } from '../infra/tokens.js';
import { createTestApp, testConfig } from '../testing/app.js';
import {
  startPostgres,
  startRedis,
  type TestPostgres,
  type TestRedis,
} from '../testing/containers.js';
import { bearer, type SignedIn, signUp } from '../testing/http.js';
import { WEBSITE_PURGE_JOB, WEBSITE_QUEUE } from '../website/website-purge-job.js';

// Step 23a: the plans API end to end, against a real database (migrations 0090 and 0091 included).
// The tests in "the draft, publish and the website" run in order and build on each other, like a
// catalog manager's day: add plans, change a price, publish, preview, publish again, put an older
// release back.

let pg: TestPostgres;
let redis: TestRedis;
let app: NestFastifyApplication;
// The superuser, for what no route does: adding staff (23b's command line does that), ending a
// preview link early, filling the table to its limit
let sql: postgres.Sql;
let member: SignedIn;
// Filled in beforeAll. catalog = a Catalog Manager, support = Support (reads only), nobody = a
// signed-in person who is not staff, leaver = a Catalog Manager who loses the role later
const tokens = { catalog: '', support: '', nobody: '', leaver: '' };

async function userIdOf(email: string): Promise<string> {
  const [user] = await sql<{ id: string }[]>`SELECT id FROM users WHERE email = ${email}`;
  if (!user) throw new Error(`No user ${email}`);
  return user.id;
}

// A staff token as the Admin console's sign-in will make it in 23b. The staff row comes first,
// as the superuser: no route adds staff
async function staffToken(email: string, role: StaffRole | null): Promise<string> {
  const userId = await userIdOf(email);
  if (role !== null) {
    await sql`INSERT INTO platform_staff (user_id, role) VALUES (${userId}, ${role})`;
  }
  const { token } = await app.get<Auth>(AUTH).signStaffToken({
    userId,
    sessionId: '0192f0c4-7b6e-7c1a-9d2e-3f4a5b6c7d91',
  });
  return token;
}

// A request as the Catalog Manager unless a token is given. '' sends no Authorization header
function send(
  method: 'GET' | 'POST' | 'PUT',
  url: string,
  payload?: object,
  token: string = tokens.catalog,
) {
  return app.inject({
    method,
    url,
    headers: token === '' ? {} : bearer(token),
    ...(payload && { payload }),
  });
}

// The status, then the problem body, so a failing test prints what the API said
async function refused(response: ReturnType<typeof send>, status: number): Promise<Problem> {
  const res = await response;
  expect(res.statusCode, res.body).toBe(status);
  return problemSchema.parse(res.json());
}

type Fields = Omit<PlanProductFormValues, 'type'>;

// The form as a person fills it in, for a plan with one month price and two entitlements
function fields(code: string, changes: Partial<Fields> = {}): Fields {
  return {
    code,
    name: { en: code.toUpperCase(), bn: '' },
    audience: { en: `For ${code}`, bn: '' },
    bullets: [{ en: 'Sales and stock', bn: 'বিক্রি আর স্টক' }],
    badge: null,
    highlight: false,
    showOnWebsite: true,
    contactSales: false,
    prices: { month: '1500', year: '' },
    entitlements: [
      { key: 'feature.pos', limit: null },
      { key: 'limit.users', limit: 5 },
    ],
    ...changes,
  };
}

function create(code: string, changes: Partial<Fields> = {}) {
  return send('POST', '/admin/plans', { type: 'plan', ...fields(code, changes) });
}

async function product(id: string): Promise<PlanProduct> {
  return planProductSchema.parse((await send('GET', `/admin/plans/${id}`)).json());
}

// Save the form. The version is the product's current one unless a test passes an old one
async function edit(id: string, code: string, changes: Partial<Fields>, version?: number) {
  return send('PUT', `/admin/plans/${id}`, {
    ...fields(code, changes),
    version: version ?? (await product(id)).version,
  });
}

function publish(basedOn: number | null, note = '', token = tokens.catalog) {
  return send('POST', '/admin/plan-releases', { note, basedOn }, token);
}

async function website() {
  const res = await app.inject({ method: 'GET', url: '/public/v1/plans' });
  expect(res.statusCode, res.body).toBe(200);
  return res;
}

beforeAll(async () => {
  [pg, redis] = await Promise.all([startPostgres(), startRedis()]);
  sql = postgres(pg.superuserUrl, { max: 2 });
  app = await createTestApp(testConfig({ databaseUrl: pg.appUrl, redisUrl: redis.url }));
  member = await signUp(app, {
    companyName: 'Rahman Garments',
    workspaceSlug: 'rahman',
    fullName: 'Farhana Rahman',
    email: 'farhana@rahman.test',
    password: 'correct horse battery',
  });
  // Staff are users like everyone else (decision 9), so each signs up first. The workspace that
  // sign-up makes does not matter here
  const people = [
    ['catalog', 'catalog_manager', 'Nusrat Jahan'],
    ['support', 'support', 'Sumi Akter'],
    ['nobody', null, 'Karim Uddin'],
    ['leaver', 'catalog_manager', 'Tanvir Hasan'],
  ] as const;
  for (const [key, role, fullName] of people) {
    const email = `${key}@omnivo.test`;
    await signUp(app, {
      companyName: `${fullName} Traders`,
      workspaceSlug: `staff-${key}`,
      fullName,
      email,
      password: 'correct horse battery',
    });
    tokens[key] = await staffToken(email, role);
  }
}, 180_000);

afterAll(async () => {
  await app.close();
  await sql.end();
  await Promise.all([pg.container.stop(), redis.container.stop()]);
});

describe('who may open the console', () => {
  it('refuses no token, a member token and a non-staff token', async () => {
    // 401 without a staff token at all; 403 for a real staff token of someone not on the team
    expect((await refused(send('GET', '/admin/plans', undefined, ''), 401)).code).toBe(
      'staff_only',
    );
    const asMember = send('GET', '/admin/plans', undefined, member.accessToken);
    expect((await refused(asMember, 401)).code).toBe('staff_only');
    const asNobody = send('GET', '/admin/plans', undefined, tokens.nobody);
    expect((await refused(asNobody, 403)).code).toBe('staff_only');
  });

  it('lets support read but not change', async () => {
    expect((await send('GET', '/admin/plans', undefined, tokens.support)).statusCode).toBe(200);
    const write = send('POST', '/admin/plans', { type: 'plan', ...fields('x1') }, tokens.support);
    expect((await refused(write, 403)).code).toBe('staff_permission_missing');
  });

  it('keeps the two kinds of token apart', async () => {
    // A staff token opens no workspace: its audience is the console's (decision 9)
    const workspace = send('GET', '/members', undefined, tokens.catalog);
    expect((await refused(workspace, 401)).code).toBe('sign_in_required');
    // A public route needs no token, and a staff token there changes nothing
    const site = await send('GET', '/public/v1/plans', undefined, tokens.catalog);
    expect(site.statusCode, site.body).toBe(200);
  });

  it('closes at once when the role is taken away or the account deleted', async () => {
    // The guard reads the role on every request (decision 27), so the token still being valid for
    // 15 minutes does not matter
    const leaverId = await userIdOf('leaver@omnivo.test');
    expect((await send('GET', '/admin/plans', undefined, tokens.leaver)).statusCode).toBe(200);
    await sql`DELETE FROM platform_staff WHERE user_id = ${leaverId}`;
    const noRole = send('GET', '/admin/plans', undefined, tokens.leaver);
    expect((await refused(noRole, 403)).code).toBe('staff_only');

    await sql`INSERT INTO platform_staff (user_id, role) VALUES (${leaverId}, 'catalog_manager')`;
    await sql`UPDATE users SET deleted_at = now() WHERE id = ${leaverId}`;
    const deleted = send('GET', '/admin/plans', undefined, tokens.leaver);
    expect((await refused(deleted, 403)).code).toBe('staff_only');
  });
});

describe('the draft, publish and the website', () => {
  let starterId = '';
  let growthId = '';

  it('shows no pricing before the first publish', async () => {
    expect(publicPlanCatalogSchema.parse((await website()).json())).toEqual({
      release: null,
      publishedAt: null,
      preview: false,
      products: [],
    });
  });

  it('adds products last, refuses a taken code and a price on Talk to us', async () => {
    const starter = planProductSchema.parse((await create('starter')).json());
    // The code is lower-cased by the contract, so "Growth" and "growth" are one code
    const growthRes = await create('Growth', { prices: { month: '3000', year: '30000' } });
    const growth = planProductSchema.parse(growthRes.json());
    starterId = starter.id;
    growthId = growth.id;
    expect([starter.sortOrder, growth.sortOrder]).toEqual([1, 2]);
    expect(growth.code).toBe('growth');
    expect(growth.prices.map((price) => [price.interval, price.amount])).toEqual([
      ['month', '3000.0000'],
      ['year', '30000.0000'],
    ]);

    expect((await refused(create('starter'), 409)).code).toBe('plan_code_taken');
    const talk = await refused(create('enterprise', { contactSales: true }), 400);
    expect(talk.fieldErrors).toMatchObject({ 'prices.month': ['plan_price_not_allowed'] });
  });

  it('keeps the price row when the amount is the same, makes a new one when it changes', async () => {
    const before = await product(starterId);
    // 1500.00 is 1500: the same amount, so the same row (decision 31)
    const sameRes = await edit(starterId, 'starter', { prices: { month: '1500.00', year: '' } });
    const same = planProductSchema.parse(sameRes.json());
    expect(same.prices[0]?.id).toBe(before.prices[0]?.id);

    const raisedRes = await edit(starterId, 'starter', { prices: { month: '1800', year: '' } });
    const raised = planProductSchema.parse(raisedRes.json());
    expect(raised.prices[0]?.id).not.toBe(before.prices[0]?.id);

    // Newest first. The old row stays for good: it is in nothing now, but it was
    const history = planPriceHistorySchema.parse(
      (await send('GET', `/admin/plans/${starterId}/prices`)).json(),
    );
    expect(history.items.map((row) => [row.amount, row.draft, row.live])).toEqual([
      ['1800.0000', true, false],
      ['1500.0000', false, false],
    ]);
    expect(history.items[0]?.createdBy?.name).toBe('Nusrat Jahan');

    // A form opened before these saves
    const stale = edit(starterId, 'starter', {}, before.version);
    expect((await refused(stale, 409)).code).toBe('version_conflict');
  });

  it('moves growth up in one statement', async () => {
    const growth = await product(growthId);
    const moveRes = await send('POST', `/admin/plans/${growthId}/move`, {
      direction: 'up',
      version: growth.version,
    });
    const list = planProductListSchema.parse(moveRes.json());
    expect(list.items.map((item) => [item.code, item.sortOrder])).toEqual([
      ['growth', 1],
      ['starter', 2],
    ]);
    // Already first
    const again = send('POST', `/admin/plans/${growthId}/move`, {
      direction: 'up',
      version: list.items[0]?.version,
    });
    expect((await refused(again, 409)).code).toBe('plan_move_edge');
  });

  it('publishes, then refuses the same again, a stale basedOn and support', async () => {
    const draft = planDraftSchema.parse((await send('GET', '/admin/plan-draft')).json());
    expect(draft.live).toBeNull();
    expect(draft.changes.map((change) => [change.code, change.kind])).toEqual([
      ['growth', 'added'],
      ['starter', 'added'],
    ]);

    const first = await publish(null, 'First prices');
    expect(first.statusCode, first.body).toBe(201);
    const release = planReleaseSummarySchema.parse(first.json());
    expect(release).toMatchObject({ number: 1, products: 2, note: 'First prices' });
    expect(release.restoredFrom).toBeNull();
    expect(release.publishedBy?.name).toBe('Nusrat Jahan');

    // Nothing changed since release 1
    expect((await refused(publish(1), 409)).code).toBe('plan_release_unchanged');
    // Someone who still sees "nothing published yet"
    expect((await refused(publish(null), 409)).code).toBe('plan_release_conflict');
    expect((await refused(publish(1, '', tokens.support), 403)).code).toBe(
      'staff_permission_missing',
    );
  });

  it('shows the website only what the pricing page draws', async () => {
    const res = await website();
    const body: unknown = res.json();
    // Exactly the contract's keys: no note, no publisher, no product id, no entitlements. Checked
    // on the raw answer, because a schema's parse would drop an extra key quietly
    expect(Object.keys(body as object).sort()).toEqual([
      'preview',
      'products',
      'publishedAt',
      'release',
    ]);
    const site = publicPlanCatalogSchema.parse(body);
    expect(site.release).toBe(1);
    expect(site.products.map((plan) => plan.code)).toEqual(['growth', 'starter']);
    const rawProducts = (body as { products: object[] }).products;
    for (const plan of rawProducts) {
      expect(Object.keys(plan).sort()).toEqual(Object.keys(publicPlanSchema.shape).sort());
    }
  });

  it('locks a released code, and archive and restore keep the places without a gap', async () => {
    const starter = await product(starterId);
    expect(starter.released).toBe(true);
    const renamed = edit(starterId, 'basic', { prices: { month: '1800', year: '' } });
    expect((await refused(renamed, 409)).fieldErrors).toEqual({ code: ['plan_code_locked'] });

    const growth = await product(growthId);
    const archived = planProductSchema.parse(
      (await send('POST', `/admin/plans/${growthId}/archive`, { version: growth.version })).json(),
    );
    expect(archived.sortOrder).toBeNull();
    expect(archived.archivedAt).not.toBeNull();
    // Starter closed the gap: first again
    const current = planProductListSchema.parse((await send('GET', '/admin/plans')).json());
    expect(current.items.map((item) => [item.code, item.sortOrder])).toEqual([['starter', 1]]);

    // Back at the end, not at its old place
    const restored = planProductSchema.parse(
      (
        await send('POST', `/admin/plans/${growthId}/restore`, { version: archived.version })
      ).json(),
    );
    expect(restored.sortOrder).toBe(2);
    const twice = send('POST', `/admin/plans/${growthId}/restore`, { version: restored.version });
    expect((await refused(twice, 409)).code).toBe('plan_not_archived');
  });

  it('previews the draft by token, and refuses a wrong or ended one the same way', async () => {
    const linkRes = await send('POST', '/admin/plan-draft/preview');
    expect(linkRes.statusCode, linkRes.body).toBe(201);
    const link = planPreviewLinkSchema.parse(linkRes.json());
    const preview = (token: string) =>
      app.inject({ method: 'POST', url: '/public/v1/plans/preview', payload: { token } });

    const drawn = await preview(link.token);
    expect(drawn.statusCode, drawn.body).toBe(200);
    const catalog = publicPlanCatalogSchema.parse(drawn.json());
    // The draft's order (starter first since the archive), not release 1's
    expect(catalog).toMatchObject({ release: null, preview: true });
    expect(catalog.products.map((plan) => plan.code)).toEqual(['starter', 'growth']);

    const wrong = await preview('x'.repeat(43));
    expect(wrong.statusCode).toBe(404);
    expect(problemSchema.parse(wrong.json()).code).toBe('plan_preview_invalid');

    // Ended: moved 20 minutes back, past its 15 (created_at too, for the table's check)
    await sql`
      UPDATE plan_preview_tokens
      SET created_at = now() - interval '20 minutes', expires_at = now() - interval '5 minutes'`;
    const ended = await preview(link.token);
    expect(ended.statusCode).toBe(404);
    expect(problemSchema.parse(ended.json()).code).toBe('plan_preview_invalid');
  });

  it('publishes a second release, pages the list and puts the first back', async () => {
    const draft = planDraftSchema.parse((await send('GET', '/admin/plan-draft')).json());
    expect(draft.changes.map((change) => [change.code, change.kind, change.fields])).toEqual([
      ['starter', 'changed', ['order']],
      ['growth', 'changed', ['order']],
    ]);
    const second = planReleaseSummarySchema.parse((await publish(1)).json());
    expect(second.number).toBe(2);

    // Newest first, one a page
    const page = planReleasePageSchema.parse(
      (await send('GET', '/admin/plan-releases?limit=1')).json(),
    );
    expect(page.items.map((item) => item.number)).toEqual([2]);
    expect(page.nextCursor).not.toBeNull();
    const nextRes = await send(
      'GET',
      `/admin/plan-releases?limit=1&cursor=${page.nextCursor ?? ''}`,
    );
    const firstId = planReleasePageSchema.parse(nextRes.json()).items[0]?.id ?? '';
    // A cursor the API never made
    const junk = send('GET', '/admin/plan-releases?cursor=bm90LWpzb24');
    expect((await refused(junk, 400)).code).toBe('invalid_cursor');

    const back = await send('POST', `/admin/plan-releases/${firstId}/restore`, {
      note: 'Undo',
      basedOn: 2,
    });
    expect(back.statusCode, back.body).toBe(201);
    expect(planReleaseSummarySchema.parse(back.json())).toMatchObject({
      number: 3,
      restoredFrom: 1,
    });
    // Release 3 shows what release 1 showed, so putting release 1 back again changes nothing
    const again = send('POST', `/admin/plan-releases/${firstId}/restore`, {
      note: '',
      basedOn: 3,
    });
    expect((await refused(again, 409)).code).toBe('plan_release_unchanged');

    const one = planReleaseSchema.parse(
      (await send('GET', `/admin/plan-releases/${firstId}`)).json(),
    );
    expect(one.snapshot.products.map((plan) => plan.code)).toEqual(['growth', 'starter']);
    expect(publicPlanCatalogSchema.parse((await website()).json()).release).toBe(3);
  });

  it('lets only one of two publishes at once through', async () => {
    await edit(growthId, 'growth', {
      highlight: true,
      prices: { month: '3000', year: '30000' },
    });
    // Both saw release 3. The draft's lock makes the second wait; it then sees release 4 and is
    // refused instead of publishing over a release its person never saw
    const answers = await Promise.all([publish(3), publish(3)]);
    expect(answers.map((answer) => answer.statusCode).sort()).toEqual([201, 409]);
  });

  // Step 23c: every release so far (two publishes, a put back, the publish that won the race) asked
  // the worker to clear the website's page from the CDN, once each. The refused ones asked nothing.
  // No worker runs in this test, so the jobs wait in Redis as the API left them
  it('asks the worker to clear the website once after each release, and never for a refusal', async () => {
    const queue = new Queue(WEBSITE_QUEUE, { connection: { url: redis.url } });
    try {
      const jobs = await queue.getJobs(['waiting', 'delayed', 'active', 'completed', 'failed']);
      const seen = jobs
        .map((job) => ({ id: job.id, name: job.name, data: job.data as unknown }))
        .sort((a, b) => String(a.id).localeCompare(String(b.id)));
      expect(seen).toEqual(
        [1, 2, 3, 4].map((release) => ({
          id: `purge-release-${String(release)}`,
          name: WEBSITE_PURGE_JOB,
          data: { release },
        })),
      );
      // Tries enough to ride out a Cloudflare hiccup, and no more than the CDN's own 5 minutes
      expect(jobs[0]?.opts).toMatchObject({
        attempts: 5,
        backoff: { type: 'exponential', delay: 10_000 },
      });
    } finally {
      await queue.close();
    }
  });

  it('empties both prices for Talk to us in one save, and hides a plan off the website', async () => {
    const talkRes = await edit(growthId, 'growth', {
      contactSales: true,
      prices: { month: '', year: '' },
    });
    expect(talkRes.statusCode, talkRes.body).toBe(200);
    expect(planProductSchema.parse(talkRes.json()).prices).toEqual([]);
    // A plan for one client: published, bought by a direct link, not on the pricing page
    const hidden = await create('rahman_custom', { showOnWebsite: false });
    expect(hidden.statusCode, hidden.body).toBe(201);

    expect((await publish(4)).statusCode).toBe(201);
    const site = publicPlanCatalogSchema.parse((await website()).json());
    expect(site.release).toBe(5);
    expect(site.products.map((plan) => [plan.code, plan.contactSales, plan.prices])).toEqual([
      ['starter', false, [expect.objectContaining({ interval: 'month', amount: '1800.0000' })]],
      ['growth', true, []],
    ]);
  });

  it('wrote the platform audit log, and nothing into a workspace log', async () => {
    const rows = await sql<{ action: string }[]>`SELECT action FROM platform_audit_logs`;
    expect(new Set(rows.map((row) => row.action))).toEqual(
      new Set([
        'plan.created',
        'plan.updated',
        'plan.moved',
        'plan.archived',
        'plan.restored',
        'plan_release.published',
        'plan_release.restored',
        'plan_preview.created',
      ]),
    );
    const [workspaceRows] = await sql<{ n: number }[]>`
      SELECT count(*)::int AS n FROM audit_logs WHERE action LIKE 'plan%'`;
    expect(workspaceRows?.n).toBe(0);
  });
});

describe('the size of the catalog', () => {
  it('refuses a product past 100, archived ones counted', async () => {
    // Three products so far. 97 archived ones by SQL make 100: archived ones stay in the table
    // for good, so they count
    await sql`
      INSERT INTO plan_products (id, code, type, name_en, audience_en, sort_order, archived_at)
      SELECT gen_random_uuid(), 'old_' || n, 'plan', 'Old ' || n, 'An old plan', NULL, now()
      FROM generate_series(1, 97) AS n`;
    expect((await refused(create('one_more'), 409)).code).toBe('plan_too_many');
  });
});
