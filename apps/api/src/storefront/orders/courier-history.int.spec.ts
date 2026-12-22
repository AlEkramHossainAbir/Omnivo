import type { INestApplicationContext } from '@nestjs/common';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import {
  courierAccountSavedSchema,
  courierAccountSchema,
  courierHistoryAnswerSchema,
  courierSetupSchema,
  type PermissionKey,
  roleSchema,
  memberPageSchema,
} from '@omnivo/contracts';
import { Redis } from 'ioredis';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { z } from 'zod';

import type { Config, ShippingConfig } from '../../config.js';
import { SHIPPING_CONFIG } from '../../infra/tokens.js';
import {
  createTestApp,
  createTestWorker,
  testConfig,
  testWorkerConfig,
} from '../../testing/app.js';
import {
  startMail,
  startPostgres,
  startRedis,
  type TestMail,
  type TestPostgres,
  type TestRedis,
} from '../../testing/containers.js';
import { bearer, logIn, type SignedIn, signUp } from '../../testing/http.js';
import {
  clientAddress,
  codeFor,
  type OrderShop,
  orderRequest,
  orderShop,
  phoneOf,
  placeOrder,
  shopHeaders,
  shopPost,
} from '../../testing/shop-orders.js';
import { joinWithoutRoles } from '../../testing/workspace.js';
import { openPanel } from '../shipping/courier-keys.js';
import { MAX_CHECKS_PER_HOUR } from './courier-history.service.js';

// Step 39: the Steadfast phone check, on the real stack (Postgres, Redis, Mailpit, the API and the
// worker) with the fake panel (COURIER_MODE's default outside production). phoneOf(n) ends in n's
// last digits, and the fake picks its answer by the phone's last three: 111 often cancels, 998 is
// a page it can't read, 999 a refused sign-in, anything else a phone that takes its parcels
let pg: TestPostgres;
let redis: TestRedis;
let mail: TestMail;
let config: Config;
let app: NestFastifyApplication;
let worker: INestApplicationContext;
let sql: postgres.Sql;
let cache: Redis;
let owner: SignedIn;
let shop: OrderShop;

const NO_COD = { codAccountId: '', chargeAccountId: '' };
const STEADFAST = {
  provider: 'steadfast',
  ...NO_COD,
  name: 'Steadfast',
  apiKey: 'sf-api-7k2m9q4x',
  secretKey: 'sf-secret-4n8p1x6w',
};
const PANEL = { panelEmail: 'orders@nirvor.com', panelPassword: 'Panel-pass-2026' };

function send(method: 'GET' | 'POST' | 'PUT', url: string, payload?: object, who = owner) {
  return app.inject({
    method,
    url,
    headers: bearer(who.accessToken),
    ...(payload === undefined ? {} : { payload }),
  });
}

function historyOf(orderId: string, method: 'GET' | 'POST' = 'GET', who = owner) {
  return send(method, `/storefront/orders/${orderId}/courier-history`, undefined, who);
}

// An order placed and confirmed with its phone code: the ERP sees it from then on
async function confirmed(n: number): Promise<string> {
  const phone = phoneOf(n);
  const headers = shopHeaders(shop.host, clientAddress(n));
  const token = await placeOrder(app, headers, orderRequest(shop.listingId, 2, phone, '538'));
  const { code } = await codeFor(mail.apiUrl, phone);
  const res = await shopPost(app, '/orders/verify', headers, { token, code });
  expect(res.statusCode, res.body).toBe(200);
  const [row] = z.array(z.object({ id: z.uuid() })).parse(
    await sql`SELECT id::text FROM storefront_orders
      WHERE tenant_id = ${shop.tenantId} AND phone = ${phone} AND status = 'confirmed'`,
  );
  if (row === undefined) throw new Error(`no confirmed order for ${phone}`);
  return row.id;
}

// A member of Nirvor with exactly these permissions (the couriers spec's helper)
async function member(email: string, fullName: string, permissions: PermissionKey[]) {
  const password = 'Mirpur-depot-2026';
  await signUp(app, {
    companyName: `${fullName} Store`,
    workspaceSlug: email.split('@')[0] ?? 'store',
    fullName,
    email,
    password,
  });
  await joinWithoutRoles(pg.superuserUrl, { email, workspace: 'nirvor' });
  const made = await send('POST', '/roles', { name: `${fullName}'s role`, description: '' });
  expect(made.statusCode, made.body).toBe(201);
  const role = roleSchema.parse(made.json());
  const matrix = await send('PUT', '/permission-matrix', {
    roles: [{ id: role.id, version: role.version, permissions }],
  });
  expect(matrix.statusCode, matrix.body).toBe(200);
  const { items } = memberPageSchema.parse((await send('GET', '/members')).json());
  const found = items.find((item) => item.email === email);
  if (!found) throw new Error(`${email} is not a member`);
  const assigned = await send('PUT', `/members/${found.membershipId}/roles`, {
    roleIds: [role.id],
    version: found.version,
  });
  expect(assigned.statusCode, assigned.body).toBe(200);
  return logIn(app, { workspace: 'nirvor', email, password, keepSignedIn: false });
}

async function panelOf(id: string) {
  const [row] = z
    .array(
      z.object({
        tenant_id: z.string(),
        panel_sealed: z.instanceof(Buffer).nullable(),
        panel_key_version: z.number().nullable(),
      }),
    )
    .parse(
      await sql`SELECT tenant_id::text, panel_sealed, panel_key_version
        FROM courier_accounts WHERE id = ${id}`,
    );
  if (row === undefined) throw new Error(`no courier account row ${id}`);
  return openPanel(app.get<ShippingConfig>(SHIPPING_CONFIG).credentialsKey, {
    tenantId: row.tenant_id,
    panelSealed: row.panel_sealed,
    panelKeyVersion: row.panel_key_version,
  });
}

// Every audit row of the workspace for these entities, its whole payload as text
async function auditOf(entityType: string) {
  return z.array(z.object({ action: z.string(), text: z.string() })).parse(
    await sql`SELECT action, payload::text AS text FROM audit_logs
      WHERE tenant_id = ${shop.tenantId} AND entity_type = ${entityType}
      ORDER BY created_at, id`,
  );
}

beforeAll(async () => {
  [pg, redis, mail] = await Promise.all([startPostgres(), startRedis(), startMail()]);
  config = testConfig({ databaseUrl: pg.appUrl, redisUrl: redis.url });
  app = await createTestApp(config);
  worker = await createTestWorker(
    testWorkerConfig({
      databaseUrl: pg.appUrl,
      workerDatabaseUrl: pg.workerUrl,
      redisUrl: redis.url,
      mailUrl: mail.smtpUrl,
    }),
  );
  sql = postgres(pg.superuserUrl, { max: 2 });
  cache = new Redis(redis.url);
  owner = await signUp(app, {
    companyName: 'Nirvor Pharmacy',
    workspaceSlug: 'nirvor',
    fullName: 'Nusrat Jahan',
    email: 'nusrat@nirvor.com',
    password: 'Nirvor-pharmacy-2026',
  });
  shop = await orderShop(app, sql, owner, { slug: 'nirvor', name: 'Nirvor', stock: 200 });
}, 240_000);

afterAll(async () => {
  cache.disconnect();
  await worker.close();
  await app.close();
  await sql.end();
  await Promise.all([pg.container.stop(), redis.container.stop(), mail.container.stop()]);
});

describe('Steadfast phone check (step 39)', () => {
  let accountId: string;
  let goodOrder: string;

  it('is unavailable with no Steadfast account that has a panel sign-in', async () => {
    goodOrder = await confirmed(1);
    // An API account with its keys only: booking works, the check does not
    const saved = await send('POST', '/storefront/couriers', STEADFAST);
    expect(saved.statusCode, saved.body).toBe(201);
    const account = courierAccountSavedSchema.parse(saved.json()).account;
    accountId = account.id;
    expect(account.hasPanelLogin).toBe(false);
    for (const method of ['GET', 'POST'] as const) {
      const res = await historyOf(goodOrder, method);
      expect(res.statusCode, res.body).toBe(200);
      expect(courierHistoryAnswerSchema.parse(res.json())).toEqual({ kind: 'unavailable' });
    }
  });

  it('seals the panel sign-in in its own box, and never answers or audits its values', async () => {
    const account = courierSetupSchema
      .parse((await send('GET', '/storefront/couriers')).json())
      .accounts.find((item) => item.id === accountId);
    if (account === undefined) throw new Error('no account');
    // One box filled is refused, under the empty one
    const half = await send('PUT', `/storefront/couriers/${accountId}`, {
      ...STEADFAST,
      apiKey: '',
      secretKey: '',
      panelEmail: PANEL.panelEmail,
      version: account.version,
    });
    expect(half.statusCode, half.body).toBe(400);
    expect(half.json()).toMatchObject({
      fieldErrors: { panelPassword: ['courier_panel_login_half'] },
    });
    // Both boxes, with the key boxes empty: the keys stay, the sign-in is sealed
    const res = await send('PUT', `/storefront/couriers/${accountId}`, {
      ...STEADFAST,
      apiKey: '',
      secretKey: '',
      ...PANEL,
      version: account.version,
    });
    expect(res.statusCode, res.body).toBe(200);
    expect(courierAccountSchema.parse(res.json()).hasPanelLogin).toBe(true);
    expect(res.body).not.toContain(PANEL.panelPassword);
    expect(res.body).not.toContain(PANEL.panelEmail);
    await expect(panelOf(accountId)).resolves.toEqual({
      email: PANEL.panelEmail,
      password: PANEL.panelPassword,
    });
    const audit = await auditOf('courier_account');
    expect(audit.at(-1)?.text).toContain('panelLogin');
    expect(audit.map((row) => row.text).join('\n')).not.toContain(PANEL.panelPassword);
    expect(audit.map((row) => row.text).join('\n')).not.toContain(PANEL.panelEmail);
  });

  it('reads nothing until asked, then keeps the answer for everyone', async () => {
    const before = await historyOf(goodOrder);
    expect(courierHistoryAnswerSchema.parse(before.json())).toEqual({ kind: 'none' });

    const checked = await historyOf(goodOrder, 'POST');
    expect(checked.statusCode, checked.body).toBe(200);
    const answer = courierHistoryAnswerSchema.parse(checked.json());
    expect(answer).toMatchObject({
      kind: 'history',
      courier: 'steadfast',
      history: { delivered: 18, cancelled: 2, total: 20 },
    });

    const kept = await historyOf(goodOrder);
    expect(courierHistoryAnswerSchema.parse(kept.json())).toEqual(answer);
    // Redis keys hold the phone only as a hash
    const keys = await cache.keys(`t:${shop.tenantId}:courier-history:*`);
    expect(keys.length).toBeGreaterThan(0);
    expect(keys.join(' ')).not.toContain(phoneOf(1));

    // One audit row per check, with no phone and no numbers
    const audit = await auditOf('storefront_order');
    const row = audit.filter((item) => item.action === 'storefront_order.courier_history_checked');
    expect(row).toHaveLength(1);
    expect(row[0]?.text).not.toContain(phoneOf(1));
    expect(row[0]?.text).not.toContain('18');
  });

  it('reads a phone that often cancels', async () => {
    const order = await confirmed(111);
    const res = await historyOf(order, 'POST');
    expect(courierHistoryAnswerSchema.parse(res.json())).toMatchObject({
      history: { delivered: 2, cancelled: 8, total: 10 },
    });
  });

  it('says why a check failed, and keeps nothing', async () => {
    const refused = await confirmed(999);
    const login = await historyOf(refused, 'POST');
    expect(login.statusCode, login.body).toBe(422);
    expect(login.json()).toMatchObject({ code: 'courier_panel_login_failed' });

    const changed = await confirmed(998);
    const page = await historyOf(changed, 'POST');
    expect(page.statusCode, page.body).toBe(503);
    expect(page.json()).toMatchObject({ code: 'courier_panel_unreadable' });
    expect(courierHistoryAnswerSchema.parse((await historyOf(changed)).json())).toEqual({
      kind: 'none',
    });
  });

  it('lets a reader see the kept answer, and only a manager ask Steadfast', async () => {
    const reader = await member('rafiq@nirvor-reader.com', 'Rafiq Hasan', [
      'storefront.order.read',
    ]);
    const read = await historyOf(goodOrder, 'GET', reader);
    expect(read.statusCode, read.body).toBe(200);
    expect(courierHistoryAnswerSchema.parse(read.json()).kind).toBe('history');
    const ask = await historyOf(goodOrder, 'POST', reader);
    expect(ask.statusCode, ask.body).toBe(403);
  });

  it("answers 404 for another workspace's order", async () => {
    const other = await signUp(app, {
      companyName: 'Sylhet Pharmacy',
      workspaceSlug: 'sylhet-pharmacy',
      fullName: 'Farhana Akter',
      email: 'farhana@sylhetpharmacy.com',
      password: 'Sylhet-pharmacy-2026',
    });
    for (const method of ['GET', 'POST'] as const) {
      const res = await historyOf(goodOrder, method, other);
      expect(res.statusCode, res.body).toBe(404);
    }
  });

  it('stops after the hourly limit', async () => {
    const hour = Math.floor(Date.now() / 3_600_000);
    await cache.set(
      `t:${shop.tenantId}:courier-history-count:${String(hour)}`,
      String(MAX_CHECKS_PER_HOUR),
      'EX',
      3600,
    );
    const res = await historyOf(goodOrder, 'POST');
    expect(res.statusCode, res.body).toBe(429);
    expect(res.json()).toMatchObject({ code: 'courier_history_limit' });
    // The kept answer still shows
    expect(courierHistoryAnswerSchema.parse((await historyOf(goodOrder)).json()).kind).toBe(
      'history',
    );
  });

  it('removes the panel sign-in on request, and a manual account can never hold one', async () => {
    const account = courierSetupSchema
      .parse((await send('GET', '/storefront/couriers')).json())
      .accounts.find((item) => item.id === accountId);
    if (account === undefined) throw new Error('no account');
    const res = await send('PUT', `/storefront/couriers/${accountId}`, {
      ...STEADFAST,
      apiKey: '',
      secretKey: '',
      panelRemove: true,
      version: account.version,
    });
    expect(res.statusCode, res.body).toBe(200);
    expect(courierAccountSchema.parse(res.json()).hasPanelLogin).toBe(false);
    await expect(panelOf(accountId)).resolves.toBeNull();
    expect(courierHistoryAnswerSchema.parse((await historyOf(goodOrder)).json())).toEqual({
      kind: 'unavailable',
    });

    const manual = await send('POST', '/storefront/couriers', {
      provider: 'manual',
      ...NO_COD,
      name: 'Pathao counter',
      courier: 'pathao',
    });
    expect(manual.statusCode, manual.body).toBe(201);
    const manualId = courierAccountSavedSchema.parse(manual.json()).account.id;
    await expect(
      sql`UPDATE courier_accounts SET panel_sealed = decode(repeat('ab', 40), 'hex'),
        panel_key_version = 1 WHERE id = ${manualId}`,
    ).rejects.toThrow(/courier_accounts_panel_check/);
  });
});
