import type { INestApplicationContext } from '@nestjs/common';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import {
  accountListSchema,
  consolePersonDeletionSchema,
  roleSchema,
  setupSchema,
  type SignUpInput,
  unitListSchema,
} from '@omnivo/contracts';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { z } from 'zod';

import { hashInvitationToken } from '../invitations/invitation-token.js';
import {
  createTestApp,
  createTestWorker,
  eventually,
  testConfig,
  testWorkerConfig,
} from '../testing/app.js';
import { answered, refused, type Send, sender, staffMember } from '../testing/console.js';
import {
  startPostgres,
  startRedis,
  type TestPostgres,
  type TestRedis,
} from '../testing/containers.js';
import { bearer, type SignedIn, signUp } from '../testing/http.js';
import { createProduct, tenantIdOf } from '../testing/storefront.js';

// Step 31b: the console deletes a person who never confirmed their email, with the workspace they
// made, only while nothing stops it. Karim signed up and never opened the link (the one who can
// go), Farhana confirmed hers, Rina is in a second workspace. The last describes call the delete
// function alone on workspaces with real data. The describes run in order and build on each other.

let pg: TestPostgres;
let redis: TestRedis;
let app: NestFastifyApplication;
let worker: INestApplicationContext;
let sql: postgres.Sql;
const as = {} as Record<'superAdmin' | 'catalog' | 'support', Send>;
let nadiaId: string;
let farhana: SignedIn;
let farhanaId: string;
let rahmanId: string;
let karimId: string;
let karimTenantId: string;
let rinaId: string;

const FARHANA: SignUpInput = {
  companyName: 'Rahman Garments',
  workspaceSlug: 'rahman',
  fullName: 'Farhana Rahman',
  email: 'farhana@rahmangarments.com',
  password: 'Rahman-garments-2026',
};
const KARIM: SignUpInput = {
  companyName: 'Karim Electronics',
  workspaceSlug: 'karimelectronics',
  fullName: 'Karim Hossain',
  email: 'karim@karimelectronics.com',
  password: 'Karim-electronics-2026',
};
const RINA: SignUpInput = {
  companyName: 'Rina Pharma',
  workspaceSlug: 'rinapharma',
  fullName: 'Rina Begum',
  email: 'rina@rinapharma.com',
  password: 'Rina-pharma-2026',
};
const SUMON: SignUpInput = {
  companyName: 'Sylhet Pharmacy',
  workspaceSlug: 'sylhetpharmacy',
  fullName: 'Sumon Das',
  email: 'sumon@sylhetpharmacy.com',
  password: 'Sylhet-pharmacy-2026',
};
const REASON = 'Fake sign-up: the address bounces and nobody answers the phone.';

const countRow = z.array(z.object({ n: z.number() }));
const idRows = z.array(z.object({ id: z.string() }));

const deletionOf = (userId: string, send: Send = as.superAdmin) =>
  answered(send('GET', `/admin/people/${userId}/deletion`), 200, consolePersonDeletionSchema);

const remove = (userId: string, payload: object, send: Send = as.superAdmin) =>
  send('POST', `/admin/people/${userId}/delete`, payload);

async function userIdOf(email: string): Promise<string> {
  const [row] = idRows.parse(await sql`SELECT id::text FROM users WHERE email = ${email}`);
  if (!row) throw new Error(`no user ${email}`);
  return row.id;
}

async function count(query: postgres.PendingQuery<postgres.Row[]>): Promise<number> {
  const [row] = countRow.parse(await query);
  return row?.n ?? 0;
}

// Every table with a tenant_id column, and how many of its rows belong to the workspace. As the
// superuser, so RLS hides nothing: this is the proof that the delete's passes left no row behind
async function rowsLeft(tenantId: string): Promise<Record<string, number>> {
  const tables = z.array(z.object({ name: z.string() })).parse(
    await sql`
        SELECT c.relname AS name
        FROM pg_class c
        JOIN pg_namespace n ON n.oid = c.relnamespace AND n.nspname = 'public'
        JOIN pg_attribute a ON a.attrelid = c.oid AND a.attname = 'tenant_id' AND NOT a.attisdropped
        WHERE c.relkind = 'r'
        ORDER BY c.relname`,
  );
  const left: Record<string, number> = {};
  for (const { name } of tables) {
    const n = await count(
      sql`SELECT count(*)::int AS n FROM ${sql(name)} WHERE tenant_id = ${tenantId}`,
    );
    if (n > 0) left[name] = n;
  }
  return left;
}

// The delete function alone, as the console's own role: the superuser connection takes the
// platform role for one transaction, so the grants are the real ones
async function deleteAsPlatform(tenantId: string): Promise<void> {
  await sql.begin(async (tx) => {
    await tx`SET LOCAL ROLE omnivo_platform`;
    await tx`SELECT platform_delete_workspace(${tenantId}::uuid)`;
  });
}

async function setUp(who: SignedIn, industry: 'garments' | 'pharma'): Promise<void> {
  const auth = { headers: bearer(who.accessToken) };
  const res = await app.inject({ method: 'POST', url: '/setup', payload: { industry }, ...auth });
  expect(res.statusCode, res.body).toBe(200);
  await eventually(async () => {
    const setup = await app.inject({ method: 'GET', url: '/setup', ...auth });
    expect(setupSchema.parse(setup.json()).status).toBe('ready');
  });
}

async function makeRole(who: SignedIn, name: string): Promise<string> {
  const made = await app.inject({
    method: 'POST',
    url: '/roles',
    headers: bearer(who.accessToken),
    payload: { name, description: '' },
  });
  expect(made.statusCode, made.body).toBe(201);
  return roleSchema.parse(made.json()).id;
}

// The invitation gets a token the test knows (the worker's email is not read here)
async function invite(who: SignedIn, email: string, roleId: string, token: string) {
  const res = await app.inject({
    method: 'POST',
    url: '/invitations',
    headers: bearer(who.accessToken),
    payload: { email, roleIds: [roleId] },
  });
  expect(res.statusCode, res.body).toBe(201);
  // Wait until the worker's email job is done (the test SMTP is dead: two tries, then it gives
  // up). Each try writes a new token_hash, and the give-up locks the invitation and then the
  // tenant, so a delete running at that moment deadlocks with it
  await eventually(async () => {
    const rows = z
      .array(z.object({ send_failed_at: z.date().nullable() }))
      .parse(await sql`SELECT send_failed_at FROM invitations WHERE email = ${email}`);
    if (!rows[0]?.send_failed_at) throw new Error('the invitation email job has not given up yet');
  });
  await sql`UPDATE invitations SET token_hash = ${hashInvitationToken(token)} WHERE email = ${email}`;
}

beforeAll(async () => {
  [pg, redis] = await Promise.all([startPostgres(), startRedis()]);
  sql = postgres(pg.superuserUrl, { max: 2, onnotice: () => undefined });
  app = await createTestApp(testConfig({ databaseUrl: pg.appUrl, redisUrl: redis.url }));
  worker = await createTestWorker(
    testWorkerConfig({
      databaseUrl: pg.appUrl,
      workerDatabaseUrl: pg.workerUrl,
      redisUrl: redis.url,
    }),
  );

  const team = [
    ['superAdmin', 'nadia@omnivosoft.com', 'Nadia Islam', 'super_admin'],
    ['catalog', 'rafi@omnivosoft.com', 'Rafi Ahmed', 'catalog_manager'],
    ['support', 'sumi@omnivosoft.com', 'Sumi Akter', 'support'],
  ] as const;
  for (const [key, email, fullName, role] of team) {
    const made = await staffMember(app, sql, { email, fullName, role });
    as[key] = sender(app, made.token);
    if (key === 'superAdmin') nadiaId = made.userId;
  }

  farhana = await signUp(app, FARHANA);
  farhanaId = await userIdOf(FARHANA.email);
  rahmanId = await tenantIdOf(sql, 'rahman');

  // Karim signs up and never opens the link
  const karim = await app.inject({ method: 'POST', url: '/auth/sign-up', payload: KARIM });
  expect(karim.statusCode, karim.body).toBe(201);
  karimId = await userIdOf(KARIM.email);
  karimTenantId = await tenantIdOf(sql, 'karimelectronics');

  // Rina has her own workspace and joins Rahman with her account. Accepting may confirm her email
  // (the invitation proves the address), so it is set back: other_workspaces must be her only rule
  await signUp(app, RINA);
  rinaId = await userIdOf(RINA.email);
  const supervisor = await makeRole(farhana, 'Cutting supervisor');
  await invite(farhana, RINA.email, supervisor, 'delete-test-invitation-token-00000000001');
  const joined = await app.inject({
    method: 'POST',
    url: '/invitations/accept',
    payload: {
      account: 'existing',
      token: 'delete-test-invitation-token-00000000001',
      password: RINA.password,
    },
  });
  expect(joined.statusCode, joined.body).toBe(200);
  await sql`UPDATE users SET email_verified = false WHERE id = ${rinaId}`;
}, 240_000);

afterAll(async () => {
  await worker.close();
  await app.close();
  await sql.end();
  await Promise.all([pg.container.stop(), redis.container.stop()]);
});

describe('who may', () => {
  it('is the super admin alone (platform.accounts.manage)', async () => {
    for (const send of [as.support, as.catalog]) {
      expect((await refused(send('GET', `/admin/people/${karimId}/deletion`), 403)).code).toBe(
        'staff_permission_missing',
      );
      const problem = await refused(
        remove(karimId, { email: KARIM.email, reason: REASON, version: 1 }, send),
        403,
      );
      expect(problem.code).toBe('staff_permission_missing');
    }
    await deletionOf(karimId);
  });
});

describe('the preview', () => {
  it('shows Karim, his workspace and what goes, with nothing in the way', async () => {
    const preview = await deletionOf(karimId);
    expect(preview.person).toMatchObject({ id: karimId, email: KARIM.email });
    expect(preview.workspace).toEqual({
      id: karimTenantId,
      name: 'Karim Electronics',
      subdomain: 'karimelectronics',
    });
    expect(preview.blockers).toEqual([]);
    const names = preview.tables.map((table) => table.name);
    for (const name of ['memberships', 'roles', 'tenant_settings', 'tenant_subscriptions']) {
      expect(names).toContain(name);
    }
    expect(preview.tables.every((table) => table.rows >= 1)).toBe(true);
    // Most rows first
    const rows = preview.tables.map((table) => table.rows);
    expect(rows).toEqual([...rows].sort((a, b) => b - a));
    expect(preview.files).toBe(0);
  });

  it('names what stops the others', async () => {
    // Her link was opened, so no workspace is hers to take along (R4) and Rahman counts as another
    const farhanaPreview = await deletionOf(farhanaId);
    expect(farhanaPreview.blockers).toEqual(['email_confirmed', 'other_workspaces']);
    expect(farhanaPreview.workspace).toBeNull();
    expect((await deletionOf(rinaId)).blockers).toEqual(['other_workspaces']);
    const nadia = await deletionOf(nadiaId);
    expect(nadia.blockers[0]).toBe('staff');
    expect(nadia.workspace).toBeNull();
  });

  it('is 404 for nobody', async () => {
    const problem = await refused(
      as.superAdmin('GET', '/admin/people/01a0d2b5-d068-7793-af5b-aa5015a7c0b2/deletion'),
      404,
    );
    expect(problem.code).toBe('not_found');
  });
});

describe('refusals', () => {
  async function karimStillThere(): Promise<void> {
    expect(await count(sql`SELECT count(*)::int AS n FROM users WHERE id = ${karimId}`)).toBe(1);
    expect(
      await count(sql`SELECT count(*)::int AS n FROM tenants WHERE id = ${karimTenantId}`),
    ).toBe(1);
  }

  it('refuses an old version', async () => {
    const { person } = await deletionOf(karimId);
    const problem = await refused(
      remove(karimId, { email: KARIM.email, reason: REASON, version: person.version + 1 }),
      409,
    );
    expect(problem.code).toBe('version_conflict');
    await karimStillThere();
  });

  it('refuses an email that is not his, under the box', async () => {
    const { person } = await deletionOf(karimId);
    const problem = await refused(
      remove(karimId, { email: 'karim@example.com', reason: REASON, version: person.version }),
      422,
    );
    expect(problem.fieldErrors?.email).toEqual(['console_delete_email_mismatch']);
    await karimStillThere();
  });

  it('refuses a short reason', async () => {
    const { person } = await deletionOf(karimId);
    const problem = await refused(
      remove(karimId, { email: KARIM.email, reason: 'Fake one.', version: person.version }),
      400,
    );
    expect(problem.fieldErrors?.reason).toEqual(['console_reason_short']);
    await karimStillThere();
  });

  it('refuses Farhana, whose email is confirmed', async () => {
    const { person } = await deletionOf(farhanaId);
    const problem = await refused(
      remove(farhanaId, { email: FARHANA.email, reason: REASON, version: person.version }),
      409,
    );
    expect(problem.code).toBe('console_person_not_deletable');
    expect(await count(sql`SELECT count(*)::int AS n FROM users WHERE id = ${farhanaId}`)).toBe(1);
    await karimStillThere();
  });
});

describe('the delete', () => {
  it('deletes Karim and Karim Electronics, leaving no row behind', async () => {
    const { person } = await deletionOf(karimId);
    const res = await remove(karimId, {
      email: KARIM.email.toUpperCase(),
      reason: REASON,
      version: person.version,
    });
    expect(res.statusCode, res.body).toBe(204);

    expect(await count(sql`SELECT count(*)::int AS n FROM users WHERE id = ${karimId}`)).toBe(0);
    expect(
      await count(sql`SELECT count(*)::int AS n FROM tenants WHERE id = ${karimTenantId}`),
    ).toBe(0);
    expect(await rowsLeft(karimTenantId)).toEqual({});
  });

  it('keeps who did it and why in the platform audit log', async () => {
    const rows = z
      .array(
        z.object({
          action: z.string(),
          workspace: z.string().nullable(),
          changes: z.record(z.string(), z.object({ from: z.unknown(), to: z.unknown() })),
        }),
      )
      .parse(
        await sql`
          SELECT action, workspace_id::text AS workspace, payload->'changes' AS changes
          FROM platform_audit_logs
          WHERE action IN ('workspace.deleted', 'user.deleted')
            AND (entity_id = ${karimId} OR entity_id = ${karimTenantId})
          ORDER BY created_at, id`,
      );
    expect(rows.map((row) => row.action)).toEqual(['workspace.deleted', 'user.deleted']);
    const [workspace, user] = rows;
    expect(workspace?.workspace).toBe(karimTenantId);
    expect(workspace?.changes.subdomain?.from).toBe('karimelectronics');
    expect(workspace?.changes.reason?.to).toBe(REASON);
    expect(user?.workspace).toBe(karimTenantId);
    expect(user?.changes.email?.from).toBe(KARIM.email);
  });

  it('frees the email and the subdomain for a new sign-up', async () => {
    const again = await app.inject({ method: 'POST', url: '/auth/sign-up', payload: KARIM });
    expect(again.statusCode, again.body).toBe(201);
    const newId = await userIdOf(KARIM.email);
    expect(newId).not.toBe(karimId);
  });

  it('answers 404 for the deleted person afterwards', async () => {
    expect((await refused(as.superAdmin('GET', `/admin/people/${karimId}`), 404)).code).toBe(
      'not_found',
    );
    const problem = await refused(
      remove(karimId, { email: KARIM.email, reason: REASON, version: 1 }),
      404,
    );
    expect(problem.code).toBe('not_found');
  });
});

describe('the delete function alone', () => {
  it('empties a set-up workspace with roles, invitations, a customer and a product', async () => {
    await setUp(farhana, 'garments');
    const auth = { headers: bearer(farhana.accessToken) };
    const role = await makeRole(farhana, 'Pattern master');
    await invite(
      farhana,
      'mitu@rahmangarments.com',
      role,
      'delete-test-invitation-token-00000000002',
    );
    const customer = await app.inject({
      method: 'POST',
      url: '/customers',
      ...auth,
      payload: {
        code: '',
        name: 'Ha-Meem Group',
        groupId: '',
        contactPerson: '',
        phone: '',
        email: '',
        documentLanguage: 'en',
        bin: '',
        paymentTermsDays: 30,
        creditLimit: '',
        priceListId: '',
        notes: '',
        addresses: [],
      },
    });
    expect(customer.statusCode, customer.body).toBe(201);
    const units = unitListSchema.parse(
      (await app.inject({ method: 'GET', url: '/units', ...auth })).json(),
    );
    const pcs = units.items.find((unit) => unit.code === 'pcs')?.id ?? '';
    await createProduct(app, farhana, pcs, 'Polo shirt', '650');
    expect(Object.keys(await rowsLeft(rahmanId)).length).toBeGreaterThan(20);

    await deleteAsPlatform(rahmanId);

    expect(await count(sql`SELECT count(*)::int AS n FROM tenants WHERE id = ${rahmanId}`)).toBe(0);
    expect(await rowsLeft(rahmanId)).toEqual({});
    // The people stay: the function deletes a workspace, never an account
    expect(await count(sql`SELECT count(*)::int AS n FROM users WHERE id = ${farhanaId}`)).toBe(1);
    expect(await count(sql`SELECT count(*)::int AS n FROM users WHERE id = ${rinaId}`)).toBe(1);
  });

  it('refuses a workspace with a journal entry, and keeps every row', async () => {
    const sumon = await signUp(app, SUMON);
    const sylhetId = await tenantIdOf(sql, 'sylhetpharmacy');
    await setUp(sumon, 'pharma');
    const auth = { headers: bearer(sumon.accessToken) };
    const accounts = accountListSchema.parse(
      (await app.inject({ method: 'GET', url: '/accounts', ...auth })).json(),
    ).items;
    const id = (code: string) => accounts.find((account) => account.code === code)?.id ?? '';
    const entry = await app.inject({
      method: 'POST',
      url: '/journal-entries',
      ...auth,
      payload: {
        date: '2026-12-01',
        narration: 'Owner’s capital',
        post: true,
        lines: [
          { accountId: id('1110'), branchId: null, description: '', debit: '50000', credit: '' },
          { accountId: id('3100'), branchId: null, description: '', debit: '', credit: '50000' },
        ],
      },
    });
    expect(entry.statusCode, entry.body).toBe(201);
    const before = await rowsLeft(sylhetId);

    await expect(deleteAsPlatform(sylhetId)).rejects.toMatchObject({
      constraint_name: 'workspace_not_deletable',
    });
    expect(await rowsLeft(sylhetId)).toEqual(before);
  });
});

describe('the purge policy', () => {
  it('gives every RLS table with tenant_id the workspace_purge policy', async () => {
    const missing = await sql`
      SELECT c.relname
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace AND n.nspname = 'public'
      JOIN pg_attribute a ON a.attrelid = c.oid AND a.attname = 'tenant_id' AND NOT a.attisdropped
      WHERE c.relkind = 'r' AND c.relrowsecurity
        AND NOT EXISTS (
          SELECT 1 FROM pg_policy p WHERE p.polrelid = c.oid AND p.polname = 'workspace_purge'
        )`;
    expect(missing).toEqual([]);
  });
});
