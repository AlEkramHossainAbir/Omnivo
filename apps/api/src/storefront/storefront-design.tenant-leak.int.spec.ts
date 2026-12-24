import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import {
  problemSchema,
  publicShopSchema,
  SHOP_DESIGN_PREVIEW_HEADER,
  SHOP_DESIGN_PREVIEW_PARAM,
  storefrontDesignPreviewLinkSchema,
} from '@omnivo/contracts';
import type { Db } from '@omnivo/db';
import { sql as drizzleSql } from 'drizzle-orm';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { z } from 'zod';

import { DB } from '../infra/tokens.js';
import { createTestApp, testConfig } from '../testing/app.js';
import {
  startPostgres,
  startRedis,
  type TestPostgres,
  type TestRedis,
} from '../testing/containers.js';
import { bearer, type SignedIn, signUp } from '../testing/http.js';
import { tenantIdOf } from '../testing/storefront.js';

// Step 29e: what a design grant and a preview must never open. Acme's shop is launched; Sunan's is
// set up, not launched, and has Bento granted. A preview token opens one shop, on its own address,
// for reading only; the grants are written by the team alone and read by each workspace for
// itself; app.preview_tenant ends with its transaction; and no order is ever written for a shop
// that is not launched, whatever a transaction sets.

const DENIED = '42501'; // insufficient_privilege

let pg: TestPostgres;
let redis: TestRedis;
let app: NestFastifyApplication;
let superuser: postgres.Sql;
// The API's own login, one connection, as the platform's leak tests use it
let appRole: postgres.Sql;
let acme: SignedIn;
let sadia: SignedIn;
let acmeId: string;
let sunanId: string;

const ACME = 'acme.localhost';
const SUNAN = 'sunan.localhost';

type Role = 'omnivo_app' | 'omnivo_public' | 'omnivo_shop' | 'omnivo_platform';

// Runs `run` in its own transaction as `role`, inside `tenant` (and previewing `preview` when
// given), and answers its rows, or the SQLSTATE it failed with
async function as<T>(
  role: Role,
  { tenant, preview }: { tenant?: string; preview?: string },
  run: (tx: postgres.TransactionSql) => Promise<T>,
): Promise<T | { failed: string }> {
  try {
    // postgres's begin() types its answer as the rows of a query; `run` answers rows already
    const rows: T = (await appRole.begin(async (tx) => {
      if (tenant !== undefined) await tx`SELECT set_config('app.tenant_id', ${tenant}, true)`;
      if (preview !== undefined) {
        await tx`SELECT set_config('app.preview_tenant', ${preview}, true)`;
      }
      // One of the four names above, never a value from outside the test
      if (role !== 'omnivo_app') await tx.unsafe(`SET LOCAL ROLE ${role}`);
      return run(tx);
    })) as T;
    return rows;
  } catch (error) {
    if (error instanceof postgres.PostgresError) return { failed: error.code };
    throw error;
  }
}

const designsSeen = (tx: postgres.TransactionSql) =>
  tx<{ tenant: string; design: string }[]>`
    SELECT tenant_id::text AS tenant, design FROM storefront_design_grants ORDER BY tenant_id`;

async function previewToken(who: SignedIn, design: 'classic' | 'bento'): Promise<string> {
  const res = await app.inject({
    method: 'POST',
    url: '/storefront/design/preview',
    headers: bearer(who.accessToken),
    payload: { design },
  });
  expect(res.statusCode, res.body).toBe(201);
  const { url } = storefrontDesignPreviewLinkSchema.parse(res.json());
  return new URL(url).searchParams.get(SHOP_DESIGN_PREVIEW_PARAM) ?? '';
}

function visit(host: string, url: string, token?: string) {
  return app.inject({
    method: 'GET',
    url: `/public/v1${url}`,
    headers: { 'x-shop-host': host, ...(token && { [SHOP_DESIGN_PREVIEW_HEADER]: token }) },
  });
}

// A shop row by hand. Launched means a warehouse and launched_at, as
// storefront_settings_launch_check asks
async function shopRow(tenantId: string, subdomain: string, name: string, launched: boolean) {
  const [warehouse] = await superuser<{ id: string }[]>`
    SELECT id::text FROM warehouses WHERE tenant_id = ${tenantId} LIMIT 1`;
  await superuser`
    INSERT INTO storefront_settings (tenant_id, subdomain, name, hotline, address, delivery_zones,
      default_warehouse_id, launched_at)
    VALUES (${tenantId}, ${subdomain}, ${name}, '09612-000000', 'Mirpur 10, Dhaka',
      ${superuser.json([{ id: 'inside_dhaka', name: 'Inside Dhaka', charge: '80' }])},
      ${launched ? (warehouse?.id ?? null) : null}, ${launched ? new Date() : null})`;
}

beforeAll(async () => {
  [pg, redis] = await Promise.all([startPostgres(), startRedis()]);
  superuser = postgres(pg.superuserUrl, { max: 2, onnotice: () => undefined });
  appRole = postgres(pg.appUrl, { max: 1 });
  app = await createTestApp(testConfig({ databaseUrl: pg.appUrl, redisUrl: redis.url }));

  acme = await signUp(app, {
    companyName: 'Acme Traders',
    workspaceSlug: 'acme',
    fullName: 'Abdul Karim',
    email: 'karim@acmetraders.com.bd',
    password: 'Acme-traders-2026',
  });
  acmeId = await tenantIdOf(superuser, 'acme');
  // A launched shop needs a warehouse. A branch and a warehouse by hand: the workspace's setup job
  // (and so a worker) is not needed for what this file checks
  await superuser`
    WITH branch AS (
      INSERT INTO branches (id, tenant_id, code, name)
      VALUES (gen_random_uuid(), ${acmeId}, 'HQ', 'Head office') RETURNING id)
    INSERT INTO warehouses (id, tenant_id, branch_id, code, name)
    SELECT gen_random_uuid(), ${acmeId}, id, 'WH1', 'Main warehouse' FROM branch`;
  await shopRow(acmeId, 'acme', 'Acme Traders', true);

  sadia = await signUp(app, {
    companyName: 'Sunan Mart',
    workspaceSlug: 'sunan',
    fullName: 'Sadia Sunan',
    email: 'sadia@sunanmart.com',
    password: 'Sunan-mart-2026',
  });
  sunanId = await tenantIdOf(superuser, 'sunan');
  await shopRow(sunanId, 'sunan', 'Sunan Mart', false);
  await superuser`
    INSERT INTO storefront_design_grants (tenant_id, design, granted_by)
    VALUES (${sunanId}, 'bento', gen_random_uuid())`;
}, 180_000);

afterAll(async () => {
  await app.close();
  await appRole.end();
  await superuser.end();
  await Promise.all([pg.container.stop(), redis.container.stop()]);
});

describe('the grants', () => {
  it('each workspace reads its own, and only the team writes them', async () => {
    expect(await as('omnivo_app', { tenant: sunanId }, designsSeen)).toEqual([
      { tenant: sunanId, design: 'bento' },
    ]);
    expect(await as('omnivo_app', { tenant: acmeId }, designsSeen)).toEqual([]);
    // Not even its own: a workspace can never grant itself a design, or drop one
    expect(
      await as(
        'omnivo_app',
        { tenant: acmeId },
        (tx) => tx`
          INSERT INTO storefront_design_grants (tenant_id, design, granted_by)
          VALUES (${acmeId}, 'bento', gen_random_uuid())`,
      ),
    ).toEqual({ failed: DENIED });
    expect(
      await as('omnivo_app', { tenant: sunanId }, (tx) => tx`DELETE FROM storefront_design_grants`),
    ).toEqual({ failed: DENIED });
  });

  it("is closed to the shop's roles, in any workspace", async () => {
    for (const role of ['omnivo_public', 'omnivo_shop'] as const) {
      expect(await as(role, { tenant: sunanId, preview: sunanId }, designsSeen)).toEqual({
        failed: DENIED,
      });
    }
  });

  it("answers a shop's design to the team alone", async () => {
    const ask = (tx: postgres.TransactionSql) =>
      tx`SELECT platform_workspace_design(${sunanId}::uuid) AS design`;
    for (const role of ['omnivo_app', 'omnivo_public', 'omnivo_shop'] as const) {
      expect(await as(role, { tenant: sunanId }, ask)).toEqual({ failed: DENIED });
    }
    expect(await as('omnivo_platform', {}, ask)).toEqual([{ design: 'classic' }]);
  });

  // Step 42: a workspace can neither pick its own template nor read who has which
  it('lets the team alone change a design or list them', async () => {
    const change = (tx: postgres.TransactionSql) =>
      tx`SELECT platform_set_shop_design(${sunanId}::uuid, 'classic') AS design`;
    const every = (tx: postgres.TransactionSql) =>
      tx`SELECT design, launched FROM platform_shop_designs() WHERE tenant_id = ${sunanId}`;
    for (const role of ['omnivo_app', 'omnivo_public', 'omnivo_shop'] as const) {
      expect(await as(role, { tenant: sunanId }, change)).toEqual({ failed: DENIED });
      expect(await as(role, { tenant: sunanId }, every)).toEqual({ failed: DENIED });
    }
    expect(await as('omnivo_platform', {}, change)).toEqual([{ design: 'classic' }]);
    expect(await as('omnivo_platform', {}, every)).toEqual([
      { design: 'classic', launched: false },
    ]);
  });
});

describe('app.preview_tenant', () => {
  const settingsSeen = (tx: postgres.TransactionSql) =>
    tx<{ subdomain: string }[]>`SELECT subdomain FROM storefront_settings ORDER BY subdomain`;

  it("opens one unlaunched shop to omnivo_public, inside that shop's workspace only", async () => {
    expect(await as('omnivo_public', { tenant: sunanId }, settingsSeen)).toEqual([]);
    expect(await as('omnivo_public', { tenant: sunanId, preview: sunanId }, settingsSeen)).toEqual([
      { subdomain: 'sunan' },
    ]);
    // Previewing Sunan from inside Acme: tenant_isolation still holds, Sunan stays hidden
    expect(await as('omnivo_public', { tenant: acmeId, preview: sunanId }, settingsSeen)).toEqual([
      { subdomain: 'acme' },
    ]);
  });

  it('never lets an order be written for a shop that is not launched', async () => {
    const insert = (tenantId: string) => (tx: postgres.TransactionSql) => tx`
      INSERT INTO storefront_orders (id, tenant_id, customer_name, phone, address, zone_id,
        zone_name, payment_method, subtotal, delivery_charge, total, order_token_hash)
      VALUES (gen_random_uuid(), ${tenantId}, 'Nusrat Jahan', '01700000000', 'House 1, Road 2',
        'inside_dhaka', 'Inside Dhaka', 'online', 100, 80, 180, repeat('a', 64))
      RETURNING 1 AS made`;
    expect(await as('omnivo_shop', { tenant: sunanId, preview: sunanId }, insert(sunanId))).toEqual(
      { failed: DENIED },
    );
    // The same row for the launched shop goes in, so the refusal above is the launch rule and
    // not a mistake in the row. It commits, so it is deleted again right after
    expect(await as('omnivo_shop', { tenant: acmeId }, insert(acmeId))).toEqual([{ made: 1 }]);
    await superuser`DELETE FROM storefront_orders WHERE tenant_id = ${acmeId}`;
  });

  it('ends with the request: the pooled connections preview nothing afterwards', async () => {
    const token = await previewToken(sadia, 'classic');
    await Promise.all(Array.from({ length: 6 }, () => visit(SUNAN, '/listings', token)));
    // One that fails inside its transaction too (a product that does not exist)
    await visit(SUNAN, '/products/no-such-thing', token);
    const db = app.get<symbol, Db>(DB);
    const rows = await Promise.all(
      Array.from({ length: 8 }, async () =>
        z.array(z.object({ preview: z.string().nullable(), tenant: z.string().nullable() })).parse(
          await db.execute(
            drizzleSql`SELECT nullif(current_setting('app.preview_tenant', true), '') AS preview,
                nullif(current_setting('app.tenant_id', true), '') AS tenant`,
          ),
        ),
      ),
    );
    expect(rows.flat()).toEqual(Array.from({ length: 8 }, () => ({ preview: null, tenant: null })));
    // And a shopper's visit right after is not a preview
    expect(problemSchema.parse((await visit(SUNAN, '/shop')).json()).code).toBe(
      'storefront_not_found',
    );
  });
});

describe('a preview token', () => {
  it("opens only its own shop: never another workspace's address", async () => {
    const sunanToken = await previewToken(sadia, 'classic');
    const acmeToken = await previewToken(acme, 'classic');
    for (const [host, token] of [
      [ACME, sunanToken],
      [SUNAN, acmeToken],
    ] as const) {
      for (const url of ['/shop', '/listings', '/categories', '/checkout-settings']) {
        const res = await visit(host, url, token);
        expect(res.statusCode, `${host}${url}`).toBe(404);
        expect(problemSchema.parse(res.json()).code).toBe('shop_preview_invalid');
      }
    }
    // Each on its own address answers its own shop
    const own = publicShopSchema.parse((await visit(ACME, '/shop', acmeToken)).json());
    expect([own.name, own.preview]).toEqual(['Acme Traders', true]);
  });

  it("previews only the shop's own design: Acme can't preview the one Sunan was given", async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/storefront/design/preview',
      headers: bearer(acme.accessToken),
      payload: { design: 'bento' },
    });
    expect(res.statusCode, res.body).toBe(403);
    expect(problemSchema.parse(res.json()).code).toBe('storefront_design_not_granted');
  });
});
