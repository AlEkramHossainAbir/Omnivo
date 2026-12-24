import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import {
  consoleDesignPageSchema,
  type ConsoleWorkspace,
  consoleWorkspaceSchema,
  problemSchema,
  storefrontDesignChoiceSchema,
  type StorefrontSettingsFormValues,
} from '@omnivo/contracts';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { z } from 'zod';

import { createTestApp, testConfig } from '../testing/app.js';
import {
  answered,
  publishTestRelease,
  refused,
  type Send,
  sender,
  staffMember,
} from '../testing/console.js';
import {
  startPostgres,
  startRedis,
  type TestPostgres,
  type TestRedis,
} from '../testing/containers.js';
import { bearer, type SignedIn, signUp } from '../testing/http.js';
import { tenantIdOf } from '../testing/storefront.js';

// Step 42: the one template of each workspace, picked by a super admin alone. Sunan Mart has set its
// shop up with its own colors; Rahman Garments has not set one up. The describes
// run in order and build on each other.

let pg: TestPostgres;
let redis: TestRedis;
let app: NestFastifyApplication;
let sql: postgres.Sql;
const as = {} as Record<'superAdmin' | 'catalog' | 'support', Send>;
let nadiaId: string;
let sadia: SignedIn;
let farhana: SignedIn;
let sunanId: string;
let rahmanId: string;

// Rahman's first save on Shop settings, as the ERP's form sends it. No design in it: the API takes
// that from what the team gave the workspace
const SHOP_INPUT: Omit<StorefrontSettingsFormValues, 'version'> = {
  subdomain: 'rahman',
  name: 'Rahman Fashion',
  language: 'en',
  hotline: '09612-222222',
  address: 'Mirpur 10, Dhaka',
  facebookUrl: '',
  instagramUrl: '',
  xUrl: '',
  linkedinUrl: '',
  defaultWarehouseId: '',
  deliveryZones: [{ id: null, name: 'Inside Dhaka', charge: '80' }],
  freeDeliveryFrom: '',
  minimumOrder: '',
  paymentMethods: ['cod'],
  deliveryVariantId: '',
};

const REASON = 'The owner asked for it by phone';

const assign = (tenantId: string, design: string, send: Send = as.superAdmin) =>
  send('POST', `/admin/workspaces/${tenantId}/design`, { design, reason: REASON });

const list = (query = '') =>
  answered(as.superAdmin('GET', `/admin/designs${query}`), 200, consoleDesignPageSchema);

// Everything of Sunan's shop but what a template change may move
async function shopRow() {
  const [row] = await sql<{ rest: unknown; design: string; version: number }[]>`
    SELECT to_jsonb(s) - 'design' - 'version' - 'updated_at' AS rest, s.design, s.version
    FROM storefront_settings s WHERE s.tenant_id = ${sunanId}`;
  if (row === undefined) throw new Error('Sunan has a shop');
  return row;
}

async function page(tenantId: string): Promise<ConsoleWorkspace> {
  return answered(as.support('GET', `/admin/workspaces/${tenantId}`), 200, consoleWorkspaceSchema);
}

// The owner's own Design card
async function ownersCard() {
  const res = await app.inject({
    method: 'GET',
    url: '/storefront/design',
    headers: bearer(sadia.accessToken),
  });
  return storefrontDesignChoiceSchema.parse(res.json());
}

// The platform's log rows of one action for Sunan, oldest first
async function platformRows(action: string) {
  return z.array(z.object({ actor: z.string().nullable(), changes: z.unknown() })).parse(
    await sql`
        SELECT actor_user_id::text AS actor, payload->'changes' AS changes
        FROM platform_audit_logs WHERE workspace_id = ${sunanId} AND action = ${action}
        ORDER BY created_at, id`,
  );
}

beforeAll(async () => {
  [pg, redis] = await Promise.all([startPostgres(), startRedis()]);
  sql = postgres(pg.superuserUrl, { max: 2, onnotice: () => undefined });
  app = await createTestApp(testConfig({ databaseUrl: pg.appUrl, redisUrl: redis.url }));
  await publishTestRelease(sql);

  const people = [
    ['superAdmin', 'nadia@omnivosoft.com', 'Nadia Islam', 'super_admin'],
    ['catalog', 'rafi@omnivosoft.com', 'Rafi Ahmed', 'catalog_manager'],
    ['support', 'sumi@omnivosoft.com', 'Sumi Akter', 'support'],
  ] as const;
  for (const [key, email, fullName, role] of people) {
    const made = await staffMember(app, sql, { email, fullName, role });
    as[key] = sender(app, made.token);
    if (key === 'superAdmin') nadiaId = made.userId;
  }

  sadia = await signUp(app, {
    companyName: 'Sunan Mart',
    workspaceSlug: 'sunan',
    fullName: 'Sadia Sunan',
    email: 'sadia@sunanmart.com',
    password: 'Sunan-mart-2026',
  });
  sunanId = await tenantIdOf(sql, 'sunan');
  // Set up, not launched: what the console's card cares about is that a design is drawn
  await sql`
    INSERT INTO storefront_settings (tenant_id, subdomain, name, hotline, address, delivery_zones,
      brand_color, accent_color)
    VALUES (${sunanId}, 'sunan', 'Sunan Mart', '09612-111111', 'Dhanmondi 27, Dhaka',
      ${sql.json([{ id: 'inside_dhaka', name: 'Inside Dhaka', charge: '60' }])},
      '#034d4f', '#8eed07')`;

  farhana = await signUp(app, {
    companyName: 'Rahman Garments',
    workspaceSlug: 'rahman',
    fullName: 'Farhana Rahman',
    email: 'farhana@rahmangarments.com',
    password: 'Rahman-garments-2026',
  });
  rahmanId = await tenantIdOf(sql, 'rahman');
}, 180_000);

afterAll(async () => {
  await app.close();
  await sql.end();
  await Promise.all([pg.container.stop(), redis.container.stop()]);
});

describe('who may pick a template', () => {
  it('is the super admin alone (platform.designs.manage)', async () => {
    for (const send of [as.support, as.catalog]) {
      const change = await refused(assign(sunanId, 'bento', send), 403);
      expect(change.code).toBe('staff_permission_missing');
      const read = await refused(send('GET', '/admin/designs'), 403);
      expect(read.code).toBe('staff_permission_missing');
    }
    // A workspace's own member has no staff token at all
    const member = await app.inject({
      method: 'POST',
      url: `/admin/workspaces/${sunanId}/design`,
      headers: bearer(sadia.accessToken),
      payload: { design: 'bento', reason: REASON },
    });
    expect(problemSchema.parse(member.json()).code).toBe('staff_only');
    expect(member.statusCode).toBe(401);
    expect((await shopRow()).design).toBe('classic');
  });

  it("never runs as the workspace's own role", async () => {
    const failure = await sql
      .begin(async (tx) => {
        await tx`SET LOCAL ROLE omnivo_app`;
        await tx`SELECT platform_set_shop_design(${sunanId}, 'bento')`;
      })
      .then(
        () => null,
        (error: unknown) => (error instanceof postgres.PostgresError ? error.code : error),
      );
    expect(failure).toBe('42501');
  });

  it('needs a reason, a design we have and a workspace that exists', async () => {
    const bare = await refused(
      as.superAdmin('POST', `/admin/workspaces/${sunanId}/design`, { design: 'bento', reason: '' }),
      400,
    );
    expect(bare.fieldErrors).toEqual({ reason: ['console_reason_short'] });
    await refused(assign(sunanId, 'marble'), 400);
    const nobody = '0192f0c4-7b6e-7c1a-9d2e-000000000000';
    expect((await refused(assign(nobody, 'bento'), 404)).code).toBe('not_found');
  });
});

describe('changing the template of a shop', () => {
  it('shows the owner Bento alone, and keeps the colors and everything else', async () => {
    const before = await shopRow();
    const after = await answered(assign(sunanId, 'bento'), 200, consoleWorkspaceSchema);
    expect(after.designs.shop).toBe('bento');
    expect(after.designs.granted.map(({ design, grantedBy }) => ({ design, grantedBy }))).toEqual([
      { design: 'bento', grantedBy: { id: nadiaId, fullName: 'Nadia Islam' } },
    ]);
    expect(await shopRow()).toEqual({
      rest: before.rest,
      design: 'bento',
      version: before.version + 1,
    });
    expect(await ownersCard()).toMatchObject({
      design: 'bento',
      designs: ['bento'],
      brandColor: '#034d4f',
      accentColor: '#8eed07',
    });
  });

  it('changes nothing the second time, and logs it once', async () => {
    const before = await shopRow();
    await answered(assign(sunanId, 'bento'), 200, consoleWorkspaceSchema);
    expect(await shopRow()).toEqual(before);
    expect(await platformRows('workspace.design_assigned')).toEqual([
      {
        actor: nadiaId,
        changes: {
          design: { from: 'classic', to: 'bento' },
          reason: { from: null, to: REASON },
        },
      },
    ]);
    // Never the workspace's own log: the workspace did not do this
    const [own] = await sql<{ n: number }[]>`
      SELECT count(*)::int AS n FROM audit_logs
      WHERE tenant_id = ${sunanId} AND action LIKE '%design%'`;
    expect(own?.n).toBe(0);
  });

  it('goes back to Classic with the shop as it was', async () => {
    const before = await shopRow();
    const after = await answered(assign(sunanId, 'classic'), 200, consoleWorkspaceSchema);
    expect(after.designs).toEqual({ shop: 'classic', granted: [] });
    expect((await shopRow()).rest).toEqual(before.rest);
    expect((await ownersCard()).designs).toEqual(['classic']);
  });
});

describe('a workspace with no shop yet', () => {
  it('starts its shop with the template it was given', async () => {
    const given = await answered(assign(rahmanId, 'bento'), 200, consoleWorkspaceSchema);
    expect(given.designs.shop).toBeNull();
    expect(given.designs.granted.map((row) => row.design)).toEqual(['bento']);

    const made = await app.inject({
      method: 'POST',
      url: '/storefront/settings',
      headers: bearer(farhana.accessToken),
      payload: SHOP_INPUT,
    });
    expect(made.statusCode, made.body).toBe(201);
    expect((await page(rahmanId)).designs.shop).toBe('bento');
  });
});

describe('the Templates page', () => {
  it('lists every workspace with its one template, and counts them', async () => {
    const all = await list();
    expect(all.items.map(({ name, design, shop }) => ({ name, design, shop }))).toEqual([
      { name: 'Rahman Garments', design: 'bento', shop: 'not_open' },
      { name: 'Sunan Mart', design: 'classic', shop: 'not_open' },
    ]);
    expect(all.counts).toEqual({ classic: 1, bento: 1 });
  });

  it('filters by template and by name, and pages', async () => {
    const bento = await list('?design=bento');
    expect(bento.items.map((row) => row.name)).toEqual(['Rahman Garments']);
    // The counts are of every workspace, whatever the filter
    expect(bento.counts).toEqual({ classic: 1, bento: 1 });
    expect((await list('?search=sunan')).items.map((row) => row.name)).toEqual(['Sunan Mart']);
    const first = await list('?limit=1');
    const next = await list(`?limit=1&cursor=${encodeURIComponent(first.nextCursor ?? '')}`);
    expect([...first.items, ...next.items].map((row) => row.name)).toEqual([
      'Rahman Garments',
      'Sunan Mart',
    ]);
  });
});
