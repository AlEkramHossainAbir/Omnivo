import type { INestApplicationContext } from '@nestjs/common';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import {
  problemSchema,
  publicShopSchema,
  SHOP_DESIGN_PREVIEW_HEADER,
  SHOP_DESIGN_PREVIEW_PARAM,
  storefrontAppearanceSchema,
  storefrontDesignPreviewLinkSchema,
  type StorefrontDomainCard,
  storefrontDomainCardSchema,
} from '@omnivo/contracts';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { z } from 'zod';

import { FakeHostnames } from '../../domains/fake-hostnames.js';
import { CUSTOM_HOSTNAMES } from '../../infra/tokens.js';
import {
  createTestApp,
  createTestWorker,
  eventually,
  testConfig,
  testWorkerConfig,
} from '../../testing/app.js';
import {
  startPostgres,
  startRedis,
  type TestPostgres,
  type TestRedis,
} from '../../testing/containers.js';
import { bearer, type SignedIn, signUp } from '../../testing/http.js';
import { tenantIdOf } from '../../testing/storefront.js';
import { DomainCheck } from './domain-check.js';

// Step 29f: a shop on its own domain, against a real database and a real Redis, with the API and
// the worker in this process and Cloudflare played by the fake (DOMAINS_MODE's default outside
// production, G8). The fake's first label says how a domain goes: "refused." is refused,
// "pending." waits forever, anything else is active at once.
// Sunan Mart is set up but not launched at first; Nirvor's shop is launched; Acme's is set up and
// is the third workspace the name rules need. The describes run in order and build on each other:
// read a failure from the first one that failed.

let pg: TestPostgres;
let redis: TestRedis;
let app: NestFastifyApplication;
let worker: INestApplicationContext;
// The superuser: reads what no route shows, and moves the clock of a row (a week of waiting, a day
// since the last check) without waiting for it
let sql: postgres.Sql;
let fake: FakeHostnames;
let sunan: SignedIn;
let nirvor: SignedIn;
let acme: SignedIn;
let sunanId: string;
let nirvorId: string;

const SUNAN_DOMAIN = 'www.sunanshop.test';
const NIRVOR_REFUSED = 'refused.nirvorshop.test';
const NIRVOR_PENDING = 'pending.nirvorshop.test';

type Inject = Awaited<ReturnType<NestFastifyApplication['inject']>>;

function send(who: SignedIn, method: 'GET' | 'POST' | 'DELETE', url: string, payload?: object) {
  return app.inject({
    method,
    url,
    headers: bearer(who.accessToken),
    ...(payload && { payload }),
  });
}

// A public read as the shop's server makes it: the host the shopper's browser sent
function visit(host: string, token?: string) {
  return app.inject({
    method: 'GET',
    url: '/public/v1/shop',
    headers: {
      'x-shop-host': host,
      ...(token !== undefined && { [SHOP_DESIGN_PREVIEW_HEADER]: token }),
    },
  });
}

function ok<T>(res: Inject, schema: { parse: (value: unknown) => T }, status = 200): T {
  expect(res.statusCode, res.body).toBe(status);
  return schema.parse(res.json());
}

function problem(res: Inject, status: number) {
  expect(res.statusCode, res.body).toBe(status);
  return problemSchema.parse(res.json());
}

async function card(who: SignedIn): Promise<StorefrontDomainCard> {
  return ok(await send(who, 'GET', '/storefront/domain'), storefrontDomainCardSchema);
}

function add(who: SignedIn, hostname: string) {
  return send(who, 'POST', '/storefront/domain', { hostname });
}

function check(who: SignedIn, version: number) {
  return send(who, 'POST', '/storefront/domain/check', { version });
}

function remove(who: SignedIn, version: number) {
  return send(who, 'DELETE', `/storefront/domain?version=${String(version)}`);
}

// The card once the worker has written what it waits for. The worker runs on the outbox, a moment
// after the request's commit
async function cardWhen(
  who: SignedIn,
  done: (domain: NonNullable<StorefrontDomainCard['domain']>) => boolean,
) {
  return eventually(async () => {
    const { domain } = await card(who);
    if (domain === null || !done(domain)) throw new Error(`not yet: ${JSON.stringify(domain)}`);
    return domain;
  });
}

// The bell rows of one kind about one domain, as the owner gets them
async function bells(type: string, hostname: string) {
  return z.array(z.object({ userId: z.string() })).parse(
    await sql`
      SELECT user_id::text AS "userId" FROM notifications
       WHERE type = ${type} AND params->>'hostname' = ${hostname}`,
  );
}

async function auditOf(tenantId: string, action: string) {
  return z.array(z.object({ changes: z.unknown() })).parse(
    await sql`
      SELECT payload->'changes' AS changes FROM audit_logs
       WHERE tenant_id = ${tenantId} AND action = ${action} ORDER BY created_at, id`,
  );
}

async function outboxCount(type: string) {
  const [row] = z
    .array(z.object({ n: z.number() }))
    .parse(await sql`SELECT count(*)::int AS n FROM outbox_events WHERE type = ${type}`);
  return row?.n ?? 0;
}

async function cfIdOf(hostname: string): Promise<string | null> {
  const [row] = z
    .array(z.object({ id: z.string().nullable() }))
    .parse(
      await sql`SELECT cf_hostname_id AS id FROM storefront_domains WHERE hostname = ${hostname}`,
    );
  return row?.id ?? null;
}

// A branch and a warehouse by hand: the workspace's setup job is not what this file tests
async function warehouseOf(tenantId: string): Promise<string> {
  const [row] = z.array(z.object({ id: z.string() })).parse(
    await sql`
      WITH branch AS (
        INSERT INTO branches (id, tenant_id, code, name)
        VALUES (gen_random_uuid(), ${tenantId}, 'HQ', 'Head office') RETURNING id)
      INSERT INTO warehouses (id, tenant_id, branch_id, code, name)
      SELECT gen_random_uuid(), ${tenantId}, id, 'WH1', 'Main warehouse' FROM branch
      RETURNING id::text`,
  );
  if (row === undefined) throw new Error('No warehouse');
  return row.id;
}

// A shop row by hand: set up, and launched when a warehouse is given
async function shopRow(tenantId: string, subdomain: string, name: string, warehouse?: string) {
  await sql`
    INSERT INTO storefront_settings (tenant_id, subdomain, name, hotline, address, delivery_zones,
      default_warehouse_id, launched_at)
    VALUES (${tenantId}, ${subdomain}, ${name}, '09612-000000', 'Mirpur 10, Dhaka',
      ${sql.json([{ id: 'inside_dhaka', name: 'Inside Dhaka', charge: '80' }])},
      ${warehouse ?? null}, ${warehouse === undefined ? null : new Date()})`;
}

async function viewShop(who: SignedIn): Promise<string> {
  return ok(await send(who, 'GET', '/storefront/appearance'), storefrontAppearanceSchema).shopUrl;
}

async function previewToken(who: SignedIn) {
  const link = ok(
    await send(who, 'POST', '/storefront/design/preview', { design: 'classic' }),
    storefrontDesignPreviewLinkSchema,
    201,
  );
  return { url: link.url, token: new URL(link.url).searchParams.get(SHOP_DESIGN_PREVIEW_PARAM) };
}

beforeAll(async () => {
  [pg, redis] = await Promise.all([startPostgres(), startRedis()]);
  app = await createTestApp(testConfig({ databaseUrl: pg.appUrl, redisUrl: redis.url }));
  worker = await createTestWorker(
    testWorkerConfig({
      databaseUrl: pg.appUrl,
      workerDatabaseUrl: pg.workerUrl,
      redisUrl: redis.url,
    }),
  );
  sql = postgres(pg.superuserUrl, { max: 2, onnotice: () => undefined });
  // The worker's own fake, so a test can make a domain stop working (G6) and see what it holds
  const hostnames: unknown = worker.get(CUSTOM_HOSTNAMES);
  if (!(hostnames instanceof FakeHostnames)) throw new Error('The worker is not on the fake');
  fake = hostnames;

  sunan = await signUp(app, {
    companyName: 'Sunan Mart',
    workspaceSlug: 'sunan',
    fullName: 'Sadia Sunan',
    email: 'sadia@sunanmart.com',
    password: 'Sunan-mart-2026',
  });
  sunanId = await tenantIdOf(sql, 'sunan');

  nirvor = await signUp(app, {
    companyName: 'Nirvor Pharmacy',
    workspaceSlug: 'nirvor',
    fullName: 'Nusrat Jahan',
    email: 'nusrat@nirvor.com',
    password: 'Nirvor-pharmacy-2026',
  });
  nirvorId = await tenantIdOf(sql, 'nirvor');
  await shopRow(nirvorId, 'nirvor', 'Nirvor Pharmacy', await warehouseOf(nirvorId));

  acme = await signUp(app, {
    companyName: 'Acme Traders',
    workspaceSlug: 'acme',
    fullName: 'Abdul Karim',
    email: 'karim@acmetraders.com.bd',
    password: 'Acme-traders-2026',
  });
  await shopRow(await tenantIdOf(sql, 'acme'), 'acme', 'Acme Traders');
}, 180_000);

afterAll(async () => {
  await sql.end();
  await worker.close();
  await app.close();
  await Promise.all([pg.container.stop(), redis.container.stop()]);
});

describe('before the shop is set up', () => {
  it('shows an empty card with the CNAME target, and refuses an add', async () => {
    expect(await card(sunan)).toEqual({
      available: true,
      cnameTarget: 'shops.localhost',
      domain: null,
    });
    expect(problem(await add(sunan, SUNAN_DOMAIN), 409).code).toBe('storefront_not_set_up');
    expect(await outboxCount('storefront.domain_requested')).toBe(0);

    // Set up, not launched (G4: a domain can be added before the launch)
    await shopRow(sunanId, 'sunan', 'Sunan Mart');
  });
});

describe('adding a domain', () => {
  it('refuses a name that is not a host name, and one of our own', async () => {
    for (const typed of ['https://www.sunanshop.test', 'www.sunanshop.test/shop', 'sunanshop']) {
      expect(problem(await add(sunan, typed), 400).fieldErrors).toEqual({
        hostname: ['storefront_domain_format'],
      });
    }
    // Another shop's address, and the zone of the fallback origin (the app, the API)
    for (const ours of ['nirvor.localhost', 'api.localhost']) {
      expect(problem(await add(sunan, ours), 422).fieldErrors).toEqual({
        hostname: ['storefront_domain_ours'],
      });
    }
    expect((await card(sunan)).domain).toBeNull();
  });

  it('keeps the name as the person meant it, and waits for the worker', async () => {
    const added = ok(await add(sunan, '  WWW.SunanShop.Test. '), storefrontDomainCardSchema, 201);
    expect(added.domain).toMatchObject({
      hostname: SUNAN_DOMAIN,
      status: 'pending',
      failure: null,
      checkedAt: null,
      activeAt: null,
      version: 1,
    });
    expect((await auditOf(sunanId, 'storefront.domain_added')).map((row) => row.changes)).toEqual([
      { hostname: { from: null, to: SUNAN_DOMAIN } },
    ]);
  });

  it('goes active once Cloudflare says so, and rings the bell once', async () => {
    const domain = await cardWhen(sunan, (d) => d.status === 'active');
    expect(domain.checkedAt).not.toBeNull();
    expect(domain.activeAt).not.toBeNull();
    expect(domain.version).toBe(2);
    expect(await cfIdOf(SUNAN_DOMAIN)).not.toBeNull();
    expect(await bells('storefront.domain_active', SUNAN_DOMAIN)).toHaveLength(1);
  });

  it('keeps one domain per shop', async () => {
    expect(problem(await add(sunan, 'shop.sunanshop.test'), 409).code).toBe(
      'storefront_domain_exists',
    );
  });

  it("never gives another workspace a shop's name", async () => {
    const taken = problem(await add(acme, SUNAN_DOMAIN), 409);
    expect(taken.fieldErrors).toEqual({ hostname: ['storefront_domain_taken'] });
    expect((await card(acme)).domain).toBeNull();
  });
});

describe('the shop on its own domain (G4, G5)', () => {
  it('opens nothing on the domain until the shop is launched', async () => {
    expect(problem(await visit(SUNAN_DOMAIN), 404).code).toBe('storefront_not_found');

    await sql`
      UPDATE storefront_settings
         SET default_warehouse_id = ${await warehouseOf(sunanId)}, launched_at = now()
       WHERE tenant_id = ${sunanId}`;
  });

  it('answers on the domain and on the subdomain, each naming the domain', async () => {
    const onDomain = ok(await visit(SUNAN_DOMAIN), publicShopSchema);
    expect(onDomain.ownDomain).toBe(SUNAN_DOMAIN);
    expect(onDomain.name).toBe('Sunan Mart');
    // The subdomain names it too: the shop's server answers 301 there (29f.5)
    expect(ok(await visit('sunan.localhost:4331'), publicShopSchema).ownDomain).toBe(SUNAN_DOMAIN);
    // The browser's capitals, a port and the final dot are the same host
    expect(ok(await visit('WWW.SunanShop.Test.:443'), publicShopSchema).name).toBe('Sunan Mart');
    // A shop without a domain is as before
    expect(ok(await visit('nirvor.localhost:4331'), publicShopSchema).ownDomain).toBeNull();
  });

  it("sends the ERP's links to the domain", async () => {
    expect(await viewShop(sunan)).toBe(`http://${SUNAN_DOMAIN}:4321`);
    expect(await viewShop(nirvor)).toBe('http://nirvor.localhost:4321');
    const { url } = await previewToken(sunan);
    expect(new URL(url).host).toBe(`${SUNAN_DOMAIN}:4321`);
  });

  it("opens a preview on the domain only with that shop's token", async () => {
    const own = await previewToken(sunan);
    expect(ok(await visit(SUNAN_DOMAIN, own.token ?? ''), publicShopSchema).preview).toBe(true);

    const other = await previewToken(nirvor);
    expect(problem(await visit(SUNAN_DOMAIN, other.token ?? ''), 404).code).toBe(
      'shop_preview_invalid',
    );
  });
});

describe('a refused domain', () => {
  it('fails with Cloudflare’s words and rings the bell', async () => {
    ok(await add(nirvor, NIRVOR_REFUSED), storefrontDomainCardSchema, 201);
    const domain = await cardWhen(nirvor, (d) => d.status === 'failed');
    expect(domain).toMatchObject({ failure: 'refused', activeAt: null });
    expect(domain.detail).toContain('blocked');
    expect(await bells('storefront.domain_failed', NIRVOR_REFUSED)).toHaveLength(1);
    // Never made at Cloudflare
    expect(await cfIdOf(NIRVOR_REFUSED)).toBeNull();
  });

  it('is asked again on "Check again", and fails again', async () => {
    const before = await card(nirvor);
    const again = ok(await check(nirvor, before.domain?.version ?? 0), storefrontDomainCardSchema);
    expect(again.domain).toMatchObject({ status: 'pending', failure: null, detail: null });
    await cardWhen(
      nirvor,
      (d) => d.status === 'failed' && d.version > (again.domain?.version ?? 0),
    );
    expect(await bells('storefront.domain_failed', NIRVOR_REFUSED)).toHaveLength(2);
  });

  it('is removed with nothing to delete at Cloudflare', async () => {
    const removed = await outboxCount('storefront.domain_removed');
    const { domain } = await card(nirvor);
    expect(ok(await remove(nirvor, domain?.version ?? 0), storefrontDomainCardSchema).domain).toBe(
      null,
    );
    expect(await outboxCount('storefront.domain_removed')).toBe(removed);
    expect((await auditOf(nirvorId, 'storefront.domain_removed')).map((r) => r.changes)).toEqual([
      { hostname: { from: NIRVOR_REFUSED, to: null }, status: { from: 'failed', to: null } },
    ]);
  });
});

describe('a domain that waits too long, and its name given up (G10)', () => {
  it('waits with Cloudflare’s words, and holds the name while it waits', async () => {
    ok(await add(nirvor, NIRVOR_PENDING), storefrontDomainCardSchema, 201);
    const domain = await cardWhen(nirvor, (d) => d.checkedAt !== null);
    expect(domain).toMatchObject({ status: 'pending', failure: null });
    expect(domain.detail).toContain('CNAME');
    expect(problem(await add(acme, NIRVOR_PENDING), 409).code).toBe('storefront_domain_taken');
    // Not on the shop: a pending domain has no certificate yet
    expect(problem(await visit(NIRVOR_PENDING), 404).code).toBe('storefront_not_found');
  });

  it('fails as timed out after its week, at the 5-minute check', async () => {
    await sql`
      UPDATE storefront_domains SET waiting_since = now() - interval '8 days'
       WHERE hostname = ${NIRVOR_PENDING}`;
    // Sunan's active domain was asked about less than a day ago: only Nirvor's is asked
    expect(await worker.get(DomainCheck).run()).toBe(1);
    const domain = await cardWhen(nirvor, (d) => d.status === 'failed');
    expect(domain.failure).toBe('timed_out');
    expect(await bells('storefront.domain_failed', NIRVOR_PENDING)).toHaveLength(1);
    // Failed domains are not asked about any more
    expect(await worker.get(DomainCheck).run()).toBe(0);
  });

  it('gives the name to the next workspace, which keeps the hostname Cloudflare has', async () => {
    const old = await cfIdOf(NIRVOR_PENDING);
    expect(old).not.toBeNull();
    const taken = ok(await add(acme, NIRVOR_PENDING), storefrontDomainCardSchema, 201);
    expect(taken.domain?.status).toBe('pending');
    expect((await card(nirvor)).domain).toBeNull();
    // The worker found the old one by its name, instead of making a second
    await cardWhen(acme, (d) => d.checkedAt !== null);
    expect(await cfIdOf(NIRVOR_PENDING)).toBe(old);
    // Now it is Acme's pending one: Nirvor can't have it back
    expect(problem(await add(nirvor, NIRVOR_PENDING), 409).code).toBe('storefront_domain_taken');
  });
});

describe('a domain that stops working (G6)', () => {
  it('is asked about once a day, and fails as stopped when Cloudflare lost it', async () => {
    const before = await card(sunan);
    fake.set(SUNAN_DOMAIN, { kind: 'gone', detail: 'The CNAME points elsewhere (fake).' });
    await sql`
      UPDATE storefront_domains SET checked_at = now() - interval '25 hours'
       WHERE hostname = ${SUNAN_DOMAIN}`;
    // Sunan's (a day old) and Acme's (pending)
    expect(await worker.get(DomainCheck).run()).toBe(2);

    const domain = await cardWhen(sunan, (d) => d.status === 'failed');
    expect(domain).toMatchObject({
      failure: 'stopped',
      detail: 'The CNAME points elsewhere (fake).',
      // When it last worked stays on the card
      activeAt: before.domain?.activeAt,
    });
    expect(await bells('storefront.domain_failed', SUNAN_DOMAIN)).toHaveLength(1);
  });

  it('takes the shop back to its subdomain at once', async () => {
    expect(problem(await visit(SUNAN_DOMAIN), 404).code).toBe('storefront_not_found');
    expect(ok(await visit('sunan.localhost:4331'), publicShopSchema).ownDomain).toBeNull();
    expect(await viewShop(sunan)).toBe('http://sunan.localhost:4321');
  });

  it('still holds the name: the workspace did own it', async () => {
    expect(problem(await add(nirvor, SUNAN_DOMAIN), 409).code).toBe('storefront_domain_taken');
  });

  it('works again after "Check again", with a new bell', async () => {
    const { domain } = await card(sunan);
    const version = domain?.version ?? 0;
    expect(problem(await check(sunan, version + 1), 409).code).toBe('version_conflict');

    ok(await check(sunan, version), storefrontDomainCardSchema);
    const active = await cardWhen(sunan, (d) => d.status === 'active');
    expect(active.failure).toBeNull();
    expect(Date.parse(active.activeAt ?? '')).toBeGreaterThan(Date.parse(domain?.activeAt ?? ''));
    expect(await bells('storefront.domain_active', SUNAN_DOMAIN)).toHaveLength(2);
    expect(ok(await visit(SUNAN_DOMAIN), publicShopSchema).ownDomain).toBe(SUNAN_DOMAIN);
  });
});

describe('removing a domain', () => {
  it('needs the version the card saw', async () => {
    const { domain } = await card(sunan);
    expect(problem(await remove(sunan, (domain?.version ?? 0) + 1), 409).code).toBe(
      'version_conflict',
    );
    expect((await card(sunan)).domain?.status).toBe('active');
  });

  it('stops the shop on the domain at once, and deletes it at Cloudflare after', async () => {
    const { domain } = await card(sunan);
    const cfId = await cfIdOf(SUNAN_DOMAIN);
    expect(cfId).not.toBeNull();
    ok(await remove(sunan, domain?.version ?? 0), storefrontDomainCardSchema);

    expect(problem(await visit(SUNAN_DOMAIN), 404).code).toBe('storefront_not_found');
    expect(ok(await visit('sunan.localhost:4331'), publicShopSchema).ownDomain).toBeNull();
    expect((await auditOf(sunanId, 'storefront.domain_removed')).map((r) => r.changes)).toEqual([
      { hostname: { from: SUNAN_DOMAIN, to: null }, status: { from: 'active', to: null } },
    ]);
    await eventually(async () => {
      expect(await fake.get(cfId ?? '')).toBeNull();
    });
  });

  it('answers 404 for a check or a remove of no domain', async () => {
    expect(problem(await check(sunan, 1), 404).code).toBe('storefront_domain_missing');
    expect(problem(await remove(sunan, 1), 404).code).toBe('storefront_domain_missing');
  });
});

describe('at the same moment', () => {
  it('lets one of two adds from one shop through', async () => {
    const answers = await Promise.all([
      add(sunan, 'a.sunanshop.test'),
      add(sunan, 'b.sunanshop.test'),
    ]);
    expect(answers.map((res) => res.statusCode).sort()).toEqual([201, 409]);
    const refused = answers.find((res) => res.statusCode === 409);
    expect(refused && problemSchema.parse(refused.json()).code).toBe('storefront_domain_exists');
    // Removed again, so the next test starts with Sunan free
    const domain = await cardWhen(sunan, (d) => d.status === 'active');
    ok(await remove(sunan, domain.version), storefrontDomainCardSchema);
  });

  it('gives one name to one of two workspaces', async () => {
    const answers = await Promise.all([
      add(sunan, 'shop.bothways.test'),
      add(nirvor, 'shop.bothways.test'),
    ]);
    expect(answers.map((res) => res.statusCode).sort()).toEqual([201, 409]);
    const refused = answers.find((res) => res.statusCode === 409);
    expect(refused && problemSchema.parse(refused.json()).code).toBe('storefront_domain_taken');
    const [row] = z
      .array(z.object({ n: z.number() }))
      .parse(
        await sql`SELECT count(*)::int AS n FROM storefront_domains WHERE hostname = 'shop.bothways.test'`,
      );
    expect(row?.n).toBe(1);
  });
});

describe('own domains off on this stack (G8)', () => {
  let off: NestFastifyApplication;

  beforeAll(async () => {
    // The demo: no Cloudflare for SaaS settings, so domainsConfig() is null
    off = await createTestApp({
      ...testConfig({ databaseUrl: pg.appUrl, redisUrl: redis.url }),
      domains: null,
    });
  }, 60_000);

  afterAll(async () => {
    await off.close();
  });

  function sendOff(method: 'GET' | 'POST' | 'DELETE', url: string, payload?: object) {
    return off.inject({
      method,
      url,
      headers: bearer(acme.accessToken),
      ...(payload && { payload }),
    });
  }

  it('says so on the card, and refuses an add and a check', async () => {
    const offCard = ok(await sendOff('GET', '/storefront/domain'), storefrontDomainCardSchema);
    expect(offCard).toMatchObject({ available: false, cnameTarget: null });
    // A domain from before still shows, so it can be removed
    expect(offCard.domain?.hostname).toBe(NIRVOR_PENDING);

    const added = await sendOff('POST', '/storefront/domain', { hostname: 'www.acme.test' });
    expect(problem(added, 503).code).toBe('storefront_domains_off');
    const checked = await sendOff('POST', '/storefront/domain/check', {
      version: offCard.domain?.version ?? 0,
    });
    expect(problem(checked, 503).code).toBe('storefront_domains_off');
  });

  it('still lets a shop let go of its name', async () => {
    const { domain } = ok(await sendOff('GET', '/storefront/domain'), storefrontDomainCardSchema);
    const removed = await sendOff(
      'DELETE',
      `/storefront/domain?version=${String(domain?.version ?? 0)}`,
    );
    expect(ok(removed, storefrontDomainCardSchema).domain).toBeNull();
  });
});
