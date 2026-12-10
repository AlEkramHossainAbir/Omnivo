import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import {
  problemSchema,
  publicShopSchema,
  SHOP_DESIGN_PREVIEW_HEADER,
  SHOP_DESIGN_PREVIEW_PARAM,
  storefrontDesignPreviewLinkSchema,
  storefrontDomainCardSchema,
} from '@omnivo/contracts';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createTestApp, testConfig } from '../../testing/app.js';
import {
  startPostgres,
  startRedis,
  type TestPostgres,
  type TestRedis,
} from '../../testing/containers.js';
import { bearer, type SignedIn, signUp } from '../../testing/http.js';
import { tenantIdOf } from '../../testing/storefront.js';

// Step 29f: what a shop's own domain must never open. Acme's shop is launched with an active
// domain; Sunan's is set up, not launched, with an active domain (G4); Meghna's is launched and its
// domain still pending. The table is read by each workspace for itself, by the shop only for an
// active domain of a shop it may see (three columns), and by the worker only as "which workspaces
// to visit"; the two database functions answer one name at a time and give up only a name nobody
// could make work (G10).

const DENIED = '42501'; // insufficient_privilege (a column, a function, or a row RLS refuses)
const CHECK = '23514'; // check_violation (the trigger storefront_domains_fixed)

const ACME_DOMAIN = 'www.acmetraders.test';
const SUNAN_DOMAIN = 'www.sunanshop.test';
const MEGHNA_DOMAIN = 'pending.meghna.test';

let pg: TestPostgres;
let redis: TestRedis;
let app: NestFastifyApplication;
let superuser: postgres.Sql;
// The API's own login, one connection, as the other leak tests use it
let appRole: postgres.Sql;
// The worker's relay login (omnivo_worker), which the 5-minute check reads with
let workerRole: postgres.Sql;
let acme: SignedIn;
let sunan: SignedIn;
let acmeId: string;
let sunanId: string;
let meghnaId: string;

type Role = 'omnivo_app' | 'omnivo_public' | 'omnivo_shop';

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
      // One of the three names above, never a value from outside the test
      if (role !== 'omnivo_app') await tx.unsafe(`SET LOCAL ROLE ${role}`);
      return run(tx);
    })) as T;
    return rows;
  } catch (error) {
    if (error instanceof postgres.PostgresError) return { failed: error.code };
    throw error;
  }
}

async function asWorker<T>(
  run: (sql: postgres.Sql) => Promise<T>,
): Promise<T | { failed: string }> {
  try {
    return await run(workerRole);
  } catch (error) {
    if (error instanceof postgres.PostgresError) return { failed: error.code };
    throw error;
  }
}

const domainsSeen = (tx: postgres.TransactionSql) =>
  tx<{ tenant: string; hostname: string; status: string }[]>`
    SELECT tenant_id::text AS tenant, hostname, status FROM storefront_domains ORDER BY hostname`;

const tenantFor = (tx: postgres.TransactionSql, host: string) =>
  tx<{ tenant: string | null }[]>`SELECT storefront_tenant_for_domain(${host})::text AS tenant`;

const release = (tx: postgres.TransactionSql, host: string) =>
  tx<{ released: boolean }[]>`SELECT storefront_domain_release(${host}) AS released`;

async function warehouseOf(tenantId: string): Promise<string> {
  const [row] = await superuser<{ id: string }[]>`
    WITH branch AS (
      INSERT INTO branches (id, tenant_id, code, name)
      VALUES (gen_random_uuid(), ${tenantId}, 'HQ', 'Head office') RETURNING id)
    INSERT INTO warehouses (id, tenant_id, branch_id, code, name)
    SELECT gen_random_uuid(), ${tenantId}, id, 'WH1', 'Main warehouse' FROM branch
    RETURNING id::text`;
  if (row === undefined) throw new Error('No warehouse');
  return row.id;
}

async function shopRow(tenantId: string, subdomain: string, name: string, launched: boolean) {
  const warehouse = launched ? await warehouseOf(tenantId) : null;
  await superuser`
    INSERT INTO storefront_settings (tenant_id, subdomain, name, hotline, address, delivery_zones,
      default_warehouse_id, launched_at)
    VALUES (${tenantId}, ${subdomain}, ${name}, '09612-000000', 'Mirpur 10, Dhaka',
      ${superuser.json([{ id: 'inside_dhaka', name: 'Inside Dhaka', charge: '80' }])},
      ${warehouse}, ${launched ? new Date() : null})`;
}

// A domain row as the worker leaves it: active ones were checked and went active
async function domainRow(tenantId: string, hostname: string, status: 'active' | 'pending') {
  const active = status === 'active';
  await superuser`
    INSERT INTO storefront_domains (id, tenant_id, hostname, status, cf_hostname_id, checked_at,
      active_at)
    VALUES (gen_random_uuid(), ${tenantId}, ${hostname}, ${status}, ${`cf-${hostname}`},
      ${active ? new Date() : null}, ${active ? new Date() : null})`;
}

// Meghna's row moved by hand to how the worker would leave it
async function meghnaAs(state: 'pending' | 'timed_out' | 'stopped') {
  await superuser`
    UPDATE storefront_domains
       SET status = ${state === 'pending' ? 'pending' : 'failed'},
           failure = ${state === 'pending' ? null : state},
           active_at = ${state === 'stopped' ? new Date() : null}
     WHERE tenant_id = ${meghnaId}`;
}

async function meghnaRows(): Promise<number> {
  const [row] = await superuser<{ n: number }[]>`
    SELECT count(*)::int AS n FROM storefront_domains WHERE tenant_id = ${meghnaId}`;
  return row?.n ?? 0;
}

async function workspace(slug: string, companyName: string, fullName: string, email: string) {
  const who = await signUp(app, {
    companyName,
    workspaceSlug: slug,
    fullName,
    email,
    password: `${companyName.replace(/\s/g, '-')}-2026`,
  });
  return { who, id: await tenantIdOf(superuser, slug) };
}

beforeAll(async () => {
  [pg, redis] = await Promise.all([startPostgres(), startRedis()]);
  superuser = postgres(pg.superuserUrl, { max: 2, onnotice: () => undefined });
  appRole = postgres(pg.appUrl, { max: 1 });
  workerRole = postgres(pg.workerUrl, { max: 1 });
  app = await createTestApp(testConfig({ databaseUrl: pg.appUrl, redisUrl: redis.url }));

  ({ who: acme, id: acmeId } = await workspace(
    'acme',
    'Acme Traders',
    'Abdul Karim',
    'karim@acmetraders.com.bd',
  ));
  await shopRow(acmeId, 'acme', 'Acme Traders', true);
  await domainRow(acmeId, ACME_DOMAIN, 'active');

  ({ who: sunan, id: sunanId } = await workspace(
    'sunan',
    'Sunan Mart',
    'Sadia Sunan',
    'sadia@sunanmart.com',
  ));
  await shopRow(sunanId, 'sunan', 'Sunan Mart', false);
  await domainRow(sunanId, SUNAN_DOMAIN, 'active');

  ({ id: meghnaId } = await workspace(
    'meghna',
    'Meghna Foods',
    'Mahmud Hasan',
    'mahmud@meghnafoods.com',
  ));
  await shopRow(meghnaId, 'meghna', 'Meghna Foods', true);
  await domainRow(meghnaId, MEGHNA_DOMAIN, 'pending');
}, 180_000);

afterAll(async () => {
  await Promise.all([superuser.end(), appRole.end(), workerRole.end()]);
  await app.close();
  await Promise.all([pg.container.stop(), redis.container.stop()]);
});

describe('the table, as the ERP reads it (omnivo_app)', () => {
  it('shows each workspace its own row, and none without a workspace', async () => {
    expect(await as('omnivo_app', { tenant: acmeId }, domainsSeen)).toEqual([
      { tenant: acmeId, hostname: ACME_DOMAIN, status: 'active' },
    ]);
    expect(await as('omnivo_app', {}, domainsSeen)).toEqual([]);
  });

  it("never writes another workspace's row", async () => {
    const insert = await as(
      'omnivo_app',
      { tenant: acmeId },
      (tx) => tx`
        INSERT INTO storefront_domains (id, tenant_id, hostname)
        VALUES (gen_random_uuid(), ${sunanId}, 'www.stolen.test')`,
    );
    expect(insert).toEqual({ failed: DENIED });
    // RLS hides the row, so the update and the delete touch nothing
    const touched = await as(
      'omnivo_app',
      { tenant: acmeId },
      (tx) => tx`
        WITH up AS (UPDATE storefront_domains SET detail = 'x' WHERE tenant_id = ${sunanId}
                    RETURNING 1),
             del AS (DELETE FROM storefront_domains WHERE tenant_id = ${meghnaId} RETURNING 1)
        SELECT (SELECT count(*) FROM up)::int AS up, (SELECT count(*) FROM del)::int AS del`,
    );
    expect(touched).toEqual([{ up: 0, del: 0 }]);
  });

  it('keeps a row’s workspace and name, even its own', async () => {
    const rename = await as(
      'omnivo_app',
      { tenant: acmeId },
      (tx) => tx`UPDATE storefront_domains SET hostname = 'www.other.test'`,
    );
    expect(rename).toEqual({ failed: CHECK });
  });
});

describe('the table, as the shop reads it (omnivo_public, omnivo_shop)', () => {
  it('shows an active domain of a launched shop, and only three columns of it', async () => {
    for (const role of ['omnivo_public', 'omnivo_shop'] as const) {
      expect(await as(role, { tenant: acmeId }, domainsSeen)).toEqual([
        { tenant: acmeId, hostname: ACME_DOMAIN, status: 'active' },
      ]);
      const secret = await as(
        role,
        { tenant: acmeId },
        (tx) => tx`SELECT cf_hostname_id, detail FROM storefront_domains`,
      );
      expect(secret).toEqual({ failed: DENIED });
    }
  });

  it('hides a pending domain, and a domain of a shop not launched unless it is previewed', async () => {
    expect(await as('omnivo_public', { tenant: meghnaId }, domainsSeen)).toEqual([]);
    expect(await as('omnivo_public', { tenant: sunanId }, domainsSeen)).toEqual([]);
    expect(await as('omnivo_public', { tenant: sunanId, preview: sunanId }, domainsSeen)).toEqual([
      { tenant: sunanId, hostname: SUNAN_DOMAIN, status: 'active' },
    ]);
    // A preview widens "launched", never tenant_isolation
    expect(await as('omnivo_public', { tenant: acmeId, preview: sunanId }, domainsSeen)).toEqual([
      { tenant: acmeId, hostname: ACME_DOMAIN, status: 'active' },
    ]);
  });
});

describe('the table, as the 5-minute check reads it (omnivo_worker)', () => {
  it('lists the workspaces with a pending or active domain, and nothing more', async () => {
    const seen = await asWorker(
      (sql) => sql<{ tenant: string; status: string }[]>`
        SELECT tenant_id::text AS tenant, status FROM storefront_domains ORDER BY tenant_id`,
    );
    expect(seen).toEqual(
      [
        { tenant: acmeId, status: 'active' },
        { tenant: sunanId, status: 'active' },
        { tenant: meghnaId, status: 'pending' },
      ].sort((a, b) => a.tenant.localeCompare(b.tenant)),
    );
    expect(await asWorker((sql) => sql`SELECT hostname FROM storefront_domains`)).toEqual({
      failed: DENIED,
    });
  });

  it('does not list a failed domain', async () => {
    await meghnaAs('timed_out');
    const seen = await asWorker(
      (sql) => sql<{ tenant: string }[]>`SELECT tenant_id::text AS tenant FROM storefront_domains`,
    );
    expect(seen).not.toContainEqual({ tenant: meghnaId });
    await meghnaAs('pending');
  });
});

describe('from a host to a shop: storefront_tenant_for_domain()', () => {
  it('answers the workspace of an active domain of a launched shop, in any case', async () => {
    expect(await as('omnivo_public', {}, (tx) => tenantFor(tx, ACME_DOMAIN))).toEqual([
      { tenant: acmeId },
    ]);
    expect(await as('omnivo_shop', {}, (tx) => tenantFor(tx, 'WWW.AcmeTraders.TEST'))).toEqual([
      { tenant: acmeId },
    ]);
  });

  it('answers nothing for a shop not launched, a pending domain or an unknown name', async () => {
    for (const host of [SUNAN_DOMAIN, MEGHNA_DOMAIN, 'www.nobody.test', 'acme.localhost']) {
      expect(await as('omnivo_public', {}, (tx) => tenantFor(tx, host))).toEqual([
        { tenant: null },
      ]);
    }
  });

  it('answers nothing once the workspace is deleted', async () => {
    await superuser`UPDATE tenants SET deleted_at = now() WHERE id = ${acmeId}`;
    try {
      expect(await as('omnivo_public', {}, (tx) => tenantFor(tx, ACME_DOMAIN))).toEqual([
        { tenant: null },
      ]);
    } finally {
      await superuser`UPDATE tenants SET deleted_at = NULL WHERE id = ${acmeId}`;
    }
  });

  it('is the shop’s alone', async () => {
    expect(await as('omnivo_app', { tenant: acmeId }, (tx) => tenantFor(tx, ACME_DOMAIN))).toEqual({
      failed: DENIED,
    });
  });
});

describe('giving a name up: storefront_domain_release() (G10)', () => {
  it('keeps a pending domain and one that was once active', async () => {
    for (const state of ['pending', 'stopped'] as const) {
      await meghnaAs(state);
      expect(
        await as('omnivo_app', { tenant: acmeId }, (tx) => release(tx, MEGHNA_DOMAIN)),
      ).toEqual([{ released: false }]);
      expect(await meghnaRows()).toBe(1);
    }
  });

  it('never gives up a name of the caller’s own workspace, or with no workspace set', async () => {
    await meghnaAs('timed_out');
    expect(
      await as('omnivo_app', { tenant: meghnaId }, (tx) => release(tx, MEGHNA_DOMAIN)),
    ).toEqual([{ released: false }]);
    expect(await as('omnivo_app', {}, (tx) => release(tx, MEGHNA_DOMAIN))).toEqual([
      { released: false },
    ]);
    expect(await meghnaRows()).toBe(1);
  });

  it('is not the shop’s to call', async () => {
    expect(await as('omnivo_public', {}, (tx) => release(tx, MEGHNA_DOMAIN))).toEqual({
      failed: DENIED,
    });
  });

  it('gives up a never-active failed domain to another workspace', async () => {
    expect(await as('omnivo_app', { tenant: acmeId }, (tx) => release(tx, MEGHNA_DOMAIN))).toEqual([
      { released: true },
    ]);
    expect(await meghnaRows()).toBe(0);
  });
});

describe('through the API', () => {
  function visit(host: string, token?: string) {
    return app.inject({
      method: 'GET',
      url: '/public/v1/shop',
      headers: { 'x-shop-host': host, ...(token && { [SHOP_DESIGN_PREVIEW_HEADER]: token }) },
    });
  }

  async function previewToken(who: SignedIn): Promise<string> {
    const res = await app.inject({
      method: 'POST',
      url: '/storefront/design/preview',
      headers: bearer(who.accessToken),
      payload: { design: 'classic' },
    });
    expect(res.statusCode, res.body).toBe(201);
    const { url } = storefrontDesignPreviewLinkSchema.parse(res.json());
    return new URL(url).searchParams.get(SHOP_DESIGN_PREVIEW_PARAM) ?? '';
  }

  it("shows each workspace's card its own domain only", async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/storefront/domain',
      headers: bearer(sunan.accessToken),
    });
    expect(storefrontDomainCardSchema.parse(res.json()).domain?.hostname).toBe(SUNAN_DOMAIN);
  });

  it('opens each domain on its own shop, and a shop not launched on none', async () => {
    expect(publicShopSchema.parse((await visit(ACME_DOMAIN)).json()).name).toBe('Acme Traders');
    expect(problemSchema.parse((await visit(SUNAN_DOMAIN)).json()).code).toBe(
      'storefront_not_found',
    );
  });

  it("opens a preview on its own shop's domain only", async () => {
    const token = await previewToken(sunan);
    const own = await visit(SUNAN_DOMAIN, token);
    expect(own.statusCode, own.body).toBe(200);
    expect(publicShopSchema.parse(own.json())).toMatchObject({ name: 'Sunan Mart', preview: true });

    const other = await visit(ACME_DOMAIN, token);
    expect(other.statusCode).toBe(404);
    expect(problemSchema.parse(other.json()).code).toBe('shop_preview_invalid');

    const acmeToken = await previewToken(acme);
    expect((await visit(SUNAN_DOMAIN, acmeToken)).statusCode).toBe(404);
  });
});
